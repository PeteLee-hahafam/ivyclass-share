import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleVoca } from '../src/api_voca.js';
import * as core from '../public/assets/voca/core.js';
import { vocaPeriod } from '../public/assets/voca/report.js';
const { hash } = core;

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
const classes = `INSERT INTO classes (id, name, created_at) VALUES (1,'가상 반',1),(2,'다른 반',1)`;
db.exec(classes);
db.exec(`INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES
  (2,'student','one','가상 학생','x','x',1,1,1),
  (3,'student','two','같은 반','x','x',1,1,1),
  (4,'student','three','다른 반','x','x',1,2,1)`);
const user = { id: 2, role: 'student', class_id: 1 };
const other = { id: 3, role: 'student', class_id: 1 };
const userPath = 'u2';
const testPath = 'c1/tests/sample';
const day = 106;
let beforeBatch;
let afterStandaloneArchiveMove;
let throwAt;
const env = { DB: {
  prepare(sql) {
    const stmt = db.prepare(sql);
    const bind = (...values) => {
      const args = sql.includes('?1') ? [Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))] : values;
      const run = () => ({ results: [], meta: { changes: stmt.run(...args).changes } });
      return {
      first: () => stmt.get(...args),
      all: () => ({ results: stmt.all(...args), meta: { changes: db.prepare('SELECT changes() AS n').get().n } }),
      run() {
        const result = run();
        if (afterStandaloneArchiveMove && sql.includes('UPDATE voca_docs SET path =')) {
          return Promise.resolve(afterStandaloneArchiveMove()).then(() => result);
        }
        return result;
      },
      batchEntry() {
        return stmt.columns().length ? this.all() : run();
      },
      };
    };
    return { ...bind(), bind };
  },
  async batch(stmts) {
    const pending = beforeBatch;
    beforeBatch = null;
    if (pending) await pending();
    db.exec('BEGIN');
    try {
      const rows = stmts.map((stmt, n) => {
        if (throwAt === n) throw new Error('injected failure');
        return stmt.batchEntry();
      });
      db.exec('COMMIT');
      return rows;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
} };
const doc = (path) => {
  const row = db.prepare('SELECT data FROM voca_docs WHERE path=?').get(path);
  return row ? JSON.parse(row.data) : null;
};
const receipts = () => db.prepare('SELECT COUNT(*) AS n FROM voca_test_submissions').get().n;
const items = [{ k: 'gather', t: 'w' }];
const seed = (patch = {}) => {
  db.exec('DELETE FROM voca_docs; DELETE FROM voca_test_submissions');
  const put = db.prepare('INSERT INTO voca_docs (path, cid, uid, data, updated_at) VALUES (?, ?, ?, ?, 1)');
  put.run(testPath, 1, null, JSON.stringify({ id: 'sample', name: '가상 시험', items, ...patch }));
};
const payload = (ok, patch = {}) => ({
  testId: 'sample', submissionId: crypto.randomUUID(), itemsHash: hash(JSON.stringify(items)),
  day, answers: [ok ? 'gather' : 'other'], correct: [ok], ...patch,
});
const submit = async (p, who = user) => {
  const path = '/api/voca/submit';
  const headers = { 'X-Voca-Client': 'fixture' };
  const request = new Request('https://fixture.invalid' + path, { method: 'POST', headers, body: JSON.stringify(p) });
  return (await handleVoca(request, env, path, who)).json();
};
const history = () => doc(userPath).cards.gather.hist;
const score = () => doc(testPath).attempts.u2;

const removeTest = async () => {
  const path = '/api/voca/doc';
  const request = new Request('https://fixture.invalid' + path + '?path=' + testPath, { method: 'DELETE' });
  return (await handleVoca(request, env, path, { id: 99, role: 'admin' })).json();
};

