"""아이비 그래머 정답 만들기 (1.11.0): 영문법 자료실 문항의 정답을 Claude 에게 몰아서 맡겨요(Message Batches, 값이 반).

차례
1) 1차 Sonnet: 모든 문항. 원본 해설이 있으면 해설 그림과 글을 같이 줘서 원본 정답을 뽑아요(src).
2) 2차 Sonnet: 원본 정답이 없는 문항(원본 정답 미확인, 같은 단원 해설 참고)과 1차가 해설과 맞추지 못했거나 자신 없는 문항.
   1차와 다르게 그림만 보고 처음부터 따로 풀어요(기계로 읽은 글자를 주지 않아요).
3) 3차 Opus: 1차와 2차 답이 다른 문항. 두 답을 보여 주고 다시 풀어 가려요.
4) 4차 Opus (1.11.4, 원장님: 확인 필요 문항도 AI가 정해 달라): 세 답이 모두 다른 문항. 세 답과 근거, 원본 해설을 같이 주고
   요청 하나에 2문항씩 천천히 다시 풀어 하나로 정해요. 자신 없음(conf=low)이 아니면 ai4, 아니면 5차로.
5) 5차 Opus (1.11.5): 4차도 자신 없던 문항. 대부분 여러 문항이 같이 쓰는 지시문이나 <보기>가 문항 그림 밖(앞 문항)에 있어서예요.
   같은 책 같은 쪽의 앞뒤 문항(지시문, 공통 지문, 문제 글자, 그림)을 같이 주고 요청 하나에 1문항씩 정해요. 자신 있게 정하면 ai5, 아니면 선생님 확인.
결과 표시: src(원본 해설에서 확인), ai2(따로 두 번 같음), ai3(셋 가운데 둘 같음), ai4(AI 네 번째 판정), ai5(AI 다섯 번째 판정, 앞뒤 문항과 함께),
check(선생님 확인 필요), ai1(한 번만 풂, 더 풀 차례), fail(못 풂)

- 자료실은 읽기만 해요. 결과는 엔진 기억(cache/grammar_keys.jsonl)과 사이트 자료 파일(key)에만 둬요. '원본 정답 미확인'을 원본 정답으로 바꾸지 않아요.
- 쓸 돈 한도(원)를 넘을 것 같으면 새 묶음을 보내지 않고 멈춰요. 값은 결과에 적힌 토큰 수로 셈해요(묶음 값은 반값).
- 엔진이 꺼졌다 켜져도 보낸 묶음 번호를 기억해 두었다가 결과를 마저 받아요.
"""

import base64
import json
import re
import threading
import time
import unicodedata

from . import claude, config, grammar

SONNET = 'claude-sonnet-5-5'
OPUS = 'claude-opus-5-5'
# 묶음(batch) 값: 보통 값의 반 (달러, 100만 토큰마다)
PRICE = {SONNET: (1.0, 5.0), OPUS: (2.0, 10.0)}
KRW = 1450  # 1달러 (넉넉히)
PER_REQ = 8  # 요청 하나에 문항 수 (지시문을 나눠 써서 싸요)
PER_REQ_PASS = {4: 2, 5: 1}  # 4차는 어려운 문항이라 요청 하나에 2문항씩, 5차는 앞뒤 문항 그림까지 넣어서 1문항씩
PER_BATCH = 80  # 묶음 하나에 요청 수 (문항 640개쯤, 35MB 안팎)
BATCH_BYTES = 60 * 1024 * 1024
INFLIGHT = 3
POLL = 60
RETRY = 2  # 결과를 못 받은 문항을 다시 보내는 횟수
STATE_FILE = 'grammar_keys_state.json'
RESULT_FILE = 'grammar_keys.jsonl'
EXPLANATION_MAX = 2000  # 사이트의 GRAMMAR_EXPLANATION_MAX와 같은 해설 저장 한도
FORMS = {
    'multiple_choice': '객관식', 'error_correction': '오류 수정', 'sentence_transformation': '문장 전환', 'translation': '영작', 'word_order': '어순 배열',
    'fill_blank': '빈칸 완성', 'usage_distinction': '용법 구별', 'binary_choice': '두 문장 선택', 'true_false': '옳고 그름', 'short_response': '단답',
}

