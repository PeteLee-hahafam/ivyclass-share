// 학년 올리기 회귀 검사 (GPT PR578 지적 반영): 메모리 SQLite 와 가상 학생으로 실제 rollGrades 를 돌려요
// 실행: cloud 에서 node scripts/check-graderoll.mjs (Node 22.5+ 내장 SQLite)
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { rollGrades, nextClassName, nextGrade, nextSchool } from '../src/graderoll.js';

function makeDb(count, initialYear = '2026') {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE classes (id INTEGER PRIMARY KEY, name TEXT, archived INTEGER);
    CREATE TABLE users (id INTEGER PRIMARY KEY, role TEXT, active INTEGER, grade TEXT, school TEXT);`);
  if (initialYear) db.prepare('INSERT INTO settings VALUES (?, ?)').run('grade_rolled_year', initialYear);
  for (let i = 1; i <= count; i++) db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(i, 'student', 1, '1학년', '가상고1');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(9001, 'student', 0, '1학년', '쉬는고1');
  db.prepare('INSERT INTO classes VALUES (?, ?, ?)').run(1, '고1 A반', 0);
  db.prepare('INSERT INTO classes VALUES (?, ?, ?)').run(2, '고3 B반', 0);
  db.prepare('INSERT INTO classes VALUES (?, ?, ?)').run(3, '중2 보관반', 1);
  const adapter = {
    calls: 0, failAt: 0,
    prepare(sql) {
      return {
        sql, args: [], bind(...a) { this.args = a; return this; },
        async first() { return db.prepare(sql).get(...this.args); },
        async all() { return { results: db.prepare(sql).all(...this.args) }; },
        async run() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: r.changes } }; },
      };
    },
    // D1 처럼 batch 하나는 한 번에 (두 작업이 동시에 와도 batch 끼리는 섞이지 않아요)
    lock: Promise.resolve(),
    batch(list) {
      const go = async () => {
        this.calls++;
        if (this.calls === this.failAt) throw Error('가상 실패');
        db.exec('BEGIN');
        try {
          // transaction 도중 다른 요청이 끼어들지 않도록 동기 실행해요.
          const results = list.map((s) => ({ meta: { changes: db.prepare(s.sql).run(...s.args).changes } }));
          db.exec('COMMIT');
          return results;
        } catch (e) { db.exec('ROLLBACK'); throw e; }
      };
      const p = this.lock.then(go, go);
      this.lock = p.catch(() => {});
      return p;
    },
  };
  return { db, adapter, env: { DB: adapter } };
}
const count = (db, where) => db.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${where}`).get().n;
const kv = (db, k) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) || {}).value;
const T = Date.parse('2026-12-31T15:05:00Z'); // 한국 시각 2027-01-01 00:05
let n = 0;

