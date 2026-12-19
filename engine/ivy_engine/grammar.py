"""아이비 그래머: 학원 PC 영문법 자료실(Codex 가 만든 문제은행)을 읽기만 해서 강의실 사이트로 올려요 (1.10.0).

- 자료실은 읽기만 해요. library.sqlite 는 열지 않고 문제은행 앱이 쓰는 JSON 과 그림 파일만 읽어요
  (앱의 Bank() 는 표를 만드는 문장을 실행해서 읽기 전용이 아니에요). 자료실 안에 아무것도 쓰지 않아요.
- 사이트에는 문항, 개념, 해설을 작은 JSON 몇 개로 묶어 보관함(R2)에 올리고(gr/d/<해시>.json, gzip),
  그림은 내용 해시로 올려요. 학생에게 보여도 되는 그림(문제, 개념 카드)은 gr/i/, 선생님만 보는 해설 그림은 gr/t/ 예요.
- 이미 올린 그림은 다시 올리지 않아요. 엔진이 꺼졌다 켜져도 사이트에 있는 것을 보고 이어서 올려요.
- 강의·듣기 만들기와 따로(다른 스레드) 돌아요. 듣기 만들기를 기다리게 하지 않아요.
- 문항 ID, 개념 ID, 출처 ID 는 자료실 것을 그대로 써요(바꾸지 않아요). 원본 정답 미확인과 같은 단원 해설 참고는 그 상태 그대로 올려요.
- 교사용 해설과 출처 이름은 사이트에서 선생님(출처 이름은 원장님)에게만 보여요. 시험 기록(attempts)과 private/ 는 읽지 않아요.
"""

import gzip
import hashlib
import json
import os
import re
import threading
import time
from pathlib import Path

from . import config

LIB_NAME = '영문법_자료실'
STATE_FILE = 'grammar_state.json'
HASH_FILE = 'grammar_hash.json'
# 사이트에 올리는 자료 파일 (이름 → 무엇)
DATA_NAMES = ('cat', 'src', 'q', 'qt', 'sol', 'cards')
BATCH_BYTES = 512 * 1024  # 그림 묶음 한 번에 이만큼까지 (길이 먼 인터넷에서 끊겨도 덜 잃게)
BATCH_FILES = 24
THREADS = 6
STATUS_EVERY = 12
RECHECK = 10 * 60  # 자료실이 바뀌었는지 이만큼(초)마다 봐요
SOL_STATUS = {'source_text_available': 'text', 'source_answer_not_found': 'none', 'source_unit_reference': 'unit'}


class GrammarError(Exception):
    pass


# ------------------------------------------------------------ 자료실 찾기
def is_lib(p):
    try:
        p = Path(p)
        return (p / 'question_bank' / 'questions.jsonl').is_file() and (p / 'data' / 'catalog.json').is_file() and (p / 'question_bank' / 'concept_cards.json').is_file()
    except (OSError, ValueError):
        return False


def find_library(hint=''):
    """사이트에서 정한 자료실 폴더가 있으면 그것, 없으면 문서 폴더의 Codex 결과 폴더들에서 찾아요 (가장 최근에 바뀐 것)."""
    hint = str(hint or '').strip().strip('"')
    if hint:
        p = Path(os.path.expandvars(hint)).expanduser()
        if is_lib(p):
            return p
        if is_lib(p / LIB_NAME):
            return p / LIB_NAME
        return None
    home = Path.home()
    plans = [
        (home / 'Documents' / 'Codex', [f'*/{LIB_NAME}', f'*/*/{LIB_NAME}', f'*/*/*/{LIB_NAME}', f'*/*/*/*/{LIB_NAME}']),
        (home / 'Documents', [LIB_NAME, f'*/{LIB_NAME}', f'*/*/{LIB_NAME}']),
        (home / 'OneDrive' / 'Documents', [LIB_NAME, f'*/{LIB_NAME}', f'*/*/{LIB_NAME}']),
        (home / 'OneDrive' / '문서', [LIB_NAME, f'*/{LIB_NAME}', f'*/*/{LIB_NAME}']),
        (home / 'Desktop', [LIB_NAME, f'*/{LIB_NAME}']),
        (home / 'OneDrive' / 'Desktop', [LIB_NAME, f'*/{LIB_NAME}']),
    ]
    found = []
    for root, pats in plans:
        if not root.is_dir():
            continue
        for pat in pats:
            try:
                found += [p for p in root.glob(pat) if is_lib(p) and 'snapshots' not in p.parts]
            except OSError:
                continue
        if found:
            break
    if not found:
        return None
    return max(found, key=lambda p: (p / 'question_bank' / 'questions.jsonl').stat().st_mtime)


