"""엔진 환경 바꾸기 (1.9.2): 파이썬 3.14 이상으로 만든 엔진 환경을 파이썬 3.12 환경으로 스스로 바꿔요.

파이썬 3.14 환경에서는 받아쓰기 프로그램(ctranslate2 4.8)이 어떤 모델, 어떤 설정으로 열어도 메모리 접근 오류로 꺼져서
듣기 평가 만들기와 자동 자막이 안 됐어요. 엔진이 쉬는 동안 차례로
1. 파이썬 3.12(없으면 3.13, 3.11)를 찾고, 없으면 winget 이나 py install 로 3.12를 설치해요
2. app/.venv312 에 새 환경을 만들고 requirements.txt 를 깔아요
3. 새 환경에서 엔진 파일을 불러 보고, 받아쓰기 모델을 열어 봐요(stt.PROBE)
4. 새 창에서 새 환경으로 엔진을 켜고, 새 엔진이 '켜졌어요'라고 남기면 이 엔진은 끝내요. 새 엔진은 1분 뒤(옛 창이 닫힌 뒤)
   run_engine.bat 이 새 환경을 쓰게 바꿔요 (도는 중인 배치 파일을 고치면 명령 창이 엉뚱한 줄을 읽어서 기다려요)
어느 단계든 안 되면 지금 환경 그대로 계속하고 하루 뒤에 다시 해 봐요 (IvyEngine/envfix.json)
"""

import json
import os
import shutil
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

from . import VERSION, config, stt, updater

ROOT = updater.ROOT
NEW = ROOT / '.venv312'
NEW_PY = NEW / 'Scripts' / 'python.exe'
RETRY = 24 * 3600
# 새 환경에서도 받아쓰기 프로그램(ctranslate2)이 꺼지면 차례로 낮춰 볼 판 (파이썬 3.12와 3.13 휠이 있는 판).
# 학원 PC는 파이썬 3.13 + ctranslate2 4.8.5 에서도 메모리 접근 오류로 꺼졌어요 (1.9.4 기록). 4.6 판은 pkg_resources 가
# 필요한데 새 setuptools 에는 없어서 setuptools 80 아래 판을 같이 깔아요 (1.9.5)
CT2_FALLBACK = ('4.7.2', '4.7.1', '4.7.0', '4.6.3', '4.6.0')
CONFIRM_WAIT = 240
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

# 새 환경 엔진이 켜진 뒤에 쓰는 run_engine.bat: 새 환경(.venv312)이 있으면 그걸 써요 (다시 설치하면 사이트의 원래 파일로 돌아가요)
RUN_BAT = r"""@echo off
chcp 65001 >nul
title IvyEngine
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"
if exist ".venv312\Scripts\python.exe" set "PY=.venv312\Scripts\python.exe"
if not exist "%PY%" (
  echo.
  echo  [!] Run setup first: setup_engine.bat or the installer from the website.
  echo.
  pause
  exit /b 1
)
"%PY%" -m ivy_engine.launcher %*
if errorlevel 1 pause
"""
# 새 환경으로 처음 켜 보는 창 (새 엔진이 켜졌다고 남기기 전에는 run_engine.bat 을 바꾸지 않아요)
TRIAL_BAT = r"""@echo off
chcp 65001 >nul
title IvyEngine
cd /d "%~dp0"
".venv312\Scripts\python.exe" -m ivy_engine.launcher %*
if errorlevel 1 pause
"""


class EnvFixError(Exception):
    pass


def _state_file():
    return config.APP_DIR / 'envfix.json'


def _load():
    try:
        d = json.loads(_state_file().read_text(encoding='utf-8'))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(d):
    try:
        _state_file().parent.mkdir(parents=True, exist_ok=True)
        _state_file().write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
    except OSError:
        pass


def needed():
    """윈도우에서 파이썬 3.14 이상 환경으로 돌고 있고 받아쓰기가 안 되면 바꿔야 해요 (개발용 폴더는 빼요)"""
    return os.name == 'nt' and sys.version_info >= (3, 14) and not updater.disabled() and not stt.works_here()