// 정상: 한 번만, 같은 해 반복은 건너뜀, 쉬는 학생·보관 반 제외, 기록에 원래 값
{
  const { db, env } = makeDb(120);
  assert.equal((await rollGrades(env, T)).rolled, true);
  assert.equal(count(db, "grade = '2학년' AND school = '가상고2'"), 120);
  assert.equal(count(db, "id = 9001 AND grade = '1학년'"), 1);
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 1').get().name, '고2 A반');
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 2').get().name, '고3 졸업(2026) B반');
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 3').get().name, '중2 보관반');
  assert.equal((await rollGrades(env, T + 600000)).rolled, false);
  assert.equal(JSON.parse(kv(db, 'grade_roll_last')).users[0][1], '1학년');
  assert.equal(kv(db, 'grade_roll_plan'), kv(db, 'grade_roll_last'));
  n++;
}
// 처음 켜질 때는 올리지 않아요
{
  const { db, env } = makeDb(3, null);
  assert.equal((await rollGrades(env, Date.parse('2026-11-24T00:00:00Z'))).first, true);
  assert.equal(count(db, "grade = '1학년'"), 4);
  n++;
}
// 묶음마다 중간 실패 → 다시 돌리면 모두 한 번만, 기록엔 처음 값
for (const failAt of [1, 2, 3, 4]) {
  const { db, adapter, env } = makeDb(120);
  adapter.failAt = failAt;
  await assert.rejects(rollGrades(env, T), /가상 실패/);
  assert.equal(kv(db, 'grade_rolled_year'), '2026');
  adapter.failAt = 0;
  assert.equal((await rollGrades(env, T + 600000)).rolled, true);
  assert.equal(count(db, "grade = '2학년' AND school = '가상고2'"), 120, `failAt ${failAt}`);
  assert.equal(count(db, "grade = '3학년'"), 0);
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 1').get().name, '고2 A반');
  const log = JSON.parse(kv(db, 'grade_roll_last'));
  assert.ok(log.users.every((u) => u[1] === '1학년'));
  assert.equal(kv(db, 'grade_rolled_year'), '2027');
  n++;
}
// 동시에 두 번
{
  const { db, env } = makeDb(120);
  await Promise.all([rollGrades(env, T), rollGrades(env, T + 1000)]);
  assert.equal(count(db, "grade = '2학년' AND school = '가상고2'"), 120);
  assert.equal(count(db, "grade = '3학년'"), 0);
  n++;
}
// 다음 해에도 한 번 더 (지난 완료 계획을 다음 해 계획으로 바꿔요)
{
  const { db, env } = makeDb(10);
  await rollGrades(env, T);
  await rollGrades(env, Date.parse('2027-12-31T15:05:00Z'));
  assert.equal(count(db, "grade = '3학년' AND school = '가상고3'"), 10);
  n++;
}
const defer = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
// DB 쿼리 한 곳의 실행 전/응답 후를 멈춰 실제로 가능한 호출 순서를 재현해요.
function pausedEnv(base, method, match, when = 'after') {
  const reached = defer();
  const release = defer();
  let used = false;
  const pause = async (run) => {
    if (when === 'before') { reached.resolve(); await release.promise; }
    const result = await run();
    if (when === 'after') { reached.resolve(); await release.promise; }
    return result;
  };
  const adapter = {
    prepare(sql) {
      const s = base.prepare(sql);
      if (!used && method !== 'batch' && match(sql)) {
        used = true;
        const run = s[method].bind(s);
        s[method] = () => pause(run);
      }
      return s;
    },
    batch(list) {
      if (!used && method === 'batch' && match(list)) {
        used = true;
        return pause(() => base.batch(list));
      }
      return base.batch(list);
    },
  };
  return { env: { DB: adapter }, reached: reached.promise, resume: release.resolve };
}
const nextT = Date.parse('2027-12-31T15:05:00Z');
const isYearRead = (sql) => sql === "SELECT value FROM settings WHERE key = 'grade_rolled_year'";
const isPlanRead = (sql) => sql === "SELECT value FROM settings WHERE key = 'grade_roll_plan'";
const audit = (db) => JSON.parse(kv(db, 'grade_roll_last'));
const checkYear = (db, year, grade, size) => {
  assert.equal(kv(db, 'grade_rolled_year'), String(year));
  assert.equal(count(db, `active = 1 AND grade = '${grade}학년' AND school = '가상고${grade}'`), size);
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 1').get().name, `고${grade} A반`);
  assert.equal(audit(db).year, year);
  assert.ok(audit(db).users.every((u) => u[1] === `${grade - 1}학년`));
};
const races = [];

