"""아이비 리스닝 (1.9.0): 듣기 평가 만들기와 학생 녹음 확인

- check: 학생이 따라읽기, 쉐도잉으로 올린 녹음을 받아 적어(faster-whisper) 대본과 얼마나 같은지 점수를 매겨요.
  사이트는 통과한 녹음과 못 한 녹음 모두 확인이 끝나면 지워요(학생은 다시 하라는 안내만 받아요).
- build: 선생님이 올린 모의고사 듣기 mp3와 문제지, 대본, 해설 PDF로 듣기 평가를 만들어요.
  Claude가 PDF에서 듣기 문항(발문, 보기, 정답, 대본)을 읽고, 음원의 쉬는 구간으로 대본 줄마다 시간을 맞춰요(gapalign, 1.9.9).
  미심쩍은 문항이 있고 이 PC에서 받아쓰기가 되면 그 문항만 음원을 받아 적어 다시 맞춰요.
  PDF가 없으면 받아 적은 말과 '1번', '2번' 안내로 문항을 나눠요. 문제지 쪽 그림도 만들어 올려요(학생 화면).
- make_audio: 새로 만든 듣기와 지문 듣기의 대본을 무료 목소리(Edge)로 읽어 음원을 만들어요.
"""

import base64
import difflib
import json
import re
import shutil
import time

from . import claude, config, gapalign, stt, tts
from .cloud import CloudError, LectureGone
from .quizgen import _errors
from .scriptgen import ScriptError

NUMS = {
    'zero': '0', 'one': '1', 'two': '2', 'three': '3', 'four': '4', 'five': '5', 'six': '6', 'seven': '7', 'eight': '8', 'nine': '9', 'ten': '10',
    'eleven': '11', 'twelve': '12', 'thirteen': '13', 'fourteen': '14', 'fifteen': '15', 'sixteen': '16', 'seventeen': '17', 'eighteen': '18',
    'nineteen': '19', 'twenty': '20', 'thirty': '30', 'forty': '40', 'fifty': '50', 'sixty': '60', 'seventy': '70', 'eighty': '80', 'ninety': '90', 'hundred': '100',
}


def norm_words(s):
    """대소문자, 문장부호는 보지 않아요. 마침표는 지우고(a.m. = am), 숫자 말은 숫자로 (사이트 normText 와 같아요)"""
    s = str(s or '').lower().replace('’', "'").replace('‘', "'").replace('`', "'").replace('.', '')
    s = re.sub(r"[^a-z0-9'\s]", ' ', s)
    return [NUMS.get(w, w) for w in s.split()]


def score_text(heard, target):
    """받아 적은 말이 대본과 얼마나 같은지 (100점). 대본 낱말을 얼마나 말했는지를 크게, 덧붙인 말은 조금만 봐요"""
    a, b = norm_words(heard), norm_words(target)
    if not a or not b:
        return 0
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    m = sum(x.size for x in sm.get_matching_blocks())
    if not m:
        return 0
    recall, precision = m / len(b), m / len(a)
    return int(round(100 * (0.75 * recall + 0.25 * precision)))


def _download_one(c, url, path, on_progress=None):
    """한 줄로 받기 (크기를 모르거나 작은 파일)"""
    import requests

    try:
        with c.s.get(url, stream=True, timeout=(20, 300)) as r:
            if r.status_code == 404:
                raise LectureGone('파일이 없어요. 선생님이 지웠을 수 있어요.', 404, 'gone')
            if r.status_code >= 400:
                raise CloudError(f'파일을 받지 못했어요 ({r.status_code}).', r.status_code)
            total = int(r.headers.get('Content-Length') or 0)
            got = 0
            with open(path, 'wb') as f:
                for chunk in r.iter_content(1024 * 1024):
                    f.write(chunk)
                    got += len(chunk)
                    if on_progress and total:
                        on_progress(got / total)
    except requests.RequestException as e:
        raise CloudError(f'파일을 받는 중에 연결이 끊겼어요 ({e.__class__.__name__}).')
    return path


# 학원 PC에서 사이트까지 길이 멀면(인터넷 회사에 따라 사이트가 미국 LA를 거쳐 와요) 한 줄로 받을 때 아주 느려서(초당 10~150KB),
# 큰 파일은 크기를 알아본 뒤 여러 줄로 나눠 동시에 받아요(1.9.10).
# 1.9.12: 줄 하나가 아주 느려지면(초당 몇 KB) 그 줄 하나 때문에 30분 넘게 끝나지 않았어요. 그래서 파일을 1MB 안팎의 작은 조각으로
# 나눠 여덟 줄이 차례로 가져가고, 조각을 받는 줄이 8초 넘게 느리면 새로 연결해 받은 데부터 다시 받아요.
# 남은 조각이 없으면 쉬는 줄이 아직 덜 받은 조각을 같이 받아서(세 줄까지, 먼저 끝낸 쪽이 이겨요) 느린 줄 하나를 기다리지 않아요.
PARTS = 8
PART_MIN = 1 << 20
SLOW_BPS = 8 * 1024  # 이보다 느리게 8초 넘게 받으면 새로 연결해요
SLOW_AFTER = 8


