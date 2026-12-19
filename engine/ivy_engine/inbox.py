"""학원 PC 엔진 폴더로 받은 자료를 강의실에 올려요 (1.11.2).

Claude 가 원장님 컴퓨터의 엔진 폴더(%LOCALAPPDATA%\\IvyEngine\\inbox)에 자료를 넣어 두면, 엔진이 작업 사이사이에 강의실로 올려요.
강의실 화면(브라우저)으로는 큰 자료를 넣기 어려워서 엔진의 강의실 연결을 써요.

- inbox/listen/<이름>/test.json: 듣기 하나
  {slug, level, grade, year, month, kind, title, data: {qs: [...]}, src: {audio: EBS mp3 주소}, pics: {"pic-이름": "파일 이름"}}
  같은 폴더의 그림(png, jpg, webp)을 pics 대로 올려요. EBS 음원 주소가 있으면 사이트가 받기(listen_fetch)와 시간 맞추기(listen_build)를 줄 세워요.
- 다 올리면 같은 폴더에 done.json 을 남겨서 다시 올리지 않아요. 고쳐서 다시 올리려면 done.json 을 지워요.
- 사이트는 같은 slug 가 있으면 새로 만들지 않고, 학생이 푼 기록이 있거나 음원이 있으면 문항을 덮지 않아요.
"""
import json
import re
import time

from . import config
from .cloud import CloudError

CHECK_EVERY = 60
PIC_NAME = re.compile(r'^pic-[a-z0-9_-]{1,40}$')
TYPES = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'}
MAX_PIC = 8 * 1024 * 1024


class Inbox:
    def __init__(self, log):
        self.log = log
        self.next_check = 0.0
        self.last = {}

    def root(self):
        return config.APP_DIR / 'inbox'

    def tick(self, c):
        """할 일이 있으면 올리고 True. 1분에 한 번만 폴더를 봐요"""
        if time.time() < self.next_check:
            return False
        self.next_check = time.time() + CHECK_EVERY
        base = self.root() / 'listen'
        if not base.is_dir():
            return False
        did = False
        for d in sorted(p for p in base.iterdir() if p.is_dir()):
            mf = d / 'test.json'
            if not mf.is_file() or (d / 'done.json').exists():
                continue
            try:
                info = json.loads(mf.read_text(encoding='utf-8'))
                r = self._listen(c, d, info)
                (d / 'done.json').write_text(json.dumps({'at': int(time.time()), **r}, ensure_ascii=False), encoding='utf-8')
                self.log(f'받은 듣기를 강의실에 넣었어요: {info.get("title") or d.name}' + (' (새로)' if r.get('created') else ''))
                did = True
            except CloudError as e:
                # 자료가 잘못됐으면(4xx) 다시 하지 않아요. 연결 문제는 다음에 다시 해요
                self.log(f'받은 듣기를 넣지 못했어요 ({d.name}): {e}', 'warn')
                if e.status and 400 <= e.status < 500:
                    (d / 'done.json').write_text(json.dumps({'at': int(time.time()), 'error': str(e)}, ensure_ascii=False), encoding='utf-8')
                break
            except (OSError, ValueError) as e:
                self.log(f'받은 듣기 파일을 읽지 못했어요 ({d.name}): {e}', 'warn')
                try:
                    (d / 'done.json').write_text(json.dumps({'at': int(time.time()), 'error': str(e)}, ensure_ascii=False), encoding='utf-8')
                except OSError:
                    pass
        return did

    def _listen(self, c, d, info):
        from .listen import _put

        body = {k: info.get(k) for k in ('slug', 'level', 'grade', 'year', 'month', 'kind', 'title', 'data', 'src')}
        r = c._req('POST', '/api/engine/listen/import', json=body, timeout=120)
        tid = r.get('id')
        if not tid:
            raise CloudError('강의실이 듣기 번호를 주지 않았어요.')
        sent = 0
        # 새로 만들었거나 문항을 바꿨을 때만 그림을 올려요 (이미 학생이 푼 듣기는 그대로)
        if r.get('created') or r.get('updated'):
            for name, fn in (info.get('pics') or {}).items():
                p = d / str(fn)
                ext = p.suffix.lower()
                if not PIC_NAME.match(str(name)) or ext not in TYPES or not p.is_file() or p.stat().st_size > MAX_PIC:
                    continue
                _put(c, f'{c.origin}/api/engine/listen/{tid}/up', p.read_bytes(), TYPES[ext], {'what': name})
                sent += 1
        return {'id': tid, 'created': bool(r.get('created')), 'updated': bool(r.get('updated')), 'pics': sent, 'task': r.get('task')}