# ------------------------------------------------------------ 자료 읽기 (읽기만)
def _files(lib):
    return {
        'cat': lib / 'data' / 'catalog.json',
        'q': lib / 'question_bank' / 'questions.jsonl',
        'sol': lib / 'question_bank' / 'solutions.jsonl',
        'cards': lib / 'question_bank' / 'concept_cards.json',
        'cur': lib / 'question_bank' / 'curation.json',
    }


def _stamp(p):
    try:
        st = p.stat()
        return [st.st_size, st.st_mtime_ns]
    except OSError:
        return None


def stamps(lib):
    return {k: _stamp(p) for k, p in _files(lib).items()}


def read_library(lib):
    """앱이 파일을 바꾸는 중이면(앞뒤 크기·시각이 다르면) 잠시 뒤 다시 읽어요."""
    files = _files(lib)
    for _ in range(4):
        before = stamps(lib)
        try:
            cat = json.loads(files['cat'].read_text(encoding='utf-8'))
            qs = [json.loads(s) for s in files['q'].read_text(encoding='utf-8').splitlines() if s.strip()]
            sols = [json.loads(s) for s in files['sol'].read_text(encoding='utf-8').splitlines() if s.strip()] if files['sol'].is_file() else []
            cards = json.loads(files['cards'].read_text(encoding='utf-8'))
            cur = json.loads(files['cur'].read_text(encoding='utf-8')) if files['cur'].is_file() else {}
        except (OSError, ValueError) as e:
            last = e
            time.sleep(3)
            continue
        if stamps(lib) == before:
            return {'cat': cat, 'q': qs, 'sol': sols, 'cards': cards, 'cur': cur if isinstance(cur, dict) else {}, 'stamps': before}
        last = GrammarError('자료실 파일이 바뀌는 중이었어요')
        time.sleep(3)
    raise GrammarError(f'자료실을 읽지 못했어요: {last}')


# ------------------------------------------------------------ 그림 해시 (한 번 잰 것은 크기와 바뀐 시각이 같으면 다시 재지 않아요)
_SAVE_LOCK = threading.Lock()  # 자료실 올리기와 정답 만들기가 같은 해시 기억 파일을 써요


class Hashes:
    def __init__(self, lib):
        self.lib = lib
        self.path = config.cache_dir() / HASH_FILE
        self.dirty = 0
        try:
            d = json.loads(self.path.read_text(encoding='utf-8'))
            self.map = d.get('files', {}) if d.get('lib') == str(lib) else {}
        except (OSError, ValueError):
            self.map = {}

    def get(self, rel):
        """(sha256, 크기, 가로, 세로) 또는 파일이 없으면 None"""
        p = self.lib / rel
        try:
            st = p.stat()
        except OSError:
            return None
        hit = self.map.get(rel)
        if hit and hit[0] == st.st_size and hit[1] == st.st_mtime_ns:
            return hit[2], hit[0], hit[3], hit[4]
        h = hashlib.sha256()
        with open(p, 'rb') as f:
            for chunk in iter(lambda: f.read(1 << 20), b''):
                h.update(chunk)
        w = ht = 0
        try:
            from PIL import Image

            with Image.open(p) as im:
                w, ht = im.size
        except Exception:
            pass
        sha = h.hexdigest()
        self.map[rel] = [st.st_size, st.st_mtime_ns, sha, w, ht]
        self.dirty += 1
        if self.dirty >= 2000:
            self.save()
        return sha, st.st_size, w, ht

    def save(self):
        if not self.dirty:
            return
        with _SAVE_LOCK:
            tmp = self.path.with_suffix(f'.{threading.get_ident()}.tmp')
            tmp.write_text(json.dumps({'lib': str(self.lib), 'files': self.map}, ensure_ascii=False), encoding='utf-8')
            tmp.replace(self.path)
        self.dirty = 0


