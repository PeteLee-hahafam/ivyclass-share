// 아이비 보카 2.0 판 표시와 '2.0으로 바꾸기' (voca/ivybook.js): GPT PR609 검수 사례를 그대로 확인해요
import assert from 'node:assert/strict';
import { edition, bookOf, v2Books, swapPlan, applySwap, v2Code, noBookEx } from '../public/assets/voca/ivybook.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const EX = '~ex';
// 실제 목록의 세트 번호 (bookfix.js BOOK_EX): ADVANCED 2 Day28 cc-19915249, Day29 cc-19915248
const N28 = 'cc-19915249';
const N29 = 'cc-19915248';
const G = '폴더 > [다연] VOCA MASTER > (6) ADVANCED 2';
const idx = [
  { id: N28, name: 'VOCA MASTER ADVANCED 2 (Day28)', g: G, t: 'w' },
  { id: N29, name: 'VOCA MASTER ADVANCED 2(Day29)', g: G, t: 'w' },
  { id: 'o29', name: '[다연] VOCA MASTER ADVANCED 2 (Day29)', g: G, t: 'w' },
  { id: 'o28e', name: 'VOCA MASTER ADVANCED 2 _ 영영풀이 (Day28)', g: G, t: 'w' },
  { id: 'v1', name: 'VOCA MASTER VETERAN 1 (Day01)', g: '폴더 > [다연] VOCA MASTER > (7) VETERAN 1', t: 'w' },
  { id: 'other', name: "Reader's Bank BASIC 1 (Day01)", g: '폴더 > 다른 책', t: 'w' },
];
const byId = new Map(idx.map((m) => [m.id, m]));
const books = v2Books(idx);
const metaOf = (id) => byId.get(id);

// 판 표시
eq(edition(byId.get(N29)), 'v2', '2.0 세트');
eq(edition(byId.get('o29')), 'old', '같은 권 옛 판');
eq(edition(byId.get('o28e')), 'old', '영영풀이도 옛 판');
eq(edition(byId.get('v1')), 'old', 'VETERAN 1 도 2.0이 있어서 다른 세트는 옛 판');
eq(edition({ id: 'cc-19939352', name: 'VOCA MASTER VETERAN 1 (Day01)', g: '' }), 'v2', 'VETERAN 1 2.0 (책 예문 준비 중)');
eq(edition(byId.get('other')), '', 'VOCA MASTER가 아닌 다른 책은 표시 없음');
eq(bookOf(byId.get('o29')), { code: 'a2', day: 29 }, '권과 Day');
// 선생님이 이름을 바꾼 세트: 화면 이름만 보면 모르지만 원래 목록 번호로는 옛 판 (GPT 추가 확인)
eq(edition({ id: 'o29', name: '11월 복습', g: '' }), '', '바뀐 이름만으로는 모름');
eq(edition(metaOf('o29')), 'old', '원래 목록으로는 옛 판');

const opts = (o = {}) => ({ EX, hasEx: () => true, fresh: () => true, custom: () => false, ...o });

// GPT 1: 꺼 둔 옛 판, 예문 없음 → 2.0도 꺼 둔 채, 새 예문도 꺼 둔 채
let plan = swapPlan([{ id: 'o29', on: false }], metaOf, books);
eq(plan.swaps, [{ from: 'o29', to: N29 }], '바꿀 짝');
let r = applySwap([{ id: 'o29', on: false }], [], plan, opts());
eq(r.sets, [{ id: N29, on: false }], '단어장 켜기 상태 그대로');
eq(r.ssets, [{ id: N29 + EX, on: false }], '새 예문은 단어장 상태(꺼 둠)를 따라요');

// GPT 2: 옛 판 자동 예문은 그 자리에서 2.0 예문으로 (옛 예문이 남지 않게)
r = applySwap([{ id: 'o29', on: true }], [{ id: 's1', on: true }, { id: 'o29' + EX, on: true }, { id: 's2', on: false }], plan, opts());
eq(r.ssets, [{ id: 's1', on: true }, { id: N29 + EX, on: true }, { id: 's2', on: false }], '자동 예문은 자리 그대로 바뀌어요');
// 옛 예문이 꺼져 있었으면 2.0 예문도 꺼 둔 채
r = applySwap([{ id: 'o29', on: true }], [{ id: 'o29' + EX, on: false }], plan, opts());
eq(r.ssets, [{ id: N29 + EX, on: false }], '옛 예문의 켜기 상태를 이어받아요');
// 선생님이 해석을 만든 옛 예문은 지우지 않고, 2.0 예문은 꺼 둔 채
r = applySwap([{ id: 'o29', on: true }], [{ id: 'o29' + EX, on: true }], plan, opts({ custom: (id) => id === 'o29' + EX }));
eq(r.ssets, [{ id: 'o29' + EX, on: true }, { id: N29 + EX, on: false }], '고친 옛 예문은 그대로');
eq(r.kept, ['o29' + EX], '남긴 것을 알려요');
// 2.0에 예문이 없으면 옛 자동 예문만 빠져요
r = applySwap([{ id: 'o29', on: true }], [{ id: 'o29' + EX, on: true }], plan, opts({ hasEx: () => false }));
eq(r.ssets, [{ id: 'o29' + EX, on: true }], '2.0 예문이 없으면 옛 자동 예문은 그대로 (GPT PR613)');
// 옛 예문이 없고 2.0 예문이 이미 문장에 다 있으면 넣지 않아요
r = applySwap([{ id: 'o29', on: true }], [], plan, opts({ fresh: () => false }));
eq(r.ssets, [], '이미 있는 문장뿐이면 안 넣어요');