def due():
    """하루에 한 번, 엔진이 새 판으로 바뀌었으면 바로 다시 해 봐요"""
    if not needed():
        return False
    st = _load()
    # 새 환경에서도 같은 메모리 접근 오류였으면 환경을 바꿔도 소용없어요 (받아쓰기 쪽 설정 바꾸기가 맡아요, 1.9.7)
    if '메모리 접근 오류' in (st.get('msg') or ''):
        return False
    return st.get('ver') != VERSION or time.time() - float(st.get('at') or 0) > RETRY


def _run(cmd, timeout, cwd=None):
    """입력은 막고(물어보는 창이 있어도 기다리지 않게) 결과를 받아요"""
    try:
        return subprocess.run(
            [str(x) for x in cmd], capture_output=True, text=True, encoding='utf-8', errors='replace',
            stdin=subprocess.DEVNULL, timeout=timeout, cwd=str(cwd) if cwd else None, creationflags=NO_WINDOW,
        )
    except (OSError, subprocess.TimeoutExpired) as e:
        return subprocess.CompletedProcess(cmd, -1, '', str(e))


def _tail(r, n=240):
    return ((r.stderr or '') + '\n' + (r.stdout or '')).strip()[-n:]


def _ver(py):
    r = _run([py, '-c', 'import sys;print("%d.%d" % sys.version_info[:2])'], 60)
    if r.returncode != 0:
        return None
    try:
        return tuple(int(x) for x in r.stdout.strip().splitlines()[-1].split('.'))
    except (ValueError, IndexError):
        return None


def _good(v):
    return bool(v) and (3, 10) <= v < (3, 14)


def find_python():
    """파이썬 3.12, 3.13, 3.11 가운데 이 PC에 있는 것 (없으면 None)"""
    la = os.environ.get('LOCALAPPDATA', '')
    pf = os.environ.get('ProgramFiles', r'C:\Program Files')
    paths = []
    for v in ('312', '313', '311'):
        dot = f'{v[0]}.{v[1:]}'
        paths += [Path(la, 'Programs', 'Python', f'Python{v}', 'python.exe'), Path(la, 'Python', f'pythoncore-{dot}-64', 'python.exe'), Path(pf, f'Python{v}', 'python.exe')]
    for p in paths:
        if p.exists() and _good(_ver(p)):
            return p
    if shutil.which('py'):
        for tag in ('-3.12', '-3.13', '-3.11'):
            r = _run(['py', tag, '-c', 'import sys;print(sys.executable)'], 60)
            lines = (r.stdout or '').strip().splitlines()
            p = Path(lines[-1].strip()) if r.returncode == 0 and lines else None
            if p and p.exists() and _good(_ver(p)):
                return p
    return None


def install_python(log):
    if shutil.which('winget'):
        log('파이썬 3.12를 설치하는 중이에요 (winget, 몇 분 걸려요).')
        r = _run(['winget', 'install', '-e', '--id', 'Python.Python.3.12', '--scope', 'user', '--source', 'winget',
                  '--accept-package-agreements', '--accept-source-agreements', '--silent'], 1800)
        p = find_python()
        if p:
            return p
        log(f'  · winget 으로 설치하지 못했어요: {_tail(r)}', 'warn')
    if shutil.which('py'):
        log('파이썬 3.12를 설치하는 중이에요 (py install, 몇 분 걸려요).')
        r = _run(['py', 'install', '3.12'], 1800)
        p = find_python()
        if p:
            return p
        log(f'  · py install 로 설치하지 못했어요: {_tail(r)}', 'warn')
    return None