def _rel(p):
    return str(p or '').replace('\\', '/').lstrip('/')


def _clip(s, n):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    return s[:n]


def build(lib, raw, hashes, on_hash=None):
    """사이트에 올릴 자료(dict 들)와 그림 목록을 만들어요.
    돌려주는 것: (data {이름: 값}, assets [(sha, cls, 상대경로, 크기)], counts)"""
    cat = raw['cat']
    concepts = {c['id']: c for c in cat.get('concepts', [])}
    assets = {}  # sha → (cls, rel, size)
    missing = []
    seen = [0]
    total = len(raw['q']) + len(raw['cards']) + len(raw['sol'])

    def img(rel, cls):
        rel = _rel(rel)
        if not rel:
            return None
        seen[0] += 1
        if on_hash and seen[0] % 500 == 0:
            on_hash(seen[0], total)
        got = hashes.get(rel)
        if not got:
            missing.append(rel)
            return None
        sha, size, w, h = got
        old = assets.get(sha)
        # 같은 그림이 학생용(i)과 해설(t) 둘 다에 쓰이면 학생용 하나로 둬요
        if not old or (old[0] == 't' and cls == 'i'):
            assets[sha] = (cls, rel, size)
        return sha, w, h

    # 학생용 문제 그림
    by_src = {}
    q_rows = []
    qtext = {}
    cur = raw['cur']
    student = {}
    for q in raw['q']:
        qid = q['id']
        got = img(q.get('student_asset'), 'i')
        sha, w, h = got if got else ('', 0, 0)
        student[qid] = q.get('student_asset')
        flags = 0
        rf = q.get('review_flags') or []
        if 'ocr_search_text_unverified' in rf or q.get('search_text_status') == 'ocr_unverified_image_authoritative':
            flags |= 1
        if any(f in rf for f in ('number_gap_possible_compound', 'compound_region_numbering_review', 'unnumbered_compound_exercise', 'unnumbered_checkup_block')) or q.get('item_kind') == 'compound_or_numbering_review':
            flags |= 2
        c = cur.get(qid) or {}
        q_rows.append([
            qid, q.get('source_id') or '', int(q.get('pdf_page') or 0), q.get('unit_id') or '', q.get('stage') or '', q.get('classification_basis') or '',
            1 if q.get('exam_ready') else 0, [x for x in (q.get('concept_ids') or []) if x in concepts], q.get('format_ids') or [], q.get('source_type_ids') or [],
            sha, w, h, str(q.get('printed_number') or ''), flags, 1 if c.get('favorite') else 0, 1 if c.get('deleted_at') else 0, _clip(q.get('instruction'), 200),
        ])
        by_src[q.get('source_id')] = by_src.get(q.get('source_id'), 0) + 1
        t = _clip(' '.join([q.get('question_text') or '', q.get('context_text') or '']), 500)
        if t:
            qtext[qid] = t

    # 교사용 해설: 그림이 문제 그림과 같으면 '' (문제 그림을 보면 돼요)
    sol = {}
    for s in raw['sol']:
        qid = s.get('id')
        if qid not in student:
            continue
        st = SOL_STATUS.get(s.get('solution_status'), 'none')
        rel = _rel(s.get('solution_asset'))
        sha = w = h = 0
        if rel and rel != _rel(student[qid]):
            got = img(rel, 't')
            if got:
                sha, w, h = got
        pre = [_clip(x, 120) for x in (s.get('prefilled_answer_fragments') or [])][:8]
        sol[qid] = [st, sha or '', w, h, _clip(s.get('solution_text'), 1500), pre]

    # 개념 카드
    card_rows = []
    for c in raw['cards']:
        got = img(c.get('asset'), 'i')
        sha, w, h = got if got else ('', 0, 0)
        card_rows.append([c['id'], c.get('source_id') or '', int(c.get('pdf_page') or 0), c.get('unit_id') or '', _clip(c.get('title'), 120),
                          [x for x in (c.get('concept_ids') or []) if x in concepts], sha, w, h, _clip(c.get('text'), 400)])
    hashes.save()

    sources = cat.get('sources', [])
    n_cards = {}
    for c in raw['cards']:
        n_cards[c.get('source_id')] = n_cards.get(c.get('source_id'), 0) + 1
    data = {
        'cat': {
            'v': 1,
            'updated_at': (cat.get('summary') or {}).get('updated_at') or '',
            'groups': [{'id': g['id'], 'label': g.get('label', ''), 'summary': g.get('summary', ''), 'order': g.get('order', i)} for i, g in enumerate(cat.get('groups', []))],
            'concepts': [{'id': c['id'], 'label': c.get('label', ''), 'group_id': c.get('group_id', ''), **({'parent_id': c['parent_id']} if c.get('parent_id') else {})} for c in cat.get('concepts', [])],
            'relations': [{'from': r['from_id'], 'to': r['to_id'], 'kind': r.get('kind', ''), 'reason': r.get('reason', '')} for r in cat.get('concept_relations', [])],
            'units': [{'id': u['id'], 'src': u.get('source_id', ''), 'no': u.get('source_unit_no'), 'title': u.get('title', ''), 'kind': u.get('kind', ''), 'concepts': u.get('concept_ids') or []} for u in cat.get('units', [])],
            'types': [{'id': t['id'], 'src': t.get('source_id', ''), 'unit': t.get('unit_id', ''), 'no': t.get('source_type_no'), 'title': t.get('source_title', ''), 'concepts': t.get('concept_ids') or []} for t in cat.get('problem_types', [])],
            'lessons': [{'id': t['id'], 'src': t.get('source_id', ''), 'unit': t.get('unit_id', ''), 'no': t.get('source_lesson_no'), 'title': t.get('source_title', ''), 'concepts': t.get('concept_ids') or []} for t in cat.get('lessons', [])],
            # 출처는 번호와 종류만 (이름과 파일 이름은 src 에만, 원장님만 봐요)
            'sources': [{'id': s['id'], 'kind': s.get('kind', ''), 'level': s.get('source_level'), 'pages': s.get('page_count'), 'n': by_src.get(s['id'], 0), 'cards': n_cards.get(s['id'], 0)} for s in sources],
        },
        'src': [{'id': s['id'], 'title': s.get('title', ''), 'file': s.get('original_filename', ''), 'kind': s.get('kind', ''), 'level': s.get('source_level'), 'pages': s.get('page_count'), 'at': s.get('registered_at', '')} for s in sources],
        'q': q_rows,
        'qt': qtext,
        'sol': sol,
        'cards': card_rows,
    }
    counts = {'q': len(q_rows), 'cards': len(card_rows), 'concepts': len(concepts), 'groups': len(data['cat']['groups']), 'sources': len(sources),
              'images': len(assets), 'missing': len(missing), 'bytes': sum(a[2] for a in assets.values())}
    return data, [(sha, cls, rel, size) for sha, (cls, rel, size) in assets.items()], counts, missing


