"""아이비 그래머 추가 문제 새로 만들기 (1.14.3)

원장님 12/4: "깨끗하다는 기준이 사진은 절대 안 된다. 그냥 사진은 전부 옮겨서 새로 만들어라."
영문법 자료실의 사진 문항(옛 문제집 쪽을 잘라 온 그림)을 보고, 같은 개념·문제 형태·난이도의 글자 문제를 새로 써요.
시중 교재의 문장, 보기, 해설은 옮겨 적지 않아요. 개념과 유형만 참고하고 예문·발문·보기·해설은 모두 새로 써요
(PROPOSALS: "시중 교재와 다른 서비스의 문제나 문장을 옮겨 적지 않아요", GPT #848 검수).
학생과 선생님 화면, 인쇄물에는 이렇게 새로 쓴 글자 문항만 나가요. 사진은 어디에도 나가지 않아요.

차례 (정답 만들기와 같은 묶음 처리, 값이 반)
1) 쓰기 Sonnet: 사진, 기계로 읽은 글자, 원래 정답(참고)을 보고 새 문항(발문, 문제 글, 정답, 해설)을 써요.
   개념을 알 수 없거나 문법 공부가 아니거나 공부가 안 되는 문항은 빼요(keep=false).
2) 풀기 Sonnet: 새 문항 글자만 보고(사진도 1차 정답도 없이) 따로 풀어요. 1차 정답과 같아야 해요.
3) 가리기 Opus: 따로 푼 답이 다르거나, 1차가 자신 없거나, 뺐거나, 모양 검사(보기 기호, 소문항 수, 빈칸)나
   베낌 검사(원래 영어 문장을 그대로 씀)에 걸린 문항. 사진과 1차 글, 따로 푼 답을 보고 고쳐 쓰거나 빼요.
4) 다른 답 판정 Sonnet (1.13.1): 같이 맞게 볼 다른 답(accept)이 있으면 하나씩 O/X 로 판정해 X 는 빼요. 판정을 못 받으면 다른 답을 모두 빼요.
   (시험 200문항에서 'A as well as B' 를 뒤바꾼 답, 수 일치가 틀린 답이 다른 답에 들어간 것을 막아요)
결과: ok(1차 그대로), ok2(Opus 가 정함), drop(뺌, 까닭과 함께), check(Opus 도 자신 없음·검사에 걸림 → 화면에 안 나가요)

- 자료실은 읽기만 해요. 결과는 엔진 기억(cache/grammar_rewrite.jsonl)과 사이트 자료 파일(rt)에만 둬요.
- limit 이 있으면(시험 돌리기) 문제 형태와 책 종류가 고르게 섞이도록 그 수만큼만 하고, 결과는 검수용(rtx)으로만 올려요.
- 한 번 돌리는 동안 원장님 요청(want, limit)은 시작할 때 값으로 고정해요. 새 요청은 다음 차례에 해요.
- 쓸 돈 한도(원)를 넘을 것 같으면 새 묶음을 보내지 않아요. 엔진이 꺼졌다 켜져도 보낸 묶음을 기억해 두었다가 결과를 마저 받아요.
"""

import hashlib
import json
import re
import threading
import time

from . import claude, config, grammar
from . import grammar_keys as gk

SONNET = gk.SONNET
OPUS = gk.OPUS
PER_REQ = {1: 6, 2: 10, 3: 3, 4: 10}
MODEL = {1: SONNET, 2: SONNET, 3: OPUS, 4: SONNET}
PASSES = (1, 2, 3, 4)
REV = 4  # 프롬프트 판. 바뀌면 예전 판 결과는 쓰지 않고 새로 만들어요 (2: 다른 답 판정 / 3: 학교 시험 모양만 / 4: 책 시험의 짜임과 배치, 12/5)
PER_BATCH = 80
BATCH_BYTES = 60 * 1024 * 1024
INFLIGHT = 3
POLL = 60
RETRY = 2
STATE_FILE = 'grammar_rewrite_state.json'  # 옮겨 쓰기(옛 방식) 기억과 섞이지 않게 이름을 바꿨어요
RESULT_FILE = 'grammar_rewrite.jsonl'
TRIES_FILE = 'grammar_rewrite_tries_r4.json'  # 판(REV)이 바뀌면 못 받은 횟수도 새로 세요
KRW = gk.KRW
GOOD_KEYS = ('src', 'ai2', 'ai3', 'ai4', 'ai5')  # 믿을 만한 지금 정답
DROPS = ('picture', 'missing', 'cut', 'not_grammar', 'ambiguous', 'low_value', 'other')
KO_COPY = 12  # 우리말은 한글이 12자 잇달아 같으면 베낀 것으로 봐요 (GPT #852 사진 대조: W02-P120-Q01)
COPY_WORDS = 6  # 원래 글과 영어 낱말이 이만큼 잇달아 같으면 베낀 것으로 봐요
BODY_MAX = 2500

SYSTEM = """너는 한국 중고등학교 영어 문법 문제를 새로 쓰는 꼼꼼한 영어 선생님이다.
옛 문제집 쪽을 잘라 온 문제 사진을 보고, 그 문항이 묻는 문법 개념과 난이도를 살리되 학교 정기고사(내신)에 나오는 문제 모양으로 새 문항을 우리 학원 문제집(아이비 그래머)과 같은 모양의 글자로 쓴다.
학생은 사진을 보지 못하고 네가 쓴 글자만 보고 푼다. 판단 기준은 정규 영문법(학교에서 가르치는 표준 문법)이다.

[가장 중요한 규칙: 베끼지 않는다]
- 사진은 시중 교재다. 개념과 유형만 참고하고, 영어 예문, 우리말 문장, 보기, 대화, 지문, 해설은 하나도 옮겨 적지 않는다.
- 새 예문은 주어, 동사, 명사, 상황을 모두 바꿔 새로 짓는다. 원래 문장에서 낱말 몇 개만 바꾼 문장도 안 된다.
- 다만 묻는 문법 요소(예: 현재완료와 since, 관계대명사 which, 3인칭 단수 -s)와 함정(헷갈리는 보기의 종류)은 같게 한다.
- 원래 문항이 묻는 개념을 다른 개념으로 바꾸지 않는다(예: 진행형의 형태를 묻는 문항을 미래 시제 will 문항으로 바꾸면 안 된다).
- 우리말 문장(발문 말고 문제 글의 우리말 뜻, 설명, 보기)도 옮겨 적지 않고 새로 쓴다.

[입력]
- 문항마다 문항 ID, 개념, 문제 형태, 문제 사진이 있다. 사진이 원본이다.
- '문제 글자', '지시문', '공통 지문'은 사진에서 기계로 읽은 글자라 틀리거나 빠진 곳이 있다. 무엇을 묻는지 알아보는 데만 쓴다.
- '원래 정답'은 다른 선생님들이 원래 문항을 풀어 맞춘 정답이다(있을 때). 원래 문항이 무엇을 묻는지 알아보는 데만 쓴다.

[문제 모양: 학교 정기고사에 나오는 모양으로만 쓴다 (가장 중요)]
- 객관식은 보기 ①~⑤ 다섯 개, 정답 하나다. 보기가 둘이나 셋인 문제, '모두 고르시오' 같은 정답이 여럿인 문제는 쓰지 않는다.
  대표 모양: 다섯 문장 중 어법상 옳은/어색한 것, 빈칸에 알맞은 말, 밑줄 친 부분 중 틀린 것, 밑줄 친 부분의 쓰임이 같은/다른 것, 우리말과 뜻이 같은 문장, 글 속 (A)(B)(C) 짝짓기.
- 서답형(주관식)은 틀린 부분 찾아 고쳐 쓰기, 단어 배열, 영작(조건 영작), 문장 전환, 주어진 말을 알맞은 형태로 바꿔 빈칸 완성, 대화 빈칸 완성이 대표 모양이다. 정답이 하나로 정해지도록 조건(단어 수, 주어진 말, 형태)을 쓴다.
- 시험에 나오지 않는 모양은 쓰지 않는다: O/X(뒤에 고쳐 쓰는 칸이 붙어도 쓰지 않는다), 괄호 안 두 낱말 중 고르기, ①② 두 문장 중 고르기, 낱말 하나만 바꾸기, 문법 용어 이름 쓰기(용법 이름, 품사, 문장 성분), 문장에서 낱말 그대로 찾아 쓰기, 글 속 지시 대상 찾기.
- 원래 문항이 시험에 나오지 않는 모양이면 같은 개념을 시험에 나오는 모양으로 바꿔 새로 쓴다.
  예) 괄호 고르기(her / herself) → ①~⑤ 다섯 문장 중 어법상 어색한 것 고르기, 또는 틀린 부분 고쳐 쓰기. 두 문장 중 고르기 → 다섯 문장 중 고르기.
  O/X → 어법상 틀린 곳을 찾아 고쳐 쓰기. 용법 이름 고르기·쓰기 → 밑줄 친 부분의 쓰임이 <보기>와 같은 것 고르기(5지).
- 5지선다의 틀린 보기는 학생이 실제로 하는 실수로 만들고, 낱말 차례가 깨진 글이나 뜻 없는 글은 쓰지 않는다. 보기마다 완전한 문장으로 쓴다.
- 문제 글은 영어 문장이 들어 있어야 한다(문장 없이 낱말만 묻거나 우리말 설명만 있는 문항은 쓰지 않는다).

[시험 한 회의 짜임 (천일문그래머 CHAPTER TEST, 바푸문 STEP 3 쪽을 보고 맞춘 것)]
- 책의 단원 시험은 한 단원 15~16문항이고 객관식 5지가 약 60%, 서답형이 약 40%다. 객관식이 앞, 서답형이 뒤에 온다.
- 문항 하나는 사진의 모양을 따른다: 원래 객관식이면 5지 객관식으로, 원래 서답형이면 서답형으로 쓴다. 시험에 나오지 않는 모양일 때만 위의 바꾸는 법을 쓴다.
- 객관식 대표 모양(책에서 센 것): 빈칸에 알맞은 말 5지, 다섯 문장 중 어법상 틀린 것(알맞은 것), 두 개 고르기(문장 5개, 개수를 발문에 쓴다), 밑줄 친 부분의 쓰임이 다른 것, 어법에 맞게 짝지은 것(ⓐ ⓑ 기호 조합).
- 서답형 대표 모양: 문장 전환(→ ____), 대화 빈칸 완성(A: … B: …), 어법상 틀린 부분 고쳐 쓰기, 주어진 말로 조건 영작, 메모나 표를 보고 빈칸 완성(표는 글자로 쓴다).
- 한 문항 안의 배치: 발문 한 줄 → 영어 문장(또는 대화, 표) → 보기 ①~⑤는 한 줄에 하나씩 → 서답형은 답을 쓰는 자리(→ ____)는 만들지 않는다(화면이 따로 만든다).

[새로 쓰는 법]
1. 원래 문항 번호, 쪽 번호, 책·단원 이름, 'Check', 'STEP' 같은 머리, 점수, 답 쓰는 밑줄 칸은 쓰지 않는다.
2. inst(발문): 한국어 한 문장, '~시오.'로 끝낸다. 원래 지시와 같은 일을 시키되 문장은 새로 쓴다.
   예: '다음 중 어법상 어색한 것을 고르시오.' '밑줄 친 부분을 바르게 고쳐 쓰시오.' '빈칸에 알맞은 말을 쓰시오.'
   '다음 우리말과 같은 뜻이 되도록 주어진 단어를 바르게 배열하시오.' '빈칸에 들어갈 말로 알맞은 것을 고르시오.'
3. body(문제 글): 새로 지은 문제 글. 원래 문항과 소문항 수, 보기 수, 빈칸 수, 문장 길이를 비슷하게 맞춘다. 줄바꿈은 줄마다.
   - 밑줄 친 부분은 <u>…</u> (발문에 '밑줄 친'이 나오면 묻는 부분마다 반드시 <u>…</u>로 표시한다. ①~⑤가 각각 문장 속 한 곳이면 그 곳마다 <u>…</u>). 학생은 밑줄을 칠 수 없으니 ‘밑줄을 치시오’ 대신 ‘~을 쓰시오’로 묻는다. 빈칸은 ____ (밑줄 네 개). 빈칸에 기호를 붙이면 (A) ____ 처럼.
   - 괄호 안에서 고르기는 글 속 (A) (B) (C) 세 곳 이상에서 고르는 어법 문제에서만 쓴다(보기 ①~⑤는 짝지은 모양). 괄호 하나나 둘에서 두 낱말 중 고르는 문제는 쓰지 않는다.
   - 객관식 보기는 한 줄에 하나씩 ① … ② … (기호는 ①부터 이어서).
   - 조건 영작은 발문이나 [조건] 줄에 ‘반드시 넣을 표현, 바꿔도 되는 형태, 문장(단어) 수, 빈칸에 쓸 범위’를 밝혀 정답이 하나로 정해지게 한다.
   - 소문항이 여럿이면 한 줄에 하나씩 (1) … (2) … (번호는 (1)부터).
   - <보기>, 주어진 단어, 우리말 뜻, 조건은 따로 한 줄: [보기] … / [주어진 단어] … / [조건] … / 우리말: …
   - 대화는 A: … / B: … 줄로. 그림이나 표가 있어야 하는 문항은 글자만으로 풀리게 바꿔 쓴다.
   - 자연스럽고 학생 나이에 맞는 내용으로 쓴다. 사람 이름은 흔한 이름으로.
4. parts(정답): 새로 쓴 body 기준. 소문항마다 하나, 소문항이 없으면 하나. no 는 body 의 (1), (2) 와 같게(없으면 빈 글자).
   - 객관식은 보기 기호만(여럿이면 쉼표). kind=choice. 괄호 고르기, 빈칸, 단어 쓰기는 들어갈 말만. kind=word.
   - O/X 칸은 만들지 않는다(kind=ox 금지). 틀린 곳을 고치게 하려면 O/X 없이 ‘틀린 부분을 찾아 바르게 고쳐 쓰시오’ 로 묻고 고친 말만 answer(kind=word 또는 sentence, fix 에 '틀린 말 → 고친 말')로 쓴다. 영작, 문장 전환, 배열, 문장 고쳐 쓰기는 완성 문장 전체. kind=sentence.
   - 오류 수정은 fix 에 '틀린 말 → 고친 말', answer 에 고친 말. 다른 올바른 답은 accept 에(확실할 때만).
   - accept 에는 정답과 뜻이 같고 정규 영문법으로 맞는 답만 넣는다. 강조나 뜻이 바뀌는 바꿔 쓰기(A as well as B 의 A·B 뒤바꿈), 수 일치가 다른 답은 넣지 않는다.
   - 문제 글에는 문제를 푸는 데 필요한 글만 쓴다. 원래 사진의 다른 문항 글, 메모, 깨진 글자를 남기지 않는다.
   - 정답이 하나로만 정해지게 쓴다. 객관식은 정답 아닌 보기가 분명히 틀리게, 빈칸은 다른 말이 들어갈 수 없게.
   - 시제를 고치게 하는 문항은 문장 안에 때를 알려 주는 말(yesterday, now, every day 따위)을 꼭 넣는다. 그 말 없이 두 시제가 다 맞으면 안 된다.
   - 틀린 보기도 영어 낱말 차례는 자연스럽게 쓰고 묻는 곳 한 군데만 틀리게 한다(깨진 문장 금지).
5. why(해설): 학생에게 말하듯 한국어 한두 문장으로 핵심 문법 근거. 새로 쓴다. 정답을 정하기 전에 먼저 생각한다.
   - 해설은 지금 쓴 body 와 parts 만 설명한다. 정답 번호를 그대로 쓰고, 예로 드는 영어는 body 안의 말을 쓴다(원래 문항이나 다른 문항의 문장·번호를 옮기지 않는다).
   - 낱말 하나에 빈칸 하나(____ ____ ____)로 내면 빈칸 수와 정답 낱말 수가 같아야 한다.

[빼는 문항: keep=false, drop 에 까닭]
- picture: 그림을 봐야만 알 수 있는 내용이라 무엇을 묻는 문항인지조차 알 수 없다.
- missing: 지시문이나 <보기>가 없어 무엇을 묻는지 알 수 없다.
- cut: 사진이 잘려 무엇을 묻는지 알 수 없다.
- not_grammar: 문법 공부가 아니다(독해 내용, 글 속 지시 대상 찾기, 단순 어휘 뜻, 듣기).
- ambiguous: 원래 문항이 무엇을 묻는지 하나로 정할 수 없다.
- low_value: 문법 공부가 되지 않는다(보이는 낱말을 그대로 옮겨 쓰기만 함, 풀 거리가 없음, 문법 선생님 눈으로 학습이 안 되는 문항).
  낱말 하나의 변화형(비교급, 복수형, 3인칭 단수형, 과거형 따위)만 문장 없이 묻는 문항도 low_value 다. 같은 개념은 문장 속에서 묻는 문항으로 새로 쓸 수 있으면 그렇게 쓴다.
  문법 용어의 뜻만 묻는 설명 빈칸·O/X 문항(예: '수동태는 행위의 ____ 을 주어로 한다')도 low_value 다.
  품사 이름, 용법 이름, 문장 성분 이름만 쓰게 하는 문항도 문장 속에서 묻는 시험 모양(쓰임이 같은 것 고르기, 고쳐 쓰기)으로 새로 쓸 수 있으면 그렇게 쓰고, 쓸 수 없으면 low_value 다.
묻는 개념을 알 수 있고 공부가 되면 빼지 않고 새로 쓴다.

[내기] 모든 문항을 받은 차례대로, 문항 ID 를 그대로 써서 retype_items 도구를 딱 한 번 불러 낸다. 도구 호출 밖에는 아무 글도 쓰지 않는다."""

