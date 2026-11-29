// Actual parsing/storage/selection functions. Synthetic extraction + in-memory SQLite only.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { cleanQ, handleQBank, originalItems } from '../src/api_qbank.js';
import { int, safeParse } from '../src/util.js';
import { mockSource } from '../src/api_mockbank.js';

const src = fs.readFileSync(new URL('../public/assets/qbank.js', import.meta.url), 'utf8');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert(i >= 0 && j > i, a); return s.slice(i, j); };
let checks = 0;
const equal = (a, b) => { assert.deepEqual(a, b); checks++; };
const hasAnswer = new Function(`${cut(src, 'const hasAnswer =', '// ---------------------------------------------------------------- 기출 지문')}return hasAnswer;`)();
const parserBody = cut(src, 'const toIdx =', '// ---------------------------------------------------------------- 기출 번호 고르기');
const mkParser = (responses) => {
  let calls = 0;
  const parser = new Function('readPdf', 'looksScanned', 'chunks', 'PROMPT', 'sample', 'AREA', 'CIRC', 'MAX_PAGES', 'hasAnswer', `${parserBody}return {toIdx,splitPdf};`)(
    async () => ({ pages: ['Synthetic PDF text'], total: 1 }), () => false,
    () => responses.map((_, i) => String(i)), () => 'Synthetic prompt',
    { json: async () => responses[calls++] }, { content: '내용' }, ['①', '②', '③', '④', '⑤'], 60, hasAnswer,
  );
  return parser;
};
const toIdx = mkParser([]).toIdx;
for (const value of [null, undefined, '', ' ', '\t\r\n']) equal(toIdx(value, 5), null);
for (let n = 1; n <= 5; n++) {
  equal(toIdx(n, 5), n - 1);
  equal(toIdx(` ${n} `, 5), n - 1);
  equal(toIdx('①②③④⑤'[n - 1], 5), n - 1);
}
for (const value of [0, 6, -1, '정답 없음', 'x', false]) equal(toIdx(value, 5), null);
equal(toIdx('⑤', 4), null);
const base = { no: 1, p: 0, type: 'mc', q: '가상 문항', area: 'content', choices: ['A', 'B', 'C', 'D', 'E'], answer: null };
const parse = async (item, answers, later) => {
  const responses = [{ passages: ['Synthetic passage'], items: [item], answers }];
  if (later) responses.push({ passages: [], items: [], answers: later });
  return (await mkParser(responses).splitPdf({}, () => {})).items[0].data;
};
for (const value of [null, undefined, '', ' ']) {
  const item = await parse({ ...base, answer: value });
  equal(item.answer, null); equal(hasAnswer(item), false);
  equal((await parse({ ...base, answer: value }, { 1: '⑤' })).answer, 4);
  equal((await parse({ ...base, answer: value }, undefined, { 1: '③' })).answer, 2);
}
equal((await parse({ ...base, answer: 2 }, { 1: '⑤' })).answer, 1); // Existing explicit answer is retained.
equal((await parse({ ...base, type: 'sa', answer: null })).answer, '');
equal((await parse({ ...base, type: 'sa', answer: null }, { 1: 'sample' })).answer, 'sample');
equal((await parse({ ...base, type: 'sa', answer: 'given' }, { 1: 'sample' })).answer, 'given');
for (const choices of [['', 'B', 'C'], ['A', ' ', 'C'], ['A', 'B', ''], ['A', null, 'C']]) {
  // 빈 보기 문항은 PDF 전체를 멈추지 않고 그 문항만 빼고 번호를 알려요 (11/24 Claude)
  const r = await mkParser([{ passages: ['Synthetic passage'], items: [{ ...base, choices, answer: 2 }], answers: {} }]).splitPdf({}, () => {});
  equal(r.items.length, 0); equal(r.broken[0], 1); checks++;
  equal(cleanQ({ ...base, choices, answer: 1 }), null);
}
equal(cleanQ({ ...base, answer: null }).answer, null);
equal(cleanQ({ ...base, answer: 4 }).choices[4], 'E');
equal(cleanQ({ ...base, answer: 5 }).answer, null);

// The actual request handler stores unanswered items for review, and the exam resolver excludes them.
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(new URL('../migrations/0042_qbank.sql', import.meta.url), 'utf8'));
const env = { DB: {
  prepare(sql) { return {
    args: [], bind(...args) { this.args = args; return this; },
    async all() { return { results: db.prepare(sql).all(...this.args) }; },
    async first() { return db.prepare(sql).get(...this.args); },
    async run() { return { meta: { changes: Number(db.prepare(sql).run(...this.args).changes) } }; },
  }; },
  async batch(statements) {
    db.exec('BEGIN');
    try { for (const s of statements) await s.run(); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
} };
const parsed = [await parse(base), await parse(base, { 1: '⑤' })];
const post = await handleQBank(new Request('https://review.invalid/api/admin/qbank/items', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ set_name: 'Synthetic review', items: parsed.map((data, i) => ({ no: i + 1, data })) }),
}), env, '/api/admin/qbank/items');
equal((await post.json()).saved, 2);
const get = await handleQBank(new Request('https://review.invalid/api/admin/qbank/items?set=Synthetic%20review'), env, '/api/admin/qbank/items');
const stored = (await get.json()).items;
equal(stored.map(x => x.answer), [null, 4]);
equal(stored.map(x => x.no_answer), [true, false]);
const server = fs.readFileSync(new URL('../src/api_exam.js', import.meta.url), 'utf8');
const MAX_ITEMS = Number(server.match(/const MAX_ITEMS = (\d+);/)[1]);
const resolve = new Function('int', 'safeParse', 'originalItems', 'mockSource', 'MAX_ITEMS', 'inList', 'readQuiz', 'rowItem', `${cut(server, 'async function resolvePicks(', 'async function examOr404(')}return resolvePicks;`)(
  int, safeParse, originalItems, mockSource, MAX_ITEMS, n => Array(n).fill('?').join(','), () => assert.fail(), () => assert.fail(),
);
const picked = await resolve(env, stored.map(x => ({ k: 'qb', id: x.qb_id })));
equal(picked.dropped, 1); equal(picked.items.length, 1); equal(picked.items[0].answer, 4);
equal(picked.items[0].choices[4], 'E');
console.log(`Question bank: ${checks} comparisons passed (synthetic PDF extraction, memory-only storage and exam selection).`);