// GPT 추가: 2.0 꺼짐 + 옛 판 켜짐 → 옛 판은 빼고 2.0을 켜요 (공부 범위가 줄지 않게)
const dupSets = [{ id: N28, on: false }, { id: 'o28e', on: true }, { id: 'other', on: true }];
plan = swapPlan(dupSets, metaOf, books);
eq(plan.drop, [{ from: 'o28e', into: N28 }], '겹친 옛 판');
eq(plan.swaps, [], '바꿀 것 없음');
r = applySwap(dupSets, [{ id: 'o28e' + EX, on: true }, { id: N28 + EX, on: false }], plan, opts());
eq(r.sets, [{ id: N28, on: true }, { id: 'other', on: true }], '겹친 옛 판이 켜져 있었으면 2.0을 켜요, 다른 책은 그대로');
eq(r.ssets, [{ id: N28 + EX, on: false }], '이미 있는 2.0 예문은 그대로, 옛 자동 예문은 빠져요');
// 둘 다 꺼져 있었으면 꺼 둔 채
r = applySwap([{ id: N28, on: false }, { id: 'o28e', on: false }], [], swapPlan([{ id: N28, on: false }, { id: 'o28e', on: false }], metaOf, books), opts());
eq(r.sets, [{ id: N28, on: false }], '둘 다 꺼져 있으면 꺼 둔 채');

// 같은 Day 옛 판 둘: 하나는 바꾸고 하나는 합쳐요
plan = swapPlan([{ id: 'o29', on: false }, { id: 'o29b', on: true }], (id) => (id === 'o29b' ? { ...byId.get('o29'), id: 'o29b' } : metaOf(id)), books);
eq(plan, { swaps: [{ from: 'o29', to: N29 }], drop: [{ from: 'o29b', into: N29 }], none: [] }, '같은 Day 옛 판 둘');
r = applySwap([{ id: 'o29', on: false }, { id: 'o29b', on: true }], [], plan, opts());
eq(r.sets, [{ id: N29, on: true }], '둘 중 하나라도 켜져 있었으면 켜요');

// GPT 2차 (7148040585): 같은 Day 옛 판 둘을 합칠 때 순서가 바뀌어도 같은 결과
const meta2 = (id) => (id === 'o29b' ? { ...byId.get('o29'), id: 'o29b' } : metaOf(id));
const run2 = (order, ex, o = {}) => {
  const sets = order.map((id) => ({ id, on: true }));
  return applySwap(sets, ex, swapPlan(sets, meta2, books), opts(o));
};
const onOf = (r, id) => (r.ssets.find((y) => y.id === id) || {}).on;
// 1. 자동 예문 a off, b on → 어느 순서든 2.0 예문은 켜요 (켜져 있던 문장 공부가 사라지지 않게)
for (const order of [['o29', 'o29b'], ['o29b', 'o29']]) {
  for (const exOrder of [[{ id: 'o29~ex', on: false }, { id: 'o29b~ex', on: true }], [{ id: 'o29b~ex', on: true }, { id: 'o29~ex', on: false }]]) {
    const r = run2(order, exOrder);
    eq(r.sets, [{ id: N29, on: true }], `단어장 ${order}`);
    eq(r.ssets, [{ id: N29 + EX, on: true }], `자동 예문 하나라도 켜져 있으면 켜요 ${order} ${exOrder.map((y) => y.id)}`);
  }
}
// 둘 다 꺼져 있으면 꺼 둔 채
eq(onOf(run2(['o29', 'o29b'], [{ id: 'o29~ex', on: false }, { id: 'o29b~ex', on: false }]), N29 + EX), false, '자동 예문이 다 꺼져 있으면 꺼요');
// 2. 자동 예문과 선생님이 고친 예문이 섞이면 어느 순서든: 고친 것은 남기고 2.0 예문은 꺼 둬요
for (const exOrder of [[{ id: 'o29~ex', on: true }, { id: 'o29b~ex', on: true }], [{ id: 'o29b~ex', on: true }, { id: 'o29~ex', on: true }]]) {
  for (const order of [['o29', 'o29b'], ['o29b', 'o29']]) {
    const r = run2(order, exOrder, { custom: (id) => id === 'o29b~ex' });
    eq(r.ssets, [{ id: 'o29b~ex', on: true }, { id: N29 + EX, on: false }], `고친 예문이 있으면 2.0 예문은 꺼 둬요 ${order} ${exOrder.map((y) => y.id)}`);
    eq(r.kept, ['o29b~ex'], '남긴 것');
  }
}
// 3. 2.0 예문이 원래 문장에 있었으면 그 설정을 그대로 둬요
{
  const sets = [{ id: N29, on: true }, { id: 'o29', on: true }];
  const r = applySwap(sets, [{ id: N29 + EX, on: false }, { id: 'o29~ex', on: true }], swapPlan(sets, metaOf, books), opts());
  eq(r.ssets, [{ id: N29 + EX, on: false }], '원래 있던 2.0 예문 설정은 그대로, 옛 자동 예문만 빠져요');
}
// 4. 다른 세트 사이의 자리를 지켜요
eq(run2(['o29', 'o29b'], [{ id: 's1', on: true }, { id: 'o29b~ex', on: false }, { id: 's2', on: true }, { id: 'o29~ex', on: true }]).ssets,
  [{ id: 's1', on: true }, { id: N29 + EX, on: true }, { id: 's2', on: true }], '2.0 예문은 옛 자동 예문의 첫 자리에');

