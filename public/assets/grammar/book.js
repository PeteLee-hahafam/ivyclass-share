// 아이비 그래머 교재 편성 (11/11 원장님: 문법 교재를 3권으로 만들고, 강의도 거기에 맞춰 찍어요)
// 한 강 = 개념 강의(10분에서 20분) 한 편 + 개념 정리(필기) + 문제(유형별) + 확인. 부가 끝나면 문제 풀이 강의를 붙일 수 있어요.
// cs 는 아이비 그래머 개념 번호. 첫 번째가 그 강의 대표 개념이고, 강의에는 이 번호(gr_cid)를 적어요.
// 강 제목과 차례는 인쇄 교재(아이비 그래머 LEVEL 1, 2, 3)와 같게 둬요. 차례를 바꾸거나 강을 합치고 나눌 때는 이 파일을 고치고 강의 자료(lessons.js)를 다시 뽑아요. 빠진 개념이나 두 번 들어간 개념은 화면의 '교재 편성' 맨 위에 알려 줘요
// 차례의 뼈대 (11/11): 낱말(품사) → 구(준동사) → 절. 명사, 형용사, 부사 세 가지 노릇을 낱말, 구, 절이 차례로 맡는다는 한 줄기로 이어요.
//  - 5형식과 사역, 지각동사는 목적격보어 자리에 준동사가 들어가서 준동사 뒤에 둬요
//  - 분사구문은 부사절을 줄인 것이라 부사절 바로 뒤에 둬요 (준동사 3 분사에서 이어져요)
// 11/13: 1권은 인쇄 교재(아이비 그래머 LEVEL 1)와 같은 차례예요. 여덟 가지 품사를 차례로 배우고, 문장의 형식은 동사 뒤에 둬요. 형용사와 부사를 두 강으로 나누고 접속사 강을 넣어서 18강
// 11/11 원장님: 품사를 알아야 문장 구조를 알 수 있어서 품사가 문장의 형식보다 앞에 와요. 기존 문법 교재처럼 학년 순서로 흩지 않고 주제별로 모아요. to부정사, 동명사, 분사는 준동사로 합치고 관계사는 관계사끼리 다 모아요
import { lecKindTag } from '../shelf.js';

