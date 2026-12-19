"""Claude로 판서 강의 대본 만들기."""

import json
import re
import time

from . import claude, kinds
from .textutil import clean, split_passage, strip_heading, split_korean, resolve_range, fuzzy_fix, snap_words, level_text, clitic_cuts, occ_of

CHARS_PER_MIN = 330  # 한국어 강의 음성 1분에 읽는 글자 수 (속도 1.0 기준)

MARK_TYPES = ['under', 'box', 'arrow', 'circle', 'triangle', 'hl', 'note', 'slash']
COLORS = ['blue', 'red', 'green', 'orange', 'purple']
VIEWS = ['intro', 'summary', 'sentence', 'flow', 'memo', 'vocab', 'exam', 'review', 'question']  # question: 문제 상자 (1.7.0)
SAY_SYMBOLS = re.compile(r'[✕→↔=~/()\[\]①-⑩]+')  # 대본(목소리)에 넣지 않는 기호
# 변형 포인트 유형 (exam 상자 k). 다른 말이 오면 그대로 두되 10자까지
EXAM_KINDS = ['어법', '어휘', '빈칸', '순서', '문장 삽입', '무관한 문장', '주제', '제목', '요지', '요약문', '내용 일치', '지칭', '서술형']

TOOL = {
    'name': 'make_lecture',
    'description': '판서 강의의 문장 표시, 상자 내용, 연습지, 단계별 대본을 한 번에 제출한다.',
    'input_schema': {
        'type': 'object',
        'required': ['title', 'sentences', 'summary', 'flow', 'memo', 'vocab', 'words', 'exam', 'practice', 'steps'],
        'properties': {
            'title': {'type': 'string', 'description': '강의 제목. 선생님이 준 제목이 있으면 그대로 쓰고, 지어 달라고 하면 [강의 정보]의 제목 줄에 적힌 방법대로 짓는다 (지문 강의는 모의고사나 내신의 제목 고르기 문제에서 정답 보기가 될 영어 제목).'},
            'sentences': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['n', 'en', 'ko', 'chunks', 'marks'],
                    'properties': {
                        'n': {'type': 'integer'},
                        'en': {'type': 'string', 'description': '주어진 영어 원문 그대로'},
                        'heading': {'type': 'string', 'description': '원문 맨 앞에 소제목(제목)이 붙어 있으면 그 소제목 글자 그대로. 없으면 쓰지 않는다'},
                        'speaker': {'type': 'string', 'description': '대화문일 때만: 이 말을 한 사람 (주어진 그대로)'},
                        'q': {'type': 'string', 'description': '문제 풀이 강의일 때만: 이 문장이 풀이하는 문제 id (q1 …)'},
                        'ko': {'type': 'string', 'description': '자연스러운 우리말 해석 (소제목은 빼고)'},
                        'chunks': {
                            'type': 'array',
                            'description': '끊어 읽기(직독직해) 덩어리. 원문을 앞에서부터 읽는 차례대로 해석 덩어리로 나눈 것. en 을 차례로 이어 붙이면 원문 전체(소제목 빼고)가 된다. 짧은 문장은 2~4개, 긴 문장은 5~10개',
                            'items': {
                                'type': 'object',
                                'required': ['en', 'ko'],
                                'properties': {
                                    'en': {'type': 'string', 'description': '원문에서 그대로 복사한 덩어리 (철자, 쉼표까지 그대로)'},
                                    'ko': {'type': 'string', 'description': '그 덩어리의 우리말 뜻. 앞에서부터 읽어 내려가는 직독직해 말투 (예: 곰, 퓨마, 그리고 다른 야생 동물들은)'},
                                },
                            },
                        },
                        'marks': {
                            'type': 'array',
                            'items': {
                                'type': 'object',
                                'required': ['id', 'type', 'text'],
                                'properties': {
                                    'id': {'type': 'string', 'description': '문장번호+알파벳. 예: 3a'},
                                    'type': {'type': 'string', 'enum': MARK_TYPES},
                                    'text': {'type': 'string', 'description': '표시할 부분. 문장에서 그대로 복사한 부분 문자열'},
                                    'occ': {'type': 'integer', 'description': '같은 말이 여러 번 나올 때 몇 번째인지'},
                                    'on': {'type': 'string', 'enum': ['en', 'ko']},
                                    'at': {'type': 'string', 'description': '영어 문장의 under·box·circle 표시에 꼭 쓴다 (triangle 은 해석에 접속사가 따로 있을 때): 이 표시의 말에 해당하는 우리말을 ko 해석 문장에서 글자 그대로 복사한 이어진 토막 (조사·어미까지). 해당하는 우리말이 ko 에 따로 없으면 빈 문자열'},
                                    'label': {'type': 'string', 'description': '아래 이름표. S, V, O, 관계사절 등'},
                                    'note': {'type': 'string', 'description': '위쪽 손글씨 메모. 16자 이내'},
                                    'to': {'type': 'string', 'description': 'arrow 일 때 화살표가 가리키는 말'},
                                    'color': {'type': 'string', 'enum': COLORS},
                                },
                            },
                        },
                    },
                },
            },
            'summary': {
                'type': 'array',
                'items': {'type': 'object', 'required': ['id', 'k', 'v'], 'properties': {'id': {'type': 'string'}, 'k': {'type': 'string'}, 'v': {'type': 'string'}}},
            },
            'flow': {
                'type': 'array',
                'description': '글의 흐름 그림: 논리 전개 단계 3~5개',
                'items': {
                    'type': 'object',
                    'required': ['id', 'k', 'text'],
                    'properties': {
                        'id': {'type': 'string'},
                        'k': {'type': 'string', 'description': '단계 이름 (도입, 통념, 반박, 사례, 결론, 주제 등)'},
                        'text': {'type': 'string', 'description': '그 단계 내용. 한국어 30자 이내'},
                        'n': {'type': 'string', 'description': '해당 문장 번호 범위. 예: 1-2'},
                        'hot': {'type': 'boolean', 'description': '주제·결론 단계면 true'},
                    },
                },
            },
            'memo': {
                'type': 'array',
                'items': {'type': 'object', 'required': ['id', 'text'], 'properties': {'id': {'type': 'string'}, 'text': {'type': 'string'}, 'tone': {'type': 'string', 'enum': ['red', 'blue', 'green']}}},
            },
            'vocab': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['id', 'en', 'ko'],
                    'properties': {
                        'id': {'type': 'string'},
                        'en': {'type': 'string'},
                        'ko': {'type': 'string'},
                        'syn': {'type': 'array', 'items': {'type': 'string'}, 'description': '지문 속 뜻과 같은 유의어 0~3개 (영어). 바꿔 쓰기·어휘 문제로 나올 만한 것만'},
                        'ant': {'type': 'array', 'items': {'type': 'string'}, 'description': '반의어 0~2개 (영어). 없으면 비운다'},
                    },
                },
            },
            'words': {
                'type': 'array',
                'description': '단어 시험 노트: 이 지문에서 학생이 외워야 할 단어와 숙어 20~30개 (vocab 상자 단어 포함, 지문에 나온 차례대로)',
                'items': {
                    'type': 'object',
                    'required': ['en', 'ko'],
                    'properties': {
                        'en': {'type': 'string', 'description': '단어는 사전에 나오는 원형(formidable, symbolize), 숙어는 대표 꼴(blame A on B)'},
                        'ko': {'type': 'string', 'description': '지문 속 뜻. 한국어로 짧게 (뜻이 둘이면 쉼표로)'},
                        'syn': {'type': 'array', 'items': {'type': 'string'}, 'description': '지문 속 뜻과 같은 유의어 0~2개 (영어)'},
                        'ant': {'type': 'array', 'items': {'type': 'string'}, 'description': '반의어 0~2개 (영어). 없으면 비운다'},
                        'n': {'type': 'integer', 'description': '처음 나온 문장 번호'},
                    },
                },
            },
            'exam': {
                'type': 'array',
                'description': '변형 포인트: 이 지문이 내신 시험에서 어떻게 변형돼 나올지 4~6줄',
                'items': {
                    'type': 'object',
                    'required': ['id', 'k', 'text'],
                    'properties': {
                        'id': {'type': 'string'},
                        'k': {'type': 'string', 'description': '유형: ' + ', '.join(EXAM_KINDS)},
                        'text': {'type': 'string', 'description': '어디에서 무엇을 묻는지. 한국어 40자 이내'},
                        'n': {'type': 'string', 'description': '관련 문장 번호. 예: 10, 3-4'},
                    },
                },
            },
            'questions': {
                'type': 'array',
                'description': '문제 상자 (모의고사 풀이, 수능형 변형, 문법 문제 풀이 강의일 때만. 다른 강의는 빈 배열)',
                'items': {
                    'type': 'object',
                    'required': ['id', 'q', 'choices', 'answer'],
                    'properties': {
                        'id': {'type': 'string', 'description': 'q1, q2 …'},
                        'no': {'type': 'string', 'description': '문제 번호 (예: 31, 3)'},
                        'k': {'type': 'string', 'description': '유형이나 묻는 문법 (예: 빈칸, 주제, 관계대명사 what)'},
                        'q': {'type': 'string', 'description': '발문 그대로'},
                        'stem': {'type': 'string', 'description': '발문 아래 따로 있는 글 (빈칸 문장, 요약문, 주어진 문장 등). 없으면 비운다'},
                        'choices': {'type': 'array', 'items': {'type': 'string'}, 'description': '선택지를 1번부터 차례로 (번호 기호 빼고). 선택지가 없으면 빈 배열'},
                        'answer': {'type': 'string', 'description': '객관식이면 정답 번호(1~5), 서술형이면 정답 글'},
                        'why': {'type': 'string', 'description': '정답 근거 한 줄'},
                        'n': {'type': 'string', 'description': '근거 문장 번호 (예: 3, 5-6)'},
                    },
                },
            },
            'practice': {
                'type': 'object',
                'properties': {
                    'grammar': {'type': 'array', 'items': {'type': 'object', 'required': ['q', 'a'], 'properties': {'n': {'type': 'integer'}, 'q': {'type': 'string'}, 'a': {'type': 'string'}, 'why': {'type': 'string'}}}},
                    'blanks': {'type': 'array', 'items': {'type': 'object', 'required': ['q', 'a'], 'properties': {'n': {'type': 'integer'}, 'q': {'type': 'string'}, 'a': {'type': 'string'}}}},
                },
            },
            'steps': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['view', 'say'],
                    'properties': {
                        'view': {'type': 'string', 'enum': VIEWS},
                        'n': {'type': 'integer', 'description': 'sentence 단계일 때 문장 번호'},
                        'q': {'type': 'string', 'description': 'question 단계일 때 문제 id (q1 …)'},
                        'say': {'type': 'string', 'description': '이 단계에서 선생님이 말할 대본'},
                        'show': {'type': 'array', 'items': {'type': 'string'}, 'description': '이 단계에서 그릴 표시·상자 줄 id (설명 순서대로)'},
                        'focus': {'type': 'string', 'description': '긴 문장에서 화면을 맞출 표시 id (선택)'},
                    },
                },
            },
        },
    },
}

CALL_RULE = '''

[학생 이름 부르기]
- 강의 전체에서 3~4번, 집중이 필요한 순간에 say 안에 {호명} 을 쓴다. 예: "{호명}, 여기 진짜 중요해.", "자, {호명}! 이 동사 시제가 뭐였지?"
- {호명} 은 영상을 보는 학생의 이름("하준아")으로 바뀌어 들린다. 뒤에 아·야·님을 붙이지 말고 {호명} 그대로 쓰고, 바로 뒤에 쉼표나 느낌표를 둔다.
- intro(인사) 단계와 review(마무리) 단계에서는 쓰지 않는다. 한 단계에 한 번만.'''

TAG_RULE = '''

[목소리 감정 표시]
- 목소리에 생기를 주려고 say 안에 [excited], [curious], [surprised], [warmly], [playfully], [laughs], [whispers], [sighs] 중에서 골라 강의 전체에 5~8번만 넣는다. 대괄호와 영어 단어 그대로 쓴다.
- 예: "[excited] 자, 이게 이 지문의 핵심이야!", "[whispers] 여기 시험에 꼭 나와." 감정 표시는 화면에 보이지 않고 목소리에만 들어간다.'''

TONES = {
    'banmal': '반말 강의체. "자, 보자.", "~거야", "~지?", "~거든" 처럼 친근하지만 핵심은 단호하게. 존댓말과 섞지 않는다 (첫 인사만 "안녕하세요, ○○입니다.").',
    'jondaet': '존댓말 강의체. "~입니다", "~예요", "~거든요" 처럼 정중하고 차분하게.',
    'banjon': ('반존대 강의체. 설명은 "~해요", "~죠?", "~거든요" 같은 부드러운 존댓말을 바탕으로 하고, 학생에게 묻거나 맞장구치거나 '
               '힘줄 때는 "자, 봐 봐.", "이게 뭐야? 동사지!", "그렇지!", "여기 진짜 중요해." 같은 반말을 자연스럽게 섞는다. '
               '한 단계 안에서 존댓말 문장이 더 많게 하고, 딱딱한 "~입니다·~습니다"는 첫 인사 말고는 쓰지 않는다. 첫 인사는 "안녕하세요, ○○입니다."'),
}
FOCUS = {
    'balanced': '문장마다 끊어 읽기 해석으로 뜻을 확실히 이해시키면서, 그 해석이 나오는 문법을 풀어서 설명한다. 어법, 어휘, 글의 흐름도 함께 짚는다',
    'grammar': '어법·구문 분석을 가장 자세히 (내신 어법 문제 대비). 문장 해석도 빠뜨리지 않는다',
    'reading': '글의 흐름, 주제·요지, 논리 전개를 가장 자세히 (독해·수능 대비). 문장 해석과 문법 풀이도 빠뜨리지 않는다',
    'vocab': '핵심 어휘와 숙어, 유의어·반의어를 가장 자세히. 문장 해석도 빠뜨리지 않는다',
}

