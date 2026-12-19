// 가상 듣기의 학생·교사 응답에서 첨부 역할만 확인해요. 파일을 열거나 주소를 출력하지 않아요.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleListenAdmin, handleListenStudent } from '../src/api_listen.js';
import { compareListenDraft, applyListenChoices } from '../public/assets/listen/editmerge.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
let dictReadGate;
const statement = (sql, args = []) => ({
  bind: (...values) => statement(sql, values),
  async first() {
    const result = db.prepare(sql).get(...args);
    if (dictReadGate && /^SELECT data(, wtotal)? FROM listen_dict/.test(sql)) {
      const gate = dictReadGate;
      if (++gate.reads === 2) {
        dictReadGate = null;
        gate.release();
      }
      await gate.ready;
    }
    return result;
  },
  all: () => ({ results: db.prepare(sql).all(...args) }),
  run: () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
});
const env = { DB: { prepare: statement, batch: (list) => list.map((s) => s.all()) } };
const student = { id: 2, role: 'student', class_id: 1 };
const teacher = { id: 3, role: 'admin' };
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '검수반', 1)");

function seed(id, master, lines = ['Synthetic dialogue.']) {
  const prefix = 'listen/' + id + '/';
  const data = {
    qs: [{ no: 1, ask: '들은 내용을 고르세요.', pic: 'pic-map', pics: ['legacyChoice', '🐈'], ans: 2, script: lines.map((en) => ({ en })) }],
    pages: ['page-1.webp'],
    files: { answer: prefix + 'answer.pdf', script: prefix + 'script.pdf', 'pic-map': prefix + 'map.webp', legacyChoice: prefix + 'choice.jpg' },
  };
  db.prepare("INSERT INTO listen_tests (id, level, kind, title, audio_key, paper_key, data, status, created_at, updated_at) VALUES (?, 'mid', 'sido', '가상 듣기', ?, ?, ?, 'ready', 1, 2)")
    .run(id, prefix + 'track.mp3', prefix + 'paper.pdf', JSON.stringify(data));
  db.prepare('INSERT INTO listen_classes (test_id, class_id, master, created_at) VALUES (?, 1, ?, 1)').run(id, master);
}
seed(1, null);
seed(2, 100);
seed(3, 100);
async function read(handler, path, user, body) {
  const req = new Request('https://review.invalid' + path, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  const response = await handler(req, env, path, user);
  assert.equal(response.status, 200);
  return response.json();
}
const detail = (id, user = student) => read(handleListenStudent, '/api/student/listen/' + id, user);
const submit = (id, answer) => read(handleListenStudent, '/api/student/listen/' + id + '/submit', student, { answers: [answer] });
const pictures = ['legacyChoice', 'pic-map'];
const reviewed = ['answer', 'legacyChoice', 'pic-map', 'script'];
function expectFiles(view, roles) {
  assert.ok(view.files.audio && view.files.paper);
  assert.equal(view.files.pages.length, 1);
  assert.deepEqual(Object.keys(view.files.files).sort(), roles);
}
function expectStudent(view, reveal) {
  assert.equal(view.reveal, reveal);
  assert.equal(Object.hasOwn(view.qs[0], 'ans'), reveal);
  assert.equal(Object.hasOwn(view.qs[0], 'script'), reveal);
  expectFiles(view, reveal ? reviewed : pictures);
}

expectStudent(await detail(1, teacher), true);
expectStudent(await detail(1), false);
expectStudent(await detail(2), false);
await submit(1, 1);
expectStudent(await detail(1), true);
await submit(2, 1);
const retry = await detail(2);
assert.equal(retry.locked, true);
expectStudent(retry, false);
await submit(2, 2);
expectStudent(await detail(2), true);
for (let attempt = 1; attempt <= 3; attempt++) {
  await submit(3, 1);
  expectStudent(await detail(3), attempt === 3);
}
for (const path of ['/api/admin/listen/1', '/api/admin/listen/1/print']) {
  expectFiles(await read(handleListenAdmin, path, teacher), reviewed);
}
const dictLines = ['Mina picked three ripe pears.', 'Joon washed the fruit.'];
seed(4, null, dictLines);
// 틀린 문항 받아쓰기 숙제로 내서(#843) 숙제 셈(wdone)도 두 저장이 합쳐진 기록으로 세는지 봐요
db.prepare('UPDATE listen_classes SET dict = 1 WHERE test_id = 4').run();
await submit(4, 1);
// 두 저장이 같은 기록을 읽고 나서 쓰도록 맞춰, 먼저 맞힌 줄도 남는지 확인해요.
const gate = { reads: 0 };
gate.ready = new Promise((resolve) => { gate.release = resolve; });
dictReadGate = gate;
const dictPath = '/api/student/listen/4/dict';
const results = await Promise.all(dictLines.map((t, i) => handleListenStudent(new Request('https://review.invalid' + dictPath, {
  method: 'PUT', body: JSON.stringify({ lines: { [`0-${i}`]: { t } } }),
}), env, dictPath, student)));
assert(results.every((r) => r.status === 200));
const stored = db.prepare('SELECT data, done, wdone FROM listen_dict WHERE test_id = 4 AND user_id = 2').get();
assert.deepEqual(Object.keys(JSON.parse(stored.data).lines).sort(), ['0-0', '0-1']);
assert.equal(stored.done, 2);
assert.equal(stored.wdone, 2);
seed(5, 100);
const receipt = '00000000-0000-4000-8000-000000000001';
const replay = (answers, rid = receipt, user = student, updated_at = 2) => read(handleListenStudent, '/api/student/listen/5/submit', user, { answers, rid, updated_at });
// 채점 응답이 끊겨 같은 제출을 보내도 저장된 첫 답·점수를 돌려주고 숙달 기회를 보존해요.
const original = await replay([1]);
const repeated = await Promise.all([replay([1]), replay([2])]);
for (const answer of repeated) {
  assert.deepEqual(answer.attempt, original.attempt);
  assert.equal(answer.locked, true);
  assert.equal(answer.reveal, false);
}
const newReceipt = '00000000-0000-4000-8000-000000000002';
const fresh = await Promise.all([replay([2], newReceipt), replay([2], newReceipt)]);
for (const answer of fresh) {
  assert.deepEqual(answer.attempt, fresh[0].attempt);
  assert.equal(answer.attempt.try_no, 2);
  assert.equal(answer.reveal, true);
}
assert.equal((await replay([1])).reveal, true);
assert.equal((await replay([1], receipt, { ...student, id: 6 })).attempt.try_no, 1);
assert.equal((await submit(5, 2)).attempt.try_no, 3);
assert.equal((await replay([1], receipt, teacher)).attempt.id, 0);
await assert.rejects(() => replay([1], receipt, student, 1), { code: 'changed' });
await assert.rejects(() => replay([1], 'bad'), { code: 'bad_rid' });
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM listen_attempts WHERE test_id=5 AND user_id=2').get().n, 3);
// 같은 자료를 먼저 연 두 창의 초안을 가상 DB에서 확인해요.
seed(81, null);
const editPath = '/api/admin/listen/81';
const baseEdit = await read(handleListenAdmin, editPath, teacher);
const putEdit = (data, base_rev) =>
  handleListenAdmin(new Request('https://review.invalid' + editPath, { method: 'PUT', body: JSON.stringify({ data, base_rev }) }), env, editPath);
const editA = structuredClone(baseEdit.data);
editA.qs[0].ask = '첫 가상 창이 발문을 고쳤어요.';
const editB = structuredClone(baseEdit.data);
editB.qs[0].script[0].en = 'They shared a pear.';
const savedA = await putEdit(editA, baseEdit.rev);
assert.equal(savedA.status, 200);
const staleB = await putEdit(editB, baseEdit.rev);
assert.equal(staleB.status, 409);
const staleDetails = (await staleB.json()).details;
assert.equal(staleDetails.data.qs[0].ask, editA.qs[0].ask);
const mergedB = compareListenDraft(baseEdit.data, editB, staleDetails.data);
assert.deepEqual(mergedB.conflicts, []);
assert.equal((await putEdit(mergedB.data, staleDetails.rev)).status, 200);
const both = await read(handleListenAdmin, editPath, teacher);
assert.equal(both.data.qs[0].ask, editA.qs[0].ask);
assert.equal(both.data.qs[0].script[0].en, editB.qs[0].script[0].en);
const conflict = compareListenDraft(baseEdit.data, { ...editB, qs: [{ ...editB.qs[0], ask: '다른 발문' }] }, staleDetails.data);
assert.equal(conflict.conflicts[0].field, 'ask');
assert.equal(applyListenChoices(conflict, { 0: 'theirs' }).qs[0].ask, editA.qs[0].ask);
assert.equal(applyListenChoices(conflict, { 0: 'mine' }).qs[0].ask, '다른 발문');

db.close();
console.log('듣기 첨부·인쇄, 숙달 재시도, 교사 미리보기, 동시 받아쓰기 저장, 같은 채점 재전송 및 교사 편집 충돌 통과');
