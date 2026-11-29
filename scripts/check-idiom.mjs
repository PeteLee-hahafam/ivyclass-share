// 숙어와 구동사 사이트 단어책 (api_idiom.js, voca/idiom.js, core.buildIndex 의 blank:false):
//  1) 기존 6권 책 예문의 빈칸 자리가 하나도 바뀌지 않았는지  2) 영구 ID 열쇠 · 같은 철자 두 표현 · 빈칸 제외
//  3) 지금 시험 기능이 그대로 쓰는 범위(c/r 고르기, w 영어 쓰기)  4) 서버 권한 · 학생 파일 열쇠 허용 목록 · 실패 때 예전 판 보존
// 사용: node scripts/check-idiom.mjs            (IDIOM_JSON=<idiom.json 경로> 를 주면 실제 600표현 자료도 확인해요)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, findAt, hasBlank, makeTest, gradeTest, bookDay, keyOf } from '../public/assets/voca/core.js';
import { idiomSets, idiomKey, isIdiomKey, idiomPair, idiomView } from '../public/assets/voca/idiom.js';
import { handleIdiom, checkStudent, checkTeacher, findAt as serverFindAt } from '../src/api_idiom.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

// ---- 1) 기존 6권 책 예문: blank 칸이 없는 낱말은 예전과 똑같이 findAt(sen, form || en) 자리
const bookDir = join(root, 'public/assets/voca/book');
let nWords = 0;
for (const f of readdirSync(bookDir).filter((x) => x.endsWith('.json')).sort()) {
  const all = JSON.parse(readFileSync(join(bookDir, f), 'utf8'));
  const sets = Object.entries(all).map(([id, ex]) => ({ id, kind: 'cc', name: id, words: Object.entries(ex).map(([en, [sen, tr, form]]) => ({ en: en.replace(/\|\d+$/, ''), ko: '뜻', sen, tr, form })) }));
  const ix = buildIndex(sets);
  const ixTrue = buildIndex(sets.map((s) => ({ ...s, words: s.words.map((w) => ({ ...w, blank: true })) })));
  for (const s of sets) for (const w of s.words) {
    const x = ix.map.get(keyOf(w.en));
    const sn = x.sens.find((y) => y.sen === w.sen);
    if (sn) { assert.equal(sn.at, findAt(w.sen, w.form || w.en), `${f} ${w.en}`); nWords++; }
  }
  eq(JSON.stringify([...ixTrue.map]), JSON.stringify([...ix.map]), `${f}: blank:true 를 붙여도 색인이 같음`);
}
ok(nWords > 1000, `기존 6권 책 예문 ${nWords}개의 빈칸 자리가 예전 규칙 그대로`);