def build(py, settings, log):
    """app/.venv312 를 만들고 프로그램을 깔아 엔진과 받아쓰기가 되는지 시험해요"""
    if NEW_PY.exists() and not _good(_ver(NEW_PY)):
        shutil.rmtree(NEW, ignore_errors=True)
    if not NEW_PY.exists():
        log(f'새 엔진 환경을 만드는 중이에요 ({py}).')
        r = _run([py, '-m', 'venv', NEW], 900)
        if not NEW_PY.exists():
            raise EnvFixError(f'새 환경을 만들지 못했어요 ({_tail(r)})')
    log('새 환경에 필요한 프로그램을 까는 중이에요 (5~10분 걸려요).')
    _run([NEW_PY, '-m', 'pip', 'install', '--upgrade', 'pip', '--disable-pip-version-check', '-q'], 900)
    r = _run([NEW_PY, '-m', 'pip', 'install', '-r', ROOT / 'requirements.txt', '--disable-pip-version-check', '-q'], 3600)
    if r.returncode != 0:
        raise EnvFixError(f'프로그램을 깔지 못했어요 ({_tail(r)})')
    # 받아쓰기 프로그램(faster_whisper, ctranslate2)은 여기서 부르지 않고 아래 시험(stt.probe)과 판 낮추기가 맡아요
    # (지난번에 낮춰 둔 판이 새 setuptools 와 안 맞으면 여기서 막혀 판 낮추기까지 못 가요, 1.9.6)
    r = _run([NEW_PY, '-c', 'import ivy_engine.worker, anthropic, pypdfium2, PIL, edge_tts, playwright; print("IVY_OK")'], 600, cwd=ROOT)
    if r.returncode != 0 or 'IVY_OK' not in (r.stdout or ''):
        raise EnvFixError(f'새 환경에서 엔진을 불러오지 못했어요 ({_tail(r)})')
    log('새 환경에서 받아쓰기 모델을 열어 보는 중이에요.')
    name = settings.get('whisper_model') or 'large-v3-turbo'
    why = _probe_new(name)
    # 그래도 꺼지면 받아쓰기 프로그램(ctranslate2)을 예전 판으로 낮춰 봐요. 그 판이 되면 새 환경에 그대로 둬요
    # (requirements 를 다시 깔아도 -U 가 없어서 올라가지 않아요)
    for v in CT2_FALLBACK if why else ():
        log(f'새 환경에서도 받아쓰기가 꺼져서({why}) 받아쓰기 프로그램을 {v}판으로 바꿔 봐요.', 'warn')
        pkgs = [f'ctranslate2=={v}'] + (['setuptools<80'] if v.startswith('4.6') else [])
        r = _run([NEW_PY, '-m', 'pip', 'install', *pkgs, '--disable-pip-version-check', '-q'], 1800)
        if r.returncode != 0:
            log(f'  · {v}판을 깔지 못했어요 ({_tail(r, 160)})', 'warn')
            continue
        why = _probe_new(name)
        if not why:
            log(f'받아쓰기 프로그램 {v}판에서는 받아쓰기가 돼요.')
            break
    if why:
        raise EnvFixError(f'새 환경에서도 받아쓰기 프로그램이 꺼져요 ({why})')


def _probe_new(name):
    """새 환경 파이썬으로 받아쓰기 모델을 열어 봐요 (원래 설정, 안 되면 CPU 스레드 4). 되면 None"""
    stt.forget(NEW_PY)
    threads = max(1, (os.cpu_count() or 4) - 1)
    why = stt.probe(stt.variant(name, 'auto', 'int8', threads), py=NEW_PY)
    if why and not stt.probe(stt.variant(name, 'cpu', 'int8', min(threads, 4)), py=NEW_PY):
        return None
    return why


