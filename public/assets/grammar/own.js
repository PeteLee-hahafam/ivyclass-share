// 아이비 그래머 직접 만든 문제 은행 (11/27 원장님: 시중 문제집 쪽을 그림으로 잘라 붙이지 말고, 번호와 모양이 하나로 이어진 글자 문제를 따로 만들어 두기).
// 문제는 own_bank.js (grammar_bank/*.json 에서 grammar_bank/build.py 로 만들어요)에 있고, 자료실에서 받은 문제와 같은 모양으로 끼워 넣어요.
// - q 줄, 글자(txt), 정답(key, 표시 'own'), 해설(sol), 찾기 글자(qt), 개념과 묶음(cat)을 받은 자료 파일에 더해요
// - 문항 번호는 문제지 차례(1번, 2번)만 보이고 원래 번호는 없어요
import { OWN } from './own_bank.js';
import { OWN_CONCEPTS } from './own_concepts.js';
import { NOPICK, NOPICK_BANK, fiveChoiceOk, ownCid } from './question_selection.js';
export { ownCid };
import { BOOK, LESSONS } from './book.js';
// 내신 기출 (11/28 원장님이 주신 중1, 중2, 중3 기출 문제를 같은 모양으로 편집): 1차로 함께 보여요. 한 줄: [번호, 단계, 개념, 형태, 발문, 문제 글, 정답 칸, 해설, 학년]
import { KC, KC_ALIAS, KC_REBUILT_IDS } from './kc_bank.js';
// 겹쳐서 빠진 기출 번호는 같은 문항으로 남은 번호로 바꾸고, 둘 다 있으면 한 번만 (GPT #1100: 저장한 문제지가 줄지 않게, 고치기·내기·인쇄 공용)
export const sameQids = (ids) => [...new Set(ids.map((id) => KC_ALIAS[id] || id))];
// 원본과 대조하지 못해 문맥으로 채운 재구성 문항: 교사 화면에 표시하고 자동 선택에서 빼요 (GPT #1100)
export const REBUILT = new Set(KC_REBUILT_IDS);
export const KC_SRC = 'IVK';
// 원장님 교재 It's My Own English Grammar Level 1~3 답지 (11/28 한글 파일을 같은 모양으로 편집). 한 줄 모양은 KC 와 같아요 (마지막 칸은 레벨)
import { LV } from './lv_bank.js';
export const LV_SRC = 'IVL';
// 1차 = 아이비 그래머 직접 만든 문제 + 내신 기출 + 원장님 교재(Level 1~3). 2차 = 자료실 재편성
export const FIRST = new Set(['IV', 'IVK', 'IVL']);
const KCL = [...KC.map((k) => [k, KC_SRC]), ...LV.map((k) => [k, LV_SRC])];
// 원장님 12/6: 5지선다와 서술형만. 은행 문항 가운데 ①~⑤ 다섯이 없는 선택형은 새 문제지·연습에서 빼요 (이미 낸 숙제는 그대로)
for (const [k] of KCL) if (!fiveChoiceOk(k[5], k[6])) NOPICK_BANK.add(k[0]);
for (const o of OWN) if (!ownCid(o) || !fiveChoiceOk(o[5], [['', o[6] || 'word', o[7], o[8]]])) NOPICK_BANK.add(o[0]);
const plain = (t) => String(t || '').replace(/<\/?u>/g, '');

export const OWN_SRC = 'IV';
const KIND_OF = { choice: 'choice', word: 'word', sentence: 'sentence', ox: 'ox' };

// OWN 한 줄: [id, 단계, 개념들, 형태들, 지시문, 문제 글, 답 종류, 정답, 같이 맞는 답들, 해설]
export const OWN_TXT = [...OWN.map((o) => [o[0], o[5]]), ...KCL.map(([k]) => [k[0], k[5]])];
const ownKey = () => Object.fromEntries([...OWN.map((o) => [o[0], ['own', [['', KIND_OF[o[6]] || 'other', o[7], o[8] || [], '']], o[9] || '', 'high', '']]), ...KCL.map(([k]) => [k[0], ['own', k[6], k[7] || '', 'high', '']])]);
const ownSol = () => Object.fromEntries([...OWN.map((o) => [o[0], ['text', '', 0, 0, o[9] || '', []]]), ...KCL.map(([k]) => [k[0], ['text', '', 0, 0, k[7] || '', []]])]);
const ownQt = () => Object.fromEntries([...OWN.map((o) => [o[0], String(o[5]).slice(0, 500)]), ...KCL.map(([k]) => [k[0], plain(k[5]).slice(0, 500)])]);
// 개념을 비운 문항도 기존 문제지에서 본문과 정답을 다시 읽을 수 있게 행을 남겨요.
const ownRows = () => [...OWN.map((o) => {
  const cid = ownCid(o);
  return [o[0], OWN_SRC, 0, cid ? `${OWN_SRC}-${cid}` : '', o[1], 'pure_scope', 1, cid ? [cid] : [], o[3], [], '', 0, 0, '', 0, 0, 0, o[4] || ''];
}),
  ...KCL.map(([k, src]) => [k[0], src, 0, `${OWN_SRC}-${k[2]}`, k[1], 'pure_scope', 1, [k[2]], [k[3]], [], '', 0, 0, '', 0, 0, 0, k[4] || ''])];


