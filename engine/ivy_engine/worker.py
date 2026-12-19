"""작업 받아서 처리하기: 대본 만들기, 영상·PDF 만들기, 자막·요약 만들기, 학생 이름 목소리, 자동 업데이트."""

import shutil
import socket
import threading
import time
import traceback
from collections import deque
from datetime import datetime

from . import VERSION, ask, backup, bankgen, claude, config, envfix, grammar, grammar_keys, grammar_retype, inbox, listen, ltscore, media, quizgen, reader, scriptgen, stt, summarize, tts, updater
from .cloud import BEAT, Cloud, CloudError, LectureGone

# 진행이 이만큼(초) 넘게 그대로면 어딘가 멈춘 것으로 두고 소식을 그만 보내요. 그러면 사이트가 10분 뒤 다시 줄을 세워요.
# Claude 가 느릴 때 스스로 다시 묻는 시간(최대 4번, 한 번에 10분)보다 넉넉하게 잡았어요
BEAT_GIVE_UP = 75 * 60

# Claude API 크레딧이 없으면 (1.6.4) 그 일을 실패로 두지 않고 다시 줄을 세운 뒤, Claude 가 필요한 일(대본, 요약, 문제, 사진 읽기,
# 라이팅 채점)은 멈춰 두고 영상·자막·학생 이름 목소리만 만들어요. 이만큼(초)마다 크레딧이 다시 생겼는지 아주 짧게 물어보고,
# 생겼으면 멈춰 둔 일을 이어서 만들어요. 설정에서 키를 바꾸거나 Claude 연결 확인을 누르면 바로 다시 물어봐요
CREDIT_PROBE = 180
CREDIT_STATUS = 'Claude API 크레딧 충전을 기다리는 중'