SYSTEM = """너는 한국 중고등학교 영어 문법 문제의 정답지를 만드는 꼼꼼한 영어 선생님이다. 문항마다 문제 그림을 보고 정답과 짧은 근거를 낸다.

[입력]
- 문항마다 문항 ID, 개념, 문제 형태, 문제 그림이 있다. 문제 그림이 원본이다.
- '문제 글자'는 그림에서 기계로 읽은 글자라서 틀리거나 빠진 곳이 있을 수 있다. 그림과 다르면 그림을 따른다.
- '원본 해설'이 있으면 원본 책의 해설이다. 이웃 문항의 해설이 섞여 있을 수 있으니 이 문항에 맞는 부분만 쓴다.
- '원본 쪽에 적혀 있던 글'은 원본 쪽에 미리 인쇄돼 있던 답 조각이다. 예시 답일 수도 있다.

[정답 규칙]
1. 그림에 보이는 소문항을 하나도 빠뜨리지 않는다. 소문항 번호나 기호((1), ⓐ, A, 01 등)는 그림에 인쇄된 그대로 no 에 적는다. 소문항이 없으면 no 는 빈 글자.
2. 객관식(보기 ①~⑤): answer 에 보기 기호만 쓴다. '모두 고르시오', '2개 고르시오'처럼 여러 개면 쉼표로(예: ②, ④). '어색한 것의 개수는?' 같은 문제도 보기 기호로 답한다. kind=choice.
3. 괄호 안에서 고르기, (A)(B)(C) 고르기: 고른 말을 그대로 쓴다(칸이 여럿이면 차례대로 쉼표). kind=word.
4. 맞으면 O, 틀리면 X: answer 에 O 또는 X. 틀린 것을 고치라고 하면 fix 에 '틀린 말 → 고친 말'. kind=ox.
5. 빈칸, 형태 바꾸기, 단어 쓰기: 빈칸에 들어갈 말만 쓴다(빈칸이 여럿이면 차례대로 쉼표). kind=word.
6. 영작, 문장 전환, 배열, 문장 고쳐 쓰기: 완성 문장 전체를 쓴다. 첫 글자 대문자와 문장 부호까지. 주어진 단어, 단어 수, 조건(형태 바꾸기, 시제)을 지킨다. kind=sentence.
7. 오류 수정: fix 에 '틀린 말 → 고친 말'(여럿이면 쉼표), answer 에 고친 말(문장 전체를 고쳐 쓰라고 하면 고친 문장).
8. 다른 올바른 답(축약형, 같은 뜻의 다른 표현, that 과 which 처럼 둘 다 되는 말)이 있으면 accept 에 넣는다. 확실하지 않은 답은 넣지 않는다.
9. work 에는 학생에게 말해 주듯 핵심 문법 근거를 한국어 한두 문장으로 쓴다. 정답을 정하기 전에 먼저 쓴다.
10. 그림이 잘렸거나 보기가 안 보이거나 정답을 하나로 정할 수 없으면 conf=low 로 하고 note 에 까닭을 짧게 쓴다.
11. 모든 문항을 받은 차례대로, 문항 ID 를 그대로 써서 answer_keys 도구를 딱 한 번 불러 낸다. 도구 호출 밖에는 아무 글도 쓰지 않는다."""

PASS_TEXT = {
    1: '\n\n[이번 일]\n원본 해설이 있는 문항은 해설의 정답을 따르고 src=source 로 한다. 해설과 문제가 맞지 않거나 해설에 이 문항의 답이 없으면 직접 풀고 src=solved 로 한다. 원본 해설이 없는 문항은 직접 풀고 src=solved 로 한다.',
    2: '\n\n[이번 일]\n문제 그림만 보고 처음부터 직접 푼다. 보기와 조건을 한 번 더 확인한다. 모두 src=solved.',
    3: '\n\n[이번 일]\n두 선생님이 따로 푼 답(가, 나)이 서로 다르다. 그림을 보고 처음부터 다시 풀어 어느 쪽이 맞는지 가린다. 둘 다 틀렸으면 맞는 답을 쓴다. note 에 \'가 맞음\', \'나 맞음\', \'둘 다 틀림\' 가운데 하나와 까닭을 짧게 쓴다. 모두 src=solved.',
    4: ('\n\n[이번 일]\n세 선생님이 따로 푼 답(가, 나, 다)이 모두 다르다. 어려운 문항이니 서두르지 말고, 그림과 원본 해설(있으면)을 보고 '
        '지시문, 보기, 조건, 소문항 수를 하나씩 다시 확인하며 처음부터 풀어 정답을 하나로 정한다. 셋 가운데 맞는 답이 있으면 그 답을 쓰고, 모두 틀렸으면 맞는 답을 쓴다. '
        '세 답이 갈린 까닭(소문항을 다르게 나눔, 보기 기호를 잘못 읽음, 조건을 놓침 등)을 찾아 바로잡는다. '
        '그림이 잘렸거나 보기가 안 보이거나 정답을 하나로 정할 수 없을 때만 conf=low. '
        'note 에 \'가 맞음\', \'나 맞음\', \'다 맞음\', \'모두 틀림\' 가운데 하나와 까닭을 짧게 쓴다. 모두 src=solved.'),
    5: ('\n\n[이번 일]\n네 선생님이 푼 답(가, 나, 다, 라)이 서로 다르거나 자신이 없었다. 이 문항 그림만으로는 여러 문항이 같이 쓰는 지시문이나 <보기>, '
        '공통 지문이 그림 밖(보통 앞 문항)에 있어서 안 보일 때가 많다. 같은 쪽의 앞뒤 문항(이웃 문항)의 지시문, <보기>, 공통 지문, 그림을 함께 보고 '
        '이 문항이 따르는 지시문과 보기를 찾아 정답을 하나로 정한다. 보기 기호(ⓐ, ⓑ, A, B 등)로 답하는 문항은 이웃 문항 그림에서 찾은 보기의 기호를 쓴다. '
        '이웃 문항의 정답은 내지 말고 이 문항(문항 ID)만 낸다. 이웃 문항에서 지시문이나 보기를 찾았으면 work 첫머리에 짧게 적는다. '
        '그래도 지시문이나 보기를 찾을 수 없어 정답을 하나로 정할 수 없을 때만 conf=low. '
        'note 에 \'가 맞음\', \'나 맞음\', \'다 맞음\', \'라 맞음\', \'모두 틀림\' 가운데 하나와 까닭을 짧게 쓴다. 모두 src=solved.'),
}