seed();
const firstDuringRemoval = payload(true);
const submitAtArchive = async () => {
  beforeBatch = null;
  afterStandaloneArchiveMove = null;
  const result = await submit(firstDuringRemoval);
  assert.equal(result.attempt.score, 1);
};
beforeBatch = submitAtArchive;
afterStandaloneArchiveMove = submitAtArchive;
assert.deepEqual(await removeTest(), { ok: true, kept: true });
assert.equal(doc(testPath), null);
const archivedTest = db.prepare("SELECT path FROM voca_docs WHERE path LIKE 'c1/tests-hidden/sample~%'").get();
assert.equal(doc(archivedTest.path).attempts.u2.score, 1);
assert.equal(receipts(), 1);

const admin = { id:99, role:'admin' };
const state = async (query, user = admin) => {
  const path = '/api/voca/state';
  const req = new Request('https://fixture.invalid' + path + '?' + query);
  return (await handleVoca(req, env, path, user)).json();
};
const readReport = `class_id=1&report_from=${day}&report_to=${day}`;
const addArchive = db.prepare('INSERT INTO voca_docs(path,cid,data,updated_at) VALUES(?,?,?,1)');
addArchive.run('c2/tests-hidden/other', 2, JSON.stringify(doc(archivedTest.path)));
addArchive.run('c1/tests-hidden/old', 1, JSON.stringify({ name:'지난 시험', day:day-7, attempts:{u2:{score:1,total:1}} }));
addArchive.run('c1/tests-hidden/invalid', 1, '{');

const archivedReport = await state(readReport);
assert.deepEqual(Object.keys(archivedReport.tests), []);
assert.equal(archivedReport.archivedTests.length, 1);
const reportScore = s => vocaPeriod({ tests:Object.values(s.tests), archivedTests:s.archivedTests, papers:[] }, { sid:'u2' }, day, day).app;
assert.deepEqual(reportScore(archivedReport), { n:1, ok:1, total:1 });
assert.equal((await state('class_id=1')).archivedTests, undefined);
assert.equal((await state(readReport, user)).archivedTests, undefined);
assert.equal((await state(readReport+'&as=2')).archivedTests, undefined);
assert.equal((await state(`class_id=1&report_from=${day}&report_to=${day+40}`)).archivedTests, undefined);

addArchive.run(testPath, 1, JSON.stringify({ id:'sample', name:'다시 낸 시험', day, attempts:{u2:{score:0,total:2,day}} }));
assert.deepEqual(reportScore(await state(readReport)), { n:2, ok:1, total:3 });

seed();
assert.deepEqual(await removeTest(), { ok: true });
assert.equal(doc(testPath), null);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM voca_docs WHERE path LIKE 'c1/tests-hidden/%'").get().n, 0);
await assert.rejects(submit(payload(true)), (error) => error.status === 404);

seed();
await submit(payload(true));
throwAt = 1;
await assert.rejects(removeTest(), /injected failure/);
throwAt = null;
assert.equal(score().score, 1);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM voca_docs WHERE path LIKE 'c1/tests-hidden/%'").get().n, 0);

seed();
const first = payload(false);
const second = payload(true);
await submit(first);
assert.equal(score().score, 0);
assert.equal(doc(userPath).cards.gather.d, day + 1);
await submit(second);
const beforeRetry = { score: score(), hist: history() };
const later = await submit(first);
assert.ok(later.replay);
assert.deepEqual(later.attempt, beforeRetry.score);
assert.equal(score().tries, 2);
assert.equal(score().first, 0);
assert.equal(score().best, 1);
assert.deepEqual({ score: score(), hist: history() }, beforeRetry);
assert.deepEqual(history(), [[day, 0, 't'], [day, 1, 't']]);
assert.equal(receipts(), 2);

seed();
const fault = payload(false);
throwAt = 2;
await assert.rejects(submit(fault), /injected failure/);
throwAt = null;
assert.equal(doc(userPath), null);
assert.equal(doc(testPath).attempts, undefined);
assert.equal(receipts(), 0);
await submit(fault);
assert.deepEqual(history(), [[day, 0, 't']]);

seed();
const a = payload(false);
const b = { ...a, submissionId: crypto.randomUUID() };
beforeBatch = () => submit(a);
await submit(b);
assert.equal(score().tries, 2);
assert.deepEqual(history(), [[day, 0, 't'], [day, 0, 't']]);
assert.equal(receipts(), 2);

