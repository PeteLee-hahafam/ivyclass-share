import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleVoca } from '../src/api_voca.js';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(file, migrations), 'utf8'));
}
db.exec("INSERT INTO classes(id,name,created_at) VALUES(1,'가상 반',1)");
db.exec(`INSERT INTO users (id,role,login_id,name,pw_hash,pw_salt,created_at,class_id,active)
  VALUES (2,'student','fixture','가상 학생','x','x',1,1,1),(3,'student','fixture-3','가상 학생 3','x','x',1,1,1)`);
const env = { DB: {
  prepare(sql) {
    const stmt = db.prepare(sql);
    const bind = (...values) => {
      const args = sql.includes('?1') ? [Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))] : values;
      return {
        all() { return { results: stmt.all(...args) }; },
        first() { return stmt.get(...args); },
      };
    };
    return { ...bind(), bind };
  },
  batch(statements) { return statements.map((stmt) => stmt.all()); },
} };

const user = { id: 2, role: 'student', class_id: 1 };
const path = 'c1/tests/sample';
const sid = 'u2';
const peer = { day: 105, score: 3, total: 5, answers: [0, 0, 0, 1, 1] };
const first = { day: 105, score: 0, total: 1, answers: ['other'] };
const initial = { id: 'sample', name: '가상 시험', items: [] };
const seed = db.prepare(`INSERT OR REPLACE INTO voca_docs (path,cid,uid,data,updated_at,updated_by) VALUES (?,1,NULL,?,1,1)`);
function reset(attempt) {
  seed.run(path, JSON.stringify({ ...initial, attempts: { u3: peer, ...(attempt ? { u2: attempt } : {}) } }));
}
async function request(url, opts) {
  return handleVoca(new Request('https://fixture.invalid' + url, opts), env, url.split('?')[0], user);
}
async function read(url = '/api/voca/state') { return (await request(url)).json(); }
async function put(attempt) {
  return request('/api/voca/doc', { method: 'PUT', body: JSON.stringify({ path, data: { attempts: { u2: attempt } } }) });
}
const snapshot = () => JSON.parse(db.prepare('SELECT data FROM voca_docs WHERE path=?').get(path).data);
const high = { day: 106, score: 1, total: 1, answers: ['gather'], tries: 2, first: 0, best: 1 };
const low = { day: 106, score: 0, total: 1, answers: ['other'], tries: 2, first: 0, best: 0 };

reset();
assert.ok((await put(first)).ok);
assert.deepEqual(snapshot().attempts.u2, first);
assert.deepEqual(snapshot().attempts.u3, peer);

reset(first);
await put(high);
const staleResponse = await (await put({ ...low, first: 1 })).json();
assert.deepEqual(snapshot().attempts.u2, { ...low, best: 1 });
assert.deepEqual(staleResponse.attemptSummary, { first: 0, best: 1 });
assert.deepEqual([snapshot().name, snapshot().attempts.u3], [initial.name, peer]);
await put(low);
assert.deepEqual(snapshot().attempts.u2, { ...low, best: 1 });
const changedTotal = { day: 107, score: 0, total: 2, answers: [] };
await put(changedTotal);
assert.deepEqual(snapshot().attempts.u2, changedTotal);
db.prepare('DELETE FROM voca_docs WHERE path=?').run(path);
await assert.rejects(put(first), (error) => error.status === 404);

// 실제 학생 저장소를 가상 네트워크와 API에 연결해 저장 직후 화면의 점수도 봐요.
const doc = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
const win = { addEventListener() {}, removeEventListener() {} };
const storeSource = readFileSync(new URL('../public/assets/voca/store.js', import.meta.url), 'utf8')
  .replace(/^import[^\n]+\n/gm, '').replace('export function createStore', 'function createStore');
const boot = new Function('api', 'fetch', 'document', 'window', 'setInterval', 'clearInterval', storeSource + '\nreturn createStore;');
async function open(fetch = request) {
  const make = boot(read, fetch, doc, win, () => 0, () => {});
  const store = make({});
  await store.init();
  return store;
}
function save(store, attempt) {
  const test = store.getState().tests.sample;
  store.saveTest({ ...test, attempts: { ...test.attempts, [sid]: attempt } });
}
const display = (store) => store.getState().tests.sample.attempts[sid];

reset(first);
const laptop = await open();
const tablet = await open();
save(laptop, high);
await laptop.flush();
save(tablet, low);
await tablet.flush();
assert.deepEqual(display(tablet), { ...low, best: 1 });
assert.deepEqual(snapshot().attempts.u2, { ...low, best: 1 });
laptop.close();
tablet.close();

// 먼저 전송한 응답이 나중에 도착해도 새 화면을 되돌리지 않아요.
reset(first);
let release;
let firstStored;
let secondStored;
const stored = new Promise((resolve) => { firstStored = resolve; });
const newerStored = new Promise((resolve) => { secondStored = resolve; });
const ordered = await open(async (url, opts) => {
  const response = await request(url, opts);
  const attempt = JSON.parse(opts.body).data.attempts.u2;
  if (attempt?.score !== 0) {
    secondStored();
    return response;
  }
  return new Promise((resolve) => {
    release = () => resolve(response);
    firstStored();
  });
});
save(ordered, low);
const pending = ordered.flush();
await stored;
save(ordered, high);
let finished = false;
const later = ordered.flush().then(() => { finished = true; });
await newerStored;
assert.equal(finished, false);
release();
await Promise.all([pending, later]);
assert.deepEqual(display(ordered), high);
assert.deepEqual(snapshot().attempts.u2, high);
ordered.close();

reset(first);
const oldWorker = await open(async () => new Response(JSON.stringify({ ok: true, at: 1 })));
save(oldWorker, low);
await oldWorker.flush();
assert.deepEqual(display(oldWorker), low);
oldWorker.close();
db.close();
console.log('보카 최고점: 첫 점수와 최고점을 보존하고 지연 응답 및 이전 응답 형식 확인');
