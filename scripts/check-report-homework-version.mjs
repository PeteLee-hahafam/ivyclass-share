// 재출제한 숙제의 현재 완료 여부와 기간 안의 제출 점수는 별개예요. 가상 반에서 과제판과 보고서를 비교해요.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleAdmin } from '../src/api_admin.js';
import { handleReportAdmin } from '../src/api_report.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const file of readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(file, migrations), 'utf8'));
}
const env = { DB: {
  prepare(sql) {
    const stmt = db.prepare(sql);
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      all() { return { results: stmt.all(...args) }; },
      first() { return stmt.get(...args); },
      run() { const r = stmt.run(...args); return { meta: { changes: r.changes } }; }, // 원장 보고서가 연결 비밀값을 처음 만들 때 (12/19)
    };
  },
  batch(stmts) { return stmts.map(s => s.all()); },
} };
const start = Date.parse('2026-06-01T00:00:00+09:00') / 1000; // 월요일이면서 6월 첫날
const weekEnd = start + 7 * 86400;
const monthEnd = start + 30 * 86400;
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '검수반', 1)");
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, class_id, created_at) VALUES (1, 'student', 'qa', '검수 학생', 'x', 'x', 1, 1)");
db.exec(`INSERT INTO lectures (id, title, status, homework, created_at, updated_at) VALUES
  (1, '재출제', 'done', '{"ver":1}', 1, 1), (2, '숙제 없음', 'done', NULL, 1, 1)`);
for (const id of [1, 2]) {
  db.prepare('INSERT INTO assignments (id, lecture_id, class_id, due_at, created_at) VALUES (?, ?, 1, ?, 1)').run(id, id, start + 1);
  db.prepare('INSERT INTO progress (user_id, lecture_id, percent, completed_at) VALUES (1, ?, 100, ?)').run(id, start);
}
const attempted = db.prepare(`INSERT INTO hw_attempts (user_id, lecture_id, hw_ver, answers, results, score, total, created_at, updated_at)
  VALUES (1, 1, ?, '[]', '[]', ?, 1, ?, ?)`);
attempted.run(1, 1, start, start);
async function get(handler, path) {
  const req = new Request('https://qa.invalid' + path);
  const response = await handler(req, env, new URL(req.url).pathname, { role: 'admin' });
  return response.json();
}
const report = end => get(handleReportAdmin, `/api/admin/report?class_id=1&from=${start}&to=${end}`);
async function done(end) {
  const { asg } = await report(end);
  assert.equal(asg[1].find(r => r.lecture_id === 2).done, true);
  return asg[1].find(r => r.lecture_id === 1).done;
}
async function boardDone() {
  const { assignments } = await get(handleAdmin, '/api/admin/assignments?class_id=1');
  return assignments.find(a => a.lecture_id === 1).stats.done === 1;
}
const realNow = Date.now;
try {
  let clock = start;
  Date.now = () => clock * 1000;
  assert.equal(await done(weekEnd), true);
  db.exec(`UPDATE lectures SET homework = '{"ver":2}' WHERE id = 1`);
  assert.equal(await boardDone(), false);
  for (const end of [weekEnd, monthEnd]) {
    for (const [at, expected] of [[start - 1, true], [start, false], [end - 1, false], [end, true]]) {
      clock = at;
      assert.equal(await done(end), expected);
    }
  }
  clock = weekEnd;
  attempted.run(2, 0, clock, clock); // 지난주 마지막 시각 다음에 낸 답. 이번 달 점수에만 들어가요.
  assert.equal(await boardDone(), true);
  assert.equal(await done(monthEnd), true);
  const scores = async end => (await report(end)).hw[1].map(r => r.score).sort();
  assert.deepEqual(await scores(weekEnd), [1]);
  assert.deepEqual(await scores(monthEnd), [0, 1]);

  // 지난 주에는 끝나지 않았던 과제가 나중 완료·제출로 바뀌어 보이면 안 돼요.
  db.exec(`INSERT INTO lectures (id, title, status, homework, created_at, updated_at) VALUES
    (3, '뒤에 다 본 강의', 'done', NULL, 1, 1),
    (4, '뒤에 낸 숙제', 'done', '{"ver":1}', 1, 1),
    (5, '전에 다 보고 뒤에 다시 본 강의', 'done', NULL, 1, 1),
    (6, '기간 안에 일부만 본 강의', 'done', NULL, 1, 1)`);
  const give = db.prepare('INSERT INTO assignments (lecture_id, class_id, due_at, created_at) VALUES (?, 1, ?, 1)');
  const progress = db.prepare('INSERT INTO progress (user_id, lecture_id, percent, updated_at, completed_at) VALUES (1, ?, ?, ?, ?)');
  for (const id of [3, 4, 5, 6]) give.run(id, weekEnd - 1);
  progress.run(3, 100, weekEnd, weekEnd);
  progress.run(4, 100, weekEnd - 1, weekEnd - 1);
  progress.run(5, 100, weekEnd, weekEnd - 1);
  progress.run(6, 45, weekEnd - 1, null);
  db.prepare(`INSERT INTO hw_attempts (user_id, lecture_id, hw_ver, answers, results, score, total, created_at, updated_at)
    VALUES (1, 4, 1, '[]', '[]', 1, 1, ?, ?)`).run(weekEnd, weekEnd);

  const byLecture = async end => new Map((await report(end)).asg[1].map(row => [row.lecture_id, row]));
  const past = await byLecture(weekEnd);
  assert.equal(past.get(3).done, false);
  assert.equal(past.get(3).completed_at, null);
  assert.equal(past.get(3).progress_unknown, true);
  assert.equal(past.get(4).completed_at, weekEnd - 1);
  assert.equal(past.get(4).hw, false);
  assert.equal(past.get(4).done, false);
  assert.equal(past.get(5).done, true);
  assert.equal(past.get(6).percent, 45);
  const current = await byLecture(monthEnd);
  assert.equal(current.get(3).done, true);
  assert.equal(current.get(4).done, true);
} finally {
  Date.now = realNow;
}
