// 아이비 보카 2.0: 학원이 만든 단어장 (원장님 11/24: 아이비클래스에 기본으로 넣고, 이것을 쓰는 쪽으로)
// - 2.0 세트는 bookfix.js 의 BOOK_EX 에 적힌 클래스카드 세트예요 (책에 실린 예문과 고친 뜻이 붙어 있어요).
// - 같은 권의 다른 VOCA MASTER 세트(옛 자료, 품사 제외, 영영풀이 등)는 '옛 판'이에요. 새로 넣지 못하게 하고,
//   이미 반에 들어간 것은 같은 Day의 2.0 세트로 바꿀 수 있게 해요.
import { BOOK_EX } from './bookfix.js';
import { bookDay, bookCode } from './core.js';

export const IVY_NAME = '아이비 보카 2.0';
// 책 차례 (2.0 세트가 아직 없는 권은 '준비 중'으로 보여요)
export const IVY_BOOKS = [
  ['s1', 'STARTER 1'], ['s2', 'STARTER 2'], ['b1', 'BASIC 1'], ['b2', 'BASIC 2'],
  ['a1', 'ADVANCED 1'], ['a2', 'ADVANCED 2'], ['v1', 'VETERAN 1'], ['v2', 'VETERAN 2'],
];
// 책 예문 파일이 아직 없는 권의 2.0 세트 (교재 저장소 voca/data/final.json 의 세트 번호, 뜻은 BOOK_FIX 에 고쳐 둔 그대로).
// VETERAN 1: 단어와 뜻은 2.0 확정본이고, 어원편 본책의 예문을 사이트에 연결할 때 책 예문 파일(book/v1.json)을 만들고 BOOK_EX 로 옮겨요.
export const IVY_NO_EX = {"cc-19939352": "v1", "cc-19939351": "v1", "cc-19939350": "v1", "cc-19939349": "v1", "cc-19939348": "v1", "cc-19939347": "v1", "cc-19939346": "v1", "cc-19939345": "v1", "cc-19939344": "v1", "cc-19939343": "v1", "cc-19939342": "v1", "cc-19939341": "v1", "cc-19939340": "v1", "cc-19939339": "v1", "cc-19939338": "v1", "cc-19939337": "v1", "cc-19939336": "v1", "cc-19939335": "v1", "cc-19939334": "v1", "cc-19939333": "v1", "cc-19939332": "v1", "cc-19939331": "v1", "cc-19939330": "v1", "cc-19939329": "v1", "cc-19939328": "v1", "cc-19939327": "v1", "cc-19939326": "v1", "cc-19939325": "v1", "cc-19939324": "v1", "cc-19939323": "v1"};
const IVY_SETS = { ...IVY_NO_EX, ...BOOK_EX };
const V2_CODES = new Set(Object.values(IVY_SETS));
export const isV2 = (id) => Object.hasOwn(IVY_SETS, id);
export const v2Code = (id) => IVY_SETS[id] || '';
export const noBookEx = (code) => Object.values(IVY_NO_EX).includes(code) && !Object.values(BOOK_EX).includes(code);
export const v2Ready = (code) => V2_CODES.has(code);

// 세트(또는 목록의 한 줄)가 어느 권 몇 Day인지. VOCA MASTER 세트가 아니면 null
export function bookOf(s) {
  if (!s || !s.name) return null;
  const bd = bookDay(s.name);
  if (!bd) return null;
  const code = isV2(s.id) ? IVY_SETS[s.id] : bookCode(bd.book);
  if (!code) return null;
  if (!isV2(s.id) && !/VOCA\s*MASTER|보카\s*마스터/i.test(`${s.name} ${s.g || ''}`)) return null;
  return { code, day: bd.day };
}
// 'v2' 2.0 세트, 'old' 2.0이 나온 권의 옛 판, '' 그 밖
export function edition(s) {
  if (!s) return '';
  if (isV2(s.id)) return 'v2';
  const b = bookOf(s);
  return b && V2_CODES.has(b.code) ? 'old' : '';
}

// 목록(index.json 의 sets)에서 2.0 세트를 권별로, Day 차례로
export function v2Books(isets) {
  const by = {};
  for (const s of isets) {
    if (!isV2(s.id)) continue;
    const b = bookOf(s);
    if (!b) continue;
    (by[b.code] = by[b.code] || []).push({ ...s, day: b.day });
  }
  for (const k of Object.keys(by)) by[k].sort((a, b) => a.day - b.day);
  return by;
}

// 반의 단어장에서 옛 판을 같은 권, 같은 Day의 2.0 세트로 바꿀 계획을 세워요.
// sets: 반의 lab.sets, metaOf(id): 그 세트의 원래 목록 정보 (선생님이 이름을 바꿔도 번호로 권, Day를 알아요), books: v2Books 결과
// 돌려주는 것: { swaps: [{ from, to }], drop: [{ from, into }] (같은 2.0 세트가 이미 있어서 그쪽으로 합치기), none: [2.0이 없는 옛 판 id] }
export function swapPlan(sets, metaOf, books) {
  const have = new Set(sets.map((x) => x.id));
  const taken = new Set();
  const swaps = [];
  const drop = [];
  const none = [];
  for (const x of sets) {
    const m = metaOf(x.id);
    if (edition(m) !== 'old') continue;
    const b = bookOf(m);
    const to = ((books[b.code] || []).find((s) => s.day === b.day) || {}).id;
    if (!to) none.push(x.id);
    else if (have.has(to) || taken.has(to)) drop.push({ from: x.id, into: to });
    else { swaps.push({ from: x.id, to }); taken.add(to); }
  }
  return { swaps, drop, none };
}

