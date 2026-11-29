// 아이비 그래머 직접 만든 문제 은행 (11/27 원장님: 시중 문제집 쪽을 그림으로 잘라 붙이지 말고, 번호와 모양이 하나로 이어진 글자 문제를 따로 만들어 두기).
// 문제는 own_bank.js (grammar_bank/*.json 에서 tools/build_own_bank.py 로 만들어요)에 있고, 자료실에서 받은 문제와 같은 모양으로 끼워 넣어요.
// - q 줄, 글자(txt), 정답(key, 표시 'own'), 해설(sol), 찾기 글자(qt), 개념과 묶음(cat)을 받은 자료 파일에 더해요
// - 문항 번호는 문제지 차례(1번, 2번)만 보이고 원래 번호는 없어요
import { OWN, OWN_CONCEPTS } from './own_bank.js';
import { BOOK, LESSONS } from './book.js';
// 내신 기출 (11/28 원장님이 주신 중1, 중2, 중3 기출 문제를 같은 모양으로 편집): 1차로 함께 보여요. 한 줄: [번호, 단계, 개념, 형태, 발문, 문제 글, 정답 칸, 해설, 학년]
import { KC } from './kc_bank.js';
export const KC_SRC = 'IVK';
// 원장님 교재 It's My Own English Grammar Level 1~3 답지 (11/28 한글 파일을 같은 모양으로 편집). 한 줄 모양은 KC 와 같아요 (마지막 칸은 레벨)
import { LV } from './lv_bank.js';
export const LV_SRC = 'IVL';
// 1차 = 아이비 그래머 직접 만든 문제 + 내신 기출 + 원장님 교재(Level 1~3). 2차 = 자료실 재편성
export const FIRST = new Set(['IV', 'IVK', 'IVL']);
const KCL = [...KC.map((k) => [k, KC_SRC]), ...LV.map((k) => [k, LV_SRC])];
const plain = (t) => String(t || '').replace(/<\/?u>/g, '');

export const OWN_SRC = 'IV';
const KIND_OF = { choice: 'choice', word: 'word', sentence: 'sentence', ox: 'ox' };

// OWN 한 줄: [id, 단계, 개념들, 형태들, 지시문, 문제 글, 답 종류, 정답, 같이 맞는 답들, 해설]
export const OWN_TXT = [...OWN.map((o) => [o[0], o[5]]), ...KCL.map(([k]) => [k[0], k[5]])];
const ownKey = () => Object.fromEntries([...OWN.map((o) => [o[0], ['own', [['', KIND_OF[o[6]] || 'other', o[7], o[8] || [], '']], o[9] || '', 'high', '']]), ...KCL.map(([k]) => [k[0], ['own', k[6], k[7] || '', 'high', '']])]);
const ownSol = () => Object.fromEntries([...OWN.map((o) => [o[0], ['text', '', 0, 0, o[9] || '', []]]), ...KCL.map(([k]) => [k[0], ['text', '', 0, 0, k[7] || '', []]])]);
const ownQt = () => Object.fromEntries([...OWN.map((o) => [o[0], String(o[5]).slice(0, 500)]), ...KCL.map(([k]) => [k[0], plain(k[5]).slice(0, 500)])]);
// 한 문제에는 개념 하나만 달아요 (같은 묶음의 다른 개념이 섞이면 화면에서 걸러져요). 여러 개념 강은 번호에 맞춰 돌아가며 나눠요
export const ownCid = (o) => o[2][((parseInt(String(o[0]).slice(-3), 10) || 1) - 1) % o[2].length];
const ownRows = () => [...OWN.map((o) => [o[0], OWN_SRC, 0, `${OWN_SRC}-${ownCid(o)}`, o[1], 'pure_scope', 1, [ownCid(o)], o[3], [], '', 0, 0, '', 0, 0, 0, o[4] || '']),
  ...KCL.map(([k, src]) => [k[0], src, 0, `${OWN_SRC}-${k[2]}`, k[1], 'pure_scope', 1, [k[2]], [k[3]], [], '', 0, 0, '', 0, 0, 0, k[4] || ''])];


// ---------------------------------------------------------------- 2차 자료 (자료실의 옛 문제를 같은 모양으로 재편성)
// 1차는 아이비 그래머 직접 만든 문제, 2차는 자료실 문제 가운데 글자가 깨끗한 객관식 (괄호 안 둘 중 고르기)을 ___ 와 ①②로 다시 짠 것이에요.
// 번호, 발문, 쪽 잡음은 빼고 글꼴과 모양은 1차와 같아요. 깨끗하게 안 뽑히는 문제는 넣지 않아요 (그런 유형은 직접 새로 써요)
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
export function withSecond(q, qt, key) {
  if (!Array.isArray(q)) return q;
  if (q.__second) return q;
  const rows = ownRows();
  SECOND.txt.clear();
  SECOND.key.clear();
  SECOND.sol.clear();
  const seen = new Set(OWN.map((o) => String(o[5]).toLowerCase()));
  for (const r of q) {
    if (r[1] === OWN_SRC || !r[8] || r[8][0] !== 'multiple_choice') continue;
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
    SECOND.sol.set(r[0], ['text', '', 0, 0, why, []]);
    rows.push([r[0], 'IV2', 0, `IV-${r[7][0]}`, 'step2', r[5], 1, r[7], ['multiple_choice'], r[9] || [], '', 0, 0, 0, 0, 0, 0, '알맞은 것을 고르시오.']);
  }
  SECOND.n = rows.length - OWN.length - KCL.length;
  mergeTxt(SECOND.txt);
  if (KEYREF) for (const [k, v] of SECOND.key) KEYREF[k] = v;
  if (SOLREF) for (const [k, v] of SECOND.sol) SOLREF[k] = v;
  rows.__second = true;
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
    for (const o of OWN) count.set(ownCid(o), (count.get(ownCid(o)) || 0) + 1);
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
