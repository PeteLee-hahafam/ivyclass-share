import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleVoca } from '../src/api_voca.js';
import * as core from '../public/assets/voca/core.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
db.exec(`INSERT INTO classes (id, name, created_at) VALUES (1,'가상 반',1)`);
db.exec(`INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES
  (2,'student','one','가상 학생','x','x',1,1,1), (3,'student','two','다른 학생','x','x',1,1,1)`);
const user = { id: 2, role: 'student', class_id: 1 };
const userPath = 'u2';
const day = 106;
let throwAt;
let beforeFinishWrite;
const env = { DB: {
  prepare(sql) {
    const stmt = db.prepare(sql);
    const bind = (...values) => {
      const args = sql.includes('?1') ? [Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))] : values;
      return {
        writes: /^(?:INSERT|UPDATE|DELETE)\b/.test(sql.trim()),
        finishes: sql.includes('INSERT INTO voca_quiz_finishes'),
        first: () => stmt.get(...args),
        all: () => ({ results: stmt.all(...args), meta: { changes: db.prepare('SELECT changes() AS n').get().n } }),
        run: () => ({ results: [], meta: { changes: stmt.run(...args).changes } }),
        batchEntry() {
          return stmt.columns().length ? this.all() : this.run();
        },
      };
    };
    return { ...bind(), bind };
  },
  async batch(stmts) {
    const mutations = stmts.some((stmt) => stmt.writes);
    if (beforeFinishWrite && stmts.some((stmt) => stmt.finishes)) {
      const hook = beforeFinishWrite;
      beforeFinishWrite = null;
      await hook();
    }
    db.exec('BEGIN');
    try {
      const rows = stmts.map((stmt, n) => {
        if (mutations && throwAt === n) throw new Error('injected failure');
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
const body = (patch = {}) => ({
  quizId: crypto.randomUUID(), result: { day, track: 'w', src: 'today', n: 2, first: 1, best: 1, miss: ['gather'] }, ...patch,
});
const network = (url, init, who = user) =>
  handleVoca(new Request('https://fixture.invalid' + url, init), env, url.split('?')[0], who);
const run = (url, data, method = 'POST', headers = {}, who = user) =>
  network(url, { method, body: JSON.stringify(data), headers }, who);
const finish = async (b, who) => (await run('/api/voca/quiz-finish', b, 'POST', {}, who)).json();
const study = (data, modern = false) => run('/api/voca/doc', { path: userPath, data }, 'PUT', modern ? { 'X-Voca-Qlog': '1' } : {});
const count = () => db.prepare('SELECT COUNT(*) AS n FROM voca_quiz_finishes').get().n;
const put = db.prepare('INSERT INTO voca_docs (path,cid,uid,data,updated_at) VALUES (?,NULL,?, ?, 1)');
const init = (doc) => {
  db.exec('DELETE FROM voca_docs; DELETE FROM voca_quiz_finishes; DELETE FROM voca_quiz_answers; DELETE FROM voca_study_clocks;');
  if (doc) put.run(userPath, user.id, JSON.stringify({ sid: userPath, cards: {}, scards: {}, ...doc }));
};

const legacy = { ...body().result, src: 'all' };
const one = body(), two = body();
const session = (quizId) => ({ quiz: true, runId: quizId, fin: false, pos: 0, q: [{ k: 'gather', itemNo: 0 }, { k: 'collect', itemNo: 1 }] });
init({ qlog: [legacy], qses: session(two.quizId), cards: { gather: { s: 2, hist: [[day, 1, 'c', 'q']] } }, testSubmission: 'old-test' });
const oldDoc = doc(userPath);
await assert.rejects(finish(one, { ...user, role: 'admin' }), { status: 403 });
await assert.rejects(finish({ ...one, quizId: 'invalid' }), { status: 400 });
assert.equal((await finish(one)).replay, false);
assert.equal(doc(userPath).qses.fin, false);
assert.equal((await finish(two)).replay, false);
assert.equal(doc(userPath).qses.fin, true);
assert.equal(doc(userPath).qses.pos, 2);
assert.equal(doc(userPath).testSubmission, 'old-test');
assert.deepEqual(doc(userPath).cards.gather.hist, [[day, 1, 'c', 'q']]);
const entry = ({ quizId, result }) => ({ ...result, runId: quizId });
assert.deepEqual((await finish(one)).qlog, [legacy, entry(one), entry(two)]);
assert.equal(count(), 2);
await assert.rejects(study(oldDoc), { status: 409 });
assert.equal((await study({ ...oldDoc, cards: { ...oldDoc.cards, other: { s: 1 } } }, true)).ok, true);
assert.equal(doc(userPath).qses.fin, true);
assert.equal(doc(userPath).qlog.length, 3);
assert.equal(doc(userPath).cards.other.s, 1);
const fresh = doc(userPath);
assert.equal((await study({ ...fresh, slog: [{ day, n: 1, first: 1 }] })).ok, true);
const live = session(body().quizId);
await study({ ...fresh, qses: live }, true);
await study({ ...fresh, qses: oldDoc.qses }, true);
assert.deepEqual(doc(userPath).qses, live);
assert.equal(doc(userPath).qlog.length, 3);
assert.equal((await finish(one, { ...user, id: 3 })).replay, false);
assert.deepEqual(doc('u3').qlog, [entry(one)]);
assert.equal(doc(userPath).qlog.length, 3);

init();
const fail=body();
throwAt = 1;
await assert.rejects(finish(fail),/injected failure/);
throwAt = null;
assert.equal(count(), 0);
assert.equal(doc(userPath), null);
assert.equal((await finish(fail)).replay, false);
for (let index = 0; index < 44; index++) await finish(body({ result: { ...legacy, day: 200 + index } }));
assert.equal(doc(userPath).qlog.length, 40);
assert.equal(doc(userPath).qlog[0].day, 204);
assert.equal(doc(userPath).qlog.at(-1).day, 243);
assert.equal((await finish(fail)).qlog.length, 40);
assert.equal(count(), 45);

const source = readFileSync(new URL('../public/assets/voca/store.js', import.meta.url), 'utf8')
  .replace(/^import[^\n]+\n/gm, '').replace('export function createStore', 'function createStore');
const build = new Function('api', 'recordReview', 'fetch', 'window', 'document', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', `${source}\nreturn createStore;`);
const browserWindow = { addEventListener() {}, removeEventListener() {} };
const browserDocument = { ...browserWindow, visibilityState: 'visible' };
const readState = async (url) => (await network(url)).json();
async function openBrowser(fetch = network, api = readState) {
  const make = build(api, core.recordReview, fetch, browserWindow, browserDocument, () => 0, () => {}, () => 0, () => {});
  const store = make({});
  await store.init();
  return store;
}

const first = body(), second = body();
init({ qlog: [legacy], qses: session(first.quizId) });
const sendOrder = [];
let loseResponse = true;
const tab = await openBrowser(async (url, args) => {
  sendOrder.push(url);
  const response = await network(url, args);
  if (url === '/api/voca/quiz-finish' && loseResponse) {
    loseResponse = false;
    throw new TypeError('lost quiz response');
  }
  return response;
});
tab.saveStudent({ ...tab.getState().students.u2, cards: { gather: { s: 1 } } });
const done = { ...session(first.quizId), pos: 2, fin: true };
await assert.rejects(tab.finishQuiz(done, first.result), /lost quiz response/);
assert.deepEqual(sendOrder, ['/api/voca/doc', '/api/voca/quiz-finish']);
assert.equal(tab.getState().students.u2.qses.fin, false);
assert.equal(doc(userPath).qses.fin, true);

const peer = await openBrowser();
const peerRun = session(second.quizId);
peer.saveStudent({ ...peer.getState().students.u2, qses: peerRun });
await peer.finishQuiz({ ...peerRun, pos: 2, fin: true }, second.result);
assert.equal(await tab.finishQuiz(done, first.result), true);
assert.equal(tab.getState().students.u2.qses.fin, true);
assert.deepEqual(tab.getState().students.u2.qlog, [legacy, entry(first), entry(second)]);
assert.equal(doc(userPath).qses.runId, second.quizId);
assert.equal(doc(userPath).cards.gather.s, 1);
assert.equal(count(), 2);
tab.close();
peer.close();

const answer = async (data) => (await run('/api/voca/quiz-answer', data)).json();
const event = (patch = {}) => ({ quizId: one.quizId, itemNo: 0, track: 'w', key: 'gather', day, kind: 'lc', ok: true, ...patch });
const answerCount = () => db.prepare('SELECT COUNT(*) AS n FROM voca_quiz_answers').get().n;
init({ cards: { gather: { s: 1, last: day - 2, d: day - 1, hist: [[day - 2, 0, 'c']] } } });
const stale = doc(userPath);
const [word, sent] = await Promise.all([
  answer(event()),
  answer(event({ quizId: two.quizId, track: 's', key: 'an "example" sentence.', kind: 'wt' })),
]);
assert.equal(word.replay, false);
assert.equal(sent.replay, false);
assert.equal(Object.hasOwn(doc(userPath).cards.gather, 'd'), false);
assert.deepEqual(doc(userPath).cards.gather.hist, [[day - 2, 0, 'c'], [day, 1, 'lc', 'q']]);
assert.deepEqual(doc(userPath).scards['an "example" sentence.'].hist, [[day, 1, 'wt', 'q']]);
const replay = await answer(event({ day: day + 1, kind: 'c', ok: false }));
assert.equal(replay.replay, true);
assert.equal(replay.correct, true);
assert.deepEqual(replay.card, doc(userPath).cards.gather);
assert.equal(answerCount(), 2);
await assert.rejects(answer(event({ key: 'another' })), { code: 'voca_quiz_question_changed' });
await assert.rejects(study({ ...stale, slastDone: day }, true), { status: 409 });
const current = doc(userPath);
await study({ ...current, slastDone: day }, true);
assert.equal(doc(userPath).quizReview, current.quizReview);
assert.equal(doc(userPath).slastDone, day);

const doneFromServer = await finish({ ...one, fromAnswers: true, result: { ...one.result, first: 0, best: 0, miss: ['fake'] } });
assert.deepEqual(doneFromServer.result, { ...entry(one), first: 1, best: 1, miss: [], wrongItems: [] });
assert.deepEqual((await finish(one)).result, doneFromServer.result);
const late = await answer(event({ itemNo: 1 }));
assert.equal(late.finished, true);
assert.equal(late.correct, null);
assert.equal(answerCount(), 1);
assert.deepEqual(doc(userPath).cards.gather.hist, [[day - 2, 0, 'c'], [day, 1, 'lc', 'q']]);
const failedEvent = event({ quizId: two.quizId, itemNo: 1 });
throwAt = 1;
await assert.rejects(answer(failedEvent), /injected failure/);
throwAt = null;
assert.equal(answerCount(), 1);
assert.equal((await answer(failedEvent)).replay, false);
assert.equal(answerCount(), 2);

init();
const spread = body({ fromAnswers: true, result: { day, track: 'w', src: 'all', n: 6 } });
for (const [itemNo, key, ok] of [[0, 'first', true], [2, 'third', true], [3, 'fourth', true], [4, 'fifth', false]]) {
  await answer(event({ quizId: spread.quizId, itemNo, key, ok }));
}
const spreadResult = await finish(spread);
assert.deepEqual(spreadResult.result, { ...entry(spread), first: 3, best: 2, miss: ['fifth'], wrongItems: [4] });
assert.equal(answerCount(), 0);

init();
const closing = body({ fromAnswers: true });
beforeFinishWrite = () => answer(event({ quizId: closing.quizId }));
assert.equal((await finish(closing)).result.first, 1);
assert.equal(answerCount(), 0);
assert.deepEqual(doc(userPath).cards.gather.hist, [[day, 1, 'lc', 'q']]);

const words = ['chair', 'river', 'table', 'green', 'pencil', 'window', 'orange', 'paper']
  .map((en, i) => ({ en, ko: `뜻 ${i + 1}` }));
const index = core.buildIndex([{ id: 'sample', name: '가상 단어장', words }]);
const config = { cards: {}, day, index, mode: 'mean', keys: index.order, n: 8, seed: 11 };
const quiz = core.buildQuiz(config);
const choice = quiz.q[0].opts.findIndex((option) => !option.ok);
const shifted = core.answer({ ...config, ses: quiz }, choice).ses;
assert.equal(quiz.q[5].itemNo, 5);
assert.equal(shifted.q[6].itemNo, 5);
assert.equal(shifted.q[4].retry, true);
assert.equal(shifted.q[4].itemNo, undefined);

init({});
let lostAnswer = true;
const afterLoss = await openBrowser(async (url, args) => {
  const response = await network(url, args);
  if (url === '/api/voca/quiz-answer' && lostAnswer) {
    lostAnswer = false;
    throw new TypeError('lost answer response');
  }
  return response;
});
const running = { ...quiz, runId: crypto.randomUUID(), answerLedger: true };
afterLoss.saveStudent({ ...afterLoss.getState().students.u2, qses: running }, true);
afterLoss.pinQuiz(running.runId);
const original = running.q[0];
const graded = core.answer({ ...config, ses: running }, original.opts.findIndex((option) => option.ok)).ses;
const action = event({ quizId: running.runId, key: original.k, kind: original.t, feedback: graded.fb, picked: graded.picked });
await assert.rejects(afterLoss.answerQuiz(action, graded), /lost answer response/);
assert.equal(afterLoss.getState().students.u2.qses.fb, null);
assert.equal(doc(userPath).qses.fb.ok, true);
const resumedTab = await openBrowser();
assert.equal(resumedTab.getState().students.u2.qses.first, 1);
assert.equal(resumedTab.getState().students.u2.qses.fb.ok, true);
const newRun = { ...quiz, runId: crypto.randomUUID(), answerLedger: true };
resumedTab.saveStudent({ ...resumedTab.getState().students.u2, qses: newRun }, true);
await resumedTab.flush();
assert.equal(await afterLoss.answerQuiz(action, graded), true);
assert.equal(afterLoss.getState().students.u2.qses.runId, running.runId);
assert.equal(afterLoss.getState().students.u2.qses.fb.ok, true);
assert.equal(doc(userPath).qses.runId, newRun.runId);

afterLoss.saveStudent({ ...afterLoss.getState().students.u2, qses: core.next(graded) });
await afterLoss.flush();
assert.equal(doc(userPath).qses.runId, newRun.runId);
assert.equal(answerCount(), 1);
assert.equal(doc(userPath).cards[original.k].hist.length, 1);
await afterLoss.finishQuiz({ ...graded, fin: true, pos: graded.q.length }, { day, track: 'w', src: 'again', n: 8 });
assert.equal(afterLoss.getState().students.u2.qlog.at(-1).first, 1);
assert.equal(doc(userPath).qses.fin, false);
afterLoss.close();
resumedTab.close();

async function http(url, args) {
  try { return await network(url, args); }
  catch (error) { return Response.json({ error: error.message, code: error.code }, { status: error.status || 500 }); }
}
init({});
const studying = await openBrowser(http);
const morning = core.recordReview(undefined, { day, ok: true, kind: 'c', mode: 'study' });
const dayLog = [{ day, n: 1, first: 1 }];
studying.saveStudent({ ...studying.getState().students.u2, cards: { morning }, lastDone: day, log: dayLog });
await answer(event({ key: 'evening' }));
await studying.flush();
assert.deepEqual(doc(userPath).cards.morning.hist, [[day, 1, 'c']]);
assert.deepEqual(doc(userPath).cards.evening.hist, [[day, 1, 'lc', 'q']]);
assert.deepEqual(doc(userPath).log, dayLog);
assert.equal(doc(userPath).lastDone, day);
studying.close();

init({});
const sequences = [];
let loseStudy = true;
const delayedStudy = await openBrowser(async (url, args) => {
  const response = await http(url, args);
  if (url === '/api/voca/doc') sequences.push(JSON.parse(args.body).studySeq);
  if (url === '/api/voca/doc' && loseStudy) {
    loseStudy = false;
    assert.equal(response.status, 200);
    const view = delayedStudy.getState().students.u2;
    delayedStudy.saveStudent({ ...view, cards: { ...view.cards, noon: morning }, lastDone: day, log: dayLog });
    await answer(event({ key: 'morning', ok: false }));
    throw new TypeError('first study response was lost after commit');
  }
  return response;
});
delayedStudy.saveStudent({ ...delayedStudy.getState().students.u2, cards: { morning } });
await delayedStudy.flush();
await delayedStudy.flush();
assert.deepEqual(sequences, [1, 1, 2]);
assert.deepEqual(doc(userPath).cards.morning.hist, [[day, 1, 'c'], [day, 0, 'lc', 'q']]);
assert.deepEqual(doc(userPath).cards.noon.hist, [[day, 1, 'c']]);
assert.equal(doc(userPath).lastDone, day);
delayedStudy.close();

init({});
const write = { path: userPath, data: { sid: userPath, lastDone: day }, studySeq: 1 };
const headers = { 'X-Voca-Client': 'fixtureclock', 'X-Voca-Qlog': '1', 'X-Voca-Study-Rebase': '1' };
throwAt = 1;
await assert.rejects(run('/api/voca/doc', write, 'PUT', headers), /injected failure/);
throwAt = null;
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM voca_study_clocks').get().count, 0);
assert.equal(doc(userPath).lastDone, undefined);
assert.equal((await run('/api/voca/doc', write, 'PUT', headers)).ok, true);
assert.equal((await (await run('/api/voca/doc', write, 'PUT', headers)).json()).replay, true);
assert.equal(doc(userPath).lastDone, day);

init({});
const sameModule = build(readState, core.recordReview, http, browserWindow, browserDocument, () => 0, () => {}, () => 0, () => {});
const firstVisit = sameModule({});
await firstVisit.init();
firstVisit.saveStudent({ ...firstVisit.getState().students.u2, lastDone: day });
await firstVisit.flush();
firstVisit.close();

const secondVisit = sameModule({});
await secondVisit.init();
secondVisit.saveStudent({ ...secondVisit.getState().students.u2, slastDone: day });
await secondVisit.flush();
assert.equal(doc(userPath).lastDone, day);
assert.equal(doc(userPath).slastDone, day);
assert.deepEqual(db.prepare('SELECT seq FROM voca_study_clocks ORDER BY client').all().map((row) => row.seq), [1, 1]);
secondVisit.close();

init({});
const ordinaryStatuses = [];
const ordinaryHttp = async (url, args) => {
  const response = await http(url, args);
  if (url === '/api/voca/doc') ordinaryStatuses.push(response.status);
  return response;
};
const a = await openBrowser(ordinaryHttp);
const b = await openBrowser(ordinaryHttp);
const newerDay = { day: day + 1, n: 1, first: 1 };
a.saveStudent({ ...a.getState().students.u2, cards: { morning }, log: [newerDay], lastDone: day + 1, act: day + 1, streak: 2 });
b.saveStudent({ ...b.getState().students.u2, cards: { noon: morning }, log: dayLog, lastDone: day, act: day, streak: 1 });
await a.flush();
await b.flush();
const result = doc(userPath);
assert.deepEqual(ordinaryStatuses, [200, 409, 200]);
assert.deepEqual(Object.keys(result.cards).sort(), ['morning', 'noon']);
assert.deepEqual(result.log, [...dayLog, newerDay]);
assert.equal(result.lastDone, day + 1);
assert.equal(result.act, day + 1);
assert.equal(result.streak, 2);
a.close();
b.close();
db.close();
console.log('Quiz and study saves: rollback, independent runs, late answers, competing study, lost responses and queued edits passed');