// ---- 2) 합성 600표현 (실제 자료와 같은 모양)
const kinds = ['g', 'a', 'x'];
function fake() {
  const units = [];
  let n = 0;
  for (let u = 1; u <= 60; u++) {
    const items = [];
    for (let i = 0; i < 10; i++) {
      n++;
      const id = `idm-${kinds[n % 3]}${String(n).padStart(3, '0')}`;
      const en = `phrase ${n}`;
      items.push({ id, en, ko: `뜻 ${n}`, sen: `We use phrase ${n} here.`, tr: `해석 ${n}`, form: en, blank: true, cue: '', src: '' });
    }
    units.push({ u, topic: `주제 ${u}`, items });
  }
  // 같은 철자 표현 두 개 (다른 단원, 다른 ID)
  Object.assign(units[0].items[0], { en: 'look for', form: 'look for', sen: 'I look for my key.' });
  Object.assign(units[1].items[0], { en: 'look for', form: 'looking for', sen: 'She is looking for a job.' });
  // 빈칸 불가: 표제어가 예문에 그대로 있어도 빈칸 자리를 두지 않아야 해요
  Object.assign(units[2].items[0], { en: 'give up', form: '', blank: false, sen: 'They never give up.' });
  // 빈칸 불가: 떨어져 들어 있는 표현
  Object.assign(units[2].items[1], { en: 'hand over', form: '', blank: false, sen: 'He handed the key over to me.' });
  return { ver: '합성 자료', units };
}
const data = fake();
eq(checkStudent(data), { items: 600, blank: 598 }, '합성 자료 검사 통과');
const sets = idiomSets(data, 'c'.repeat(64)); // 학생 파일 sha 를 실어야 숙어 시험을 낼 수 있어요 (C-2)
eq(sets.length, 60, '세트 60');
ok(sets.every((s) => s.kind === 'book' && s.readonly && s.words.length === 10), 'kind book, 읽기 전용, 세트마다 10');
ok(sets.every((s) => bookDay(s.name) === null), '세트 이름이 책 Day 묶음(bookDay)과 겹치지 않음');
const ix = buildIndex(sets);
eq(ix.order.length, 600, '열쇠 600');
ok(ix.order.every(isIdiomKey), '열쇠는 모두 idm:');
const lf = ix.order.filter((k) => ix.map.get(k).en === 'look for');
eq(lf.length, 2, '같은 철자 look for 가 열쇠 둘');
eq(lf, [idiomKey(data.units[0].items[0].id), idiomKey(data.units[1].items[0].id)], '열쇠 = idm:+영구 ID');
const gu = ix.map.get(idiomKey(data.units[2].items[0].id));
ok(findAt(gu.sens[0].sen, gu.en) >= 0, '(대조) give up 은 철자로는 예문에서 찾아짐');
eq(gu.sens[0].at, -1, 'blank:false → 빈칸 자리 없음');
ok(!hasBlank(gu), 'blank:false → hasBlank 아님');
ok(!hasBlank(ix.map.get(idiomKey(data.units[2].items[1].id))), '떨어진 표현 hand over 도 빈칸 없음');
ok(ix.map.get(lf[1]).sens[0].at >= 0, '빈칸 가능 예문은 form(looking for) 자리');
eq(ix.order.filter((k) => hasBlank(ix.map.get(k))).length, 598, '빈칸 가능 598');
// 다른 단어장의 같은 철자와 섞이지 않음
const mixed = buildIndex([{ id: 'cc-1', kind: 'cc', name: '단어장', words: [{ en: 'look for', ko: '찾다', sen: '', form: 'look for' }] }, ...sets]);
ok(mixed.map.has('look for') && mixed.map.get('look for').ko === '찾다', '클래스카드 look for 는 제 열쇠 그대로');
eq(mixed.order.length, 601, '섞어도 열쇠 601 (기록 안 섞임)');
eq(mixed.map.get(lf[0]).from.map((f) => f.id), ['idm-u01'], '숙어 열쇠의 출처는 그 단원 세트만');

// ---- 3) 지금 시험 기능 재사용 범위: makeTest 는 c(→ c/r 고르기), w(영어 쓰기)만. 예문 빈칸·뜻 쓰기 시험은 새로 만들어야 해요
const keys = sets[0].words.map((w) => w.k);
const tc = makeTest({ id: 't1', name: '시험', day: 1, keys, n: 10, type: 'c', index: ix });
ok(tc.items.length === 10 && tc.items.every((i) => i.t === 'c' || i.t === 'r') && tc.items.every((i) => isIdiomKey(i.k)), '고르기 시험 10문항, 열쇠 idm:');
const tw = makeTest({ id: 't2', name: '시험', day: 1, keys, n: 10, type: 'w', index: ix });
ok(tw.items.every((i) => i.t === 'w'), '영어 쓰기 시험 w');
const g = gradeTest(tw, tw.items.map((i) => ix.map.get(i.k).en), ix);
eq([g.score, g.total], [10, 10], '영어 쓰기: 표현을 그대로 쓰면 정답');
const tb = makeTest({ id: 't3', name: '시험', day: 1, keys, n: 10, type: 'b', index: ix });
ok(tb.items.every((i) => i.t !== 'b'), '(현행) b 를 주어도 빈칸 문항이 나오지 않음 → 예문 빈칸 시험은 새 구현');

