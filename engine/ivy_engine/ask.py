"""단어 자료 Claude에게 묻기 (1.9.0): 선생님 반 → 단어 화면이 보낸 글을 Claude에게 보내고 JSON 답을 돌려줘요.
예문 해석 만들기, PDF에서 단어와 문장 뽑기, 뜻 채우기에 써요. 강의실 사이트에는 API 키가 없어서 이 PC가 대신 물어요."""

import json
import re

from . import claude
from .quizgen import _errors
from .scriptgen import ScriptError

SYSTEM = '너는 영어 학원 선생님을 돕는다. 부탁에 맞는 JSON 하나만 돌려준다. 설명, 머리말, 코드 블록 표시 없이 JSON 만 쓴다.'


def _json_of(text):
    t = (text or '').strip()
    t = re.sub(r'^```(?:json)?\s*|\s*```$', '', t)
    try:
        return json.loads(t)
    except ValueError:
        pass
    for open_, close in (('{', '}'), ('[', ']')):
        a, b = t.find(open_), t.rfind(close)
        if a >= 0 and b > a:
            try:
                return json.loads(t[a:b + 1])
            except ValueError:
                continue
    raise ScriptError('Claude 답을 읽지 못했어요. 다시 해 주세요.')


def run(c, task, settings, prog, log=None):
    import anthropic

    key = (settings.get('claude_key') or '').strip()
    if not key:
        raise ScriptError('Claude API 키가 없어요. 제작 엔진 설정에서 넣어 주세요.')
    prompt = str(task.get('prompt') or '')
    if not prompt:
        raise ScriptError('물을 글이 없어요.')
    model = settings.get('claude_model') or 'claude-sonnet-5-5'
    client = anthropic.Anthropic(api_key=key, max_retries=4, timeout=600)
    prog(20, 'Claude가 답을 쓰는 중')

    def go():
        kw = {'model': model, 'max_tokens': claude.max_out(model, 16000), 'system': SYSTEM, 'messages': [{'role': 'user', 'content': prompt}]}
        return client.messages.create(**kw)

    msg = _errors(go)
    text = ''.join(getattr(b, 'text', '') for b in msg.content if getattr(b, 'type', '') == 'text')
    out = _json_of(text)
    c.task_done(task['id'], result=out)
    prog(100, '완성')