# 단어 상자와 변형 포인트 상자 예시 (형식만 참고)
EXAMPLE_BOXES = {
    'vocab': [
        {'id': 'v1', 'en': 'formidable', 'ko': '가공할 만한, 무시무시한', 'syn': ['fearsome', 'intimidating'], 'ant': ['harmless']},
        {'id': 'v2', 'en': 'subsequent', 'ko': '그 이후의', 'syn': ['following', 'later'], 'ant': ['previous']},
        {'id': 'v3', 'en': 'blame A on B', 'ko': 'A를 B 탓으로 돌리다'},
    ],
    'words': [
        {'en': 'formidable', 'ko': '가공할 만한, 무시무시한', 'syn': ['fearsome'], 'ant': ['harmless'], 'n': 2},
        {'en': 'presence', 'ko': '존재(감)', 'n': 2},
        {'en': 'blame A on B', 'ko': 'A를 B 탓으로 돌리다', 'n': 5},
        {'en': 'subsequent', 'ko': '그 이후의', 'syn': ['following'], 'ant': ['previous'], 'n': 5},
        {'en': 'investigation', 'ko': '조사', 'n': 5},
    ],
    'exam': [
        {'id': 'ex1', 'k': '어법', 'text': '5번 dead: 보어 자리라 died로 바꾸면 틀림', 'n': '5'},
        {'id': 'ex2', 'k': '어휘', 'text': '2번 formidable을 harmless로 바꿔 문맥상 틀린 낱말', 'n': '2'},
        {'id': 'ex3', 'k': '빈칸', 'text': '결론 문장의 핵심어 otherwise 빈칸', 'n': '5'},
        {'id': 'ex4', 'k': '순서', 'text': '사례 시작 In Oregon\'s forests 앞뒤로 (A)(B)(C) 나누기', 'n': '5-7'},
    ],
    'steps': [
        {'view': 'vocab', 'say': '이제 단어 정리하자. formidable, 무시무시한. 비슷한 말로 fearsome, 반대말은 harmless. 어휘 문제에서 이 둘을 바꿔 놓는 경우가 많으니까 같이 외워 둬. subsequent는 그 이후의, 반대말은 previous야.', 'show': ['v1', 'v2', 'v3']},
        {'view': 'exam', 'say': '마지막으로 이 지문이 시험에 어떻게 나올지 보자. 어법은 5번 문장 dead. 보어 자리라서 died로 바꾸면 틀려. 어휘 문제는 formidable을 harmless로 바꿔 놓을 수 있어. 빈칸은 결론의 otherwise, 순서 문제는 사례가 시작되는 곳에서 끊길 거야.', 'show': ['ex1', 'ex2', 'ex3', 'ex4']},
    ],
}

EXAMPLE = {
    'sentences': [
        {
            'n': 2,
            'en': 'Bears, cougars, and other wild animals sometimes remind us of their formidable presence.',
            'ko': '곰, 퓨마, 그리고 다른 야생 동물들은 때때로 우리에게 그들의 가공할 만한 존재감을 상기시킨다.',
            'chunks': [
                {'en': 'Bears, cougars, and other wild animals', 'ko': '곰, 퓨마, 그리고 다른 야생 동물들은'},
                {'en': 'sometimes', 'ko': '때때로'},
                {'en': 'remind us', 'ko': '우리에게 상기시킨다'},
                {'en': 'of their formidable presence.', 'ko': '그들의 가공할 만한 존재감을'},
            ],
            'marks': [
                {'id': '2a', 'type': 'under', 'text': 'Bears, cougars, and other wild animals', 'label': 'S', 'at': '곰, 퓨마, 그리고 다른 야생 동물들은'},
                {'id': '2g', 'type': 'box', 'text': 'sometimes', 'label': '부사', 'at': '때때로'},
                {'id': '2b', 'type': 'under', 'text': 'remind', 'label': 'V', 'note': 'remind A of B', 'at': '상기시킨다'},
                {'id': '2c', 'type': 'under', 'text': 'us', 'label': 'O', 'at': '우리에게'},
                {'id': '2d', 'type': 'box', 'text': 'of their formidable presence', 'label': '전치사구', 'at': '그들의 가공할 만한 존재감을'},
                {'id': '2e', 'type': 'note', 'text': 'formidable', 'note': '=fearsome'},
                {'id': '2f', 'type': 'box', 'on': 'ko', 'text': '가공할 만한', 'color': 'red'},
            ],
        },
        {
            'n': 5,
            'en': "In Oregon's forests in 1995, a man was found dead, initially blamed on a cougar, but subsequent investigation revealed otherwise.",
            'ko': '1995년 오리건주의 숲에서 한 남자가 죽은 채로 발견되었다. 그리고 처음에는 퓨마의 탓으로 여겨졌다, 하지만 이후의 조사는 그렇지 않다는 것을 밝혀냈다.',
            'chunks': [
                {'en': "In Oregon's forests in 1995,", 'ko': '1995년 오리건주의 숲에서'},
                {'en': 'a man', 'ko': '한 남자가'},
                {'en': 'was found dead,', 'ko': '죽은 채로 발견되었다'},
                {'en': 'initially blamed on a cougar,', 'ko': '그리고 처음에는 퓨마 탓으로 여겨졌다'},
                {'en': 'but subsequent investigation', 'ko': '하지만 이후의 조사는'},
                {'en': 'revealed otherwise.', 'ko': '그렇지 않다는 것을 밝혀냈다'},
            ],
            'marks': [
                {'id': '5a', 'type': 'box', 'text': "In Oregon's forests in 1995", 'label': '문두 부사구', 'at': '1995년 오리건주의 숲에서'},
                {'id': '5b', 'type': 'under', 'text': 'a man', 'label': 'S', 'at': '한 남자가'},
                {'id': '5c', 'type': 'under', 'text': 'was found', 'label': 'V', 'note': '수동태', 'at': '발견되었다'},
                {'id': '5d', 'type': 'under', 'text': 'dead', 'label': 'C', 'note': 'died ✕', 'at': '죽은 채로'},
                {'id': '5k', 'type': 'box', 'text': 'initially', 'label': '부사', 'at': '처음에는'},
                {'id': '5e', 'type': 'under', 'text': 'blamed', 'label': "V'", 'note': '그리고 ~', 'at': '여겨졌다'},
                {'id': '5j', 'type': 'box', 'text': 'on a cougar', 'label': '전치사구', 'note': 'blame A on B', 'at': '퓨마의 탓으로'},
                {'id': '5f', 'type': 'triangle', 'text': 'but', 'at': '하지만'},
                {'id': '5g', 'type': 'under', 'text': 'subsequent investigation', 'label': 'S', 'at': '이후의 조사는'},
                {'id': '5h', 'type': 'under', 'text': 'revealed', 'label': 'V', 'at': '밝혀냈다'},
                {'id': '5i', 'type': 'under', 'text': 'otherwise', 'label': 'O', 'note': '그렇지 않다는 것', 'at': '그렇지 않다는 것을'},
            ],
        },
        {
            'n': 7,
            'en': "Why do people fail to keep their New Year's resolutions?",
            'ko': '왜 사람들은 새해 결심을 지키지 못할까?',
            'chunks': [
                {'en': 'Why', 'ko': '왜'},
                {'en': 'do people', 'ko': '사람들은'},
                {'en': 'fail', 'ko': '실패할까'},
                {'en': "to keep their New Year's resolutions?", 'ko': '자기 새해 결심을 지키는 것에'},
            ],
            'marks': [
                {'id': '7a', 'type': 'box', 'text': 'Why', 'label': '의문사', 'at': '왜'},
                {'id': '7b', 'type': 'under', 'text': 'do people', 'label': 'S', 'note': '은/는', 'at': '사람들은'},
                {'id': '7c', 'type': 'under', 'text': 'fail', 'label': 'V', 'note': '~까?', 'at': '못할까'},
                {'id': '7d', 'type': 'box', 'text': "to keep their New Year's resolutions", 'label': 'to부정사 O', 'at': '새해 결심을 지키지'},
            ],
        },
        {
            'n': 8,
            'en': 'For example, people who catch the flu will also search online about their symptoms and visit clinics more often.',
            'ko': '예를 들어, 독감에 걸린 사람들은 또한 온라인으로 자기 증상을 검색할 것이다, 그리고 병원을 더 자주 찾을 것이다.',
            'chunks': [
                {'en': 'For example,', 'ko': '예를 들어'},
                {'en': 'people', 'ko': '사람들은'},
                {'en': 'who catch the flu', 'ko': '독감에 걸린'},
                {'en': 'will also search', 'ko': '또한 검색할 것이다'},
                {'en': 'online about their symptoms', 'ko': '온라인으로 자기 증상에 대해'},
                {'en': 'and visit clinics', 'ko': '그리고 병원을 찾을 것이다'},
                {'en': 'more often.', 'ko': '더 자주'},
            ],
            'marks': [
                {'id': '8a', 'type': 'box', 'text': 'For example', 'label': '문두 부사구', 'at': '예를 들어'},
                {'id': '8b', 'type': 'under', 'text': 'people', 'label': 'S', 'at': '사람들은'},
                {'id': '8c', 'type': 'box', 'text': 'who catch the flu', 'label': '관계사절', 'at': '독감에 걸린'},
                {'id': '8e', 'type': 'under', 'text': 'will also search', 'label': 'V', 'at': '검색할 것이다'},
                {'id': '8f', 'type': 'box', 'text': 'online about their symptoms', 'label': '수식어', 'at': '온라인으로 자기 증상을'},
                {'id': '8g', 'type': 'triangle', 'text': 'and', 'note': '병렬', 'at': '그리고'},
                {'id': '8h', 'type': 'under', 'text': 'visit', 'label': 'V', 'at': '찾을 것이다'},
                {'id': '8i', 'type': 'under', 'text': 'clinics', 'label': 'O', 'at': '병원을'},
                {'id': '8j', 'type': 'box', 'text': 'more often', 'label': '수식어', 'at': '더 자주'},
            ],
        },
        {
            'n': 9,
            'en': 'There is a strange beauty in the eyes of a wild cat.',
            'ko': '야생 고양이의 눈 속에는 묘한 아름다움이 있다.',
            'chunks': [
                {'en': 'There is', 'ko': '있다'},
                {'en': 'a strange beauty', 'ko': '묘한 아름다움이'},
                {'en': 'in the eyes of a wild cat.', 'ko': '야생 고양이의 눈 속에'},
            ],
            'marks': [
                {'id': '9a', 'type': 'box', 'text': 'There', 'label': '유도부사', 'at': ''},
                {'id': '9b', 'type': 'under', 'text': 'is', 'label': 'V', 'at': '있다'},
                {'id': '9c', 'type': 'under', 'text': 'a strange beauty', 'label': 'S', 'at': '묘한 아름다움이'},
                {'id': '9d', 'type': 'box', 'text': 'in the eyes of a wild cat', 'label': '수식어', 'at': '야생 고양이의 눈 속에는'},
            ],
        },
        {
            'n': 10,
            'en': 'The animals or objects are not just decorations.',
            'ko': '그 동물이나 사물들은 그저 장식이 아니다.',
            'chunks': [
                {'en': 'The animals or objects', 'ko': '그 동물이나 사물들은'},
                {'en': 'are not just decorations.', 'ko': '그저 장식이 아니다'},
            ],
            'marks': [
                {'id': '10a', 'type': 'under', 'text': 'The animals or objects', 'label': 'S', 'at': '그 동물이나 사물들은'},
                {'id': '10b', 'type': 'under', 'text': 'are', 'label': 'V', 'at': '아니다'},
                {'id': '10c', 'type': 'under', 'text': 'decorations', 'label': 'C', 'at': '장식이'},
            ],
        },
    ],
    'steps': [
        {'view': 'sentence', 'n': 2, 'say': '자, 두 번째 문장. 끊어서 읽어 보자. Bears, cougars, and other wild animals, 곰, 퓨마, 그리고 다른 야생 동물들은. 여기까지가 통째로 주어야. sometimes, 때때로. 동사를 꾸며 주는 말이라 괄호. remind us, 우리에게 상기시킨다. of their formidable presence, 그들의 무시무시한 존재감을. remind 뒤에 사람이 오고 of가 오면 그 사람에게 of 뒤의 것을 떠올리게 한다는 짝이야. 이어서 읽으면, 곰, 퓨마, 그리고 다른 야생 동물들은 때때로 우리에게 그들의 무시무시한 존재감을 상기시킨다. 즉, 야생 동물들이 가끔 자기가 얼마나 무서운지 보여 준다는 말이야.', 'show': ['2a', '2g', '2b', '2c', '2d']},
        {'view': 'sentence', 'n': 5, 'say': '{호명}, 여기 진짜 시험에 잘 나와. In Oregon\'s forests in 1995, 1995년 오리건주의 숲에서. 때와 장소를 알려 주는 말이라 괄호 치고 넘어가자. a man, 한 남자가. was found dead, 죽은 채로 발견되었다. dead는 남자의 상태를 설명해 줘서 죽은 채로라고 해석해. 그래서 died로 바꾸면 틀려.', 'show': ['5a', '5b', '5c', '5d']},
        {'view': 'sentence', 'n': 5, 'say': '다음 initially blamed on a cougar. 쉼표 뒤에 주어 없이 blamed가 바로 왔지? 앞 문장에 이어서 그리고를 붙여 동사처럼 읽어. 그리고 처음에는 퓨마 탓으로 여겨졌다. blame A on B는 A를 B 탓으로 돌리다. but subsequent investigation revealed otherwise, 하지만 이후의 조사는 그렇지 않다는 것을 밝혀냈다. 이어 읽으면, 1995년 오리건주의 숲에서 한 남자가 죽은 채로 발견되었고, 처음에는 퓨마 탓으로 여겨졌지만 이후의 조사는 그렇지 않다는 것을 밝혀냈다. 즉, 퓨마가 범인이 아니었다는 거야.', 'show': ['5k', '5e', '5j', '5f', '5g', '5h', '5i']},
        {'view': 'sentence', 'n': 7, 'say': '이번엔 묻는 문장이야. Why, 왜. 묻는 말은 괄호부터 치자. do people, 사람들은. 앞에 나온 do는 주어 people이랑 같이 밑줄 쳐. 주어에는 은이나 는을 붙여 읽어. fail, 실패할까? 주어 다음 말에는 까를 붙여 읽으면 자연스러워. to keep their New Year\'s resolutions, 새해 결심을 지키는 것에. 이어 읽으면, 왜 사람들은 새해 결심을 지키지 못할까? 즉, 작심삼일이 되는 까닭을 묻는 거야.', 'show': ['7a', '7b', '7c', '7d']},
        {'view': 'sentence', 'n': 8, 'say': 'For example, 예를 들어. 앞 내용의 예를 드는 말이라 통째로 괄호. people, 사람들은. 그런데 어떤 사람들? who catch the flu, 독감에 걸린. who부터 flu까지가 바로 앞의 people을 꾸며 줘. 그래서 독감에 걸린 사람들이라고 명사 앞으로 붙여 해석해. 주어가 이렇게 길 때는 동사가 어디서 시작하는지 찾는 게 중요해.', 'show': ['8a', '8b', '8c']},
        {'view': 'sentence', 'n': 8, 'say': 'will also search, 또한 검색할 것이다. 조동사 will이랑 사이에 낀 also까지 한 동그라미. online about their symptoms, 온라인으로 자기 증상에 대해. and visit clinics, 그리고 병원을 찾을 것이다. and 뒤에 주어 없이 visit이 바로 오지? 검색하는 것도 병원 가는 것도 독감에 걸린 사람들이 하는 일이야. 그래서 and에 세모. more often, 더 자주. 이어 읽으면, 예를 들어 독감에 걸린 사람들은 온라인으로 자기 증상을 검색하고 병원을 더 자주 찾을 것이다. 즉, 앞 문장의 예시로 아픈 사람들의 행동을 보여 주는 거야.', 'show': ['8e', '8f', '8g', '8h', '8i', '8j']},
        {'view': 'sentence', 'n': 9, 'say': 'There is로 시작하지? 이 there는 거기라는 뜻이 아니야. 문장 앞에서 무엇이 있다는 말을 이끌어 주는 말이라 괄호를 쳐. 진짜 주어는 동사 is 뒤에 와. a strange beauty, 묘한 아름다움이. in the eyes of a wild cat, 야생 고양이의 눈 속에. of a wild cat은 앞의 the eyes에 붙어서 야생 고양이의 눈이 되니까 따로 떼지 말고 한 덩어리로 묶어. 이어 읽으면, 야생 고양이의 눈 속에는 묘한 아름다움이 있다. 즉, 무서운 동물이지만 눈은 아름답다는 거지.', 'show': ['9a', '9b', '9c', '9d']},
        {'view': 'sentence', 'n': 10, 'say': 'The animals or objects, 그 동물이나 사물들은. are not just decorations, 그저 장식이 아니다. 동사 are부터 decorations까지 한 동그라미로 묶자. not just는 그저 무엇인 것은 아니라는 뜻이라 따로 괄호 치지 않고 동사, 보어와 함께 그저 장식이 아니다로 한 번에 해석해. 즉, 그림 속 동물과 물건에는 뜻이 숨어 있다는 말이야. 다음 문장에서 그 뜻이 나오겠지?', 'show': ['10a', '10b', '10c']},
    ],
}