seed();
const once = payload(false);
beforeBatch = () => submit(once);
assert.ok((await submit(once)).replay);
assert.equal(receipts(), 1);
assert.deepEqual(history(), [[day, 0, 't']]);

seed();
beforeBatch = async () => {
  await submit(payload(false), other);
  db.prepare("UPDATE voca_docs SET data = json_set(data, '$.name', '바꾼 제목') WHERE path = ?").run(testPath);
};
await submit(payload(true));
assert.equal(doc(testPath).name, '바꾼 제목');
assert.equal(doc(testPath).attempts.u3.score, 0);
assert.equal(score().score, 1);

seed({ track: 's', per: { u2: [{ k: 'a "quoted" sentence', t: 'ww' }] }, items: [] });
await assert.rejects(submit(payload(true), other), (error) => error.status === 409);
await assert.rejects(submit(payload(true), { id: 4, role: 'student', class_id: 2 }), (error) => error.status === 404);
await assert.rejects(submit(payload(true), { ...user, role: 'admin' }), (error) => error.status === 403);
await assert.rejects(submit(payload(false)), (error) => error.status === 409);
await submit(payload(false, { itemsHash: hash(JSON.stringify([{ k: 'a "quoted" sentence', t: 'ww' }])) }));
assert.deepEqual(doc(userPath).scards['a "quoted" sentence'].hist, [[day, 0, 't']]);
assert.deepEqual(doc(userPath).cards, {});

const browserDocument = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
const browserWindow = { addEventListener() {}, removeEventListener() {} };
const js = readFileSync(new URL('../public/assets/voca/store.js', import.meta.url), 'utf8')
  .replace(/^import[^\n]+\n/gm, '').replace('export function createStore', 'function createStore');