PASS_TEXT = {
    1: '',
    3: ('\n\n[이번 일]\n1차 선생님이 새로 쓴 문항(발문, 문제 글, 정답)을 다른 선생님이 글자만 보고 따로 풀었는데 답이 달랐거나, '
        '1차가 자신 없거나, 뺐거나, 모양 검사나 베낌 검사에 걸렸다(까닭이 적혀 있다). 사진과 1차 글을 다시 보고 마지막 문항을 낸다. '
        '정답이 둘 이상 나올 수 있으면 문제 글을 고쳐 정답이 하나만 나오게 한다. 원래 영어 문장을 옮겨 쓴 곳이 있으면 새 문장으로 바꾼다. '
        '까닭에 학교 시험에 나오지 않는 문제 모양이 적혀 있으면 같은 개념을 시험에 나오는 모양(5지선다 또는 서답형)으로 바꿔 새로 쓴다. '
        '1차 글이 맞고 따로 푼 쪽이 틀렸으면 1차 글을 그대로 다시 쓴다. 1차가 뺀 문항은 정말 뺄 문항인지 다시 보고, 새로 쓸 수 있으면 쓴다. '
        '그래도 정답이 하나로 정해지는 문항을 쓸 수 없을 때만 conf=low. note 에 \'1차 그대로\', \'고침: 까닭\', \'뺌: 까닭\' 가운데 하나를 짧게 쓴다.'),
}

SOLVE_SYSTEM = """너는 한국 중고등학교 영어 문법 문제를 푸는 꼼꼼한 영어 선생님이다. 판단 기준은 정규 영문법이다.
문항마다 발문과 문제 글이 글자로 주어진다. 글자만 보고 처음부터 직접 풀어 정답과 짧은 근거를 낸다.
- 밑줄 친 부분은 <u>…</u>, 빈칸은 ____, 객관식 보기는 ①~⑤, 소문항은 (1) (2) 로 적혀 있다.
- 소문항마다 하나씩 parts 에 낸다. no 는 문제 글의 (1), (2) 그대로(소문항이 없으면 빈 글자).
- 객관식은 보기 기호만(여럿이면 쉼표) kind=choice. 괄호 고르기, 빈칸, 단어 쓰기는 들어갈 말만 kind=word. O/X 는 kind=ox.
  영작, 문장 전환, 배열, 문장 고쳐 쓰기는 완성 문장 전체 kind=sentence. 오류 수정은 fix 에 '틀린 말 → 고친 말', answer 에 고친 말.
- 다른 올바른 답이 확실히 있으면 accept 에 넣는다.
- 정답이 둘 이상 나올 수 있거나 글만으로 풀 수 없으면 conf=low 로 하고 note 에 까닭을 짧게 쓴다.
- 모든 문항을 받은 차례대로, 문항 ID 를 그대로 써서 answer_keys 도구를 딱 한 번 불러 낸다. 모두 src=solved. 도구 호출 밖에는 아무 글도 쓰지 않는다."""

ACCEPT_SYSTEM = """너는 한국 중고등학교 영어 문법 문제의 채점 기준을 점검하는 꼼꼼한 영어 선생님이다. 판단 기준은 정규 영문법이다.
문항마다 발문, 문제 글, 소문항별 정답과 '같이 맞게 볼 다른 답' 목록이 주어진다.
'같이 맞게 볼 다른 답'마다, 학생이 그 답을 쓰면 정답으로 처리해도 되는지 판정한다.
- 발문과 조건(주어진 단어, 단어 수, 형태, 시제)을 모두 지키고, 정규 영문법으로 맞고, 정답과 뜻(강조, 시제, 수)이 같아야 O.
- 문장 부호, 대소문자, 줄임말(It's / It is) 차이만 있으면 O.
- 하나라도 어긋나면 X. 확실하지 않으면 X.
- 소문항마다 k 에 '소문항 k' 의 번호를 쓰고, ok 에는 그 소문항의 다른 답 개수만큼 차례대로 판정을 쓴다. 다른 답이 없는 소문항은 빼도 된다.
- 모든 문항을 받은 차례대로, 문항 ID 를 그대로 써서 check_accepts 도구를 딱 한 번 불러 낸다. 도구 호출 밖에는 아무 글도 쓰지 않는다."""

ACCEPT_TOOL = {
    'name': 'check_accepts',
    'description': '문항마다 같이 맞게 볼 다른 답을 판정한다',
    'input_schema': {
        'type': 'object',
        'required': ['items'],
        'properties': {
            'items': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['id', 'parts'],
                    'properties': {
                        'id': {'type': 'string'},
                        'parts': {
                            'type': 'array',
                            'description': '소문항 차례대로',
                            'items': {
                                'type': 'object',
                                'required': ['k', 'ok'],
                                'properties': {
                                    'k': {'type': 'integer', 'description': '소문항 차례 번호 (문제에 적힌 "소문항 k" 의 k)'},
                                    'ok': {'type': 'array', 'items': {'type': 'boolean'}, 'description': '다른 답 목록 차례대로 O(true)/X(false)'},
                                    'why': {'type': 'string', 'description': 'X 가 있으면 까닭 한 줄'},
                                },
                            },
                        },
                    },
                },
            }
        },
    },
}

TOOL = {
    'name': 'retype_items',
    'description': '문항마다 글자로 새로 쓴 문제를 낸다',
    'input_schema': {
        'type': 'object',
        'required': ['items'],
        'properties': {
            'items': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['id', 'keep', 'why', 'conf'],
                    'properties': {
                        'id': {'type': 'string', 'description': '문항 ID 그대로'},
                        'keep': {'type': 'boolean', 'description': '글자 문제로 옮겼으면 true, 빼면 false'},
                        'drop': {'type': 'string', 'enum': list(DROPS), 'description': '뺀 까닭 (keep=false 일 때)'},
                        'why': {'type': 'string', 'description': '핵심 문법 근거 한두 문장 (한국어). 빼면 뺀 까닭'},
                        'inst': {'type': 'string', 'description': '발문 (한국어, ~시오.)'},
                        'body': {'type': 'string', 'description': '문제 글 (밑줄 <u></u>, 빈칸 ____, 보기 ①~⑤, 소문항 (1))'},
                        'parts': gk.TOOL['input_schema']['properties']['items']['items']['properties']['parts'],
                        'conf': {'type': 'string', 'enum': ['high', 'mid', 'low']},
                        'note': {'type': 'string'},
                    },
                },
            }
        },
    },
}

_clip = gk._clip


# ------------------------------------------------------------ 모양 검사 (사진 없이 학생이 풀 수 있는 글인지)
_SUB = re.compile(r'(?m)^\s*\((\d{1,2})\)\s')
_CIRC = '①②③④⑤⑥⑦⑧⑨⑩'


# ------------------------------------------------------------ 시험 형식 검사 (학교 시험에 나오는 모양인지, 12/5 형님 기준)
_BR2 = re.compile(r'[\(\[]\s*([^()\[\]/]{1,40}?)\s*/\s*([^()\[\]/]{1,40}?)\s*[\)\]]')  # (a / b) 두 낱말 중 고르기
_SYM = re.compile('[ⓐ-ⓩ①-⑩]')
_RUN3 = re.compile(r"(?:[A-Za-z]+(?:'[A-Za-z]+)?[ ,.?!]+){2}[A-Za-z]+")  # 영어 낱말 3개 이상이 이어진 글(문장·구). 줄바꿈·기호·번호에서 끊겨요
_SENT2 = re.compile(r"[A-Za-z']+[ ,]+[A-Za-z']+[^A-Za-z\n]*[.?!]")  # 끝에 마침표·물음표가 있는 두 낱말 이상 짧은 문장
_HAN = re.compile('[가-힣]')
_LAT = re.compile('[A-Za-z]')


def exam_problems(r):
    """학교 시험에 나오지 않는 문제 모양 목록. 까닭마다 어떻게 바꿔 쓸지 같이 적어요 (빈 목록이면 시험 모양)
    객관식은 ①~⑤ 다섯 개 · 정답 하나. 서답형은 고쳐 쓰기·배열·영작·전환·빈칸 완성·대화 완성."""
    out = []
    inst = str(r.get('inst') or '')
    body = str(r.get('body') or '')
    parts = r.get('parts') or []
    kinds = [p.get('kind') for p in parts]
    ans = [str(p.get('answer') or '') for p in parts]
    marks_in = [c for c in _CIRC if c in body]
    has_choice = 'choice' in kinds or (len(marks_in) >= 2 and bool(re.search(r'고르|골라', inst)) and any(re.search(f'[{_CIRC}]', a) for a in ans))
    if has_choice and len(marks_in) != 5:
        out.append(f'객관식 보기가 {len(marks_in)}개: ①~⑤ 다섯 개 보기로 바꿔 쓰기(두 문장 중 고르기는 다섯 문장 중 어법상 옳은/어색한 것 고르기로)')
    if has_choice:
        want = re.search(r'(두|2|세|3) ?(?:개|가지)\S{0,2} ?(?:모두 )?(?:고르|골라)', inst)  # '빈칸 두 개에 … 짝지은 것을 고르시오' 는 하나 고르기
        for a in ans:
            found = re.findall(f'[{_CIRC}]', a)
            n = len(found)
            if n != len(set(found)):
                out.append('정답 칸에 같은 보기 번호가 두 번 나와요: 서로 다른 보기 번호로 쓰기')
                break
            if n > 1 and not want:
                out.append('정답이 여럿인 객관식(모두 고르시오): 정답이 하나인 5지선다로 바꿔 쓰기')
                break
            if want and n and n != {'두': 2, '2': 2, '세': 3, '3': 3}[want.group(1)]:
                out.append('발문의 정답 개수와 정답 칸 개수가 달라요: 개수를 맞추거나 정답이 하나인 5지선다로 바꿔 쓰기')
                break
    # 원장님 12/6: 형태는 5지선다와 서술형 둘뿐. 개수만 쓰는 칸, ①~⑤ 가 있는데 정답이 보기 번호가 아닌 칸은 시험 모양이 아님 (GPT #855)
    if 'count' in kinds or (re.search(r'몇|개수|갯수|수를|의 수|수는', inst) and ans and all(re.fullmatch(r'\s*\d+\s*(?:개|가지|군데)?\s*', a) for a in ans)):
        out.append('개수만 숫자로 쓰는 문항: ①~⑤ 다섯 보기 가운데 고르는 5지선다나 문장을 고쳐 쓰는 서답형으로 바꿔 쓰기')
    if has_choice and 'choice' not in kinds and len(marks_in) >= 5 and ans and all(re.search(f'[{_CIRC}]', a) for a in ans):
        out.append('보기 번호를 쓰는 답 칸인데 kind 가 choice 가 아님: 객관식은 kind=choice 로 쓰기')
    if not has_choice and len(marks_in) >= 5 and re.search(r'고르|골라|것은\?|은\?', inst) and ans and not all(re.search(f'[{_CIRC}]', a) for a in ans):
        out.append('①~⑤ 보기가 있는데 정답이 보기 번호가 아님: kind=choice 와 보기 기호 정답으로 바꾸거나 보기 없는 서답형으로 바꿔 쓰기')
    if re.search(r'기호', inst) and not has_choice and ans and all(re.fullmatch(r'\s*[ⓐ-ⓩ①-⑩]\s*', a) for a in ans) and len(set(_SYM.findall(body))) < 4:
        out.append('보기가 세 개 이하인 기호 고르기: 같은 개념을 ①~⑤ 다섯 개 보기(쓰임이 같은/다른 것 고르기 등)로 바꿔 쓰기')
    if re.search(r'고르|골라|선택', inst) and _BR2.search(body):
        n2 = len(_BR2.findall(body))
        subs = len(_SUB.findall(body))
        labels = set(re.findall(r'\(([A-C])\)|\[([A-C])\]|([ⓐ-ⓒ])', body))
        nl = len({x for t in labels for x in t if x})
        # (A)(B)(C) 표시가 괄호 곳곳에 다 있고 ①~⑤ 짝짓기 보기가 있어야만 시험 모양이에요
        if not has_choice or n2 < 3 or subs >= 2 or nl < 3:
            out.append('괄호 안 두 낱말 중 고르기(글 속 (A)(B)(C) 표시가 있는 세 곳 이상 어법 지문만 허용): 시험에 나오지 않음. 다섯 문장 중 어법상 옳은/어색한 것 고르기나 틀린 부분 고쳐 쓰기로 바꿔 쓰기')
    # 보기 모양 (GPT #855 9차): 보기 글이 비었거나, 같은 번호 줄이 둘이거나, 한 줄에 보기가 여럿이면 시험 모양이 아님
    if has_choice and len(marks_in) >= 2:
        pos = [(m.start(), m.group()) for m in re.finditer(f'[{_CIRC}]', body)]
        segs = [re.sub(r'<[^>]+>|[\s_\W]', '', body[a:(pos[i + 1][0] if i + 1 < len(pos) else len(body))][1:]) for i, (a, _) in enumerate(pos)]
        if any(not x for x in segs):
            out.append('보기 번호만 있고 보기 글이 없음: ①~⑤ 마다 보기 내용을 쓰기')
        # 보기 줄과 지문 속 번호를 따로, 소문항 (1)(2) 마다 따로 세어 ①~⑤ 가 한 번씩인지 봐요 (GPT #855 11차: 지문 끝에 ⑤ 를 하나 더 붙인 여섯 대상)
        for blk in re.split(r'(?m)^\s*\(\d+\)', body):
            lead = [ln.strip()[0] for ln in blk.split('\n') if ln.strip() and ln.strip()[0] in _CIRC]
            mid = [c for ln in blk.split('\n') if ln.strip() and ln.strip()[0] not in _CIRC for c in re.findall(f'[{_CIRC}]', ln)]
            if len(lead) != len(set(lead)) or len(mid) != len(set(mid)):
                out.append('같은 보기 번호가 두 번 나옴: 고를 대상 ①~⑤ 를 한 번씩만 쓰기')
                break
        # 소문항마다 따로 고르는 객관식이면 소문항마다 ①~⑤ 다섯이 다 있고 그 소문항 정답 번호가 그 안에 있어야 해요 (GPT #855 12차)
        # 공통 보기(지문 앞에 한 번)나 (A)(B)(C) 뒤 한 번 고르는 형식은 소문항 블록에 보기가 없으니 그대로예요
        blks = re.split(r'(?m)^\s*\(\d+\)', body)[1:]
        sub_mk = [set(re.findall(f'[{_CIRC}]', b)) for b in blks]
        if len(blks) >= 2 and any(sub_mk):
            pre_blk = re.split(r'(?m)^\s*\(\d+\)', body)[0]
            # 공통 보기: '공통 보기'·[보기] 표시가 있거나 (1) 앞에 ①~⑤ 다섯이 다 있을 때만 (도입부의 ① 하나는 아님, GPT #866)
            shared = bool(re.search(r'공통 ?보기|\[보기\]|<보기>', body)) or set(re.findall(f'[{_CIRC}]', pre_blk)) >= set(_CIRC[:5])
            # 소문항과 답 칸이 하나씩 짝지어지면, 객관식 답 칸의 소문항만 보기를 봐요 (객관식+서답형 묶음은 정상)
            paired = len(parts) == len(blks)
            for i, m in enumerate(sub_mk):
                is_mc = parts[i].get('kind') == 'choice' if paired else bool(m)
                if not is_mc:
                    continue
                if not m and not shared:
                    out.append('소문항 일부에 보기가 없음: 객관식 소문항마다 ①~⑤ 를 쓰거나 [공통 보기]로 한 번만 쓰기')
                    break
                if m and m != set(_CIRC[:5]):
                    out.append('소문항 보기가 다섯 개가 아님: 소문항마다 ①~⑤ 다섯 보기를 쓰기')
                    break
                if m and paired and not set(re.findall(f'[{_CIRC}]', str(parts[i].get('answer') or ''))) <= m:
                    out.append('소문항 정답 번호가 그 소문항 보기에 없음')
                    break
        if any(len(re.findall(f'[{_CIRC}]', ln)) >= 2 for ln in body.split('\n') if ln.strip() and ln.strip()[0] in _CIRC):  # 같은 기호 반복도 둘로 세요 (GPT #855 10차)
            out.append('한 줄에 보기가 여럿: 보기마다 줄을 바꿔 한 줄에 한 보기로 쓰기')
        # 지문 중간 ①~⑤ 에 밑줄을 칠 때는 다섯 곳 모두 밑줄이어야 해요
        inl = [(a, m) for a, m in pos if not any(ln.strip().startswith(m) for ln in body.split('\n') if body.find(ln) <= a < body.find(ln) + len(ln))]
        if len(inl) >= 5 and '<u>' in body:
            ends = [x[0] for x in inl[1:]] + [len(body)]
            if any('<u>' not in body[a:b] for (a, _), b in zip(inl, ends)):
                out.append('지문 속 ①~⑤ 가운데 일부에만 밑줄이 있음: 다섯 곳 모두 <u>…</u> 로 밑줄을 표시하기')
    if 'ox' in kinds:  # 원장님 12/5: O/X 는 뒤에 고쳐 쓰는 칸이 있어도 시험에 나오지 않음
        out.append('O/X 칸이 있는 문항: 어법상 틀린 부분을 찾아 바르게 고쳐 쓰는 문제(고쳐 쓰기)나 5지선다로 바꿔 쓰기')
    if re.search(r'글에서 찾아|가리키는 (?:사람|것|말)', inst):
        out.append('글 속 지시 대상 찾기(독해): 문법 문제가 아님')
    text = re.sub(r'_{2,}', ' ', re.sub(r'<[^>]+>|\[[^\]]*\]', ' ', body))  # 빈칸은 비우고, <u>·[보기]·[주어진 단어] 줄은 빼요
    han_ans = [a for a in ans if _HAN.search(a) and not _LAT.search(a) and len(a) <= 12]
    if not has_choice and 'sentence' not in kinds and not _RUN3.search(text) and not _SENT2.search(text):
        out.append('문장 없이 낱말·용어만 묻는 문항: 문장 속에서 쓰임을 묻는 문제로 바꿔 쓰기')
    elif ans and kinds and all(k == 'word' for k in kinds) and len(han_ans) * 2 >= len(ans) and not re.search(r'옮기|해석|뜻|우리말로', inst):
        out.append('문법 용어를 쓰는 문항: 용어 이름이 아니라 문장을 고치거나 쓰는 문제로 바꿔 쓰기')
    elif re.search(r'설명', inst) and re.search(r'빈칸|완성', inst) and not has_choice:
        out.append('설명문 빈칸 채우기: 문법 용어 암기라 시험에 나오지 않음')
    if re.search(r'찾아', inst) and not re.search(r'고치|고쳐|밑줄을|밑줄로|배열', inst) and ans and all(a.strip() and a.strip() in body for a in ans):
        out.append('문장에서 그대로 찾아 쓰는 문항: 쓰임을 묻는 5지선다나 고쳐 쓰기로 바꿔 쓰기')
    return out


