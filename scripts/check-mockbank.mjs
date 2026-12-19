// Actual function bodies, synthetic reads and captured request bodies only. No browser or production API.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const src = fs.readFileSync(new URL('../public/assets/mockbank.js', import.meta.url), 'utf8');
const cut = (a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  assert(i >= 0 && j > i, `Missing function boundary: ${a}`);
  return src.slice(i, j);
};
let checks = 0;
const equal = (a, b) => { assert.deepEqual(a, b); checks++; };
const kinds = { hs_mock: '모의고사 풀이', hs_naesin: '내신 대비' };
// 강의 입력 해석 (내신 25·35번 복원문은 해석을 넣지 않아요, GPT PR592): 실제 함수를 그대로 써요
const lectureTr = new Function(`${cut('export const DROPS_SENTENCE', 'const WAYS = ').replace(/export /g, '')}\nreturn lectureTr;`)();
const dupBody = cut('export async function dupCheck(items)', '// 자료 파일 넣기').replace('export ', '');
const dup = (api, confirm, toast) => new Function('api', 'confirmBox', 'toast', 'fmtDate', 'KIND_LONG', `${dupBody}\nreturn dupCheck;`)(api, confirm, toast, () => '', kinds);
const items = Array.from({ length: 14 }, (_, id) => ({ id, passage: 'Synthetic sample', kind: 'hs_mock' }));
const hit = { id: 80, title: 'Synthetic existing lecture', kind: 'hs_mock' };
for (const answer of [false, true]) {
  const batches = [], dialogs = [], messages = [];
  const run = dup(async (_, req) => {
    batches.push(req.body.items.length);
    return { items: req.body.items.map((__, i) => i === 0 ? [hit] : []) };
  }, async d => { dialogs.push(d); return answer; }, m => messages.push(m));
  equal(await run(items), answer);
  equal(batches, [12, 2]);
  equal(dialogs.length, 1);
  equal(messages.length, 0);
}
for (const mode of ['throw', 'null', 'count', 'null-list', 'object-list', 'no-id']) {
  let calls = 0, dialogs = 0, messages = 0;
  const run = dup(async (_, req) => {
    if (++calls === 1) return { items: req.body.items.map((__, i) => i === 0 ? [hit] : []) };
    if (mode === 'throw') throw Error('Synthetic interrupted request');
    if (mode === 'null') return null;
    if (mode === 'count') return { items: [] };
    if (mode === 'null-list') return { items: [null, []] };
    if (mode === 'object-list') return { items: [{}, []] };
    return { items: [[{ title: 'Missing id' }], []] };
  }, async () => { dialogs++; return true; }, () => messages++);
  equal(await run(items), false);
  equal(calls, 2);
  equal(dialogs, 0);
  equal(messages, 1);
}
let emptyCalls = 0;
equal(await dup(async () => { emptyCalls++; }, () => assert.fail(), () => assert.fail())([]), true);
equal(emptyCalls, 0);
equal(await dup(async (_, req) => ({ items: req.body.items.map(() => []) }), () => assert.fail(), () => assert.fail())(items), true);

const selectionBody = cut('  const kinds = ', '  const fill = ');
const fillBody = cut('  const fill = ', '  const make = ');
for (const way of ['hs_mock', 'hs_naesin', 'both']) {
  for (const made of [{}, { hs_mock: [hit] }, { hs_naesin: [hit] }, { hs_mock: [hit], hs_naesin: [hit] }]) {
    const it = { id: 501, made }, fills = [], messages = [], reads = [];
    const make = new Function('way', 'items', 'sel', 'setSel', 'api', 'onFill', 'setBusy', 'toast', 'toastErr', 'KIND_LONG', `${selectionBody}${fillBody}\nreturn {todo,picked,planN,fill};`);
    const f = make(way, [it], new Set([501]), () => {}, async url => { reads.push(url); return { item: { id: 501, plain: 'Synthetic restored passage' } }; }, (item, kind) => fills.push({ id: item.id, kind }), () => {}, m => messages.push(m), e => { throw e; }, kinds);
    const expected = (way === 'both' ? ['hs_mock', 'hs_naesin'] : [way]).filter(k => !made[k]?.length);
    equal(f.todo(it), expected);
    equal(f.planN, expected.length);
    equal(f.picked.length, expected.length ? 1 : 0);
    await f.fill();
    equal(fills, expected.length ? [{ id: 501, kind: expected[0] }] : []);
    equal(reads.length, expected.length ? 1 : 0);
    if (expected.length) equal(messages[0].startsWith(kinds[expected[0]]), true);
  }
}