def _download(c, url, path, on_progress=None):
    import threading

    import requests

    try:
        with c.s.get(url, headers={'Range': 'bytes=0-0'}, stream=True, timeout=(20, 60)) as r:
            if r.status_code == 404:
                raise LectureGone('파일이 없어요. 선생님이 지웠을 수 있어요.', 404, 'gone')
            if r.status_code >= 400:
                raise CloudError(f'파일을 받지 못했어요 ({r.status_code}).', r.status_code)
            cr = r.headers.get('Content-Range') or ''
            size = int(cr.rsplit('/', 1)[1]) if r.status_code == 206 and re.search(r'/\d+$', cr) else 0
    except requests.RequestException as e:
        raise CloudError(f'파일을 받는 중에 연결이 끊겼어요 ({e.__class__.__name__}).')
    if size < 2 * PART_MIN:
        return _download_one(c, url, path, on_progress)
    step = max(PART_MIN // 2, min(2 * PART_MIN, size // 24))
    starts = list(range(0, size, step))
    n = len(starts)
    ends = [min(size, a + step) for a in starts]
    best = list(starts)  # 조각마다 처음부터 여기까지는 다 받았어요 (같이 받는 줄 가운데 가장 많이 받은 곳)
    done = [False] * n
    owners = [0] * n
    nxt = [0]
    errs = []
    lock = threading.Lock()
    with open(path, 'wb') as f:
        f.truncate(size)

    def take():
        with lock:
            if errs:
                return None
            while nxt[0] < n:
                k = nxt[0]
                nxt[0] += 1
                if not done[k]:
                    owners[k] += 1
                    return k, best[k]
            # 남은 조각이 없어요: 아무도 안 받는 조각, 아니면 가장 많이 남은 조각을 같이 받아요
            cands = [(ends[k] - best[k], k) for k in range(n) if not done[k] and (owners[k] == 0 or (owners[k] < 3 and ends[k] - best[k] > 64 * 1024))]
            if not cands:
                return None
            k = max(cands)[1]
            owners[k] += 1
            return k, best[k]

    def work():
        s = requests.Session()
        s.headers.update(c.s.headers)
        with open(path, 'r+b') as f:
            while not errs and not all(done):
                got = take()
                if got is None:
                    time.sleep(0.5)
                    continue
                k, p = got
                fails = 0
                try:
                    while not done[k] and not errs and p < ends[k]:
                        p0, t0, slow = p, time.time(), False
                        try:
                            with s.get(url, headers={'Range': f'bytes={p}-{ends[k] - 1}'}, stream=True, timeout=(15, 20)) as r:
                                if r.status_code != 206:
                                    raise CloudError(f'파일을 받지 못했어요 ({r.status_code}).', r.status_code)
                                f.seek(p)
                                for data in r.iter_content(4096):
                                    if done[k] or errs:
                                        break
                                    if not data:
                                        continue
                                    data = data[:ends[k] - p]
                                    f.write(data)
                                    p += len(data)
                                    with lock:
                                        if p > best[k]:
                                            best[k] = p
                                    if p >= ends[k]:
                                        break
                                    el = time.time() - t0
                                    if el > SLOW_AFTER and (p - p0) / el < SLOW_BPS:
                                        slow = True
                                        break
                            fails = 0 if p > p0 else fails + 1
                        except (requests.RequestException, CloudError) as e:
                            fails = 0 if p > p0 else fails + 1
                            if fails > 8:
                                errs.append(e)
                                return
                            time.sleep(min(10, fails))
                        if slow and owners[k] > 1:
                            break  # 다른 줄이 같은 조각을 받고 있으면 맡기고 다른 조각으로 가요
                    if p >= ends[k]:
                        f.flush()
                        with lock:
                            done[k] = True
                finally:
                    with lock:
                        owners[k] -= 1

    threads = [threading.Thread(target=work, name=f'dl{i}', daemon=True) for i in range(min(PARTS, n))]
    for t in threads:
        t.start()
    while True:
        alive = [t for t in threads if t.is_alive()]
        if not alive:
            break
        alive[0].join(timeout=2.0)
        if on_progress:
            with lock:
                got = sum((ends[k] - starts[k]) if done[k] else (best[k] - starts[k]) for k in range(n))
            on_progress(min(1.0, got / size))
    if errs or not all(done):
        raise CloudError(f'파일을 받는 중에 연결이 여러 번 끊겼어요 ({errs[0] if errs else "덜 받았어요"}).')
    return path


def _put(c, url, data, ctype, params):
    """파일 하나를 강의실에 올려요.

    1.11.3: 파일을 통째로 한 번에 보내면 파이썬이 보내기 전체를 연결 시간 한도(20초) 안에 끝내야 해서,
    인터넷이 잠깐 느릴 때 큰 음원(20MB 안팎)이 20초쯤에서 'ConnectionError' 로 끊겼어요.
    그래서 파일처럼 조금씩(8KB) 읽어 보내요. 조각마다 20초 한도라 느려도 이어서 보내요.
    """
    import io

    import requests

    last = None
    for i in range(4):
        try:
            body = io.BytesIO(data) if isinstance(data, (bytes, bytearray)) else data
            r = c.s.put(url, data=body, headers={'Content-Type': ctype}, params=params, timeout=(20, 600))
            if r.status_code < 400:
                return r.json()
            if r.status_code == 404:
                raise LectureGone('듣기가 지워졌어요.', 404, 'gone')
            last = CloudError(f'파일을 올리지 못했어요 ({r.status_code}).', r.status_code)
        except requests.RequestException as e:
            last = CloudError(f'파일을 올리는 중에 연결이 끊겼어요 ({e.__class__.__name__}).')
        time.sleep(2 * (i + 1))
    raise last


# 1.11.1: EBS 에 있는 듣기 음원을 엔진이 직접 받아 강의실에 올려요 (listen_fetch).
# 브라우저로는 EBS 음원 서버가 다른 사이트에서 받는 것을 막아서(CORS) 강의실 화면이 대신 받을 수 없어요.
# 강의실 연결 열쇠(c.s 의 Bearer)를 EBS 에 보내면 안 돼서 열쇠 없는 새 연결로 받고, EBS 주소만 받아요.
FETCH_HOSTS = ('ebs.co.kr', 'ebsi.co.kr')
FETCH_MAX = 90 * 1024 * 1024


def _fetch_ok(url):
    from urllib.parse import urlsplit

    u = urlsplit(str(url or ''))
    host = (u.hostname or '').lower()
    return u.scheme == 'https' and any(host == h or host.endswith('.' + h) for h in FETCH_HOSTS) and u.path.lower().endswith('.mp3')


def _fetch_external(url, path, on_progress=None):
    import requests
    from urllib.parse import urlsplit

    if not _fetch_ok(url):
        raise CloudError('EBS 음원 주소가 아니라서 받지 않았어요.')
    host = (urlsplit(url).hostname or '').lower()
    ref = 'https://www.ebsi.co.kr/' if host.endswith('ebsi.co.kr') else 'https://mid.ebs.co.kr/'
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'Referer': ref, 'Accept': 'audio/mpeg,audio/*;q=0.9,*/*;q=0.5'}
    last = None
    for i in range(3):
        try:
            with requests.Session() as s, s.get(url, headers=headers, stream=True, timeout=(20, 300), allow_redirects=True) as r:
                fh = (urlsplit(r.url).hostname or '').lower()
                if not any(fh == h or fh.endswith('.' + h) for h in FETCH_HOSTS):
                    raise CloudError('음원 주소가 EBS 밖으로 넘어가서 받지 않았어요.')
                if r.status_code >= 400:
                    raise CloudError(f'EBS 에서 음원을 받지 못했어요 ({r.status_code}).', r.status_code)
                total = int(r.headers.get('Content-Length') or 0)
                if total > FETCH_MAX:
                    raise CloudError('음원이 너무 커요.')
                got = 0
                with open(path, 'wb') as f:
                    for chunk in r.iter_content(1024 * 1024):
                        got += len(chunk)
                        if got > FETCH_MAX:
                            raise CloudError('음원이 너무 커요.')
                        f.write(chunk)
                        if on_progress and total:
                            on_progress(got / total)
            head = path.read_bytes()[:4]
            if not (head[:3] == b'ID3' or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)):
                raise CloudError('받은 파일이 mp3 음원이 아니에요.')
            return path
        except requests.RequestException as e:
            last = CloudError(f'EBS 에서 음원을 받는 중에 연결이 끊겼어요 ({e.__class__.__name__}).')
        except CloudError as e:
            if e.status and 400 <= e.status < 500:
                raise
            last = e
        time.sleep(3 * (i + 1))
    raise last


