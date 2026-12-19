// 재원생에게 레벨테스트 지정 (api_lt.js 의 /api/admin/lt/assign, /api/lt/info, /api/lt/start, ltAssigned): 모든 migration 을 메모리 sqlite 에 돌려 실제 SQL 로 확인해요
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const ROOT = new URL('../', import.meta.url);
const at = (rel) => new URL(rel, ROOT);
const MIG = fileURLToPath(at('migrations/'));
const { handleLtAdmin, handleLtPublic, ltAssigned } = await import(at('src/api_lt.js'));
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(fileURLToPath(at('migrations/' + f)), 'utf8'));
  const stmt = (sql) => {
    let args = [];
    const o = { bind: (...a) => { args = a; return o; }, all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) ?? null, run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } };
    o._run = () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; };
    return o;
  };
  const env = { DB: { prepare: stmt, batch: async (l) => { db.exec('BEGIN'); try { const out = l.map((s) => s._run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } } };
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  q("INSERT INTO classes (id, name, created_at) VALUES (1, '고1 반', 1)");
  for (const [id, n] of [[11, '가'], [12, '나']]) q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (?, 'student', ?, ?, 'x', 'x', 1, 1, 1)", id, 'u' + id, n);
  q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (13, 'student', 'u13', '그만둠', 'x', 'x', 1, 1, 0)");
  return { db, env, q };
}
const teacher = { id: 1, role: 'admin' };
const req = (path, body, method = 'POST') => new Request('http://x' + path, body ? { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1' } } : { method: method === 'POST' ? 'GET' : method });
const adm = async (env, path, body, method) => { try { const r = await handleLtAdmin(req(path, body, method), env, path, teacher); return { status: r.status, j: await r.json() }; } catch (e) { return { status: e.status || 500, j: { error: e.message } }; } };
const pub = async (env, user, path, body) => { try { const r = await handleLtPublic(req(path, body), env, path.split('?')[0], user); return { status: r.status, j: await r.json() }; } catch (e) { return { status: e.status || 500, j: { error: e.message, code: e.code } }; } };
const stu = (id) => ({ id, role: 'student' });
const form = { name: '가', grade: 8, consent: true };

{ // 1. 지정: 학생 둘과 그만둔 학생(빼요), 영역은 voc, read
  const { env, db } = setup();
  const r = await adm(env, '/api/admin/lt/assign', { user_ids: [11, 12, 13, 999], mods: ['read', 'voc'] });
  eq([r.status, r.j.n, r.j.mods], [200, 2, ['voc', 'read']], '그만둔 학생과 없는 학생은 빼고 영역은 정해진 차례로');
  eq((await ltAssigned(env, 11)).mods, ['voc', 'read'], '학생 11 지정');
  eq(await ltAssigned(env, 13), null, '그만둔 학생은 지정 없음');
  eq((await adm(env, '/api/admin/lt/assign', { user_ids: [] })).status, 400, '학생 없이 지정하면 오류');
  // 2. 다시 지정하면 새 영역으로 바뀌고 한 줄만 남아요
  await adm(env, '/api/admin/lt/assign', { user_ids: [11], preset: 'all' });
  eq(db.prepare('SELECT COUNT(*) AS n FROM lt_assign WHERE user_id = 11').get().n, 1, '다시 지정해도 한 줄');
  eq((await ltAssigned(env, 11)).mods.length >= 4, true, '새 영역 묶음');
  eq((await adm(env, '/api/admin/lt/assign')).j.assigns.length, 2, '목록');
}
{ // 3. 링크 받기를 꺼 둬도 지정한 학생은 보고, 지정 안 한 학생은 못 봐요
  const { env, db } = setup();
  db.prepare("INSERT INTO settings (key, value) VALUES ('lt_open', '0')").run();
  await adm(env, '/api/admin/lt/assign', { user_ids: [11], mods: ['voc'] });
  const assignment = await ltAssigned(env, 11);
  const info = await pub(env, stu(11), `/api/lt/info?a=${assignment.id}`);
  eq([info.j.open, info.j.mods.map((m) => m.key), !!info.j.assigned], [true, ['voc'], true], '지정한 학생은 닫혀 있어도 열려요');
  const closedPublic = await pub(env, stu(11), '/api/lt/info?p=read');
  eq([closedPublic.j.open, closedPublic.j.assigned], [false, null], '지정이 있어도 공개 접수가 닫혀 있으면 공개 링크도 닫혀요');
  const info2 = await pub(env, stu(12), '/api/lt/info');
  eq([info2.j.open, info2.j.assigned], [false, null], '지정 안 한 학생은 닫혀 있어요');
  eq((await pub(env, stu(12), '/api/lt/start', { ...form, assign: 1 })).status, 403, '남의 지정으로는 시작 못 해요');
  eq((await pub(env, null, '/api/lt/start', { ...form, assign: 1 })).status, 403, '로그인 없이 지정으로 시작 못 해요');
  eq((await pub(env, stu(12), '/api/lt/start', form)).status, 403, '지정 없이 닫힌 링크는 못 시작');
  // 4. 시작: 영역은 지정한 대로(학생이 보낸 mods 는 무시), 응시와 이어져요
  const st = await pub(env, stu(11), '/api/lt/start', { ...form, mods: ['voc', 'gram', 'read', 'listen', 'write'], assign: info.j.assigned.id });
  eq(st.status, 200, '지정한 학생 시작');
  const ss = db.prepare('SELECT id, user_id, kind, state FROM lt_sessions').get();
  eq([ss.user_id, ss.kind, JSON.parse(ss.state).mods], [11, 'member', ['voc']], '계정과 이어지고 지정한 영역만');
  eq(db.prepare('SELECT session_id FROM lt_assign WHERE user_id = 11').get().session_id, ss.id, '지정에 응시가 이어져요');
  eq((await ltAssigned(env, 11)).id, 1, '시작했어도 안 끝났으면 아직 지정 중');
  eq((await adm(env, '/api/admin/lt/assign')).j.assigns.find((a) => a.user_id === 11).state, 'running', '선생님 목록: 보는 중');
  // 5. 끝나면 지정이 끝나요
  db.prepare('UPDATE lt_sessions SET finished_at = 9, status = ? WHERE id = ?').run('done', ss.id);
  eq(await ltAssigned(env, 11), null, '끝나면 지정이 사라져요');
  eq((await adm(env, '/api/admin/lt/assign')).j.assigns.find((a) => a.user_id === 11).state, 'done', '선생님 목록: 끝냄');
  // 6. 끝난 뒤 다시 지정하면 새 줄, 끝난 기록은 그대로
  await adm(env, '/api/admin/lt/assign', { user_ids: [11], mods: ['gram'] });
  eq(db.prepare('SELECT COUNT(*) AS n FROM lt_assign WHERE user_id = 11').get().n, 2, '끝난 지정은 남기고 새로 지정');
  eq((await ltAssigned(env, 11)).mods, ['gram'], '새 지정');
  // 7. 취소
  const id = (await ltAssigned(env, 11)).id;
  await adm(env, `/api/admin/lt/assign/${id}`, {}, 'DELETE');
  eq(await ltAssigned(env, 11), null, '취소하면 사라져요');
}

{ // 공개 링크는 선택한 영역을 쓰고, 잘못된 지정 주소는 닫힌 안내를 보여요.
  const { env, q } = setup();
  q("INSERT INTO settings (key, value) VALUES ('lt_open', '1')");
  await adm(env, '/api/admin/lt/assign', { user_ids: [11], mods: ['voc'] });
  const assignment = await ltAssigned(env, 11);
  for (const [link, mods] of [['p=read', ['read']], ['m=listen,write', ['listen', 'write']]]) {
    const { j } = await pub(env, stu(11), '/api/lt/info?' + link);
    eq([j.open, j.assigned, j.mods.map((m) => m.key)], [true, null, mods], '공개 링크의 영역을 유지해요');
  }
  for (const [user, id, reason] of [[stu(11), '0', 'missing'], [stu(11), 'wrong', 'missing'], [stu(12), assignment.id, 'missing'], [null, assignment.id, 'login']]) {
    const { j } = await pub(env, user, `/api/lt/info?a=${id}`);
    eq([j.open, j.assigned, j.mods, j.assignmentUnavailable], [false, null, [], reason], '지정이 없으면 공개 시험을 열지 않아요');
  }
  await adm(env, `/api/admin/lt/assign/${assignment.id}`, {}, 'DELETE');
  const { j } = await pub(env, stu(11), `/api/lt/info?a=${assignment.id}`);
  eq([j.open, j.assignmentUnavailable], [false, 'missing'], '취소한 지정도 공개 시험을 열지 않아요');
}

{ // 8. 링크로 본 결과: 이름이 같은 재원생이 한 명이면 알려 주고, 이으면 재원생이 돼요
  const { env, db, q } = setup();
  q("INSERT INTO lt_sessions (token_hash, name, grade, kind, status, state, created_at, updated_at) VALUES ('t0', '가', 8, 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))");
  q("INSERT INTO lt_sessions (token_hash, name, grade, kind, status, state, created_at, updated_at) VALUES ('t1', '나', 8, 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))");
  q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (14, 'student', 'u14', '나', 'x', 'x', 1, 1, 1)");
  q("INSERT INTO lt_sessions (token_hash, name, grade, kind, status, state, created_at, updated_at) VALUES ('t2', '그만둠', 8, 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))");
  const l = (await adm(env, '/api/admin/lt')).j.sessions;
  const by = (n) => l.find((x) => x.name === n);
  eq(by('가').match && by('가').match.id, 11, '이름이 같은 재원생 한 명이면 알려 줘요');
  eq(by('나').match, null, '같은 이름이 둘이면 고르게 해요(알리지 않아요)');
  eq(by('그만둠').match, null, '그만둔 학생은 알리지 않아요');
  const id = by('가').id;
  eq((await adm(env, '/api/admin/lt/' + id)).j.session.match.name, '가', '상세에도 같은 안내');
  const r = await adm(env, '/api/admin/lt/' + id, { user_id: 11 }, 'PUT');
  eq([r.j.session.user_id, r.j.session.kind, r.j.session.match], [11, 'member', null], '이으면 재원생, 안내는 사라져요');
}

{ // 9. 이름이 같아도 학교나 학년이 어긋나면 빠른 잇기를 숨기고, 같은 지정은 응시를 하나만 둬요 (GPT #755)
  const { env, db, q } = setup();
  q("UPDATE users SET school = '대화고', grade = '고3' WHERE id = 11");
  const ins = (t, school, grade) => q(`INSERT INTO lt_sessions (token_hash, name, grade, school, kind, status, state, created_at, updated_at) VALUES ('${t}', '가', ${grade}, '${school}', 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))`);
  ins('m1', '대화고', 12); ins('m2', '가좌중', 8); ins('m3', '대화고', 7);
  const l = (await adm(env, '/api/admin/lt')).j.sessions;
  const at = (g, sc) => l.find((x) => x.grade === g && x.school === sc);
  eq(!!at(12, '대화고').match, true, '학교와 학년이 맞으면 알려요');
  eq(at(8, '가좌중').match, null, '학교가 다르면 숨겨요');
  eq(at(7, '대화고').match, null, '학년이 크게 다르면 숨겨요');
  // 같은 지정을 두 번 시작하면 응시는 하나
  await adm(env, '/api/admin/lt/assign', { user_ids: [12], mods: ['voc'] });
  const a = await ltAssigned(env, 12);
  const f = { name: '나', grade: 8, consent: true, assign: a.id };
  const s1 = await pub(env, stu(12), '/api/lt/start', f);
  const first = db.prepare('SELECT id FROM lt_sessions WHERE user_id = 12').get().id;
  const s2 = await pub(env, stu(12), '/api/lt/start', f);
  eq([s1.status, s2.status, s2.j.code], [200, 409, 'lt_running'], '다른 기기에서 시작한 응시가 있으면 지우지 않고 알려요');
  eq(db.prepare('SELECT id FROM lt_sessions WHERE user_id = 12').all().map((r) => r.id), [first], '먼저 시작한 응시는 그대로');
  // 두 기기가 동시에 시작해도 지정에 붙는 응시는 하나: 붙이는 쓰기는 '아직 비어 있을 때만'
  eq(Number(db.prepare('UPDATE lt_assign SET session_id = 999 WHERE id = ? AND session_id IS NULL').run(a.id).changes), 0, '이미 붙은 지정에는 다른 응시가 못 붙어요');
  const s3 = await pub(env, stu(12), '/api/lt/start', { ...f, restart: true });
  const after = db.prepare('SELECT id FROM lt_sessions WHERE user_id = 12').all().map((r) => r.id);
  eq([s3.status, after.length, after[0] !== first, (await ltAssigned(env, 12)).session_id === after[0]], [200, 1, true, true], '학생이 고르면 처음부터 다시: 응시는 새것 하나');
  // 학교급이 다른 같은 이름은 숨겨요 (가상중학교 중3 재원생, 가상고등학교 고1 응시)
  q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active, school, grade) VALUES (21, 'student', 'u21', '다', 'x', 'x', 1, 1, 1, '가상중학교', '중3')");
  q("INSERT INTO lt_sessions (token_hash, name, grade, school, kind, status, state, created_at, updated_at) VALUES ('m9', '다', 10, '가상고등학교', 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))");
  q("INSERT INTO lt_sessions (token_hash, name, grade, school, kind, status, state, created_at, updated_at) VALUES ('m10', '다', 9, '가상중', 'new', 'running', '{}', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER))");
  const l2 = (await adm(env, '/api/admin/lt')).j.sessions.filter((x) => x.name === '다');
  eq(l2.find((x) => x.school === '가상고등학교').match, null, '가상중학교와 가상고등학교는 다른 학교');
  eq(!!l2.find((x) => x.school === '가상중').match, true, "'가상중'과 '가상중학교'는 같은 학교");
}

{ // 10. 지정 영역을 모두 건너뛰면 지정은 남고 '미응시', 끝난 결과를 지우면 지정도 정리 (GPT #755)
  const { env, db } = setup();
  await adm(env, '/api/admin/lt/assign', { user_ids: [11], mods: ['listen'] });
  const a = await ltAssigned(env, 11);
  const st = await pub(env, stu(11), '/api/lt/start', { ...form, assign: a.id });
  const tok = st.j.token;
  const skip = await handleLtPublic(new Request('http://x/api/lt/skip', { method: 'POST', body: JSON.stringify({ mod: 'listen' }), headers: { 'Content-Type': 'application/json', 'X-LT-Token': tok } }), env, '/api/lt/skip', stu(11));
  eq((await skip.json()).view.done, true, '듣기만 지정하고 건너뛰면 시험은 끝나요');
  eq(!!(await ltAssigned(env, 11)), true, '지정은 남아 학생 홈에 다시 떠요');
  eq((await adm(env, '/api/admin/lt/assign')).j.assigns.find((x) => x.user_id === 11).state, 'skipped', '선생님 목록: 미응시');
  // 다시 보고 끝내면 끝냄, 그 결과를 지우면 지정도 사라져요
  await adm(env, '/api/admin/lt/assign', { user_ids: [12], mods: ['voc'] });
  const b = await ltAssigned(env, 12);
  await pub(env, stu(12), '/api/lt/start', { ...form, name: '나', assign: b.id });
  const sid = db.prepare('SELECT id FROM lt_sessions WHERE user_id = 12').get().id;
  db.prepare("UPDATE lt_sessions SET finished_at = 9, status = 'done' WHERE id = ?").run(sid);
  eq((await adm(env, '/api/admin/lt/assign')).j.assigns.find((x) => x.user_id === 12).state, 'done', '끝냄');
  await adm(env, '/api/admin/lt/' + sid, {}, 'DELETE');
  eq([await ltAssigned(env, 12), db.prepare('SELECT COUNT(*) AS n FROM lt_assign WHERE user_id = 12').get().n], [null, 0], '끝난 결과를 지우면 같은 시험이 다시 지정되지 않아요');
}
console.log(`레벨테스트 지정 검사 끝: ${checks}개 통과`);