export const BOOK = [
  { vol: 1, name: '1권 단어와 문장', sub: '낱말이 문장에서 맡는 자리: 여덟 가지 품사(명사, 대명사, 동사, 형용사, 부사, 전치사, 접속사, 감탄사)와 문장의 형식, 문장의 종류', parts: [
    ['품사와 문장 성분', [
      ['품사와 문장 성분', ['foundation']],
    ]],
    ['명사', [
      ['명사와 관사', ['noun_kind', 'noun_plural', 'uncountable', 'article_a', 'article_the', 'article_zero']],
    ]],
    ['대명사', [
      ['대명사', ['personal', 'possessive', 'demonstrative', 'impersonal']],
      ['부정대명사와 재귀대명사', ['indefinite', 'one_other', 'each_every', 'reflexive', 'reflexive_idiom']],
    ]],
    ['동사', [
      ['be동사의 현재형과 과거형', ['be_form', 'be_present', 'be_past', 'be_contract']],
      ['be동사의 부정문과 의문문', ['be_negative', 'be_question']],
      ['일반동사의 현재형', ['verb_present']],
      ['일반동사의 과거형', ['verb_past']],
      ['일반동사의 부정문과 의문문', ['verb_negative', 'verb_question']],
      ['1형식, 2형식, 감각동사', ['pattern_identify', 'pattern12', 'there', 'sensory']],
      ['3형식, 4형식', ['pattern34', 'transitive']],
    ]],
    ['형용사', [
      ['형용사', ['adjective', 'adjective_order', 'quantity']],
      ['비교급과 최상급', ['compare_forms', 'comparative', 'superlative']],
    ]],
    ['부사', [
      ['부사', ['adverb', 'frequency']],
    ]],
    ['전치사', [
      ['전치사', ['prep_time', 'prep_place', 'prep_mixed']],
    ]],
    ['접속사', [
      // 3권에서 깊이 배우는 개념을 1권에서 먼저 맛보는 강이에요. 개념은 3권 것을 빌려 쓰고, 강 번호는 따로 둬요 (세 번째 칸)
      ['접속사', ['coordinate', 'time_clause', 'reason_clause', 'condition_clause'], 'conj_basic'],
    ]],
    ['감탄사와 문장의 종류', [
      ['의문사 의문문', ['wh']],
      ['명령문, 감탄문과 감탄사, 부가의문문', ['imperative', 'lets', 'exclamation', 'tag', 'negative_question']],
    ]],
    // 11/27 보충 강: 기존 강 번호와 쪽을 바꾸지 않으려고 권 맨 끝에 붙여요 (한정사, 수사, There is·are). 문제은행 개념 번호가 아직 없어서 새 번호(determiner 등)로 써요
    ['보충: 한정사, 수사, There is·are', [
      ['한정사', ['determiner']],
      ['수사와 숫자 읽고 쓰기', ['numeral']],
      ['There is, There are', ['there_full']],
    ]],
  ] },
  { vol: 2, name: '2권 동사와 준동사', sub: '동사가 바뀌는 법(시제, 조동사, 수동태)과 동사가 다른 품사 노릇을 하는 법(준동사)', parts: [
    ['시제', [
      ['현재, 과거, 미래', ['simple', 'past_time', 'future']],
      ['진행형', ['progressive', 'progressive_present', 'progressive_past']],
      ['현재완료의 형태', ['present_perfect', 'perfect_form']],
      ['현재완료의 네 가지 쓰임', ['perfect_continue', 'perfect_experience', 'perfect_complete', 'perfect_result', 'past_vs_perfect']],
      ['과거완료, 미래완료, 완료진행', ['past_perfect', 'future_perfect', 'perfect_progressive', 'tense_mixed']],
    ]],
    ['조동사', [
      ['can, may', ['modal_basic', 'can', 'may']],
      ['must, should', ['must', 'modal_mustnot', 'should']],
      ['had better, used to, would like to', ['better', 'used_to', 'modal_would_like']],
      ['조동사 + have p.p.', ['modal_perfect']],
    ]],
    ['수동태', [
      ['수동태의 기본', ['passive_basic', 'passive_tense']],
      ['수동태의 여러 형태', ['passive_question', 'passive_modal', 'passive_special']],
    ]],
    ['준동사 1: to부정사', [
      ['to부정사의 형태와 명사적 쓰임', ['inf_form', 'inf_noun']],
      ['to부정사의 형용사적, 부사적 쓰임', ['inf_adj', 'inf_adv']],
      ['to부정사 구문', ['inf_wh', 'dummy_it', 'inf_subject', 'too_enough', 'it_takes']],
      ['be to, seem to', ['be_to', 'seem']],
    ]],
    ['준동사 2: 동명사', [
      ['동명사의 형태와 쓰임', ['ger_form', 'ger_role']],
      ['동명사와 to부정사를 목적어로', ['verb_complement', 'ger_verb_object', 'inf_verb_object']],
      ['동명사 표현과 -ing 구별', ['ger_idiom', 'ger_prep', 'ing_distinction']],
    ]],
    ['준동사 3: 분사', [
      ['현재분사와 과거분사', ['participles', 'emotion']],
      ['준동사의 의미상 주어, 시제, 태', ['ger_subject', 'verbal_tense', 'verbal_voice']],
    ]],
    ['준동사가 들어가는 문장: 5형식', [
      ['5형식', ['pattern5']],
      ['사역동사와 지각동사', ['causative']],
      ['4형식, 5형식의 수동태', ['passive45', 'passive_no', 'passive_mixed']],
    ]],
    ['보충: 의문문과 부정문', [
      ['의문문과 부정문 총정리', ['qn_review']],
    ]],
  ] },
  { vol: 3, name: '3권 절과 특수 구문', sub: '문장이 다른 문장 속에서 명사, 형용사, 부사 노릇을 하는 법(절)과 가정법, 특수 구문', parts: [
    ['문장을 잇는 말', [
      ['상관접속사', ['coordinate', 'correlative', 'imperative_and']],
    ]],
    ['명사절', [
      ['명사절과 간접의문문', ['that_noun', 'if_whether', 'indirect']],
    ]],
    ['형용사절: 관계사', [
      ['관계대명사 who, which, that', ['rel_pronoun', 'rel_subject', 'rel_object', 'rel_possessive', 'rel_agree']],
      ['관계대명사의 생략, that, what', ['rel_omit', 'rel_that', 'rel_what', 'rel_distinction']],
      ['전치사 + 관계대명사, 계속적 용법', ['rel_prep', 'rel_continue']],
      ['관계부사', ['rel_adverb', 'rel_adv_omit']],
      ['복합관계사', ['compound_pronoun', 'compound_adverb', 'relative_mixed']],
    ]],
    ['부사절과 분사구문', [
      ['부사절 1: 시간, 이유, 조건', ['time_clause', 'reason_clause', 'condition_clause']],
      ['부사절 2: 양보, 결과, 목적', ['concession', 'so_result', 'so_purpose']],
      ['접속부사와 절의 정리', ['link_adverb', 'advclause_mixed', 'nounclause_mixed']],
      ['분사구문 만들기', ['pc_make', 'pc_negative', 'pc_convert']],
      ['분사구문 심화', ['pc_tense', 'pc_independent', 'with_part']],
    ]],
    ['가정법', [
      ['가정법 과거', ['hyp_past', 'hyp_present', 'hyp_convert']],
      ['I wish, as if, without', ['wish_past', 'asif_past', 'without_past']],
      ['가정법 과거완료', ['hyp_perfect', 'wish_perfect', 'wish_pastperfect', 'asif_pastperfect', 'without_perfect']],
      ['혼합 가정법과 가정법 정리', ['hyp_mixed', 'hyp_review']],
    ]],
    ['비교, 일치, 화법, 특수 구문', [
      ['비교 구문', ['equal', 'multiple', 'super_convert', 'compare_mixed']],
      ['수 일치', ['number_agreement', 'noun_number']],
      ['시제 일치와 화법', ['tense_agreement', 'reported']],
      ['강조와 도치', ['emphasis', 'inversion']],
      ['생략, 동격, 병렬, 부정', ['ellipsis', 'apposition', 'parallel', 'negation', 'insertion', 'special_mixed']],
    ]],
    ['보충: it 의 쓰임', [
      ['it 의 여러 가지 쓰임', ['it_forms']],
    ]],
  ] },
];
// 개념서에서 강이 시작하는 쪽 (11/24 원장님 '강의를 학년이 아니라 교재 진도대로, 페이지랑 맞춰서'). 12/1 배포 개념서 세 권의 차례 쪽을 기준으로 해요.
// 교재를 다시 짜서 쪽이 바뀌면 여기도 같이 고쳐요 (여백개선 판으로 바꾸면 그 판 차례로)
// 12/17: 그래머마스터 v33 최종본(조판 규격판, 교재 가지 70e072a) 개념서의 강 번호가 찍힌 쪽으로 바꿈
export const PAGES = {
  1: [4, 8, 12, 16, 21, 26, 30, 34, 39, 43, 48, 52, 57, 62, 67, 72, 77, 82],
  2: [4, 9, 14, 18, 22, 26, 30, 34, 39, 44, 48, 53, 57, 61, 65, 69, 73, 78, 83, 88, 93, 98, 102],
  3: [4, 8, 13, 17, 22, 26, 32, 37, 43, 48, 54, 59, 64, 69, 74, 79, 85, 90, 96, 102, 107],
};
// 강 목록 (권, 부, 강 번호를 붙여요). 강 번호는 권마다 1부터. page 는 개념서에서 그 강이 시작하는 쪽
export const LESSONS = BOOK.flatMap((b) => {
  let n = 0;
  // 세 번째 칸이 있으면 그것이 강 번호(id)이고, 그 강의 개념은 다른 강에서 빌려 온 것이에요 (borrowed)
  return b.parts.flatMap(([part, ls], pi) => ls.map(([title, cs, own]) => {
    n += 1;
    return { vol: b.vol, part, pi: pi + 1, n, title, cs, id: own || cs[0], borrowed: !!own, page: (PAGES[b.vol] || [])[n - 1] || null };
  }));
});
// 강의가 교재의 어느 강인지: 강의에 적힌 개념 번호(gr_cid)로, 없으면 강의 제목이 강 제목과 같거나 'n권 m강'이 적혀 있으면 그 강
const normT = (t) => String(t || '').toLowerCase().replace(/[\s,.:()]+/g, '');
function lessonFromTitle(title) {
  const t = String(title || '');
  const m = t.match(/(\d)\s*권\s*(\d{1,2})\s*강/);
  if (m) {
    const hit = LESSONS.find((x) => x.vol === Number(m[1]) && x.n === Number(m[2]));
    if (hit) return hit;
  }
  const nt = normT(t);
  const same = nt && LESSONS.find((x) => normT(x.title) === nt);
  if (same) return same;
  // 강 제목의 일부만 다룬 예전 강의 ('관계대명사 what' → 3권 4강 '관계대명사의 생략, that, what'): 제목 낱말이 모두 든 강이 하나뿐이면 그 강
  const words = t.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[\s,]+/).filter((w) => w.length >= 2);
  const hits = words.length ? LESSONS.filter((x) => words.every((w) => x.title.toLowerCase().includes(w))) : [];
  return hits.length === 1 ? hits[0] : null;
}
export function lessonForLecture(l) {
  const cid = l && l.options && l.options.gr_cid;
  if (cid) {
    const own = LESSONS.find((x) => x.id === cid);
    if (own) return own;
    const candidates = LESSONS.filter((x) => x.cs.includes(cid));
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      // 1권 접속사는 3권 개념을 빌려 써요. 공통 개념만으로 첫 강을 고르면 권과 쪽이 달라져요.
      const titled = lessonFromTitle(l.title);
      if (titled && candidates.includes(titled)) return titled;
      const originals = candidates.filter((x) => !x.borrowed);
      return originals.length === 1 ? originals[0] : null;
    }
  }
  return lessonFromTitle(l && l.title);
}
// 대표 개념 번호로 그 강을 찾아요 (과제 내기에서 강의의 개념 문제를 함께 고를 때)
export const lessonOf = (cid) => LESSONS.find((l) => l.id === cid) || null;