# 제목을 지어 달라고 할 때 (1.6.3): 모의고사나 내신의 '제목 고르기' 정답 보기처럼 쓴 영어 제목
AUTO_TITLE = ("(지어 주세요: 이 지문이 모의고사나 내신의 '제목 고르기' 문제로 나오면 정답 보기가 될 영어 제목. "
              "지문의 주제와 요지를 정확히 담고, 4~10단어로 주요 단어의 첫 글자는 대문자로 쓴다. 지문에 나온 말을 그대로 옮기기보다 시험 보기처럼 바꿔 말한다. "
              "예: Why Wild Animals Are Not Always to Blame, The Hidden Cost of Free Apps)")
# 문법과 대화문 강의는 한국어로 무엇을 배우는지 바로 보이게 지어요
AUTO_TITLE_KIND = {
    'gr_concept': '(지어 주세요: 이 자료가 가르치는 문법 이름을 한국어로 짧게. 예: 관계대명사 what, 현재완료 진행형, to부정사의 형용사적 쓰임)',
    'gr_problems': "(지어 주세요: 문제들이 묻는 문법 이름을 한국어로 짧게 쓰고 끝에 '문제 풀이'를 붙인다. 예: 관계대명사 what 문제 풀이)",
    'ms_dialogue': '(지어 주세요: 이 대화의 의사소통 기능을 한국어로 짧게. 예: 길 묻고 답하기, 제안하고 답하기)',
}


# 고1~고3 강의: 내신과 모의고사 대비 (1.6.1). 학년이 고등학교면 build_prompt 가 [문장 설명] 다음에 넣어요
HS_EXAM = """
[고등학교 강의 — 내신과 모의고사 대비]
- 이 강의는 고등학생의 학교 내신 시험과 전국연합 모의고사(수능형) 대비 강의다. 문장마다 해석과 문법 설명 위에 시험 점수로 이어지는 설명을 더한다.
- 문장을 설명하면서 시험에 나올 곳을 그 자리에서 짚는다.
  · 어법: 밑줄 어법이나 네모 어법으로 나올 자리(수일치, 능동과 수동, 관계사 what과 that, 분사, to부정사와 동명사, 병렬, 대명사, 도치)를 "여기 시험에 나와."처럼 짚고, 왜 맞는지와 어떻게 바꿔서 틀린 보기로 내는지 말한다. 그 표시에는 note 로 어법 포인트를 단다.
  · 어휘: 문맥상 반대말로 바꿔 내는 낱말(문맥상 틀린 낱말 찾기)과 유의어 바꿔 쓰기를 짚는다.
  · 서술형: 주제문이나 구문이 좋은 문장은 영작, 배열, 요약문 완성으로 나오기 좋다고 짚고 핵심 구문을 정리해 준다.
  · 모의고사 유형의 단서: 주제문과 요지, 빈칸 추론의 근거가 되는 말, 연결어(However, Therefore, For example)가 바꾸는 흐름, 대명사와 지시어가 가리키는 것, 글의 순서와 문장 삽입을 푸는 단서(지시어, 연결어, 관사 a와 the)를 해석하면서 짚는다.
- memo 상자에는 "어법 포인트"와 "서술형 포인트"를 꼭 넣는다.
- exam(변형 포인트) 상자는 5~6줄로 채우고, 빈칸, 순서, 문장 삽입, 요약문 같은 모의고사 유형을 한 줄 이상 넣는다.
- exam 단계는 2~3단계로 늘린다. 이 지문이 나올 유형마다 어느 문장이 답의 근거인지, 학생이 자주 빠지는 함정이 무엇인지 차례로 정리한다.
- vocab 은 내신과 모의고사에 나오는 수준의 단어로 고르고, words(단어 시험 노트)에는 내신에 나올 단어, 숙어, 구문(remind A of B 같은 짝)을 먼저 넣는다.
- 시간은 문장 설명 60~65%, 시험 정리(memo, exam) 20% 안팎으로 나눈다. 문장 해석은 줄이지 않는다.
"""


# 선생님 풀이 기준 (1.8.0, 설정 → 판서 스타일 → 모의고사 풀이 기준): 문제를 푸는 강의에서 유형마다 이 순서로 풀어요
SOLVE_KINDS = ('hs_mock', 'hs_variant')

# 참고 풀이 (1.8.0): 선생님이 준 해설. 풀이 순서와 근거만 따르고 문장과 끊어 읽기는 따르지 않아요
REF_BLOCK = """

[참고 풀이 — 선생님이 준 해설 자료]
{ref}
(이 해설은 풀이 순서와 근거를 정하는 데만 쓴다.
- 정답 근거가 되는 문장과 단서, 답을 좁혀 가는 순서, 오답 선지가 틀린 까닭을 이 해설과 같게 잡는다. 해설의 정답과 선생님이 준 정답이 다르면 선생님이 준 정답을 따른다.
- 해설의 문장을 그대로 옮기지 않는다. 같은 내용을 학생에게 말하듯 쉬운 말로 새로 쓴다.
- 해설에 있는 끊어 읽기, 직독직해, 구문 표시, 해석 방식은 따르지 않는다. 끊어 읽기(slash, chunks)와 판서 표시, 해석은 판서 규칙과 설명 방식만 따른다.)"""

# 선생님 설명 (1.8.0): 선생님이 녹음한 풀이를 받아 적은 글. 대본의 뼈대가 돼요
EXPLAIN_BLOCK = """

[선생님 설명 — 선생님이 직접 녹음한 풀이를 받아 적은 글]
{text}
(이 설명이 대본의 뼈대다.
- 선생님이 설명한 순서, 정답 근거, 단서, 예시, 강조한 곳을 그대로 따라 대본(say)을 쓴다. 선생님이 쓴 비유와 표현, 말버릇을 살린다.
- 받아 적은 글이라 잘못 들은 글자, 음, 어 같은 군말, 같은 말 되풀이가 있다. 뜻을 살려 매끄럽게 다듬고, 한글 소리로 적힌 영어 낱말은 지문의 영어 철자로 바로잡는다.
- 선생님 설명이 다루지 않은 문장과 부분은 판서 규칙과 설명 방식대로 짧게 채운다. 선생님 설명과 다른 풀이나 다른 정답을 새로 만들지 않는다.
- 참고 풀이나 풀이 기준과 다르면 선생님 설명을 따른다.
- 끊어 읽기(slash, chunks)와 판서 표시는 판서 규칙을 따른다. 설명 속 끊어 읽기와 판서 규칙이 다르면 판서 규칙이 먼저다.)"""