MISS = 2  # 해설 속 영어 덩어리에서 문제에 없는 내용어가 이만큼이면 자동으로 다시 쓰게 해요 (GPT #873: 하나뿐이면 불규칙 변형일 수 있어 확인 표지만)
_CIRC5 = '①②③④⑤'
_FUNC = set('a an the and or but so to of in on at for with by from as is are was were be been being am do does did not no it this that these those he she they we you i me him her them us my his their our your its can will would should must may might have has had than very too also only just a b oneself someone something p pp v ing'.split())
_NEG = re.compile(r'^[가-힣]{0,4}\s*(?:지\s*않|지\s*못|지는\s*않|않)')  # '맞지 않다', '틀리지 않았다'


def _norm(s):
    s = re.sub(r'</?u>', '', str(s or '')).lower().replace('’', "'")
    return re.sub(r'\s+', ' ', re.sub(r"[^a-z' ]", ' ', s)).strip()


def _why_fragments(r):
    """해설 속 영어 덩어리마다 (덩어리, 문제·정답에 없는 내용어 목록)"""
    why = str(r.get('why') or '')
    parts = r.get('parts') or []
    hay = _norm(' '.join([str(r.get('inst') or ''), str(r.get('body') or '')] + [str(p.get('answer') or '') + ' ' + ' '.join(p.get('accept') or []) + ' ' + str(p.get('fix') or '') for p in parts]))
    hw = set(hay.split())
    stem = lambda w: re.sub(r"(ies|es|s|ed|ing|'s)$", '', w)
    hws = {stem(w) for w in hw}
    for m in re.finditer(r"[A-Za-z][A-Za-z'’]*(?: +[A-Za-z][A-Za-z'’]*){2,}", why):
        ws = _norm(m.group(0)).split()
        yield m.group(0).strip(), [w for w in ws if w not in _FUNC and len(w) > 1 and w not in hw and stem(w) not in hws]


def why_soft(r):
    """자동으로 다시 쓰진 않고 사람이 볼 후보: 해설 속 영어에 문제에 없는 내용어가 하나 (go/went 같은 변형일 수 있음)"""
    return [f'해설의 "{f}" 에 문제에 없는 말({", ".join(miss)})' for f, miss in _why_fragments(r) if 0 < len(miss) < MISS][:1]


def why_problems(r):
    """해설이 이 문제를 설명하는지 (12/7 200문항 재시험: 해설이 다른 번호·다른 문장을 설명한 것 6문항)"""
    why = str(r.get('why') or '')
    body = str(r.get('body') or '')
    inst = str(r.get('inst') or '')
    parts = r.get('parts') or []
    out = []
    # 1) 해설 속 영어 덩어리에 문제·정답에 없는 내용어가 MISS 개 이상이면 다른 문제를 설명하는 것
    for f, miss in _why_fragments(r):
        if len(miss) >= MISS:
            out.append(f'해설의 "{f}" 이(가) 이 문제 내용과 다름')
            break
    # 2) "③의 heard him to sing" 처럼 번호와 함께 든 영어는 그 번호 보기 줄에 있어야 함
    lines = {ln.strip()[0]: _norm(ln) for ln in body.split('\n') if ln.strip() and ln.strip()[0] in _CIRC5}
    for m in re.finditer(rf"([{_CIRC5}])\s*의\s+([A-Za-z][A-Za-z'’ ]+[A-Za-z])", why):
        n, seg = m.group(1), _norm(m.group(2))
        if n in lines and len(seg.split()) >= 2 and seg not in lines[n]:
            out.append(f'해설이 {n}의 "{m.group(2).strip()}" 라고 하는데 {n} 보기에 없음')
            break
    # 3) 정답 하나인 객관식: 해설이 다른 번호를 정답처럼 단정함 ('①이 맞지 않다' 같은 부정은 빼요, GPT #873)
    ch = [p for p in parts if p.get('kind') == 'choice']
    if len(ch) == 1:
        ans = re.findall(f'[{_CIRC5}]', str(ch[0].get('answer') or ''))
        if len(ans) == 1:
            good = re.search(r'옳은|알맞은|바른|바르게|맞는|자연스러운|같은 것|일치하는', inst) and not re.search(r'않은|어색|틀린|없는|다른 것', inst)
            bad = re.search(r'어색|틀린|옳지 않은|알맞지 않은', inst)
            verb = r'(?:맞|옳|정답|알맞)' if good else (r'(?:어색|틀)' if bad else None)
            # 뒤에 이어지는 말(문장 끝까지)이 부정·불확실이면 답으로 보지 않아요: '정답은 ①이 아니다', '①이 맞다고 볼 수 없다' (GPT #873 2차)
            tail = lambda i: re.split(r'[.!?。]|다\s|다$|요\s|요$', why[i:], maxsplit=1)[0][:20]
            unsure = lambda i: re.search(r'아니|않|없|못|볼 수|지도 모|일 수도', tail(i))
            said = [m.group(1) for m in re.finditer(rf'정답은\s*([{_CIRC5}])', why) if not unsure(m.end())]
            if verb:
                for m in re.finditer(rf'([{_CIRC5}])(?:이|가|만)\s*{verb}', why):
                    if not _NEG.match(why[m.end():]) and not unsure(m.end()):
                        said.append(m.group(1))
            for n in said:
                if n != ans[0]:
                    out.append(f'정답은 {ans[0]}인데 해설은 {n}을(를) 답으로 설명')
                    break
    return out


_BWORD = re.compile(r"[A-Za-z0-9]+(?:[-'’][A-Za-z0-9]+)*")  # well-known, don't 는 한 낱말


def blank_problems(r):
    """빈칸 하나에 한 낱말씩인 문제(____ ____ ____)는 빈칸 수와 정답 낱말 수가 같아야 해요.
    소문항 (1)(2) 는 줄 처음이든 줄 중간이든, 번호가 parts 의 번호와 차례대로 맞을 때만 나눠요 (GPT #873)"""
    body = str(r.get('body') or '')
    parts = r.get('parts') or []
    if len(parts) > 1:
        marks = list(re.finditer(r'\((\d+)\)', body))
        nums = [m.group(0) for m in marks]
        want = [str(p.get('no') or '') for p in parts]
        if nums != want:
            return []
        blks = [body[m.end():(marks[i + 1].start() if i + 1 < len(marks) else len(body))] for i, m in enumerate(marks)]
    else:
        blks = [body]
    out = []
    for b, p in zip(blks, parts):
        groups = [len(re.findall(r'_{2,}', g)) for g in re.findall(r'_{2,}(?:\s+_{2,})+', b)]
        a = str(p.get('answer') or '')
        if len(groups) != 1 or re.search(r'[,/]', a) or p.get('kind') == 'choice':
            continue
        n = len(_BWORD.findall(a))
        if n != groups[0]:
            out.append(f'{p.get("no") or ""} 빈칸 {groups[0]}개인데 정답은 {n}낱말'.strip())
            break
    return out


def shape_problems(r):
    """새로 쓴 글의 모양 문제 목록 (빈 목록이면 괜찮아요)"""
    out = []
    body = str(r.get('body') or '')
    parts = r.get('parts') or []
    if not str(r.get('inst') or '').strip():
        out.append('발문 없음')
    if not body.strip():
        out.append('문제 글 없음')
    if not parts:
        out.append('정답 없음')
    if re.search(r'(?m)^\s*(?:[A-Z]?\d{1,3}[.)]|\d{1,3}\s*번|0\d|[A-Z]-?\d{1,2})\s', body):
        out.append('원래 번호가 남음')
    if re.search(r'사진|그림을 보고|그림 참고|위 그림|아래 그림', body + str(r.get('inst') or '')):
        out.append('그림을 가리킴')
    if r.get('long'):
        out.append('문제 글이 너무 길어 잘렸음')
    out += why_problems(r) + blank_problems(r)
    subs = [int(x) for x in _SUB.findall(body)]
    if len(subs) > 1 and len(subs) != len(parts):
        out.append(f'소문항 {len(subs)}개인데 정답 {len(parts)}개')
    if subs and subs != list(range(1, len(subs) + 1)):
        out.append('소문항 번호가 (1)부터 이어지지 않음')
    if len(subs) > 1 and len(parts) == len(subs):
        nos = [re.sub(r'\D', '', str(p.get('no') or '')) for p in parts]
        if nos != [str(i) for i in subs]:
            out.append('정답 번호가 소문항 번호·차례와 다름')
    marks_in = [c for c in _CIRC if c in body]
    if marks_in and marks_in != list(_CIRC[:len(marks_in)]):
        out.append('보기 기호가 ①부터 이어지지 않음')
    if any(p.get('kind') == 'choice' for p in parts) and len(marks_in) < 2:
        out.append('객관식인데 보기가 둘보다 적음')
    for p in parts:
        if p.get('kind') == 'choice':
            marks = re.findall(f'[{_CIRC}]', str(p.get('answer') or ''))
            if not marks:
                out.append('객관식 정답에 보기 기호가 없음')
            elif any(m not in body for m in marks):
                out.append('정답 보기 기호가 문제 글에 없음')
    # fix 는 선생님용 메모라 학생 답칸이 아니에요: 고쳐 쓰라고 하면 쓰는 칸(word, sentence, other)이 꼭 있어야 해요 (GPT #852 검수)
    if re.search(r'고치|고쳐', str(r.get('inst') or '')) and parts and all(p.get('kind') in ('ox', 'choice', 'count') for p in parts):
        out.append('고치라고 하는데 고친 답 칸이 없음')
    # 소문항이 섞여도 X 인 O/X 칸마다 바로 다음 칸이 그 고친 말 칸이어야 해요 (GPT #852 검수: X, likes, X 가 통과하던 문제)
    elif re.search(r'고치|고쳐', str(r.get('inst') or '')):
        for i, p in enumerate(parts):
            if p.get('kind') == 'ox' and gk._norm('ox', p.get('answer')) == 'x':  # ×·✕·전각 X 도 채점처럼 X (GPT #852)
                nxt = parts[i + 1] if i + 1 < len(parts) else None
                if not nxt or nxt.get('kind') in ('ox', 'choice', 'count'):
                    out.append('X 소문항 바로 뒤에 고친 답 칸이 없음')
                    break
    blanks = body.count('____')
    words = [p for p in parts if p.get('kind') == 'word']
    if '빈칸' in str(r.get('inst') or '') and not blanks and not re.search(r'\([^()]*/[^()]*\)', body):
        out.append('빈칸 문제인데 빈칸이 없음')
    if words and blanks and len(parts) == 1 and blanks > 1 and ',' not in str(parts[0].get('answer') or ''):
        out.append(f'빈칸 {blanks}개인데 정답 하나')
    ins = str(r.get('inst') or '')
    if re.search(r'밑줄 친', ins + ' '):
        pairs = re.findall(r'<u>([^<]*)</u>', body)
        good = [x for x in pairs if x.strip()]
        if not good or body.count('<u>') != body.count('</u>') or len(good) != len(pairs):
            out.append('발문에 밑줄 친 부분이 나오는데 문제 글에 <u>…</u> 밑줄이 없거나 짝이 안 맞음: 묻는 부분마다 내용이 있는 <u>…</u> 로 밑줄을 표시하기')
        else:
            opts = [ln for ln in body.split('\n') if re.match(r'\s*[①-⑤]', ln)]
            k = sum(1 for ln in opts if '<u>' in ln)
            if len(opts) >= 5 and 0 < k < len(opts):
                out.append(f'보기 {len(opts)}개 가운데 {k}개에만 밑줄이 있음: 묻는 보기마다 <u>…</u> 로 밑줄을 표시하기')
    if re.search(r'밑줄을 (?:치|그)', ins):
        out.append('밑줄을 치게 하는 발문: 학생 화면은 글자만 쓸 수 있으니 ‘~을 쓰시오’ 로 바꾸기')
    return out + exam_problems(r)


_WORD = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")


def _words(t):
    return [w.lower() for w in _WORD.findall(re.sub(r'<[^>]+>', ' ', str(t or '')))]


_SEG = re.compile(r'[\n①②③④⑤⑥⑦⑧⑨⑩]|\(\d{1,2}\)|(?<=[.?!])\s+|\s/\s|\||[\[\]]')


def _segs(t):
    """보기·소문항·문장 조각마다 낱말 묶음 (차례는 따지지 않아요)"""
    out = set()
    for seg in _SEG.split(re.sub(r'<[^>]+>', ' ', str(t or ''))):
        w = tuple(_words(seg))
        if len(w) >= 3:
            out.add(w)
    return out


def _src_text(q):
    return ' \n'.join(str(q.get(k) or '') for k in ('question_text', 'context_text', 'instruction'))


def has_src(q):
    """원래 문항의 기계로 읽은 영어가 베낌 검사를 할 만큼 있는지 (없으면 사진과 따로 대조해야 해요)"""
    return len(_words(_src_text(q))) >= COPY_WORDS


