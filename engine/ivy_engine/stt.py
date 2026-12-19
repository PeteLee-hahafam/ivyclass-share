"""자동 자막: 선생님이 올린 강의 영상의 말소리를 글로 받아 적어요.

faster-whisper 를 이 PC에서 돌려서 돈이 들지 않아요. 처음 한 번은 받아쓰기 모델(1~2GB)을 내려받아요.
"""

import importlib.metadata
import importlib.util
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

from . import config


class STTError(Exception):
    pass


MODELS = [
    ('large-v3-turbo', '정확해요 (추천, 처음에 1.6GB 받아요)'),
    ('medium', '중간 (1.5GB)'),
    ('small', '빨라요, 덜 정확해요 (0.5GB)'),
]

_model = None
_model_name = None

# 받아쓰기 모델을 엔진 안에서 열기 전에 따로 띄운 작은 파이썬에서 먼저 열고 짧은 무음을 받아 적어 봐요 (1.9.1).
# 어떤 PC에서는 받아쓰기 프로그램(ctranslate2)이 모델을 여는 순간 오류 글 없이 통째로 꺼져서 파이썬이 잡을 수 없고
# 엔진까지 꺼져요. 작은 파이썬이 대신 꺼지면 다른 설정으로 바꿔 보고, 되는 설정으로 열어요.
# 학원 PC는 파이썬 3.13, 3.14와 ctranslate2 4.6~4.8 어느 판이든 메모리 접근 오류였어서 (1.9.7) 받아쓰기 프로그램 안의
# 계산 방식(CT2_USE_MKL, CT2_FORCE_CPU_ISA)도 바꿔 보고, 받은 모델 파일이 망가졌을 수 있어 새로 받아서도 열어 봐요.
# 되는 설정은 models/stt_ok.json 에 남겨 다음에 바로 쓰고, 안 된 시험의 자세한 기록은 models/stt_diag.txt 에 남겨요.
# 작은 파이썬에서는 됐는데 엔진 안에서 열다가 꺼지면 다음에 켤 때 그 설정을 건너뛰어요 (models/stt_crash.json)
PROBE = r"""
import json, sys
import numpy as np
from faster_whisper import WhisperModel
a = json.loads(sys.argv[1])
m = WhisperModel(a['name'], device=a['device'], compute_type=a['ctype'], download_root=a['root'], cpu_threads=a['threads'])
print('IVY_STT_LOADED', flush=True)
quiet = np.zeros(32000, dtype=np.float32)
for vad in (False, True):
    segs, _ = m.transcribe(quiet, language='en', vad_filter=vad, beam_size=1)
    list(segs)
print('IVY_STT_OK', flush=True)
"""
PROBE_TIMEOUT = 1800  # 처음에는 모델(1~2GB)을 받느라 오래 걸려요
_probed = {}  # (설정 이름, 파이썬) → None 이면 돼요, 글이면 안 된 까닭 (엔진이 켜져 있는 동안 기억해요)
CRASH_NAMES = {
    0xC0000005: '메모리 접근 오류',
    0xC000001D: 'CPU가 모르는 명령',
    0xC0000409: '프로그램이 스스로 멈춤',
    0xC0000017: '메모리 부족',
    0xC000012D: '메모리 부족',
    0xC00000FD: '스택 넘침',
}
ENV_KEYS = ('CT2_USE_MKL', 'CT2_FORCE_CPU_ISA', 'HF_HUB_DISABLE_XET')


def variant(name, device, ctype, threads, env=None, root=None):
    """받아쓰기 모델을 여는 설정 하나"""
    return {'name': name, 'device': device, 'ctype': ctype, 'threads': int(threads), 'env': dict(env or {}), 'root': str(root or config.model_dir())}


def vid(v):
    """설정을 글 하나로 (기록과 비교에 써요)"""
    env = ','.join(f'{k}={v["env"][k]}' for k in sorted(v['env']))
    return f'{v["name"]}|{v["device"]}|{v["ctype"]}|{v["threads"]}|{env}|{v["root"]}'


