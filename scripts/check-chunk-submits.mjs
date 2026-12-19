// 같은 학생이 두 화면에서 구문 복습을 저장할 때 두 결과를 모두 보존해요.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleChunksStudent } from '../src/api_chunks.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const file of fs.readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort()) {
  db.exec(fs.readFileSync(new URL(file, migrations), 'utf8'));
}
const script = { sentences: [1, 2, 3].map((n) => ({ n, chunks: [
  { en: 'Our club', ko: '우리 동아리는' }, { en: 'will start', ko: '시작할 거예요' },
  { en: 'a new class.', ko: '새 수업을' },
] })) };
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at) VALUES (11, 'student', 'fixture11', '가상 학생', 'x', 'x', 1)");
db.prepare("INSERT INTO lectures (id, title, source, status, created_at, updated_at, script, chunk_n) VALUES (1, '가상 강의', '', 'done', 1, 1, ?, 3)").run(JSON.stringify(script));
db.exec('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (11, 1, 1)');

// 두 요청이 같은 이전 기록을 읽도록 첫 읽기 둘을 맞춰요.
let pairReads = false;
let release = null;
let savedWrites = 0;
const env = { DB: {
  // D1 batch 처럼 한 트랜잭션으로: 하나라도 실패하면 모두 되돌려요
  async batch(list) {
    db.exec('BEGIN');
    try {
      const out = [];
      for (const st of list) out.push(st.runSync());
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },
  prepare(sql) {
  let args = [];
  const statement = {
    bind(...values) { args = values; return statement; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { return statement.runSync(); },
    runSync() {
      const { changes } = db.prepare(sql).run(...args);
      if (sql.includes('INSERT INTO chunk_read')) savedWrites += Number(changes);
      return { meta: { changes: Number(changes) } };
    },
    async first() {
      const row = db.prepare(sql).get(...args) ?? null;
      if (!pairReads || !sql.startsWith('SELECT * FROM chunk_read')) return row;
      if (release) {
        release();
        release = null;
        pairReads = false;
      } else {
        await new Promise((resolve) => { release = resolve; });
      }
      return row;
    },
  };
  return statement;
} } };
const student = { id: 11, role: 'student' };
const url = 'https://fixture.invalid/api/student/lectures/1/chunks';
const send = async (n, { mode, miss = 0, ms = 1500, preview = false } = {}) => {
  const request = new Request(url, {
    method: 'POST', body: JSON.stringify({ mode, rows: [{ n, miss, ms }] }),
  });
  const actor = preview ? { id: 22, role: 'admin' } : student;
  const response = await handleChunksStudent(request, env, 1, actor, student);
  assert.equal(response.status, 200);
  return response.json();
};
const read = () => db.prepare('SELECT * FROM chunk_read WHERE user_id = 11 AND lecture_id = 1').get();

// 첫 저장부터 겹치고, 이후 기존 기록이 있는 저장도 겹쳐요.
pairReads = true;
const first = await Promise.all([send(1, { miss: 2 }), send(2)]);
assert.deepEqual(first.map((r) => r.stat.total).sort(), [1, 2]);
assert.equal(read().ms, 3000);
pairReads = true;
await Promise.all([send(1), send(3)]);
const after = read();
assert.deepEqual([after.runs, after.total, after.first_clean, after.clean, after.ms], [4, 3, 2, 3, 6000]);
assert.deepEqual(JSON.parse(after.rows), { 1: [2, 0, 2], 2: [0, 0, 1], 3: [0, 0, 1] });
// 그날 기록 (0048, GPT #764): 네 번 저장 = 4문장, 처음 푼 문장 3개 가운데 한 번에 맞힌 것 2개 (1번은 처음에 2번 틀림)
const days = db.prepare("SELECT kind, n, fresh, first FROM chunk_days WHERE user_id = 11 AND lecture_id = 1").all();
assert.deepEqual(days.map((d) => ({ ...d })), [{ kind: '', n: 4, fresh: 3, first: 2 }]);
const reopened = await (await handleChunksStudent(new Request(url), env, 1, student)).json();
assert.deepEqual(reopened.stat.done, [1, 2, 3]);

// 빈칸과 배열을 동시에 시작해도 각각의 답과 공통 시간이 모두 남아요.
db.exec('DELETE FROM chunk_read; DELETE FROM chunk_days');
pairReads = true;
await Promise.all([send(1, { mode: 'ord' }), send(2, { mode: 'cz' })]);
const mixed = read();
assert.deepEqual([mixed.runs, mixed.ord_total, mixed.cz_total, mixed.ms], [0, 1, 1, 3000]);
assert.deepEqual([JSON.parse(mixed.ord_rows), JSON.parse(mixed.cz_rows)], [{ 1: [0, 0, 1] }, { 2: [0, 0, 1] }]);
assert.deepEqual(db.prepare('SELECT kind, n, fresh, first FROM chunk_days ORDER BY kind').all().map((d) => ({ ...d })), [{ kind: 'cz', n: 1, fresh: 1, first: 1 }, { kind: 'ord', n: 1, fresh: 1, first: 1 }]);

// 미리보기는 저장하지 않고, 공통 시간의 상한과 데이터 구조를 그대로 지켜요.
assert.equal((await send(3, { mode: 'ord', preview: true })).preview, true);
assert.deepEqual(read(), mixed);
assert.equal(savedWrites, 6);
db.exec('UPDATE chunk_read SET ms = 1999999999');
await send(3, { mode: 'cz' });
assert.equal(read().ms, 2000000000);
// #773: 날짜 기록이 실패하면 연습 저장도 함께 되돌려서, 누적만 늘고 그날 기록이 빠지는 일이 없어요
const before = { ...read() };
const daysBefore = db.prepare('SELECT COUNT(*) AS n FROM chunk_days').get().n;
db.exec('ALTER TABLE chunk_days RENAME TO chunk_days_off');
await assert.rejects(handleChunksStudent(new Request(url, { method: 'POST', body: JSON.stringify({ mode: 'cz', rows: [{ n: 1, miss: 0, ms: 10 }] }) }), env, 1, student, student));
db.exec('ALTER TABLE chunk_days_off RENAME TO chunk_days');
assert.deepEqual({ ...read() }, before);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chunk_days').get().n, daysBefore);
await send(1, { mode: 'cz' });
assert.equal(read().cz_runs, before.cz_runs + 1);
console.log('구문 복습 동시 제출: 첫 저장, 기존 기록, 같은 종류, 다른 종류, 미리보기와 시간 상한 통과');
