// 같은 시각에 다른 학생·학교의 숙제도 낸 반에서, 내 숙제만 최근 순으로 채워지는지 확인해요.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleGrammarStudent } from '../src/api_grammar_class.js';
import { otherAlerts, vocaDay } from '../src/homework.js';
import { SOON } from '../src/alerts.js';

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
    };
  },
  batch(statements) { return statements.map(stmt => stmt.all()); },
} };
const student = { id: 1, role: 'student', class_id: 1 };
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '검수반', 1)");
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, class_id, school, created_at) VALUES (1, 'student', 'fixture', '검수 학생', 'x', 'x', 1, '가상중', 1)");
const grammar = db.prepare(`INSERT INTO gr_asg (id, class_id, title, qids, snap, due_at, created_at, updated_at, only_ids, schools)
  VALUES (?, 1, '문법', '["q"]', '{}', 2000, 1000, 1000, ?, ?)`);
const listening = db.prepare(`INSERT INTO listen_tests (id, level, kind, title, data, status, created_at, updated_at)
  VALUES (?, 'high', 'quiz', '듣기', '{"qs":[{}]}', 'ready', 1000, 1000)`);
const assign = db.prepare(`INSERT INTO listen_classes (test_id, class_id, due_at, created_at, only_ids, schools)
  VALUES (?, 1, 2000, 1000, ?, ?)`);
// 낮은 번호 85개는 내 숙제, 다음 160개는 다른 학생과 다른 학교에 각각 80개예요.
for (let id = 1; id <= 245; id++) {
  const only = id > 85 && id % 2 === 0 ? '[2]' : null;
  const schools = id > 85 && id % 2 === 1 ? '["다른중"]' : null;
  grammar.run(id, only, schools);
  listening.run(id);
  assign.run(id, only, schools);
}
const latest = count => Array.from({ length: count }, (_, i) => 85 - i);
const ids = rows => rows.map(row => row.id);
const { hw, alerts } = await otherAlerts(env, student, 1500);
assert.deepEqual(ids(hw.grammar), latest(80));
assert.deepEqual(ids(hw.listen), latest(60));
assert.deepEqual(ids(alerts).filter(id => id.startsWith('g')), latest(80).map(id => 'g' + id));
assert.deepEqual(ids(alerts).filter(id => id.startsWith('l')), latest(60).map(id => 'l' + id));
const path = '/api/student/gr';
const response = await handleGrammarStudent(new Request('https://qa.invalid' + path), env, path, student);
assert.deepEqual(ids((await response.json()).list), latest(60));

// 갱신이 더 최근인 시험 60개가 있어도, 아직 끝내지 않은 임박 시험은 학생 홈과 알림에 남아요.
const now = Date.UTC(2026, 0, 12, 2) / 1000;
const day = vocaDay(now);
const oldest = now - 30 * 86400;
db.prepare('UPDATE users SET hw_from = ? WHERE id = 1').run(now - 86400);
db.exec("INSERT INTO classes (id, name, created_at) VALUES (2, '다른 검수반', 1)");
const saveVoca = db.prepare('INSERT INTO voca_docs (path, cid, data, updated_at) VALUES (?, ?, ?, ?)');
const putVoca = (id, fields, updated = 1, cid = 1) =>
  saveVoca.run(`c${cid}/tests/${id}`, cid, JSON.stringify({ id, day, items: [{}], ...fields }), updated);
putVoca('upcoming', { due: now + 3600 });
putVoca('overdue', { due: now - 3600 });
putVoca('at-alert-boundary', { due: String(now + SOON) });
putVoca('after-alert-boundary', { due: now + SOON + 1 });
putVoca('at-age-boundary', { due: oldest });
putVoca('other-class', { due: now + 1 }, 1, 2);
putVoca('not-assigned-to-me', { due: now + 1, per: { u2: [{}] } });
putVoca('individual', { due: now + 1800, day: day - 40, per: { u1: [{}] } });
putVoca('old-class-test', { due: now + 1, day: day - 40 });
putVoca('needs-retry', { due: now + 1200, master: 75, attempts: { u1: { score: 5, best: 8, total: 12 } } });
putVoca('exact-mastery', { due: now + 1, master: 75, attempts: { u1: { score: 5, best: 9, total: 12 } } });
putVoca('paper', { due: now + 1, paper: true });
saveVoca.run('c1/tests/bad-json', 1, '{', 100);
const newer = Array.from({ length: 60 }, (_, i) => `newer-${i}`);
for (const [i, id] of newer.entries()) {
  putVoca(id, { due: now + SOON, attempts: { u1: { best: 1, score: 1, total: 1 } } }, i + 2);
}
const expected = ['overdue', 'needs-retry', 'individual', 'upcoming', 'at-alert-boundary'];
let dashboard = await otherAlerts(env, student, now);
assert.equal(dashboard.hw.voca.length, 60);
assert.deepEqual(ids(dashboard.hw.voca.filter(x => x.todo)), expected);
assert.deepEqual(ids(dashboard.alerts).filter(id => id.startsWith('v')), expected.map(id => 'v' + id));
assert.equal(new Set(ids(dashboard.hw.voca)).size, 60);

// 마감이 덜 급한 미완료 시험 60개도 임박 시험을 밀어내지 않아요.
db.exec("UPDATE voca_docs SET data = json_remove(data, '$.attempts') WHERE path GLOB 'c1/tests/newer-*'");
dashboard = await otherAlerts(env, student, now);
assert.equal(dashboard.hw.voca.length, 60);
assert.deepEqual(ids(dashboard.hw.voca).slice(0, 4), expected.slice(0, 4));
assert.equal(new Set(ids(dashboard.hw.voca)).size, 60);