def crash_text(code, err=b''):
    """작은 파이썬이 끝난 코드와 마지막 오류 줄을 짧은 글로 (윈도우는 꺼진 까닭을 0xC0000005 같은 코드로 알려요)"""
    c = code & 0xFFFFFFFF if isinstance(code, int) else None
    what = CRASH_NAMES.get(c) if c is not None else None
    if not what:
        what = f'끝난 코드 {c:#x}' if c is not None and c > 0xFFFF else f'끝난 코드 {code}'
    lines = [l.strip() for l in (err or b'').decode('utf-8', 'replace').splitlines() if l.strip()]
    lines = [l for l in lines if not l.startswith('[') or 'error' in l.lower()]  # CT2_VERBOSE 안내 줄은 빼고
    return f'{what}, {lines[-1][:160]}' if lines else what


def _diag(v, exe, r, why):
    """안 된 시험의 자세한 기록 (models/stt_diag.txt, 300KB 넘으면 앞을 잘라요)"""
    try:
        f = config.model_dir() / 'stt_diag.txt'
        old = f.read_text(encoding='utf-8', errors='replace') if f.exists() else ''
        out = (r.stdout or b'').decode('utf-8', 'replace')[-1500:] if r is not None else ''
        err = (r.stderr or b'').decode('utf-8', 'replace')[-4000:] if r is not None else ''
        rec = f'\n===== {time.strftime("%Y-%m-%d %H:%M:%S")} {vid(v)} 파이썬 {exe} ({_env_key()})\n결과: {why}\n--- stdout\n{out}\n--- stderr\n{err}\n'
        f.write_text((old + rec)[-300_000:], encoding='utf-8')
    except OSError:
        pass