def build_prompt(job, academy, style=None, expressive=False, pairs=None, speakers=None, solve=None):
    opts = job.get('options') or {}
    call_names = opts.get('call_names', True) is not False
    minutes = int(opts.get('minutes') or 15)
    chars = minutes * CHARS_PER_MIN
    tone = TONES.get(opts.get('tone'), TONES['banmal'])
    level = level_text(opts)
    # 강의 종류 (1.7.0): 고른 종류의 지시문과 흐름. 고르지 않은 예전 강의는 고등학교면 내신과 모의고사 대비
    kind = kinds.kind_of(opts)
    free = kind in kinds.FREE
    if kind:
        hs_block = kinds.BLOCK[kind] + (kinds.QUESTION_RULE if kind in kinds.QUESTIONS else '') + kinds.FLOW.get(kind, '')
    else:
        hs_block = HS_EXAM if level.startswith('고등학교') else ''
    intro_line = kinds.INTRO.get(kind, '영어 지문 하나로 약 {minutes}분짜리 판서 강의를 만든다.').format(minutes=minutes)
    screen_line = kinds.SCREEN.get(kind, '- 화면에는 지문 문장이 번호와 함께 영어 원문(위)과 해석(아래)으로 적혀 있고, 선생님이 설명하면서 문장 위에 표시(marks)를 그린다.')
    sent_rules = kinds.SENTENCES.get(kind) or """[문장]
- sentences 는 주어진 번호와 영어 원문을 한 글자도 바꾸지 않고 그대로 쓴다. 문장을 합치거나 나누지 않는다. ko 에는 자연스러운 우리말 해석을 쓴다. 선생님이 준 해석이 있으면 그 해석을 그대로 쓴다.
- chunks 는 끊어 읽기(직독직해) 덩어리다. 원문을 앞에서부터 읽는 차례대로, 주어 덩어리, 동사 덩어리(2형식이면 동사와 보어를 한 덩어리로), 목적어, 꾸며 주는 말 덩어리처럼 해석 단위로 나눈다. en 을 차례로 이어 붙이면 원문 전체가 되게 빠짐없이 나누고, ko 는 그 덩어리만의 뜻을 앞에서부터 읽어 내려가는 말투로 쓴다. 이 덩어리는 해석 시험 노트와 영작 노트(덩어리 섞어 배열하기)에도 쓰인다.
- words 는 단어 시험 노트에 쓴다. 지문에서 학생이 외워야 할 단어와 숙어 20~30개(vocab 상자 단어 포함)를 지문에 나온 차례대로. 너무 쉬운 단어(the, have, people 등)는 빼고, 학생 수준에 맞게 고른다.
- 소제목(제목)은 문장이 아니다. 문장 목록에 "(소제목: …)"으로 따로 적힌 것에는 표시를 달지 않는다. 어떤 문장의 원문 맨 앞에 소제목이 붙어 있으면(줄바꿈이나 띄어쓰기 없이 붙어 있어도, 예: "The Hidden Cost of Free AppsMany people believe …") 그 문장의 heading 에 소제목 글자를 원문 그대로 적는다. 소제목에는 표시(marks)를 달지 않고 ko 해석에도 넣지 않는다. 화면에서는 소제목이 그 문장 위로 따로 올라간다."""
    focus = FOCUS.get(opts.get('focus'), FOCUS['balanced'])
    st = style or {}
    verb_desc = '동그라미' if st.get('verb_mark', 'circle') == 'circle' else '밑줄'
    box_desc = {'box': '둥근 박스', 'paren2': '구는 괄호 ( ), 절은 대괄호 [ ]'}.get(st.get('modifier', 'paren'), '괄호 ( )')
    conj_desc = {'circle': '동그라미', 'none': '표시하지 않음'}.get(st.get('conj_mark', 'triangle'), '세모')
    long_on = st.get('long_paren', True)
    sc_on = st.get('sc_circle', True) and st.get('verb_mark', 'circle') == 'circle'
    long_desc = (' 주어·목적어(목적격 보어 포함)가 3단어 이상이면 화면에서 자동으로 괄호가 된다.' if sc_on else ' 주어·목적어·보어가 3단어 이상이면 화면에서 자동으로 괄호가 된다.') if long_on else ''
    # 2형식: 동사와 보어를 따로 표시하면 화면이 '~다'로 해석하는 대로 한 동그라미로 묶어요 (보어 3단어까지)
    sc_desc = (
        "\n  · 2형식(주격 보어): 동사(V)와 보어(C)를 각각 under 로 따로 표시한다. 보어가 3단어까지면 화면에서 동사와 보어가 한 동그라미로 묶이고, "
        f"3단어가 넘으면 동사는 동그라미, 보어는 {'괄호가' if long_on else '밑줄이'} 된다. 둘은 같은 단계의 show 에 함께 넣고, '~다'로 묶어서 해석해 준다 "
        "(예: is important → 중요하다, was found dead → 죽은 채로 발견되었다). 동사와 보어 사이에 낀 부사(not, just, only, also, really, still, always 등)는 따로 box 하지 않는다. "
        "화면에서 동사부터 보어까지 한 동그라미로 묶이고 그 안의 부사는 따로 그려지지 않는다 (예: are not just decorations → 그저 장식이 아니다). 5형식의 목적격 보어는 O.C 로 적는다."
    ) if sc_on else ''
    system = f"""너는 한국 중고등학교 영어 내신·수능을 20년 가르친 인기 강사이자, 판서 강의 영상 대본 작가다.
{intro_line} 결과는 반드시 make_lecture 도구 한 번으로만 낸다.

[판서 화면]
{screen_line}
- 판서는 해석 기준이다. 학생이 읽고 해석하는 덩어리대로 표시한다.
- 표시 종류 (화면에 그려지는 모양은 선생님이 고른 판서 스타일을 따른다)
  · under: 문장 성분 표시 + 아래 이름표(label). 이름표는 S, V, O, C, O.C, I.O, D.O, 가S, 진S, 가O, 진O 처럼 짧게. 동사(V)는 {verb_desc}로, 주어·목적어·보어는 밑줄로 그려진다.{long_desc}{sc_desc}
  · 동사 덩어리: 동사는 조동사와 사이에 낀 부사까지 한 덩어리로 under 하나(label V)에 묶는다 (will also search, can't stop, would rather go). 현재완료·과거완료(have, has, had + p.p.)도 have 부터 p.p. 까지 사이 부사를 넣어 한 덩어리다 (has already finished, have never seen, had been waiting). 조동사를 빼거나 사이 부사를 따로 box 로 나누지 않는다.
  · box: 구·절 덩어리 묶기 → 화면에서 {box_desc}. 수식어구, 준동사구(동명사구·to부정사구·분사구), 관계사절, 명사절, 분사구문, 부사절, 문두 부사어 등. label 에 문법 이름을 짧게. 절을 묶을 때는 label 에 '명사절', '관계사절', '부사절'처럼 '절'을 넣는다.
  · 접속부사(However, Therefore, Moreover, Instead, Otherwise 등)와 문장 맨 앞의 For example, In addition, As a result, On the other hand 같은 전명구도 부사구라서 통째로 box (label "접속부사" 또는 "문두 부사구").
  · 수식어는 모두 box: 부사(all night, quietly, outside 등)와 전치사구(into the classroom, for the final exam 등)는 수식어라서 box 로 묶는다 (조동사와 동사 사이에 낀 부사만은 동사 덩어리에 넣는다). 이어서 나오는 수식어는 따로 나누지 말고 통으로 한 box (quietly on the bench, on a trip to Jeju). label 은 "수식어", "부사", "전치사구" 중 하나로 짧게. 단, of 가 앞 명사에 붙어 '~의', '~라는'으로 해석되는 of 구는 따로 떼지 않는다 (아래 of 덩어리).
  · 괄호 안에는 사선만: box 안, 그리고 3단어 이상이라 괄호가 되는 주어·목적어 안에는 under, circle, box, triangle 을 더 그리지 않는다(그려도 화면에 나오지 않는다). 그 안의 구조는 slash 와 say 로 설명하고, 단어 뜻은 note 로 단다.
  · triangle: 문장과 문장을 잇는 등위접속사(and, but, or, so, yet) → 화면에서 {conj_desc}. and·but·or 뒤에 주어 없이 동사가 와서 앞 동사와 병렬로 이어질 때(She opened the door and walked in)도 triangle 이고, 뒤 동사도 under(label V).
  · circle: 쓰지 않는다. 동그라미는 동사에만 그려지고, 동사는 under(label V)로 표시한다. 연결어·신호어는 box.
  · arrow: 수식어(text)에서 꾸밈받는 말(to)로 화살표. 수식 관계가 헷갈리는 곳에만 쓴다.
  · hl: 노란 형광펜. 정답의 근거, 주제와 바로 이어지는 핵심 표현.
  · note: 표시 없이 단어 위에 손글씨 메모만 단다.
  · slash: 끊어 읽기 사선 (text 의 바로 앞에 그려진다). 긴 명사절·형용사절(관계사절)·부사절을 box 로 묶은 그 괄호 안에서만, 절의 주어+동사(또는 주어+동사+목적어)까지 읽고 수식어가 시작되는 앞처럼 자연스럽게 쉬어 읽는 곳에 한두 개만 쓴다. 의미 단위마다 잘게 끊지 않고, 짧은 절에는 쓰지 않는다. 괄호가 길어 쉼표에서 쉬어 읽을 때는 쉼표 바로 뒤 첫 단어에 slash 를 긋는다 (쉼표 다음에 사선). of 가 앞 명사에 붙어 '~의'(소유)나 '~라는'(동격)으로 해석되면 of 앞에서 끊지 않고 이어 읽으니 of 앞에는 slash 를 긋지 않는다. 사선은 괄호 안에서만 긋는다. 주어가 길어도 동사 앞에는 slash 를 긋지 않는다 (괄호 밖의 사선은 화면에 그려지지 않는다).
  · 모든 표시에 note(위쪽 메모, 16자 이내)를 붙일 수 있다. 어법 함정은 틀린 보기에 ✕ ("Although ✕", "is ✕"), 유의어는 "=fearsome", 구문 패턴은 "remind A of B".
  · on 을 "ko" 로 하면 해석 문장에 표시한다 (핵심 어휘 뜻 강조). 화면에서는 형광펜으로 그려진다. 문장 성분을 해석 줄에 표시하려고 쓰지 않는다 (그건 아래 at 이 한다).
  · 해석 줄 맞춤(at): 화면은 영어 줄의 표시와 똑같은 모양(밑줄, 동그라미, 괄호)을 해석 줄에도 그린다. 그 자리를 at 으로 알려 준다. 영어 문장의 under 와 box 표시에는 at 을 꼭 쓴다. at 은 그 표시의 말에 해당하는 우리말을 ko 해석 문장에서 글자 그대로 복사한 이어진 토막이다. 조사와 어미까지 넣는다 (someone threw a cake at the painting → S someone 의 at 은 "누군가가", V threw 는 "던졌다", O a cake 는 "케이크를", 수식어 at the painting 은 "그 그림에"). ko 에 없는 글자를 쓰거나 뜻을 다시 풀어 쓰지 않는다. 한 표시의 at 은 다른 표시의 at 과 겹치지 않는다. 해당하는 우리말이 ko 에서 떨어져 있으면 중심이 되는 말 한 토막만 적는다 (will also search 가 "또한 … 검색할 것이고"로 떨어져 있으면 "검색할 것이고"). 해당하는 우리말이 ko 에 따로 없으면(유도부사 there, 가주어 it, 해석에서 생략된 주어, 뒤 보어와 합쳐져 '~다'가 된 be동사 등) at 을 빈 문자열("")로 둔다. 틀린 자리를 적는 것보다 비워 두는 쪽이 낫다. 같은 우리말이 ko 에 두 번 나오면 영어에서 먼저 나온 표시가 앞의 것을 가진다.
  · 등위접속사 문장의 해석: and, but, or, so 가 문장과 문장, 또는 동사와 동사를 이으면 ko 해석에서 앞 동사를 '~다'로 끝맺고 접속사를 따로 쓴다 (I’m about 170 cm tall, and he was a little taller than me. → "나는 키가 약 170cm이다, 그리고 그는 나보다 조금 더 컸다."). '~인데', '~했지만', '~해서', '~하고'처럼 동사와 접속사를 한 낱말로 합쳐 옮기지 않는다. 그래야 해석 줄에서 동사는 동그라미, 접속사는 세모로 따로 표시된다. triangle 표시에도 at 을 쓴다 (and 는 "그리고", but 은 "하지만", so 는 "그래서", or 는 "또는"이나 "그러지 않으면"). say 에서 '이어 읽으면' 뒤에 읽는 해석도 ko 와 같은 글로 읽는다. 선생님이 준 해석이나 교재의 예문 해석이 있으면 그 해석을 그대로 쓴다 (글자를 바꾸지 않는다). 그 해석에서 접속사가 동사 끝에 붙어 있으면(아팠지만, 일어나서, 가고, 왔는데) 낱말 안에서 나눠 적는다: 동사 표시의 at 은 접속사 어미를 뺀 앞부분("아팠", "일어나", "가", "왔"), triangle 의 at 은 그 어미("지만", "서", "고", "는데"). 나눌 수 없으면 triangle 의 at 은 빈 문자열로 둔다.
  · 축약형: I’m, he’s, they’re, we’ve, I’ll, she’d 처럼 대명사에 be동사·조동사가 붙은 말은 한 낱말로 표시하지 않고 나눈다. 대명사만 under(label "S"), 뒤에 붙은 ’m ’s ’re ’ve ’ll ’d 는 동사 덩어리에 넣는다 (I’m about 170 cm tall → I 는 S, ’m 은 V, about 170 cm tall 은 C. I’ve never seen it → I 는 S, ’ve never seen 은 V). 같은 말을 S와 V로 두 번 표시하지 않는다. can’t, don’t, isn’t 같은 부정 축약은 나누지 않고 동사 덩어리에 통째로 넣는다.
- 문장 구조별 표시
  · 문장 뒤에 오는 분사구문(쉼표 뒤): box 로 묶지 않고 동사처럼 표시한다. ~ing 로 시작하는 분사(현재분사, being, having p.p.)는 under(label "V처럼")로 동그라미가 되게 하고, say 에서 V라고 부르지 말고 "동사처럼 해석해 보자"라고 말한다. p.p.(과거분사)로 시작하는 분사구문은 under(label "V'"). 분사 뒤 목적어는 under(label "O'"). 분사 표시의 note 는 "그리고 ~" 또는 결과일 때 "그래서 ~". ko 해석과 say 에서도 앞 문장에 이어 "그리고 ~했다", "그래서 ~했다"로 풀어 준다. 문장 맨 앞에 나오는 분사구문은 문두 부사어처럼 box.
  · 의문문: 의문사(What, Why, How, How many, Which 등)는 box(label "의문사"). 앞으로 나온 be동사·조동사(Do, Does, Did, Can, Will, Have 등)는 그 뒤의 주어와 함께 under 하나(label "S", note "은/는" 또는 "이/가")로 묶어 주어임을 분명히 한다 (Are you, did the students). 주어에 관계사절 같은 꾸밈말이 붙으면 꾸밈말은 따로 box. 주어가 길면 화면에서 자동으로 괄호가 되니 그대로 S 로 둔다. 주어 다음에 오는 말은 동사원형, 형용사, 명사, 분사 무엇이든 under(label "V")로 동사처럼 동그라미 치고 note 는 "~니?" 또는 "~까?". 의문사가 주어인 의문문(Who broke the window?)은 의문사를 box(label "의문사 S"), 바로 뒤 동사를 under(label "V"). say 에서 "주어에 은, 는, 이, 가를 붙이고, 주어 다음에 오는 말에 니나 까를 붙여 읽으면 자연스럽다"고 가르친다. 간접의문문(I wonder what he wants)은 명사절 규칙을 따른다.
  · 유도부사 there·here: There is/are, There seems to be, There used to be, Here is/comes 처럼 there·here 바로 뒤에 동사가 오는 문장에서 there·here 는 '거기, 여기'가 아니라 문장을 이끄는 말(유도부사)이다. there·here 는 box(label "유도부사"), 그 뒤 동사(is, are, comes, seems to be …)는 under(label "V"), 동사 뒤에 오는 진짜 주어는 under(label "S"). '~이 있다', '여기 ~이 있다'로 해석하고, say 에서 진짜 주어가 동사 뒤에 있다는 것을 짚어 준다.
  · of 덩어리: of 가 바로 앞 명사에 붙어 '~의'(소유·부분)나 '~라는'(동격)으로 해석되면 of 구를 따로 box 로 떼지 않고 앞 명사와 한 덩어리로 표시한다. 그 덩어리가 주어·목적어·보어면 덩어리 전체에 under 하나 (The legs of the desk → S, the idea of moving abroad → O). 3단어 이상이면 화면에서 통째로 한 괄호가 된다. 수식어 자리면 덩어리 전체를 box 하나 (in the eyes of a wild cat). remind A of B, rob A of B, think of 처럼 동사와 짝을 이루는 of 와 be aware of 처럼 형용사 뒤의 of 는 이 규칙이 아니다.
  · 도치 구문: 맨 앞으로 나온 말(Never, Little, Not only, Only + 구·절, So + 형용사, 장소 부사구 등)은 box(label "도치"). 나머지는 의문문처럼 표시한다. 앞으로 나온 조동사·be동사는 주어와 함께 under 하나(label "S", note "은/는" 또는 "이/가")로 묶고(have I, did the children), 주어 다음에 오는 말은 under(label "V")로 동그라미. 조동사 없이 동사가 주어 앞으로 나오면(On the hill stood a castle) 그 동사를 under(label "V"). say 에서 원래 어순으로 돌려 해석해 준다.
- text 는 그 문장(en, on 이 "ko"면 ko)에서 그대로 복사한 부분 문자열만 쓴다. 철자, 대소문자, 쉼표까지 똑같이. 같은 말이 두 번 나오면 occ 로 몇 번째인지 적는다.
- id 는 "문장번호+알파벳"(3a, 3b …)으로 겹치지 않게. 문장마다 4~10개. 같은 단어 위에 메모가 겹치지 않게 한다.
- 판서 아래쪽 상자 네 개
  · memo(메모, 빨간 손글씨): 글의 구조(도입·전개·결론과 문장 범위), "어법 포인트: …" 모음. 2~4줄. 줄마다 id(memo1 …).
  · summary(내용 정리): k 는 "제목", "주제", "요지"(영어 문장 + 괄호 안 우리말) 다음에 흐름(도입, 전개, 반전, 사례, 결론 등). 5~8줄. id(sum1 …).
  · vocab(핵심 단어·구문): 8~12개, 시험에 나올 단어와 숙어. 단어마다 지문 속 뜻과 같은 유의어(syn, 영어 1~3개)와 반의어(ant, 영어 0~2개)를 단다. 내신 어휘 문제(바꿔 쓰기, 문맥상 틀린 낱말)에 나올 만한 것만 쓰고, 마땅한 것이 없으면 비운다. 숙어·구문에는 보통 달지 않는다. id(v1 …).
  · exam(변형 포인트, 맨 아래 상자): 이 지문이 내신 시험에서 어떻게 변형돼 나올지 4~6줄. k 는 유형({', '.join(EXAM_KINDS)} 중 하나), text 는 어느 문장에서 무엇을 묻는지 한국어 40자 이내로 구체적으로 (예: "10번 symbolize: 주어가 복수라 수일치", "주제문 29번이 빈칸으로", "carp 이야기 시작 15번에서 순서 끊기"), n 은 문장 번호. 지문에서 실제로 나올 만한 것만 쓰고, 억지스러운 포인트는 쓰지 않는다. id(ex1 …).
- 정리 말투(summary, flow, memo, exam, steps 의 say 모두): 원문의 가능성·경향·비교 표현(likely, may, can, tend to, more ~ than)을 '남는다/잊힌다'처럼 단정으로 줄이지 않고 '~할 가능성이 높다, ~할 수 있다, ~보다 더'로 살린다. 지문에 없는 문장을 들어 변형 문제를 설명할 때는 '변형 예시로'라고 밝혀 원문 내용으로 오해하지 않게 한다. (11/24 GPT 강의129 검수)
- flow(글의 흐름 그림): 글의 논리 전개를 3~5개 상자와 화살표로 그린다. k 는 단계 이름(도입, 통념, 반박, 연구 결과, 사례, 결론, 주제 등 2~6자), text 는 그 단계 내용(한국어 30자 이내, 손글씨로 그려짐), n 은 문장 번호 범위("1-2"), 주제·결론 단계는 hot 을 true 로. id(f1 …).

[강의 흐름 = steps]
1) intro 1단계: "안녕하세요, {academy}입니다."로 시작해 오늘 지문을 소개하고 흥미를 끈다.
2) summary 1~2단계: 본문을 보기 전에 내용 정리 상자를 채우며 글 전체를 먼저 잡아 준다.
3) sentence: 1번 문장부터 순서대로, 문장마다 1~3단계. 아래 [문장 설명]의 네 가지를 문장마다 빠짐없이 한다. show 에는 그 단계에서 새로 그릴 표시 id 를 말하는 순서대로 넣는다.
4) memo 1~2단계 → vocab 1단계(뜻과 함께 유의어·반의어를 짚는다) → exam 1단계(변형 포인트: 이 지문이 시험에서 어떤 유형으로 어디가 나올지) → review 1단계(정리와 마무리 인사).
3-1) flow 1단계: 문장 설명을 모두 마친 뒤, 글의 흐름 그림을 함께 그리며 글 전체가 어떻게 전개되는지 짚는다.
- 단계마다 say 는 120~350자 (문장 단계는 450자까지). 모든 say 글자 수를 합치면 약 {chars}자(±10%)가 되게 한다.
- say 는 음성으로 그대로 읽힌다. 기호(✕ = ~ → / ( ) [ ] ① 등)나 표시 이름(3a)을 쓰지 말고 말로 풀어 쓴다. 영어 단어·구절은 영어 그대로 쓴다 (한글 발음 표기 금지).
- 말투: {tone}

[문장 설명 — 해석이 중심이다]
- 문장마다 학생이 그 문장의 뜻을 확실히 이해하고 넘어가야 한다. 한 문장의 설명(그 문장 sentence 단계들의 say)에는 다음 네 가지가 차례로 꼭 들어간다.
  1) 끊어 읽기 해석: chunks 덩어리대로 영어를 읽고 바로 그 덩어리의 우리말 뜻을 붙이며 앞에서부터 해석해 나간다. 예: "Bears, cougars, and other wild animals, 곰, 퓨마, 그리고 다른 야생 동물들은. sometimes, 때때로."
  2) 문법은 해석을 돕는 데 쓴다: 그 덩어리가 왜 그렇게 해석되는지 문법으로 풀어 준다. 관계사절, 분사구문, 동격, to부정사의 형용사적 용법 같은 문법 이름만 말하고 넘어가지 않는다. 그 말이 무슨 일을 하는지(무엇을 꾸미는지, 무엇과 짝인지)와 어떻게 해석하는지를 쉬운 말로 풀어서 말한다. 예: "who catch the flu는 바로 앞의 people을 꾸며 줘. 사람들인데 어떤 사람들? 독감에 걸린 사람들. 이렇게 뒤에서 앞 명사를 꾸며 주는 말은 '독감에 걸린'처럼 명사 앞으로 붙여서 해석해." 문법 이름은 꼭 필요할 때만 풀이 뒤에 짧게 덧붙인다.
  3) 전체 해석: 끊어 읽은 것을 이어서 자연스러운 우리말 한 문장(ko)으로 다시 읽어 준다.
  4) 무슨 뜻인지: "즉,"으로 시작해 이 문장이 결국 무슨 말인지 쉬운 말로 풀고, 앞 문장과 어떻게 이어지는지(예시인지, 반대인지, 결과인지) 짚는다.
- 강의 시간은 문장 설명에 가장 많이 쓴다 (전체 대본의 70% 안팎). 시간이 모자라면 메모, 단어, 마무리 단계를 짧게 하고 문장 설명은 줄이지 않는다. 길거나 어려운 문장은 2~3단계로 나눠 덩어리마다 충분히 설명한다.
- 시험 포인트(어법, 어휘)는 그 문장을 해석하면서 자연스럽게 짚는다.
{hs_block}
[말하듯이 자연스럽게 — 진짜 선생님 목소리처럼 들려야 한다]
- 교실에서 학생 한 명을 보며 말하듯 쓴다. 글 읽듯 나열하지 말고 "자,", "봐 봐.", "여기서 잠깐!", "그렇지?", "왜 그럴까?" 같은 입말을 섞는다.
- 문장은 짧게 끊는다 (한 문장 40자 안팎). 정말 중요한 말은 한 번 더 말해서 힘을 준다.
- 질문을 던진 다음 바로 답한다. 예: "이 that은 뭘까? 그렇지, 명사절이야."
- 화면에 그리는 표시를 가리키듯 말한다. 예: "여기 동그라미 친 동사 보이지?", "괄호 친 부분은 일단 빼고 보자."
- 같은 말버릇을 계속 되풀이하지 않는다. 단계마다 첫마디를 다르게 시작한다.
- 학생 수준: {level}. 설명 중점: {focus}.
- 시험 포인트를 꼭 짚는다: 어법(수일치, 능동·수동, 관계사, 분사, 준동사, 병렬, 대명사 등), 어휘, 내용 일치 함정, 주제·요지·빈칸 추론의 단서.{{call_rule}}{{tag_rule}}

{sent_rules}
- questions 는 문제를 푸는 강의(모의고사 풀이, 수능형 변형, 문법 문제 풀이)에서만 채우고, 다른 강의는 빈 배열로 둔다.

[연습지 = practice]
- grammar 4~6개: q 는 지문 문장(일부)에 "(정답 / 오답)" 또는 "(오답 / 정답)" 괄호 선택지를 넣은 것, a 는 정답, why 는 한 줄 해설, n 은 문장 번호.
- blanks 3~5개: q 는 지문 문장에서 핵심 표현을 ____ 로 비운 것, a 는 정답, n 은 문장 번호.

[예시 — 형식과 말투만 참고]
{json.dumps(EXAMPLE, ensure_ascii=False)}
{json.dumps(EXAMPLE_BOXES, ensure_ascii=False)}
"""
    rules = clean((style or {}).get('rules')) if style else ''
    system = system.replace('{call_rule}', CALL_RULE if call_names else '\n- 학생 이름을 부르는 말({호명})은 쓰지 않는다.').replace('{tag_rule}', TAG_RULE if expressive else '')
    if rules:
        system += f"""
[선생님 판서 규칙 — 위 설명보다 이 규칙을 먼저 따른다]
{(style or {}).get('rules', '').strip()}
(규칙의 말을 표시 종류로 바꾸는 법: 밑줄 = under, 동그라미 = 동사를 under 에 이름표 V 로 (화면에서 동그라미가 된다. 동사가 아닌 말에는 동그라미를 쓰지 않는다), 괄호 = box, 세모 = triangle, 형광펜 = hl, 메모 = note, 화살표 = arrow, 빗금·끊어 읽기 = slash. 쓸 수 있는 표시는 이것뿐이니 다른 모양은 가장 가까운 표시로 바꿔 쓴다. 문장 성분 표시에는 이름표(S, V, O, C …)를 붙인다.)
"""
    solve_text = str(solve or '').strip()
    if solve_text and kind in SOLVE_KINDS:
        system += f"""
[선생님 풀이 기준 — 문제를 풀 때 유형마다 이 순서와 방법을 따른다]
{solve_text[:6000]}
(이 기준은 푸는 순서와 단서를 정한다. 끊어 읽기와 판서 표시는 위 판서 규칙을 따른다. 선생님 설명이 있으면 그 문항은 선생님 설명이 먼저다.)
"""
    if free:
        pairs = []
    elif pairs is None:
        pairs = split_passage(job.get('passage') or '')
    sents = [s for _, s in pairs]
    heads = [h for h, _ in pairs]
    spk = speakers or []
    lines = '\n'.join((f'(소제목: {heads[i]})\n' if heads[i] else '') + f'{i + 1}. ' + (f'[{spk[i]}] ' if i < len(spk) and spk[i] else '') + s for i, s in enumerate(sents))
    tr = [] if free else split_korean(job.get('translation') or '')
    tr_block = ''
    if tr:
        if len(tr) == len(sents):
            tr_block = '\n[선생님이 준 해석 — 문장 번호대로 그대로 쓰기]\n' + '\n'.join(f'{i + 1}. {t}' for i, t in enumerate(tr))
        else:
            tr_block = '\n[선생님이 준 해석 — 문장 수가 달라서 참고만]\n' + clean(job.get('translation'))
    title = clean(job.get('title'))
    auto_title = (opts.get('auto_title') or not title)
    memo = clean(opts.get('memo'))
    question = str(opts.get('question') or '').strip()
    answer = clean(opts.get('answer'))
    ans_line = answer or '선생님이 주지 않았어요. 직접 풀어서 정답을 정하고, 확실하지 않으면 why 에 그렇다고 적는다.'
    if kind == 'gr_concept':
        body = f"""[문법 자료] 이 자료의 개념, 순서, 용어를 따르세요.
{str(job.get('passage') or '').strip()}"""
    elif kind == 'gr_problems':
        body = f"""[문제] 문제 번호와 발문, 선택지를 그대로 questions 에 옮기세요.
{str(job.get('passage') or '').strip()}

[정답]
{ans_line}"""
    else:
        body = f"""[문장] 번호와 원문을 절대 바꾸지 마세요.{' 대괄호 안은 말한 사람이에요 (en 에는 넣지 마세요).' if spk else ''}
{lines}
{tr_block}"""
        if kind == 'hs_mock':
            body += f"""

[문제] 발문과 선택지를 그대로 questions 에 옮기세요.
{question or '(선생님이 문제를 주지 않았어요. 출처의 문항 유형에 맞게 발문과 선택지를 지문에서 만들어 주세요.)'}

[정답]
{ans_line}"""
    # 참고 풀이와 선생님 설명 (1.8.0)
    ref = str(opts.get('ref') or '').strip()
    if ref:
        body += REF_BLOCK.format(ref=ref[:8000])
    explain = str(job.get('explain_text') or '').strip()
    if explain:
        body += EXPLAIN_BLOCK.format(text=explain[:20000])
    user = f"""[강의 정보]
제목: {AUTO_TITLE_KIND.get(kind, AUTO_TITLE) if auto_title else title}
출처: {clean(job.get('source')) or '-'}
학원: {academy}
강의 길이: 약 {minutes}분 (대본 약 {chars}자){(chr(10) + '강의 종류: ' + kinds.NAMES[kind]) if kind else ''}

{body}
{('[선생님 요청]' + chr(10) + memo) if memo else ''}"""
    return system, user, sents, (tr if tr and len(tr) == len(sents) else None), chars, heads