// ---------------------------------------------------------------- 2차 자료 (자료실의 옛 문제를 같은 모양으로 재편성)
// 1차는 아이비 그래머 직접 만든 문제, 2차는 자료실 문제를 글자 문제로 새로 쓴 것이에요. 사진(잘라 온 그림)은 어디에도 나가지 않아요.
// 원장님 12/4 '사진은 절대 안 된다. 전부 옮겨서 새로 만들어라': 엔진의 '글자로 새로 만들기'(rt 자료, grammar_retype.py)가
//   사진을 보고 발문, 문제 글, 정답, 해설을 새로 써요. rt 에서 뺀 문항(drop)과 확인이 필요한 문항(check)은 보이지 않아요.
// rt 에 아직 없는 문항은 예전처럼 글자가 깨끗한 객관식(괄호 안 둘 중 고르기)만 ___ 와 ①②로 다시 짜서 보여요. 그 밖의 문항은 rt 가 쓸 때까지 안 보여요
export const SECOND = { txt: new Map(), key: new Map(), sol: new Map(), n: 0 };
export const TXT_ALL = new Map(OWN_TXT);
let KEYREF = null;
let SOLREF = null;
export const mergeTxt = (extra) => {
  for (const [k, v] of extra || []) TXT_ALL.set(k, v);
  return TXT_ALL;
};
const CIRC = ['①', '②', '③', '④', '⑤'];
function cleanMc(raw) {
  let t = String(raw || '').replace(/[◆■□▶●★☆]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^[A-Z]?\d{1,3}(?:-\d+)?[.)]?\s+/, '');
  const m = t.match(/(출제패턴|연습 ?문제|서술형|다음|괄호|우리말|밑줄|주어진|빈칸에|\[\s*\d+\s*[-~]\s*\d+\s*\]|\s[A-D]\s)/);
  const stem = (m ? t.slice(0, m.index) : t).trim().replace(/\s+(?:\d{1,2}|[A-D])$/, '');
  if (/[^\x20-\x7e’‘“”]/.test(stem)) return null;
  const g = [...stem.matchAll(/[(\[]\s*([^()\[\]]+?\/[^()\[\]]+?)\s*[)\]]/g)];
  if (g.length !== 1) return null;
  const opts = g[0][1].split('/').map((x) => x.trim()).filter(Boolean);
  if (opts.length < 2 || opts.length > 3 || opts.some((o) => !/^[A-Za-z’' -]+$/.test(o) || o.split(' ').length > 4 || o.length < 1)) return null;
  const q = (stem.slice(0, g[0].index) + '___' + stem.slice(g[0].index + g[0][0].length)).replace(/\s+([,.?!])/g, '$1').replace(/\s+/g, ' ').trim();
  if (q.length < 16 || q.length > 150 || !/[.?!]$/.test(q)) return null;
  const rest = q.replace('___', '');
  if (/\d|\s[b-hj-zB-HJ-Z]\s|’\s|\s’|\b[a-z]{2,}\s[tsdm]\b|[a-z][A-Z]/.test(rest)) return null;
  return { q, opts };
}
const same = (a, b) => String(a).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' ]/g, '').trim() === String(b).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' ]/g, '').trim();
// 자료실 단계 이름을 1차의 학습 단계로 (학습 순서로 담기가 단계마다 몫을 나눠요)
const STAGE_OF = { quick_check: 'step1', foundation_check: 'step1', foundation_block: 'step1', point_check: 'step1', concept_note: 'step1', correct_incorrect: 'step1', step1: 'step1',
  step3: 'step3', sentence_writing: 'step3', syntax_practice: 'step3', grammar_syntax: 'step3',
  advanced: 'advanced', actual_test: 'advanced', chapter_test: 'advanced', review_test: 'advanced', final_quiz: 'advanced', mock_grammar: 'advanced' };