// GPT PR613 (7148786378): 2.0 세트에 예문이 없으면 (책 예문 준비 중인 VETERAN 1) 옛 예문을 지우지 않아요
eq([v2Code('cc-19939352'), noBookEx('v1'), noBookEx('a2')], ['v1', true, false], 'VETERAN 1 은 책 예문 준비 중');
{
  const noEx = opts({ hasEx: () => false });
  let r = applySwap([{ id: 'o29', on: true }], [{ id: 's1', on: true }, { id: 'o29~ex', on: true }, { id: 's2', on: false }], swapPlan([{ id: 'o29', on: true }], metaOf, books), noEx);
  eq(r.sets, [{ id: N29, on: true }], '단어장은 2.0 으로');
  eq(r.ssets, [{ id: 's1', on: true }, { id: 'o29~ex', on: true }, { id: 's2', on: false }], '옛 자동 예문은 자리와 켜기 그대로');
  eq([r.keptAuto, r.kept, r.added], [['o29~ex'], [], 0], '남긴 옛 자동 예문을 알려요');
  r = applySwap([{ id: 'o29', on: true }], [{ id: 'o29~ex', on: false }], swapPlan([{ id: 'o29', on: true }], metaOf, books), noEx);
  eq(r.ssets, [{ id: 'o29~ex', on: false }], '꺼 둔 옛 자동 예문도 그대로');
  // 고친 옛 예문 + 예문 없는 2.0 → 그대로, 아무것도 더하지 않아요
  r = applySwap([{ id: 'o29', on: true }], [{ id: 'o29~ex', on: true }], swapPlan([{ id: 'o29', on: true }], metaOf, books), { ...noEx, custom: () => true });
  eq([r.ssets, r.kept, r.keptAuto, r.added], [[{ id: 'o29~ex', on: true }], ['o29~ex'], [], 0], '고친 옛 예문 그대로');
  // 옛 예문이 없고 2.0 도 예문이 없으면 문장은 그대로
  r = applySwap([{ id: 'o29', on: true }], [{ id: 's1', on: true }], swapPlan([{ id: 'o29', on: true }], metaOf, books), noEx);
  eq([r.ssets, r.added], [[{ id: 's1', on: true }], 0], '예문 없음 그대로');
  // 2.0 예문이 이미 문장에 있으면 옛 자동 예문만 빼고 2.0 예문 설정은 그대로
  const sets = [{ id: N29, on: false }, { id: 'o29', on: true }];
  r = applySwap(sets, [{ id: N29 + EX, on: false }, { id: 'o29~ex', on: true }], swapPlan(sets, metaOf, books), opts());
  eq([r.ssets, r.keptAuto], [[{ id: N29 + EX, on: false }], []], '이미 있는 2.0 예문 설정 그대로, 옛 자동 예문만 빼요');
  // 같은 Day 옛 판 둘 + 예문 없는 2.0: 둘 다 그대로 (순서 무관)
  for (const order of [['o29', 'o29b'], ['o29b', 'o29']]) {
    const ss = order.map((id) => ({ id, on: true }));
    r = applySwap(ss, [{ id: 'o29~ex', on: false }, { id: 'o29b~ex', on: true }], swapPlan(ss, meta2, books), noEx);
    eq([r.ssets, [...r.keptAuto].sort()], [[{ id: 'o29~ex', on: false }, { id: 'o29b~ex', on: true }], ['o29b~ex', 'o29~ex']], `옛 자동 예문 둘 다 그대로 ${order}`);
  }
}

console.log(`아이비 보카 2.0 판 확인 끝: ${checks}개 통과`);