class Engine:
    def __init__(self):
        self.settings = config.load()
        self.status = '시작하는 중'
        self.connected = False
        self.job = None
        self.beat_on = None  # 지금 하는 일: ('lecture', 강의 번호) 또는 ('task', 작업 번호). 1분마다 진행을 다시 보내요
        self.credit_wait = 0.0  # Claude API 크레딧이 없어서 Claude 일을 멈춰 둔 때 (0 이면 멈추지 않았어요)
        self.credit_probe_at = 0.0  # 크레딧이 다시 생겼는지 다음에 물어볼 때
        self.resume = True  # 다음 일을 받을 때 사이트에 알려요: 처음 켰거나 크레딧이 다시 생겼어요 (멈춘 작업을 다시 줄 세워요)
        self.logs = deque(maxlen=400)
        self.academy = {}
        self.origin = ''
        self.last_hello = 0.0
        self.last_names = 0.0
        self.last_update_check = 0.0
        self.update_info = None
        self.done_count = 0
        self.exit_code = 0
        self.name_note = set()
        self.stop_ev = threading.Event()
        self.wake_ev = threading.Event()
        self.lock = threading.Lock()
        self.gr = grammar.Syncer(self.log)  # 아이비 그래머: 영문법 자료실 올리기 (따로 돌아요, 1.10.0)
        self.grk = grammar_keys.KeyMaker(self.log)  # 아이비 그래머 정답 만들기 (Claude 묶음, 따로 돌아요, 1.11.0)
        self.grt = grammar_retype.Retyper(self.log)  # 아이비 그래머 사진 문항을 글자로 새로 만들기 (원장님 12/4, 1.13.0)
        self.inbox = inbox.Inbox(self.log)  # 엔진 폴더로 받은 자료 올리기 (1.11.2)
        self.bk = backup.Backup(self.log)  # 기록 백업: 일주일에 한 번 이 PC에 내려받기 (따로 돌아요, 1.11.6)

    # ------------------------------------------------------------ 기록
    def log(self, msg, level='info'):
        line = f'[{datetime.now():%H:%M:%S}] {msg}'
        try:
            print(line, flush=True)
        except UnicodeEncodeError:
            print(line.encode('cp949', 'replace').decode('cp949'), flush=True)
        self.logs.append({'t': time.time(), 'level': level, 'msg': msg})

    def update_settings(self, patch):
        with self.lock:
            s = dict(self.settings)
            s.update({k: v for k, v in patch.items() if k in config.DEFAULTS})
            config.save(s)
            self.settings = s
            self.last_hello = 0
            self.last_names = 0
        self.recheck_credit()

    def recheck_credit(self):
        """크레딧을 기다리는 중이면 다음 차례에 바로 다시 물어봐요 (키를 바꿨거나 Claude 연결 확인이 잘 됐을 때)"""
        self.credit_probe_at = 0.0
        self.wake_ev.set()

    def idle_status(self):
        return CREDIT_STATUS if self.credit_wait else '대기 중'

    def cloud(self):
        origin, token = config.parse_connection(self.settings.get('connection'))
        self.origin = origin
        return Cloud(origin, token)

    def hello(self, c, force=False):
        if force or time.time() - self.last_hello > 60:
            info = c.hello(self.status, tts.voice_label(self.settings), socket.gethostname(), wait='credit' if self.credit_wait else '')
            self.academy = info or {}
            self.last_hello = time.time()
            if not self.connected:
                self.log(f'강의실 사이트에 연결했어요: {self.academy.get("academy_name", "")} ({c.origin})')
            self.connected = True
            # 원장님이 영문법 자료실 올리기를 눌렀거나 자료실이 바뀌었으면 따로 올려요 (강의·듣기 만들기를 기다리게 하지 않아요)
            try:
                origin, token = config.parse_connection(self.settings.get('connection'))
                g = self.academy.get('grammar')
                self.gr.tick(origin, token, g)
                if isinstance(g, dict):
                    self.grk.tick(origin, token, g.get('keys'), g.get('path'), self.settings)
                    self.grt.tick(origin, token, g.get('rt'), g.get('path'), self.settings)
            except Exception as e:
                self.log(f'영문법 자료 올리기를 확인하지 못했어요: {e}', 'warn')
            # 마지막 백업이 일주일 넘었으면 사이트가 부탁해요 (backup.want). 따로 스레드로 받아서 다른 일을 기다리게 하지 않아요
            try:
                origin, token = config.parse_connection(self.settings.get('connection'))
                self.bk.tick(origin, token, self.academy.get('backup'))
            except Exception as e:
                self.log(f'기록 백업을 확인하지 못했어요: {e}', 'warn')

    def _wait(self, secs):
        self.wake_ev.wait(secs)
        self.wake_ev.clear()

    # ------------------------------------------------------------ 반복
    def prune(self):
        """오래된 목소리 캐시(30일)와 남은 작업 폴더(2일)를 지워 디스크를 아껴요."""
        now = time.time()
        freed = 0
        try:
            for f in (config.cache_dir() / 'tts').glob('*'):
                if f.suffix in ('.wav', '.json') and now - f.stat().st_mtime > 30 * 86400:
                    freed += f.stat().st_size
                    f.unlink()
            for d in config.work_dir().iterdir():
                if now - d.stat().st_mtime > 2 * 86400:
                    if d.is_dir():
                        shutil.rmtree(d, ignore_errors=True)
                    else:
                        d.unlink()
        except OSError:
            pass
        if freed > 50 * 1024 * 1024:
            self.log(f'오래된 임시 파일 {freed // 1024 // 1024}MB를 정리했어요.')

    def run(self):
        self.log(f'강의 제작 엔진 {VERSION}을 시작했어요.')
        if not envfix.confirm(self.log):  # 새 환경으로 켜 본 엔진인데 옛 엔진이 기다리다 그만뒀으면 끝내요 (엔진이 둘이 되지 않게)
            self.exit_code = 0
            return
        try:
            stt.self_check(self.log)  # 받아쓰기가 안 되는 PC면 어느 단계에서 꺼지는지 한 번 기록해요 (1.9.8)
        except Exception as e:
            self.log(f'받아쓰기 자가 진단을 하지 못했어요: {e}', 'warn')
        self.prune()
        threading.Thread(target=self.beat_loop, name='beat', daemon=True).start()
        while not self.stop_ev.is_set():
            s = self.settings
            if not s.get('connection'):
                self.status = '연결 코드를 넣어 주세요'
                self.connected = False
                self._wait(5)
                continue
            try:
                c = self.cloud()
            except ValueError as e:
                self.status = str(e)
                self.connected = False
                self._wait(10)
                continue
            try:
                self.status = self.idle_status()
                self.hello(c)
                if self.maybe_update(c):
                    return
                if self.maybe_envfix(c):
                    return
                self.check_credit(c)
                try:
                    self.inbox.tick(c)  # 엔진 폴더로 받은 자료 올리기 (1분에 한 번 봐요)
                except Exception as e:  # 받은 자료 때문에 엔진이 멈추면 안 돼요
                    self.log(f'받은 자료를 올리다 문제가 생겼어요: {e}', 'warn')
                job, task = c.next_job(wait='credit' if self.credit_wait else '', resume=self.resume)
                self.resume = False
                if job:
                    self.handle(c, job)
                    continue
                if task:
                    self.handle_task(c, task)
                    continue
                self.idle_work(c)
            except CloudError as e:
                if self.connected or self.status != f'연결 문제: {e}':
                    self.log(f'강의실 사이트 연결 문제: {e}', 'error')
                self.connected = False
                self.status = f'연결 문제: {e}'
                self._wait(30)
                continue
            except Exception as e:
                self.log(f'알 수 없는 문제: {e}\n{traceback.format_exc()}', 'error')
                self._wait(30)
                continue
            self._wait(int(s.get('poll_seconds') or 10))

    # ------------------------------------------------------------ 일하는 동안 1분마다 소식 보내기
    def beat_loop(self):
        """Claude 가 문제를 만드는 몇 분처럼 진행이 안 바뀌는 동안에도 1분마다 지금 진행을 다시 보내요.
        사이트는 소식이 10분 넘게 끊기면 엔진이 멈춘 것으로 보고 그 작업을 다시 줄 세워요."""
        c = None
        last = None
        moved = time.time()
        while not self.stop_ev.wait(BEAT):
            on, job = self.beat_on, self.job
            if not on or not job:
                last = None
                continue
            cur = (on, job.get('pct'), job.get('msg'))
            if cur != last:
                last, moved = cur, time.time()
            if time.time() - moved > BEAT_GIVE_UP:
                continue
            try:
                if c is None:
                    c = self.cloud()
                if on[0] == 'task':
                    c.task_progress(on[1], job.get('pct') or 0, job.get('msg') or '', force=True)
                else:
                    c.progress(on[1], job.get('pct') or 0, job.get('msg') or '', force=True)
                # 오래 걸리는 일을 하는 동안에도 2분마다 인사해서 영문법 자료 올리기 요청을 받아요 (1.10.0)
                if time.time() - self.last_hello > 120:
                    self.hello(c, force=True)
            except Exception:
                c = None  # 연결이 바뀌었거나 강의가 지워졌을 수 있어요. 다음에 새로 연결해요

    # ------------------------------------------------------------ Claude API 크레딧 기다리기 (1.6.4)
    def hold_for_credit(self, c, what, err):
        """크레딧이 없어서 멈춘 일을 실패로 두지 않고 다시 줄 세운 뒤, 크레딧이 생길 때까지 Claude 일을 멈춰 둬요.
        what: ('lecture', 강의 번호) 또는 ('task', 작업 번호)"""
        first = not self.credit_wait
        if first:
            self.credit_wait = time.time()
        self.credit_probe_at = time.time() + CREDIT_PROBE
        kind, ident = what
        try:
            if kind == 'lecture':
                c.wait_lecture(ident)
            else:
                c.wait_task(ident)
        except LectureGone:
            pass
        except CloudError:
            # 사이트가 기다리기를 모르거나 연결이 끊겼으면 예전처럼 실패로 알려요 (다시 연결되면 사이트가 크레딧 때문에 멈춘 일을 다시 줄 세워요)
            if kind == 'lecture':
                c.fail(ident, str(err))
            else:
                c.task_fail(ident, str(err))
        if first:
            self.log('Claude API 크레딧이 없어서 대본과 문제 만들기를 멈춰 둘게요. 충전하면 몇 분 안에 저절로 이어서 만들어요. 영상, 자막, 학생 이름 목소리는 그동안에도 만들어요.', 'warn')
            self.status = CREDIT_STATUS
            try:
                self.hello(c, force=True)
            except CloudError:
                pass

    def check_credit(self, c):
        """크레딧을 기다리는 중이면 가끔 아주 짧게 물어봐서, 다시 생겼으면 멈춰 둔 일을 이어서 만들어요"""
        if not self.credit_wait or time.time() < self.credit_probe_at:
            return
        self.credit_probe_at = time.time() + CREDIT_PROBE
        if not claude.credit_state(self.settings):
            return
        self.credit_wait = 0.0
        self.resume = True
        self.status = '대기 중'
        self.log('Claude API 크레딧이 다시 생겼어요. 멈춰 둔 대본과 문제를 이어서 만들어요.')
        try:
            self.hello(c, force=True)
        except CloudError:
            pass

    # ------------------------------------------------------------ 엔진 환경 바꾸기 (1.9.2)
    def maybe_envfix(self, c):
        """파이썬 3.14 이상 환경이면 쉬는 동안 파이썬 3.12 환경을 만들어 새 창에서 다시 켜고 이 엔진은 끝내요 (envfix.py)"""
        if not envfix.due():
            return False
        self.status = '엔진 환경을 파이썬 3.12로 바꾸는 중'
        try:
            self.hello(c, force=True)
        except CloudError:
            pass
        if envfix.run(self.settings, log=self.log):
            self.exit_code = 0
            self.stop_ev.set()
            return True
        self.status = self.idle_status()
        return False

    # ------------------------------------------------------------ 자동 업데이트
    def maybe_update(self, c, force=False):
        if updater.disabled() or (not force and not self.settings.get('auto_update', True)):
            return False
        if not force and time.time() - self.last_update_check < 1800:
            return False
        self.last_update_check = time.time()
        try:
            m, changed = updater.check(c)
        except CloudError as e:
            if force:
                self.log(f'새 버전을 확인하지 못했어요: {e}', 'warn')
            return False
        self.update_info = {'version': m.get('version'), 'build': m.get('build'), 'pending': len(changed), 'checked': time.time()}
        if not changed:
            if force:
                self.log('지금이 최신 버전이에요.')
            return False
        self.status = f'새 버전 {m.get("version")}으로 바꾸는 중'
        self.log(f'새 버전 {m.get("version")}이 있어서 업데이트해요 (파일 {len(changed)}개).')
        try:
            updater.apply(c, m, changed, log=self.log)
        except (updater.UpdateError, CloudError, OSError) as e:
            self.log(f'업데이트하지 못했어요: {e}', 'error')
            return False
        self.log('업데이트를 마쳤어요. 엔진을 다시 켤게요.')
        self.exit_code = updater.RESTART_CODE
        self.stop_ev.set()
        return True

    # ------------------------------------------------------------ 쉬는 동안: 학생 이름 목소리
    def idle_work(self, c):
        if time.time() - self.last_names < 60:
            return
        self.last_names = time.time()
        try:
            self.make_names(c)
        except CloudError as e:
            self.log(f'학생 이름 목소리를 만들지 못했어요: {e}', 'warn')
        except Exception as e:
            self.log(f'학생 이름 목소리를 만들지 못했어요: {e}', 'warn')

    def make_names(self, c):
        items = c.names_missing()
        made = 0
        for it in items:
            spec = it.get('voice') or {}
            if not tts.can_speak(spec, self.settings):
                k = spec.get('k')
                if k not in self.name_note:
                    self.name_note.add(k)
                    self.log(f'  · "{spec.get("label")}" 목소리의 API 키가 없어서 학생 이름 목소리를 만들 수 없어요.', 'warn')
                continue
            s = tts.settings_for(spec, self.settings)
            base = config.work_dir() / f"name-{it['user_id']}-{spec['k']}"
            wav, m4a = base.with_suffix('.wav'), base.with_suffix('.m4a')
            try:
                raw = tts.synth(f"{it['text']},", s)
                if spec.get('provider') == 'test':
                    shutil.copy(raw, wav)
                else:
                    tts.trim_silence(raw, wav)
                    if tts.wav_seconds(wav) < 0.15:
                        shutil.copy(raw, wav)
                tts.to_m4a(wav, m4a)
                c.put_name(it['user_id'], spec['k'], it['text'], m4a.read_bytes())
                made += 1
            except LectureGone:
                continue
            finally:
                for f in (wav, m4a):
                    try:
                        f.unlink()
                    except OSError:
                        pass
            if self.stop_ev.is_set() or made >= 30:
                break
        if made:
            self.log(f'학생 이름 목소리 {made}개를 만들었어요.')

    # ------------------------------------------------------------ 강의 만들기
    def handle(self, c, job):
        lid = job['lecture_id']
        stage = job['stage']
        title = job.get('title') or ''
        kind = '대본' if stage == 'script' else '영상'
        self.job = {'id': lid, 'title': title, 'stage': stage, 'pct': 0, 'msg': '시작했어요', 'started': time.time()}
        self.beat_on = ('lecture', lid)
        self.status = f'{kind} 만드는 중: {title}'
        self.log(f'[{lid}번] {title} — {kind} 만들기를 시작해요.')
        try:
            self.hello(c, force=True)
        except CloudError:
            pass

        def prog(p, msg):
            self.job.update(pct=int(p), msg=msg)
            c.progress(lid, p, msg)

        started = time.time()
        try:
            if stage == 'script':
                self.make_script(c, job, prog)
            else:
                self.make_video(c, job, prog)
            self.done_count += 1
            self.log(f'[{lid}번] {kind} 완성 ({int(time.time() - started)}초 걸림)')
        except LectureGone:
            self.log(f'[{lid}번] 선생님이 강의를 지워서 작업을 멈췄어요.', 'warn')
        except (scriptgen.ScriptError, tts.TTSError, media.MediaError, CloudError) as e:
            if claude.is_credit_error(e):
                self.log(f'[{lid}번] {kind}: Claude API 크레딧이 없어서 다시 차례를 기다려요.', 'warn')
                self.hold_for_credit(c, ('lecture', lid), e)
            else:
                self.log(f'[{lid}번] 실패: {e}', 'error')
                c.fail(lid, str(e))
        except Exception as e:
            self.log(f'[{lid}번] 실패: {e}\n{traceback.format_exc()}', 'error')
            c.fail(lid, f'제작 엔진에서 문제가 생겼어요: {e}')
        finally:
            self.beat_on = None
            self.job = None
            self.status = self.idle_status()
            self.last_hello = 0

    def explain_text(self, c, lid, ex, prog):
        """내 설명 영상이나 녹음 (1.8.0): 받아 적은 글이 있으면 그대로, 없으면 받아서 받아 적고 사이트에 남겨요."""
        text = str(ex.get('text') or '').strip()
        if text:
            self.log(f'  · 내 설명: 전에 받아 적은 글을 써요 ({len(text):,}자)')
            return text
        if not ex.get('has_file', True):
            raise scriptgen.ScriptError('내 설명 파일을 찾을 수 없어요. 새 강의에서 다시 올려 주세요.')
        work = config.work_dir() / f'explain-{lid}-{int(time.time())}'
        work.mkdir(parents=True, exist_ok=True)
        try:
            name = str(ex.get('name') or 'explain')
            ext = name.rsplit('.', 1)[-1].lower() if '.' in name and len(name.rsplit('.', 1)[-1]) <= 5 else 'bin'
            prog(2, '내 설명 파일 받는 중')
            src = c.download_material(ex['id'], work / f'src.{ext}', on_progress=lambda f: prog(2 + int(f * 6), f'내 설명 파일 받는 중 ({int(f * 100)}%)'))
            prog(8, '말소리 꺼내는 중')
            try:
                tts.run_ffmpeg(['-i', str(src), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(work / 'audio.wav')])
            except Exception as e:
                raise scriptgen.ScriptError(f'내 설명 파일에서 소리를 꺼내지 못했어요. MP4, MOV, M4A, MP3, WAV 파일로 올려 주세요. ({str(e)[:160]})')
            dur = tts.wav_seconds(work / 'audio.wav')
            try:
                segs = stt.transcribe(
                    work / 'audio.wav',
                    name=self.settings.get('whisper_model') or 'large-v3-turbo',
                    progress=lambda f: prog(10 + int(f * 20), f'내 설명을 받아 적는 중 ({int(f * 100)}%)'),
                    on_msg=lambda m: prog(9, m),
                    duration=dur,
                )
            except stt.STTError as e:
                raise scriptgen.ScriptError(str(e))
            # 말이 3초 넘게 끊긴 곳은 줄을 바꿔서 Claude가 설명의 마디를 알아보게 해요
            lines, last = [], None
            for x in segs:
                t = str(x.get('text') or '').strip()
                if not t:
                    continue
                if lines and last is not None and float(x.get('s') or 0) - last < 3:
                    lines[-1] += ' ' + t
                else:
                    lines.append(t)
                last = float(x.get('e') or 0)
            text = '\n'.join(lines).strip()
            if len(text) < 30:
                raise scriptgen.ScriptError('내 설명 파일에서 말소리를 거의 찾지 못했어요. 소리가 잘 들리는 파일로 다시 올려 주세요.')
            try:
                c.material_text(ex['id'], text)
            except CloudError:
                pass  # 남기지 못해도 이번 대본은 만들어요
            self.log(f'  · 내 설명 받아 적기: {int(dur // 60)}분 {int(dur % 60)}초, {len(text):,}자')
            return text
        finally:
            if not self.settings.get('keep_work'):
                shutil.rmtree(work, ignore_errors=True)

    def make_script(self, c, job, prog):
        # 내 설명 영상이나 녹음이 있으면 먼저 받아 적어요 (진행 30%까지), 대본 쓰기는 그 뒤로
        base = 0
        if job.get('explain'):
            job['explain_text'] = self.explain_text(c, job['lecture_id'], job['explain'], prog)
            base = 30
        step = (lambda p: base + int(p * (100 - base) / 100)) if base else (lambda p: p)
        prog(step(3), 'Claude가 지문을 분석하는 중')
        academy = self.academy.get('academy_name') or '우리 학원'
        style = self.academy.get('board_style') or {}
        script, warnings, usage = scriptgen.generate(job, self.settings, academy, on_progress=lambda p: prog(step(p), f'Claude가 대본을 쓰는 중 ({p}%)'), style=style, log=self.log,
                                                      on_review=lambda: prog(step(4), 'Claude가 자료를 검토하는 중'), solve=self.academy.get('solve_rules'))
        mat = script.get('material') or {}
        if mat:
            self.log(f'  · 자료 검토: 소제목 {mat.get("headings", 0)}개, 뺀 문장 {len(mat.get("removed") or [])}개, 지운 군더더기 {len(mat.get("cuts") or [])}개')
        for w in warnings:
            self.log(f'  · {w}', 'warn')
        if usage is not None:
            think = getattr(getattr(usage, 'output_tokens_details', None), 'thinking_tokens', None)
            self.log(f'  · Claude 사용량: 입력 {getattr(usage, "input_tokens", "?")}, 출력 {getattr(usage, "output_tokens", "?")} 토큰' + (f' (생각하기 {think})' if think else ''))
        chars = sum(len(x['say']) for x in script['steps'])
        c.send_script(job['lecture_id'], script, script.get('title', ''))
        calls = sum(x['say'].count('{호명}') for x in script['steps'])
        self.log(f'  · 대본: "{script["title"]}" {len(script["steps"])}단계, {chars:,}자, 이름 부르기 {calls}번')

    def make_video(self, c, job, prog):
        from playwright.sync_api import sync_playwright

        lid = job['lecture_id']
        script = job.get('script')
        if not script or not script.get('steps'):
            raise media.MediaError('대본이 없어서 영상을 만들 수 없어요. 대본부터 다시 만들어 주세요.')
        s = dict(self.settings)
        options = job.get('options') or {}
        call = options.get('call_names', True) is not False
        work = config.work_dir() / f'{lid}-{int(time.time())}'
        work.mkdir(parents=True, exist_ok=True)
        opts = {
            'academy': self.academy.get('academy_name') or '',
            'header': self.academy.get('header_text') or job.get('source') or script.get('source') or '',
            'logo': f'{c.origin}/media/logo' if self.academy.get('has_logo') else None,
            'style': self.academy.get('board_style') or {},
        }
        try:
            prog(2, '목소리 만드는 중')
            audio, generic = media.build_audio(script, s, progress=lambda f: prog(2 + int(f * 33), f'목소리 만드는 중 ({int(f * 100)}%)'), call_names=call)
            secs = sum(u['dur'] for st in audio for u in st)
            self.log(f'  · 목소리 {sum(1 for st in audio for u in st if not u.get("slot"))}개 완성 ({media.unit_mode(s)} 단위), 말하는 시간 {int(secs // 60)}분 {int(secs % 60)}초')
            with sync_playwright() as pw:
                browser = media.launch_browser(pw, s)
                try:
                    # 자막을 쓰는 강의는 화면 아래 띠를 자막 자리로 비워 둬요 (1.12.2, 원장님 11/22 '그래 써'). 예전 사이트는 이 값을 모르고 지나가요
                    ctx, page, info = media.open_board(browser, c.origin, script, {**opts, 'capSafe': options.get('captions', True) is not False})
                    for p in info.get('problems') or []:
                        self.log(f'  · {p.get("n")}번 문장 표시 "{p.get("text")}" — {p.get("why")}', 'warn')
                    tl = media.build_timeline(script, audio, info['cams'], info['order'], info.get('durs'), captions=options.get('captions', True) is not False, generic=generic)
                    media.write_audio(tl['segs'], work / 'audio.wav')
                    prog(36, '판서 장면 찍는 중')
                    frames, took = media.render_frames(page, tl, work / 'frames', progress=lambda f: prog(36 + int(f * 34), f'판서 장면 찍는 중 ({int(f * 100)}%)'))
                    self.log(f'  · 판서 장면 {len(frames)}장 ({int(took)}초)')
                    media.make_thumb(page, script, work / 'thumb.jpg')
                    ctx.close()
                    prog(71, '영상 합치는 중')
                    media.encode_video(frames, work / 'audio.wav', work / 'lecture.mp4', tl['total'], progress=lambda f: prog(71 + int(f * 17), f'영상 합치는 중 ({int(f * 100)}%)'))
                    prog(89, '판서노트·연습지 만드는 중')
                    media.make_note_pdf(browser, c.origin, script, opts, work / 'note.pdf')
                    if options.get('practice', True) is not False:
                        media.make_practice_pdf(browser, c.origin, script, opts, work / 'practice.pdf')
                finally:
                    browser.close()
            dur = round(tl['total'], 2)
            size = (work / 'lecture.mp4').stat().st_size
            self.log(f'  · 영상 {int(dur // 60)}분 {int(dur % 60)}초, {size / 1024 / 1024:.0f}MB, 이름 부르는 자리 {len(tl["slots"])}곳')
            prog(91, '영상 올리는 중')
            c.upload(lid, 'video', work / 'lecture.mp4', duration=dur, on_progress=lambda f: prog(91 + int(f * 6), f'영상 올리는 중 ({int(f * 100)}%)'))
            prog(97, '썸네일·PDF 올리는 중')
            c.upload(lid, 'thumb', work / 'thumb.jpg')
            c.upload(lid, 'note', work / 'note.pdf')
            if (work / 'practice.pdf').exists():
                c.upload(lid, 'practice', work / 'practice.pdf')
            c.done(lid, dur, voice=tts.voice_spec(s, options.get('tone')), name_slots=tl['slots'], chapters=media.chapters_of(script, tl.get('starts')))
            prog(100, '완성')
            self.last_names = 0  # 새 강의를 볼 학생들 이름 목소리를 바로 만들어요
        finally:
            if not s.get('keep_work'):
                shutil.rmtree(work, ignore_errors=True)

    # ------------------------------------------------------------ 자막·요약 작업
    def handle_task(self, c, task):
        tid, kind, lid = task['id'], task['kind'], task['lecture_id']
        title = task.get('title') or ''
        label = {'transcribe': '자막', 'summarize': 'AI 요약', 'quiz': '확인 문제', 'bank': '문제 은행', 'read': '사진에서 지문 읽기', 'ltwrite': '레벨테스트 라이팅 채점',
                 'listen_check': '녹음 확인', 'listen_build': '듣기 평가', 'listen_tts': '듣기 음원', 'listen_fetch': 'EBS 듣기 음원 받기', 'claude_json': '단어 자료'}.get(kind, kind)
        self.job = {'id': lid, 'title': title, 'stage': kind, 'pct': 0, 'msg': '시작했어요', 'started': time.time()}
        self.beat_on = ('task', tid)
        self.status = f'레벨테스트 라이팅 채점하는 중: {title}' if kind == 'ltwrite' else f'학생 녹음 확인하는 중: {title}' if kind == 'listen_check' else f'EBS 듣기 음원 받는 중: {title}' if kind == 'listen_fetch' else f'{label} 만드는 중: {title}'
        if kind == 'ltwrite':
            self.log(f'{title} 레벨테스트 라이팅 채점을 시작해요.')
        elif kind == 'listen_check':
            self.log(f'{title}을 시작해요.')
        else:
            self.log(f'[{lid}번] {title} — {label} 만들기를 시작해요.' if lid else f'{label}를 시작해요.')

        def prog(p, msg):
            self.job.update(pct=int(p), msg=msg)
            c.task_progress(tid, p, msg)

        tag = f'[{lid}번] ' if lid else ''
        started = time.time()
        try:
            if kind == 'transcribe':
                self.make_subtitle(c, task, prog)
            elif kind == 'summarize':
                self.make_summary(c, task, prog)
            elif kind == 'quiz':
                self.make_quiz(c, task, prog)
            elif kind == 'bank':
                self.make_bank(c, task, prog)
            elif kind == 'read':
                self.read_material(c, task, prog)
            elif kind == 'ltwrite':
                self.score_writing(c, task, prog)
            elif kind == 'listen_check':
                listen.check(c, task, self.settings, prog, log=self.log)
            elif kind == 'listen_build':
                listen.build(c, task, self.settings, prog, log=self.log)
            elif kind == 'listen_tts':
                listen.make_audio(c, task, self.settings, prog, log=self.log)
            elif kind == 'listen_fetch':
                listen.fetch_audio(c, task, self.settings, prog, log=self.log)
            elif kind == 'claude_json':
                ask.run(c, task, self.settings, prog, log=self.log)
            else:
                raise media.MediaError(f'모르는 작업이에요: {kind}')
            self.done_count += 1
            self.log(f'{tag}{label} 완성 ({int(time.time() - started)}초 걸림)')
        except LectureGone as e:
            self.log(f'{tag}작업이 취소됐어요.', 'warn')
            if kind == 'read':
                c.task_fail(tid, str(e))  # 선생님이 사진을 지웠으면 기다리지 않게 실패로 알려요
        except (stt.STTError, scriptgen.ScriptError, media.MediaError, tts.TTSError, CloudError) as e:
            if claude.is_credit_error(e):
                self.log(f'{tag}{label}: Claude API 크레딧이 없어서 다시 차례를 기다려요.', 'warn')
                self.hold_for_credit(c, ('task', tid), e)
            else:
                self.log(f'{tag}{label} 실패: {e}', 'error')
                c.task_fail(tid, str(e))
        except Exception as e:
            self.log(f'{tag}{label} 실패: {e}\n{traceback.format_exc()}', 'error')
            c.task_fail(tid, f'제작 엔진에서 문제가 생겼어요: {e}')
        finally:
            self.beat_on = None
            self.job = None
            self.status = self.idle_status()

    def make_subtitle(self, c, task, prog):
        lid = task['lecture_id']
        work = config.work_dir() / f'stt-{lid}-{int(time.time())}'
        work.mkdir(parents=True, exist_ok=True)
        try:
            prog(2, '영상 받는 중')
            video = c.download_video(lid, work / 'video.mp4', on_progress=lambda f: prog(2 + int(f * 12), f'영상 받는 중 ({int(f * 100)}%)'))
            prog(15, '말소리 꺼내는 중')
            tts.run_ffmpeg(['-i', str(video), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(work / 'audio.wav')])
            dur = tts.wav_seconds(work / 'audio.wav')
            segs = stt.transcribe(
                work / 'audio.wav',
                name=self.settings.get('whisper_model') or 'large-v3-turbo',
                progress=lambda f: prog(20 + int(f * 70), f'받아 적는 중 ({int(f * 100)}%)'),
                on_msg=lambda m: prog(18, m),
                duration=dur,
            )
            if not segs:
                raise stt.STTError('영상에서 말소리를 찾지 못했어요.')
            (work / 'sub.vtt').write_text(stt.to_vtt(segs), encoding='utf-8')
            prog(93, '자막 올리는 중')
            c.upload(lid, 'subtitle', work / 'sub.vtt')
            c.task_done(task['id'], transcript=[{'s': x['s'], 'e': x['e'], 'text': x['text']} for x in segs])
            self.log(f'  · 자막 {len(segs)}줄')
            prog(100, '완성')
        finally:
            if not self.settings.get('keep_work'):
                shutil.rmtree(work, ignore_errors=True)

    def make_quiz(self, c, task, prog):
        prog(5, 'Claude가 강의를 읽고 확인 문제를 만드는 중')
        quiz = quizgen.generate(task, self.settings, self.academy.get('academy_name') or '', on_progress=prog, log=self.log)
        n = len(quiz.get('items') or [])
        prog(92, f'확인 문제 {n}개 올리는 중')
        c.task_done(task['id'], quiz=quiz)
        prog(100, '완성')

    def make_bank(self, c, task, prog):
        bank = bankgen.generate(task, self.settings, fetch_seed=c.material, on_progress=prog, log=self.log)
        n = len(bank.get('items') or [])
        prog(92, f'문제 {n}개를 문제 은행에 넣는 중')
        c.task_done(task['id'], bank=bank)
        prog(100, '완성')

    def read_material(self, c, task, prog):
        out = reader.read(task.get('files') or [], c.material, self.settings, on_progress=prog, log=self.log, mode=task.get('mode') or 'passage')
        self.log(f'  · 지문 {len(out["passage"])}자를 읽었어요' + (f' ({out["note"]})' if out.get('note') else ''))
        c.task_done(task['id'], read=out)
        prog(100, '완성')

    def score_writing(self, c, task, prog):
        """레벨테스트 라이팅을 Claude로 채점해서 올려요. 선생님은 강의실에서 점수를 고칠 수 있어요."""
        out, model = ltscore.score(task, self.settings, on_progress=prog, log=self.log)
        n = len(out.get('items') or [])
        e = out.get('essay')
        self.log(f'  · 조건 영작 {n}문항' + (f', 글쓰기 {sum(e.get(k, 0) for k in ltscore.RUBRIC_KEYS)}/20점' if e else '') + '을 채점했어요')
        c.task_done(task['id'], lt=out, model=model)
        prog(100, '완성')

    def make_summary(self, c, task, prog):
        from playwright.sync_api import sync_playwright

        lid = task['lecture_id']
        prog(5, 'Claude가 강의 내용을 읽는 중')
        raw = summarize.generate(task, self.settings, self.academy.get('academy_name') or '')
        prog(65, '요약 연습지 만드는 중')
        work = config.work_dir() / f'sum-{lid}-{int(time.time())}'
        work.mkdir(parents=True, exist_ok=True)
        try:
            if task.get('tool') == 'manual':
                opts = {
                    'academy': self.academy.get('academy_name') or '',
                    'header': self.academy.get('header_text') or task.get('source') or '',
                    'logo': f'{c.origin}/media/logo' if self.academy.get('has_logo') else None,
                    'style': self.academy.get('board_style') or {},
                }
                with sync_playwright() as pw:
                    browser = media.launch_browser(pw, self.settings)
                    try:
                        media.make_study_pdf(browser, c.origin, {'title': task.get('title'), 'source': task.get('source'), 'summary': raw}, opts, work / 'study.pdf')
                    finally:
                        browser.close()
                prog(90, '연습지 올리는 중')
                c.upload(lid, 'practice', work / 'study.pdf')
            c.task_done(task['id'], summary=raw)
            prog(100, '완성')
        finally:
            if not self.settings.get('keep_work'):
                shutil.rmtree(work, ignore_errors=True)