// PR577 integration: the actual remaining kind governs the missing-plain guard.
for (const [way, made] of [['hs_naesin', {}], ['both', { hs_mock: [hit] }]]) {
  const errors = [], busy = [], fills = [];
  const factory = new Function('way', 'items', 'sel', 'setSel', 'api', 'onFill', 'setBusy', 'toast', 'toastErr', 'KIND_LONG', `${selectionBody}${fillBody}\nreturn fill;`);
  const fill = factory(way, [{ id: 501, made }], new Set([501]), () => {}, async () => ({ item: { id: 501, passage: 'Synthetic marked text' } }), (...args) => fills.push(args), x => busy.push(x), () => assert.fail(), e => errors.push(e), kinds);
  await fill();
  equal(fills.length, 0); equal(errors.length, 1); equal(busy, ['fill', '']);
  equal(errors[0].message.includes('내신 대비용 원문'), true);
}

const makeBody = cut('  const make = ', '  const head = ');
for (const way of ['hs_mock', 'hs_naesin', 'both']) {
  for (const made of [{}, { hs_mock: [hit] }, { hs_naesin: [hit] }, { hs_mock: [hit], hs_naesin: [hit] }]) {
    for (const plain of ['', 'Synthetic restored text']) {
      const it = { id: 501, made, grade: 1, year: 2026, month: 3, no: 18, source: 'Synthetic source', passage: 'Synthetic marked text', plain, translation: '가상 해석', question: 'Synthetic question', answer: '3', ref: 'Synthetic rationale' };
      const posts = [], duplicates = [], busy = [], messages = [];
      const factory = new Function('way', 'items', 'sel', 'setSel', 'api', 'setBusy', 'toast', 'toastErr', 'dupCheck', 'confirmBox', 'examLabel', 'cur', 'noLabel', 'WAYS', 'base', 'emit', 'go', 'loadItems', 'lectureTr', `${selectionBody}${makeBody}\nreturn make;`);
      const run = factory(way, [it], new Set([501]), () => {}, async (_, req) => {
        if (!req) return { item: it };
        posts.push(req.body); return {};
      }, x => busy.push(x), (...args) => messages.push(args), e => { throw e; }, async list => { duplicates.push(list); return true; }, async () => true, () => 'Synthetic exam', {}, () => '18', Object.entries(kinds), { minutes: 15 }, () => {}, () => {}, () => {}, lectureTr);
      await run();
      const expected = (way === 'both' ? ['hs_mock', 'hs_naesin'] : [way]).filter(k => !made[k]?.length);
      const blocked = !plain && expected.includes('hs_naesin');
      equal(posts.length, blocked ? 0 : expected.length);
      equal(duplicates.length, blocked ? 0 : 1);
      equal(busy.at(-1), '');
      if (blocked) equal(messages[0][1], 'err');
      else {
        equal(posts.map(p => p.options.kind), expected);
        equal(posts.map(p => p.passage), expected.map(k => k === 'hs_naesin' ? plain : it.passage));
        equal(duplicates[0].map(p => p.passage), posts.map(p => p.passage));
        equal(posts.map(p => p.options.question), expected.map(k => k === 'hs_mock' ? it.question : undefined));
        equal(posts.map(p => p.options.answer), expected.map(k => k === 'hs_mock' ? it.answer : undefined));
        equal(posts.map(p => p.options.ref), expected.map(k => k === 'hs_mock' ? it.ref : undefined));
      }
    }
  }
}

