// AI 결과를 보낸 엔진과 선생님이 직접 채점한 결과를 임시 DB에서 확인해요.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleLtAdmin, ltTaskDone } from '../src/api_lt.js';
import { LT_WBANK, LT_RUBRIC } from '../src/lt/core.js';

const db = new DatabaseSync(':memory:');
const dir = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
  db.exec(readFileSync(new URL(name, dir), 'utf8'));
}
let beforeWrite;
const env = { DB: {
  prepare(sql) {
    let args = [];
    return {
      bind(...params) { args = params; return this; },
      first() { return db.prepare(sql).get(...args); },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { return db.prepare(sql).run(...args); },
    };
  },
  batch(statements) {
    if (beforeWrite) {
      const hook = beforeWrite;
      beforeWrite = null;
      hook();
    }
    return statements.map((stmt) => stmt.run());
  },
} };
const addSession = db.prepare(`INSERT INTO lt_sessions
  (id, token_hash, name, grade, state, status, created_at, updated_at, finished_at)
  VALUES (?, ?, '가상 학생', 8, ?, 'scoring', 1, 1, 1)`);
const addTask = db.prepare("INSERT INTO tasks (id,kind,status,payload,created_at,updated_at) VALUES (?,'ltwrite','running',?,1,1)");
const level = db.prepare('SELECT state,status,summary FROM lt_sessions WHERE id=?');
const task = db.prepare('SELECT id,payload,status,error FROM tasks WHERE id=?');
const stateFor = (answers) => ({
  v: 1, student: { name: '가상 학생', grade: 8 }, date: '2026-12-01', mods: ['write'], done: true,
  res: { write: { tier: 'B', answers, times: {}, scoring: null } },
});
const [one, two] = LT_WBANK.B.items.filter((item) => item.kind === 'cond').map((item) => item.id);
assert(one && two);
const essay = Object.fromEntries(LT_RUBRIC.map((r) => [r.key, 3]));
const raw = (items) => ({ lt: { items, essay } });
let id = 0;
const start = (answers) => {
  const n = ++id;
  addSession.run(n, 'fixture-'+n, JSON.stringify(stateFor(answers)));
  addTask.run(n, JSON.stringify({sid:n}));
  return n;
};
const a={id:one,points:0};
const b={id:two,points:2};
for (const items of [[a], [a,b,b], [a,{...b,points:''}], [a,{...b,points:3}], [a,{...b,points:1.5}], [a,{...b,points:false}]]) {
  const n=start({[one]:'I try.',[two]:'I can try.'});
  await ltTaskDone(env,task.get(n),raw(items));
  assert.equal(level.get(n).status,'review');
  assert.equal(JSON.parse(level.get(n).state).res.write.scoring,null);
  assert.equal(level.get(n).summary,null);
  assert.equal(task.get(n).status,'failed');
  await ltTaskDone(env,task.get(n),raw([a,b]));
  assert.equal(level.get(n).status,'review');
}
for (const [answers,items,points] of [
  [{[one]:'I try.',[two]:'I can try.'},[a,b],[0,2]],
  [{[one]:'I try.',[two]:'  '},[a],[0,0]],
  [{[one]:'I try.',[two]:'  '},[a,b],[0,0]],
]) {
  const n=start(answers);
  await ltTaskDone(env,task.get(n),raw(items));
  const out=level.get(n);
  const sc=JSON.parse(out.state).res.write.scoring.items;
  assert.equal(out.status,'done');
  assert.deepEqual(sc.filter(x=>x.id===one||x.id===two).map(x=>x.points),points);
  assert.equal(!!sc.find(x=>x.id===two).note,points[1]===0);
  assert.notEqual(JSON.parse(out.summary).mods.write,null);
  assert.equal(task.get(n).status,'done');
}

const n=start({[one]:'I try.'});
const teacher={...stateFor({[one]:'I try.'}),res:{write:{tier:'B',scoring:{by:'teacher',items:[]},answers:{[one]:'I try.'}}}};
beforeWrite=()=>db.prepare("UPDATE lt_sessions SET state=?, status='done', summary=? WHERE id=?").run(JSON.stringify(teacher),'{"teacher":true}',n);
await ltTaskDone(env,task.get(n),raw([a]));
assert.deepEqual(JSON.parse(level.get(n).state),teacher);
assert.equal(level.get(n).summary,'{"teacher":true}');

const m = start({[one]: 'I try.', [two]: 'I can try.'});
await ltTaskDone(env, task.get(m), raw([a]));
const path = '/api/admin/lt/' + m;
const put = async (scoring) => (await handleLtAdmin(new Request('https://fixture.invalid' + path, {
  method: 'PUT', body: JSON.stringify({ scoring }),
}), env, path)).json();
const partial = await put({ items: [{ id: one, points: 0 }] });
assert.equal(partial.session.status, 'review');
assert.equal(partial.scoring.need, true);
assert.equal(JSON.parse(level.get(m).summary).mods.write, null);
const complete = await put({ items: [{ id: two, points: 2 }], essay });
assert.equal(complete.session.status, 'done');
assert.equal(complete.scoring.need, false);
assert.notEqual(JSON.parse(level.get(m).summary).mods.write, null);
db.close();
console.log('라이팅 점수 누락/중복/잘못된 값, 실제 0점/무응답과 선생님 채점 우선 확인.');