export const RT_OK = new Set(['ok', 'ok2']);
// 영어 문장 꼴 (견주기용): 밑줄·빈칸·보기 기호·괄호 고르기를 걷고 낱말만. 너무 짧은 줄(낱말 셋 미만)은 빼요
export const engSents = (text) => String(text || '').replace(/<\/?u>/g, '').replace(/\(([^()]*\/[^()]*)\)/g, ' ').split(/\n|(?<=[.?!])\s+/)
  .map((l) => l.replace(/^\s*(?:[①-⑩]|\(\d+\)|[A-Z]:|\[[^\]]*\])\s*/, '').toLowerCase().replace(/_+/g, ' ').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim())
  .filter((l) => l.split(' ').length >= 3);
let firstSentsMemo = null;
const FIRST_SENTS = () => firstSentsMemo || (firstSentsMemo = new Set([...OWN.map((o) => o[5]), ...KCL.map(([k]) => plain(k[5]))].flatMap(engSents)));
export function withSecond(q, qt, key, rt) {
  if (!Array.isArray(q)) return q;
  if (q.__second && q.__rt === (rt || null)) return q;
  if (q.__second) q = q.__raw;
  const rows = ownRows();
  SECOND.txt.clear();
  NOPICK.clear();
  SECOND.key.clear();
  SECOND.sol.clear();
  const seen = new Set(OWN.map((o) => String(o[5]).toLowerCase()));
  // 아이비 그래머(1차: 직접 만든 문제, 내신 기출, 원장님 교재)와 겹치는 문항은 추가 문제에서 빼요 (원장님 12/4).
  // 영어 문장 단위로 견줘요: 새로 쓴 문항의 영어 문장이 모두 1차 어딘가에 있으면 겹친 것으로 봐요
  const firstSents = FIRST_SENTS();
  for (const r of q) {
    if (r[1] === OWN_SRC) continue;
    const t = rt && rt[r[0]];
    if (t) {
      // 글자로 새로 쓴 문항 [표시, 발문, 문제 글, 정답, 해설, 메모]
      if (!RT_OK.has(t[0]) || !t[2] || !Array.isArray(t[3]) || !t[3].length) continue;
      // 거의 같은 문제는 엔진 끝맺음(_tidy)이 이미 drop 으로 뺐어요. 화면은 발문·문제 글(밑줄·빈칸 위치 그대로)·답 칸 종류·정답·허용답·개념이
      // 모두 똑같은 것만 하나로 남겨요 (GPT #863: 다른 위치 밑줄, 과거형/현재형처럼 발문만 다른 문항을 화면이 가리지 않게)
      const sig = 'rt|' + JSON.stringify([String(t[1] || '').trim(), String(t[2]).trim(), t[3].map((p) => [p[1] || '', String(p[2] || '').trim(), (p[3] || []).slice().sort()]), (r[7] || []).filter(Boolean)]);
      if (seen.has(sig)) continue;
      const ss = engSents(t[2]);
      if (ss.length && ss.every((x) => firstSents.has(x))) continue;
      seen.add(sig);
      SECOND.txt.set(r[0], t[2]);
      SECOND.key.set(r[0], ['own', t[3].map((p) => [p[0] || '', p[1] || 'other', p[2] || '', p[3] || [], p[4] || '']), t[4] || '', 'high', '']);
      SECOND.sol.set(r[0], ['text', '', 0, 0, t[4] || '', []]);
      // 예전 판에서 만든 등록본(rt)에 2·3지선다가 남아 있으면 새 문제지·연습 후보에서 빼요. 이미 낸 숙제는 저장본 그대로 (GPT #866)
      if (!fiveChoiceOk(t[2], t[3])) NOPICK.add(r[0]);
      rows.push([r[0], 'IV2', 0, `IV-${r[7][0]}`, STAGE_OF[r[4]] || 'step2', r[5], 1, r[7], r[8], r[9] || [], '', 0, 0, 0, 0, 0, 0, t[1] || '']);
      continue;
    }
    if (!r[8] || r[8][0] !== 'multiple_choice') continue;
    const c = cleanMc(qt && qt[r[0]]);
    const k = key && key[r[0]];
    if (!c || !k || !k[1] || k[1].length !== 1) continue;
    const at = c.opts.findIndex((o) => same(o, k[1][0][2]));
    if (at < 0) continue;
    const sig = c.q.toLowerCase();
    if (seen.has(sig)) continue;
    seen.add(sig);
    const line = c.opts.map((o, i) => `${CIRC[i]} ${o}`).join('   ');
    const text = `${c.q}\n${line}`;
    const why = (k[2] && /[가-힣]/.test(k[2]) ? k[2] : '') || `알맞은 말은 ${c.opts[at]} 이다.`;
    SECOND.txt.set(r[0], text);
    SECOND.key.set(r[0], ['own', [['', 'choice', CIRC[at], [], '']], why, 'high', '']);
    NOPICK.add(r[0]); // 2·3지선다: 이미 낸 숙제 다시 보기용으로만 남겨요
    SECOND.sol.set(r[0], ['text', '', 0, 0, why, []]);
    rows.push([r[0], 'IV2', 0, `IV-${r[7][0]}`, 'step2', r[5], 1, r[7], ['multiple_choice'], r[9] || [], '', 0, 0, 0, 0, 0, 0, '알맞은 것을 고르시오.']);
  }
  SECOND.n = rows.length - OWN.length - KCL.length;
  mergeTxt(SECOND.txt);
  if (KEYREF) for (const [k, v] of SECOND.key) KEYREF[k] = v;
  if (SOLREF) for (const [k, v] of SECOND.sol) SOLREF[k] = v;
  rows.__second = true;
  rows.__rt = rt || null;
  rows.__raw = q;
  return rows;
}

