// 숙어 단원 세트 읽기 (voca/idiom.js idiomLoadForLab, GPT PR604): 범위별 결과, 들어올 때마다 판·권한 다시 확인, 늦은 옛 응답 무시,
// 실패하면 그 범위 결과를 지움, 켜진 단원만 필요로 셈, 실패 원인 문구
import assert from 'node:assert/strict';
import { labIdiomIds, idiomLoadForLab, idiomScope, idiomScopeState, idiomForgetScopes, idiomWhy, idiomForget } from '../public/assets/voca/idiom.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const unit = (tag) => ({ ver: tag, units: Array.from({ length: 60 }, (_, i) => ({ u: i + 1, topic: '', items: Array.from({ length: 10 }, (_, j) => ({ id: `idm-a${String(i * 10 + j + 1).padStart(3, '0')}`, en: `${tag} ${i}-${j}`, ko: '뜻', sen: 's', tr: 't', form: '', blank: false })) })) });
const A = { sha: 'a'.repeat(64), data: unit('A') }, B = { sha: 'b'.repeat(64), data: unit('B') };

// 가짜 서버 (실제 함수는 그대로, fetch 만 대역)
const srv = { cur: A, studentStatus: 200, code: '', calls: [], delay: {} };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const res = (status, body, headers = {}) => new Response(body == null ? null : JSON.stringify(body), { status, headers });
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url);
  const snap = srv.cur;
  srv.calls.push(u);
  if (srv.delay[u]) await wait(srv.delay[u]);
  if (u === '/api/admin/idiom?info=1') return res(200, { files: { student: snap ? { sha: snap.sha } : null } });
  if (u === '/api/admin/idiom?f=student') return snap ? res(200, snap.data, { 'X-Idiom-Sha': snap.sha }) : res(404, { code: 'not_found' });
  if (u === '/api/voca/idiom') {
    if (srv.studentStatus !== 200) return res(srv.studentStatus, { code: srv.code });
    if (!snap) return res(404, { code: 'not_found' });
    const inm = (opt.headers || {})['If-None-Match'];
    if (inm === `"${snap.sha}"`) return res(304, null, { 'X-Idiom-Sha': snap.sha });
    return res(200, snap.data, { 'X-Idiom-Sha': snap.sha });
  }
  throw new Error('unexpected ' + u);
};
const count = (u) => srv.calls.filter((x) => x === u).length;

// ---- 켜진 단원만
eq(labIdiomIds({ sets: [{ id: 'idm-u01', on: false }] }), [], '꺼진 단원은 필요로 세지 않음 (서버 labHasIdiom 과 같음)');
eq(labIdiomIds({ sets: [{ id: 'idm-u01', on: true }, { id: 'idm-u61', on: true }, { id: 'idm-u02', on: 'true' }, { id: 'cc-1', on: true }, { id: 'idm-u01', on: true }] }), ['idm-u01'], '유효한 켜진 단원만, 중복 없이');

// ---- 학생: 들어올 때마다 다시 확인, 같은 판이면 304
const S1 = idiomScope(false, 'u9');
let r = await idiomLoadForLab({ admin: false, scope: S1 });
eq([r.sha, Object.keys(r.sets).length, r.sets['idm-u01'].words[0].en], [A.sha, 60, 'A 0-0'], '학생 첫 진입: A판 60세트');
const n1 = count('/api/voca/idiom');
r = await idiomLoadForLab({ admin: false, scope: S1 });
ok(count('/api/voca/idiom') === n1 + 1 && r.sets['idm-u01'].words[0].en === 'A 0-0', '다시 들어오면 서버에 다시 물음 (304, 같은 결과)');
srv.cur = B;
r = await idiomLoadForLab({ admin: false, scope: S1 });
eq([r.sha, r.sets['idm-u01'].words[0].en], [B.sha, 'B 0-0'], '서버 판이 B 로 바뀌면 다음 진입에서 B');
// 권한이 사라지면 예전 결과를 쓰지 않고 지움
srv.studentStatus = 403; srv.code = 'not_assigned';
await assert.rejects(idiomLoadForLab({ admin: false, scope: S1 }), /not_assigned/); checks++;
eq(idiomScopeState(S1).sets, undefined, '403 이면 그 범위 결과를 지움');
srv.studentStatus = 404; srv.code = 'not_open';
await assert.rejects(idiomLoadForLab({ admin: false, scope: S1 }), /not_open/); checks++;
srv.studentStatus = 200;

