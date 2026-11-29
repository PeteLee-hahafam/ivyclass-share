// 시행 달을 고친 시험(ID 는 그대로)의 옛 강의 연결 검사 — 실제 서버 함수 + 실제 마이그레이션 SQL, 메모리 SQLite (운영 DB 아님)
// GPT 57회차: g3/2024-04_hak 은 실제 5월 시행. month 만 5 로 고쳐 다시 넣어도 4월로 만든 옛 강의가 보여야 해요
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleMockBank, examMonth, mockSource } from '../src/api_mockbank.js';
import { handleQBank } from '../src/api_qbank.js';

const db = new DatabaseSync(':memory:');
const dir = new URL('../migrations/', import.meta.url);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
// D1 흉내: prepare().bind().all()/first()/run(), batch()
const stmt = (sql, args = []) => ({
  bind: (...a) => stmt(sql, a),
  all: async () => ({ results: db.prepare(sql).all(...args) }),
  first: async () => db.prepare(sql).get(...args) ?? null,
  run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  _run: () => db.prepare(sql).run(...args),
});
const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) s._run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } } };
const call = async (fn, method, path, body) => {
  const url = 'https://x.test' + path;
  const req = new Request(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const res = await fn(req, env, new URL(url).pathname);
  return res.json();
};
let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

eq(examMonth('g3/2024-04_hak'), 4); eq(examMonth('g1/2025-10_hak'), 10); eq(examMonth('bad'), 0);

const item = (no, month) => ({ exam: 'g3/2024-04_hak', grade: 3, year: 2024, month, kind: 'hak', label: `2024년 ${month}월 고3 학력평가`, no, no2: no === 43 ? 45 : null,
  type: 't', question: 'q', passage: 'Synthetic passage text long enough for the import check to accept it.', plain: 'p', answer: '①', translation: 'tr', ref: 'r' });
// 1) 4월로 처음 넣기
eq((await call(handleMockBank, 'POST', '/api/admin/mock-bank/import', { items: [item(25, 4), item(29, 4), item(43, 4)] })).saved, 3);
const ids = Object.fromEntries(db.prepare('SELECT no, id FROM mock_items').all().map((r) => [r.no, r.id]));
// 옛 강의 셋: (a) bank 없이 4월 25번, (b) bank 로 29번(4월 표기), (c) 실패한 강의는 빼요, (d) 다른 해 같은 달은 섞이지 않아요
const lec = (title, opt, status = 'done') => {
  const cols = db.prepare('PRAGMA table_info(lectures)').all();
  const vals = { title, status, options: JSON.stringify(opt) };
  for (const c of cols) if (c.notnull && c.dflt_value == null && !(c.name in vals) && !c.pk) vals[c.name] = c.type.includes('INT') ? 0 : '';
  const k = Object.keys(vals);
  db.prepare(`INSERT INTO lectures (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(vals));
};
lec('old 25 no-bank', { shelf: 'mock', kind: 'hs_mock', mock: { grade: 3, year: 2024, month: 4, no: 25 } });
lec('old 29 bank', { shelf: 'mock', kind: 'hs_naesin', bank: ids[29], mock: { grade: 3, year: 2024, month: 4, no: 29 } });
lec('failed 25', { shelf: 'mock', kind: 'hs_mock', mock: { grade: 3, year: 2024, month: 4, no: 25 } }, 'failed');
lec('2023 4월 25', { shelf: 'mock', kind: 'hs_mock', mock: { grade: 3, year: 2023, month: 4, no: 25 } });

// 2) 같은 ID 로 5월로 고쳐 다시 넣기 → 새 줄이 생기지 않고 id 그대로
eq((await call(handleMockBank, 'POST', '/api/admin/mock-bank/import', { items: [item(25, 5), item(29, 5), item(43, 5)] })).saved, 3);
eq(db.prepare('SELECT COUNT(*) c FROM mock_items').get().c, 3, '중복 줄 없음');
eq(Object.fromEntries(db.prepare('SELECT no, id FROM mock_items').all().map((r) => [r.no, r.id])), ids, 'id 보존');
eq(db.prepare('SELECT DISTINCT month m FROM mock_items').all().map((r) => r.m), [5]);

// 3) 5월로 목록을 열면 옛 강의 둘이 보이고, 실패 강의·다른 해 강의는 안 보여요. 출처는 5월
const list = (await call(handleMockBank, 'GET', '/api/admin/mock-bank?grade=3&year=2024&month=5')).items;
const by = Object.fromEntries(list.map((x) => [x.no, x]));
eq(by[25].made, { hs_mock: [{ id: 1, title: 'old 25 no-bank', status: 'done' }] });
eq(by[29].made, { hs_naesin: [{ id: 2, title: 'old 29 bank', status: 'done' }] });
eq(by[43].made, {});
eq([by[25].source, by[43].source], ['2024년 고3 5월 모의고사 25번', '2024년 고3 5월 모의고사 43~45번']);
// 4월로 열면 문항이 없어요 (시험 목록은 5월로 보여요)
eq((await call(handleMockBank, 'GET', '/api/admin/mock-bank?grade=3&year=2024&month=4')).items, []);
eq((await call(handleMockBank, 'GET', '/api/admin/mock-bank')).exams.map((e) => [e.exam, e.month, e.label]), [['g3/2024-04_hak', 5, '2024년 5월 고3 학력평가']]);

// 4) 새 5월 강의를 만든 뒤에도 겹치지 않고 함께 보여요
lec('new 25 May bank', { shelf: 'mock', kind: 'hs_naesin', bank: ids[25], mock: { grade: 3, year: 2024, month: 5, no: 25 } });
const l2 = Object.fromEntries((await call(handleMockBank, 'GET', '/api/admin/mock-bank?grade=3&year=2024&month=5')).items.map((x) => [x.no, x.made]));
eq(l2[25], { hs_mock: [{ id: 1, title: 'old 25 no-bank', status: 'done' }], hs_naesin: [{ id: 5, title: 'new 25 May bank', status: 'done' }] });

// 5) 시험 만들기 '번호로 담기'도 옛 4월 강의를 찾아요
const pool = await call(handleQBank, 'GET', `/api/admin/mock-bank/${ids[25]}/pool`);
eq(pool.lectures.map((l) => l.title), ['old 25 no-bank', 'new 25 May bank']);
eq(pool.mock.source, '2024년 고3 5월 모의고사 25번');
// 6) GPT 경계 사례: bank 는 29번인데 옛 mock 칸은 4월 25번인 강의 → 번호 목록·pool 모두 29번에만 (25번 pool 에 섞이지 않게)
lec('bank29 but mock25', { shelf: 'mock', kind: 'hs_mock', bank: ids[29], mock: { grade: 3, year: 2024, month: 4, no: 25 } });
eq((await call(handleQBank, 'GET', `/api/admin/mock-bank/${ids[25]}/pool`)).lectures.map((l) => l.title), ['old 25 no-bank', 'new 25 May bank']);
eq((await call(handleQBank, 'GET', `/api/admin/mock-bank/${ids[29]}/pool`)).lectures.map((l) => l.title), ['old 29 bank', 'bank29 but mock25']);
const l3 = Object.fromEntries((await call(handleMockBank, 'GET', '/api/admin/mock-bank?grade=3&year=2024&month=5')).items.map((x) => [x.no, x.made]));
eq(l3[25], l2[25]);
eq(l3[29], { hs_naesin: [{ id: 2, title: 'old 29 bank', status: 'done' }], hs_mock: [{ id: 6, title: 'bank29 but mock25', status: 'done' }] });
// 43~45 묶음: bank 없는 옛 44번 강의는 43번 문항 pool 에 들어가요 (범위 안)
lec('old 44 no-bank', { shelf: 'mock', kind: 'hs_mock', mock: { grade: 3, year: 2024, month: 4, no: 44 } });
eq((await call(handleQBank, 'GET', `/api/admin/mock-bank/${ids[43]}/pool`)).lectures.map((l) => l.title), ['old 44 no-bank']);
eq(mockSource({ grade: 3, year: 2024, month: 11, no: 30 }), '2025학년도 수능 30번');
console.log(`mock month checks ${n} ok`);