// 아이비 그래머 강의 이름 (선생님 화면과 학생 앱이 같이 써요): '아이비 그래머 2권 03강 현재완료의 형태'.
// 강의 목록 쪽 자료는 options 대신 gr_cid 만 올 수도 있어서 둘 다 봐요
const isGrSrc = (l) => /^\s*아이비\s*그래머/.test((l && l.source) || '');
const optsOf = (l) => {
  const o = l && l.options;
  if (o && typeof o === 'object') return o;
  try { return o ? JSON.parse(o) || {} : {}; } catch { return {}; }
};
export const grLesson = (l) => (isGrSrc(l) ? lessonForLecture({ ...l, options: { ...optsOf(l), ...(l.gr_cid ? { gr_cid: l.gr_cid } : {}) } }) : null);
// 꼬리표 없는 이름 (목록이 꼬리표를 색 칸으로 따로 그릴 때)
export const grLectureBase = (l) => {
  const x = grLesson(l);
  return x ? `아이비 그래머 ${x.vol}권 ${String(x.n).padStart(2, '0')}강 ${x.title}` : (l && l.source) || (l && l.title) || '';
};
// 모의고사·부교재 강의는 앞에 [풀이]·[내신] (11/30 원장님, shelf.js lecKindTag)
export const grLectureName = (l) => {
  const t = lecKindTag(l);
  return t ? `[${t}] ${grLectureBase(l)}` : grLectureBase(l);
};
export const grLectureSub = (l) => {
  if (!(l && l.source)) return '';
  const x = grLesson(l);
  const flat = (t) => String(t || '').replace(/[\s,.:()]+/g, '');
  return x && (/^\s*문법\s*\d\s*권\s*\d{1,2}\s*강/.test(l.title || '') || flat(l.title) === flat(x.title)) ? '' : l.title || '';
};