// 계획대로 바꾼 단어장과 문장 (GPT PR609 검수 반영, 2차: 2.0 세트마다 상태를 먼저 모아 한 번에 정해요. 옛 판 순서가 바뀌어도 결과가 같아요)
// - 단어장: 자리와 켜기 상태 그대로. 같은 2.0으로 모이는 옛 판(과 이미 있던 2.0) 가운데 하나라도 켜져 있었으면 2.0을 켜요.
// - 예문 세트(…~ex), 2.0 세트마다:
//   · 2.0 예문이 원래 문장에 있었으면 그 설정을 그대로 둬요.
//   · 선생님이 해석을 만들어 고친 옛 예문(custom)은 지우지 않아요. 하나라도 있으면 2.0 예문은 꺼 둔 채로 넣어요 (kept 로 알려요).
//   · 옛 자동 예문은 빼고, 2.0 예문을 그 가운데 첫 자리에 넣어요. 옛 자동 예문이 하나라도 켜져 있었으면 켜요.
//   · 2.0 세트에 예문이 없으면 옛 자동 예문도 지우지 않아요 (keptAuto 로 알려요).
//   · 옛 예문이 하나도 없던 Day는 2.0 예문을 단어장 켜기 상태대로 넣어요 (fresh 가 false면 이미 문장에 다 있어서 넣지 않아요).
// opts: EX ('~ex'), hasEx(id) 2.0 세트에 예문이 있는지, fresh(id) 새로 넣을 만한지, custom(exId) 선생님이 고친 예문인지
export function applySwap(sets, ssets, plan, { EX, hasEx, fresh, custom }) {
  const targetOf = new Map([...plan.swaps.map((s) => [s.from, s.to]), ...plan.drop.map((d) => [d.from, d.into])]);
  const swapTo = new Map(plan.swaps.map((s) => [s.from, s.to]));
  const dropped = new Set(plan.drop.map((d) => d.from));
  // 2.0 세트마다 켜기 상태 모으기
  const wordOn = new Map();
  for (const x of sets) {
    const t = targetOf.get(x.id) || x.id;
    if (x.on) wordOn.set(t, true);
  }
  const nsets = sets.filter((x) => !dropped.has(x.id)).map((x) => {
    const id = swapTo.get(x.id) || x.id;
    if (!targetOf.has(x.id) && !wordOn.has(id)) return x;
    const on = !!wordOn.get(id);
    return id !== x.id ? { id, on } : on !== !!x.on ? { ...x, on } : x;
  });
  const onNow = new Map(nsets.map((x) => [x.id, !!x.on]));
  // 예문: 2.0 세트마다 옛 예문 모으기
  const src = ssets || [];
  const pos = new Map(src.map((y, i) => [y.id, i]));
  const groups = new Map();
  for (const [from, t] of targetOf) {
    const g = groups.get(t) || { auto: [], custom: [] };
    const e = from + EX;
    if (pos.has(e)) (custom(e) ? g.custom : g.auto).push(src[pos.get(e)]);
    groups.set(t, g);
  }
  const remove = new Set();
  const putAt = new Map();
  const tail = [];
  const kept = [];
  let added = 0;
  const keptAuto = [];
  for (const [t, g] of groups) {
    for (const y of g.custom) kept.push(y.id);
    const nx = t + EX;
    // 2.0 예문이 이미 문장에 있으면 옛 자동 예문만 빼요 (그 2.0 예문의 설정은 그대로)
    if (pos.has(nx)) { for (const y of g.auto) remove.add(y.id); continue; }
    // 2.0 세트에 예문이 없으면 (책 예문 준비 중인 VETERAN 1 등) 옛 자동 예문을 자리와 켜기 상태 그대로 둬요 (GPT PR613)
    if (!hasEx(t)) { for (const y of g.auto) keptAuto.push(y.id); continue; }
    for (const y of g.auto) remove.add(y.id);
    let entry = null;
    if (g.custom.length) entry = { id: nx, on: false };
    else if (g.auto.length) entry = { id: nx, on: g.auto.some((y) => !!y.on) };
    else if (fresh(t)) entry = { id: nx, on: !!onNow.get(t) };
    if (!entry) continue;
    added += 1;
    if (g.auto.length && !g.custom.length) putAt.set(Math.min(...g.auto.map((y) => pos.get(y.id))), entry);
    else tail.push(entry);
  }
  const ns = [];
  src.forEach((y, i) => {
    if (putAt.has(i)) ns.push(putAt.get(i));
    if (!remove.has(y.id)) ns.push(y);
  });
  ns.push(...tail);
  return { sets: nsets, ssets: ns, kept, keptAuto, added };
}