def copied(r, q):
    """새 문제 글이 원래 문항(기계로 읽은 글자)을 옮겨 쓴 조각들 (GPT #848 검수: 시중 교재 베끼지 않기)
    1) 영어 낱말이 COPY_WORDS 개 넘게 잇달아 같음
    2) 낱말 3개 넘는 보기·문장 조각이 통째로 같은 것이 둘 넘음(차례를 바꿔도), 또는 5낱말 넘는 조각이 통째로 같음"""
    src = _words(_src_text(q))
    out = []
    if len(src) >= COPY_WORDS:
        grams = {tuple(src[i:i + COPY_WORDS]) for i in range(len(src) - COPY_WORDS + 1)}
        new = _words(r.get('body'))
        i = 0
        while i <= len(new) - COPY_WORDS:
            if tuple(new[i:i + COPY_WORDS]) in grams:
                j = i + COPY_WORDS
                while j < len(new) and tuple(new[j - COPY_WORDS + 1:j + 1]) in grams:
                    j += 1
                out.append(' '.join(new[i:j]))
                i = j
            else:
                i += 1
    # 우리말은 지시문(발문)을 빼고 문제 글·공통 지문만 견줘요 ('주어진 단어를 바르게 배열하시오' 같은 발문 말투는 겹쳐도 괜찮아요)
    ko_src = ''.join(re.findall(r'[가-힣]', ' '.join(str(q.get(k) or '') for k in ('question_text', 'context_text'))))
    if len(ko_src) >= KO_COPY:
        kgrams = {ko_src[k:k + KO_COPY] for k in range(len(ko_src) - KO_COPY + 1)}
        for seg in re.split(r'[\n.?!/|\[\]①②③④⑤⑥⑦⑧⑨⑩]|\(\d{1,2}\)', re.sub(r'<[^>]+>', ' ', str(r.get('body') or ''))):
            t = ''.join(re.findall(r'[가-힣]', seg))
            if any(t[k:k + KO_COPY] in kgrams for k in range(len(t) - KO_COPY + 1)):
                out.append(seg.strip())
    same = _segs(r.get('body')) & _segs(_src_text(q))
    if len(same) >= 2 or any(len(w) >= 5 for w in same):
        for w in sorted(same):
            t = ' '.join(w)
            if not any(t in x for x in out):
                out.append(t)
    return out


def solve_view(r):
    """2차(따로 풀기)에 보낼 새 문항 글 (사진, 1차 정답, 해설 없이)"""
    return f'발문: {r.get("inst") or "-"}\n문제 글:\n{r.get("body") or ""}'


def accept_fp(r):
    """4차가 읽는 글(발문, 문제 글, 정답, 다른 답)의 지문. 하나라도 바뀌면 예전 판정을 쓰지 않아요 (GPT #852 검수)"""
    return hashlib.sha1(accept_view(r).encode()).hexdigest()[:12]


def has_accept(r):
    return any(p.get('accept') for p in (r or {}).get('parts') or [])


def accept_view(r):
    lines = [solve_view(r)]
    for k, p in enumerate(r.get('parts') or []):
        lines.append(f'소문항 {k + 1}{" " + p["no"] if p.get("no") else ""}: 정답 {p.get("answer")}' + (f' (고친 곳: {p["fix"]})' if p.get('fix') else ''))
        for j, a in enumerate(p.get('accept') or []):
            lines.append(f'  다른 답 {j + 1}: {a}')
    return '\n'.join(lines)


def apply_accepts(r, r4):
    """4차 판정으로 O 받은 다른 답만 남긴 글. 소문항 번호(k)로 짝을 맞추고, 판정이 없거나 겹치거나 개수가 다르면 그 소문항의 다른 답은 모두 빼요"""
    got = {}
    for v in (r4 or {}).get('parts') or []:
        k = v.get('k')
        if isinstance(k, int):
            got.setdefault(k, []).append(v.get('ok') or [])
    parts = []
    for n, p in enumerate(r.get('parts') or [], 1):
        acc = p.get('accept') or []
        oks = got.get(n)
        keep = []
        if acc and oks and len(oks) == 1 and len(oks[0]) == len(acc):
            keep = [a for a, ok in zip(acc, oks[0]) if ok is True]
        parts.append({**p, 'accept': keep})
    return {**r, 'parts': parts}


def parse_accepts(msg):
    data = None
    for b in getattr(msg, 'content', None) or []:
        if getattr(b, 'type', '') == 'tool_use' and getattr(b, 'name', '') == ACCEPT_TOOL['name']:
            data = b.input
            break
    out = {}
    for x in (data or {}).get('items') or []:
        if isinstance(x, dict) and x.get('id'):
            out[str(x['id'])] = {'parts': [{'k': p.get('k') if isinstance(p.get('k'), int) else None, 'ok': [v is True for v in (p.get('ok') or [])], 'why': _clip(p.get('why'), 200)} for p in x.get('parts') or [] if isinstance(p, dict)]}
    return out

def parse_message(msg):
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
        keep = bool(x.get('keep'))
        parts = []
        for p in x.get('parts') or []:
            if not isinstance(p, dict) or not str(p.get('answer') or '').strip():
                continue
            parts.append({'no': _clip(p.get('no'), 20), 'kind': p.get('kind') if p.get('kind') in ('choice', 'ox', 'word', 'sentence', 'count', 'other') else 'other',
                          'answer': _clip(p.get('answer'), 600), 'accept': [_clip(a, 300) for a in (p.get('accept') or []) if str(a or '').strip()][:8], 'fix': _clip(p.get('fix'), 300)})
        full = str(x.get('body') or '').replace('\r', '').strip()
        body = full[:BODY_MAX]
        body = re.sub(r'[ \t]+\n', '\n', re.sub(r'\n{3,}', '\n\n', body))
        out[str(x['id'])] = {
            'keep': keep and bool(parts) and bool(body),
            'drop': x.get('drop') if x.get('drop') in DROPS else ('other' if not keep else ''),
            'inst': _clip(x.get('inst'), 200),
            'body': body,
            'parts': parts,
            'why': _clip(x.get('why'), gk.EXPLANATION_MAX),
            'conf': x.get('conf') if x.get('conf') in ('high', 'mid', 'low') else 'mid',
            'note': _clip(x.get('note'), 300),
            **({'long': 1} if len(full) > BODY_MAX else {}),
        }
    return out


# ------------------------------------------------------------ 요청 만들기
def item_blocks(lib, it, pass_no, key=None, first=None, blind=None, why3=None):
    q = it['q']
    if pass_no == 2:
        return [{'type': 'text', 'text': f'문항 ID: {it["id"]}\n{solve_view(first)}'}]
    if pass_no == 4:
        return [{'type': 'text', 'text': f'문항 ID: {it["id"]}\n{accept_view(first)}'}]
    labels = it['labels']
    lines = [f'문항 ID: {q["id"]}', f'개념: {", ".join(labels) or "-"}', f'문제 형태: {", ".join(gk.FORMS.get(f, f) for f in q.get("format_ids") or []) or "-"}']
    if q.get('instruction'):
        lines.append(f'지시문(기계로 읽은 글자): {_clip(q["instruction"], 300)}')
    if q.get('context_text'):
        lines.append(f'공통 지문(기계로 읽은 글자): {_clip(q["context_text"], 900)}')
    lines.append(f'문제 글자(기계로 읽은 글자, 사진이 원본): {_clip(q.get("question_text"), 1200)}')
    if key:
        lines.append(f'원래 정답(참고): {gk.show(key)}')
    if pass_no == 3 and first:
        if first.get('keep'):
            lines.append(f'1차 발문: {first.get("inst")}')
            lines.append('1차 문제 글:\n' + first.get('body', ''))
            lines.append(f'1차 정답: {gk.show(first)} (자신: {first.get("conf")}{", 메모: " + first["note"] if first.get("note") else ""})')
            if blind:
                lines.append(f'글자만 보고 따로 푼 답: {gk.show(blind)} (근거: {_clip(blind.get("work"), 200) or "-"}{", 메모: " + blind["note"] if blind.get("note") else ""})')
        else:
            lines.append(f'1차는 이 문항을 뺐어요: {first.get("drop")} ({_clip(first.get("why"), 200)})')
        if why3:
            lines.append(f'다시 보는 까닭: {"; ".join(why3)}')
    return [{'type': 'text', 'text': '\n'.join(lines)}, gk._img_block(lib / it['img'])]


def request_params(model, pass_no, blocks):
    tool = {2: gk.TOOL, 4: ACCEPT_TOOL}.get(pass_no, TOOL)
    system = {2: SOLVE_SYSTEM, 4: ACCEPT_SYSTEM}.get(pass_no) or SYSTEM + PASS_TEXT[pass_no]
    params = {
        'model': model,
        'max_tokens': claude.max_out(model, 4000 if pass_no in (2, 4) else 8000),
        'system': system,
        'messages': [{'role': 'user', 'content': blocks}],
        'tools': [tool],
        'tool_choice': {'type': 'tool', 'name': tool['name']} if claude.forced_ok(model) else {'type': 'auto'},
    }
    th = claude.thinking_for(model)
    if th:
        params['thinking'] = th
    return params


# 만들 범위 (원장님 12/5: 천일문 CHAPTER TEST 같은 시험형만 필요하고 다 쓰자는 게 아니다): 단원 종합, 단원 복습, 실전 모의, 유형 연습, 서술형(STEP 3), 내신 실전
EXAM_STAGES = ('chapter_test', 'review_test', 'actual_test', 'type_practice', 'step3', 'advanced')
PRE_STAGES = ('concept_note', 'foundation_check', 'foundation_block')  # 개념 설명 쪽이에요. 문장이 든 연습 문항은 빼지 않아요
_PRE_OX = re.compile(r'\bO\b[^가-힣]{0,8}\bX\b|\bO\s*/\s*X\b|맞으면.*틀리면')
_PRE_TERM = re.compile(r'용법을 쓰|이름을 쓰|문법 용어|품사를 쓰|성분을 쓰|무엇인지 쓰|설명의 빈칸')


def pre_skip(q):
    """돈을 쓰기 전에 원래 문항 정보만 보고 빼는 문항: 시험에 안 나오는 모양 (UNIFIED_STANDARD 규칙 3, 원장님 12/5: O/X 는 뒤에 고쳐 쓰기가 있어도 뺀다)
    GPT #855: 단계 이름(final_quiz)만으로는 빼지 않고, 개념 쪽은 영어 문장이 없을 때만, 모호한 말('옳으면')만으로는 빼지 않아요.
    사진 오류 표시(flags)는 사진을 새로 쓰면 되는 문항이라 빼지 않아요. 까닭을 돌려주고, 괜찮으면 ''"""
    fm = q.get('format_ids') or []
    inst = str(q.get('instruction') or '')
    if 'stage' in q and q.get('stage') not in EXAM_STAGES:  # 단계가 비었거나 null 이어도 시험형으로 보지 않아요 (GPT #855 9차)
        return '시험형 단계가 아님(연습·확인 단계): 지금은 만들지 않음'
    if 'multiple_choice' in fm:
        return ''
    if q.get('stage') in PRE_STAGES:
        txt = str(q.get('question_text') or '') + ' ' + str(q.get('context_text') or '')
        if txt.strip() and len(_words(txt)) < 5:
            return '개념 노트·기초 확인: 문제가 아님'
        return ''
    if 'binary_choice' in fm:
        return '두 문장 중 고르기: 시험에 나오지 않음'
    if 'true_false' in fm or _PRE_OX.search(inst):
        return 'O/X 문항: 시험에 나오지 않음'
    if _PRE_TERM.search(inst):
        return '문법 용어 이름 쓰기: 시험에 나오지 않음'
    return ''


def _round_robin(groups, limit):
    out, keys = [], sorted(groups)
    while len(out) < limit and any(groups[k] for k in keys):
        for k in keys:
            if groups[k] and len(out) < limit:
                out.append(groups[k].pop(0))
    return out


MC_SHARE = 0.6  # 천일문그래머 CHAPTER TEST 63~70%, 바푸문 STEP 3 약 49% (12/5 쪽 그림 확인) → 객관식 5지 60%


_TOK = re.compile(r"</?u>|_{2,}|[a-z']+|\d+|[가-힣]+|[ⓐ-ⓩ]")


def _toks(t):
    """영어 낱말(대문자는 소문자로)·숫자·우리말·밑줄 표시·빈칸·ⓐⓑ·(A)(B)(C) 를 모두 남겨요 (GPT #855 재검: 'I', 'The' 가 빠지면 안 돼요)"""
    t = re.sub(r'\(([A-C])\)', lambda m: f' lbl{m.group(1).lower()} ', str(t or '')).lower()
    return [('_' if x.startswith('_') else x) for x in _TOK.findall(t)]


def _lines_toks(body):
    out = []
    for ln in str(body or '').split('\n'):
        w = _toks(re.sub(rf'^\s*[{_CIRC}]', '', ln))
        if w:
            out.append(w)
    return out


def _shingles(body, n=3):
    """줄마다 따로 세요 (보기 순서만 바뀐 문제도 같게 보려고)"""
    out = set()
    for w in _lines_toks(body):
        out |= {tuple(w[i:i + n]) for i in range(max(len(w) - n + 1, 1))}
    return out


def _ans_key(r):
    """정답의 실제 표현 (객관식은 보기 번호가 섞여도 정답 보기 내용으로 비교)"""
    opts = {}
    for ln in str(r.get('body') or '').split('\n'):
        m = re.match(rf'\s*([{_CIRC}])\s*(.*)', ln)
        if m:
            opts[m.group(1)] = ' '.join(_toks(m.group(2)))
    out = []
    for p in r.get('parts') or []:
        a = str(p.get('answer') or '')
        marks = re.findall(f'[{_CIRC}]', a)
        out.append('|'.join(sorted(opts.get(m, m) for m in marks)) if marks and opts else ' '.join(_toks(a)))
    return tuple(out)


def _opt_key(r):
    return tuple(sorted(' '.join(_toks(re.sub(rf'^\s*[{_CIRC}]', '', ln))) for ln in str(r.get('body') or '').split('\n') if re.match(rf'\s*[{_CIRC}]', ln)))


def _marker_pos(body):
    """밑줄·빈칸·ⓐⓑ 표시가 본문(보기 줄 빼고) 낱말 줄에서 몇 번째에 있는지 (같은 지문의 다른 위치를 같은 문제로 보지 않으려고)"""
    w = []
    for ln in str(body or '').split('\n'):
        if not re.match(rf'\s*[{_CIRC}]', ln):
            w += _toks(ln)
    return tuple(i for i, x in enumerate(w) if x in ('<u>', '</u>', '_') or re.fullmatch('[ⓐ-ⓩ]', x) or x.startswith('lbl'))


def _prep(r):
    body = str(r.get('body') or '')
    return {'r': r, 'sh': _shingles(body),
            'q': (' '.join(_toks(r.get('inst'))), tuple(p.get('kind') for p in r.get('parts') or [])),
            'a': _ans_key(r), 'o': _opt_key(r),
            'u': tuple(re.findall(r'<u>([^<]*)</u>', body)), 'b': tuple(m.start() * 0 + 1 for m in re.finditer(r'_{2,}', body)),
            'm': tuple(re.findall(r'[ⓐ-ⓩ]', body)), 'p': _marker_pos(body)}


def _cmp(pa, pb):
    """(자동 제외, 후보). 지문이 비슷하기만 하면 후보로만 올리고, 발문·칸 종류·정답·보기 내용·밑줄·빈칸·기호까지 같아야 자동 제외해요 (GPT #855)"""
    sa, sb = pa['sh'], pb['sh']
    if not sa or not sb:
        return False, False
    jac = len(sa & sb) / len(sa | sb)
    if jac < 0.6:
        return False, False
    same = all(pa[k] == pb[k] for k in ('q', 'a', 'o', 'u', 'b', 'm', 'p'))
    return bool(jac >= 0.85 and same), True


def near_dup(a, b):
    return _cmp(_prep(a), _prep(b))


LAST_CAND_TOTAL = 0


def dedupe(rows, cap=200):
    """[(id, 문제)] 에서 거의 같은 문제를 앞의 것만 남기고 빼요. ({뺀 ID: 남긴 ID}, [비교 후보 쌍]) 를 돌려줘요.
    줄 단위 조각을 미리 만들고 같은 조각을 가진 앞 문제만 비교해요 (전부 쌍으로 비교하지 않아요)"""
    pre, kept, gone, cand, index = {}, set(), {}, [], {}
    for rid, r in rows:
        pr = pre[rid] = _prep(r)
        hits = {}
        for sh in pr['sh']:
            for oid in index.get(sh, ()):
                hits[oid] = hits.get(oid, 0) + 1
        hit = None
        for oid, k in sorted(hits.items(), key=lambda x: -x[1]):
            if k / max(len(pr['sh']), 1) < 0.5 and k / max(len(pre[oid]['sh']), 1) < 0.5:
                continue
            if pre[oid]['q'] != pr['q'] and pre[oid]['a'] != pr['a']:
                continue  # 묻는 것도 답도 다르면 후보로도 올리지 않아요 (같은 지문 묶음에서 후보가 쌓이지 않게)
            auto, c = _cmp(pre[oid], pr)
            if auto and oid in kept:
                hit = oid
                break
            if c:
                cand.append((oid, rid))
        if hit:
            gone[rid] = hit
        else:
            kept.add(rid)
        for sh in pr['sh']:
            index.setdefault(sh, []).append(rid)
    global LAST_CAND_TOTAL
    allc = sorted(set(cand))
    LAST_CAND_TOTAL = len(allc)  # 후보 전체 건수는 따로 기록하고, 목록에는 대표 쌍만 cap 개까지 (GPT #855)
    return gone, allc[:cap]


