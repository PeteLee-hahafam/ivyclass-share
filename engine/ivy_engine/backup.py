"""기록 백업 (1.11.6): 일주일에 한 번 강의실 사이트의 기록을 이 PC에 내려받아 둬요.

사이트가 인사(hello) 답에 backup.want 를 실어 보내면(마지막 백업이 일주일 넘었을 때) 따로 스레드로 받아요.
강의나 듣기를 만드는 일을 기다리게 하지 않아요.

- 어디에: '문서\\아이비클래스 백업' 폴더 (문서 폴더가 없으면 %LOCALAPPDATA%\\IvyEngine\\backup)
- 파일: ivyclass-backup-날짜.jsonl.gz (한 줄에 표 한 쪽씩, 첫 줄은 안내). 최근 8개만 두고 오래된 것은 지워요
- 무엇이: 반, 학생, 과제, 시청, 답안과 점수, 문법, 듣기, 단어, 강의와 문제. 비밀번호와 연결 코드는 사이트가 넣지 않아요.
  학생 이름과 성적이 들어 있으니 다른 사람에게 주지 않아요
- 되살리기: 강의실 저장소의 cloud/scripts/restore-backup.mjs (docs/HANDOFF.md '기록 백업')
"""

import gzip
import json
import os
import threading
import time
from pathlib import Path

import requests

from . import VERSION, config

KEEP = 8  # 두 달쯤
RETRY = 3600  # 못 받았으면 한 시간 뒤에 다시
PAUSE = 0.15  # 쪽 사이에 잠깐 쉬어요 (사이트에 한꺼번에 몰리지 않게)


class BackupError(Exception):
    pass


def backup_dir():
    docs = Path.home() / 'Documents'
    d = (docs / '아이비클래스 백업') if docs.is_dir() else (config.APP_DIR / 'backup')
    d.mkdir(parents=True, exist_ok=True)
    return d


def _get(s, origin, params):
    last = '강의실 사이트에서 기록을 받지 못했어요.'
    for i in range(4):
        try:
            r = s.get(origin + '/api/engine/backup', params=params, timeout=(15, 90))
        except requests.RequestException as e:
            last = f'강의실 사이트에 연결하지 못했어요 ({e.__class__.__name__}).'
            time.sleep(2 * (i + 1))
            continue
        if r.status_code == 200:
            try:
                return r.json()
            except ValueError:
                last = '강의실 사이트의 답을 읽지 못했어요.'
        elif r.status_code in (400, 401, 403, 404):
            # 404: 예전 사이트라 백업 주소가 아직 없어요
            raise BackupError(f'강의실 사이트가 기록을 주지 않았어요 ({r.status_code}).')
        else:
            last = f'강의실 사이트에서 문제가 생겼어요 ({r.status_code}).'
        time.sleep(2 * (i + 1))
    raise BackupError(last)


def download(origin, token, out_dir=None, stop=None):
    """기록을 모두 받아 파일 하나로 저장해요. (파일, 줄 수, 크기)를 돌려줘요."""
    out_dir = Path(out_dir) if out_dir else backup_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    s = requests.Session()
    s.headers.update({'Authorization': f'Bearer {token}', 'User-Agent': f'IvyEngine-backup/{VERSION}'})
    info = _get(s, origin, {})
    tables = [t for t in (info.get('tables') or []) if isinstance(t, dict) and t.get('name')]
    if not tables:
        raise BackupError('백업할 표 목록이 비어 있어요.')
    day = time.strftime('%Y-%m-%d')
    final = out_dir / f'ivyclass-backup-{day}.jsonl.gz'
    tmp = out_dir / f'ivyclass-backup-{day}.part'
    total = 0
    try:
        with gzip.open(tmp, 'wt', encoding='utf-8') as f:
            head = {'ivyclass_backup': 1, 'at': int(time.time()), 'origin': origin, 'engine': VERSION, 'tables': [t['name'] for t in tables]}
            f.write(json.dumps(head, ensure_ascii=False) + '\n')
            for t in tables:
                after = 0
                while True:
                    if stop is not None and stop.is_set():
                        raise BackupError('엔진을 끄는 중이라 멈췄어요.')
                    page = _get(s, origin, {'table': t['name'], 'after': after})
                    rows = page.get('rows') or []
                    if rows:
                        f.write(json.dumps({'table': t['name'], 'rows': rows}, ensure_ascii=False) + '\n')
                        total += len(rows)
                    nxt = page.get('next')
                    if not nxt or nxt == after:
                        break
                    after = nxt
                    time.sleep(PAUSE)
        os.replace(tmp, final)
    finally:
        try:
            if tmp.exists():
                tmp.unlink()
        except OSError:
            pass
    size = final.stat().st_size
    # 오래된 백업은 지워요 (이름이 날짜라 이름 차례가 날짜 차례예요)
    for old in sorted(out_dir.glob('ivyclass-backup-*.jsonl.gz'))[:-KEEP]:
        try:
            old.unlink()
        except OSError:
            pass
    try:
        s.post(origin + '/api/engine/backup/done', json={'rows': total, 'bytes': size, 'host': os.environ.get('COMPUTERNAME', ''), 'dir': str(out_dir)}, timeout=(15, 60))
    except requests.RequestException:
        pass  # 알리지 못해도 파일은 받아 뒀어요. 다음 인사 때 사이트가 다시 부탁해요
    return final, total, size


class Backup:
    """엔진이 1분마다 사이트에 인사할 때(hello) tick 을 불러요. 받을 때가 됐으면 따로 스레드를 띄워요."""

    def __init__(self, log):
        self.log = log
        self.thread = None
        self.stop = threading.Event()
        self.next_try = 0.0
        self.tick_lock = threading.Lock()

    def busy(self):
        return bool(self.thread and self.thread.is_alive())

    def tick(self, origin, token, b):
        """b: 사이트가 hello 에 실어 보낸 {'want', 'last_at'} (예전 사이트는 None)."""
        if not isinstance(b, dict) or not b.get('want'):
            return
        if not self.tick_lock.acquire(blocking=False):
            return
        try:
            if self.busy() or time.time() < self.next_try:
                return
            self.next_try = time.time() + RETRY
            self.thread = threading.Thread(target=self._run, args=(origin, token), name='backup', daemon=True)
            self.thread.start()
        finally:
            self.tick_lock.release()

    def _run(self, origin, token):
        try:
            path, rows, size = download(origin, token, stop=self.stop)
            self.log(f'학생 기록을 내려받아 뒀어요: {path} ({rows:,}줄, {max(1, size // 1024):,}KB). 일주일 뒤에 다시 받아요.')
        except BackupError as e:
            self.log(f'학생 기록을 내려받지 못했어요: {e} 한 시간 뒤에 다시 해 볼게요.', 'warn')
        except Exception as e:  # 백업 때문에 엔진이 멈추면 안 돼요
            self.log(f'학생 기록을 내려받지 못했어요: {e}', 'warn')