const teacher = fs.readFileSync(new URL('../public/assets/teacher.js', import.meta.url), 'utf8');
const fillStart = teacher.indexOf('  const fillFromBank = ');
const fillEnd = teacher.indexOf('  const bankPanel = ', fillStart);
assert(fillStart >= 0 && fillEnd > fillStart);
for (const kind of ['hs_mock', 'hs_naesin']) {
  let form = { title: 'Old', passage: 'Old', question: 'Old', answer: 'Old', ref: 'Old' };
  const picks = [], mock = [];
  const it = { source: 'Synthetic source', passage: 'Synthetic marked text', plain: 'Synthetic restored text', translation: '가상 해석', question: 'Synthetic question', answer: '3', ref: 'Synthetic rationale', grade: 1, year: 2026, month: 3, no: 43, no2: 45 };
  const fill = new Function('setF', 'setSrcAuto', 'o', 'setLevel', 'setMk', 'pickKind', 'lectureTr', `${teacher.slice(fillStart, fillEnd)}\nreturn fillFromBank;`)(fn => { form = fn(form); }, () => {}, { kind: 'other', level: 'high1' }, () => {}, x => mock.push(x), (...args) => picks.push(args), lectureTr);
  fill(it, kind);
  equal(form.passage, kind === 'hs_naesin' ? it.plain : it.passage);
  equal([form.question, form.answer, form.ref], kind === 'hs_mock' ? [it.question, it.answer, it.ref] : ['', '', '']);
  equal(picks, [[kind, 'mock']]); equal(mock[0].noText, '43~45');
}

const loadBody = cut('  const loadItems = ', '  useEffect(() => { setSel');
const createLoad = new Function('cur', 'exam', 'itemRequest', 'setItemList', 'api', 'toastErr', `${loadBody}\nreturn loadItems;`);
const viewBody = cut('  const items = itemList', '  const [sel,');
const view = new Function('itemList', 'exam', `${viewBody}\nreturn items;`);
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
const A = { grade: 1, year: 2025, month: 9 }, B = { grade: 2, year: 2026, month: 3 };
for (const staleError of [false, true]) {
  const pending = [], errors = [], request = { current: 0 };
  let state = null;
  const api = url => new Promise((resolve, reject) => pending.push({ url, resolve, reject }));
  const load = (cur, exam) => createLoad(cur, exam, request, s => { state = s; }, api, e => errors.push(e))();
  load(A, 'A'); load(B, 'B');
  pending[1].resolve({ items: [{ id: 200 }] }); await flush();
  equal(view(state, 'B'), [{ id: 200 }]);
  if (staleError) pending[0].reject(Error('Stale A error'));
  else pending[0].resolve({ items: [{ id: 100 }] });
  await flush();
  equal(view(state, 'B'), [{ id: 200 }]);
  equal(errors.length, 0);
  equal(view(state, 'A'), null); // New selection cannot expose previous exam before its effect runs.
  load(B, 'B'); load(B, 'B');
  pending[3].resolve({ items: [{ id: 202 }] }); pending[2].resolve({ items: [{ id: 201 }] }); await flush();
  equal(view(state, 'B'), [{ id: 202 }]);
  load(B, 'B'); load(null, '');
  pending[4].resolve({ items: [{ id: 203 }] }); await flush();
  equal(state, null);
  load(B, 'B'); pending[5].reject(Error('Current B error')); await flush();
  equal(view(state, 'B'), []); equal(errors.length, 1);
  load(B, 'B'); pending[6].resolve({ items: [{ id: 204 }] }); await flush();
  equal(view(state, 'B'), [{ id: 204 }]);
}
console.log(`Mock bank: ${checks} comparisons passed (synthetic reads and captured bodies, no generation).`);