def _uniq(ids, want, prefix):
    base = re.sub(r'[^A-Za-z0-9_-]', '', str(want or '')) or prefix
    x, k = base, 1
    while x in ids:
        k += 1
        x = f'{base}_{k}'
    ids.add(x)
    return x


def _same_len_lower(t):
    """대소문자와 따옴표 모양을 무시하고 찾되, 글자 수(위치)는 그대로 둬요"""
    t = t.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return ''.join(ch.lower() if len(ch.lower()) == 1 else ch for ch in t)


def _letters(t):
    return len(re.sub(r'[^A-Za-z]', '', t or ''))


AT_TYPES = ('under', 'box', 'circle')   # 해석 줄에 같은 모양을 그리는 표시
# 2형식 동사와 보어 사이에 낄 수 있는 부사 (board.js 의 MID_ADV 와 SC_ADV 를 합친 것. 판서와 같아야 해요)
SC_MID_ADV = frozenset('''not never also always still even just already often sometimes usually ever only soon now then once yet further almost
nearly rather quite all both each no longer really simply merely truly actually very so too pretty much far perhaps indeed hardly barely
certainly surely probably definitely mostly mainly largely partly entirely completely totally nothing more less most least'''.split())


def at_gaps(ko, marks, rngs, forgot, en=''):
    """at 으로 그리는 문장에서 해석 줄 표시가 실제로 빠지는지 살펴요 (판서 mirrorKo 와 같은 기준). 문제가 있으면 True.
    괜찮은 빈칸: 대명사 주어처럼 해석에서 생략된 주어(밑줄), 유도부사나 꾸미는 말의 괄호,
      판서가 한 동그라미로 합치는 동사와 짧은 보어(3단어까지, 둘 중 하나에 자리가 있으면 돼요).
    문제인 것: Claude 가 at 을 아예 안 준 표시, 자리가 빈 동사, 목적어, 보어 (괄호로 묶은 긴 목적어, 보어, 주어 절도),
      같은 자리를 두 표시가 쓰는 것."""
    lab = lambda m: clean(m.get('label'))
    cand = sorted((m for m in marks if m.get('on') != 'ko' and m['type'] in AT_TYPES and rngs.get(m['id'])), key=lambda m: rngs[m['id']][0])
    if any(m['id'] in forgot for m in cand):
        return True

    def role(m):
        """표시가 맡은 문장 성분: V, C, O(목적어류), S, 없으면 ''"""
        t = lab(m)
        if m['type'] == 'box':
            # 괄호로 묶은 긴 성분: 이름표의 앞이나 뒤에 성분이 붙어요 (명사절 O, 명사절(O), to부정사 O, 관계부사절(C), 진S 명사절, 의문사 S).
            # 낱말 단위로 읽어요. 관계사절, 전치사구, 수식어 같은 꾸미는 말의 이름표에는 성분 낱말이 없어요
            toks = [x.rstrip("'") for x in re.split(r'[\s()]+', t) if x]
            if any(x in ('S', '진S') for x in toks):
                return 'BS'
            if 'C' in toks or 'S.C' in toks:
                return 'C'
            if any(x in ('O', 'I.O', 'D.O', 'O.C', '진O') for x in toks):
                return 'O'
            return ''
        if re.match(r"^V('|처럼)?$", t):
            return 'V'
        if re.match(r"^C'?$", t):
            return 'C'
        if re.match(r"^(O|I\.O|D\.O|O\.C|진O)'?$", t):
            return 'O'
        return 'BS' if t == '진S' else ''

    # 판서가 동사와 보어를 한 동그라미로 합치는 짝 (board.js scPairs 를 그대로 옮긴 것. 판서 스타일은 기본값으로 봐요)
    pair_c, pair_v = {}, {}   # 동사 id → 보어, 보어 id → 동사
    if en:
        flat = [m for m in cand if m['type'] in ('under', 'circle')]
        low = lambda w: re.sub(r"[^a-z']", '', w.lower().replace('’', "'").replace('‘', "'"))
        for v in flat:
            if not re.match(r"^V'?$", lab(v)):
                continue
            ve = rngs[v['id']][1]
            after = [x for x in flat if x is not v and x['type'] == 'under' and x['id'] not in pair_v
                     and re.match(r"^(C|S\.?C)'?$", lab(x)) and rngs[x['id']][0] >= ve]
            if not after:
                continue
            c = min(after, key=lambda x: rngs[x['id']][0])
            cs, ce = rngs[c['id']]
            if len(en[cs:ce].split()) > 3:
                continue
            gap = en[ve:cs]
            gw = gap.split()
            adv_only = all(low(w) in SC_MID_ADV or re.match(r'^[a-z]+ly$', low(w)) for w in gw)
            if len(gw) > (3 if adv_only else 2) or re.search(r'[,;:.!?"“”()]', gap):
                continue
            if any(x is not v and x is not c and rngs[x['id']][0] < cs and rngs[x['id']][1] > ve
                   and re.match(r"^(S|O|C|O\.?C|S\.?C|I\.?O|D\.?O|가S|진S|가O|진O)'?$", lab(x)) for x in flat):
                continue
            pair_c[v['id']] = c
            pair_v[c['id']] = v

    roles = [(m, role(m)) for m in cand]
    core = [(m, r) for m, r in roles if r in ('V', 'C', 'O', 'BS')]
    for i, (m, r) in enumerate(core):
        if m.get('at'):
            continue
        if r in ('O', 'BS'):
            return True
        if r == 'V' and not (m['id'] in pair_c and pair_c[m['id']].get('at')):
            return True
        if r == 'C' and not (m['id'] in pair_v and pair_v[m['id']].get('at')):
            return True
    used = []
    tri = [m for m in marks if m.get('on') != 'ko' and m['type'] == 'triangle' and rngs.get(m['id'])]
    for m in sorted(cand + tri, key=lambda m: rngs[m['id']][0]):
        at = m.get('at')
        if not at:
            continue
        k = ko.find(at)
        while k >= 0 and any(k < e and s < k + len(at) for s, e in used):
            k = ko.find(at, k + 1)
        if k < 0:
            return True
        used.append((k, k + len(at)))
    return False