// ---- 학생 파일 검사: 걸러야 하는 것
const clone = () => JSON.parse(JSON.stringify(data));
const rej = (fn, m) => { try { fn(); } catch (e) { eq(e.status, 400, m); return; } assert.fail('통과하면 안 됨: ' + m); };
rej(() => { const d = clone(); d.units[0].items[0].clue = '교사용 단서'; checkStudent(d); }, '교사용 단서 칸');
rej(() => { const d = clone(); d.units[0].recall = ['정답']; checkStudent(d); }, '교사용 정답 칸');
rej(() => { const d = clone(); d.units[5].items[3].id = d.units[0].items[1].id; checkStudent(d); }, 'ID 중복');
rej(() => { const d = clone(); d.units[0].items[1].id = 'idm-z001'; checkStudent(d); }, 'ID 모양');
rej(() => { const d = clone(); d.units[0].items[1].form = ''; checkStudent(d); }, '빈칸 가능인데 form 없음');
rej(() => { const d = clone(); delete d.units[0].items[1].blank; checkStudent(d); }, 'blank 없음');
rej(() => { const d = clone(); d.units.pop(); checkStudent(d); }, '59단원');
rej(() => { const d = clone(); d.units[0].items.pop(); checkStudent(d); }, '9표현');
rej(() => { const d = clone(); d.units[0].items[2].ko = ' '; checkStudent(d); }, '뜻 빈칸');
// GPT PR600 검수 7122733386 재현 세 가지
rej(() => { const d = clone(); d.units[0].items[1].id = [d.units[0].items[0].id]; checkStudent(d); }, 'ID 가 배열 ["idm-…"] (문자열 아님)');
rej(() => { const d = clone(); d.units[0].items[1].id = 7; checkStudent(d); }, 'ID 가 숫자');
rej(() => { const d = clone(); d.units[0].items[1].form = 'not in sentence'; checkStudent(d); }, '빈칸 가능인데 form 이 예문에 없음');
rej(() => { const d = clone(); d.units[0].items[1].form = 'phrase'; d.units[0].items[1].sen = 'Many phrases here.'; checkStudent(d); }, 'form 이 낱말 일부로만 있음 (경계 규칙)');
rej(() => { const d = clone(); d.units[0].items[1].cue = 3; checkStudent(d); }, 'cue 가 글 아님');
rej(() => { const d = clone(); d.units[0].topic = ['x']; checkStudent(d); }, 'topic 이 글 아님');
// 서버 findAt 이 사이트 core.findAt 과 같은 규칙
const edge = [['Look for it.', 'look for'], ['lookfor', 'look for'], ['outlook for', 'look for'], ['a.b', '.'], ['He gave up.', 'gave up'], ['They gave-up', 'gave'], ['', 'x'], ['x', ''], ['(a+b) works', 'a+b'], ['Ünder way', 'under way'], ['I set off at 7', 'set off']];
for (const [a, b] of [...edge, ...data.units.flatMap((u) => u.items.map((i) => [i.sen, i.form]))]) assert.equal(serverFindAt(a, b), findAt(a, b), `findAt ${a} / ${b}`);
checks++;