def fetch_audio(c, task, settings, prog, log=None):
    """listen_fetch: EBS 음원을 받아 길이를 재고 강의실에 올려요. 다 올리면 사이트가 문항 나누기(listen_build)를 줄 세워요"""
    test = task.get('test') or {}
    url = task.get('src') or ''
    work = _work(f'listen-fetch-{test.get("id")}')
    try:
        prog(3, 'EBS 에서 음원 받는 중')
        src = _fetch_external(url, work / 'audio.mp3', on_progress=lambda f: prog(3 + int(f * 70), f'EBS 에서 음원 받는 중 ({int(f * 100)}%)'))
        wav = work / 'audio.wav'
        tts.run_ffmpeg(['-i', str(src), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(wav)])
        dur = round(tts.wav_seconds(wav), 1)
        if dur < 30:
            raise CloudError('받은 음원이 너무 짧아요.')
        prog(80, '음원 올리는 중')
        _put(c, task['up'], src.read_bytes(), 'audio/mpeg', {'what': 'audio', 'duration': f'{dur:.1f}'})
        c.task_done(task['id'], duration=dur, msg=f'EBS 음원 {int(dur // 60)}분 {int(dur % 60)}초를 받았어요')
        if log:
            log(f'  · EBS 음원 {int(dur // 60)}분 {int(dur % 60)}초, {src.stat().st_size // 1024}KB')
        prog(100, '완성')
    finally:
        if not settings.get('keep_work'):
            shutil.rmtree(work, ignore_errors=True)


def _work(name):
    w = config.work_dir() / f'{name}-{int(time.time())}'
    w.mkdir(parents=True, exist_ok=True)
    return w


# 듣기 평가 만들기는 대본이 이미 있어서, 받아 적은 말로 대본 줄이 '몇 초에 나오는지'만 찾으면 돼요 (1.9.4).
# 그래서 먼저 작은 모델로 빠르게(beam 1) 받아 적어 대본 낱말과 차례로 짝지어 시간을 맞추고(align),
# 대본 낱말을 덜 찾았거나(GOOD 아래) 시간을 못 찾은 문항이 있으면 큰 모델로 한 번 더 정밀하게 맞춰 더 잘 맞은 쪽을 써요.
# 설정 listen_model 로 처음 모델을 바꿀 수 있어요
BUILD_MODEL = 'small'
GOOD = 0.85


def _model(settings, prog=None, fast=False):
    name = (settings.get('listen_model') or BUILD_MODEL) if fast else (settings.get('whisper_model') or 'large-v3-turbo')
    return stt.load_model(name, on_msg=(lambda m: prog(3, m)) if prog else None)