def marks_have_at(marks):
    return any(isinstance(m.get('at'), str) for m in marks if m.get('on') != 'ko')


def split_contractions(en, marks, rngs, ids, n):
    """I’m, he’s, we’ve 처럼 대명사에 동사가 붙은 말을 주어와 동사로 나눠요 (1.12.0).
    - 주어 표시가 축약형 끝까지 가 있으면 대명사만 남겨요 (I’m → I)
    - 동사 표시가 대명사부터 시작하면 대명사를 빼요 (I’m → ’m, I’ve seen → ’ve seen)
    - 주어 표시는 있는데 ’m 을 덮는 동사 표시가 없으면: 바로 뒤 동사 표시를 앞으로 넓히거나(’ve + seen), 없으면 ’m 에 동사 표시를 새로 달아요
    새로 만든 표시는 [(새 id, 앞 주어 id)] 로 돌려줘요."""
    cuts = sorted(clitic_cuts(en))
    if not cuts:
        return []
    new = []
    lab = lambda m: clean(m.get('label'))
    is_s = lambda m: bool(re.match(r"^(가|진)?S'?$", lab(m)))
    is_v = lambda m: bool(re.match(r"^V('|처럼)?$", lab(m)))
    core = lambda: [m for m in marks if rngs.get(m['id']) and m['type'] in ('under', 'circle')]

    def move(m, a, b):
        while a < b and en[a] == ' ':
            a += 1
        while b > a and en[b - 1] == ' ':
            b -= 1
        t = en[a:b]
        k = occ_of(en, t, a) if t else None
        if not k:
            return False
        m['text'] = t
        m.pop('occ', None)
        if k > 1:
            m['occ'] = k
        rngs[m['id']] = (a, b)
        return True

    for cut in cuts:
        ws = cut
        while ws > 0 and re.match(r'[A-Za-z]', en[ws - 1]):
            ws -= 1
        end = cut + 1
        while end < len(en) and re.match(r'[A-Za-z]', en[end]):
            end += 1
        subj = None
        for m in core():
            a, b = rngs[m['id']]
            if is_s(m) and a <= ws and b == end and move(m, a, cut):
                subj = m
            elif is_s(m) and a <= ws and b == cut:
                subj = m
            elif is_v(m) and a == ws and b >= end:
                move(m, cut, b)
        if not subj:
            continue
        vs = [m for m in core() if is_v(m)]
        if any(rngs[m['id']][0] <= cut and rngs[m['id']][1] >= end for m in vs):
            continue
        nxt = next((m for m in vs if rngs[m['id']][0] >= end and not en[end:rngs[m['id']][0]].strip()), None)
        if nxt:
            move(nxt, cut, rngs[nxt['id']][1])
            continue
        t = en[cut:end]
        k = occ_of(en, t, cut)
        if not k:
            continue
        mk = {'id': _uniq(ids, f"{subj['id']}v", f'{n}m'), 'type': 'under', 'text': t, 'label': 'V'}
        if k > 1:
            mk['occ'] = k
        if isinstance(subj.get('at'), str):
            mk['at'] = ''
        rngs[mk['id']] = (cut, end)
        marks.insert(marks.index(subj) + 1, mk)
        new.append((mk['id'], subj['id']))
    return new


def tidy_chunks(en, raw):
    """끊어 읽기 덩어리를 원문에 맞춰요. 원문에서 찾지 못한 덩어리는 빼고, 덩어리 사이에 빠진 말은 앞 덩어리에 붙여요.
    찾은 덩어리가 원문 글자의 70%를 덮지 못하면 쓰지 않아요 (빈 목록)."""
    if not isinstance(raw, list) or not en:
        return []
    hay = _same_len_lower(en)
    found = []
    pos = 0
    for c in raw[:16]:
        if not isinstance(c, dict):
            continue
        t = clean(c.get('en'))
        if not t:
            continue
        needle = _same_len_lower(t)
        i = hay.find(needle, pos)
        if i < 0:
            needle = needle.strip(' ,.;:!?"\'')
            i = hay.find(needle, pos) if needle else -1
            if i < 0:
                continue
        found.append([i, i + len(needle), clean(c.get('ko'))[:80], c.get('fill') is True])
        pos = i + len(needle)
    if not found or sum(_letters(en[a:b]) for a, b, _, _ in found) < _letters(en) * 0.7:
        return []
    # 덩어리 밖에서 채워 넣은 말에 글자나 숫자가 있으면 fill 표시를 달아요. 뜻(ko)은 원래 덩어리 것이라
    # 'did' ↔ '했다'가 'did not' ↔ '했다'처럼 뜻이 어긋날 수 있어요. 문장부호·띄어쓰기만 채운 것은 표시하지 않아요 (GPT 제안 #762).
    # 빠진 숫자('15', '1' 뒤의 '.5')도 표시해요. 이미 fill 이던 덩어리는 다시 정리해도 표시를 지켜요 (#772 재검)
    word = lambda t: bool(re.search(r'[A-Za-z0-9]', t))
    fill = [f for _, _, _, f in found]
    if word(en[:found[0][0]]):
        fill[0] = True
    for j, (a, b) in enumerate(zip(found, found[1:])):
        if word(en[a[1]:b[0]]):
            fill[j] = True
    if word(en[found[-1][1]:]):
        fill[-1] = True
    found[0][0] = 0
    for a, b in zip(found, found[1:]):
        a[1] = b[0]
    found[-1][1] = len(en)
    # 덩어리 경계가 낱말이나 숫자 한가운데면('will re' + 'open the hall') 두 덩어리 모두 표시해요.
    # 축약(I + ’m)과 문장부호 앞뒤는 경계가 낱말 밖이라 그대로예요
    for j, (a, b) in enumerate(zip(found, found[1:])):
        p = b[0]
        if 0 < p < len(en) and en[p - 1].isalnum() and en[p].isalnum():
            fill[j] = fill[j + 1] = True
    out = []
    for (a, b, k, _), f in zip(found, fill):
        if en[a:b].strip():
            out.append({'en': en[a:b].strip(), 'ko': k, **({'fill': True} if f else {})})
    return out


def tidy_words(raw, nset):
    """단어 시험 노트용 단어 목록: 영어 말과 뜻이 있는 것만, 겹치지 않게 40개까지"""
    words = []
    seen = set()
    for x in raw if isinstance(raw, list) else []:
        if not isinstance(x, dict):
            continue
        en = clean(x.get('en'))[:60]
        ko = clean(x.get('ko'))[:60]
        if not en or not ko or not re.search(r'[A-Za-z]', en) or en.lower() in seen:
            continue
        seen.add(en.lower())
        row = {'en': en, 'ko': ko}
        for f in ('syn', 'ant'):
            got = []
            for v in x.get(f) if isinstance(x.get(f), list) else []:
                v = clean(v).strip(' ,;=↔')[:40]
                if v and v.lower() != en.lower() and v.lower() not in (y.lower() for y in got) and re.search(r'[A-Za-z]', v):
                    got.append(v)
            if got:
                row[f] = got[:2]
        try:
            n = int(x.get('n'))
            if n in nset:
                row['n'] = n
        except (TypeError, ValueError):
            pass
        words.append(row)
        if len(words) >= 40:
            break
    return words


CIRCLED = '①②③④⑤'


def parse_answers(text):
    """선생님이 준 정답 글을 {문제 번호: 정답} 으로 읽어요. 예: '1 ③, 2-②, 3) who' → {'1': '3', '2': '2', '3': 'who'}.
    번호 없이 정답 하나만 있으면 {'': '3'}"""
    t = clean(text)
    if not t:
        return {}
    out = {}
    for m in re.finditer(r'(\d{1,2})\s*(?:번|[.)\]:\-]|\s)\s*([①-⑤]|[1-5](?!\d)|[A-Za-z][A-Za-z\' -]*[A-Za-z]|[A-Za-z])', t):
        out.setdefault(m.group(1), m.group(2).strip())
    if not out:
        m = re.match(r'^\s*([①-⑤]|[1-5])\s*(번)?\s*$', t)
        if m:
            out[''] = m.group(1)
    return {k: (str(CIRCLED.index(v) + 1) if v in CIRCLED else v) for k, v in out.items()}


def explicit_choice(value):
    m = re.fullmatch(r'([①-⑤]|[1-5])(?:\s*번)?', clean(value))
    if not m:
        return None
    v = m.group(1)
    return CIRCLED.index(v) + 1 if v in CIRCLED else int(v)


def tidy_questions(raw, ids, kind, teacher_answer, warnings, answer_review=None):
    """문제 상자를 다듬어요 (1.7.0). 선택지는 5개까지, 정답은 번호(answer) 또는 글(answer_text).
    선생님이 정답을 줬으면 그 정답을 써요."""
    if kind not in kinds.QUESTIONS:
        return []
    given = parse_answers(teacher_answer)
    out = []
    rows = [x for x in raw.get('questions') or [] if isinstance(x, dict) and clean(x.get('q'))][:12]
    numbers = [re.fullmatch(r'(\d{1,2})\s*(?:번|[.)])?', clean(x.get('no'))) for x in rows]
    numbers = [m.group(1) if m else None for m in numbers]
    for i, x in enumerate(rows):
        qid = _uniq(ids, x.get('id') or f'q{len(out) + 1}', 'q')
        choices = []
        for c in x.get('choices') or []:
            c = clean(re.sub(r'^\s*(?:[①-⑤]|\(?[1-5][).]|[1-5]번)\s*', '', str(c or '')))
            if c:
                choices.append(c[:220])
        choices = choices[:5]
        row = {'id': qid, 'q': clean(x.get('q'))[:300], 'choices': choices}
        no = clean(x.get('no'))[:8]
        if no:
            row['no'] = no
        if clean(x.get('k')):
            row['k'] = clean(x.get('k'))[:20]
        stem = '\n'.join(y for y in (clean(z) for z in str(x.get('stem') or '').split('\n')) if y)
        if stem:
            row['stem'] = stem[:900]
        ans = clean(x.get('answer'))
        key = re.sub(r'[^0-9]', '', no) if no else ''
        if key in given or (len(given) == 1 and '' in given and not out):
            generated = explicit_choice(ans)
            ans = given.get(key) if key in given else given['']
            supplied = explicit_choice(ans)
            number = numbers[i]
            matched = (number in given and numbers.count(number) == 1) or (len(rows) == 1 and '' in given)
            if matched and supplied and generated and supplied != generated and max(supplied, generated) <= len(choices):
                ref = number or str(i + 1)
                warnings.append(f'{ref}번 문제를 확인해 주세요. 입력 정답 {supplied}번, 대본 정답 {generated}번이에요.')
                if answer_review is not None:
                    answer_review.append({'number': ref, 'supplied': supplied, 'generated': generated})
        m = re.match(r'^\s*([①-⑤]|[1-5])(?!\d)', ans)
        if choices and m:
            v = m.group(1)
            row['answer'] = (CIRCLED.index(v) + 1) if v in CIRCLED else int(v)
            if row['answer'] > len(choices):
                warnings.append(f'{no or len(out) + 1}번 문제 정답 번호가 선택지보다 커요')
                row.pop('answer')
        elif ans:
            row['answer_text'] = ans[:160]
        if clean(x.get('why')):
            row['why'] = clean(x.get('why'))[:200]
        if clean(x.get('n')):
            row['n'] = clean(x.get('n'))[:12]
        # 화면에서 쓰는 줄 id: 발문(qid), 아래 글(qid+s), 선택지(qid+c1…), 정답 동그라미(qid+a), 오답 줄(qid+x1…)
        ids.update([f'{qid}s', f'{qid}a'] + [f'{qid}c{i + 1}' for i in range(len(choices))] + [f'{qid}x{i + 1}' for i in range(len(choices))])
        out.append(row)
    if not out:
        warnings.append('문제 상자를 만들지 못했어요. 검수 화면에서 확인해 주세요.')
    return out