// ---- 4) 서버: 메모리 R2
class Obj { constructor(key, bytes, o = {}) { this.key = key; this.bytes = bytes; this.size = bytes.byteLength; this.customMetadata = o.customMetadata || {}; } }
function bucket() {
  const m = new Map(); let puts = 0;
  return { m, get puts() { return puts; },
    async put(k, v, o) { puts++; m.set(k, new Obj(k, new Uint8Array(v instanceof ArrayBuffer ? v : v.buffer), o)); },
    async head(k) { return m.get(k) || null; },
    async get(k) { const x = m.get(k); return x ? Object.assign(Object.create(x), { body: x.bytes }) : null; } };
}
const owner = { id: 1, role: 'admin', name: '원장', staff: 0 };
const staff = { id: 2, role: 'admin', name: '선생', staff: 1 };
const req = (method, path, body) => new Request('https://x' + path, { method, body });
const call = async (env, r, user) => { try { return await handleIdiom(r, env, new URL(r.url).pathname, user); } catch (e) { return { err: e.status, code: e.code }; } };
const env = { BUCKET: bucket() };
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
eq(await call(env, req('GET', '/api/admin/books'), staff), null, '다른 경로 null');
let r = await call(env, req('GET', '/api/admin/idiom?f=student'), staff); eq(r.err, 404, '올리기 전 404');
r = await call(env, req('GET', '/api/admin/idiom?f=../x'), staff); eq(r.err, 400, '파일 이름 거절');
r = await call(env, req('PUT', '/api/admin/idiom?f=student', enc(data)), staff); eq(r.err, 403, '선생님 올리기 거절');
r = await call(env, req('PUT', '/api/admin/idiom?f=student', new TextEncoder().encode('{not json')), owner); eq(r.code, 'not_json');
const leaky = clone(); leaky.units[3].items[0].criteria = '허용 기준';
r = await call(env, req('PUT', '/api/admin/idiom?f=student', enc(leaky)), owner); eq(r.code, 'bad_data', '교사용 칸 섞인 학생 파일 거절');
eq(env.BUCKET.puts, 0, '실패한 올리기는 R2 에 쓰지 않음');
const body = enc(data);
r = await call(env, req('PUT', '/api/admin/idiom?f=student', body), owner); let d = await r.json();
const want = Buffer.from(await crypto.subtle.digest('SHA-256', body)).toString('hex');
eq([d.items, d.blank, d.sha], [600, 598, want], '올리기: 600표현, sha256 돌려줌');
r = await call(env, req('PUT', '/api/admin/idiom?f=student', enc(leaky)), owner); eq(r.code, 'bad_data');
r = await call(env, req('GET', '/api/admin/idiom?f=student'), staff);
eq(r.headers.get('Cache-Control'), 'private, no-store'); eq(r.headers.get('X-Idiom-Sha'), want);
eq(Buffer.from(await r.arrayBuffer()).toString('hex'), Buffer.from(body).toString('hex'), '실패한 바꾸기 뒤에도 예전 판 그대로');
const teacher = { ver: '교사용', student_sha: want, guide: '안내', units: data.units.map((u) => ({ u: u.u, recall: u.items.map((i) => i.en),
  practice: u.items.slice(0, 6).map((i, n) => ({ n: n + 1, id: i.id, sen: `We [${i.en}] now.`, ko: '해석', a: i.en, clue: '단서' })),
  writing: { task: '과제', check: '확인', target: u.items[0].en, example: '예시', criteria: '기준', scope: '단원 표현' },
  exam: u.u === 1 ? [{ id: u.items[0].id, en: u.items[0].en, src: '출처', clue: '단서' }] : [] })) };