TOOL = {
    'name': 'answer_keys',
    'description': '문항마다 정답을 낸다',
    'input_schema': {
        'type': 'object',
        'required': ['items'],
        'properties': {
            'items': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['id', 'work', 'parts', 'src', 'conf'],
                    'properties': {
                        'id': {'type': 'string', 'description': '문항 ID 그대로'},
                        'work': {'type': 'string', 'description': '핵심 문법 근거 한두 문장 (한국어). 정답보다 먼저'},
                        'parts': {
                            'type': 'array',
                            'description': '소문항마다 하나. 소문항이 없으면 하나',
                            'items': {
                                'type': 'object',
                                'required': ['no', 'kind', 'answer'],
                                'properties': {
                                    'no': {'type': 'string', 'description': '그림에 인쇄된 소문항 번호나 기호. 없으면 빈 글자'},
                                    'kind': {'type': 'string', 'enum': ['choice', 'ox', 'word', 'sentence', 'count', 'other']},
                                    'answer': {'type': 'string', 'description': '정답 (객관식은 ①~⑤ 기호)'},
                                    'accept': {'type': 'array', 'items': {'type': 'string'}, 'description': '같이 맞게 볼 다른 답'},
                                    'fix': {'type': 'string', 'description': '오류 수정이면 틀린 말 → 고친 말'},
                                },
                            },
                        },
                        'src': {'type': 'string', 'enum': ['source', 'solved']},
                        'conf': {'type': 'string', 'enum': ['high', 'mid', 'low']},
                        'note': {'type': 'string'},
                    },
                },
            }
        },
    },
}


def _clip(s, n):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    return s[:n]


# ------------------------------------------------------------ 정답 견주기
_CIRCLED = {c: str(i + 1) for i, c in enumerate('①②③④⑤⑥⑦⑧⑨⑩')}


