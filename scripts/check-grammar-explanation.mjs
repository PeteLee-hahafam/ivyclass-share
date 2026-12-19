// 실제 배정, 교사 해설 수정, 학생 제출 API를 가상 문항과 메모리 SQLite로 확인해요.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleGrammarAdmin, GRAMMAR_ALTERNATES_MAX } from '../src/api_grammar.js';
import { handleGrammarClassAdmin, handleGrammarStudent } from '../src/api_grammar_class.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '검수반', 1)");
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (2, 'student', 'review', '가상 학생', 'x', 'x', 1, 1, 1)");
const env = { DB: {
  prepare(sql) {
    const statement = db.prepare(sql);
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      first() { return statement.get(...args); },
      all() { return { results: statement.all(...args) }; },
      run() {
        const result = statement.run(...args);
        return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
      },
    };
  },
  batch(statements) { return statements.map((s) => s.run()); },
} };
const teacher = { id: 1, role: 'admin' };
const student = { id: 2, role: 'student', class_id: 1 };
async function call(handler, user, path, method = 'GET', body) {
  const request = new Request('https://review.invalid' + path, { method, body: JSON.stringify(body) });
  const response = await handler(request, env, path, user);
  assert.equal(response.status, 200);
  return response.json();
}
const assignment = '/api/admin/gr/asg';
const keyfix = '/api/admin/gr/keyfix';
const qid = 'qa-explanation';
const parts = [['', 'choice', '①', [], '']];
const question = (work, txt = '알맞은 것을 고르세요.') => ({ txt, key: ['own', parts, work] });
const assign = async (snap, extra = {}) => {
  const result = await call(handleGrammarClassAdmin, teacher, assignment, 'POST', { class_ids: [1], qids: Object.keys(snap), snap, ...extra });
  return result.ids[0];
};
const submit = (path) => call(handleGrammarStudent, student, path, 'POST', { answers: { [qid]: ['①'] } });
const review = (path) => call(handleGrammarStudent, student, path);
const long = '가상 문법 설명입니다. '.repeat(60).slice(0, 630) + '마지막 근거까지 확인합니다.';
const id = await assign({ [qid]: question(long) });
const path = '/api/student/gr/' + id;
assert.equal((await review(path)).keys, null);
const submitted = await submit(path);
assert.equal(submitted.score, 1);
assert.equal(submitted.keys[qid].work, long, '제출 직후 해설');
assert.equal((await review(path)).keys[qid].work, long, '학생이 다시 열어 본 해설');

const corrected = long + ' 추가 근거입니다.';
await call(handleGrammarAdmin, teacher, keyfix, 'POST', { qid, parts, work: corrected });
const saved = (await call(handleGrammarAdmin, teacher, keyfix)).fix[0][2];
assert.equal(saved, corrected);
assert.equal((await review(path)).keys[qid].work, long, '기존 숙제는 배정 시 해설을 유지해요.');
await call(handleGrammarClassAdmin, teacher, assignment + '/' + id, 'PUT', { snap: { [qid]: question(saved) } });
const refreshed = await review(path);
assert.equal(refreshed.keys[qid].work, corrected);
assert.equal(refreshed.me.first_score, 1);
assert.equal(refreshed.me.score, 1);

const evalId = await assign({ [qid]: question(long) }, { eval: 'week' });
const evalPath = '/api/student/gr/' + evalId;
assert.equal((await submit(evalPath)).keys, null);
assert.equal((await review(evalPath)).keys, null);
await call(handleGrammarClassAdmin, teacher, assignment + '/' + evalId, 'PUT', { closed: true });
assert.equal((await review(evalPath)).keys[qid].work, long);

const tooLong = '가'.repeat(2001);
const cappedId = await assign({ [qid]: question(tooLong) });
assert.equal((await submit('/api/student/gr/' + cappedId)).keys[qid].work.length, 2000);
await call(handleGrammarAdmin, teacher, keyfix, 'POST', { qid, parts, work: tooLong });
assert.equal((await call(handleGrammarAdmin, teacher, keyfix)).fix[0][2].length, 2000);

const alternates = Array.from({ length: GRAMMAR_ALTERNATES_MAX + 1 }, (_, i) => 'Sample answer ' + (i + 1));
const longKey = [['', 'sentence', 'Sample answer', alternates, '']];
await call(handleGrammarAdmin, teacher, keyfix, 'POST', { qid, parts: longKey, work: long });
const savedParts = (await call(handleGrammarAdmin, teacher, keyfix)).fix[0][1];
assert.deepEqual(savedParts[0][3], alternates.slice(0, GRAMMAR_ALTERNATES_MAX), '교정에서 대체 정답을 정한 수까지 보존해요.');

for (const answer of [alternates[8], alternates[GRAMMAR_ALTERNATES_MAX - 1], alternates[GRAMMAR_ALTERNATES_MAX]]) {
  const altId = await assign({ [qid]: { txt: '문장을 쓰세요.', key: ['own', longKey, long] } });
  const result = await call(handleGrammarStudent, student, '/api/student/gr/' + altId, 'POST', { answers: { [qid]: [answer] } });
  assert.deepEqual(result.keys[qid].parts[0][3], alternates.slice(0, GRAMMAR_ALTERNATES_MAX), '배정에서 대체 정답을 정한 수까지 보존해요.');
  assert.equal(result.score, answer === alternates[GRAMMAR_ALTERNATES_MAX] ? 0 : 1);
}

const shortChoices = '빈칸에 알맞은 것을 고르세요.\n① visit\n② visited\n③ visits';
const pick = (answer, others = []) => ({ txt: shortChoices, key: ['own', [['', 'choice', answer, others, '']], ''] });
const keyCases = { edited: pick('①'), numeric: pick('４'), alternate: pick('②', ['⑤']) };
const choiceId = await assign(keyCases);
const choicePath = '/api/student/gr/' + choiceId;
const counts = (result) => result.qs.map((q) => q.choice_n ?? 5);
assert.deepEqual(counts(await review(choicePath)), [3, 5, 5]);
await call(handleGrammarClassAdmin, teacher, assignment + '/' + choiceId, 'PUT', { snap: { ...keyCases, edited: pick('④'), alternate: pick('③') } });
const edited = await review(choicePath);
assert.deepEqual(counts(edited), [5, 5, 3]);
assert.equal(edited.keys, null);
const marked = await call(handleGrammarStudent, student, choicePath, 'POST', { answers: { edited: ['④'], numeric: ['④'], alternate: ['③'] } });
assert.equal(marked.score, 3);

const ids = Array.from({ length: 220 }, (_, i) => 'qa-' + i);
const shortSnap = Object.fromEntries(ids.map((id) => [id, question('짧은 근거')]));
const largeSnap = Object.fromEntries(ids.map((id) => [id, question(tooLong, '글'.repeat(3000))]));
await assert.rejects(assign(largeSnap), { status: 413 });
const largeId = await assign(shortSnap);
await assert.rejects(call(handleGrammarClassAdmin, teacher, assignment + '/' + largeId, 'PUT', { snap: largeSnap }), { status: 413 });
const stored = JSON.parse(db.prepare('SELECT snap FROM gr_asg WHERE id = ?').get(largeId).snap);
assert.equal(stored[ids[0]].key[2], '짧은 근거');
db.close();
console.log('문법 해설 배정, 교정, 재조회, 평가 마감, 길이와 문제지 크기 제한 통과');