eq(checkTeacher(teacher), { units: 60, practice: 360 }, '교사용 합성 자료 통과');
const tclone = () => JSON.parse(JSON.stringify(teacher));
rej(() => checkTeacher({ ...teacher, units: teacher.units.slice(1) }), '교사용 59단원');
rej(() => { const t = tclone(); t.units.forEach((u) => { u.recall = Array(10).fill(null); u.practice = []; delete u.writing; delete u.exam; }); checkTeacher(t); }, '(GPT 재현) recall null10 · practice [] · writing/exam 없음');
rej(() => { const t = tclone(); t.units[4].recall[3] = ''; checkTeacher(t); }, '회상 정답 빈 글');
rej(() => { const t = tclone(); t.units[4].practice.pop(); checkTeacher(t); }, '연습 5문항');
rej(() => { const t = tclone(); t.units[4].practice[2].a = 'other'; checkTeacher(t); }, '대괄호 답 ≠ 정답');
rej(() => { const t = tclone(); t.units[4].practice[2].id = 'x'; checkTeacher(t); }, '연습 ID');
rej(() => { const t = tclone(); t.units[4].practice[2].n = 9; checkTeacher(t); }, '연습 번호');
rej(() => { const t = tclone(); t.units[4].writing.criteria = ''; checkTeacher(t); }, '쓰기 기준 빈 글');
rej(() => { const t = tclone(); t.units[0].exam[0].clue = ''; checkTeacher(t); }, '기출 문맥 단서 빈 글');
rej(() => { const t = tclone(); delete t.units[7].exam; checkTeacher(t); }, '기출 목록 없음');
rej(() => { const t = tclone(); delete t.student_sha; checkTeacher(t); }, '짝 학생 sha 없음 (생성기 v3 전 파일)');
rej(() => { const t = tclone(); t.student_sha = 'abc'; checkTeacher(t); }, '짝 학생 sha 모양');
rej(() => { const t = tclone(); t.guide = ''; checkTeacher(t); }, '공통 채점 안내 없음');
r = await call(env, req('PUT', '/api/admin/idiom?f=teacher', enc(teacher)), owner); eq((await r.json()).units, 60, '교사용 올리기');
const tsha = env.BUCKET.m.get('voca/idiom/teacher.json').customMetadata.sha;
const badT = tclone(); badT.units.forEach((u) => { u.recall = Array(10).fill(null); u.practice = []; });
r = await call(env, req('PUT', '/api/admin/idiom?f=teacher', enc(badT)), owner); eq(r.code, 'bad_data', '망가진 교사용 파일 거절');
eq(env.BUCKET.m.get('voca/idiom/teacher.json').customMetadata.sha, tsha, '망가진 교사용 파일이 정상 판을 덮지 않음');
const dupArr = clone(); dupArr.units[0].items[1].id = [dupArr.units[0].items[0].id];
r = await call(env, req('PUT', '/api/admin/idiom?f=student', enc(dupArr)), owner); eq(r.code, 'bad_data', '(GPT 재현) 배열 ID 학생 파일 거절');
const offForm = clone(); offForm.units[0].items[1].form = 'not in sentence';
r = await call(env, req('PUT', '/api/admin/idiom?f=student', enc(offForm)), owner); eq(r.code, 'bad_data', '(GPT 재현) 예문에 없는 form 거절');
eq(env.BUCKET.m.get('voca/idiom/student.json').customMetadata.sha, want, '거절 뒤 학생 판 그대로');
r = await call(env, req('GET', '/api/admin/idiom?info=1'), staff); d = await r.json();
eq([d.files.student.sha, !!d.files.teacher, d.owner], [want, true, false], '정보: 두 파일, 선생님은 owner 아님');

// ---- B단계 미리보기: 두 파일 짝 검사와 칸 상태 (GPT 7122807025: 하나만 있거나 판이 다르면 섞어 보이지 않음)
eq(idiomPair(data, teacher, want), [], '같은 판 학생·교사용은 짝이 맞음 (student_sha = 학생 파일 sha)');
ok(idiomPair(data, teacher, 'f'.repeat(64)).some((x) => x.includes('다른 판')), '(GPT 재현) ID·개수가 같아도 학생 파일 sha 가 다르면 짝 아님');
{ const t = tclone(); delete t.student_sha; ok(idiomPair(data, t, want).length > 0, '짝 표시 없는 교사용 파일은 짝 아님'); }
{ const t = tclone(); t.units[2].practice[0].id = 'idm-x999'; ok(idiomPair(data, t, want).some((x) => x.includes('3단원')), '교사용 문항 ID 가 학생 표현에 없으면 짝 아님'); }
{ const t = tclone(); t.units[2].recall.pop(); ok(idiomPair(data, t, want).length > 0, '회상 수가 다르면 짝 아님'); }
{ const t = tclone(); t.units.pop(); ok(idiomPair(data, t, want).length > 0, '단원 수가 다르면 짝 아님'); }
const I = (s, t) => ({ files: { student: s ? { sha: want } : null, teacher: t ? { sha: 'b' } : null } });
eq(idiomView({ info: null }), 'loading');
eq(idiomView({ info: I(1, 1), error: new Error('x') }), 'error', '불러오기 실패는 숨기지 않음');
eq(idiomView({ info: I(0, 0) }), 'empty');
eq(idiomView({ info: I(1, 0) }), 'partial', '학생 파일만 있으면 partial');
eq(idiomView({ info: I(0, 1) }), 'partial', '교사용 파일만 있으면 partial');
eq(idiomView({ info: I(1, 1), student: data }), 'loading', '한 파일만 받았으면 아직 보이지 않음');
eq(idiomView({ info: I(1, 1), closed: true }), 'closed', '접혀 있으면 두 파일을 받지 않고 판만 보임');
eq(idiomView({ info: I(1, 0), closed: true }), 'partial', '접혀 있어도 한 파일만 있으면 partial');
eq(idiomView({ info: I(1, 1), student: data, teacher }), 'ready');
eq(idiomView({ info: { files: { student: { sha: 'f'.repeat(64) }, teacher: { sha: 'b' } } }, student: data, teacher }), 'mismatch', '학생 판이 바뀌면 mismatch');
{ const t = tclone(); t.units[0].exam[0].id = 'idm-a999'; eq(idiomView({ info: I(1, 1), student: data, teacher: t }), 'mismatch', '짝이 안 맞으면 mismatch'); }