def _norm(kind, s):
    s = str(s or '')
    if kind == 'choice':
        s = re.sub(r'[①-⑩]', r' \g<0> ', s)
    s = unicodedata.normalize('NFKC', s).lower()
    s = re.sub(r"[’‘`´]", "'", s).replace('“', '"').replace('”', '"')
    if kind in ('choice', 'count'):
        return ','.join(sorted(set(re.findall(r'\d+', s)))) or re.sub(r'\W+', '', s)
    if kind == 'ox':
        s = s.replace('○', 'o').replace('×', 'x').replace('✕', 'x')
        m = re.search(r'[ox]', s)
        return m.group(0) if m else s.strip()
    s = re.sub(r"[^\w\s']", ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def _no(s):
    s = unicodedata.normalize('NFKC', ''.join(_CIRCLED.get(ch, ch) for ch in str(s or ''))).lower()
    return re.sub(r'[\s().\[\]{}:]', '', s)


def same(a, b):
    """두 풀이의 정답이 같은지 (소문항마다, 같이 맞는 답도 봐요)"""
    pa, pb = a.get('parts') or [], b.get('parts') or []
    if not pa or not pb or len(pa) != len(pb):
        return False
    nos_a = [_no(p.get('no')) for p in pa]
    nos_b = [_no(p.get('no')) for p in pb]
    if all(nos_a) and sorted(nos_a) == sorted(nos_b):
        pb = sorted(pb, key=lambda p: nos_a.index(_no(p.get('no'))))
    for x, y in zip(pa, pb):
        kind = x.get('kind') if x.get('kind') == y.get('kind') else 'word'
        ax = {_norm(kind, x.get('answer'))} | {_norm(kind, v) for v in (x.get('accept') or [])}
        ay = {_norm(kind, y.get('answer'))} | {_norm(kind, v) for v in (y.get('accept') or [])}
        if _norm(kind, x.get('answer')) not in ay and _norm(kind, y.get('answer')) not in ax:
            return False
    return True


def show(r):
    """프롬프트에 보일 정답 한 줄"""
    out = []
    for p in r.get('parts') or []:
        a = p.get('answer') or ''
        if p.get('fix'):
            a = f'{a} ({p["fix"]})'
        out.append(f'{p.get("no") or ""} {a}'.strip())
    return ' / '.join(out)


# ------------------------------------------------------------ 요청 만들기
def _img_block(path):
    data = path.read_bytes()
    media = 'image/webp' if data[:4] == b'RIFF' else 'image/png' if data[:4] == b'\x89PNG' else 'image/jpeg'
    try:
        from PIL import Image

        with Image.open(path) as im:
            w, h = im.size
            if max(w, h) > 7800:  # 너무 긴 그림은 줄여서 보내요 (8000px 넘으면 받지 않아요)
                import io

                k = 7800 / max(w, h)
                buf = io.BytesIO()
                im.convert('RGB').resize((max(1, int(w * k)), max(1, int(h * k)))).save(buf, 'WEBP', quality=85)
                data, media = buf.getvalue(), 'image/webp'
    except Exception:
        pass
    return {'type': 'image', 'source': {'type': 'base64', 'media_type': media, 'data': base64.b64encode(data).decode('ascii')}}


def item_blocks(lib, it, pass_no, prev=None, near=None):
    q, s, labels = it['q'], it['s'], it['labels']
    lines = [f'문항 ID: {q["id"]}', f'개념: {", ".join(labels) or "-"}', f'문제 형태: {", ".join(FORMS.get(f, f) for f in q.get("format_ids") or []) or "-"}']
    if pass_no == 5 and q.get('printed_number'):
        lines.append(f'원래 번호: {q.get("printed_number")}')
    if q.get('instruction'):
        lines.append(f'지시문: {_clip(q["instruction"], 300)}')
    if pass_no != 2:
        if q.get('context_text'):
            lines.append(f'공통 지문(기계로 읽은 글자): {_clip(q["context_text"], 600)}')
        lines.append(f'문제 글자(기계로 읽은 글자, 그림이 원본): {_clip(q.get("question_text"), 900)}')
    pre = [_clip(x.get('text') if isinstance(x, dict) else x, 120) for x in (s.get('prefilled_answer_fragments') or [])][:6]
    if pre:
        lines.append(f'원본 쪽에 적혀 있던 글: {" | ".join(pre)}')
    if pass_no == 3 and prev:
        lines.append(f'가의 답: {show(prev[0])}')
        lines.append(f'나의 답: {show(prev[1])}')
    if pass_no in (4, 5) and prev:
        for name, r in zip('가나다라', prev):
            if r:
                memo = f', 메모: {_clip(r.get("note"), 120)}' if pass_no == 5 and r.get('note') else ''
                lines.append(f'{name}의 답: {show(r)} (근거: {_clip(r.get("work"), 200) or "-"}{memo})')
    blocks = [{'type': 'text', 'text': '\n'.join(lines)}, _img_block(lib / it['img'])]
    if pass_no in (1, 4, 5) and s.get('solution_status') == 'source_text_available':
        txt = _clip(s.get('solution_text'), 900)
        blocks.append({'type': 'text', 'text': f'원본 해설(기계로 읽은 글자): {txt}' if txt else '원본 해설 그림:'})
        rel = grammar._rel(s.get('solution_asset'))
        if rel and rel != it['img']:
            try:
                blocks.append(_img_block(lib / rel))
            except OSError:
                pass
    # 5차: 같은 쪽 앞뒤 문항 (같이 쓰는 지시문, <보기>, 공통 지문). 그림은 가까운 문항 셋까지
    if pass_no == 5 and near:
        blocks.append({'type': 'text', 'text': '아래는 같은 책 같은 쪽의 앞뒤 문항(이웃 문항)이에요. 위 문항이 따르는 지시문이나 <보기>를 찾는 데만 쓰세요.'})
        shown = 0
        for d, nit in sorted(near, key=lambda x: abs(x[0])):
            nq = nit['q']
            nl = [f'[이웃 문항: {abs(d)}개 {"앞" if d < 0 else "뒤"}] 원래 번호: {nq.get("printed_number") or "-"}']
            if nq.get('instruction'):
                nl.append(f'지시문: {_clip(nq["instruction"], 300)}')
            if nq.get('context_text'):
                nl.append(f'공통 지문(기계로 읽은 글자): {_clip(nq["context_text"], 500)}')
            nl.append(f'문제 글자(기계로 읽은 글자): {_clip(nq.get("question_text"), 500)}')
            blocks.append({'type': 'text', 'text': '\n'.join(nl)})
            if shown < 3:
                try:
                    blocks.append(_img_block(lib / nit['img']))
                    shown += 1
                except OSError:
                    pass
    return blocks


def request_params(model, pass_no, blocks):
    params = {
        'model': model,
        'max_tokens': claude.max_out(model, 4000 if pass_no < 3 else 8000),
        'system': SYSTEM + PASS_TEXT[pass_no],
        'messages': [{'role': 'user', 'content': blocks}],
        'tools': [TOOL],
        'tool_choice': {'type': 'tool', 'name': TOOL['name']} if claude.forced_ok(model) else {'type': 'auto'},
    }
    th = claude.thinking_for(model)
    if th:
        params['thinking'] = th
    return params


def parse_message(msg):
    """결과 메시지에서 문항마다 풀이 {id: {...}} 를 꺼내요 (도구를 안 불렀으면 글에서 JSON 을 찾아요)"""
    data = None
    for b in getattr(msg, 'content', None) or []:
        if getattr(b, 'type', '') == 'tool_use' and getattr(b, 'name', '') == TOOL['name']:
            data = b.input
            break
    if data is None:
        text = ''.join(getattr(b, 'text', '') or '' for b in getattr(msg, 'content', None) or [] if getattr(b, 'type', '') == 'text')
        m = re.search(r'\{[\s\S]*"items"[\s\S]*\}', text)
        if m:
            try:
                data = json.loads(m.group(0))
            except ValueError:
                data = None
    out = {}
    for x in (data or {}).get('items') or []:
        if not isinstance(x, dict) or not x.get('id'):
            continue
        parts = []
        for p in x.get('parts') or []:
            if not isinstance(p, dict) or not str(p.get('answer') or '').strip():
                continue
            parts.append({'no': _clip(p.get('no'), 20), 'kind': p.get('kind') if p.get('kind') in ('choice', 'ox', 'word', 'sentence', 'count', 'other') else 'other',
                          'answer': _clip(p.get('answer'), 600), 'accept': [_clip(a, 300) for a in (p.get('accept') or []) if str(a or '').strip()][:8], 'fix': _clip(p.get('fix'), 300)})
        if parts:
            out[str(x['id'])] = {'parts': parts, 'work': _clip(x.get('work'), EXPLANATION_MAX), 'src': x.get('src') if x.get('src') in ('source', 'solved') else 'solved',
                                 'conf': x.get('conf') if x.get('conf') in ('high', 'mid', 'low') else 'mid', 'note': _clip(x.get('note'), 200)}
    return out


def cost_usd(model, usage):
    pin, pout = PRICE.get(model, PRICE[OPUS])
    i = (getattr(usage, 'input_tokens', 0) or 0) + (getattr(usage, 'cache_creation_input_tokens', 0) or 0) * 1.25 + (getattr(usage, 'cache_read_input_tokens', 0) or 0) * 0.1
    return (i * pin + (getattr(usage, 'output_tokens', 0) or 0) * pout) / 1e6


# 보내기 전 어림값 (원): 문항 하나에 1차 약 1.9원, 2차 약 1.6원, 3차(Opus) 약 11원
EST_KRW = {1: 1.9, 2: 1.6, 3: 11.0, 4: 40.0, 5: 70.0}


# ------------------------------------------------------------ 정답 만들기
class KeyMaker:
    """엔진이 인사(hello)할 때 tick 을 불러요. 원장님이 정답 만들기를 맡겼으면 따로 스레드로 돌려요."""

    def __init__(self, log):
        self.log = log
        self.thread = None
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.want = 0
        self.budget = 0
        self.live = {}
        self.next_try = 0.0

    def busy(self):
        return bool(self.thread and self.thread.is_alive())

    def tick(self, origin, token, keys, path, settings):
        if not self.lock.acquire(blocking=False):
            return
        try:
            if not isinstance(keys, dict):
                return
            self.want = int(keys.get('want') or 0)
            self.budget = int(keys.get('budget') or 0)
            if not self.want:
                self.stop.set()  # 멈춤: 새 묶음을 보내지 않고, 보낸 묶음의 결과만 마저 받아요
                return
            if self.busy() or time.time() < self.next_try:
                return
            st = _load(STATE_FILE, {})
            if st.get('done_want') == self.want and st.get('done_stamps') and grammar.find_library(path) and st.get('done_stamps') == grammar.stamps(grammar.find_library(path)):
                return  # 다 만들었고 자료실도 그대로예요
            key = (settings.get('claude_key') or '').strip()
            if not key:
                self.live = {'phase': 'error', 'msg': '엔진 설정에 Claude API 키가 없어요.'}
                return
            self.stop.clear()
            self.thread = threading.Thread(target=self._run, args=(origin, token, path, key), name='grammar-keys', daemon=True)
            self.thread.start()
        finally:
            self.lock.release()

    # -------------------------------------------------------- 돌리기
    def _run(self, origin, token, path, api_key):
        import anthropic

        up = grammar.Uploader(origin, {'Authorization': f'Bearer {token}', 'User-Agent': 'IvyEngine-grammar-keys'}, self.log, None)
        client = anthropic.Anthropic(api_key=api_key, max_retries=4, timeout=1800)
        stats = {'phase': 'prepare', 'msg': '정답 만들 문항을 고르는 중', 'want': self.want}
        last = {'report': 0.0, 'upload': 0.0, 'key_h': ''}

        def report(force=False, **kw):
            stats.update(kw)
            self.live = dict(stats)
            if force or time.time() - last['report'] > 60:
                last['report'] = time.time()
                try:
                    up._call('POST', '/api/engine/gr/keys', json={'stats': stats}, tries=2, timeout=(10, 30))
                except grammar.GrammarError:
                    pass

        try:
            lib = grammar.find_library(path)
            if not lib:
                report(True, phase='error', msg='영문법 자료실을 찾지 못했어요.')
                self.next_try = time.time() + 600
                return
            raw = grammar.read_library(lib)
            items = self._items(lib, raw)
            st = _load(STATE_FILE, {})
            if st.get('lib') != str(lib):
                st = {'lib': str(lib), 'batches': [], 'spent': 0.0, 'tries': {}}
            res = _load_results()
            self.log(f'영문법 정답 만들기를 시작해요 (문항 {len(items):,}개, 한도 {self.budget:,}원).')
            while True:
                # 끝난 묶음 결과 받기
                for b in [b for b in st['batches'] if b.get('status') != 'collected']:
                    self._poll(client, b, res, st)
                _save(STATE_FILE, st)
                pass_no, chunk = self._plan(items, res, st)
                summary = self._summary(items, res)
                spent_krw = int(st['spent'] * KRW)
                inflight = [b for b in st['batches'] if b.get('status') != 'collected']
                report(phase='run', total=len(items), done=summary['done'], pass_no=pass_no or 0, inflight=len(inflight), spent=spent_krw, budget=self.budget,
                       msg=f'정답 {summary["done"]:,}/{len(items):,}개, 쓴 돈 {spent_krw:,}원', **{k: summary[k] for k in ('src', 'ai2', 'ai3', 'ai4', 'ai5', 'ai1', 'check', 'fail')})
                self._upload(up, items, res, summary, stats, last)
                if not chunk and not inflight:
                    break
                # 새 묶음 보내기 (멈춤이 아니고, 한도 안이고, 보낸 묶음이 적을 때)
                if chunk and not self.stop.is_set() and len(inflight) < INFLIGHT:
                    est = EST_KRW[pass_no] * len(chunk)
                    pending = sum(b.get('est', 0) for b in inflight)
                    if spent_krw + pending + est > self.budget:
                        if not inflight:
                            report(True, phase='budget', msg=f'쓸 돈 한도({self.budget:,}원)에 닿아서 멈췄어요. 한도를 올리면 이어서 만들어요.')
                            self.next_try = time.time() + 1800
                            break
                    else:
                        try:
                            self._send(client, lib, items, res, st, pass_no, chunk)
                            _save(STATE_FILE, st)
                            continue
                        except anthropic.BadRequestError as e:
                            m = str(e).lower()
                            if 'credit' in m or 'balance' in m:
                                report(True, phase='credit', msg='Claude API 크레딧이 없어서 기다려요. 충전하면 이어서 만들어요.')
                                self.next_try = time.time() + 600
                                break
                            raise
                        except (anthropic.RateLimitError, anthropic.APIConnectionError, anthropic.InternalServerError) as e:
                            self.log(f'정답 묶음을 보내지 못해 잠시 뒤 다시 해요: {e.__class__.__name__}', 'warn')
                if self.stop.is_set() and not inflight:
                    report(True, phase='paused', msg='정답 만들기를 멈췄어요.')
                    break
                time.sleep(POLL)
            if not self.stop.is_set():
                summary = self._summary(items, res)
                if not self._plan(items, res, st)[1]:
                    st['done_want'] = self.want
                    st['done_stamps'] = raw['stamps']
                    _save(STATE_FILE, st)
                    self._upload(up, items, res, summary, stats, last, force=True)
                    report(True, phase='done', msg=f'정답 만들기를 마쳤어요. 쓴 돈 {int(st["spent"] * KRW):,}원')
                    self.log(f'영문법 정답 만들기를 마쳤어요 (원본 {summary["src"]:,}, AI 두 번 같음 {summary["ai2"]:,}, 셋 중 둘 {summary["ai3"]:,}, 네 번째 판정 {summary["ai4"]:,}, 다섯 번째 판정 {summary["ai5"]:,}, 확인 필요 {summary["check"]:,}).')
        except Exception as e:
            self.log(f'영문법 정답 만들기에서 문제가 생겼어요: {e}', 'error')
            report(True, phase='error', msg=f'정답 만들기에서 문제가 생겼어요: {e}')
            self.next_try = time.time() + 900

    def _items(self, lib, raw):
        concepts = {c['id']: c.get('label', '') for c in raw['cat'].get('concepts', [])}
        sols = {s['id']: s for s in raw['sol']}
        hashes = grammar.Hashes(lib)
        items = []
        for q in raw['q']:
            rel = grammar._rel(q.get('student_asset'))
            got = hashes.get(rel) if rel else None
            if not got:
                continue
            items.append({'id': q['id'], 'q': q, 's': sols.get(q['id'], {}), 'img': rel, 'sha': got[0], 'labels': [concepts[c] for c in q.get('concept_ids') or [] if c in concepts]})
        hashes.save()
        return items

    def _need2(self, it, r1):
        """2차가 필요한지: 원본 정답이 없거나, 1차가 해설과 맞추지 못했거나 자신 없으면"""
        return it['s'].get('solution_status') != 'source_text_available' or r1.get('src') != 'source' or r1.get('conf') == 'low'

    def _state_of(self, it, res):
        """(표시, 쓸 풀이) — 표시: src ai2 ai3 check ai1 fail, 없으면 None(아직)"""
        i, sha = it['id'], it['sha']
        r = [res.get(p, {}).get(i) for p in (1, 2, 3, 4, 5)]
        r = [x if x and x.get('sha') == sha else None for x in r]
        tries = res.get('tries', {})
        if not r[0]:
            return ('fail', None) if tries.get(f'1:{i}', 0) > RETRY else (None, None)
        if not self._need2(it, r[0]):
            return 'src', r[0]
        if not r[1]:
            return 'ai1', r[0]
        if same(r[0], r[1]):
            return 'ai2', r[1] if r[1].get('conf') == 'high' else r[0]
        if not r[2]:
            # 3차를 여러 번 못 받았으면 4차로 (4차도 못 정하면 선생님 확인)
            return self._last(r, r[0]) if tries.get(f'3:{i}', 0) > RETRY else ('ai1', r[0])
        if same(r[2], r[0]) or same(r[2], r[1]):
            return 'ai3', r[2]
        return self._last(r, r[2])

    @staticmethod
    def _last(r, fallback):
        """세 답이 모두 달랐던 문항: 4차가 자신 있게 정했으면 ai4, 5차(앞뒤 문항과 함께)가 정했으면 ai5, 아니면 선생님 확인"""
        if r[3] and r[3].get('conf') != 'low':
            return 'ai4', r[3]
        if len(r) > 4 and r[4] and r[4].get('conf') != 'low':
            return 'ai5', r[4]
        return 'check', fallback

    def _is_check(self, it, res):
        """4차를 보낼 문항인지 (지금 표시가 선생님 확인이고 4차 답이 아직 없음)"""
        s, _ = self._state_of(it, res)
        return s == 'check' and not (res.get(4, {}).get(it['id']) and res[4][it['id']].get('sha') == it['sha'])

    def _is_check5(self, it, res):
        """5차를 보낼 문항인지 (4차를 받았거나 여러 번 못 받았는데 아직 선생님 확인이고, 5차 답이 아직 없음)"""
        i, sha = it['id'], it['sha']
        s, _ = self._state_of(it, res)
        if s != 'check':
            return False
        r4 = res.get(4, {}).get(i)
        r5 = res.get(5, {}).get(i)
        had4 = (r4 and r4.get('sha') == sha) or res.get('tries', {}).get(f'4:{i}', 0) > RETRY
        return bool(had4) and not (r5 and r5.get('sha') == sha)

    @staticmethod
    def _near(items, pos, it, before=3, after=2):
        """같은 책 같은 쪽(앞 문항은 바로 앞 쪽까지)의 앞뒤 문항 [(거리, 문항)]: 5차가 같이 쓰는 지시문과 보기를 찾게"""
        k = pos.get(it['id'])
        if k is None:
            return []
        q = it['q']
        src, pg = q.get('source_id'), int(q.get('pdf_page') or 0)
        out = []
        for d in range(1, before + 1):
            j = k - d
            if j < 0:
                break
            n = items[j]['q']
            if n.get('source_id') != src or not 0 <= pg - int(n.get('pdf_page') or 0) <= 1:
                break
            out.append((-d, items[j]))
        for d in range(1, after + 1):
            j = k + d
            if j >= len(items):
                break
            n = items[j]['q']
            if n.get('source_id') != src or int(n.get('pdf_page') or 0) != pg:
                break
            out.append((d, items[j]))
        return out

    def _summary(self, items, res):
        out = {k: 0 for k in ('src', 'ai2', 'ai3', 'ai4', 'ai5', 'ai1', 'check', 'fail')}
        for it in items:
            s, _ = self._state_of(it, res)
            if s:
                out[s] += 1
        out['done'] = out['src'] + out['ai2'] + out['ai3'] + out['ai4'] + out['ai5'] + out['check']
        return out

    def _plan(self, items, res, st):
        """다음에 보낼 (차례, 문항들). 이미 보낸 묶음에 든 문항은 빼요"""
        sent = set()
        for b in st['batches']:
            if b.get('status') != 'collected':
                for ids in b['reqs'].values():
                    sent.update((b['pass'], i) for i in ids)
        tries = res.setdefault('tries', {})
        for p in (1, 2, 3, 4, 5):
            chunk = []
            per = PER_REQ_PASS.get(p, PER_REQ)
            for it in items:
                i, sha = it['id'], it['sha']
                if (p, i) in sent:
                    continue
                r = [res.get(x, {}).get(i) for x in (1, 2, 3)]
                r = [x if x and x.get('sha') == sha else None for x in r]
                if tries.get(f'{p}:{i}', 0) > RETRY:
                    continue
                if p == 1:
                    ok = not r[0]
                elif p == 2:
                    ok = r[0] and not r[1] and self._need2(it, r[0])
                elif p == 3:
                    ok = r[0] and r[1] and not r[2] and self._need2(it, r[0]) and not same(r[0], r[1])
                elif p == 4:
                    ok = self._is_check(it, res)
                else:
                    ok = self._is_check5(it, res)
                if ok:
                    chunk.append(it)
                if len(chunk) >= per * PER_BATCH:
                    break
            if chunk:
                return p, chunk
        return None, []

    def _send(self, client, lib, items, res, st, pass_no, chunk):
        model = OPUS if pass_no >= 3 else SONNET
        per = PER_REQ_PASS.get(pass_no, PER_REQ)
        reqs, ids_of, size = [], {}, 0
        n = len(st['batches'])
        pos = {it['id']: k for k, it in enumerate(items)} if pass_no == 5 else {}
        for k in range(0, len(chunk), per):
            part = chunk[k:k + per]
            blocks = [{'type': 'text', 'text': f'문항 {len(part)}개예요. 차례대로 정답을 내 주세요.'}]
            for it in part:
                prev = None
                if pass_no == 3:
                    prev = (res[1][it['id']], res[2][it['id']])
                elif pass_no == 4:
                    prev = (res[1].get(it['id']), res[2].get(it['id']), res.get(3, {}).get(it['id']))
                elif pass_no == 5:
                    prev = (res[1].get(it['id']), res[2].get(it['id']), res.get(3, {}).get(it['id']), res.get(4, {}).get(it['id']))
                try:
                    blocks += item_blocks(lib, it, pass_no, prev, self._near(items, pos, it) if pass_no == 5 else None)
                except OSError:
                    continue
            params = request_params(model, pass_no, blocks)
            body = json.dumps(params)
            if reqs and size + len(body) > BATCH_BYTES:
                break
            cid = f'p{pass_no}-{n}-{k // per}'
            reqs.append({'custom_id': cid, 'params': params})
            ids_of[cid] = [it['id'] for it in part]
            size += len(body)
        if not reqs:
            return
        b = client.messages.batches.create(requests=reqs)
        sent_ids = {i for v in ids_of.values() for i in v}
        st['batches'].append({'id': b.id, 'pass': pass_no, 'model': model, 'reqs': ids_of, 'sha': {it['id']: it['sha'] for it in chunk if it['id'] in sent_ids},
                              'status': 'sent', 'at': time.time(), 'est': EST_KRW[pass_no] * len(sent_ids)})
        sent = len(sent_ids)
        self.log(f'  · 정답 {pass_no}차 묶음을 보냈어요 (문항 {sent:,}개, {size / 1e6:.0f}MB)')

    def _poll(self, client, b, res, st):
        try:
            mb = client.messages.batches.retrieve(b['id'])
        except Exception as e:  # 인터넷이 잠깐 끊겼으면 다음에 다시 봐요
            self.log(f'  · 정답 묶음 상황을 보지 못했어요: {e.__class__.__name__}', 'warn')
            return
        b['status'] = mb.processing_status
        if mb.processing_status != 'ended':
            return
        got = set()
        spent = 0.0
        for r in client.messages.batches.results(b['id']):
            ids = b['reqs'].get(r.custom_id) or []
            if getattr(r.result, 'type', '') != 'succeeded':
                continue
            msg = r.result.message
            spent += cost_usd(b['model'], msg.usage)
            parsed = parse_message(msg)
            for i in ids:
                x = parsed.get(i)
                if x:
                    x.update({'qid': i, 'pass': b['pass'], 'sha': b['sha'].get(i, ''), 'at': int(time.time())})
                    res.setdefault(b['pass'], {})[i] = x
                    _append_result(x)
                    got.add(i)
        tries = res.setdefault('tries', {})
        missed = [i for ids in b['reqs'].values() for i in ids if i not in got]
        for i in missed:
            tries[f'{b["pass"]}:{i}'] = tries.get(f'{b["pass"]}:{i}', 0) + 1
        _save_tries(tries)
        st['spent'] = float(st.get('spent', 0)) + spent
        b['status'] = 'collected'
        b['spent'] = spent
        self.log(f'  · 정답 {b["pass"]}차 묶음 결과를 받았어요 ({len(got):,}개, 못 받은 {len(missed)}개, {int(spent * KRW):,}원)')

    def _upload(self, up, items, res, summary, stats, last, force=False):
        """사이트 정답 자료(key)를 새로 올려요 (3분에 한 번까지)"""
        if not force and time.time() - last['upload'] < 180:
            return
        out = {}
        for it in items:
            s, r = self._state_of(it, res)
            if not s or not r:
                continue
            out[it['id']] = [s, [[p['no'], p['kind'], p['answer'], p.get('accept') or [], p.get('fix') or ''] for p in r['parts']], r.get('work') or '', r.get('conf') or '', r.get('note') or '']
        if not out:
            return
        sha, gz, n = grammar.pack(out)
        last['upload'] = time.time()
        if sha == last['key_h']:
            return
        try:
            up.put_data('key', sha, gz)
            up._call('POST', '/api/engine/gr/keys', json={'file': {'h': sha, 'n': n, 'z': len(gz)}, 'stats': stats}, tries=3, timeout=(10, 60))
            last['key_h'] = sha
        except grammar.GrammarError as e:
            self.log(f'  · 정답 자료를 사이트에 올리지 못했어요: {e}', 'warn')


# ------------------------------------------------------------ 기억 파일
def _load(name, default):
    try:
        return json.loads((config.cache_dir() / name).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return default


def _save(name, obj):
    p = config.cache_dir() / name
    tmp = p.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
    tmp.replace(p)


def _append_result(x):
    with open(config.cache_dir() / RESULT_FILE, 'a', encoding='utf-8') as f:
        f.write(json.dumps(x, ensure_ascii=False) + '\n')


def _save_tries(tries):
    _save('grammar_keys_tries.json', tries)


def _load_results():
    res = {1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 'tries': _load('grammar_keys_tries.json', {})}
    try:
        with open(config.cache_dir() / RESULT_FILE, encoding='utf-8') as f:
            for line in f:
                try:
                    x = json.loads(line)
                except ValueError:
                    continue
                if x.get('pass') in (1, 2, 3, 4, 5) and x.get('qid'):
                    res[x['pass']][x['qid']] = x
    except OSError:
        pass
    return res


def selftest():
    """정답 견주기 시험 (엔진 없이)"""
    a = {'parts': [{'no': '(1)', 'kind': 'choice', 'answer': '②, ④'}]}
    b = {'parts': [{'no': '1', 'kind': 'choice', 'answer': '④,②'}]}
    assert same(a, b)
    c = {'parts': [{'no': '', 'kind': 'sentence', 'answer': "He doesn't like it."}]}
    d = {'parts': [{'no': '', 'kind': 'sentence', 'answer': 'He does not like it', 'accept': ["He doesn't like it."]}]}
    assert same(c, d)
    e = {'parts': [{'no': '', 'kind': 'ox', 'answer': 'X'}]}
    f = {'parts': [{'no': '', 'kind': 'ox', 'answer': 'O'}]}
    assert not same(e, f)
    # 세 답이 모두 다르면 4차가 정해요 (자신 없음이면 선생님 확인)
    km = KeyMaker(lambda *a, **k: None)
    it = {'id': 'q1', 'sha': 's', 's': {'solution_status': 'none'}}
    r1 = {'sha': 's', 'conf': 'mid', 'parts': [{'no': '', 'kind': 'choice', 'answer': '①'}]}
    r2 = {'sha': 's', 'conf': 'mid', 'parts': [{'no': '', 'kind': 'choice', 'answer': '②'}]}
    r3 = {'sha': 's', 'conf': 'mid', 'parts': [{'no': '', 'kind': 'choice', 'answer': '③'}]}
    res = {1: {'q1': r1}, 2: {'q1': r2}, 3: {'q1': r3}, 4: {}, 'tries': {}}
    assert km._state_of(it, res)[0] == 'check' and km._is_check(it, res)
    assert km._plan([it], res, {'batches': []}) == (4, [it])
    res[4]['q1'] = {'sha': 's', 'conf': 'high', 'parts': [{'no': '', 'kind': 'choice', 'answer': '②'}]}
    assert km._state_of(it, res) == ('ai4', res[4]['q1']) and not km._is_check(it, res)
    assert km._plan([it], res, {'batches': []}) == (None, [])
    res[4]['q1'] = {'sha': 's', 'conf': 'low', 'parts': []}
    assert km._state_of(it, res)[0] == 'check' and not km._is_check(it, res)
    # 4차도 자신 없으면 5차(앞뒤 문항과 함께)
    assert km._is_check5(it, res) and km._plan([it], res, {'batches': []}) == (5, [it])
    res[5] = {'q1': {'sha': 's', 'conf': 'mid', 'parts': [{'no': '', 'kind': 'choice', 'answer': '③'}]}}
    assert km._state_of(it, res) == ('ai5', res[5]['q1']) and not km._is_check5(it, res)
    assert km._plan([it], res, {'batches': []}) == (None, [])
    res[5]['q1'] = {'sha': 's', 'conf': 'low', 'parts': []}
    assert km._state_of(it, res)[0] == 'check' and km._plan([it], res, {'batches': []}) == (None, [])
    # 이웃 문항: 같은 책 같은 쪽(앞은 바로 앞 쪽까지)
    mk = lambda i, src, pg: {'id': i, 'q': {'id': i, 'source_id': src, 'pdf_page': pg}}
    its = [mk('a', 'b1', 3), mk('b', 'b1', 4), mk('c', 'b1', 4), mk('d', 'b1', 4), mk('e', 'b1', 5), mk('f', 'b2', 5)]
    pos = {x['id']: k for k, x in enumerate(its)}
    assert [(d, x['id']) for d, x in km._near(its, pos, its[2])] == [(-1, 'b'), (-2, 'a'), (1, 'd')]
    return True