def pick_sample(items, limit):
    """시험 돌리기: 책 시험처럼 객관식 약 60%, 나머지는 문제 형태 × 책 종류가 고르게 (늘 같은 문항이 뽑혀요)"""
    if not limit or limit >= len(items):
        return items
    mc, other = {}, {}
    for it in sorted(items, key=lambda x: hashlib.sha1(x['id'].encode()).hexdigest()):
        q = it['q']
        fm = q.get('format_ids') or ['-']
        is_mc = 'multiple_choice' in fm
        g = ('multiple_choice' if is_mc else fm[0], str(q.get('source_id') or '')[:1])
        (mc if is_mc else other).setdefault(g, []).append(it)
    n_mc = min(sum(len(v) for v in mc.values()), int(round(limit * MC_SHARE)))
    out = _round_robin(mc, n_mc)
    out += _round_robin(other, limit - len(out))
    if len(out) < limit:  # 서답형이 모자라면 객관식으로 채워요
        out += _round_robin(mc, limit - len(out))
    return out


# ------------------------------------------------------------ 만들기
class Retyper:
    """엔진이 인사(hello)할 때 tick 을 불러요. 원장님이 맡겼으면 따로 스레드로 돌려요."""

    def __init__(self, log):
        self.log = log
        self.thread = None
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.want = 0
        self.budget = 0
        self.limit = 0
        self.live = {}
        self.next_try = 0.0

    def busy(self):
        return bool(self.thread and self.thread.is_alive())

    def tick(self, origin, token, rt, path, settings):
        if not self.lock.acquire(blocking=False):
            return
        try:
            if not isinstance(rt, dict):
                return
            want = int(rt.get('want') or 0)
            limit = int(rt.get('limit') or 0)
            self.budget = int(rt.get('budget') or 0)  # 한도는 돌리는 중에도 바로 따라요 (보낼 묶음에만 써요)
            if not want:
                self.stop.set()
                return
            # 돌리는 중이면 want·limit 을 바꾸지 않아요. 새 요청은 이번 차례가 끝난 뒤 다음 차례에 해요 (GPT #848 검수)
            if self.busy() or time.time() < self.next_try:
                return
            st = gk._load(STATE_FILE, {})
            lib = grammar.find_library(path)
            if st.get('done_want') == want and st.get('done_limit') == limit and lib and st.get('done_stamps') == grammar.stamps(lib):
                return
            key = (settings.get('claude_key') or '').strip()
            if not key:
                self.live = {'phase': 'error', 'msg': '엔진 설정에 Claude API 키가 없어요.'}
                return
            self.want, self.limit = want, limit
            self.stop.clear()
            self.thread = threading.Thread(target=self._run, args=(origin, token, path, key, want, limit), name='grammar-retype', daemon=True)
            self.thread.start()
        finally:
            self.lock.release()

    # -------------------------------------------------------- 상태
    @staticmethod
    def _keys():
        """원래 정답 (정답 만들기 결과): {문항 ID: (표시, 풀이)} 를 만드는 함수"""
        res = gk._load_results()
        km = gk.KeyMaker(lambda *a, **k: None)
        return lambda it: km._state_of(it, res)

    @staticmethod
    def _fresh(res, p, it):
        r = res.get(p, {}).get(it['id'])
        return r if r and r.get('sha') == it['sha'] and r.get('rev', REV) == REV else None

    def _needs3(self, it, r1, r2):
        """3차(Opus)가 필요한 까닭 목록. None 이면 아직 2차(따로 풀기)를 기다려요, 빈 목록이면 1차 그대로"""
        if not r1.get('keep'):
            return [f'1차가 뺌({r1.get("drop")})']
        why = []
        if r1.get('conf') == 'low':
            why.append('1차가 자신 없음')
        why += shape_problems(r1)
        cp = copied(r1, it['q'])
        if cp:
            why.append('원래 영어 문장을 옮겨 씀: ' + ' / '.join(cp[:3]))
        if why:
            return why
        if not r2:
            return None
        if r2.get('fail'):
            why.append('글자만으로 따로 풀지 못함')
        elif not gk.same(r1, r2):
            why.append('따로 푼 답이 1차 정답과 다름')
        elif r2.get('conf') == 'low':
            why.append('따로 푼 선생님이 자신 없음' + (f'({r2.get("note")})' if r2.get('note') else ''))
        return why

    def state_of(self, it, res, keyof=None):
        """(표시, 쓸 글) — 표시: ok ok2 drop check, None(아직). 다른 답이 있으면 4차 판정에서 O 받은 것만 남겨요"""
        s, r = self._base_state(it, res)
        if s not in ('ok', 'ok2') or not has_accept(r):
            return s, r
        r4 = self._fresh(res, 4, it)
        if r4 and r4.get('fp') == accept_fp(r):
            return s, apply_accepts(r, r4)
        if res.get('tries', {}).get(f'4:{it["id"]}', 0) > RETRY:
            return s, apply_accepts(r, None)
        return None, None

    def _base_state(self, it, res):
        i = it['id']
        tries = res.get('tries', {})
        r1 = self._fresh(res, 1, it)
        if not r1:
            return ('check', None) if tries.get(f'1:{i}', 0) > RETRY else (None, None)
        r2 = self._fresh(res, 2, it)
        if not r2 and r1.get('keep') and tries.get(f'2:{i}', 0) > RETRY:
            r2 = {'fail': 1}
        why = self._needs3(it, r1, r2)
        if why is None:
            return None, None
        if not why:
            return 'ok', r1
        r3 = self._fresh(res, 3, it)
        if not r3:
            return ('check', None) if tries.get(f'3:{i}', 0) > RETRY else (None, None)
        if not r3.get('keep'):
            return 'drop', r3
        if r3.get('conf') == 'low' or shape_problems(r3) or copied(r3, it['q']):
            return 'check', r3
        return 'ok2', r3

    def _summary(self, items, res, keyof=None):
        out = {k: 0 for k in ('ok', 'ok2', 'drop', 'check')}
        for it in items:
            s, _ = self.state_of(it, res)
            if s:
                out[s] += 1
        out['done'] = sum(out.values())
        return out

    def _plan(self, items, res, st, keyof=None):
        sent = set()
        for b in st['batches']:
            if b.get('status') != 'collected':
                for ids in b['reqs'].values():
                    sent.update((b['pass'], i) for i in ids)
        tries = res.setdefault('tries', {})
        for p in PASSES:
            chunk = []
            for it in items:
                i = it['id']
                if (p, i) in sent or tries.get(f'{p}:{i}', 0) > RETRY:
                    continue
                if p == 4:
                    bs, br = self._base_state(it, res)
                    r4 = self._fresh(res, 4, it)
                    ok = bs in ('ok', 'ok2') and has_accept(br) and not (r4 and r4.get('fp') == accept_fp(br))
                    if ok:
                        chunk.append(it)
                    if len(chunk) >= PER_REQ[p] * PER_BATCH:
                        break
                    continue
                if self._fresh(res, p, it):
                    continue
                r1 = self._fresh(res, 1, it)
                if p == 1:
                    ok = not r1
                elif p == 2:
                    ok = bool(r1) and self._needs3(it, r1, None) is None
                else:
                    if not r1:
                        ok = False
                    else:
                        r2 = self._fresh(res, 2, it)
                        if not r2 and r1.get('keep') and tries.get(f'2:{i}', 0) > RETRY:
                            r2 = {'fail': 1}
                        ok = bool(self._needs3(it, r1, r2))
                if ok:
                    chunk.append(it)
                if len(chunk) >= PER_REQ[p] * PER_BATCH:
                    break
            if chunk:
                return p, chunk
        return None, []

    # -------------------------------------------------------- 돌리기
    def _run(self, origin, token, path, api_key, want, limit):
        import anthropic

        up = grammar.Uploader(origin, {'Authorization': f'Bearer {token}', 'User-Agent': 'IvyEngine-grammar-retype'}, self.log, None)
        client = anthropic.Anthropic(api_key=api_key, max_retries=4, timeout=1800)
        stats = {'phase': 'prepare', 'msg': '새로 쓸 문항을 고르는 중', 'want': want, 'limit': limit}
        last = {'report': 0.0, 'upload': 0.0, 'h': ''}

        def report(force=False, **kw):
            stats.update(kw)
            self.live = dict(stats)
            if force or time.time() - last['report'] > 60:
                last['report'] = time.time()
                try:
                    up._call('POST', '/api/engine/gr/rt', json={'stats': stats}, tries=2, timeout=(10, 30))
                except grammar.GrammarError:
                    pass

        try:
            lib = grammar.find_library(path)
            if not lib:
                report(True, phase='error', msg='영문법 자료실을 찾지 못했어요.')
                self.next_try = time.time() + 600
                return
            raw = grammar.read_library(lib)
            every = gk.KeyMaker(self.log)._items(lib, raw)
            skipped = {it['id']: pre_skip(it['q']) for it in every}
            items = pick_sample([it for it in every if not skipped[it['id']]], limit)  # 돈을 쓰기 전에 시험에 안 나오는 모양은 뺀다
            st = gk._load(STATE_FILE, {})
            if st.get('lib') != str(lib):
                st = {'lib': str(lib), 'batches': [], 'spent': 0.0}
            res = _load_results()
            self.log(f'영문법 글자로 새로 만들기를 시작해요 (문항 {len(items):,}개, 한도 {self.budget:,}원).')
            while True:
                for b in [b for b in st['batches'] if b.get('status') != 'collected']:
                    self._poll(client, b, res, st)
                gk._save(STATE_FILE, st)
                keyof = self._keys()
                pass_no, chunk = self._plan(items, res, st, keyof)
                summary = self._summary(items, res, keyof)
                spent_krw = int(st['spent'] * KRW)
                inflight = [b for b in st['batches'] if b.get('status') != 'collected']
                report(phase='run', total=len(items), done=summary['done'], pass_no=pass_no or 0, inflight=len(inflight), spent=spent_krw, budget=self.budget,
                       msg=f'글자로 옮김 {summary["ok"] + summary["ok2"]:,}/{len(items):,}개 (뺌 {summary["drop"]:,}, 확인 {summary["check"]:,}), 쓴 돈 {spent_krw:,}원',
                       **{k: summary[k] for k in ('ok', 'ok2', 'drop', 'check')})
                self._upload(up, every, res, stats, last, limit)
                if not chunk and not inflight:
                    break
                if chunk and not self.stop.is_set() and len(inflight) < INFLIGHT:
                    # 한도: 쓴 돈 + 보낸 묶음의 최대 비용(입력 어림 + 출력 상한)을 넘지 않을 만큼만 보내요 (GPT #848 검수)
                    room = self.budget - st['spent'] * KRW - sum(b.get('est', 0) for b in inflight)
                    try:
                        sent = self._send(client, lib, items, res, st, pass_no, chunk, keyof, room)
                    except anthropic.BadRequestError as e:
                        m = str(e).lower()
                        if 'credit' in m or 'balance' in m:
                            report(True, phase='credit', msg='Claude API 크레딧이 없어서 기다려요. 충전하면 이어서 만들어요.')
                            self.next_try = time.time() + 600
                            break
                        raise
                    except (anthropic.RateLimitError, anthropic.APIConnectionError, anthropic.InternalServerError) as e:
                        self.log(f'글자 옮기기 묶음을 보내지 못해 잠시 뒤 다시 해요: {e.__class__.__name__}', 'warn')
                        sent = -1
                    if sent > 0:
                        gk._save(STATE_FILE, st)
                        continue
                    if sent == 0 and not inflight:
                        report(True, phase='budget', msg=f'쓸 돈 한도({self.budget:,}원)에 닿아서 멈췄어요. 한도를 올리면 이어서 만들어요.')
                        self.next_try = time.time() + 1800
                        break
                if self.stop.is_set() and not inflight:
                    report(True, phase='paused', msg='글자로 새로 만들기를 멈췄어요.')
                    break
                time.sleep(POLL)
            if not self.stop.is_set():
                keyof = self._keys()
                if not self._plan(items, res, st, keyof)[1]:
                    if not self._upload(up, every, res, stats, last, limit, force=True, final=True):
                        report(True, phase='run', msg='변환한 문항을 사이트에 등록하지 못했어요. 결과를 남겨 두고 등록을 다시 시도해요.')
                        self.next_try = time.time() + 60
                        return
                    st.update(done_want=want, done_limit=limit, done_stamps=raw['stamps'])
                    gk._save(STATE_FILE, st)
                    s = self._summary(items, res, keyof)
                    report(True, phase='done', msg=f'글자로 새로 만들기를 마쳤어요: 옮김 {s["ok"] + s["ok2"]:,}, 뺌 {s["drop"]:,}, 확인 {s["check"]:,}. 쓴 돈 {int(st["spent"] * KRW):,}원')
                    self.log('영문법 글자로 새로 만들기를 마쳤어요.')
        except Exception as e:
            self.log(f'영문법 글자로 새로 만들기에서 문제가 생겼어요: {e}', 'error')
            report(True, phase='error', msg=f'글자로 새로 만들기에서 문제가 생겼어요: {e}')
            self.next_try = time.time() + 900

    def _send(self, client, lib, items, res, st, pass_no, chunk, keyof, room=float('inf')):
        """묶음을 보내고 보낸 문항 수를 돌려줘요(0 이면 한도 때문에 못 보냄). 요청마다 최대 비용을 셈해 room(원) 안에 드는 만큼만"""
        model = MODEL[pass_no]
        pin, pout = gk.PRICE.get(model, gk.PRICE[OPUS])
        reserve = 0.0
        per = PER_REQ[pass_no]
        reqs, ids_of, size = [], {}, 0
        fps = {}
        n = len(st['batches'])
        for k in range(0, len(chunk), per):
            part = chunk[k:k + per]
            ask = {2: '차례대로 글자만 보고 풀어 주세요.', 4: '차례대로 다른 답을 판정해 주세요.'}.get(pass_no, '차례대로 새 문항을 써 주세요.')
            blocks = [{'type': 'text', 'text': f'문항 {len(part)}개예요. {ask}'}]
            for it in part:
                key = None
                if pass_no in (1, 3):
                    tag, key = keyof(it)
                    key = key if tag in GOOD_KEYS else None
                first = self._fresh(res, 1, it) if pass_no > 1 else None
                if pass_no == 4:
                    first = self._base_state(it, res)[1]
                    fps[it['id']] = accept_fp(first)
                blind = self._fresh(res, 2, it) if pass_no == 3 else None
                why3 = self._needs3(it, first, blind or {'fail': 1}) if pass_no == 3 and first else None
                try:
                    blocks += item_blocks(lib, it, pass_no, key, first, blind, why3)
                except OSError:
                    continue
            params = request_params(model, pass_no, blocks)
            body = json.dumps(params)
            if reqs and size + len(body) > BATCH_BYTES:
                break
            # 최대 비용: 글자는 넉넉히 1자 = 1토큰, 그림은 장마다 1,600토큰, 출력은 상한(max_tokens)까지 다 쓴다고 봐요
            chars = len(params['system']) + sum(len(x.get('text', '')) for x in blocks if x.get('type') == 'text') + len(json.dumps(params['tools'], ensure_ascii=False))
            imgs = sum(1 for x in blocks if x.get('type') == 'image')
            worst = (chars + imgs * 1600) * pin / 1e6 * KRW + params['max_tokens'] * pout / 1e6 * KRW
            if reserve + worst > room:
                break
            reserve += worst
            cid = f'r{pass_no}-{n}-{k // per}'
            reqs.append({'custom_id': cid, 'params': params})
            ids_of[cid] = [it['id'] for it in part]
            size += len(body)
        if not reqs:
            return 0
        b = client.messages.batches.create(requests=reqs)
        sent_ids = {i for v in ids_of.values() for i in v}
        st['batches'].append({'id': b.id, 'pass': pass_no, 'model': model, 'reqs': ids_of, 'sha': {it['id']: it['sha'] for it in chunk if it['id'] in sent_ids},
                              'status': 'sent', 'at': time.time(), 'est': reserve, 'rev': REV, **({'fp': {i: fps[i] for i in sent_ids if i in fps}} if pass_no == 4 else {})})
        self.log(f'  · 글자 옮기기 {pass_no}차 묶음을 보냈어요 (문항 {len(sent_ids):,}개, {size / 1e6:.0f}MB, 최대 {int(reserve):,}원)')
        return len(sent_ids)

    def _poll(self, client, b, res, st):
        try:
            mb = client.messages.batches.retrieve(b['id'])
        except Exception as e:
            self.log(f'  · 글자 옮기기 묶음 상황을 보지 못했어요: {e.__class__.__name__}', 'warn')
            return
        b['status'] = mb.processing_status
        if mb.processing_status != 'ended':
            return
        got, spent = set(), 0.0
        for r in client.messages.batches.results(b['id']):
            ids = b['reqs'].get(r.custom_id) or []
            if getattr(r.result, 'type', '') != 'succeeded':
                continue
            msg = r.result.message
            spent += gk.cost_usd(b['model'], msg.usage)
            parsed = {2: gk.parse_message, 4: parse_accepts}.get(b['pass'], parse_message)(msg)
            for i in ids:
                x = parsed.get(i)
                if x:
                    x.update({'qid': i, 'pass': b['pass'], 'sha': b['sha'].get(i, ''), 'rev': b.get('rev', 1), 'at': int(time.time()), **({'fp': (b.get('fp') or {}).get(i, '')} if b['pass'] == 4 else {})})
                    res.setdefault(b['pass'], {})[i] = x
                    _append_result(x)
                    got.add(i)
        tries = res.setdefault('tries', {})
        missed = [i for ids in b['reqs'].values() for i in ids if i not in got]
        for i in missed:
            tries[f'{b["pass"]}:{i}'] = tries.get(f'{b["pass"]}:{i}', 0) + 1
        gk._save(TRIES_FILE, tries)
        st['spent'] = float(st.get('spent', 0)) + spent
        b['status'] = 'collected'
        b['spent'] = spent
        self.log(f'  · 글자 옮기기 {b["pass"]}차 결과를 받았어요 ({len(got):,}개, 못 받은 {len(missed)}개, {int(spent * KRW):,}원)')

    def _upload(self, up, every, res, stats, last, limit, force=False, final=False):
        """사이트 자료(rt)를 새로 올려요 (3분에 한 번까지). {문항 ID: [표시, 발문, 문제 글, 정답, 해설, 메모]}
        시험 밖 문항의 예전 결과도 같이 올려요(every). limit 은 이번 차례를 시작할 때 값이에요."""
        if not force and time.time() - last['upload'] < 180:
            return
        out = {}
        for it in every:
            pre = pre_skip(it['q'])
            if pre:  # 돈을 쓰지 않고 뺀 문항 (시험 돌리기는 검수용이라 싣지 않아요)
                if not limit:
                    out[it['id']] = ['drop', '', '', [], '', pre]
                continue
            s, r = self.state_of(it, res)
            if not s:
                continue
            if s in ('ok', 'ok2'):
                out[it['id']] = [s, r['inst'], r['body'], [[p['no'], p['kind'], p['answer'], p.get('accept') or [], p.get('fix') or ''] for p in r['parts']], r.get('why') or '', r.get('note') or '',
                                 0 if has_src(it['q']) else 1]  # 1: 원래 글자가 없어 베낌 검사를 못 함 → 표본 검수 때 사진과 따로 대조
            else:
                out[it['id']] = [s, '', '', [], (r or {}).get('why') or '', (r or {}).get('drop') or (r or {}).get('note') or '']
        if not out:
            return True
        self._tidy(every, out, stats, limit)
        sha, gz, n = grammar.pack(out)
        last['upload'] = time.time()
        if sha == last['h'] and (not final or last.get('fin')):  # 끝났을 때(final)는 중간 결과와 같아도 정식으로 한 번 바꿔야 해요
            return True
        try:
            # 시험 돌리기(limit) 결과는 검수용 자료(rtx)로만 올려요. 학생·선생님 화면은 정식 자료(rt)만 써요
            name = 'rtx' if limit else 'rt'
            up.put_data(name, sha, gz)
            up._call('POST', '/api/engine/gr/rt', json={'file': {'h': sha, 'n': n, 'z': len(gz)}, 'trial': bool(limit), 'final': bool(final), 'stats': stats}, tries=3, timeout=(10, 60))
            last['h'] = sha
            self._save_bal()
            if final:
                last['fin'] = True
            return True
        except grammar.GrammarError as e:
            self.log(f'  · 글자 옮기기 자료를 사이트에 올리지 못했어요: {e}', 'warn')
            return False


    def _tidy(self, every, out, stats, limit, path=None):
        """끝맺음: 거의 같은 문제는 앞의 것만 남기고(drop), 개념별 개수표를 만들어요 (원장님 12/6 11:40)
        GPT #863: 개념이나 허용답이 다르면 자동으로 빼지 않고 후보로만 올려요(연결·검증된 답을 잃지 않게).
        개수표는 새로 쓴 답 칸(kind=choice 면 객관식)으로 세고, 개념은 첫 개념 기준, 빈 값은 '(개념 없음)' 으로 모아요.
        시험 돌리기와 정식 결과는 다른 파일에 남겨요."""
        ids = sorted(k for k, v in out.items() if v and v[0] in ('ok', 'ok2'))
        rows = [(k, {'inst': out[k][1], 'body': out[k][2], 'parts': [{'kind': p[1], 'answer': p[2]} for p in out[k][3]]}) for k in ids]
        gone, cand = dedupe(rows)
        by = {it['id']: it['q'] for it in every}
        cons = lambda k: tuple(x for x in ((by.get(k) or {}).get('concept_ids') or []) if x)  # 순서 그대로: 첫 개념이 다르면 자동 제외하지 않아요 (GPT #863 3차)
        accs = lambda k: tuple(tuple(sorted(p[3] or [])) for p in out[k][3])
        back = 0
        for k, keep in list(gone.items()):
            if cons(k) != cons(keep) or accs(k) != accs(keep):
                del gone[k]
                cand.insert(back, (keep, k))  # 되돌린 쌍은 목록 앞에 (원장님·검수자가 먼저 보게)
                back += 1
        for k, keep in gone.items():
            out[k] = ['drop', '', '', [], '', f'거의 같은 문제 (남긴 문항 {keep})']
        stats['dup'] = len(gone)
        stats['dupc'] = LAST_CAND_TOTAL + back  # 후보 전체 (개념·허용답이 달라 되돌린 것 포함)
        tab = {}
        for k in ids:
            if k in gone:
                continue
            c = (cons(k) and [x for x in ((by.get(k) or {}).get('concept_ids') or []) if x][0]) or '(개념 없음)'
            mc = any(p[1] == 'choice' for p in out[k][3])
            t = tab.setdefault(c, [0, 0, 0])
            t[0] += 1
            t[1 if mc else 2] += 1
        soft = [[k, why_soft({'why': out[k][4], 'inst': out[k][1], 'body': out[k][2], 'parts': [{'answer': p[2], 'accept': p[3], 'fix': p[4]} for p in out[k][3]]})[0]] for k in ids if k not in gone and why_soft({'why': out[k][4], 'inst': out[k][1], 'body': out[k][2], 'parts': [{'answer': p[2], 'accept': p[3], 'fix': p[4]} for p in out[k][3]]})]
        payload = {'limit': limit, 'why_check': soft[:300], 'rule': '개념은 첫 개념 기준, 객관식은 새 답 칸이 choice 인 것', 'dup': sorted(gone.items()), 'cand': cand[:200], 'cand_total': stats['dupc'], 'by_concept': tab}
        # 개수표는 사이트에 올리기가 성공한 뒤에만 저장해요 (GPT #863 3차: 실패한 자료로 지난 정식표를 덮지 않게)
        self._bal = (path or config.cache_dir() / ('retype_balance_trial.json' if limit else 'retype_balance.json'), payload)
        if path is not None:
            self._save_bal()
        return tab

    def _save_bal(self):
        bal = getattr(self, '_bal', None)
        if not bal:
            return
        try:
            with open(bal[0], 'w', encoding='utf-8') as f:
                json.dump(bal[1], f, ensure_ascii=False, indent=1)
        except OSError:
            pass
        self._bal = None


