import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { handleGrammarClassAdmin, handleGrammarStudent } from '../src/api_grammar_class.js';
import { eventsFromMarks, markState } from '../public/assets/grammar/levels.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
db.exec("INSERT INTO classes (id,name,created_at) VALUES (1,'가상반',1)");
db.exec("INSERT INTO users (id,role,login_id,name,pw_hash,pw_salt,class_id,created_at) VALUES (1,'student','fixture-level','가상 학생','x','x',1,1),(2,'admin','fixture-admin','가상 교사','x','x',NULL,1)");

const env = { DB: {
  prepare(sql) {
    const statement = db.prepare(sql);
    let args = [];
    return {
      sql,
      bind(...values) { args = values; return this; },
      all() { return { results: statement.all(...args) }; },
      first() { return statement.get(...args); },
      run() {
        const result = statement.run(...args);
        return { success: true, meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } };
      },
    };
  },
  batch(statements) {
    return statements.map((s) => /^\s*(INSERT|UPDATE|DELETE)/i.test(s.sql) ? s.run() : s.all());
  },
} };

const teacher = { id: 2, role: 'admin' };
const student = { id: 1, role: 'student', class_id: 1 };
async function call(handler, path, user, body) {
  const init = body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined;
  const request = new Request('https://fixture.invalid' + path, init);
  const result = await handler(request, env, new URL(request.url).pathname, user);
  assert.equal(result.status, 200);
  return result.json();
}
const admin = (path, body) => call(handleGrammarClassAdmin, '/api/admin/gr/asg' + path, teacher, body);
const pupil = (path, body) => call(handleGrammarStudent, '/api/student/gr' + path, student, body);

const qid = 'iv-fixture-history';
const legacyId = 'iv-fixture-ordinary';
const oldConcept = 'seem';
const newConcept = 'too_enough';
const ordinaryConcept = 'inf_wh';
const stem = 'The pole is tall enough to reach the flag.';
const question = (cid, kind) => ({
  cs: [cid],
  txt: kind === 'choice' ? '알맞은 문장을 고르시오.\n① ' + stem + '\n② The pole is enough tall.' : '다음 문장을 바르게 고치시오.',
  key: ['own', [['', kind, kind === 'choice' ? '①' : stem, [], '']], '형용사 뒤에 enough를 써요.'],
});
const scores = [];
const allAssignments = [];
for (const [index, mode] of ['app', 'paper', 'app', 'paper'].entries()) {
  const older = index < 2;
  const assignment = await admin('', {
    class_ids: [1], qids: [qid, legacyId], mode, title: '가상 버전 ' + index,
    snap: { [qid]: question(older ? oldConcept : newConcept, older ? 'sentence' : 'choice'), [legacyId]: question(ordinaryConcept, 'sentence') },
  });
  const id = assignment.ids[0];
  const path = '/' + id;
  const answers = { [qid]: [older ? stem : '②'], [legacyId]: [stem] };
  if (mode === 'paper') await admin(path + '/paper', { user_id: 1, answers });
  else await pupil(path, { answers });
  // 서로 다른 날짜, 보고서 기간 필터를 가상 데이터로 확인해요.
  db.prepare('UPDATE gr_ans SET submitted_at = ? WHERE asg_id = ?').run(86400 * (index + 1), id);
  const detail = await admin(path);
  assert.deepEqual(detail.asg.snap[qid].cs, [older ? oldConcept : newConcept]);
  assert.equal(detail.answers[0].first_score, older ? 2 : 1);
  scores.push(detail.answers[0].score);
  allAssignments.push(detail);
}
assert.deepEqual(scores, [2, 2, 1, 1]);

const getStats = (d, until) => Object.fromEntries([...eventsFromMarks(d.marks, d.qs, until).get(1)].map(([id, events]) => [
  id, { correct: events.filter((m) => m.ok).length, total: events.length, pick: events[0].pick },
]));
const pupilLevels = await pupil('/levels');
const classLevels = await admin('/marks?class_id=1&cs=1');
const expected = {
  [oldConcept]: { correct: 2, total: 2, pick: false },
  [newConcept]: { correct: 0, total: 2, pick: true },
  [ordinaryConcept]: { correct: 4, total: 4, pick: false },
};
assert.deepEqual(getStats(pupilLevels), expected);
assert.deepEqual(getStats(classLevels), expected);
assert.deepEqual(getStats(classLevels, 86400 * 3), { [oldConcept]: expected[oldConcept], [ordinaryConcept]: { correct: 2, total: 2, pick: false } });
const ordinary = classLevels.qs.find((r) => r.qid === legacyId);
assert.deepEqual(ordinary, { qid: legacyId, cs: JSON.stringify([ordinaryConcept]), pick: 0 });
const varied = classLevels.qs.find((r) => r.qid === qid);
assert.equal(varied.variants.length, 2);
assert.deepEqual(JSON.parse(varied.cs), [oldConcept]);
const plain = await admin('/marks?class_id=1');
assert.equal(plain.qs, undefined);

const js = readFileSync(new URL('../public/assets/grammar/admin.js', import.meta.url), 'utf8');
assert.match(js, /function ClassStats[\s\S]+?&cs=1[\s\S]+?eventsFromMarks\(d\.marks, d\.qs\)/);
const start = js.indexOf('function conceptRows(');
const end = js.indexOf('\n// ', start);
const getPaperRows = runInNewContext(js.slice(start, end) + '\nconceptRows', { qState: markState });
const M = { C: new Map(), byId: new Map([[qid, { cs: [newConcept] }]]) };
const older = allAssignments[0];
const rows = getPaperRows(M, older.asg.qids, older.asg.snap, older.answers.map((x) => x.marks));
assert.deepEqual(Array.from(rows, (x) => x.id), [oldConcept, ordinaryConcept]);

// 숙달 숙제의 새 문제 후보는 담아만 두고, 실제로 학생에게 낸 뒤부터 개념 조회에 들어가요.
const reserve = 'iv-fixture-reserve';
const planned = await admin('', {
  class_ids: [1], qids: [legacyId], master: 70, pool: { [ordinaryConcept]: [reserve] },
  snap: { [legacyId]: question(ordinaryConcept, 'sentence'), [reserve]: question(ordinaryConcept, 'sentence') },
});
const plannedPath = '/' + planned.ids[0];
const plannedDetails = await admin(plannedPath);
assert.ok(plannedDetails.asg.snap[reserve]);
assert.deepEqual(plannedDetails.asg.qids, [legacyId]);
await pupil(plannedPath, { answers: { [legacyId]: [stem] } });
for (const view of [await pupil('/levels'), await admin('/marks?class_id=1&cs=1')]) {
  assert.ok(!view.qs.some((row) => row.qid === reserve));
}
const issued = await admin('', {
  class_ids: [1], qids: [reserve], snap: { [reserve]: question(ordinaryConcept, 'sentence') },
});
await pupil('/' + issued.ids[0], { answers: { [reserve]: [stem] } });
for (const view of [await pupil('/levels'), await admin('/marks?class_id=1&cs=1')]) {
  assert.ok(view.qs.some((row) => row.qid === reserve));
}
console.log('선생님·학생·보고서 문법 숙달도: 가상 과제의 개념, 기존 응답 형태, 기간, 종이 답안, 미배정 후보 확인');