// 과정 (11/28 원장님 '강의, 문법 교재, 문법 자료가 따로 놀지 않게. 나중에 고등 책도 개념교재, 문제교재, 강의, 문법문제, 수능문제로 잡을 것').
// 과정마다 한 강에 붙는 자료(res)를 적어 둬요. 강 화면(#/grammar/l/강 번호)은 이 목록대로 칸을 보여 줘요. 고등 과정은 BOOK 처럼 차례를 더하고 여기에 한 줄 더하면 돼요
//   concept 개념교재(교재 원고), work 문제교재(강마다 유형별 문제), lecture 개념 강의, bank 문법 문제(1차 직접 만든 문제, 2차 자료실 재편성), csat 수능 문제(고등)
export const SERIES = [
  { id: 'mid', name: '아이비 그래머', sub: '중등 문법 3권', vols: [1, 2, 3], res: ['concept', 'work', 'lecture', 'bank'] },
];
export const seriesOf = (l) => SERIES.find((s) => s.vols.includes(l.vol)) || SERIES[0];
export const lessonById = (id) => LESSONS.find((l) => l.id === id) || null;
// 개념이 든 강 (빌려 온 강보다 원래 강이 먼저)
export const lessonOfConcept = (cid) => LESSONS.find((l) => !l.borrowed && l.cs.includes(cid)) || LESSONS.find((l) => l.cs.includes(cid)) || null;
export const lessonName = (l) => `${l.vol}권 ${l.n}강 ${l.title}`;
export const groupIdOf = (l) => `b${l.vol}p${l.pi}`;
