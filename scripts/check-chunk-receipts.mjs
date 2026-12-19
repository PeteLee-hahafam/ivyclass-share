import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleChunksStudent } from '../src/api_chunks.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(file, migrations), 'utf8'));
}
const chunkScript = { sentences: [1, 2, 3].map((n) => ({
  n, chunks: [{ en: 'We', ko: '우리는' }, { en: 'moved', ko: '옮겼다' }, { en: 'the books', ko: '책을' }],
})) };
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at) VALUES (11, 'student', 'fixture11', '가상 학생', 'x', 'x', 1)");
db.prepare("INSERT INTO lectures (id, title, status, created_at, updated_at, script, chunk_n) VALUES (1, '가상 강의', 'done', 1, 1, ?, 3)").run(JSON.stringify(chunkScript));
db.exec('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (11, 1, 1)');

let failReceipt = false;
const env = { DB: {
  prepare(sql) {
    const statement = db.prepare(sql);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async all() { return { results: statement.all(...values) }; },
      async first() { return statement.get(...values) ?? null; },
      run() {
        if (failReceipt && sql.startsWith('INSERT INTO chunk_receipts')) throw new Error('receipt unavailable');
        return { meta: { changes: Number(statement.run(...values).changes) } };
      },
    };
  },
  async batch(statements) {
    db.exec('BEGIN');
    try {
      const results = statements.map((statement) => statement.run());
      db.exec('COMMIT');
      return results;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
} };

const student = { id: 11, role: 'student' };
const key = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function send(n, submission, mode, actor = student) {
  const req = new Request('https://fixture.invalid/api/student/lectures/1/chunks', {
    method: 'POST', body: JSON.stringify({ rows: [{ n, miss: 0, ms: 1000 }], submission, mode }),
  });
  const response = await handleChunksStudent(req, env, 1, actor, student);
  assert.equal(response.status, 200);
  return response.json();
}
const stats = () => ({ ...db.prepare('SELECT runs, cz_runs, ord_runs, ms FROM chunk_read').get() });
const receipts = () => db.prepare('SELECT COUNT(*) AS n FROM chunk_receipts').get().n;

// 응답을 받기 전에 다시 보내도 한 번만 세고, 같은 답의 확인을 돌려줘요.
const same = await Promise.all([send(1, key(1)), send(1, key(1))]);
assert.deepEqual(same.map((r) => r.now), [{ total: 1, clean: 1 }, { total: 1, clean: 1 }]);
await send(1, key(1));
assert.deepEqual(stats(), { runs: 1, cz_runs: 0, ord_runs: 0, ms: 1000 });
assert.equal(receipts(), 1);

// 서로 다른 답은 둘 다 남고, 같은 번호여도 연습 종류가 다르면 따로 세요.
await Promise.all([send(2, key(2)), send(3, key(3))]);
await send(1, key(1), 'cz');
assert.deepEqual(stats(), { runs: 3, cz_runs: 1, ord_runs: 0, ms: 4000 });
assert.equal(receipts(), 4);

// 받았다는 표시를 저장하지 못하면 답도 되돌리고, 같은 번호로 다시 내면 한 번만 저장해요.
failReceipt = true;
await assert.rejects(send(1, key(4), 'ord'), /receipt unavailable/);
assert.deepEqual(stats(), { runs: 3, cz_runs: 1, ord_runs: 0, ms: 4000 });
assert.equal(receipts(), 4);
failReceipt = false;
await send(1, key(4), 'ord');
await send(1, key(4), 'ord');
assert.equal(stats().ord_runs, 1);
assert.equal(stats().ms, 5000);
assert.equal(receipts(), 5);

const preview = await send(1, key(5), 'ord', { id: 91, role: 'admin' });
assert.equal(preview.preview, true);
assert.equal(stats().ord_runs, 1);
assert.equal(receipts(), 5);
await send(2, undefined, 'ord');
assert.equal(stats().ord_runs, 2);
assert.equal(stats().ms, 6000);
assert.equal(receipts(), 5);
console.log('구문 복습 저장 확인: 재전송, 동시 제출, 오류 뒤 재시도, 미리보기, 기존 화면 통과');