def probe(v, timeout=PROBE_TIMEOUT, py=None):
    """이 설정으로 받아쓰기 모델을 열고 받아 적을 수 있는지 작은 파이썬에서 시험해요. 되면 None, 안 되면 까닭.
    py: 시험할 파이썬 (비우면 지금 엔진의 파이썬, envfix 는 새 환경 파이썬으로 시험해요)"""
    exe = str(py or sys.executable)
    key = (vid(v), exe)
    if key in _probed:
        return _probed[key]
    arg = json.dumps({'name': v['name'], 'device': v['device'], 'ctype': v['ctype'], 'root': v['root'], 'threads': v['threads']})
    env = {**os.environ, **v['env'], 'CT2_VERBOSE': '1', 'PYTHONIOENCODING': 'utf-8'}
    r = None
    try:
        r = subprocess.run(
            [exe, '-c', PROBE, arg],
            capture_output=True,
            timeout=timeout,
            env=env,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        why = None if r.returncode == 0 and b'IVY_STT_OK' in (r.stdout or b'') else crash_text(r.returncode, r.stderr)
        if why and b'IVY_STT_LOADED' in (r.stdout or b''):
            why = f'{why} (모델은 열었고 받아 적다가)'
    except subprocess.TimeoutExpired:
        why = '시간이 너무 오래 걸렸어요'
    except OSError as e:
        why = str(e)[:200]
    if why:
        _diag(v, exe, r, why)
    _probed[key] = why
    return why


def forget(py=None):
    """그 파이썬으로 시험한 결과를 잊어요 (받아쓰기 프로그램 판을 바꾼 뒤 다시 시험할 때)"""
    exe = str(py or sys.executable)
    for k in [k for k in _probed if k[1] == exe]:
        del _probed[k]


def _env_key():
    """파이썬과 받아쓰기 프로그램 버전. 바뀌면(엔진을 다시 설치하면) 예전 기록을 잊어요.
    ctranslate2 를 불러오지 않고 판만 읽어요 (불러오면 계산 방식 바꾸기가 엔진 안에서 안 먹어요)"""
    try:
        v = importlib.metadata.version('ctranslate2')
    except Exception:
        v = ''
    # Visual C++ 실행 파일이 없던 때의 기록은 설치한 뒤 잊어요 (있을 때는 예전 키와 같아서 잘 되던 PC 기록은 그대로) (GPT #1134)
    return f'{sys.version_info[0]}.{sys.version_info[1]} {v}' + (' vc0' if vc_missing() else '')


def _jread(name):
    try:
        d = json.loads((config.model_dir() / name).read_text(encoding='utf-8'))
        return d if isinstance(d, dict) and d.get('env') == _env_key() else {}
    except (OSError, ValueError):
        return {}


def _jwrite(name, d):
    try:
        (config.model_dir() / name).write_text(json.dumps({**d, 'env': _env_key(), 'k2': 1}, ensure_ascii=False), encoding='utf-8')
    except OSError:
        pass


def works_here():
    """이 엔진 환경(파이썬, ctranslate2 판)에서 받아쓰기 모델을 연 적이 있으면 True"""
    return bool(_jread('stt_ok.json').get('v'))


BROKEN_DAYS = 3  # 받아쓰기가 안 되는 PC는 사흘 동안 다시 시험하지 않아요 (시험에 몇 분 걸려요)


def broken_here():
    """이 엔진 환경에서 받아쓰기 모델을 여는 설정이 모두 안 됐으면 True (사흘 안, 같은 파이썬과 ctranslate2 판일 때)"""
    if works_here():
        return False
    d = _jread('stt_broken.json')
    if not d.get('k2'):  # 1.14.4 전 기록은 Visual C++ 이 없어서 생겼을 수 있어 한 번 잊고 다시 시험해요 (GPT #1134)
        return False
    at = d.get('at')
    return isinstance(at, (int, float)) and time.time() - at < BROKEN_DAYS * 86400


# 받아쓰기 자가 진단 (1.9.8): 받아쓰기가 안 되는 PC에서 엔진을 켤 때 한 번, 단계를 하나씩 따로 띄운 파이썬으로 돌려서
# 어디서 꺼지는지 models/stt_diag.txt 에 남겨요 (python -X faulthandler 로 꺼진 자리의 파이썬 줄도 남아요)
SELF_STEPS = [
    ('numpy', 'import numpy as np; print(np.__version__)', {}),
    ('ct2 불러오기', 'import ctranslate2; print(ctranslate2.__version__)', {}),
    ('ct2 계산 종류', 'import ctranslate2; print(ctranslate2.get_supported_compute_types("cpu"))', {}),
    ('onnxruntime (말소리 구간 찾기)', 'import numpy as np; from faster_whisper.vad import get_speech_timestamps, VadOptions; print(get_speech_timestamps(np.zeros(32000, dtype=np.float32), VadOptions()))', {}),
    ('av (소리 파일 읽기)', 'import av; print(av.__version__)', {}),
    ('ct2 모델 열기 (스레드 1)', 'import sys, ctranslate2; m = ctranslate2.models.Whisper(sys.argv[1], device="cpu", compute_type="int8", intra_threads=1, inter_threads=1); print("loaded")', {}),
    ('ct2 모델 열기 (OpenMP 끄기)', 'import sys, ctranslate2; m = ctranslate2.models.Whisper(sys.argv[1], device="cpu", compute_type="int8", intra_threads=1, inter_threads=1); print("loaded")',
     {'OMP_NUM_THREADS': '1', 'KMP_AFFINITY': 'disabled', 'KMP_DUPLICATE_LIB_OK': 'TRUE'}),
    ('ct2 모델 열기 (float32, GENERIC)', 'import sys, ctranslate2; m = ctranslate2.models.Whisper(sys.argv[1], device="cpu", compute_type="float32", intra_threads=1, inter_threads=1); print("loaded")',
     {'CT2_FORCE_CPU_ISA': 'GENERIC', 'CT2_USE_MKL': '0'}),
]


def _small_path():
    """받아 둔 small 모델 폴더 (없으면 아무 받은 모델)"""
    for root in (config.model_dir(), config.model_dir() / 'fresh'):
        for snap in sorted(root.glob('models--*faster-whisper-small*/snapshots/*/model.bin')) + sorted(root.glob('models--*/snapshots/*/model.bin')):
            return str(snap.parent)
    return ''


VC_URL = 'https://aka.ms/vs/17/release/vc_redist.x64.exe'


def vc_missing():
    """받아쓰기 프로그램(ctranslate2)이 쓰는 Microsoft Visual C++ 실행 파일이 없으면 True (윈도우만).
    새로 산 윈도우에는 없을 수 있어요. 12/14 미니 PC 에서 ctranslate2.dll 을 열지 못해 자동 자막이 안 됐어요"""
    if os.name != 'nt':
        return False
    sysdir = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32'
    return not all((sysdir / n).exists() for n in ('msvcp140.dll', 'vcruntime140_1.dll'))


VC_MSG = ('받아쓰기에 필요한 Microsoft Visual C++ 실행 파일이 이 PC에 없어요. ' + VC_URL +
          ' 를 받아 설치한 뒤 엔진을 다시 켜 주세요. 사이트에서 받은 엔진 설치 파일을 다시 실행해도 함께 설치돼요.')


def self_check(log=print):
    """받아쓰기가 안 되는 이 PC에서 어느 단계가 꺼지는지 한 번 기록해요 (같은 엔진 판에서는 다시 안 해요)"""
    from . import VERSION

    flag = config.model_dir() / 'stt_selfcheck.txt'
    try:
        if flag.exists() and flag.read_text(encoding='utf-8').strip() == f'{VERSION} {_env_key()}':
            return
    except OSError:
        pass
    if works_here():
        return
    path = _small_path()
    lines = [f'\n===== 자가 진단 {time.strftime("%Y-%m-%d %H:%M:%S")} 엔진 {VERSION}, 파이썬 {sys.executable} ({_env_key()}), 모델 {path or "없음"}']
    opened = []  # 모델 열기 단계마다 됐는지
    for title, code, env in SELF_STEPS:
        try:
            r = subprocess.run([sys.executable, '-X', 'faulthandler', '-c', code, path], capture_output=True, timeout=600,
                               env={**os.environ, **env, 'CT2_VERBOSE': '1', 'PYTHONIOENCODING': 'utf-8'}, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            res = '됨' if r.returncode == 0 else crash_text(r.returncode, b'')
            out = (r.stdout or b'').decode('utf-8', 'replace').strip()[-600:]
            err = (r.stderr or b'').decode('utf-8', 'replace').strip()[-2500:]
        except Exception as e:
            res, out, err = f'시험 못 함 ({e})', '', ''
        lines.append(f'--- {title}: {res}\n[출력] {out}\n[오류]\n{err}')
        log(f'  · 받아쓰기 자가 진단 {title}: {res}')
        if title.startswith('ct2 모델 열기'):
            opened.append(res == '됨')
    if vc_missing():  # 원인이 확실할 때만 Visual C++ 안내를 해요. 사흘 쉬기 기록은 남기지 않아요 (설치하면 바로 다시 돼야 해서)
        lines.append('--- 알림: ' + VC_MSG)
        log('  · ' + VC_MSG)
    elif any('ctranslate2.dll' in l for l in lines):
        msg = '받아쓰기 프로그램(ctranslate2.dll)이 열리지 않아요. Visual C++ 실행 파일은 있어요. 사이트에서 받은 엔진 설치 파일을 다시 실행해 주세요.'
        lines.append('--- 알림: ' + msg)
        log('  · ' + msg)
    if path and opened and not any(opened) and not vc_missing():  # 모델을 어떻게 열어도 안 되면, 듣기 만들기에서 받아쓰기를 시험하지 않아요 (사흘 동안)
        _jwrite('stt_broken.json', {'at': time.time(), 'fails': ['자가 진단: 모델 열기 단계가 모두 안 됐어요']})
        log('  · 이 PC에서는 받아쓰기 모델이 열리지 않아서, 듣기 시간은 쉬는 구간으로 맞춰요.')
    try:
        f = config.model_dir() / 'stt_diag.txt'
        old = f.read_text(encoding='utf-8', errors='replace') if f.exists() else ''
        f.write_text((old + '\n'.join(lines) + '\n')[-300_000:], encoding='utf-8')
        flag.write_text(f'{VERSION} {_env_key()}', encoding='utf-8')
    except OSError:
        pass


def load_model(name, on_msg=None):
    global _model, _model_name
    if _model is not None and _model_name == name:
        return _model
    if vc_missing():
        raise STTError(VC_MSG)
    if broken_here():  # 다시 시험하면 몇 분 걸려서, 사흘 동안은 바로 알려요
        raise STTError('이 PC에서는 받아쓰기 모델이 열리지 않아요 (지난 시험에서 모든 설정이 안 됐어요. 사흘 뒤에 다시 시험해요). '
                       '자세한 기록은 엔진 폴더 models/stt_diag.txt 에 있어요.')
    # 설치만 확인해요. 불러오기(import)는 되는 설정을 찾은 뒤에 해요 (계산 방식 설정이 먹게)
    if importlib.util.find_spec('faster_whisper') is None:
        raise STTError('자동 자막 프로그램(faster-whisper)이 아직 설치되지 않았어요. 엔진이 업데이트되면 저절로 설치돼요. 계속 안 되면 엔진 설치 파일을 다시 실행해 주세요.')
    if on_msg:
        on_msg('받아쓰기 모델 준비 중 (처음 한 번은 몇 분 걸려요)')
    threads = max(1, (os.cpu_count() or 4) - 1)
    few = min(threads, 4)
    fresh = config.model_dir() / 'fresh'
    # 되는 설정 찾기: 원래 설정 → CPU 스레드 줄이기 → 보통 계산 → 받아쓰기 프로그램 안 계산 방식 바꾸기 → 모델 새로 받기 → 작은 모델
    tries = [
        variant(name, 'auto', 'int8', threads),
        variant(name, 'cpu', 'int8', few),
        variant(name, 'cpu', 'float32', few),
        variant(name, 'cpu', 'int8', few, {'CT2_USE_MKL': '0'}),
        variant(name, 'cpu', 'int8', few, {'CT2_FORCE_CPU_ISA': 'AVX'}),
        variant(name, 'cpu', 'int8', few, {'CT2_FORCE_CPU_ISA': 'GENERIC'}),
        variant(name, 'cpu', 'int8', few, {'CT2_USE_MKL': '0', 'CT2_FORCE_CPU_ISA': 'GENERIC'}),
        variant(name, 'cpu', 'int8', few, {'HF_HUB_DISABLE_XET': '1'}, fresh),
    ]
    if name != 'small':
        tries.append(variant('small', 'cpu', 'int8', few))
    # 지난번에 된 설정이 있으면 그걸 먼저, 시험 없이 (같은 모델일 때)
    ok = _jread('stt_ok.json').get('v')
    trusted = None
    if isinstance(ok, dict) and ok.get('name') == name:
        try:
            trusted = variant(ok['name'], ok['device'], ok['ctype'], ok['threads'], ok.get('env'), ok.get('root'))
            tries.insert(0, trusted)
        except (KeyError, TypeError, ValueError):
            trusted = None
    cr = _jread('stt_crash.json')
    crashed = [c for c in (cr.get('crashed') or []) if isinstance(c, str)]
    was = cr.get('now') if isinstance(cr.get('now'), str) else None
    if was and was not in crashed:
        crashed.append(was)
        print(f'  · 지난번에 받아쓰기 설정 {was}로 모델을 열다가 엔진이 꺼져서 이 설정은 건너뛰어요.', flush=True)
        _jwrite('stt_crash.json', {'crashed': crashed, 'now': None})
    fails = []
    seen = set()
    for k, v in enumerate(tries):
        key = vid(v)
        if key in seen:
            continue
        seen.add(key)
        if key in crashed:
            fails.append(f'{key}: 엔진이 꺼졌어요')
            continue
        if k and on_msg:
            on_msg(f'받아쓰기 모델을 다른 설정으로 여는 중 ({k + 1}/{len(tries)})')
        why = None if v is trusted else probe(v)
        if why:
            fails.append(f'{v["name"]} {v["ctype"]} {v["env"] or ""}: {why}')
            print(f'  · 받아쓰기 설정 {key}가 이 PC에서 안 돼요: {why}', flush=True)
            continue
        _jwrite('stt_crash.json', {'crashed': crashed, 'now': key})  # 엔진 안에서 여는 중에 꺼지면 다음에 켤 때 알 수 있게
        os.environ.update(v['env'])
        try:
            from faster_whisper import WhisperModel

            _model = WhisperModel(v['name'], device=v['device'], compute_type=v['ctype'], download_root=v['root'], cpu_threads=v['threads'])
        except Exception as e:  # 작은 파이썬에서는 됐는데 여기서 안 되면 다음 설정으로
            _jwrite('stt_crash.json', {'crashed': crashed, 'now': None})
            fails.append(f'{key}: {str(e)[:160]}')
            continue
        _jwrite('stt_crash.json', {'crashed': crashed, 'now': None})
        _jwrite('stt_ok.json', {'v': v, 'at': time.time()})
        try:
            (config.model_dir() / 'stt_broken.json').unlink()
        except OSError:
            pass
        if k and v is not trusted:
            print(f'  · 받아쓰기는 {key} 설정으로 해요.', flush=True)
        _model_name = name  # 요청한 이름으로 기억해요 (다음에 같은 이름으로 부르면 이 모델을 그대로 써요)
        return _model
    _jwrite('stt_broken.json', {'at': time.time(), 'fails': fails[:12]})
    raise STTError(
        '이 PC에서 받아쓰기 모델을 열면 받아쓰기 프로그램이 꺼져요(설정을 바꿔도, 모델을 새로 받아도). '
        f'자세한 기록은 엔진 폴더 models/stt_diag.txt 에 있어요. ({fails[0] if fails else "까닭을 모르겠어요"})'
    )


def transcribe(path, name='large-v3-turbo', progress=None, on_msg=None, duration=None):
    """[{s, e, text, words: [[start, end, word], ...]}]"""
    model = load_model(name, on_msg)
    if on_msg:
        on_msg('말소리를 받아 적는 중')
    segments, info = model.transcribe(
        str(path),
        language='ko',
        vad_filter=True,
        beam_size=5,
        word_timestamps=True,
        condition_on_previous_text=False,
        initial_prompt='영어 지문을 한국어로 설명하는 학원 영어 강의입니다. 영어 단어와 문장은 영어 철자로 적습니다.',
    )
    total = float(duration or getattr(info, 'duration', 0) or 1)
    out = []
    for seg in segments:
        text = (seg.text or '').strip()
        if text:
            words = [[round(w.start, 2), round(w.end, 2), w.word] for w in (seg.words or [])]
            out.append({'s': round(seg.start, 2), 'e': round(seg.end, 2), 'text': text, 'words': words})
        if progress:
            progress(min(1.0, seg.end / total))
    return out


def _ts(x):
    x = max(0.0, float(x))
    h = int(x // 3600)
    m = int(x % 3600 // 60)
    s = x % 60
    return f'{h:02d}:{m:02d}:{s:06.3f}'


def cues(segs, max_chars=38, max_secs=6.5):
    """자막 한 장면씩: 너무 긴 말은 단어 시간에 맞춰 나눠요."""
    out = []
    for sg in segs:
        words = sg.get('words') or []
        if not words or len(sg['text']) <= max_chars:
            out.append((sg['s'], sg['e'], sg['text']))
            continue
        cur, start = '', None
        for ws, we, w in words:
            piece = w if cur else w.lstrip()
            if start is None:
                start = ws
            if cur and (len(cur) + len(piece) > max_chars or we - start > max_secs):
                out.append((start, prev_end, cur.strip()))
                cur, start, piece = '', ws, w.lstrip()
            cur += piece
            prev_end = we
            if re.search(r'[.?!]$', w.strip()) and len(cur) > max_chars * 0.5:
                out.append((start, we, cur.strip()))
                cur, start = '', None
        if cur.strip():
            out.append((start, prev_end, cur.strip()))
    return [(a, max(b, a + 0.4), t) for a, b, t in out if t]


def to_vtt(segs):
    lines = ['WEBVTT', '']
    for a, b, t in cues(segs):
        lines += [f'{_ts(a)} --> {_ts(b)}', t, '']
    return '\n'.join(lines)