// PR583: B의 2026 조회 응답을 잡아 두고 A가 2027 처리를 끝낸 다음 B를 이어가요.
for (const advanceAgain of [false, true]) {
  const { db, adapter, env } = makeDb(51);
  const slow = pausedEnv(adapter, 'first', isYearRead);
  const pending = rollGrades(slow.env, T + 1000);
  await slow.reached;
  await rollGrades(env, T);
  if (advanceAgain) await rollGrades(env, nextT);
  const beforeAudit = kv(db, 'grade_roll_last');
  slow.resume();
  assert.equal((await pending).rolled, false);
  checkYear(db, advanceAgain ? 2028 : 2027, advanceAgain ? 3 : 2, 51);
  assert.equal(kv(db, 'grade_roll_last'), beforeAudit);
  races.push(advanceAgain ? 'old-year-response-after-next-year' : 'PR583-old-year-response'); n++;
}
// 계획 조회가 '없음'으로 늦게 돌아와도 완료 뒤 새 계획을 설치하지 못해요.
{
  const { db, adapter, env } = makeDb(51);
  const slow = pausedEnv(adapter, 'first', isPlanRead);
  const pending = rollGrades(slow.env, T + 1000);
  await slow.reached;
  await rollGrades(env, T);
  const saved = kv(db, 'grade_roll_plan');
  slow.resume();
  assert.equal((await pending).rolled, false);
  checkYear(db, 2027, 2, 51);
  assert.equal(kv(db, 'grade_roll_plan'), saved);
  races.push('missing-plan-response-after-completion'); n++;
}
// 다음 해의 낡은 계획 조회, 원자료 조회, 새 계획 설치 직전 각각을 늦춰요.
for (const [label, method, match, when] of [
  ['old-plan-response', 'first', isPlanRead, 'after'],
  ['fresh-data-response', 'all', (sql) => sql.includes("role = 'student'"), 'after'],
  ['plan-install', 'run', (sql) => sql.includes("SELECT 'grade_roll_plan'"), 'before'],
]) {
  const { db, adapter, env } = makeDb(51);
  await rollGrades(env, T);
  const slow = pausedEnv(adapter, method, match, when);
  const pending = rollGrades(slow.env, nextT + 1000);
  await slow.reached;
  await rollGrades(env, nextT);
  const saved = kv(db, 'grade_roll_plan');
  slow.resume();
  assert.equal((await pending).rolled, false);
  checkYear(db, 2028, 3, 51);
  assert.equal(kv(db, 'grade_roll_plan'), saved);
  races.push(label); n++;
}
// 옛 계획으로 만든 변경 묶음이나 완료 기록이 다음 해 완료 뒤 돌아와도 무시해요.
for (const finishing of [false, true]) {
  const { db, adapter, env } = makeDb(51);
  const slow = pausedEnv(adapter, 'batch', (list) => finishing
    ? list.some((s) => s.args[0] === 'grade_roll_last')
    : list.some((s) => s.sql.startsWith('UPDATE users')), 'before');
  const pending = rollGrades(slow.env, T + 1000);
  await slow.reached;
  await rollGrades(env, T);
  await rollGrades(env, nextT);
  const saved = kv(db, 'grade_roll_last');
  slow.resume();
  assert.equal((await pending).rolled, false);
  checkYear(db, 2028, 3, 51);
  assert.equal(kv(db, 'grade_roll_last'), saved);
  races.push(finishing ? 'old-finalization' : 'old-update-batch'); n++;
}
// 완료 기록 둘 중 뒤 문장이 실패하면 앞의 감사 기록도 함께 되돌아가야 해요.
{
  const { db, env } = makeDb(51);
  db.exec(`CREATE TRIGGER fail_final BEFORE UPDATE ON settings
    WHEN NEW.key = 'grade_rolled_year' AND NEW.value = '2027'
    BEGIN SELECT RAISE(ABORT, 'finish failed'); END;`);
  await assert.rejects(rollGrades(env, T), /finish failed/);
  assert.equal(kv(db, 'grade_rolled_year'), '2026');
  assert.equal(kv(db, 'grade_roll_last'), undefined);
  assert.equal(count(db, "active = 1 AND grade = '2학년'"), 51);
  db.exec('DROP TRIGGER fail_final');
  assert.equal((await rollGrades(env, T + 1000)).rolled, true);
  checkYear(db, 2027, 2, 51);
  n++;
}
// 해가 바뀌어도 먼저 미완료 계획을 끝내고, 다음 호출에서 새해를 처리해요.
{
  const { db, adapter, env } = makeDb(51);
  adapter.failAt = 2;
  await assert.rejects(rollGrades(env, T), /가상 실패/);
  adapter.failAt = 0;
  assert.equal((await rollGrades(env, nextT)).year, 2027);
  checkYear(db, 2027, 2, 51);
  assert.equal((await rollGrades(env, nextT + 1000)).year, 2028);
  checkYear(db, 2028, 3, 51);
  n++;
}
// 초등·학년 칸 모양·여러 학년이 든 반 이름 (12/18 Claude): 모양마다 기대값
{
  const cases = [
    [nextClassName('초5 텝스', 2027), '초6 텝스'], [nextClassName('초6 텝스', 2027), '중1 텝스'], [nextClassName('중3 내신', 2027), '고1 내신'],
    [nextClassName('중1·중2 통합', 2027), null], [nextClassName('고2·고3 모의', 2027), null], [nextClassName('초등 텝스반', 2027), null],
    [nextClassName('고12반', 2027), null], [nextClassName('중1·2 겨울특강', 2027), null], [nextClassName('중1, 2 통합', 2027), null], [nextClassName('중1~3', 2027), null], [nextClassName('고1-2반', 2027), null], [nextClassName('중1ㆍ2', 2027), null], [nextClassName('고1 2반', 2027), '고2 2반'], [nextClassName('중1/2', 2027), null], [nextClassName('2026 고1', 2027), '2026 고2'],
    [nextGrade('3학년', '가좌초'), '4학년'], [nextGrade('5학년', '가좌초등학교'), '6학년'], [nextGrade('6학년', '가좌초'), null],
    [nextGrade('3학년', '가좌고'), null], [nextGrade('4학년', ''), null], [nextGrade('고2', ''), '고3'], [nextGrade('고3', ''), null],
    [nextGrade('중3', ''), '고1'], [nextGrade('초6', ''), '중1'], [nextGrade('중2학년', ''), '중3학년'],
    [nextSchool('가좌초5'), '가좌초6'], [nextSchool('가좌초6'), null], [nextSchool('가좌고3'), null],
  ];
  cases.forEach(([got, want], i) => assert.equal(got, want, `case ${i}`));
  const { db, env } = makeDb(0);
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(501, 'student', 1, '5학년', '가상초5');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(502, 'student', 1, '고2', '');
  db.prepare('INSERT INTO classes VALUES (?, ?, ?)').run(9, '중1·중2 통합', 0);
  assert.equal((await rollGrades(env, T)).rolled, true);
  assert.equal(count(db, "id = 501 AND grade = '6학년' AND school = '가상초6'"), 1);
  assert.equal(count(db, "id = 502 AND grade = '고3'"), 1);
  assert.equal(db.prepare('SELECT name FROM classes WHERE id = 9').get().name, '중1·중2 통합');
  n++;
}
console.log(JSON.stringify({ cases: n, races, result: 'pass', scope: 'in-memory SQLite, invented students, actual rollGrades' }, null, 2));
