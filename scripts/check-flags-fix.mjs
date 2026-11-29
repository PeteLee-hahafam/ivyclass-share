// 알린 문항 창에서 바로 처리 (api_flags.js accept, fix): 모든 migration 을 메모리 sqlite 에 돌려 실제 SQL 로 확인해요 (node 22 node:sqlite)
// GPT PR614 검수 사례: 동시에 처리해도 서로 덮지 않기, 옛 문제로 알린 것이 새 답안을 고치지 않기, 그사이 선생님이 정한 칸 지키기
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
// 파일 경로는 fileURLToPath 로 (윈도에서 URL.pathname 은 '/C:/…' 이 되어 못 찾아요, GPT PR615)
const ROOT = new URL('../', import.meta.url);
const at = (rel) => new URL(rel, ROOT);
const MIG = fileURLToPath(at('migrations/'));
const { handleFlagsAdmin, handleFlagsStudent } = await import(at('src/api_flags.js'));
const { saveAttempt, setCell } = await import(at('src/quiz.js'));
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(fileURLToPath(at('migrations/' + f)), 'utf8'));
  const hooks = { beforeBatch: null, afterBatch: null };
  const stmt = (sql) => {
    let args = [];
    const o = { bind: (...a) => { args = a; return o; }, all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) || null, run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) };
    o._run = () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } });
    return o;
  };
  const env = { DB: { prepare: stmt, batch: async (l) => {
    await new Promise((r) => setTimeout(r, 5)); // 다른 요청이 끼어들 틈
    if (hooks.beforeBatch) { const h = hooks.beforeBatch; hooks.beforeBatch = null; h(); }
    let out;
    db.exec('BEGIN'); try { out = l.map((s) => s._run()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    if (hooks.afterBatch) { const h = hooks.afterBatch; hooks.afterBatch = null; await h(); }
    return out;
  } } };
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  q("INSERT INTO classes (id, name, created_at) VALUES (1, '반', 1)");
  for (const [id, n] of [[11, '가'], [12, '나'], [13, '다']]) q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (?, 'student', ?, ?, 'x', 'x', 1, 1, 1)", id, 'u' + id, n);
  const items = [
    { no: 1, type: 'mc', area: 'content', q: '무엇?', text: '', choices: ['a', 'b', 'c', 'd'], answer: 0, why: '' },
    { no: 2, type: 'sa', kind: 'word', area: 'vocab', q: '단어?', text: '', answer: 'color', accept: [], hint: '' },
  ];
  for (const [col, ver] of [['quiz', 555], ['homework', 777]]) void 0;
  q("INSERT INTO lectures (id, title, source, status, created_at, updated_at, quiz, homework) VALUES (101, '강의', '', 'done', 1, 1, ?, ?)", JSON.stringify({ v: 1, ver: 555, items }), JSON.stringify({ v: 1, ver: 777, items }));
  return { db, env, q, hooks };
}
const user = { id: 1, role: 'admin' };
const req = (path, body) => new Request('http://x' + path, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {});
const callA = async (env, path, body) => { try { const r = await handleFlagsAdmin(req(path, body), env, path, user); return { status: r.status, j: await r.json() }; } catch (e) { return { status: e.status, j: { error: e.message } }; } };
const callS = async (env, uid, body) => { const r = await handleFlagsStudent(req('/api/student/flags', body), env, '/api/student/flags', { id: uid, role: 'student' }); return r.status; };

for (const [kind, T, V] of [['quiz', 'quiz_attempts', 'quiz_ver'], ['hw', 'hw_attempts', 'hw_ver']]) {
  const ver = kind === 'quiz' ? 555 : 777;
  const col = kind === 'quiz' ? 'quiz' : 'homework';
  const att = (q, uid, ans, res, v = ver) => q(`INSERT INTO ${T} (user_id, lecture_id, ${V}, answers, results, score, total, created_at, updated_at) VALUES (?, 101, ?, ?, ?, ?, 2, 5, 5)`, uid, v, JSON.stringify(ans), JSON.stringify(res), res.filter((r) => r === 1 || r === 2).length);
  const resOf = (db, uid) => { const r = db.prepare(`SELECT results, score FROM ${T} WHERE user_id = ? ORDER BY id DESC`).get(uid); return [JSON.parse(r.results), r.score]; };

  // 1. 기본: 학생이 알리면 답안 번호와 문제 번호가 적혀요, accept 하면 그 칸만 2 로
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    eq(await callS(env, 11, { kind, ref: 101, qid: '1', no: 1, note: 'x' }), 200, `${kind} 학생 알림`);
    eq(await callS(env, 11, { kind, ref: 101, qid: '2', no: 2 }), 200, `${kind} 학생 알림 2`);
    const fl = db.prepare('SELECT id, att, ver FROM q_flags ORDER BY id').all();
    eq(fl.map((x) => x.ver), [ver, ver], `${kind} 알림에 문제 번호`);
    const g = await callA(env, '/api/admin/flags');
    eq(g.j.flags.map((f) => [f.res, f.fver, f.qver]), [[0, ver, ver], [0, ver, ver]], `${kind} GET res fver qver`);
    // 2. 같은 학생 두 문항을 동시에 '맞은 것으로' → 둘 다 남아요
    const [a1, a2] = await Promise.all([callA(env, '/api/admin/flags/accept', { id: fl[0].id, ver, att: fl[0].att }), callA(env, '/api/admin/flags/accept', { id: fl[1].id, ver, att: fl[1].att })]);
    eq([a1.status, a2.status], [200, 200], `${kind} 동시 accept 둘 다 성공`);
    eq(resOf(db, 11), [[2, 2], 2], `${kind} 동시 accept 덮지 않음`);
    eq(db.prepare('SELECT result FROM q_flags ORDER BY id').all().map((x) => x.result), ['ok', 'ok'], `${kind} 알림 닫힘`);
    // 이미 닫힌 알림 다시 → 409
    eq((await callA(env, '/api/admin/flags/accept', { id: fl[0].id, ver, att: fl[0].att })).status, 409, `${kind} 닫힌 알림`);
  }
  // 3. 옛 문제로 알린 것: 문제가 바뀌고 학생이 새로 냈으면 새 답안을 고치지 않아요
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1 });
    const { id: fid, att: fatt } = db.prepare('SELECT id, att FROM q_flags').get();
    const L = JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c); L.ver = ver + 1;
    q(`UPDATE lectures SET ${col} = ?`, JSON.stringify(L));
    att(q, 11, [1, 'color'], [0, 1], ver + 1);
    eq((await callA(env, '/api/admin/flags/accept', { id: fid, ver, att: fatt })).status, 409, `${kind} 옛 문제 번호로 accept 거절`);
    eq((await callA(env, '/api/admin/flags/accept', { id: fid, ver: ver + 1, att: fatt })).status, 409, `${kind} 새 번호를 보내도 알림이 옛 문제면 거절`);
    eq(resOf(db, 11), [[0, 1], 1], `${kind} 새 답안 그대로`);
    eq(db.prepare('SELECT done_at FROM q_flags').get().done_at, null, `${kind} 알림은 열린 채`);
    const g = await callA(env, '/api/admin/flags');
    eq(g.j.flags[0].res, null, `${kind} GET 에서 옛 알림은 res 없음`);
  }
  // 학생이 다시 풀어서(같은 문제 번호) 답안이 바뀐 경우도 거절
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1 });
    const { id: fid, att: fatt } = db.prepare('SELECT id, att FROM q_flags').get();
    q(`DELETE FROM ${T}`);
    att(q, 11, [2, 'color'], [0, 1]);
    eq((await callA(env, '/api/admin/flags/accept', { id: fid, ver, att: fatt })).status, 409, `${kind} 다시 푼 답안은 거절`);
    eq(resOf(db, 11), [[0, 1], 1], `${kind} 다시 푼 답안 그대로`);
  }
  // 4. 서로 다른 두 문항 정답을 동시에 고치기 → 둘 다 남아요
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]); att(q, 12, [1, 'color'], [0, 1]); att(q, 13, [1, 'color'], [3, 1]);
    const items = JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c).items;
    const [f1, f2] = await Promise.all([
      callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 }),
      callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '2', ver, item: items[1], answer: 'color', accept: ['colour'] }),
    ]);
    eq([f1.status, f2.status], [200, 200], `${kind} 동시 fix 둘 다 성공`);
    const L = JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c);
    eq([L.ver, L.items[0].answer, L.items[1].accept], [ver, 1, ['colour']], `${kind} 두 문항 모두 고쳐짐, ver 그대로`);
    eq([resOf(db, 11), resOf(db, 12), resOf(db, 13)], [[[1, 1], 2], [[1, 1], 2], [[3, 1], 1]], `${kind} 다시 채점 (선생님이 정한 3은 그대로)`);
    // 같은 문항을 본 뒤 다른 사람이 먼저 고쳤으면 409
    eq((await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 2 })).status, 409, `${kind} 옛 문항을 보고 고치면 거절`);
    eq(JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c).items[0].answer, 1, `${kind} 앞 정답 그대로`);
    eq((await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver: ver - 1, item: L.items[0], answer: 2 })).status, 409, `${kind} 옛 문제 번호로 고치면 거절`);
  }
  // 5. 다시 채점하는 사이에 선생님이 그 칸을 틀림(3)으로 정했으면 덮지 않아요
  {
    const { db, env, q, hooks } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    const items = JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c).items;
    hooks.beforeBatch = () => q(`UPDATE ${T} SET results = '[3,0]' WHERE user_id = 11`);
    const r = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 });
    eq(r.status, 200, `${kind} fix 성공`);
    eq(resOf(db, 11)[0], [3, 0], `${kind} 그사이 정한 틀림 그대로`);
    eq(r.j.regraded, 0, `${kind} 다시 채점한 수 0`);
  }
}
// GPT PR614 재검수 (7149246042) 경계
for (const [kind, T, V] of [['quiz', 'quiz_attempts', 'quiz_ver'], ['hw', 'hw_attempts', 'hw_ver']]) {
  const ver = kind === 'quiz' ? 555 : 777;
  const col = kind === 'quiz' ? 'quiz' : 'homework';
  const TT = { table: T, col, ver: V };
  const att = (q, uid, ans, res, v = ver) => q(`INSERT INTO ${T} (user_id, lecture_id, ${V}, answers, results, score, total, created_at, updated_at) VALUES (?, 101, ?, ?, ?, ?, 2, 5, 5)`, uid, v, JSON.stringify(ans), JSON.stringify(res), res.filter((r) => r === 1 || r === 2).length);
  const resOf = (db, uid) => { const r = db.prepare(`SELECT results, score FROM ${T} WHERE user_id = ? ORDER BY id DESC`).get(uid); return [JSON.parse(r.results), r.score]; };
  const lec = (db) => JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c);
  // E1. 409 이면 아무것도 바뀌지 않아요: 읽은 뒤 문제 번호가 바뀌고 그 문항이 이번 새 정답과 같은 내용으로 바뀐 경우
  {
    const { db, env, q, hooks } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1 });
    const items = lec(db).items;
    hooks.beforeBatch = () => { const L = lec(db); L.ver = ver + 1; L.items[0] = { ...L.items[0], answer: 1 }; q(`UPDATE lectures SET ${col} = ?`, JSON.stringify(L)); };
    const r = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 });
    eq(r.status, 409, `${kind} E1 409`);
    eq(resOf(db, 11), [[0, 0], 0], `${kind} E1 옛 답안 그대로`);
    eq(db.prepare('SELECT done_at FROM q_flags').get().done_at, null, `${kind} E1 알림 열린 채`);
  }
  // E2. 창을 연 뒤 학생이 같은 문제 번호로 다시 풀고 다시 알림 → 옛 창의 accept 는 409, 새 답안과 새 알림 그대로
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1, given: 'b' });
    const seen = db.prepare('SELECT id, att FROM q_flags').get();
    q(`DELETE FROM ${T}`);
    att(q, 11, [2, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1, given: 'c' });
    eq(db.prepare('SELECT id FROM q_flags').get().id, seen.id, `${kind} E2 같은 알림 번호`);
    eq((await callA(env, '/api/admin/flags/accept', { id: seen.id, ver, att: seen.att })).status, 409, `${kind} E2 옛 창 accept 409`);
    eq(resOf(db, 11), [[0, 0], 0], `${kind} E2 새 답안 그대로`);
    eq(db.prepare('SELECT done_at FROM q_flags').get().done_at, null, `${kind} E2 새 알림 열린 채`);
  }
  // E2b. 읽은 뒤 batch 직전에 다시 풀고 다시 알린 경우도 닫지 않아요
  {
    const { db, env, q, hooks } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    await callS(env, 11, { kind, ref: 101, qid: '1', no: 1 });
    const seen = db.prepare('SELECT id, att FROM q_flags').get();
    hooks.beforeBatch = () => { q(`DELETE FROM ${T}`); att(q, 11, [2, 'colour'], [0, 0]); const nid = db.prepare(`SELECT id FROM ${T}`).get().id; q('UPDATE q_flags SET att = ?, created_at = created_at + 1 WHERE id = ?', nid, seen.id); };
    eq((await callA(env, '/api/admin/flags/accept', { id: seen.id, ver, att: seen.att })).status, 409, `${kind} E2b batch 직전 재알림 409`);
    eq(resOf(db, 11), [[0, 0], 0], `${kind} E2b 새 답안 그대로`);
    eq(db.prepare('SELECT done_at FROM q_flags').get().done_at, null, `${kind} E2b 알림 열린 채`);
  }
  // E3. 고치기가 답안을 읽은 뒤, 문항을 바꾸기 전에 들어온 답안도 다시 채점해요
  {
    const { db, env, q, hooks } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    const items = lec(db).items;
    hooks.beforeBatch = () => att(q, 12, [1, 'color'], [0, 1]);
    const r = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 });
    eq(r.status, 200, `${kind} E3 fix`);
    eq([resOf(db, 11), resOf(db, 12)], [[[1, 0], 1], [[1, 1], 2]], `${kind} E3 늦게 들어온 답안도 새 정답으로`);
    eq(r.j.regraded, 2, `${kind} E3 다시 채점 2`);
  }
  // E4. 학생이 옛 문제로 채점한 뒤 저장하기 직전에 정답이 고쳐졌으면, 새 정답으로 다시 채점해서 넣어요 (saveAttempt)
  {
    const { db, env, q } = setup();
    const raw = db.prepare(`SELECT ${col} AS c FROM lectures`).get().c;
    const items = lec(db).items;
    const r = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 });
    eq(r.status, 200, `${kind} E4 fix`);
    const used = await saveAttempt(env, TT, 13, 101, raw, [1, 'color']);
    eq([used.items[0].answer, resOf(db, 13)], [1, [[1, 1], 2]], `${kind} E4 새 정답으로 채점해서 저장`);
    // 이미 낸 답안이 있으면 그대로
    await saveAttempt(env, TT, 13, 101, db.prepare(`SELECT ${col} AS c FROM lectures`).get().c, [0, 'x']);
    eq(resOf(db, 13), [[1, 1], 2], `${kind} E4 두 번 내도 처음 것 그대로`);
  }
  // E5. 성적표·강의 화면의 칸 바꾸기(setCell)도 동시에 다른 칸을 바꿔도 덮지 않아요
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    const aid = db.prepare(`SELECT id FROM ${T}`).get().id;
    const items = lec(db).items;
    await Promise.all([setCell(env, TT, aid, ver, 0, 2, items[0]), setCell(env, TT, aid, ver, 1, 2, items[1])]);
    eq(resOf(db, 11), [[2, 2], 2], `${kind} E5 두 칸 모두`);
    eq(await setCell(env, TT, aid, ver, 0, 3, { ...items[0], answer: 3 }), null, `${kind} E5 문항이 다르면 null`);
    eq(await setCell(env, TT, aid, ver + 1, 0, 3, items[0]), null, `${kind} E5 문제 번호가 다르면 null`);
  }
}