def pack(obj):
    """JSON 을 늘 같은 바이트로 (해시가 같으면 다시 올리지 않게) 만들고 gzip 으로 줄여요."""
    raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=False).encode('utf-8')
    return hashlib.sha256(raw).hexdigest(), gzip.compress(raw, compresslevel=9, mtime=0), len(raw)


# ------------------------------------------------------------ 올리기
class Uploader:
    def __init__(self, origin, headers, log, status):
        import requests

        self.origin = origin.rstrip('/')
        self.headers = dict(headers)
        self.log = log
        self.status = status
        self.s = requests.Session()
        self.s.headers.update(self.headers)

    def _call(self, method, path, tries=4, timeout=(15, 60), **kw):
        import requests

        last = None
        for i in range(tries):
            try:
                r = self.s.request(method, self.origin + path, timeout=timeout, **kw)
            except requests.RequestException as e:
                last = GrammarError(f'사이트에 연결하지 못했어요 ({e.__class__.__name__})')
                time.sleep(min(20, 3 * (i + 1)))
                continue
            try:
                body = r.json()
            except ValueError:
                body = {}
            if r.status_code >= 500 or r.status_code == 429:
                last = GrammarError(body.get('error') or f'사이트에서 문제가 생겼어요 ({r.status_code})')
                time.sleep(min(30, 5 * (i + 1)))
                continue
            if r.status_code >= 400:
                raise GrammarError(body.get('error') or f'요청이 거절됐어요 ({r.status_code})')
            return body
        raise last

    def have(self, cls):
        out = set()
        cursor = ''
        while True:
            r = self._call('GET', '/api/engine/gr/have', params={'cls': cls, 'cursor': cursor})
            out.update(r.get('keys') or [])
            cursor = r.get('cursor') or ''
            if not cursor:
                return out

    def put_data(self, name, sha, gz):
        return self._call('PUT', '/api/engine/gr/data', params={'name': name, 'h': sha}, data=gz,
                          headers={'Content-Type': 'application/octet-stream'}, timeout=(15, 120))

    def commit(self, body):
        return self._call('POST', '/api/engine/gr/commit', json=body)

    def report(self, body):
        try:
            self._call('POST', '/api/engine/gr/status', json=body, tries=2, timeout=(10, 20))
        except GrammarError:
            pass

    def images(self, lib, todo, cls, stop, progress):
        """todo: [(sha, 상대경로, 크기)]. 여러 줄이 작은 묶음으로 나눠 올려요. 느리거나 끊긴 묶음은 새로 연결해 다시 올려요."""
        import requests

        batches = []
        cur, size = [], 0
        for item in todo:
            if cur and (size + item[2] > BATCH_BYTES or len(cur) >= BATCH_FILES):
                batches.append(cur)
                cur, size = [], 0
            cur.append(item)
            size += item[2]
        if cur:
            batches.append(cur)
        lock = threading.Lock()
        it = iter(batches)
        errs = []

        def nxt():
            with lock:
                return next(it, None)

        def body_of(batch):
            parts = []
            head = []
            for sha, rel, _ in batch:
                try:
                    b = (lib / rel).read_bytes()
                except OSError:
                    continue
                if hashlib.sha256(b).hexdigest() != sha:
                    continue  # 그새 바뀐 파일: 다음 번에 다시 재서 올려요
                head.append({'h': sha, 'n': len(b)})
                parts.append(b)
            hb = json.dumps(head).encode('utf-8')
            return len(hb).to_bytes(4, 'big') + hb + b''.join(parts), head

        def work():
            s = requests.Session()
            s.headers.update(self.headers)
            while not stop.is_set() and not errs:
                batch = nxt()
                if batch is None:
                    return
                data, head = body_of(batch)
                if not head:
                    progress(len(batch), 0)
                    continue
                fails = 0
                while not stop.is_set():
                    try:
                        r = s.post(self.origin + '/api/engine/gr/img', params={'cls': cls}, data=data,
                                   headers={'Content-Type': 'application/octet-stream'}, timeout=(15, 45))
                        if r.status_code < 300:
                            progress(len(batch), sum(x['n'] for x in head))
                            break
                        if 400 <= r.status_code < 500 and r.status_code != 429:
                            try:
                                msg = r.json().get('error')
                            except ValueError:
                                msg = ''
                            errs.append(GrammarError(msg or f'그림을 올리지 못했어요 ({r.status_code})'))
                            return
                    except requests.RequestException:
                        pass
                    fails += 1
                    if fails > 12:
                        errs.append(GrammarError('그림을 올리는 중에 연결이 여러 번 끊겼어요'))
                        return
                    s.close()
                    s = requests.Session()
                    s.headers.update(self.headers)
                    stop.wait(min(30, 2 * fails))

        threads = [threading.Thread(target=work, name=f'gr-up{i}', daemon=True) for i in range(min(THREADS, len(batches)))]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        if errs:
            raise errs[0]