def _append_result(x):
    with open(config.cache_dir() / RESULT_FILE, 'a', encoding='utf-8') as f:
        f.write(json.dumps(x, ensure_ascii=False) + '\n')


def _load_results():
    res = {p: {} for p in PASSES}
    res['tries'] = gk._load(TRIES_FILE, {})
    try:
        with open(config.cache_dir() / RESULT_FILE, encoding='utf-8') as f:
            for line in f:
                try:
                    x = json.loads(line)
                except ValueError:
                    continue
                if x.get('pass') in PASSES and x.get('qid'):
                    x.setdefault('rev', 1)  # 판 표시가 없는 결과는 1판
                    res[x['pass']][x['qid']] = x
    except OSError:
        pass
    return res


def selftest():
    """모양 검사와 판정 시험 (엔진 없이)"""
    ok = {'inst': '다음 문장에서 어법상 어색한 부분을 찾아 바르게 고쳐 쓰시오.', 'body': 'My brother are busy today.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'is', 'fix': 'are → is'}]}
    assert shape_problems(ok) == []
    # 해설·빈칸 대조 (12/7 재시험에서 나온 실제 모양)
    mcw = {'inst': '다음 중 어법상 옳은 문장을 고르시오.', 'body': '① He can opened it.\n② The letter was being written.\n③ The cake has eaten.\n④ It was fallen down.\n⑤ It will be cleaning.', 'parts': [{'no': '', 'kind': 'choice', 'answer': '②'}]}
    assert any('해설은 ③' in x for x in why_problems({**mcw, 'why': '과거진행 수동태는 was being p.p.이므로 ③이 맞다.'})), '정답과 다른 번호를 답으로 설명'
    assert why_problems({**mcw, 'why': '과거진행 수동태는 was being p.p.이므로 ②가 맞다. ①은 be가 빠졌다.'}) == []
    assert why_problems({**mcw, 'why': "①은 'The tea tastes sweet.'처럼 2형식이다."}), '본문에 없는 문장을 설명(내용어 둘 이상)'
    assert why_problems({**mcw, 'why': '②의 heard him to sing 이 어색하다.'}), '번호와 함께 든 말이 그 보기에 없음'
    assert why_problems({**mcw, 'why': '①은 can open it 으로, ⑤는 will be cleaned 로 고쳐야 한다.'}) == [], '문제 속 낱말로 고친 형태는 괜찮아요'
    fb = {'inst': '빈칸에 알맞은 말을 쓰시오.', 'body': 'Jenny ____ ____ ____ in the park.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'enjoys riding a bike'}]}
    assert blank_problems(fb) == ['빈칸 3개인데 정답은 4낱말']
    assert blank_problems({**fb, 'parts': [{'no': '', 'kind': 'word', 'answer': 'enjoys riding bikes'}]}) == []
    # GPT #873: 부정 표현, 줄 중간 소문항, 하이픈 낱말
    assert why_problems({**mcw, 'why': '①이 맞지 않다. ②가 맞다.'}) == [], '부정은 답으로 보지 않음'
    mcb = {**mcw, 'inst': '다음 중 어법상 틀린 문장을 고르시오.'}
    assert why_problems({**mcb, 'why': '①이 틀리지 않았다. ②가 틀렸다.'}) == []
    assert why_problems({**mcb, 'why': '③이 틀렸다.'}), '단정형은 그대로 잡음'
    two = {'inst': '빈칸에 알맞은 말을 쓰시오.', 'body': '(1) She ____ ____ early. (2) They ____ ____ now.', 'parts': [{'no': '(1)', 'kind': 'word', 'answer': 'gets up at'}, {'no': '(2)', 'kind': 'word', 'answer': 'are sleeping'}]}
    assert blank_problems(two) == ['(1) 빈칸 2개인데 정답은 3낱말'], '한 줄 소문항도 나눔'
    assert blank_problems({**two, 'body': 'In (1990) she ____ ____ early. (2) They ____ ____ now.'}) == [], '번호가 parts 와 안 맞으면 나누지 않음'
    assert blank_problems({'inst': '쓰시오.', 'body': 'He is ____ ____.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'very well-known'}]}) == [], '하이픈 낱말은 한 낱말'
    for neg in ('정답은 ①이 아니다. 정답은 ②다.', '①이 정답이 아니다. ②가 맞다.', '①이 맞다고 볼 수 없다. ②가 맞다.'):
        assert why_problems({**mcw, 'why': neg}) == [], neg
    assert why_problems({**mcw, 'why': '정답은 ③이다.'}), '단정형 정답 번호는 잡음'
    gw = {'inst': '빈칸에 알맞은 말을 쓰시오.', 'body': 'Yesterday we ____ to the park together.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'went'}], 'why': '어제 일이라 go 의 과거형을 쓰니 we go to the park 가 아니라 went 를 쓴다.'}
    assert why_soft(gw) and why_problems(gw) == [], '내용어 하나(go)만 다르면 확인 표지만'
    assert '원래 번호가 남음' in shape_problems({**ok, 'body': '01 I (am / are) busy.'})
    mc = {'inst': '어법상 틀린 것을 고르시오.', 'body': '① I am busy.\n② He are tall.\n④ We are kind.', 'parts': [{'no': '', 'kind': 'choice', 'answer': '③'}]}
    assert '정답 보기 기호가 문제 글에 없음' in shape_problems(mc)
    sub = {'inst': '빈칸에 알맞은 말을 쓰시오.', 'body': '(1) I ____ busy today.\n(2) He ____ tall now.', 'parts': [{'no': '(1)', 'kind': 'word', 'answer': 'am'}, {'no': '(2)', 'kind': 'word', 'answer': 'is'}]}
    assert shape_problems(sub) == []
    assert '소문항 2개인데 정답 1개' in shape_problems({**sub, 'parts': sub['parts'][:1]})
    sub2 = {**sub, 'parts': [{'no': '(1)', 'kind': 'word', 'answer': 'am'}, {'no': '(2)', 'kind': 'word', 'answer': 'is'}, {'no': '(3)', 'kind': 'word', 'answer': 'x'}]}
    assert '소문항 2개인데 정답 3개' in shape_problems(sub2)
    gap = {'inst': '어법상 틀린 것을 고르시오.', 'body': '① I am\n③ He is\n④ We are\n⑤ They are', 'parts': [{'no': '', 'kind': 'choice', 'answer': '①'}]}
    assert '보기 기호가 ①부터 이어지지 않음' in shape_problems(gap)
    dup = {**sub, 'parts': [{'no': '(1)', 'kind': 'word', 'answer': 'am'}, {'no': '(1)', 'kind': 'word', 'answer': 'is'}]}
    assert '정답 번호가 소문항 번호·차례와 다름' in shape_problems(dup)
    assert '문제 글이 너무 길어 잘렸음' in shape_problems({**ok, 'long': 1})
    rt = Retyper(lambda *a, **k: None)
    q = {'question_text': 'My father has worked at the bank since 2010.', 'format_ids': ['fill_blank']}
    it = {'id': 'q1', 'sha': 's', 'q': q}
    st0 = {'batches': []}
    r1 = {**ok, 'keep': True, 'conf': 'high', 'sha': 's'}
    # 1차만 있으면 2차(글자만 보고 따로 풀기)를 기다려요
    res = {1: {'q1': r1}, 2: {}, 3: {}, 'tries': {}}
    assert rt.state_of(it, res) == (None, None) and rt._plan([it], res, st0) == (2, [it])
    # 따로 푼 답이 같으면 1차 그대로
    res[2]['q1'] = {'parts': [{'no': '', 'kind': 'word', 'answer': 'is'}], 'conf': 'high', 'sha': 's'}
    assert rt.state_of(it, res) == ('ok', r1) and rt._plan([it], res, st0) == (None, [])
    # 다르면 3차(Opus)
    res[2]['q1'] = {'parts': [{'no': '', 'kind': 'word', 'answer': 'are'}], 'conf': 'high', 'sha': 's'}
    assert rt.state_of(it, res) == (None, None) and rt._plan([it], res, st0) == (3, [it])
    res[3]['q1'] = {**r1, 'sha': 's'}
    assert rt.state_of(it, res)[0] == 'ok2'
    res[3]['q1'] = {'keep': False, 'drop': 'picture', 'sha': 's', 'parts': []}
    assert rt.state_of(it, res)[0] == 'drop'
    # 따로 풀기를 여러 번 못 받으면 3차로
    res = {1: {'q1': r1}, 2: {}, 3: {}, 'tries': {'2:q1': RETRY + 1}}
    assert rt._plan([it], res, st0) == (3, [it])
    # 1차가 빼면 따로 풀기 없이 3차가 다시 봐요
    res = {1: {'q1': {'keep': False, 'drop': 'cut', 'sha': 's'}}, 2: {}, 3: {}, 'tries': {}}
    assert rt._plan([it], res, st0) == (3, [it])
    # 베낌 검사: 원래 영어 문장을 6낱말 넘게 그대로 쓰면 3차, 3차도 베끼면 확인 필요
    cp = {**r1, 'body': 'My father has worked at the bank (for / since) 2010.'}
    assert copied(cp, q) == ['my father has worked at the bank'] and copied(r1, q) == []
    res = {1: {'q1': cp}, 2: {}, 3: {}, 'tries': {}}
    assert rt._plan([it], res, st0) == (3, [it])
    res[3]['q1'] = {**cp, 'sha': 's'}
    assert rt.state_of(it, res)[0] == 'check'
    # 짧은 보기 둘을 통째로 옮기고 차례만 바꿔도 잡아요 (GPT #848 재검)
    q2 = {'question_text': '① She has lived here ② He goes to school ③ They were very happy'}
    sw = {**r1, 'body': '① He goes to school\n② She has lived here\n③ We are new students'}
    assert len(copied(sw, q2)) == 2 and has_src(q2) and not has_src({'question_text': 'I am'})
    assert copied({**r1, 'body': '① My cat is sleeping\n② He goes to school'}, q2) == []  # 한 조각(4낱말)만 같으면 괜찮아요
    # 4차: 다른 답이 있으면 판정을 기다리고, X 받은 다른 답은 빼요 (GPT #848 시험 검수)
    ra = {**r1, 'parts': [{'no': '', 'kind': 'sentence', 'answer': 'Tom is strong as well as tall.', 'accept': ['Tom is not only tall but also strong.', 'Tom is tall as well as strong.']}]}
    res = {1: {'q1': ra}, 2: {'q1': {'parts': [{'no': '', 'kind': 'sentence', 'answer': 'Tom is strong as well as tall.'}], 'conf': 'high', 'sha': 's'}}, 3: {}, 4: {}, 'tries': {}}
    assert rt.state_of(it, res) == (None, None) and rt._plan([it], res, st0) == (4, [it])
    res[4]['q1'] = {'parts': [{'k': 1, 'ok': [True, False]}], 'sha': 's', 'fp': accept_fp(ra)}
    s4, r4x = rt.state_of(it, res)
    assert s4 == 'ok' and r4x['parts'][0]['accept'] == ['Tom is not only tall but also strong.'] and rt._plan([it], res, st0) == (None, [])
    res[4]['q1']['fp'] = 'old'
    assert rt.state_of(it, res) == (None, None), '다른 답 목록이 바뀌면 다시 판정'
    res['tries']['4:q1'] = RETRY + 1
    assert rt.state_of(it, res)[1]['parts'][0]['accept'] == [], '판정을 못 받으면 다른 답을 모두 빼요'
    assert '다른 답 2: Tom is tall as well as strong.' in accept_view(ra)
    # 우리말 베낌, 고치라는데 O/X 만 (GPT #852 사진 대조)
    qk = {'question_text': '수동태는 행위의 대상을 주어로 하는 동사의 형태이다.'}
    assert copied({'body': '(1) 수동태는 행위의 ____ 을 주어로 하는 동사의 형태이다.'}, qk)
    assert not copied({'body': '(1) 우리 반 친구들은 모두 그 영화를 좋아했다.'}, qk)
    assert '고치라고 하는데 고친 답 칸이 없음' in shape_problems({'inst': '바르면 O, 틀리면 X를 쓰고 틀리면 바르게 고치시오.', 'body': 'He are tall.', 'parts': [{'no': '', 'kind': 'ox', 'answer': 'X'}]})
    assert '고치라고 하는데 고친 답 칸이 없음' in shape_problems({'inst': '틀리면 X를 쓰고 바르게 고치시오.', 'body': 'He are tall.', 'parts': [{'no': '', 'kind': 'ox', 'answer': 'X', 'fix': 'are → is'}]}), 'fix 는 학생 칸이 아니에요'
    assert '고치라고 하는데 고친 답 칸이 없음' not in shape_problems({'inst': '틀리면 X를 쓰고 바르게 고치시오.', 'body': '(1) He are tall.', 'parts': [{'no': '(1)', 'kind': 'ox', 'answer': 'X'}, {'no': '(2)', 'kind': 'word', 'answer': 'is'}]})
    mixed = {'inst': '각 문장이 맞으면 O, 틀리면 X를 쓰고 틀린 부분을 바르게 고치시오.', 'body': '(1) Our dog like carrots.\n(2) (1)의 잘못된 동사를 고쳐 쓰기\n(3) Mia have two blue pens.', 'parts': [{'no': '(1)', 'kind': 'ox', 'answer': 'X'}, {'no': '(2)', 'kind': 'word', 'answer': 'likes'}, {'no': '(3)', 'kind': 'ox', 'answer': 'X', 'fix': 'have → has'}]}
    assert 'X 소문항 바로 뒤에 고친 답 칸이 없음' in shape_problems(mixed), 'GPT #852 재현: 마지막 X 에 고친 칸이 없음'
    mixed['parts'] = mixed['parts'][:2] + [{'no': '(3)', 'kind': 'ox', 'answer': 'O'}]
    assert not any('고친' in x for x in shape_problems(mixed)), 'O 는 고칠 칸이 없어도 돼요'
    for mark in ('×', '✕', 'Ｘ', 'x'):
        mixed['parts'][2] = {'no': '(3)', 'kind': 'ox', 'answer': mark}
        assert 'X 소문항 바로 뒤에 고친 답 칸이 없음' in shape_problems(mixed), mark
    mixed['parts'][2] = {'no': '(3)', 'kind': 'ox', 'answer': '○'}
    assert not any('고친' in x for x in shape_problems(mixed)), '○ 도 O'
    # 4차 짝 맞추기: 소문항 번호로, 빠지거나 개수가 다르면 그 소문항 다른 답은 빼요 (GPT #852 검수)
    two = {**r1, 'parts': [{'no': '(1)', 'kind': 'word', 'answer': 'a', 'accept': ['a1']}, {'no': '(2)', 'kind': 'word', 'answer': 'b', 'accept': ['b1', 'b2']}]}
    only2 = apply_accepts(two, {'parts': [{'k': 2, 'ok': [True, False]}]})
    assert only2['parts'][0]['accept'] == [] and only2['parts'][1]['accept'] == ['b1']
    assert apply_accepts(two, {'parts': [{'k': 2, 'ok': [True]}]})['parts'][1]['accept'] == [], '개수가 다르면 빼요'
    assert apply_accepts(two, {'parts': [{'k': 1, 'ok': [True]}, {'k': 1, 'ok': [True]}]})['parts'][0]['accept'] == [], '겹치면 빼요'
    assert accept_fp(two) != accept_fp({**two, 'body': 'changed'}), '문제 글이 바뀌면 다시 판정'
    # 시험 형식 (12/5 형님 기준: 천일문그래머 CHAPTER TEST 같은 학교 시험 모양만). 시험 200문항 번호는 사람 판정과 같아요
    def ex(inst, body, *parts):
        return exam_problems({'inst': inst, 'body': body, 'parts': [{'no': '', 'kind': k, 'answer': a} for k, a in parts]})
    five = '① He can swim, can\'t he?\n② Let\'s sit, shall we?\n③ You like it, don\'t you?\n④ Jane is coming, is she?\n⑤ It starts at seven, doesn\'t it?'
    assert ex('다음 문장 중 어법상 어색한 것을 고르시오.', five, ('choice', '④')) == [], '5지선다는 시험 모양'
    assert any('객관식 보기가 2개' in x for x in ex('어법상 옳은 문장을 고르시오.', '① Jake is taller than me.\n② Jake is tallest than me.', ('choice', '①'))), '35번 같은 두 문장 중 고르기'
    assert any('객관식 보기가 3개' in x for x in ex('that이 들어갈 위치를 고르시오.', 'The fact ① is ② Tom broke ③ the window.', ('choice', '②')))
    assert any('여럿' in x for x in ex('쓰임이 같은 문장을 모두 고르시오.', five, ('choice', '①, ③, ⑤'))), '모두 고르시오'
    assert ex('쓰임이 같은 문장을 두 개 고르시오.', five, ('choice', '①, ③')) == [], '두 개 고르시오는 숫자를 밝히면 괜찮아요'
    assert any('O/X' in x for x in ex('다음 문장이 어법상 옳으면 O, 틀리면 X를 쓰시오.', 'Feeling tired, he went to bed early.', ('ox', 'O'))), '25번 같은 O/X'
    assert any('O/X' in x for x in ex('옳으면 O, 틀리면 X를 쓰고 바르게 고치시오.', '(1) He are tall.\n(2) She is kind.', ('ox', 'X'), ('word', 'is'))), 'O/X 는 고쳐 쓰기가 붙어도 안 돼요 (원장님 12/5)'
    assert any('괄호 안 두 낱말' in x for x in ex('괄호 안에서 알맞은 것을 고르시오.', 'My mother washed all (her / herself) dishes.', ('word', 'her'))), '1번 같은 괄호 2지'
    assert any('괄호 안 두 낱말' in x for x in ex('알맞은 것을 골라 쓰시오.', '(1) He ran (quick / quickly).\n(2) It is (really / real) good.\n(3) She sings (good / well).', ('word', 'quickly'), ('word', 'really'), ('word', 'well'))), '소문항마다 2지'
    abc = 'Many people choose a (A) (known / knowing) restaurant. They said (B) (it / them) is good. We saw (C) (that / what) we wanted.'
    pairs = '\n① known - it - that\n② known - them - what\n③ knowing - it - what\n④ knowing - them - that\n⑤ known - it - what'
    assert ex('(A), (B), (C)의 각 네모 안에서 어법에 맞는 것끼리 짝지은 것을 고르시오.', abc + pairs, ('choice', '⑤')) == [], '글 속 (A)(B)(C) 세 곳 + ①~⑤ 짝짓기는 시험 모양'
    assert any('괄호 안 두 낱말' in x for x in ex('알맞은 것을 골라 쓰시오.', abc, ('word', 'known, them, what'))), '짝짓기 5지 없이 괄호 세 곳 고르기는 안 돼요 (GPT #855 3차)'
    assert any('괄호 안 두 낱말' in x for x in ex('알맞은 것을 고르시오.', '(A) Mina (is / are) ready. The children (has / have) time. We (do / does) the dishes.' + pairs, ('choice', '①'))), '(A)만 있고 (B)(C)가 없으면 안 돼요'
    assert any('같은 보기 번호' in x for x in ex('옳은 문장을 두 개 고르시오.', five, ('choice', '①,①'))), '정답 번호 중복 (GPT #855 3차)'
    assert ex('글의 빈칸 두 개에 들어갈 말을 알맞게 짝지은 것을 고르시오.', 'She ____(A) to school and ____(B) home.' + pairs, ('choice', '①')) == [], '빈칸 두 개 짝짓기는 하나 고르기 (GPT #855 3차)'
    assert any('글 속 지시 대상' in x for x in ex('밑줄 친 ⓐ와 ⓑ가 가리키는 사람을 글에서 찾아 쓰시오.', 'Tom is drawing <u>ⓐ himself</u>, and Ryan points at <u>ⓑ him</u>.', ('word', 'Tom'))), '26번 독해'
    assert any('문장 없이' in x for x in ex('다음 단어의 비교급과 최상급을 쓰시오.', 'tall – ____ – ____', ('word', 'taller, tallest'))), '43번 낱말 하나 변화'
    assert any('설명' in x or '용어' in x for x in ex('수동태에 관한 설명의 빈칸에 알맞은 말을 쓰시오.', '(1) 수동태는 행위의 ____ 을 주어로 하는 동사의 형태이다.\n(2) 수동태의 기본 형태: 주어 + ____ + 과거분사', ('word', '대상'), ('word', 'be동사'))), '117번 설명 빈칸'
    assert any('용어' in x for x in ex('밑줄 친 to부정사의 용법을 쓰시오.', 'Jenny was happy <u>to receive</u> a gift from her uncle.', ('word', '부사적 용법'))), '용법 이름 쓰기'
    assert not any('용어' in x for x in ex('다음 문장을 우리말로 옮기시오.', 'Please remember <u>to lock</u> the door when you leave.', ('word', '집을 나설 때 문을 잠글 것을 기억해 주세요.'))), '해석하기는 괜찮아요'
    assert any('기호' in x for x in ex('밑줄 친 when 의 쓰임을 [보기]에서 골라 기호를 쓰시오.', '[보기] ⓐ 의문사 ⓑ 접속사\n<u>When</u> does it open?', ('word', 'ⓐ'))), '보기 두 개짜리 기호 고르기'
    assert any('그대로 찾아' in x for x in ex('밑줄 친 to부정사가 꾸며 주는 말을 문장에서 찾아 쓰시오.', 'The bridge is dangerous <u>to cross</u>.', ('word', 'dangerous'))), '찾아 쓰기'
    assert ex('두 문장을 한 문장으로 바꿔 쓰시오.', 'This is the cake. My grandmother baked it.', ('sentence', 'This is the cake which my grandmother baked.')) == []
    assert ex('빈칸에 알맞은 말을 쓰시오.', 'Do you enjoy ____ in the sea? (swim)', ('word', 'swimming')) == [], '빈칸 때문에 문장이 끊겨 보이면 안 돼요'
    assert shape_problems({**ok, 'body': 'My brother are busy today.'}) == [], '고쳐 쓰기는 시험 모양'
    # GPT #855 검수
    assert ex('주어진 말을 알맞게 바꾸어 쓰시오.', 'Mia ____ yesterday. (run)', ('word', 'ran')) == [], '짧은 서답형 문장은 시험 모양'
    assert any('문장 없이' in x for x in ex('다음 단어의 과거형을 쓰시오.', 'run → ____', ('word', 'ran')))
    assert any('객관식 보기가 2개' in x for x in ex('어법상 옳은 문장을 고르시오.', '① Jake is taller than me.\n② Jake is tallest than me.', ('word', '①'))), 'kind=word 여도 ①② 두 문장 중 고르기'
    assert any('괄호 안 두 낱말' in x for x in ex('알맞은 것을 골라 쓰시오.', 'She (is / are) kind and he (has / have) a dog. They (do / does) well.', ('word', 'is, has, do'))), '(A)(B)(C) 표시 없는 괄호 세 개'
    assert ex('옳은 문장을 두 개 고르시오.', five, ('choice', '①, ③')) == []
    assert any('개수가 달라요' in x for x in ex('옳은 문장을 두 개 고르시오.', five, ('choice', '①, ②, ③')))
    # 판(REV)이 다른 결과는 쓰지 않아요
    assert rt._fresh({1: {'q1': {**r1, 'rev': REV - 1}}}, 1, it) is None and rt._fresh({1: {'q1': {**r1, 'rev': REV}}}, 1, it)
    # 2차는 새 문항 글자만 봐요 (사진, 1차 정답 없이)
    b2 = item_blocks(None, {**it, 'labels': []}, 2, first=r1)
    assert len(b2) == 1 and 'is' not in b2[0]['text'].replace(ok['body'], '') and ok['body'] in b2[0]['text']
    assert request_params(SONNET, 2, b2)['tools'][0]['name'] == gk.TOOL['name']
    # 밑줄 검사 (GPT #855)
    def sp(inst, body, *parts):
        return shape_problems({'inst': inst, 'body': body, 'parts': [{'no': '', 'kind': k, 'answer': a} for k, a in parts]})
    assert any('밑줄' in x for x in sp('밑줄 친 부분을 고치시오.', 'He <u>go</u> to school.', ('word', 'goes'))) is False
    assert any('밑줄' in x for x in sp('밑줄 친 부분을 고치시오.', 'He <u>go to school.', ('word', 'goes'))), '닫는 태그 없음'
    assert any('밑줄' in x for x in sp('밑줄 친 부분을 고치시오.', 'He <u></u> go to school.', ('word', 'goes'))), '빈 밑줄'
    five_u = '다음 중 밑줄 친 부분이 어법상 틀린 것은?\n① He <u>go</u> home.\n② She is kind.\n③ It is red.\n④ We are here.\n⑤ I am fine.'
    assert any('에만 밑줄' in x for x in sp('밑줄 친 부분이 어법상 틀린 것을 고르시오.', five_u, ('choice', '①'))), '한 보기만 밑줄'
    assert not any('밑줄' in x for x in sp('밑줄 친 부분이 어법상 틀린 것을 고르시오.', '① He <u>go</u> home.\n② She <u>is</u> kind.\n③ It <u>are</u> red.\n④ We <u>are</u> here.\n⑤ I <u>am</u> fine.', ('choice', '③')))
    # 돈 쓰기 전에 빼는 문항
    assert pre_skip({'stage': 'lesson_practice', 'format_ids': ['multiple_choice']}) and not pre_skip({'stage': 'chapter_test', 'format_ids': ['multiple_choice']}), '연습 단계는 지금 만들지 않아요 (원장님 12/5)'
    assert pre_skip({'stage': 'concept_note', 'question_text': '현재완료의 형태'}) and pre_skip({'format_ids': ['binary_choice']}) and pre_skip({'format_ids': ['true_false']})
    assert pre_skip({'instruction': '맞으면 O, 틀리면 X를 쓰시오.'}) and pre_skip({'instruction': '맞으면 O, 틀리면 X를 쓰고 바르게 고치시오.', 'format_ids': ['true_false']}), 'O/X 는 고쳐 쓰기가 붙어도 뺌'
    assert not pre_skip({'format_ids': ['multiple_choice']}), '보기가 5개인 객관식은 빼지 않아요 (GPT #855)'
    assert pre_skip({'stage': 'foundation_check', 'question_text': 'She ____ a student. (be) Tom and Ann ____ friends.'}), '연습 단계는 범위 밖'
    assert not pre_skip({'instruction': '옳으면 ①을, 아니면 ②~⑤에서 고르시오.', 'format_ids': ['multiple_choice']}), '옳으면 한 단어만으로 O/X 처리하지 않아요'
    assert pre_skip({'instruction': '밑줄 친 부분의 용법을 쓰시오. 용법을 쓰시오'})
    assert not pre_skip({'stage': 'chapter_test', 'format_ids': ['multiple_choice'], 'instruction': '다음 중 어법상 어색한 것을 고르시오.', 'review_flags': ['ocr_search_text_unverified']})
    # 시험 돌리기: 책 시험처럼 객관식 60%
    its = [{'id': f'x{i}', 'q': {'format_ids': ['multiple_choice' if i % 3 else 'fill_blank'], 'source_id': 'P01'}} for i in range(30)]
    s = pick_sample(its, 10)
    assert len(s) == 10 and sum(1 for x in s if x['q']['format_ids'][0] == 'fill_blank') == 4
    # 원장님 12/6: 5지선다·서술형만, 근접 중복 제거 (GPT #855 검수 사례)
    cnt = {'inst': '다음 중 옳은 문장은 몇 개인지 숫자로 쓰시오.', 'body': 'He is kind. She are tall. We is here.', 'parts': [{'no': '', 'kind': 'count', 'answer': '1'}]}
    assert any('개수만' in x for x in exam_problems(cnt)), 'kind=count 는 안 돼요'
    cnt2 = {**cnt, 'parts': [{'no': '', 'kind': 'word', 'answer': '1'}]}
    assert any('개수만' in x for x in exam_problems(cnt2)), 'kind=word 로 위장한 개수 쓰기'
    five = '① I am busy.\n② He are tall.\n③ We are kind.\n④ They are here.\n⑤ She is nice.'
    fake = {'inst': '어법상 틀린 것을 고르시오.', 'body': five, 'parts': [{'no': '', 'kind': 'word', 'answer': 'He are tall.'}]}
    assert any('정답이 보기 번호가 아님' in x for x in exam_problems(fake)), 'kind=word 로 표시된 ①~⑤'
    assert not any('정답이 보기 번호가 아님' in x for x in exam_problems({**fake, 'parts': [{'no': '', 'kind': 'choice', 'answer': '②'}]}))
    two = 'Mia wrote a letter. She was tired, but she kept writing.'
    qa = {'inst': '밑줄 친 ⓐ를 과거형으로 쓰시오.', 'body': two, 'parts': [{'no': '', 'kind': 'word', 'answer': 'wrote'}]}
    qb = {'inst': 'ⓑ를 현재 부정형으로 쓰시오.', 'body': two, 'parts': [{'no': '', 'kind': 'word', 'answer': 'is not'}]}
    gone, cand = dedupe([('a', qa), ('b', qb)])
    assert not gone and not cand, '같은 지문에 딸린 다른 질문·답은 지우지도, 후보로 쌓지도 않아요'
    gone, cand = dedupe([('a', qa), ('c', {**qa, 'body': two + ' '})])
    assert gone == {'c': 'a'}, '발문·답까지 같으면 제외'
    m1 = {'inst': '어법상 틀린 것을 고르시오.', 'body': five, 'parts': [{'no': '', 'kind': 'choice', 'answer': '②'}]}
    sh = '① He are tall.\n② I am busy.\n③ We are kind.\n④ They are here.\n⑤ She is nice.'
    assert dedupe([('m1', m1), ('m2', {**m1, 'body': sh, 'parts': [{'no': '', 'kind': 'choice', 'answer': '①'}]})])[0] == {'m2': 'm1'}, '보기 순서만 바뀐 같은 문제'
    kor1 = {'inst': '다음 중 어법상 옳은 문장을 고르시오.', 'body': five, 'parts': [{'no': '', 'kind': 'choice', 'answer': '①'}]}
    kor2 = {**kor1, 'inst': '다음 중 우리말과 뜻이 같은 문장을 고르시오.'}
    assert not dedupe([('k1', kor1), ('k2', kor2)])[0], '우리말 발문이 다르면 다른 문제'
    ua = {'inst': '밑줄 친 부분을 과거형으로 쓰시오.', 'body': 'He <u>writes</u> a letter. She <u>writes</u> a song.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'wrote'}]}
    ub = {**ua, 'body': 'He <u>writes</u> a letter. She writes a <u>song</u>.'}
    ub = {**ua, 'body': 'He writes a letter. She <u>writes</u> a song.'}
    assert not dedupe([('u1', ua), ('u2', ub)])[0], '밑줄 위치가 다르면 다른 문제'
    assert any('kind 가 choice' in x for x in exam_problems({'inst': '어법상 틀린 것을 고르시오.', 'body': five, 'parts': [{'no': '', 'kind': 'word', 'answer': '①'}]}))
    assert any('개수만' in x for x in exam_problems({'inst': '옳은 문장의 수를 숫자로 쓰시오.', 'body': 'He is kind. She are tall.', 'parts': [{'no': '', 'kind': 'word', 'answer': '1'}]}))
    lp = ' '.join(f'Word{i} runs.' for i in range(40))
    pa = {'inst': '밑줄 친 부분을 과거형으로 고쳐 쓰시오.', 'body': '<u>writes</u> ' + lp + ' He writes.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'wrote'}]}
    pb = {**pa, 'body': 'writes ' + lp + ' He <u>writes</u>.'}
    assert not dedupe([('p1', pa), ('p2', pb)])[0], '긴 지문에서 밑줄 위치가 다르면 다른 문제'
    assert _toks('I') == ['i'] and _toks('The WE') == ['the', 'we'], '대문자 낱말이 빠지면 안 돼요'
    same = [(f'y{i}', {'inst': f'질문 {i}번 알맞은 말을 쓰시오.', 'body': lp, 'parts': [{'no': '', 'kind': 'word', 'answer': f'a{i}'}]}) for i in range(300)]
    assert dedupe(same) == ({}, []), '같은 지문에 전부 다른 질문·답 300개는 후보도 없어요'
    sq = [(f'z{i}', {'inst': '빈칸에 알맞은 말을 쓰시오.', 'body': lp + ' ____', 'parts': [{'no': '', 'kind': 'word', 'answer': f'b{i}'}]}) for i in range(60)]
    g2, c2 = dedupe(sq, cap=20)
    assert not g2 and len(c2) == 20 and LAST_CAND_TOTAL == 1770, '발문이 같고 답이 다른 묶음: 자동 제외 0, 목록은 대표 쌍만, 전체 건수는 따로'
    big = [(f'x{i}', {'inst': '고르시오.', 'body': f'Word{i} alpha{i} beta{i} gamma{i} delta{i}.', 'parts': [{'no': '', 'kind': 'word', 'answer': f'w{i}'}]}) for i in range(300)]
    assert dedupe(big) == ({}, []), '전부 다른 문제는 그대로, 쌍 비교 없이'
    ex = lambda body, inst='밑줄 친 부분 중 어법상 틀린 것을 고르시오.': exam_problems({'inst': inst, 'body': body, 'parts': [{'no': '', 'kind': 'choice', 'answer': '③'}]})
    assert any('보기 글이 없음' in x for x in ex('He is kind.\n①\n②\n③\n④\n⑤')), '보기 글 없는 ①~⑤'
    assert any('두 번 나옴' in x for x in ex('He is kind.\n① a\n② b\n③ c\n⑤ d\n⑤ e')), '⑤ 두 줄'
    assert any('두 번 나옴' in x for x in ex('He ①<u>go</u> to ②<u>school</u> ③<u>and</u> ④<u>eat</u> ⑤<u>sleep</u> ⑤ <u>walks</u>.')), '지문 속 ⑤ 두 번'
    sub2 = lambda body, a: exam_problems({'inst': '알맞은 것을 고르시오.', 'body': body, 'parts': [{'no': '1', 'kind': 'choice', 'answer': a[0]}, {'no': '2', 'kind': 'choice', 'answer': a[1]}]})
    assert any('다섯 개가 아님' in x for x in sub2('(1) He ___ kind.\n① is\n② are\n(2) They ___ kind.\n③ is\n④ are\n⑤ am', '①③')), '소문항 2·3지'
    assert any('일부에 보기가 없음' in x for x in sub2('(1) He ___ kind.\n① is\n② are\n③ am\n④ be\n⑤ been\n(2) They ___ kind.', '①②')), '(2)에 보기 없음'
    mix = lambda body, ps: exam_problems({'inst': '물음에 답하시오.', 'body': body, 'parts': ps})
    five = '\n① is\n② are\n③ am\n④ be\n⑤ been'
    assert not mix('(1) He ___ kind.' + five + '\n(2) Mia ___ to school yesterday. (walk)', [{'no': '1', 'kind': 'choice', 'answer': '①'}, {'no': '2', 'kind': 'word', 'answer': 'walked'}]), '객관식+서답형 묶음은 정상'
    assert not mix('(1) Mia ___ to school yesterday. (walk)\n(2) He ___ kind.' + five, [{'no': '1', 'kind': 'word', 'answer': 'walked'}, {'no': '2', 'kind': 'choice', 'answer': '①'}]), '순서를 바꿔도 정상'
    assert any('일부에 보기가 없음' in x for x in mix('① 참고: 아래를 읽으시오.\n(1) He ___ kind.' + five + '\n(2) They ___ kind.', [{'no': '1', 'kind': 'choice', 'answer': '①'}, {'no': '2', 'kind': 'choice', 'answer': '②'}])), '도입부 ① 하나는 공통 보기가 아님'
    assert not sub2('[공통 보기] ① is ② are ③ am ④ be ⑤ been\n(1) He ___ kind.\n(2) They ___ kind.', '①②'), '공통 보기는 정상'
    assert not sub2('(1) He ___ kind.\n① is\n② are\n③ am\n④ be\n⑤ been\n(2) They ___ kind.\n[공통 보기] (1)의 보기에서 고르시오.', '①②'), '뒤에 표시된 공통 보기는 정상'
    assert not sub2('(1) He ___ kind.\n① is\n② are\n③ am\n④ be\n⑤ been\n(2) They ___ kind.\n① is\n② are\n③ am\n④ be\n⑤ been', '①②'), '소문항마다 5지는 정상'
    assert not exam_problems({'inst': '(A),(B)에 들어갈 말로 알맞은 것을 고르시오.', 'body': 'He (A) kind and they (B) tall.\n① is - are\n② are - is\n③ is - is\n④ am - are\n⑤ be - are', 'parts': [{'no': '', 'kind': 'choice', 'answer': '①'}]}), '(A)(B) 한 번 고르기는 정상'
    assert not ex('(1) He ①<u>go</u> ②<u>to</u> ③<u>a</u> ④<u>big</u> ⑤<u>school</u>.\n(2) She ①<u>is</u> ②<u>my</u> ③<u>best</u> ④<u>old</u> ⑤<u>friend</u>.'), '소문항마다 번호가 다시 시작하면 따로 셈'
    assert any('한 줄에 보기가 여럿' in x for x in ex('He is kind.\n① a ② b ③ c ④ d ⑤ e')), '한 줄 다섯 보기'
    assert any('일부에만 밑줄' in x for x in ex('He ①<u>go</u> to ②school ③<u>and</u> ④<u>eat</u> ⑤<u>sleep</u>.')), '①에만 밑줄 아님: 일부'
    assert any('한 줄에 보기가 여럿' in x for x in ex('He is kind.\n① a\n② b\n③ c\n④ d\n⑤ This phone is working. ⑤ Does this phone work?')), '같은 줄 ⑤ 반복'
    assert not ex('He ①<u>go</u> to ②<u>school</u> ③<u>and</u> ④<u>eat</u> ⑤<u>sleep</u>.'), '다섯 곳 밑줄은 정상'
    assert not ex('Pick one of the words today.\n① go\n② goes\n③ went\n④ going\n⑤ gone'), '정상 5지'
    assert pre_skip({'stage': '', 'format_ids': ['multiple_choice']}) and pre_skip({'stage': None}), '단계 없으면 뺌'
    assert not dedupe([('m1', m1), ('m3', {**m1, 'parts': [{'no': '', 'kind': 'choice', 'answer': '③'}]})])[0], '정답 보기가 다르면 다른 문제'
    # 끝맺음: 같은 문제는 drop, 개념별 개수표는 남은 것만 (원장님 12/6)
    rec = {'inst': '어법상 어색한 것을 고치시오.', 'body': 'My brother are busy today and he is tired now.', 'parts': [{'no': '', 'kind': 'word', 'answer': 'is'}]}
    mk = lambda i, cs, fm: {'id': i, 'q': {'concept_ids': cs, 'format_ids': fm}}
    ev = [mk('a', ['c1'], ['fill_blank']), mk('b', ['c1'], ['fill_blank']), mk('c', ['c2'], ['multiple_choice'])]
    ot = {k: ['ok', rec['inst'], rec['body'], [['', 'word', 'is', [], '']], '', ''] for k in ('a', 'b')}
    ot['c'] = ['ok', '고르시오.', 'Pick one of these words today. ① go ② goes', [['', 'choice', '②', [], '']], '', '']
    import tempfile, os
    tmp = os.path.join(tempfile.mkdtemp(), 'bal.json')  # 자체 검사는 실제 개수표를 덮지 않아요 (GPT #863)
    stt = {}
    tab = Retyper(lambda *a, **k: None)._tidy(ev, ot, stt, 0, path=tmp)
    assert ot['b'][0] == 'drop' and ot['a'][0] == 'ok' and ot['c'][0] == 'ok' and stt['dup'] == 1, '끝맺음에서 같은 문제만 뺌'
    assert tab == {'c1': [1, 0, 1], 'c2': [1, 1, 0]}, '개수표는 새 답 칸 기준'
    # 원본 객관식 → 새 서답형은 서답형으로 세요
    ot2 = {'c': ['ok', rec['inst'], rec['body'], [['', 'word', 'is', [], '']], '', '']}
    assert Retyper(lambda *a, **k: None)._tidy([mk('c', ['c2'], ['multiple_choice'])], ot2, {}, 0, path=tmp) == {'c2': [1, 0, 1]}, '원본 형태가 아니라 새 답 칸'
    # 허용답이나 개념이 다르면 자동으로 빼지 않고 후보로
    ot3 = {k: ['ok', rec['inst'], rec['body'], [['', 'word', 'is', acc, '']], '', ''] for k, acc in (('a', []), ('b', ["'s"]))}
    st3 = {}
    Retyper(lambda *a, **k: None)._tidy([mk('a', ['c1'], []), mk('b', ['c1'], [])], ot3, st3, 0, path=tmp)
    assert ot3['b'][0] == 'ok' and st3['dup'] == 0 and st3['dupc'] >= 1, '허용답이 다르면 후보로만'
    ot4 = {k: ['ok', rec['inst'], rec['body'], [['', 'word', 'is', [], '']], '', ''] for k in ('a', 'b')}
    st4 = {}
    t4 = Retyper(lambda *a, **k: None)._tidy([mk('a', ['c1'], []), mk('b', ['c3'], [])], ot4, st4, 0, path=tmp)
    assert ot4['b'][0] == 'ok' and st4['dup'] == 0 and set(t4) == {'c1', 'c3'}, '개념이 다르면 후보로만, 개념표에도 남음'
    st6 = {}
    ot6 = {k: ['ok', rec['inst'], rec['body'], [['', 'word', 'is', [], '']], '', ''] for k in ('a', 'b')}
    t6 = Retyper(lambda *a, **k: None)._tidy([mk('a', ['AL', 'BE'], []), mk('b', ['BE', 'AL'], [])], ot6, st6, 0, path=tmp)
    assert st6['dup'] == 0 and set(t6) == {'AL', 'BE'}, '첫 개념이 다르면 후보로만, 두 강 모두 표에 남음'
    rt0 = Retyper(lambda *a, **k: None)
    tmp2 = os.path.join(os.path.dirname(tmp), 'bal2.json')
    rt0._tidy([mk('a', ['c1'], [])], {'a': ot6['a']}, {}, 0)
    rt0._bal = (tmp2, rt0._bal[1])
    assert not os.path.exists(tmp2), '올리기 전에는 개수표를 저장하지 않음'
    rt0._save_bal()
    assert os.path.exists(tmp2), '올리기 성공 뒤 저장'
    t5 = Retyper(lambda *a, **k: None)._tidy([mk('a', [], []), mk('c', [''], [])], {'a': ot4['a'], 'c': ot['c']}, {}, 0, path=tmp)
    assert set(t5) == {'(개념 없음)'}, '빈 개념은 한 곳으로'

    return True