# ====================================================================== 학생 녹음 확인
def check(c, task, settings, prog, log=None):
    clips = task.get('clips') or []
    mode = task.get('mode') or 'follow'
    need = int((task.get('pass') or {}).get(mode) or (70 if mode == 'follow' else 60))
    model = _model(settings, prog)
    work = _work(f'rec-{task.get("rec")}')
    out = []
    try:
        for k, clip in enumerate(clips):
            prog(5 + int(k / max(1, len(clips)) * 90), f'녹음 듣는 중 ({k + 1}/{len(clips)})')
            src = work / f'c{clip["i"]}.bin'
            try:
                _download(c, clip['url'], src)
            except LectureGone:
                continue  # 학생이 그사이 다시 녹음했어요
            wav = work / f'c{clip["i"]}.wav'
            try:
                tts.run_ffmpeg(['-i', str(src), '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(wav)])
                secs = tts.wav_seconds(wav)
            except Exception:
                out.append({'i': clip['i'], 'key': clip.get('key'), 'ok': False, 'score': 0, 'heard': '', 'why': 'bad_file'})
                continue
            heard = ''
            if secs >= 0.4:
                segs, _ = model.transcribe(str(wav), language='en', vad_filter=True, beam_size=5, condition_on_previous_text=False, without_timestamps=True)
                heard = ' '.join((s.text or '').strip() for s in segs).strip()
            score = score_text(heard, clip.get('text') or '')
            ok = score >= need
            out.append({'i': clip['i'], 'key': clip.get('key'), 'ok': ok, 'score': score, 'heard': heard[:400], 'why': '' if ok else ('silent' if not heard else 'low')})
        passed = sum(1 for x in out if x['ok'])
        if log:
            log(f'  · 녹음 {len(out)}개 가운데 {passed}개 통과 (기준 {need}점)')
        c.task_done(task['id'], clips=out)
        prog(100, '완성')
    finally:
        if not settings.get('keep_work'):
            shutil.rmtree(work, ignore_errors=True)


# ====================================================================== 듣기 평가 만들기 (모의고사 mp3 + PDF)
TOOL = {
    'name': 'submit_listening',
    'description': '시험지 PDF에서 읽어 낸 영어 듣기 문항을 제출한다.',
    'input_schema': {
        'type': 'object',
        'required': ['questions'],
        'properties': {
            'questions': {
                'type': 'array',
                'description': '듣기 문항만, 문항 번호 차례대로',
                'items': {
                    'type': 'object',
                    'required': ['no'],
                    'properties': {
                        'no': {'type': 'integer', 'description': '문항 번호'},
                        'ask': {'type': 'string', 'description': '발문 그대로 (예: "다음을 듣고, 남자가 하는 말의 목적으로 가장 적절한 것을 고르시오.")'},
                        'choices': {'type': 'array', 'items': {'type': 'string'}, 'description': '보기 ①~⑤ 의 글 (기호는 빼고). 그림이나 표라서 글이 없으면 빈 배열'},
                        'picture': {'type': 'boolean', 'description': '보기가 그림이나 표면 true'},
                        'answer': {'type': 'integer', 'description': '정답 번호 1~5 (정답표나 해설에서). 모르면 0'},
                        'script': {
                            'type': 'array',
                            'description': '듣기 대본: 말 하나에 한 줄. 문항 안내(번호, 발문)는 빼고 영어로 말한 것만',
                            'items': {
                                'type': 'object',
                                'required': ['en'],
                                'properties': {
                                    'sp': {'type': 'string', 'description': '말한 사람: 남자 M, 여자 W, 소년 B, 소녀 G, 그 밖에는 빈 문자열'},
                                    'en': {'type': 'string', 'description': '영어 대사 그대로'},
                                    'ko': {'type': 'string', 'description': '우리말 해석이 인쇄돼 있으면 그대로. 없으면 빈 문자열'},
                                },
                            },
                        },
                    },
                },
            },
            'pages': {'type': 'array', 'items': {'type': 'integer'}, 'description': '문제지 PDF에서 듣기 문항이 인쇄된 쪽 번호 (1부터). 문제지가 없으면 빈 배열'},
            'note': {'type': 'string', 'description': '흐리거나 빠져서 확실하지 않은 것이 있으면 한 줄로. 없으면 빈 문자열'},
        },
    },
}

SYSTEM = """너는 영어 듣기 평가 자료를 정리하는 편집자다. 선생님이 올린 시험지 PDF(문제지, 정답과 해설, 듣기 대본)에서 듣기 문항만 찾아 옮긴다.
옮긴 내용은 학생이 앱에서 듣기를 풀고 바로 채점하는 데 쓰이니 한 글자도 틀리면 안 된다.

[옮기는 법]
- 듣기 문항만 옮긴다 (고등 모의고사는 보통 1~17번, 중학교 영어듣기능력평가는 보통 1~20번). 읽기 문항은 옮기지 않는다.
- 발문과 보기는 인쇄된 그대로 옮긴다. 보기의 ①~⑤ 기호는 빼고 글만 쓴다. 그림이나 표 보기는 choices 를 비우고 picture 를 true 로.
- 정답은 정답표나 해설에서 찾는다. 찾지 못하면 0.
- 대본은 해설이나 듣기 대본에 인쇄된 영어 대사를 말 하나에 한 줄씩, 철자와 문장부호를 그대로 옮긴다.
  M:, W: 같은 말한 사람 표시는 sp 로 옮기고 en 에는 넣지 않는다. 우리말 해석이 있으면 ko 에 같은 줄로 옮긴다.
- 대본에서 '번호. 발문' 같은 우리말 안내는 빼고 영어로 말한 것만 옮긴다.
- [Telephone rings.], [Pause] 같은 효과음과 무대 지시는 옮기지 않는다 (대사 안에 있으면 그 부분만 빼고 대사는 그대로).
- 한 대본으로 두 문항을 묻는 세트(예: 16~17번)는 대본을 앞 문항에만 한 번 넣고, 뒤 문항의 script 는 비운다.
- 문제지가 있으면 듣기 문항이 인쇄된 쪽 번호를 pages 에 적는다."""


def _read_pdfs(pdfs, test, settings, log=None):
    import anthropic

    key = (settings.get('claude_key') or '').strip()
    if not key:
        raise ScriptError('Claude API 키가 없어요. 제작 엔진 설정에서 넣어 주세요.')
    blocks = []
    names = {'paper': '문제지', 'script': '듣기 대본', 'answer': '정답과 해설'}
    for role, data in pdfs:
        blocks.append({'type': 'text', 'text': f'[{names.get(role, role)} PDF]'})
        blocks.append({'type': 'document', 'source': {'type': 'base64', 'media_type': 'application/pdf', 'data': base64.b64encode(data).decode()}})
    lv = {'elem': '초등', 'mid': '중학교', 'high': '고등학교'}.get(test.get('level'), '')
    blocks.append({'type': 'text', 'text': f'시험: {test.get("title") or ""} ({lv} {test.get("grade") or ""}학년). 위 PDF에서 듣기 문항을 찾아 submit_listening 으로 제출해 주세요.'})
    client = anthropic.Anthropic(api_key=key, max_retries=4, timeout=900)
    model = settings.get('claude_model') or 'claude-sonnet-5-5'
    msg, block = _errors(lambda: claude.call_tool(client, model=model, system=SYSTEM, user=blocks, tool=TOOL, max_tokens=24000, log=log))
    if not block:
        raise ScriptError('Claude가 듣기 문항을 돌려주지 않았어요. 다시 시도해 주세요.')
    raw = block.input if isinstance(block.input, dict) else json.loads(block.input)
    qs = []
    for q in raw.get('questions') or []:
        try:
            no = int(q.get('no'))
        except (TypeError, ValueError):
            continue
        item = {'no': no}
        ask = str(q.get('ask') or '').strip()
        if ask:
            item['ask'] = ask
        ch = [str(x or '').strip() for x in (q.get('choices') or [])][:5]
        if any(ch) and not q.get('picture'):
            item['choices'] = ch
        try:
            ans = int(q.get('answer') or 0)
        except (TypeError, ValueError):
            ans = 0
        if 1 <= ans <= 5:
            item['ans'] = ans
        lines = []
        for l in q.get('script') or []:
            en = str((l or {}).get('en') or '').strip()
            if not en:
                continue
            x = {'en': en}
            sp = str(l.get('sp') or '').strip()[:8]
            if sp:
                x['sp'] = sp
            ko = str(l.get('ko') or '').strip()
            if ko:
                x['ko'] = ko
            lines.append(x)
        if lines:
            item['script'] = lines
        qs.append(item)
    qs.sort(key=lambda x: x['no'])
    pages = [int(p) for p in (raw.get('pages') or []) if str(p).isdigit() and 0 < int(p) < 40]
    return {'qs': qs, 'pages': pages, 'note': str(raw.get('note') or '').strip(), 'model': model}


def _words(segs):
    """받아 적은 낱말: [(시작, 끝, 낱말)] (문장부호를 뗀 낱말)"""
    out = []
    for s in segs:
        for w in s.words or []:
            for t in norm_words(w.word):
                out.append((float(w.start), float(w.end), t))
    return out


def _listen(model, wav, dur, prog, lo, hi, beam, label):
    """음원을 받아 적어요 (낱말 시간 포함). 받아 적은 만큼 진행을 lo~hi 사이로 올려요"""
    it, _ = model.transcribe(str(wav), language='en', vad_filter=True, beam_size=beam, word_timestamps=True, condition_on_previous_text=False)
    segs = []
    for sg in it:
        segs.append(sg)
        prog(lo + int(min(1.0, sg.end / max(1.0, dur)) * (hi - lo)), f'{label} ({int(sg.end // 60)}분 {int(sg.end % 60)}초 / {int(dur // 60)}분 {int(dur % 60)}초)')
    return segs


def _aligned(qs, words):
    """문항을 복사해서 시간을 맞춰 봐요 (원래 문항은 그대로). (맞춘 문항, 찾은 낱말 비율)"""
    trial = json.loads(json.dumps(qs))
    return trial, align(trial, words)


def _stt_sentence_candidates(line, line_offset, hits, words):
    """Add provisional sentence clips only for a complete consecutive word match."""
    rows, _ = gapalign._sentence_slots(line['en'])
    raw = line['en'].encode('utf-16-le')
    for row in rows:
        left, right = row['a'] * 2, row['b'] * 2
        first = line_offset + len(norm_words(raw[:left].decode('utf-16-le')))
        count = len(norm_words(raw[left:right].decode('utf-16-le')))
        indices = [hits.get(i) for i in range(first, first + count)]
        if not indices or indices[0] is None or indices != list(range(indices[0], indices[0] + count)):
            continue
        start = round(words[indices[0]][0], 2)
        end = round(words[indices[-1]][1], 2)
        if 0 <= start < end:
            row['t'] = [start, end]
    return rows


def _sentence_text(qs):
    """Keep exact sentence text ranges available when no reliable timing exists."""
    for q in qs:
        for line in q.get('script') or []:
            if line.get('s') or gapalign._is_fx(line.get('en')):
                continue
            rows, _ = gapalign._sentence_slots(line['en'])
            if rows:
                line['s'] = rows


def align(qs, words):
    """대본 줄마다 음원 시간을 맞춰요 (받아 적은 낱말과 대본 낱말을 차례대로 짝지어요).
    짝이 없는 줄은 앞뒤 줄 사이로 나눠요. 문항 구간은 첫 줄 조금 앞부터 끝 줄 조금 뒤까지"""
    seq, owner, offsets = [], [], {}
    for qi, q in enumerate(qs):
        for li, line in enumerate(q.get('script') or []):
            offsets[qi, li] = len(seq)
            for t in norm_words(line['en']):
                seq.append(t)
                owner.append((qi, li))
    if not seq or not words:
        return 0
    heard = [w[2] for w in words]
    sm = difflib.SequenceMatcher(None, seq, heard, autojunk=False)
    times, hits = {}, {}
    for b in sm.get_matching_blocks():
        for k in range(b.size):
            o = owner[b.a + k]
            hits[b.a + k] = b.b + k
            s, e, _ = words[b.b + k]
            t = times.setdefault(o, [s, e])
            t[0] = min(t[0], s)
            t[1] = max(t[1], e)
    matched = sum(b.size for b in sm.get_matching_blocks())
    # 줄마다 시간 (짝이 없는 줄은 앞뒤 사이)
    flat = [(qi, li) for qi, q in enumerate(qs) for li in range(len(q.get('script') or []))]
    got = [times.get(o) for o in flat]
    for k, o in enumerate(flat):
        if got[k]:
            continue
        prev = next((got[j] for j in range(k - 1, -1, -1) if got[j]), None)
        nxt = next((got[j] for j in range(k + 1, len(flat)) if got[j]), None)
        if prev and nxt and nxt[0] > prev[1]:
            got[k] = [prev[1] + 0.05, max(prev[1] + 0.3, nxt[0] - 0.05)]
    for k, (qi, li) in enumerate(flat):
        if got[k]:
            line = qs[qi]['script'][li]
            line['t'] = [round(got[k][0], 2), round(got[k][1] + 0.15, 2)]
            if not gapalign._is_fx(line.get('en')):
                rows = _stt_sentence_candidates(line, offsets[qi, li], hits, words)
                if rows:
                    gapalign._apply_sentence_candidates(line, rows)
    for q in qs:
        ts = [l['t'] for l in q.get('script') or [] if l.get('t')]
        if ts:
            q['seg'] = [round(max(0, ts[0][0] - 0.6), 2), round(ts[-1][1] + 0.6, 2)]
    _sentence_text(qs)
    return matched / len(seq)


def _stt_times(qs, wav, dur, settings, prog, log=None):
    """받아쓰기로 시간 맞추기: 작은 모델로 빠르게 받아 적어 맞추고, 덜 맞으면 큰 모델로 한 번 더. (문항, 메시지)"""
    msg = []
    fast = _model(settings, prog, fast=True)
    prog(40, '음원을 받아 적어 대본 줄마다 시간을 찾는 중')
    words = _words(_listen(fast, wav, dur, prog, 40, 65, 1, '음원을 받아 적어 대본 줄마다 시간을 찾는 중'))
    best, rate = _aligned(qs, words)
    loose = [q['no'] for q in best if q.get('script') and not q.get('seg')]
    if rate < GOOD or loose:
        if log:
            log(f'  · 대본 낱말 {int(rate * 100)}%만 찾아서{f" ({len(loose)}문항 시간 없음)" if loose else ""} 큰 모델로 정밀하게 다시 맞춰요')
        big = _model(settings, prog, fast=False)
        prog(66, '정밀하게 다시 맞추는 중')
        words2 = _words(_listen(big, wav, dur, prog, 66, 85, 5, '정밀하게 다시 맞추는 중'))
        best2, rate2 = _aligned(qs, words2)
        loose2 = [q['no'] for q in best2 if q.get('script') and not q.get('seg')]
        if (len(loose2), -rate2) <= (len(loose), -rate):
            best, rate, loose = best2, rate2, loose2
        msg.append('큰 모델로 다시 맞췄어요')
    msg.append(f'대본 낱말 {int(rate * 100)}%를 음원에서 찾았어요')
    if loose:
        msg.append(f'시간을 못 찾은 문항 {len(loose)}개({", ".join(map(str, loose))}번)')
    return best, msg


def _time_lines(qs, wav, dur, settings, prog, log=None):
    """대본 줄마다 음원 시간 맞추기 (1.9.9).
    먼저 받아쓰기 없이 쉬는 구간으로 맞춰요 (gapalign, 몇 초면 끝나요). 맞춘 결과가 미심쩍은 문항이 있고 이 PC에서
    받아쓰기가 되면, 그 문항만 받아쓰기로 맞춘 시간으로 바꿔요. (문항, 메시지)"""
    prog(25, '음원의 쉬는 구간으로 대본 줄마다 시간을 찾는 중')
    gap = json.loads(json.dumps(qs))
    try:
        summ = gapalign.align(wav, gap, log)
    except Exception as e:  # 맞추기가 안 되면 받아쓰기로
        if log:
            log(f'  · 쉬는 구간으로 시간을 맞추지 못했어요: {e}', 'warn')
        summ = None
    if summ:
        check = dict(summ.get('check') or {})
        for q in gap:
            if q.get('script') and not q.get('seg'):
                check.setdefault(q['no'], '시간 못 찾음')
        if log:
            log(f'  · 쉬는 구간으로 {summ["qs_timed"]}/{summ["qs"]}문항, 대본 {summ["timed"]}/{summ["lines"]}줄 시간을 맞췄어요 (말 빠르기 1음절 {summ.get("rate")}초)')
            for n, why in sorted(check.items()):
                log(f'  · {n}번은 확인해 보면 좋아요 ({why})', 'warn')
        done = [f'대본 {summ["timed"]}줄 시간을 쉬는 구간으로 맞췄어요']
        if not check:
            return gap, done
        doubt = sorted(check)
        note = f'확인해 볼 문항 {len(doubt)}개({", ".join(map(str, doubt))}번)'
        if stt.broken_here():
            return gap, done + [note]
    try:
        best, how = _stt_times(qs, wav, dur, settings, prog, log)
    except stt.STTError as e:
        if not summ:
            raise
        if log:
            log(f'  · 받아쓰기로 다시 맞춰 보려 했는데 이 PC에서는 안 돼요: {e}', 'warn')
        return gap, done + [note]
    if not summ:
        return best, how
    # 미심쩍은 문항만 받아쓰기로 맞춘 시간으로 바꿔요
    byno = {q['no']: q for q in best}
    out, swapped = [], []
    for q in gap:
        b = byno.get(q['no'])
        if q['no'] in check and b and b.get('seg'):
            out.append(b)
            swapped.append(q['no'])
        else:
            out.append(q)
    left = [n for n in doubt if n not in swapped]
    msg = done + ([f'{", ".join(map(str, swapped))}번은 받아쓰기로 다시 맞췄어요'] if swapped else [])
    if left:
        msg.append(f'확인해 볼 문항 {len(left)}개({", ".join(map(str, left))}번)')
    return out, msg


def _markers(model, wav, prog):
    """우리말 안내('1번', '2번')가 나오는 때: {번호: 초}"""
    segs, _ = model.transcribe(str(wav), language='ko', vad_filter=True, beam_size=1, condition_on_previous_text=False)
    out = {}
    for s in segs:
        m = re.search(r'(\d{1,2})\s*번', s.text or '')
        if m:
            n = int(m.group(1))
            if 1 <= n <= 40 and n not in out and (not out or s.start > max(out.values())):
                out[n] = float(s.start)
        prog(30, f'문항 번호 찾는 중 ({int(s.end // 60)}분)')
    return out


def _render_pages(pdf_bytes, pages, work):
    """문제지 쪽 그림 (학생 화면). pypdfium2 와 Pillow 가 없으면 건너뛰어요"""
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return []
    doc = pdfium.PdfDocument(pdf_bytes)
    n = len(doc)
    want = [p for p in (pages or [1, 2]) if 1 <= p <= n][:6] or list(range(1, min(n, 2) + 1))
    out = []
    for k, p in enumerate(want, 1):
        page = doc[p - 1]
        w = page.get_width()
        img = page.render(scale=min(2.2, 1400 / max(1, w))).to_pil()
        path = work / f'page-{k}.webp'
        img.convert('RGB').save(path, 'WEBP', quality=82)
        out.append(path)
    return out


def build(c, task, settings, prog, log=None):
    test = task.get('test') or {}
    old = task.get('data') or {}
    files = task.get('files') or {}
    if not files.get('audio'):
        raise ScriptError('음원이 없어요. 강의실에서 음원을 올려 주세요.')
    work = _work(f'listen-{test.get("id")}')
    try:
        prog(2, '음원 받는 중')
        src = _download(c, files['audio'], work / 'audio.bin', on_progress=lambda f: prog(2 + int(f * 8), f'음원 받는 중 ({int(f * 100)}%)'))
        wav = work / 'audio.wav'
        tts.run_ffmpeg(['-i', str(src), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(wav)])
        dur = round(tts.wav_seconds(wav), 1)
        # 시간만 다시 맞추기 (1.9.11): 예전에 PDF에서 읽은 문항과 대본을 그대로 쓰고 Claude 에게 다시 묻지 않아요
        retime = bool(task.get('retime')) and any(q.get('script') for q in (old.get('qs') or []))
        pdfs = []
        for role in (() if retime else ('paper', 'script', 'answer')):
            if files.get(role):
                pdfs.append((role, _download(c, files[role], work / f'{role}.pdf').read_bytes()))
        info = {'qs': [], 'pages': [], 'note': '', 'model': ''}
        if pdfs:
            prog(12, 'Claude가 문제지와 해설에서 듣기 문항을 읽는 중')
            info = _read_pdfs(pdfs, test, settings, log)
            if log:
                log(f'  · PDF에서 듣기 {len(info["qs"])}문항, 정답 {sum(1 for q in info["qs"] if q.get("ans"))}개, 대본 {sum(1 for q in info["qs"] if q.get("script"))}문항을 읽었어요')
        # 문항 자료: PDF에서 읽은 것을 바탕으로, 없으면 지금 있는 문항
        base = {q['no']: dict(q) for q in (old.get('qs') or [])}
        qs = []
        for q in info['qs']:
            merged = {**base.get(q['no'], {}), **q}
            qs.append(merged)
        if not qs:
            qs = json.loads(json.dumps(old.get('qs') or []))
        for q in qs:
            q.pop('seg', None)
            for line in q.get('script') or []:
                line.pop('t', None)
                for sentence in line.get('s') or []:
                    if not sentence.get('v'):
                        sentence.pop('t', None)
        msg = ['예전에 읽은 문항으로 시간만 다시 맞췄어요'] if retime else []
        if any(q.get('script') for q in qs):
            qs, how = _time_lines(qs, wav, dur, settings, prog, log)
            msg += how
        else:
            # 대본이 없어요: 우리말 안내('1번')까지 알아들어야 해서 큰 모델로 받아 적고, 영어 문장을 안내 번호로 문항마다 나눠요
            model = _model(settings, prog)
            prog(25, '음원을 받아 적는 중')
            segs = _listen(model, wav, dur, prog, 25, 55, 5, '음원을 받아 적는 중')
            prog(55, '문항 번호를 찾는 중')
            marks = _markers(model, wav, prog)
            if marks:
                nos = sorted(marks)
                byno = {q['no']: q for q in qs}
                for k, n in enumerate(nos):
                    a = marks[n]
                    b = marks[nos[k + 1]] if k + 1 < len(nos) else dur + 1
                    lines = [{'en': (s.text or '').strip(), 't': [round(s.start, 2), round(s.end, 2)]} for s in segs if a <= s.start < b and re.search(r'[A-Za-z]{2}', s.text or '')]
                    q = byno.get(n) or {'no': n}
                    if lines:
                        q['script'] = lines
                        q['seg'] = [round(max(0, lines[0]['t'][0] - 0.6), 2), round(lines[-1]['t'][1] + 0.6, 2)]
                    byno[n] = q
                qs = [byno[n] for n in sorted(byno)]
                msg.append(f'안내 번호로 {len(nos)}문항을 나눴어요 (대본은 받아 적은 글이에요)')
            else:
                msg.append('문항 번호를 찾지 못했어요. 문항 구간은 직접 정해 주세요')
        _sentence_text(qs)
        # 문제지 쪽 그림
        pages_up = 0
        paper = next((d for r, d in pdfs if r == 'paper'), None)
        if paper:
            prog(88, '문제지 그림 만드는 중')
            try:
                for k, p in enumerate(_render_pages(paper, info.get('pages'), work), 1):
                    _put(c, task['up'], p.read_bytes(), 'image/webp', {'what': f'page-{k}'})
                    pages_up += 1
            except LectureGone:
                raise
            except Exception as e:  # 그림을 못 만들어도 문항은 올려요
                if log:
                    log(f'  · 문제지 그림을 만들지 못했어요: {e}', 'warn')
        if pages_up:
            msg.append(f'문제지 {pages_up}쪽')
        missing = [q['no'] for q in qs if q.get('ans') is None]
        if missing:
            msg.append(f'정답이 없는 문항 {len(missing)}개')
        if info.get('note'):
            msg.append(info['note'][:120])
        prog(95, '올리는 중')
        c.task_done(task['id'], data={'qs': qs}, duration=dur, msg=', '.join(msg)[:300], model=info.get('model') or ((old.get('build') or {}).get('model') if retime else '') or '')
        prog(100, '완성')
    finally:
        if not settings.get('keep_work'):
            shutil.rmtree(work, ignore_errors=True)


# ====================================================================== 음원 만들기 (새로 만든 듣기, 지문 듣기)
# 무료 목소리 (Edge): 남자 Guy, 여자 Jenny, 소년 Eric, 소녀 Ana(어린이 목소리), 안내 Aria
VOICES = {'M': 'en-US-GuyNeural', 'W': 'en-US-JennyNeural', 'B': 'en-US-EricNeural', 'G': 'en-US-AnaNeural', 'N': 'en-US-AriaNeural'}
NARRATOR = 'en-US-AriaNeural'
KO_VOICE = 'ko-KR-SunHiNeural'


def _say(text, voice, speed, work, n):
    mp3 = work / f'v{n}.mp3'
    wav = work / f'v{n}.wav'
    tts._edge(text, voice, speed, mp3)
    tts.run_ffmpeg(['-i', str(mp3), '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', str(wav)])
    return wav, tts.wav_seconds(wav)


def _silence(sec, work, n):
    wav = work / f's{n}.wav'
    tts.run_ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', f'{max(0.05, sec):.2f}', '-c:a', 'pcm_s16le', str(wav)])
    return wav


def make_audio(c, task, settings, prog, log=None):
    test = task.get('test') or {}
    data = task.get('data') or {}
    qs = [dict(q) for q in data.get('qs') or []]
    passage = test.get('kind') == 'passage'
    speed = 0.85 if test.get('level') == 'elem' else 0.95 if test.get('level') == 'mid' else 1.0
    voices = data.get('voices') or {}
    total = sum(len(q.get('script') or []) for q in qs) or 1
    work = _work(f'ltts-{test.get("id")}')
    parts = []
    t = 0.0
    n = 0
    done = 0
    try:
        parts.append(_silence(0.8, work, 'start'))
        t += 0.8
        for qi, q in enumerate(qs):
            lines = [dict(l) for l in q.get('script') or []]
            if not lines:
                continue
            if not passage:
                n += 1
                say = f'{q.get("no", qi + 1)}번. {q.get("ask") or ""}'.strip()
                wav, d = _say(say, KO_VOICE, 1.0, work, n)
                parts.append(wav)
                t += d
                parts.append(_silence(1.0, work, f'a{qi}'))
                t += 1.0
            start = t
            for li, l in enumerate(lines):
                n += 1
                voice = voices.get(l.get('sp') or '') or VOICES.get((l.get('sp') or '').upper()[:1], NARRATOR)
                wav, d = _say(l['en'], voice, speed, work, n)
                parts.append(wav)
                l['t'] = [round(t, 2), round(t + d, 2)]
                t += d
                gap = 0.7 if passage else 0.45
                parts.append(_silence(gap, work, f'g{qi}-{li}'))
                t += gap
                done += 1
                prog(5 + int(done / total * 85), f'목소리 만드는 중 ({done}/{total})')
            q['script'] = lines
            q['seg'] = [round(max(0, start - 0.3), 2), round(t, 2)]
            if not passage:
                parts.append(_silence(3.0, work, f'q{qi}'))
                t += 3.0
        if not parts:
            raise ScriptError('대본이 없어서 음원을 만들 수 없어요.')
        lst = work / 'list.txt'
        lst.write_text(''.join(f"file '{p.as_posix()}'\n" for p in parts), encoding='utf-8')
        out = work / 'listen.mp3'
        tts.run_ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(lst), '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k', str(out)])
        prog(93, '음원 올리는 중')
        _put(c, task['up'], out.read_bytes(), 'audio/mpeg', {'what': 'audio', 'duration': f'{t:.1f}'})
        c.task_done(task['id'], data={'qs': qs}, duration=round(t, 1), msg=f'문장 {done}개를 읽었어요')
        if log:
            log(f'  · 듣기 음원 {int(t // 60)}분 {int(t % 60)}초, 문장 {done}개')
        prog(100, '완성')
    finally:
        if not settings.get('keep_work'):
            shutil.rmtree(work, ignore_errors=True)