# ------------------------------------------------------------ 엔진에서 돌리기
class Syncer:
    """엔진이 1분마다 사이트에 인사할 때(hello) tick 을 불러요. 할 일이 있으면 따로 스레드를 띄워 올려요."""

    def __init__(self, log):
        self.log = log
        self.thread = None
        self.stop = threading.Event()
        self.last_check = 0.0
        self.next_try = 0.0  # 올리다 실패하면 잠시 쉬었다가 다시 해요
        self.tick_lock = threading.Lock()
        self.state = self._load()
        self.live = {}  # 지금 상황 (엔진 화면용)

    def _load(self):
        try:
            return json.loads((config.cache_dir() / STATE_FILE).read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return {}

    def _save(self):
        p = config.cache_dir() / STATE_FILE
        tmp = p.with_suffix('.tmp')
        tmp.write_text(json.dumps(self.state, ensure_ascii=False), encoding='utf-8')
        tmp.replace(p)

    def busy(self):
        return bool(self.thread and self.thread.is_alive())

    def tick(self, origin, token, g):
        """g: 사이트가 hello 에 실어 보낸 {'path', 'want', 'files'} (예전 사이트는 None).
        엔진의 일하는 줄과 1분마다 소식 보내는 줄이 함께 부를 수 있어서 한 번에 하나만 봐요."""
        if not self.tick_lock.acquire(blocking=False):
            return
        try:
            self._tick(origin, token, g)
        finally:
            self.tick_lock.release()

    def _tick(self, origin, token, g):
        if not isinstance(g, dict) or self.busy() or time.time() < self.next_try:
            return
        want = int(g.get('want') or 0)
        if not want and not g.get('files'):
            return  # 원장님이 아직 올리기를 누르지 않았어요
        now = time.time()
        site_key = f'{origin}|{g.get("path") or ""}'
        asked = want > int(self.state.get('want') or 0) or self.state.get('site') != site_key
        if not asked:
            if now - self.last_check < RECHECK:
                return
            self.last_check = now
            lib = find_library(g.get('path'))
            # 지난번에 덜 올렸거나, 자료실이 바뀌었으면 다시 해요
            if not lib or (not self.state.get('pending') and self.state.get('stamps') == stamps(lib) and self.state.get('lib') == str(lib)):
                return
        self.last_check = now
        self.stop.clear()
        self.thread = threading.Thread(target=self._run, args=(origin, token, g, want, site_key), name='grammar', daemon=True)
        self.thread.start()

    def _run(self, origin, token, g, want, site_key):
        up = Uploader(origin, {'Authorization': f'Bearer {token}', 'User-Agent': 'IvyEngine-grammar'}, self.log, None)
        st = {'phase': 'find', 'done': 0, 'total': 0, 'bytes': 0, 'bytes_total': 0, 'msg': '자료실을 찾는 중', 'path': '', 'want': want}
        last = [0.0]
        rlock = threading.Lock()

        def report(force=False, **kw):
            # 그림을 올리는 줄들이 소식을 보내는 동안 기다리지 않게, 보낼 내용만 잠깐 잠가서 정해요
            with rlock:
                st.update(kw)
                self.live = dict(st)
                send = force or time.time() - last[0] > STATUS_EVERY
                if send:
                    last[0] = time.time()
                    body = dict(st)
            if send:
                up.report(body)

        try:
            lib = find_library(g.get('path'))
            if not lib:
                where = g.get('path') or '문서 폴더'
                report(True, phase='error', msg=f'영문법 자료실을 찾지 못했어요 ({where}). 자료실 폴더 위치를 넣어 주세요.')
                self.state.update({'want': want, 'site': site_key})
                self._save()
                return
            report(True, phase='read', path=str(lib), msg='자료실을 읽는 중')
            self.log(f'영문법 자료실을 사이트에 올려요: {lib}')
            raw = read_library(lib)
            hashes = Hashes(lib)
            report(True, phase='hash', msg='그림 파일을 확인하는 중')
            data, assets, counts, missing = build(lib, raw, hashes, on_hash=lambda n, t: report(phase='hash', done=n, total=t, msg='그림 파일을 확인하는 중'))
            if missing:
                self.log(f'영문법 자료실에서 찾지 못한 그림 {len(missing)}개 (예: {missing[0]})', 'warn')
            # 1) 자료 파일: 바뀐 것만 올리고, 사이트가 새 자료로 바꿔요 (그림은 그 뒤에 이어서)
            files = {}
            have = g.get('files') or {}
            for name in DATA_NAMES:
                sha, gz, n = pack(data[name])
                files[name] = {'h': sha, 'n': n, 'z': len(gz)}
                if (have.get(name) or {}).get('h') != sha:
                    report(True, phase='data', msg=f'문항과 개념 자료를 올리는 중 ({name})')
                    up.put_data(name, sha, gz)
            report(True, phase='data', msg='새 자료로 바꾸는 중')
            up.commit({'files': files, 'counts': counts, 'lib_at': data['cat'].get('updated_at') or '', 'path': str(lib), 'want': want})
            # 2) 그림: 사이트에 없는 것만, 문제 그림 → 개념 카드 → 해설 차례로
            report(True, phase='list', msg='사이트에 있는 그림을 확인하는 중')
            on_site = {'i': up.have('i'), 't': up.have('t')}
            gorder = {x['id']: i for i, x in enumerate(data['cat']['groups'])}
            corder = {x['id']: (gorder.get(x['group_id'], 99), i) for i, x in enumerate(data['cat']['concepts'])}
            order = {}
            ranked = sorted(range(len(data['q'])), key=lambda k: min([corder.get(c, (99, 0)) for c in data['q'][k][7]] or [(99, 0)]) + (k,))
            for rank, k in enumerate(ranked):
                if data['q'][k][10]:
                    order.setdefault(data['q'][k][10], rank)
            base = len(data['q'])
            for k, row in enumerate(data['cards']):
                if row[6]:
                    order.setdefault(row[6], base + k)
            todo = {'i': [], 't': []}
            for sha, cls, rel, size in assets:
                if sha not in on_site[cls]:
                    todo[cls].append((sha, rel, size))
            todo['i'].sort(key=lambda a: order.get(a[0], 10 ** 9))
            total = len(todo['i']) + len(todo['t'])
            total_b = sum(a[2] for a in todo['i'] + todo['t'])
            self.state.update({'pending': bool(total), 'lib': str(lib), 'site': site_key})
            self._save()
            have_n = counts['images'] - total
            done = [0, 0]
            lock = threading.Lock()

            def progress(n, b):
                with lock:
                    done[0] += n
                    done[1] += b
                report(phase='images', done=have_n + done[0], total=counts['images'], bytes=done[1], bytes_total=total_b,
                       msg=f'그림 올리는 중 ({have_n + done[0]:,}/{counts["images"]:,})')

            t0 = time.time()
            if total:
                self.log(f'영문법 그림 {total:,}개({total_b / 1e6:.0f}MB)를 올려요.')
                report(True, phase='images', done=have_n, total=counts['images'], bytes=0, bytes_total=total_b, msg=f'그림 올리는 중 ({have_n:,}/{counts["images"]:,})')
                for cls in ('i', 't'):
                    if todo[cls]:
                        up.images(lib, todo[cls], cls, self.stop, progress)
                    if self.stop.is_set():
                        return
            self.state.update({'pending': False, 'want': want, 'stamps': raw['stamps'], 'lib': str(lib), 'site': site_key, 'at': time.time()})
            self._save()
            msg = f'올리기를 마쳤어요. 문항 {counts["q"]:,}개, 개념 카드 {counts["cards"]:,}개, 그림 {counts["images"]:,}개' + (f' (못 찾은 그림 {len(missing)}개)' if missing else '')
            report(True, phase='done', done=counts['images'], total=counts['images'], msg=msg)
            if total:
                self.log(f'영문법 자료 올리기를 마쳤어요 ({int(time.time() - t0)}초).')
        except GrammarError as e:
            self.log(f'영문법 자료를 올리지 못했어요: {e}', 'warn')
            report(True, phase='error', msg=f'올리지 못했어요: {e}. 잠시 뒤 다시 해요.')
            self.next_try = time.time() + 300
            self.state.update({'pending': True})
            self._save()
        except Exception as e:  # 엔진은 멈추지 않게
            self.log(f'영문법 자료를 올리다 문제가 생겼어요: {e}', 'error')
            report(True, phase='error', msg=f'올리다 문제가 생겼어요: {e}')
            self.next_try = time.time() + 600
            self.state.update({'pending': True})
            self._save()