export function ownPatch(name, d) {
  if (!OWN.length) return d;
  // 11/27 원장님: 문법 메뉴의 문제는 책에서 자른 것이 아니라 전부 직접 만든 통일된 것으로. 자료실의 잘라 온 문제와 개념 카드는 이 화면에서 빼요
  if (name === 'q') return d;
  if (name === 'cards') return Array.isArray(d) ? [] : d;
  if (name === 'key') return (KEYREF = { ...(d || {}), ...ownKey(), ...Object.fromEntries(SECOND.key) });
  if (name === 'sol') return (SOLREF = { ...(d || {}), ...ownSol(), ...Object.fromEntries(SECOND.sol) });
  if (name === 'qt') return { ...(d || {}), ...ownQt() };
  if (name === 'cat' && d && d.concepts) {
    if (d.sources.some((s) => s.id === OWN_SRC)) return d;
    // 묶음과 개념을 아이비 그래머 교재 차례로 다시 짜요: 묶음 = 교재의 부(1권 명사, 2권 시제 ...), 개념은 들어 있는 강의 부로
    const groups = BOOK.flatMap((b) => b.parts.map(([part, ls], pi) => ({ id: `b${b.vol}p${pi + 1}`, label: `${b.vol}권 ${part}`, summary: ls.map((l) => l[0]).join(', ') })));
    const gOf = new Map();
    for (const l of [...LESSONS.filter((x) => !x.borrowed), ...LESSONS.filter((x) => x.borrowed)]) {
      const gid = `b${l.vol}p${l.pi}`;
      for (const c of l.cs) if (!gOf.has(c)) gOf.set(c, gid);
      if (l.borrowed) gOf.set(l.id, gid);
    }
    const has = new Set(d.concepts.map((c) => c.id));
    const add = OWN_CONCEPTS.filter((c) => !has.has(c.id)).map((c) => ({ id: c.id, label: c.label, group_id: c.group_id }));
    const all = [...d.concepts, ...add].filter((c) => gOf.has(c.id)).map((c) => ({ ...c, group_id: gOf.get(c.id) }));
    const keep = new Set(all.map((c) => c.id));
    const byId = new Map(all.map((c) => [c.id, c]));
    const concepts = all.map((c) => (c.parent_id && (!byId.has(c.parent_id) || byId.get(c.parent_id).group_id !== c.group_id) ? { ...c, parent_id: null } : c));
    const count = new Map();
    for (const o of OWN) {
      const cid = ownCid(o);
      if (cid) count.set(cid, (count.get(cid) || 0) + 1);
    }
    for (const [k] of KCL) count.set(k[2], (count.get(k[2]) || 0) + 1);
    return {
      ...d,
      groups,
      concepts,
      relations: (d.relations || []).filter((r) => keep.has(r.from) && keep.has(r.to)),
      sources: [{ id: OWN_SRC, kind: 'ivy', level: 0, n: OWN.length, pages: 0, cards: 0 }, { id: KC_SRC, kind: 'ivy', level: 0, n: KC.length, pages: 0, cards: 0 }, { id: LV_SRC, kind: 'ivy', level: 0, n: LV.length, pages: 0, cards: 0 }, { id: 'IV2', kind: 'ivy', level: 0, n: 0, pages: 0, cards: 0 }],
      units: [...count.keys()].map((cid, i) => ({ id: `${OWN_SRC}-${cid}`, kind: 'problem_unit', no: i + 1, src: OWN_SRC, title: (byId.get(cid) || { label: cid }).label, concepts: [cid] })),
    };
  }
  return d;
}
