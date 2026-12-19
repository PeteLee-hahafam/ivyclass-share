// 숙어 단어책 학생 읽기 (api_idiom.js handleIdiomStudent, 설계 stage3 6-3): 닫혀 있을 때와, 열었을 때 실제 반 설정으로만 판단하는지
import assert from 'node:assert/strict';
import { handleIdiomStudent, labHasIdiom, IDIOM_STUDENT_OPEN } from '../src/api_idiom.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

const labs = {
  c1: { sets: [{ id: 'cc-1', on: true }, { id: 'idm-u03', on: true }] },
  c2: { sets: [{ id: 'idm-u03', on: false }, { id: 'cc-1', on: true }] },
  c3: { sets: [{ id: 'idm-u61', on: true }, { id: 'idm-u1', on: true }, { id: 'idm-u00', on: true }] },
  c4: { sets: [{ id: 'idm-u60', on: 'true' }] },
  c5: 'not json',
};
const env = {
  DB: { prepare: (sql) => ({ bind: (p) => ({ first: async () => { assert.match(sql, /voca_docs WHERE path = \?/); const k = p.split('/')[0]; return k in labs ? { data: typeof labs[k] === 'string' ? labs[k] : JSON.stringify(labs[k]) } : null; } }) }) },
  BUCKET: {
    get: async (k) => (k === 'voca/idiom/student.json' && !env.empty ? { body: '{"ver":"x"}', customMetadata: { ready: '1', sha: 'f'.repeat(64) } } : null),
    head: async (k) => (k === 'voca/idiom/student.json' && !env.empty ? { customMetadata: { ready: '1', sha: 'f'.repeat(64) } } : null),
  },
};
const req = (u = '/api/voca/idiom?class_id=1', method = 'GET', headers = {}) => new Request('https://x' + u, { method, headers });
const call = async (user, open = true, r = req()) => { try { const res = await handleIdiomStudent(r, env, new URL(r.url).pathname, user, open); return res ? { status: res.status, sha: res.headers.get('X-Idiom-Sha'), cc: res.headers.get('Cache-Control') } : null; } catch (e) { return { err: e.status, code: e.code }; } };
const stu = (cid) => ({ id: 9, role: 'student', class_id: cid });

eq(IDIOM_STUDENT_OPEN, false, '원장님 결정 전: 학생 읽기는 닫혀 있음');
eq(await call(stu(1), false), { err: 404, code: 'not_open' }, '닫혀 있으면 켜진 반 학생도 404');
eq(await handleIdiomStudent(req(), env, '/api/voca/idiom', stu(1)).then(() => 'open', (e) => e.code), 'not_open', '기본값(코드 그대로, open 인자 없이)도 닫힘');
eq(await call(stu(1), true, req('/api/voca/state')), null, '다른 경로는 건드리지 않음');
eq(await call(null), { err: 401, code: 'login_required' }, '로그인 안 함 401');
eq(await call({ id: 1, role: 'admin', class_id: null }), { err: 403, code: 'forbidden' }, '선생님 계정은 이 길이 아님');
eq(await call(stu(null)), { err: 403, code: 'no_class' }, '반 없는 학생 403');
eq(await call(stu(7)), { err: 403, code: 'not_assigned' }, '반 설정이 없는 반 403');
eq(await call(stu(2)), { err: 403, code: 'not_assigned' }, '숙어 세트가 꺼진 반 403');
eq(await call(stu(3)), { err: 403, code: 'not_assigned' }, '잘못된 단원 번호(idm-u61, idm-u1, idm-u00)만 있는 반 403');
eq(await call(stu(4)), { err: 403, code: 'not_assigned' }, 'on 이 글자 "true" 인 반 403');
eq(await call(stu(5)), { err: 403, code: 'not_assigned' }, '반 설정이 깨진 반 403');
eq(await call(stu(2), true, req('/api/voca/idiom?class_id=1')), { err: 403, code: 'not_assigned' }, '다른 반 번호를 보내도 자기 반 설정으로 판단');
eq(await call(stu(1)), { status: 200, sha: 'f'.repeat(64), cc: 'private, no-store' }, '숙어 단원이 켜진 반 학생은 학생 파일만 받음');
eq((await call(stu(1), true, req('/api/voca/idiom', 'PUT'))).err, 405, '학생은 쓰기 불가');
ok(labHasIdiom({ sets: [{ id: 'idm-u01', on: true }] }) && labHasIdiom({ sets: [{ id: 'idm-u60', on: true }] }) && !labHasIdiom(null) && !labHasIdiom({}) && !labHasIdiom({ sets: [{ id: ' idm-u01', on: true }] }), '단원 번호 01~60 만');
// 판 확인 (304): 같은 판이면 600표현을 다시 보내지 않음. 권한 검사는 그 앞에서 매번 해요
eq(await call(stu(1), true, req('/api/voca/idiom', 'GET', { 'If-None-Match': `"${'f'.repeat(64)}"` })), { status: 304, sha: 'f'.repeat(64), cc: 'private, no-store' }, '같은 판이면 304');
eq(await call(stu(1), true, req('/api/voca/idiom', 'GET', { 'If-None-Match': `"${'a'.repeat(64)}"` })), { status: 200, sha: 'f'.repeat(64), cc: 'private, no-store' }, '다른 판이면 새 파일 200');
eq(await call(stu(2), true, req('/api/voca/idiom', 'GET', { 'If-None-Match': `"${'f'.repeat(64)}"` })), { err: 403, code: 'not_assigned' }, '판이 같아도 숙어가 꺼진 반은 403 (권한 먼저)');
env.empty = true;
eq(await call(stu(1)), { err: 404, code: 'not_found' }, '학생 파일이 아직 없으면 404 not_found');
env.empty = false;
console.log(`check-idiom-student: ${checks}개 확인 통과`);