const build = new Function('api', 'recordReview', 'fetch', 'window', 'document', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', `${js}\nreturn createStore;`);
async function network(url, init, actor = user) {
  return handleVoca(new Request('https://fixture.invalid' + url, init), env, url.split('?')[0], actor);
}
async function openBrowser(fetch = network, api = readState, schedule = () => 0, cancel = () => {}) {
  const make = build(api, core.recordReview, fetch, browserWindow, browserDocument, () => 0, () => {}, schedule, cancel);
  const store = make({});
  await store.init();
  return store;
}
async function readState(url) { return (await network(url)).json(); }

seed();
let lost = true;
const sentIds = [];
const firstBrowser = await openBrowser(async (url, args) => {
  const res = await network(url, args);
  if (url === '/api/voca/submit') sentIds.push(JSON.parse(args.body).submissionId);
  if (lost) {
    lost = false;
    throw new TypeError('synthetic lost acknowledgment');
  }
  return res;
});
const earlier = payload(false);
await assert.rejects(firstBrowser.submitTest(earlier), /synthetic lost acknowledgment/);
assert.equal(firstBrowser.getState().tests.sample.attempts, undefined);
const secondBrowser = await openBrowser();
await secondBrowser.submitTest(payload(true));
await firstBrowser.submitTest(earlier);
assert.deepEqual(sentIds, [earlier.submissionId, earlier.submissionId]);
assert.equal(firstBrowser.getState().tests.sample.attempts.u2.tries, 2);
assert.equal(firstBrowser.getState().tests.sample.attempts.u2.score, 1);
assert.deepEqual(firstBrowser.getState().students.u2.cards.gather.hist, [[day, 0, 't'], [day, 1, 't']]);
firstBrowser.close();
secondBrowser.close();

seed();
await submit(payload(false));
let releasePoll;
let pollRead;
const readOldPoll = new Promise((resolve) => { pollRead = resolve; });
const slowBrowser = await openBrowser(network, async (url) => {
  const data = await (await network(url)).json();
  if (!url.startsWith('/api/voca/changes?')) return data;
  return new Promise((resolve) => { releasePoll = () => resolve(data); pollRead(); });
});
const poll = slowBrowser.refresh();
await readOldPoll;
const studyDoc = doc(userPath);
studyDoc.cards.other = { s: 2, last: day, hist: [[day, 1, 'w']] };
db.prepare('UPDATE voca_docs SET data = ?, updated_at = updated_at + 1, src = ? WHERE path = ?')
  .run(JSON.stringify(studyDoc), 'older-other-client', userPath);
await slowBrowser.submitTest(payload(true));
releasePoll();
await poll;
assert.equal(slowBrowser.getState().tests.sample.attempts.u2.score, 1);
assert.deepEqual(slowBrowser.getState().students.u2.cards, doc(userPath).cards);
slowBrowser.close();

// 실제 학생 화면의 제출 함수가 처음 보낸 답을 그대로 다시 보내는지 확인해요.
const studentSource = readFileSync(new URL('../public/assets/voca/student.js', import.meta.url), 'utf8');
const start = studentSource.indexOf('  const submit = async () => {', studentSource.indexOf('function TestView'));
const end = studentSource.indexOf('  // 딴 짓 경고', start);
assert.ok(start > 0 && end > start);
const makeSubmit = new Function('blocked', 'submitting', 'pendingTest', 'setSending', 'setSubmitError',
  'items', 'isEmpty', 'ans', 'confirmBox', 'core', 'test', 'index', 'stu', 'day', 'tmr', 'ctx',
  'att', 'ck', 'setRedo', 'window', `${studentSource.slice(start, end)}\nreturn submit;`);
seed();
let lostUIResponse = true;
const sentByUI = [];
const uiStore = await openBrowser(async (url, opts) => {
  const res = await network(url, opts);
  sentByUI.push(JSON.parse(opts.body));
  if (lostUIResponse) {
    lostUIResponse = false;
    throw new TypeError('lost acknowledgment');
  }
  return res;
});
const waiting = { current: null };
const busy = { current: false };
const problems = [];
const index = core.buildIndex([{ id: 'sample', words: [{ k: 'gather', en: 'gather', ko: '모으다' }] }]);
const sendFromView = makeSubmit(false, busy, waiting, () => {}, (m) => problems.push(m),
  items, () => false, ['other'], () => true, core, uiStore.getState().tests.sample,
  index, { sid: userPath }, day, { current: { ev: [] } }, { submitTest: uiStore.submitTest },
  null, 'cards', () => {}, { scrollTo() {} });
await sendFromView();
assert.equal(waiting.current.submissionId, sentByUI[0].submissionId);
assert.match(problems.at(-1), /같은 답/);
assert.equal(uiStore.getState().tests.sample.attempts, undefined);
await sendFromView();
assert.equal(waiting.current, null);
assert.deepEqual(sentByUI[0], sentByUI[1]);
assert.equal(receipts(), 1);
assert.equal(uiStore.getState().tests.sample.attempts.u2.score, 0);
assert.deepEqual(history(), [[day, 0, 't']]);
uiStore.close();

// 이미 열려 있던 화면의 최종 문서가 새 기록을 덮지 않고, 새로 읽은 공부 기록은 쓸 수 있어요.
const saveOld = async (path, data) => network('/api/voca/doc', {
  method: 'PUT', body: JSON.stringify({ path, data }), headers: { 'X-Voca-Client': 'previous-fixture' },
});
seed();
const oldAttempt = { day, score: 0, total: 1, answers: ['other'] };
assert.ok((await saveOld(testPath, { attempts: { u2: oldAttempt } })).ok);
assert.ok((await saveOld(userPath, { sid: userPath, cards: {}, scards: {} })).ok);
const oldStudent = doc(userPath);
await submit(payload(true));
const kept = { score: score(), student: doc(userPath) };
await assert.rejects(saveOld(testPath, { attempts: { u2: oldAttempt } }), (error) => error.status === 409);
await assert.rejects(saveOld(userPath, oldStudent), (error) => error.status === 409);
assert.deepEqual({ score: score(), student: doc(userPath) }, kept);
const afterRead = doc(userPath);
afterRead.cards.another = { s: 1, hist: [[day, 1, 'w']] };
assert.ok((await saveOld(userPath, afterRead)).ok);
assert.deepEqual(doc(userPath), afterRead);

// 시험 저장 중 같은 화면에서 푼 단어를, 접수 응답을 잃었다가 확인한 뒤에 함께 보존해요.
seed();
await submit(payload(true));
let rejectReply;
let reached;
let firstOverlappingResponse = true;
let timerId = 0;
const timers = new Map();
const ids = [];
const committed = new Promise((resolve) => { reached = resolve; });
const overlap = await openBrowser(async (url, init) => {
  const result = await network(url, init);
  if (url === '/api/voca/submit') ids.push(JSON.parse(init.body).submissionId);
  if (url !== '/api/voca/submit' || !firstOverlappingResponse) return result;
  firstOverlappingResponse = false;
  return new Promise((resolve, reject) => {
    rejectReply = () => reject(new TypeError('lost after storing'));
    reached();
  });
}, readState, (callback, delay) => {
  timers.set(++timerId, { callback, delay });
  return timerId;
}, (id) => timers.delete(id));
const pendingAttempt = payload(false);
const storing = overlap.submitTest(pendingAttempt);
await committed;
const oldView = overlap.getState().students.u2;
const learned = core.recordReview(undefined, { day, ok: true, kind: 'w' });
overlap.saveStudent({ ...oldView, cards: { ...oldView.cards, gather: learned, collect: learned }, lastDone: day });
let drained = false;
const draining = overlap.flush().then(() => { drained = true; });
const rejectedDrain = assert.rejects(draining, /lost after storing/);
await Promise.resolve();
assert.equal(drained, false);
assert.deepEqual(history(), [[day, 0, 't']]);
assert.equal(doc(userPath).cards.collect, undefined);
rejectReply();
await assert.rejects(storing, /lost after storing/);
await rejectedDrain;
assert.equal(doc(userPath).cards.collect, undefined);
assert.equal(overlap.pendingTest('sample').submissionId, pendingAttempt.submissionId);
const retry = [...timers.values()].find((x) => x.delay === 5000);
assert.ok(retry);
await retry.callback();
await overlap.flush();
assert.deepEqual(ids, [pendingAttempt.submissionId, pendingAttempt.submissionId]);
assert.equal(overlap.pendingTest('sample'), null);
assert.deepEqual(history(), [[day, 0, 't'], [day, 1, 'w']]);
assert.deepEqual(doc(userPath).cards.collect.hist, [[day, 1, 'w']]);
assert.equal(doc(userPath).lastDone, day);
assert.equal(doc(userPath).testSubmission, pendingAttempt.submissionId);
assert.equal(receipts(), 2);
overlap.close();

// 대기 목록에서 빠졌어도 진행 중인 공부 PUT은 flush가 이어서 기다려요.
seed();
let dispatch;
let release;
let started;
const arrived = new Promise((resolve) => { started = resolve; });
const saving = await openBrowser((url, init) => new Promise((resolve) => {
  release = async () => resolve(await network(url, init));
  started();
}), readState, (run) => { dispatch = run; return 1; });
saving.saveStudent({ sid: userPath, cards: { gather: learned }, scards: {} });
const sendingStudy = dispatch();
await arrived;
let finished = false;
const flushing = saving.flush().then(() => { finished = true; });
await Promise.resolve();
assert.equal(finished, false);
assert.equal(doc(userPath), null);
await release();
await Promise.all([flushing, sendingStudy]);
assert.equal(finished, true);
assert.deepEqual(history(), [[day, 1, 'w']]);
saving.close();

// 선생님 과제 화면에서도 문서 요청이 이미 출발했으면 저장 뒤에 돌아가요.
seed();
let runTestWrite;
let releaseTestWrite;
let beganTestWrite;
const testWriteStarted = new Promise((resolve) => { beganTestWrite = resolve; });
const assign = await openBrowser((url, init) => new Promise((resolve) => {
  releaseTestWrite = async () => resolve(await network(url, init));
  beganTestWrite();
}), readState, (run) => { runTestWrite = run; return 1; });
assign.saveTest({ ...assign.getState().tests.sample, attempts: { u2: oldAttempt } });
const writingTest = runTestWrite();
await testWriteStarted;
let returned = false;
const returning = assign.flush().then(() => { returned = true; });
await Promise.resolve();
assert.equal(returned, false);
await releaseTestWrite();
await Promise.all([writingTest, returning]);
assert.equal(returned, true);
assert.equal(score().score, 0);
assign.close();

// 이미 접수된 답은 교사가 문항을 바꾼 뒤에도 다시 채점하지 않아요.
seed();
const original = payload(true);
await submit(original);
db.prepare("UPDATE voca_docs SET data=json_set(data, '$.items', json(?)) WHERE path=?")
  .run(JSON.stringify([{ k: 'collect', t: 'w' }]), testPath);
assert.ok((await submit(original)).replay);
await assert.rejects(submit(payload(true)), (error) => error.status === 409);
assert.equal(receipts(), 1);

// A connection can lose the success response before a later retry has no receipt to check.
seed();
const readNow = Date.now;
let clock = 1_800_000_000_000;
Date.now = () => clock;
try {
  const signedUser = { ...user, token: 'synthetic-study-session' };
  const signedState = async (url) => (await network(url, undefined, signedUser)).json();
  const errors = [];
  let firstWrite;
  let sent = 0;
  const signedFetch = async (url, options) => {
    sent++;
    try {
      const response = await network(url, options, signedUser);
      if (sent === 1) {
        assert.equal(response.status, 200);
        firstWrite = { url, options };
        throw new TypeError('lost success response');
      }
      return response;
    } catch (error) {
      if (error.status !== 410) throw error;
      return Response.json({ code: error.code }, { status: error.status });
    }
  };
  const oldStore = await openBrowser(signedFetch, signedState);
  oldStore.onError((message) => errors.push(message));
  const card = core.recordReview(undefined, { day, ok: true, kind: 'c', mode: 'study' });
  oldStore.saveStudent({ sid: userPath, cards: { gather: card }, scards: {} });
  await oldStore.flush();
  assert.match(firstWrite.options.headers['X-Voca-Study-Window'], /^\d+\.[a-f0-9]{64}$/);
  assert.equal(history().length, 1);

  oldStore.saveStudent({ sid: userPath, cards: { gather: card, collect: card }, scards: {} });
  clock += 24 * 60 * 60 * 1000;
  const replay = await network(firstWrite.url, firstWrite.options, signedUser);
  assert.equal((await replay.json()).replay, true);
  db.prepare('DELETE FROM voca_study_clocks WHERE user_id = ? AND client = ?')
    .run(user.id, firstWrite.options.headers['X-Voca-Client']);

  await oldStore.flush();
  await oldStore.flush();
  assert.equal(sent, 2);
  assert.equal(history().length, 1);
  assert.match(errors.at(-1), /새로 열고/);
  assert.equal(oldStore.getState().students[userPath].cards.collect.hist.length, 1);
  await assert.rejects(oldStore.answerQuiz({}), /새로 열고/);
  assert.equal(sent, 2);

  await oldStore.submitTest(payload(true));
  assert.equal(sent, 3);
  assert.equal(score().score, 1);
  assert.deepEqual(history(), [[day, 1, 'c'], [day, 1, 't']]);
  assert.equal(doc(userPath).cards.collect, undefined);
  assert.equal(oldStore.getState().students[userPath].cards.collect, undefined);
  oldStore.close();

  const fresh = await openBrowser(signedFetch, signedState);
  const study = fresh.getState().students[userPath];
  fresh.saveStudent({ ...study, cards: { ...study.cards, collect: card } });
  await fresh.flush();
  assert.equal(doc(userPath).cards.collect.hist.length, 1);
  assert.equal(history().length, 2);
  fresh.close();
} finally {
  Date.now = readNow;
}

db.close();
console.log('Voca transaction and browser store: rollback, replay, identical attempts, peers, assignment, sentence keys, newer study, late poll, and expired study passed');