// GPT PR614 3차 (7149471667)
for (const [kind, T, V] of [['quiz', 'quiz_attempts', 'quiz_ver'], ['hw', 'hw_attempts', 'hw_ver']]) {
  const ver = kind === 'quiz' ? 555 : 777;
  const col = kind === 'quiz' ? 'quiz' : 'homework';
  const TT = { table: T, col, ver: V };
  const att = (q, uid, ans, res, v = ver) => q(`INSERT INTO ${T} (user_id, lecture_id, ${V}, answers, results, score, total, created_at, updated_at) VALUES (?, 101, ?, ?, ?, ?, 2, 5, 5)`, uid, v, JSON.stringify(ans), JSON.stringify(res), res.filter((r) => r === 1 || r === 2).length);
  const resOf = (db, uid) => JSON.parse(db.prepare(`SELECT results FROM ${T} WHERE user_id = ? ORDER BY id DESC`).get(uid).results);
  const lec = (db) => JSON.parse(db.prepare(`SELECT ${col} AS c FROM lectures`).get().c);
  // E6. 1번 고치기(A)가 읽은 뒤 늦은 답안이 들어오고, A 의 첫 묶음 뒤 늦은 답안 다시 채점 전에 2번 고치기(B)가 끝나도 A 의 다시 채점이 돼요
  {
    const { db, env, q, hooks } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    const items = lec(db).items;
    let b;
    hooks.beforeBatch = () => att(q, 12, [1, 'colour'], [0, 0]);
    hooks.afterBatch = async () => { b = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '2', ver, item: items[1], answer: 'color', accept: ['colour'] }); };
    const a = await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 });
    eq([a.status, b.status], [200, 200], `${kind} E6 두 고치기 성공`);
    eq([resOf(db, 11), resOf(db, 12)], [[1, 1], [1, 1]], `${kind} E6 늦은 답안도 두 문항 모두 다시 채점`);
    const L = lec(db);
    eq([L.items[0].answer, L.items[1].accept, L.ver], [1, ['colour'], ver], `${kind} E6 두 문항 모두 고쳐짐`);
    eq(Object.keys(L).includes('rev'), false, `${kind} E6 문제 전체에는 표가 없어요`);
  }
  // E7. setCell: 읽은 뒤 문제 번호만 바뀌고 문항 내용은 같으면 바꾸지 않아요
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    const aid = db.prepare(`SELECT id FROM ${T}`).get().id;
    const items = lec(db).items;
    const L = lec(db); L.ver = ver + 1; q(`UPDATE lectures SET ${col} = ?`, JSON.stringify(L));
    eq(await setCell(env, TT, aid, ver, 0, 2, items[0]), null, `${kind} E7 지금 문제 번호가 다르면 null`);
    eq(resOf(db, 11), [0, 0], `${kind} E7 옛 답안 그대로`);
  }
  // E8. 고친 문항에 표(rev)가 있어도 학생 화면과 다시 고치기는 그대로 돼요
  {
    const { db, env, q } = setup();
    att(q, 11, [1, 'colour'], [0, 0]);
    let items = lec(db).items;
    eq((await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 1 })).status, 200, `${kind} E8 첫 고치기`);
    items = lec(db).items;
    eq(typeof items[0].rev, 'string', `${kind} E8 문항 안의 표`);
    eq((await callA(env, '/api/admin/flags/fix', { kind, ref: 101, qid: '1', ver, item: items[0], answer: 2 })).status, 200, `${kind} E8 다시 고치기`);
    eq([lec(db).items[0].answer, resOf(db, 11)], [2, [0, 0]], `${kind} E8 다시 채점`);
    const { reviewQuiz, publicQuiz } = await import(at('src/quiz.js'));
    eq(['rev' in reviewQuiz(lec(db)).items[0], 'rev' in publicQuiz(lec(db)).items[0]], [false, false], `${kind} E8 학생에게는 표가 안 보여요`);
  }
}

console.log(`알린 문항 바로 처리 확인 끝: ${checks}개 통과`);