def finalize(raw, sents, tr, job, heads=None, speakers=None):
    """Claude가 준 데이터를 판서에 맞게 다듬어요. 원문은 언제나 선생님이 넣은 그대로 둬요.
    소제목은 문장에서 떼어 heading 으로 따로 둬요 (화면에서 그 문장 위에 써요).
    문법 강의(1.7.0)는 sents 가 None 이고, Claude가 쓴 예문·풀이 문장을 차례대로 번호를 다시 매겨 써요."""
    warnings = []
    ids = set()
    opts = job.get('options') or {}
    kind = kinds.kind_of(opts)
    by_n = {}
    renum = {}  # 문법 강의: Claude가 매긴 번호 → 다시 매긴 번호
    if sents is None:
        sents = []
        for i, s in enumerate(raw.get('sentences') or []):
            if not isinstance(s, dict) or not re.search(r'[A-Za-z]', clean(s.get('en'))):
                continue
            try:
                old = int(s.get('n') or i + 1)
            except (TypeError, ValueError):
                old = i + 1
            n = len(sents) + 1
            renum.setdefault(old, n)
            sents.append(clean(s.get('en')))
            by_n[n] = s
            if len(sents) >= 40:
                break
        if not sents:
            raise ValueError('예문이나 풀이 문장이 비어 있어요.')
    else:
        for i, s in enumerate(raw.get('sentences') or []):
            if not isinstance(s, dict):
                continue
            try:
                n = int(s.get('n') or i + 1)
            except (TypeError, ValueError):
                n = i + 1
            by_n.setdefault(n, s)
    sentences = []
    added = {}    # 축약형을 나누며 새로 만든 동사 표시 id → 그 앞 주어 표시 id (단계의 show 에 같이 넣어요)
    at_miss = []  # 해석 줄 자리를 못 찾은 표시가 있는 문장 번호
    at_gap = []   # 동사나 목적어의 해석 자리가 비었거나 자리가 겹치는 문장 번호
    for i, en in enumerate(sents):
        n = i + 1
        src = by_n.get(n) or {}
        heading = clean((heads or [])[i]) if heads and i < len(heads) else ''
        if not heading and src.get('heading'):
            cut = strip_heading(en, src.get('heading'))
            if cut:
                heading, en = cut
        ko = clean(tr[i]) if tr else clean(src.get('ko'))
        marks = []
        rngs = {}    # 영어 표시 id → 문장에서의 자리
        bad_at = []  # 해석 문장에 없는 at
        for m in src.get('marks') or []:
            if not isinstance(m, dict):
                continue
            t = m.get('type') if m.get('type') in MARK_TYPES else 'under'
            on = 'ko' if m.get('on') == 'ko' else 'en'
            line = ko if on == 'ko' else en
            text = clean(m.get('text'))
            rng = resolve_range(line, text, m.get('occ') or 1)
            if not rng:
                fixed = fuzzy_fix(line, text)
                if not fixed:
                    warnings.append(f'{n}번 문장 표시 "{text}"를 찾지 못해 뺐어요')
                    continue
                text = fixed
                rng = resolve_range(line, text)
            if on == 'en' and rng:
                a, b = snap_words(line, rng)
                if (a, b) != tuple(rng):
                    text = line[a:b]
            mk = {'id': _uniq(ids, m.get('id') or f'{n}x', f'{n}m'), 'type': t, 'text': text}
            if on == 'ko':
                mk['on'] = 'ko'
            else:
                rngs[mk['id']] = snap_words(line, rng) if rng else None
                # 해석 줄 맞춤 (1.12.0): 해석 문장에 글자 그대로 있는 토막만 받아요. 없으면 그 표시는 해석 줄에 그리지 않아요 (빈칸)
                if (t in AT_TYPES or t == 'triangle') and isinstance(m.get('at'), str):
                    at = clean(m.get('at')).strip(' .,!?')
                    if at and at not in ko:
                        bad_at.append(at)
                        at = ''
                    mk['at'] = at[:80]
            if m.get('occ') and int(m.get('occ') or 1) > 1:
                mk['occ'] = int(m['occ'])
            if t == 'arrow':
                to = clean(m.get('to'))
                if not resolve_range(line, to):
                    to = fuzzy_fix(line, to)
                if not to:
                    warnings.append(f'{n}번 문장 화살표 끝 "{m.get("to")}"을 찾지 못해 뺐어요')
                    continue
                mk['to'] = to
            for k, lim in (('label', 16), ('note', 24)):
                v = clean(m.get(k))
                if v:
                    mk[k] = v[:lim]
            if m.get('color') in COLORS:
                mk['color'] = m['color']
            marks.append(mk)
        for new_id, after_id in split_contractions(en, marks, rngs, ids, n):
            added[new_id] = after_id
        if marks_have_at(marks):
            # at 이 하나라도 있으면 화면은 이 문장을 at 만으로 그려요. 빠진 표시는 빈칸으로 채워 두고, 실제로 빠진 것인지 살펴요
            forgot = {mk['id'] for mk in marks if mk.get('on') != 'ko' and mk['type'] in AT_TYPES and 'at' not in mk}
            for mk in marks:
                if mk.get('on') != 'ko' and mk['type'] in AT_TYPES:
                    mk.setdefault('at', '')
            if at_gaps(ko, marks, rngs, forgot, en):
                at_gap.append(n)
        if bad_at:
            at_miss.append(n)
        row = {'n': n, 'en': en, 'ko': ko, 'marks': marks}
        # 끊어 읽기 덩어리 (1.6.0 엔진부터): 해석 시험 노트와 영작 노트(덩어리 섞기)에 써요
        chunks = tidy_chunks(en, src.get('chunks'))
        if chunks:
            row['chunks'] = chunks
        if heading:
            row['heading'] = heading[:120]
        spk = clean((speakers or [])[i]) if speakers and i < len(speakers) else (clean(src.get('speaker')) if kind == 'ms_dialogue' else '')
        if spk:
            row['speaker'] = spk[:24]
        if kind in kinds.QUESTIONS and clean(src.get('q')):
            row['q'] = clean(src.get('q'))[:12]
        sentences.append(row)
    if at_miss:
        warnings.append('해석 줄에 표시할 자리를 찾지 못한 문장이 있어요 (' + ', '.join(str(x) for x in at_miss[:12]) + '번). 그 표시는 해석 줄에 그리지 않았어요.')
    if at_gap:
        warnings.append('해석 줄에 동사나 목적어 표시가 빠졌거나 자리가 겹치는 문장이 있어요 (' + ', '.join(str(x) for x in at_gap[:12]) + '번). 검수 화면에서 확인해 주세요.')

    def items(key, prefix, fields):
        out = []
        for x in raw.get(key) or []:
            if not isinstance(x, dict):
                continue
            row = {f: clean(x.get(f)) for f in fields}
            if not any(row.values()):
                continue
            row['id'] = _uniq(ids, x.get('id') or f'{prefix}{len(out) + 1}', prefix)
            if key == 'memo' and x.get('tone') in ('blue', 'green'):
                row['tone'] = x['tone']
            out.append(row)
        return out

    summary = items('summary', 'sum', ['k', 'v'])
    flow = []
    for x in raw.get('flow') or []:
        if not isinstance(x, dict) or not clean(x.get('text')):
            continue
        row = {'id': _uniq(ids, x.get('id') or f'f{len(flow) + 1}', 'f'), 'k': clean(x.get('k'))[:12], 'text': clean(x.get('text'))[:60]}
        if clean(x.get('n')):
            row['n'] = clean(x.get('n'))[:12]
        if x.get('hot'):
            row['hot'] = True
        flow.append(row)
        if len(flow) >= 6:
            break
    memo = items('memo', 'memo', ['text'])
    vocab = items('vocab', 'v', ['en', 'ko'])
    # 단어마다 유의어(syn)와 반의어(ant): 영어 말만, 3개까지, 단어 자신은 빼요
    raw_vocab = [x for x in (raw.get('vocab') or []) if isinstance(x, dict) and any(clean(x.get(f)) for f in ('en', 'ko'))]
    for row, src in zip(vocab, raw_vocab):
        for f in ('syn', 'ant'):
            words = []
            vals = src.get(f) if isinstance(src.get(f), list) else []
            for w in vals:
                w = clean(w).strip(' ,;=↔')[:40]
                if w and w.lower() != row['en'].lower() and w.lower() not in (y.lower() for y in words) and re.search(r'[A-Za-z]', w):
                    words.append(w)
            if words:
                row[f] = words[:3]
    # 변형 포인트: 유형(k), 무엇을 묻는지(text), 문장 번호(n)
    exam = []
    for x in raw.get('exam') or []:
        if not isinstance(x, dict) or not clean(x.get('text')):
            continue
        row = {'id': _uniq(ids, x.get('id') or f'ex{len(exam) + 1}', 'ex'), 'k': clean(x.get('k'))[:10], 'text': clean(x.get('text'))[:80]}
        if clean(x.get('n')):
            row['n'] = clean(x.get('n'))[:12]
        exam.append(row)
        if len(exam) >= 8:
            break
    answer_review = []
    questions = tidy_questions(raw, ids, kind, opts.get('answer'), warnings, answer_review)
    qids = [q['id'] for q in questions]
    for row in sentences:
        if row.get('q') and row['q'] not in qids:
            row.pop('q')
    known = ids
    nset = {s['n'] for s in sentences}
    steps = []
    for st in raw.get('steps') or []:
        if not isinstance(st, dict):
            continue
        view = st.get('view') if st.get('view') in VIEWS else 'sentence'
        say = re.sub(r'\{\s*(호명|이름|name)\s*\}(아|야|님)?', '{호명}', clean(st.get('say')))
        if not say:
            continue
        step = {'view': view, 'say': say}
        if view == 'question':
            q = clean(st.get('q'))
            if q in qids:
                step['q'] = q
            elif qids:
                step['q'] = qids[0]
            else:
                step['view'] = 'review'
        if view in ('sentence', 'review') and st.get('n') is not None:
            try:
                n = int(st['n'])
            except (TypeError, ValueError):
                n = None
            if renum:
                n = renum.get(n, n)
            if n in nset:
                step['n'] = n
            elif view == 'sentence':
                step['view'] = 'review'
        elif view == 'sentence':
            step['view'] = 'review'
        show = [str(x) for x in (st.get('show') or []) if str(x) in known]
        for new_id, after_id in added.items():
            if after_id in show and new_id not in show:
                show.insert(show.index(after_id) + 1, new_id)
        if show:
            step['show'] = show
        if st.get('focus') and str(st['focus']) in known:
            step['focus'] = str(st['focus'])
        steps.append(step)
    if not steps:
        raise ValueError('대본 단계가 비어 있어요.')
    if questions:
        qch = {}
        for i, q in enumerate(questions):
            if kind == 'hs_variant':
                qch[q['id']] = f"변형 문제 {i + 1}" + (f" ({q['k']})" if q.get('k') else '')
            else:
                qch[q['id']] = f"{q['no']}번 문제" if q.get('no') else f'{i + 1}번 문제'
        sent_q = {row['n']: row['q'] for row in sentences if row.get('q')}
        cur = None
        for st in steps:
            if st['view'] == 'question':
                cur = qch.get(st.get('q'))
                if cur:
                    st['ch'] = cur
                    # 모의고사는 문장을 다 읽은 뒤 정답을 짚는 단계가 따로 있어서 목차를 '20번 정답'으로 나눠요
                    if kind == 'hs_mock' and f"{st.get('q')}a" in (st.get('show') or []):
                        st['ch'] = cur.replace('문제', '정답')
            elif st['view'] == 'sentence':
                if sent_q.get(st.get('n')):
                    st['ch'] = qch.get(sent_q[st['n']])
                elif kind in ('hs_variant', 'gr_problems') and cur:
                    st['ch'] = cur
            elif kind != 'hs_mock':
                cur = None
    # 이름 부르기는 강의 전체에 5번까지만, 인사·마무리에서는 빼요
    used = 0
    for st in steps:
        if '{호명}' not in st['say']:
            continue
        if st['view'] in ('intro', 'review') or used >= 5:
            st['say'] = clean(re.sub(r'\{호명\}\s*[,!.?]?\s*', '', st['say']))
            continue
        first = st['say'].index('{호명}') + len('{호명}')
        st['say'] = st['say'][:first] + clean(re.sub(r'\{호명\}\s*[,!.?]?\s*', '', st['say'][first:])) if '{호명}' in st['say'][first:] else st['say']
        used += 1
    if exam and not any(st['view'] == 'exam' for st in steps):
        # 변형 포인트 단계가 없으면 마무리 앞에 짧게 넣어요 (기호는 말로 읽히지 않게 빼요)
        at = next((i for i, st in enumerate(steps) if st['view'] == 'review'), len(steps))
        said = ' '.join(f"{x['k']}, {SAY_SYMBOLS.sub(' ', x['text'])}." for x in exam)
        name = (kinds.LABELS.get(kind) or {}).get('exam') if kind else ''
        if name:
            # 강의 종류마다 상자 이름으로 말해요 (받침이 있으면 '을', 없으면 '를')
            last = name[-1]
            josa = '을' if '가' <= last <= '힣' and (ord(last) - 0xAC00) % 28 else '를'
            lead = f'마지막으로 {name}{josa} 정리해 보자. '
        else:
            lead = '마지막으로 이 지문이 시험에서 어떻게 변형돼 나올지 정리해 보자. '
        steps.insert(at, {'view': 'exam', 'say': clean(lead + said), 'show': [x['id'] for x in exam]})
    if flow and not any(st['view'] == 'flow' for st in steps):
        # 흐름 그림 단계가 없으면 메모 앞에 짧게 넣어요
        at = next((i for i, st in enumerate(steps) if st['view'] in ('memo', 'vocab', 'review')), len(steps))
        steps.insert(at, {'view': 'flow', 'say': '자, 지금까지 본 내용을 그림으로 한번 정리해 보자. ' + ' '.join(f"{f['k']}, {f['text']}." for f in flow), 'show': [f['id'] for f in flow]})

    pr = raw.get('practice') or {}
    practice = {
        'grammar': [{k: (clean(g.get(k)) if k != 'n' else g.get(k)) for k in ('n', 'q', 'a', 'why') if g.get(k) not in (None, '')} for g in (pr.get('grammar') or []) if isinstance(g, dict) and g.get('q')],
        'blanks': [{k: (clean(b.get(k)) if k != 'n' else b.get(k)) for k in ('n', 'q', 'a') if b.get(k) not in (None, '')} for b in (pr.get('blanks') or []) if isinstance(b, dict) and b.get('q')],
    }
    title = clean(raw.get('title'))[:90] or clean(job.get('title')) or (kinds.NAMES.get(kinds.kind_of(job.get('options') or {})) or '지문 강의')
    script = {
        'version': 1,
        'title': title,
        'source': clean(job.get('source')),
        'sentences': sentences,
        'summary': summary,
        'flow': flow,
        'memo': memo,
        'vocab': vocab,
        # 단어 시험 노트 (1.6.0 엔진부터): 지문의 단어와 숙어 20~30개
        'words': tidy_words(raw.get('words'), nset),
        'exam': exam,
        'practice': practice,
        'steps': steps,
    }
    if kind:
        script['kind'] = kind
        if kinds.LABELS.get(kind):
            script['labels'] = dict(kinds.LABELS[kind])
    if questions:
        script['questions'] = questions
    if answer_review:
        script['answer_review'] = answer_review
    return script, warnings