// ---- 범위가 섞이지 않음 (반·계정·미리보기)
idiomForgetScopes(); srv.cur = A;
await idiomLoadForLab({ admin: true, scope: idiomScope(true, 'c1') });
const before = count('/api/voca/idiom');
srv.studentStatus = 403; srv.code = 'not_assigned';
await assert.rejects(idiomLoadForLab({ admin: false, scope: idiomScope(false, 'u9') }), /not_assigned/); checks++;
ok(count('/api/voca/idiom') === before + 1, '선생님 범위의 결과가 있어도 학생 범위는 따로 서버에 물음');
ok(!!idiomScopeState(idiomScope(true, 'c1')).sets && !idiomScopeState(idiomScope(false, 'u9')).sets, '학생 실패가 선생님 범위를 지우지 않음');
srv.studentStatus = 200;

// ---- 선생님: 같은 판이면 info 만, 바뀌면 다시 받음
idiomForgetScopes(); idiomForget(); srv.cur = A; srv.calls = [];
const T = idiomScope(true, 'c1');
await idiomLoadForLab({ admin: true, scope: T });
await idiomLoadForLab({ admin: true, scope: T });
eq([count('/api/admin/idiom?info=1'), count('/api/admin/idiom?f=student')], [2, 1], '선생님: 들어올 때마다 판 확인, 같은 판이면 파일은 한 번만');
srv.cur = B;
r = await idiomLoadForLab({ admin: true, scope: T });
eq([r.sha, count('/api/admin/idiom?f=student')], [B.sha, 2], '선생님: 판이 바뀌면 다시 받음');
srv.cur = null;
await assert.rejects(idiomLoadForLab({ admin: true, scope: T }), /not_uploaded/); checks++;
eq(idiomScopeState(T).sets, undefined, '자료가 없어지면 선생님 범위 결과도 지움');

// ---- 늦게 온 옛 요청이 새 결과를 덮지 않음 (GPT 재현: afterNew=b, afterOld=a). 다시 불러오기(force)가 새 요청을 시작해요
idiomForgetScopes(); srv.cur = A;
const L = idiomScope(false, 'u7');
srv.delay['/api/voca/idiom'] = 80;
const pOld = idiomLoadForLab({ admin: false, scope: L }); // A 판 요청 (느림)
await wait(5);
srv.cur = B; srv.delay['/api/voca/idiom'] = 0;
const rNew = await idiomLoadForLab({ admin: false, scope: L, force: true }); // B 판 요청 (빠름)
eq(rNew.sha, B.sha, '새 요청: B');
const rOld = await pOld;
eq([rOld.sha, idiomScopeState(L).sha], [B.sha, B.sha], '늦게 끝난 옛 요청은 B 를 덮지 않고, 기다리던 화면도 B 를 받음 (끝없이 기다리지 않음)');
srv.delay = {};

// ---- 같은 범위를 두 화면이 동시에 읽으면 요청 하나를 함께 씀 (GPT r2: 먼저 시작한 화면이 끝없이 대기)
idiomForgetScopes(); idiomForget(); srv.cur = A; srv.calls = [];
const C1 = idiomScope(true, 'c1');
srv.delay['/api/admin/idiom?info=1'] = 40;
const [x1, x2] = await Promise.all([idiomLoadForLab({ admin: true, scope: C1 }), idiomLoadForLab({ admin: true, scope: C1 })]);
eq([x1.sha, x2.sha, count('/api/admin/idiom?info=1')], [A.sha, A.sha, 1], '동시에 읽은 두 화면 모두 결과를 받고 요청은 하나');
srv.delay = {};
// 다시 불러오기 중 실패해도 앞서 기다리던 화면은 같은 실패를 받음 (조용히 멈추지 않음)
srv.delay['/api/voca/idiom'] = 60;
const L2 = idiomScope(false, 'u8');
const q1 = idiomLoadForLab({ admin: false, scope: L2 });
await wait(5);
srv.studentStatus = 403; srv.code = 'not_assigned'; srv.delay = {};
await assert.rejects(idiomLoadForLab({ admin: false, scope: L2, force: true }), /not_assigned/); checks++;
await assert.rejects(q1, /not_assigned/); checks++;
srv.studentStatus = 200;
// 끝난 뒤에는 새로 들어오면 다시 서버에 물음 (진행 중 요청이 남아 있지 않음)
const before2 = count('/api/admin/idiom?info=1');
await idiomLoadForLab({ admin: true, scope: C1 });
eq(count('/api/admin/idiom?info=1'), before2 + 1, '끝난 요청은 다시 쓰지 않고, 새로 들어오면 다시 확인');

// ---- 실패 원인 문구
eq(idiomWhy('not_found'), idiomWhy('not_uploaded'), '학생 쪽 not_found 와 선생님 쪽 not_uploaded 는 같은 안내');
ok(idiomWhy('not_found').includes('올리지 않았어요') && idiomWhy('not_assigned').includes('켜져 있지 않아요') && idiomWhy('not_open').includes('열리지 않았어요') && idiomWhy('http_500').includes('인터넷'), '원인별 안내');

console.log(`check-idiom-load: ${checks}개 확인 통과`);