def switch(log):
    """새 창에서 새 환경으로 엔진을 켜고, 새 엔진이 켜졌다고 남기면 True"""
    token = uuid.uuid4().hex
    st = _load()
    st.update(pending=token, confirmed=None, abandon=None, trial_at=time.time())
    _save(st)
    trial = ROOT / 'run_engine_new.bat'
    trial.write_text(TRIAL_BAT, encoding='ascii')
    flags = getattr(subprocess, 'DETACHED_PROCESS', 0) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0)
    subprocess.Popen(f'cmd /c start "IvyEngine" /min "{trial}" --no-browser', cwd=str(ROOT), creationflags=flags, close_fds=True)
    t0 = time.time()
    while time.time() - t0 < CONFIRM_WAIT:
        time.sleep(3)
        if _load().get('confirmed') == token:
            return True
    st = _load()
    st['abandon'] = token  # 늦게 켜진 새 엔진은 이걸 보고 스스로 끝나요 (엔진이 둘이 되지 않게)
    _save(st)
    return False


def run(settings, log=print):
    """환경 바꾸기 전체. 새 환경 엔진이 켜졌으면 True (이 엔진은 끝내야 해요)"""
    st = _load()
    st.update(at=time.time(), ver=VERSION, ok=False, msg='')
    _save(st)
    log('엔진 환경이 파이썬 3.14라서 받아쓰기(듣기 평가, 자동 자막)가 꺼져요. 쉬는 동안 파이썬 3.12 환경으로 바꿀게요.', 'warn')
    try:
        py = find_python() or install_python(log)
        if not py:
            raise EnvFixError('파이썬 3.12를 찾지도 설치하지도 못했어요. python.org 에서 Python 3.12를 설치해 주세요')
        build(py, settings, log)
        if not switch(log):
            raise EnvFixError('새 환경으로 켠 엔진이 켜졌다는 소식이 없었어요')
    except EnvFixError as e:
        log(f'엔진 환경을 바꾸지 못했어요: {e}. 지금 환경으로 계속하고 하루 뒤에 다시 해 볼게요.', 'error')
        st = _load()
        st.update(msg=str(e)[:500])
        _save(st)
        return False
    except Exception as e:  # 모르는 문제여도 엔진은 지금 환경으로 계속 돌아요
        log(f'엔진 환경을 바꾸다가 문제가 생겼어요: {e}', 'error')
        st = _load()
        st.update(msg=str(e)[:500])
        _save(st)
        return False
    st = _load()
    st.update(ok=True, msg='', switched=time.time())
    _save(st)
    log('새 환경(파이썬 3.12)으로 엔진을 다시 켰어요. 이 창은 닫혀요.')
    return True


def _fix_bat_later(delay=60):
    """새 환경 엔진이 1분 뒤 run_engine.bat 이 새 환경을 쓰게 바꿔요 (옛 엔진 창이 그 파일을 다 읽고 닫힌 뒤에)"""
    def go():
        time.sleep(delay)
        bat = ROOT / 'run_engine.bat'
        try:
            if NEW_PY.exists() and '.venv312' not in bat.read_text(encoding='ascii', errors='replace'):
                bat.write_text(RUN_BAT, encoding='ascii')
        except OSError:
            pass

    threading.Thread(target=go, name='envfix-bat', daemon=True).start()


def confirm(log=print):
    """새 환경으로 켠 엔진이 '켜졌어요'라고 남겨요. 옛 엔진이 기다리다 그만뒀으면 False (이 엔진은 끝내요)"""
    try:
        if Path(sys.executable).resolve().parent.parent != NEW.resolve():
            return True
    except OSError:
        return True
    st = _load()
    tok = st.get('pending')
    if not tok or st.get('confirmed') == tok:
        _fix_bat_later()
        return True
    if time.time() - float(st.get('trial_at') or 0) > 900:  # 오래전 시험 기록이면 잊어요 (그냥 켠 엔진이 꺼지지 않게)
        st.update(pending=None, abandon=None)
        _save(st)
        _fix_bat_later()
        return True
    if st.get('abandon') == tok:
        log('옛 환경 엔진이 기다리다 그만둬서 이 엔진은 끌게요.', 'warn')
        return False
    st['confirmed'] = tok
    _save(st)
    _fix_bat_later()
    log('새 환경(파이썬 3.12)에서 엔진을 켰어요.')
    return True