// ---- 실제 자료 (있을 때)
if (process.env.IDIOM_JSON) {
  const real = JSON.parse(readFileSync(process.env.IDIOM_JSON, 'utf8'));
  const info = checkStudent(real);
  const rix = buildIndex(idiomSets(real));
  const nb = rix.order.filter((k) => hasBlank(rix.map.get(k))).length;
  eq([info.items, rix.order.length, nb, real.units.flatMap((u) => u.items).filter((i) => !i.blank).length], [600, 600, info.blank, 600 - info.blank], '실제 자료: 600표현 600열쇠, 빈칸 가능 = blank:true 수');
  console.log(`실제 자료 ${real.ver}: 빈칸 가능 ${nb}, 제외 ${600 - nb}`);
  for (const u of real.units) for (const i of u.items) assert.equal(serverFindAt(i.sen, i.form), findAt(i.sen, i.form), i.id);
  checks++;
}
if (process.env.IDIOM_TEACHER_JSON) {
  const t = JSON.parse(readFileSync(process.env.IDIOM_TEACHER_JSON, 'utf8'));
  eq(checkTeacher(t), { units: 60, practice: 360 }, '실제 교사용 자료 통과 (60단원, 연습 360)');
  if (process.env.IDIOM_JSON) {
    const sb = readFileSync(process.env.IDIOM_JSON);
    const ssha = Buffer.from(await crypto.subtle.digest('SHA-256', sb)).toString('hex');
    eq(idiomPair(JSON.parse(sb.toString('utf8')), t, ssha), [], '실제 학생·교사용 두 파일 짝 맞음 (student_sha = 실제 학생 파일 sha)');
    // GPT 재현: 학생 뜻 하나 고치기 → 개별 검사는 통과하지만 짝 sha 로 걸러져요
    const sw = JSON.parse(sb.toString('utf8')); sw.units[0].items[0].ko += ' (고침)';
    const swb = new TextEncoder().encode(JSON.stringify(sw)); const swsha = Buffer.from(await crypto.subtle.digest('SHA-256', swb)).toString('hex');
    ok(checkStudent(sw).items === 600 && idiomPair(sw, t, swsha).length > 0, '(GPT 재현) 학생 뜻 하나 고친 판 + 예전 교사용 → 짝 아님');
    const tw = JSON.parse(JSON.stringify(t)); [tw.units[0].recall[0], tw.units[0].recall[1]] = [tw.units[0].recall[1], tw.units[0].recall[0]]; tw.student_sha = 'e'.repeat(64);
    ok(checkTeacher(tw).units === 60 && idiomPair(JSON.parse(sb.toString('utf8')), tw, ssha).length > 0, '다른 학생 판에 짝지어진 교사용 파일(student_sha 다름) → 짝 아님');
    // 범위 구분 (GPT PR601 r2): student_sha 를 그대로 두고 회상 순서만 바꾼 교사용 파일은 짝 검사로 잡지 못해요.
    // 회상 정답 순서의 정확성은 생성기 검사(173쪽 본책·별책 v6 번호별 대조)가 보장해요. 여기서는 그 한계를 고정해 둬요.
    const tr = JSON.parse(JSON.stringify(t)); [tr.units[0].recall[0], tr.units[0].recall[1]] = [tr.units[0].recall[1], tr.units[0].recall[0]];
    eq(idiomPair(JSON.parse(sb.toString('utf8')), tr, ssha), [], '(한계) 같은 student_sha 로 회상 순서만 바꾼 파일은 짝 검사 통과 — 순서 정확성은 생성기 검사 몫');
  }
}
console.log(`check-idiom: ${checks}개 확인 통과`);