class ScriptError(Exception):
    pass


def claude_error(e, model):
    """anthropic 오류를 선생님이 읽을 한국어 안내로 바꿔요. 모르는 오류면 None"""
    import anthropic

    if isinstance(e, anthropic.AuthenticationError):
        return ScriptError('Claude API 키가 맞지 않아요. 제작 엔진 설정에서 키를 확인해 주세요.')
    if isinstance(e, anthropic.PermissionDeniedError):
        return ScriptError('Claude API 키에 이 모델을 쓸 권한이 없어요.')
    if isinstance(e, anthropic.NotFoundError):
        return ScriptError(f'Claude 모델 이름({model})을 찾지 못했어요. 엔진 설정에서 모델을 바꿔 주세요.')
    if isinstance(e, anthropic.RateLimitError):
        return ScriptError('Claude API 사용 한도에 걸렸어요. 잠시 뒤 다시 시도해 주세요.')
    if isinstance(e, anthropic.BadRequestError):
        m = str(e)
        if 'credit' in m.lower() or 'balance' in m.lower():
            return ScriptError('Claude API 크레딧이 없어요. console.anthropic.com → Billing에서 크레딧을 충전해 주세요. Claude 앱 구독과는 따로예요.')
        if 'workspace' in m.lower():
            return ScriptError('이 Claude API 키는 작업 공간(Workspace)이 정해져 있지 않아요. Claude Console에서 키를 새로 만들 때 Workspace를 Default로 골라 주세요.')
        return ScriptError(f'Claude가 요청을 거절했어요: {m[:300]}')
    if isinstance(e, anthropic.APIConnectionError):
        return ScriptError('Claude에 연결하지 못했어요. 인터넷을 확인해 주세요.')
    if isinstance(e, anthropic.APIStatusError):
        return ScriptError(f'Claude 쪽에서 문제가 생겼어요 ({e.status_code}). 잠시 뒤 다시 시도해 주세요.')
    return None


# ------------------------------------------------------------ 자료 검토
# 교과서·부교재·시험지에서 붙여 넣은 자료에는 쪽 번호, 문제, 지시문, 어휘 풀이 같은 것이 섞여 있어요.
# 대본을 쓰기 전에 Claude가 문장을 한 번 훑어 본문이 아닌 문장은 빼고, 문장에 붙은 소제목은 떼어요.
REVIEW_TOOL = {
    'name': 'review_material',
    'description': '붙여 넣은 자료에서 손볼 문장(본문이 아닌 문장, 소제목, 군더더기)을 알려 준다.',
    'input_schema': {
        'type': 'object',
        'required': ['items'],
        'properties': {
            'items': {
                'type': 'array',
                'description': '손볼 문장만. 없으면 빈 배열',
                'items': {
                    'type': 'object',
                    'required': ['n', 'action'],
                    'properties': {
                        'n': {'type': 'integer', 'description': '문장 번호'},
                        'action': {'type': 'string', 'enum': ['drop', 'heading', 'head_prefix', 'cut']},
                        'text': {'type': 'string', 'description': 'head_prefix: 문장 맨 앞에 붙은 소제목 글자 그대로. cut: 문장 안에서 지울 군더더기 글자 그대로'},
                        'why': {'type': 'string', 'description': '짧은 이유 (쪽 번호, 문제, 지시문, 어휘 풀이, 그림 설명, 출처, 한국어 등)'},
                    },
                },
            },
        },
    },
}
REVIEW_SYSTEM = """너는 한국 고등학교 영어 교재 편집자다. 선생님이 교과서·부교재·시험지에서 복사해 붙여 넣은 자료를 문장 단위로 나눠 번호를 붙여 두었다.
이 중에서 판서 강의로 설명할 영어 본문만 남기려고 한다. 번호 문장을 하나씩 보고, 손볼 문장만 items 에 적는다. 손볼 것이 없으면 items 를 빈 배열로 낸다.
- drop: 본문이 아닌 문장. 쪽 번호·줄 번호·단원 번호만 있는 것, 문제와 발문(Q1. What is the main idea?, 다음 글의 주제로 …), 선택지, 활동 지시문(Read the text and answer the questions.), 학습 목표, 어휘 풀이(fossil: 화석), 그림·표·사진 설명, 출처·저작권 표시, 한국어 설명. why 에 짧은 이유.
- heading: 문장 전체가 소제목·단원 제목·글 제목인 것 (Lesson 3, Part 2, The Power of Habit, Why We Sleep). 바로 뒤 본문의 제목이 된다.
- head_prefix: 본문 문장 맨 앞에 소제목이 띄어쓰기나 줄바꿈 없이 붙어 있는 것. text 에 소제목 글자만 원문 그대로 적는다.
- cut: 본문 문장 안에 끼어든 군더더기(줄 번호, 각주 기호 *, 문단 번호 [1], 쪽 번호). text 에 지울 글자만 원문 그대로, 한 항목에 하나씩.
- 글쓴이가 독자에게 던지는 질문, 대화문, 인용문, 예시 목록은 본문이니 남긴다. 수능·모의고사 지문 속 ①~⑤ 같은 어법 표시와 (A), (B), (C) 표시는 지우지 않는다.
- 본문 글자는 한 글자도 고치지 않는다. 확실하지 않으면 손대지 않는다."""


def review_material(client, model, pairs, log=None):
    """[(소제목, 문장)] 을 Claude가 검토한 대로 고쳐요. (새 목록, 검토 정보 또는 None)"""
    if not pairs:
        return pairs, None
    lines = []
    for i, (h, s) in enumerate(pairs):
        if h:
            lines.append(f'(소제목: {h})')
        lines.append(f'{i + 1}. {s}')
    user = '[문장]\n' + '\n'.join(lines)
    msg, block = claude.call_tool(client, model=model, system=REVIEW_SYSTEM, user=user, tool=REVIEW_TOOL, max_tokens=6000, log=log)
    if not block:
        return pairs, None
    raw = block.input if isinstance(block.input, dict) else json.loads(block.input)
    acts = {}
    for it in raw.get('items') or []:
        if not isinstance(it, dict):
            continue
        try:
            n = int(it.get('n'))
        except (TypeError, ValueError):
            continue
        if 1 <= n <= len(pairs) and it.get('action') in ('drop', 'heading', 'head_prefix', 'cut'):
            acts.setdefault(n, []).append(it)
    if not acts:
        return pairs, None
    out, removed, cuts, heads = [], [], [], 0
    carry = ''  # 빠진 문장이나 소제목 문장에 붙어 있던 소제목은 다음 문장으로 넘겨요
    for i, (h, s) in enumerate(pairs):
        h = ' · '.join(x for x in (carry, h) if x)
        carry = ''
        mine = acts.get(i + 1) or []
        kinds = {a['action'] for a in mine}
        if 'drop' in kinds:
            why = next((clean(a.get('why')) for a in mine if a['action'] == 'drop' and a.get('why')), '') or '본문 아님'
            removed.append({'text': s[:160], 'why': why[:30]})
            carry = h
            continue
        if 'heading' in kinds and len(s.split()) <= 15:
            carry = ' · '.join(x for x in (h, s.rstrip('.:')) if x)
            heads += 1
            continue
        for a in mine:
            if a['action'] == 'head_prefix' and a.get('text'):
                cut = strip_heading(s, a['text'])
                if cut:
                    h = ' · '.join(x for x in (h, cut[0]) if x)
                    s = cut[1]
                    heads += 1
            elif a['action'] == 'cut':
                t = clean(a.get('text'))
                # 어법 표시(①~⑤)와 (A)(B)(C)는 지우지 않아요. 낱말 일부(1995 속 5)는 지우지 않게 앞뒤를 봐요
                if t and len(t) <= 20 and not re.fullmatch(r'[①-⑳]|\([A-E]\)', t):
                    pat = (r'(?<!\w)' if re.match(r'\w', t) else '') + re.escape(t) + (r'(?!\w)' if re.search(r'\w$', t) else '')
                    s2 = clean(re.sub(pat, ' ', s, count=1))
                    if s2 != s and s2:
                        s = s2
                        cuts.append(t)
        out.append((h, s))
    # 끝에 남은 소제목(carry)은 뒤에 본문이 없어서 버려요
    if not (removed or heads or cuts):
        return pairs, None
    # 본문을 너무 많이 빼면 검토를 믿지 않아요
    if (len(out) < 3 <= len(pairs)) or len(out) < len(pairs) * 0.25:
        if log:
            log(f'  · 자료 검토가 문장을 너무 많이 빼서({len(pairs)}개 중 {len(removed)}개) 검토 없이 만들어요', 'warn')
        return pairs, None
    info = {'removed': removed, 'headings': heads, 'cuts': cuts[:20]}
    return out, info


def generate(job, settings, academy, on_progress=None, style=None, log=None, on_review=None, solve=None):
    from .tts import is_expressive

    """Claude에게 대본을 받아 다듬어서 돌려줘요. (script, warnings, usage)"""
    import anthropic

    key = (settings.get('claude_key') or '').strip()
    if not key:
        raise ScriptError('Claude API 키가 없어요. 제작 엔진 설정에서 넣어 주세요.')
    dropped = []  # 쪽 번호·어휘 풀이·한글 줄
    kind = kinds.kind_of(job.get('options'))
    free = kind in kinds.FREE
    speakers = None
    if free:
        # 문법 강의: 선생님 자료(설명, 예문, 문제)를 그대로 Claude에게 줘요. 예문·풀이 문장은 Claude가 써요
        pairs = []
        if len(clean(job.get('passage') or '')) < 10:
            raise ScriptError('문법 자료나 문제가 비어 있어요.')
    elif kind == 'ms_dialogue':
        turns = kinds.split_dialogue(job.get('passage') or '')
        pairs = [(h, t) for h, _, t in turns]
        speakers = [sp for _, sp, _ in turns]
        if not pairs:
            raise ScriptError('대화문에서 영어로 된 말을 찾지 못했어요. "A: …"처럼 말한 사람과 말을 한 줄에 하나씩 넣어 주세요.')
    else:
        pairs = split_passage(job.get('passage') or '', dropped)
        if not pairs:
            raise ScriptError('지문에서 영어 문장을 찾지 못했어요.')
    client = anthropic.Anthropic(api_key=key, max_retries=4, timeout=900)
    model = settings.get('claude_model') or 'claude-sonnet-5-5'
    # 자료 검토: 본문이 아닌 문장 빼기, 문장에 붙은 소제목 떼기 (실패해도 검토 없이 계속 만들어요)
    # 대화문과 문법 강의는 검토하지 않아요 (말한 사람 줄, 한국어 설명, 문제 글이 지문이 아니라서 빠지면 안 돼요)
    material = None
    try:
        if (job.get('options') or {}).get('review', True) is not False and kind not in kinds.NO_REVIEW:
            if on_review:
                on_review()
            pairs, material = review_material(client, model, pairs, log=log)
    except anthropic.APIError as e:
        err = claude_error(e, model)
        if isinstance(e, (anthropic.AuthenticationError, anthropic.PermissionDeniedError, anthropic.NotFoundError)) or (err and '크레딧' in str(err)) or (err and 'Workspace' in str(err)):
            raise err
        if log:
            log(f'  · 자료 검토를 건너뛰어요: {err or e}', 'warn')
    except Exception as e:  # 검토가 이상하게 끝나도 강의는 만들어요
        if log:
            log(f'  · 자료 검토를 건너뛰어요: {e}', 'warn')
    # 검수 화면에 보여 줄 자료 검토 결과: 소제목 수, 뺀 줄·문장, 지운 군더더기
    material = {
        'headings': sum(1 for h, _ in pairs if h),
        'removed': dropped + ((material or {}).get('removed') or []),
        'cuts': (material or {}).get('cuts') or [],
    }
    if not (material['headings'] or material['removed'] or material['cuts']):
        material = None
    system, user, sents, tr, chars, heads = build_prompt(job, academy, style, expressive=is_expressive(settings), pairs=pairs, speakers=speakers, solve=solve)
    if not sents and not free:
        raise ScriptError('지문에서 영어 문장을 찾지 못했어요.')
    if len(sents) > 40:
        raise ScriptError(f'문장이 {len(sents)}개라 한 강의로는 너무 길어요. 새 강의에서 "나눠서 만들기"를 켜서 소제목·문단마다 나눠 만들어 주세요.')
    expect = chars * 4.2 + (len(sents) or 10) * 1300 + 2500  # 대략적인 결과 길이 (진행률 표시용, 끊어 읽기 덩어리와 단어 목록 포함)
    tick = {'last': 0, 'got': 0}

    def on_event(ev):
        if getattr(ev, 'type', '') == 'input_json':
            tick['got'] += len(getattr(ev, 'partial_json', '') or '')
            now = time.time()
            if on_progress and now - tick['last'] > 3:
                tick['last'] = now
                on_progress(min(95, 5 + int(90 * tick['got'] / expect)))

    try:
        msg, block = claude.call_tool(client, model=model, system=system, user=user, tool=TOOL, max_tokens=40000, stream=True, on_event=on_event, log=log)
    except anthropic.APIError as e:
        err = claude_error(e, model)
        if err:
            raise err
        raise
    if msg.stop_reason == 'max_tokens':
        raise ScriptError('대본이 너무 길어서 중간에 끊겼어요. 강의 길이를 줄여서 다시 만들어 주세요.')
    if not block:
        raise ScriptError('Claude가 대본을 돌려주지 않았어요. 다시 시도해 주세요.')
    raw = block.input if isinstance(block.input, dict) else json.loads(block.input)
    try:
        script, warnings = finalize(raw, None if free else sents, tr, job, heads, speakers=speakers)
    except ValueError as e:
        raise ScriptError(f'대본을 만들지 못했어요: {e} 다시 시도해 주세요.')
    script['generated_by'] = model
    if material:
        script['material'] = material
    total = sum(len(s['say']) for s in script['steps'])
    script['call_names'] = (job.get('options') or {}).get('call_names', True) is not False
    if total < chars * 0.6:
        warnings.append(f'대본이 짧아요 ({total}자, 목표 {chars}자).')
    usage = getattr(msg, 'usage', None)
    return script, warnings, usage
