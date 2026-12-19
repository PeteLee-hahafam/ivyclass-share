// 문장 받아쓰기 숙제 (#843): 데이터 계약(s·k·from), 숙제 고정, 세 가지 판정, 예전 행, 공용 대본, 고르기, 보고서 줄을 가상 시험으로 확인해요.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanData, planHw, handleListenStudent, dictHwReport, dictHwDone } from '../src/api_listen.js';
import { handleReportAdmin } from '../src/api_report.js';
import { sentsOf, hwCount, hwReport } from '../public/assets/listen/common.js';
import { dictHwLines } from '../public/assets/report/draft.js';

// ---- 1. 데이터 계약: 맞는 범위만 남기고, 없는 문장을 가리키는 근거와 이어질 곳 없는 from 은 빼요
const A = 'Hi, Tom. Where are you going? I am going to the library.';
const raw = {
  qs: [
    { no: 1, ans: 2, choices: ['a', 'b'], k: ['0.2', '0.9', 'x'], kc: 1, script: [{ en: A, t: [1, 9], s: [{ a: 0, b: 8, t: [1, 2], v: 1 }, { a: 9, b: 29, t: [2, 5], v: 1 }, { a: 30, b: A.length, t: [5, 9], v: 1 }] }] },
    { no: 2, ans: 1, choices: ['a', 'b'], script: [{ en: 'Overlap here. Bad.', s: [{ a: 0, b: 13 }, { a: 10, b: 18 }] }] },
    { no: 3, ans: 1, choices: ['a', 'b'], from: 1 },
    { no: 4, ans: 1, choices: ['a', 'b'], from: 9 },
    { no: 5, ans: 1, choices: ['a', 'b'], script: [{ en: 'One line only.', t: [10, 12] }] },
    { no: 6, ans: 1, choices: ['a', 'b'], script: [{ en: 'Rough. Times.', t: [12, 14], s: [{ a: 0, b: 6, t: [12, 13] }, { a: 7, b: 13, t: [13, 14] }] }] },
  ],
};
const d = cleanData(raw);
assert.deepEqual(d.qs[0].k, ['0.2'], '없는 문장·모양이 틀린 근거는 빼요');
assert.equal(d.qs[0].kc, 1);
assert.deepEqual(sentsOf(d.qs[0].script[0]).map((x) => x.en), ['Hi, Tom.', 'Where are you going?', 'I am going to the library.']);
assert.equal(d.qs[1].script[0].s, undefined, '겹치는 범위면 그 줄의 문장을 통째로 버려요');
const gap = cleanData({ qs: [{ no: 1, script: [{ en: '[Bell rings] Hi. Missing words here. Bye.', s: [{ a: 13, b: 16 }, { a: 38, b: 42 }] }, { en: '[Bell rings] Hi. Bye.', s: [{ a: 13, b: 16 }, { a: 17, b: 21 }] }] }] });
assert.equal(gap.qs[0].script[0].s, undefined, '문장 밖에 낱말이 남으면 그 줄의 문장을 버려요(줄 그대로 받아써요)');
assert.equal(gap.qs[0].script[1].s.length, 2, '효과음 표시만 남는 건 괜찮아요');
assert.equal(d.qs[2].from, 1);
assert.equal(d.qs[3].from, undefined, '없는 문항으로 이어지면 빼요');
assert.equal(d.qs[5].script[0].s[0].v, undefined, '시간만 있고 검증 표시가 없으면 훑어 듣기용');

// ---- 2. 판정: ① 근거+검증 시간 → k ② 검증 시간만 → 고르기 ③ 없으면 줄 80%. 공용 대본(3번 → 1번)
const hw = planHw(d, [0, 0, 0, 1, 0, 0]);
const units = hw.units;
const byNo = Object.fromEntries(units.map((u) => [u.no, u]));
assert.deepEqual(byNo[1], { q: 0, no: 1, m: 'k', keys: ['0-0-2'], need: 1 });
assert.deepEqual(hw.snap['0-0'].s.map((x) => x.en), ['Hi, Tom.', 'Where are you going?', 'I am going to the library.'], '숙제 줄을 그때 모습으로 찍어 둬요');
assert.equal(byNo[3].m, 'pick', '3번은 1번 대본을 쓰지만 근거가 없어서 학생이 골라요');
assert.deepEqual(byNo[3].cand, ['0-0-0', '0-0-1', '0-0-2']);
assert.equal(byNo[3].need, 2);
assert.equal(byNo[2].m, 'line');
assert.equal(byNo[5].m, 'line');
assert.equal(byNo[6].m, 'line', '검증 안 된 문장 시간은 숙제에 쓰지 않아요');
assert.equal(byNo[4], undefined);
const lines = { '0-0-2': { ok: true, t: 'I am going to the library' }, '0-0-0': { ok: true, t: 'hi tom' }, '1-0': { ok: true, t: 'Overlap here. Bad.' } };
// 고르기 전에는 3번이 0/2, 줄 숙제는 2·5·6번 대본 3줄의 80% → 3줄
assert.deepEqual(hwCount(hw, lines, {}, d.qs), { done: 1 + 0 + 1, total: 1 + 2 + 3 });
assert.deepEqual(hwCount(hw, lines, { 2: ['0-0-0', '0-0-1', '0-0-2'] }, d.qs), { done: 1 + 1 + 1, total: 6 }, '해야 할 수보다 많이 골라도 앞의 둘만');
// 줄 전체를 전체 받아쓰기로 맞혔으면 그 줄의 문장을 이어받아요(빈칸 채우기는 아니에요)
assert.deepEqual(hwCount(hw, { '0-0': { ok: true, t: A } }, {}, d.qs).done, 1);
assert.deepEqual(hwCount(hw, { '0-0': { ok: true, t: A, c: 1 } }, {}, d.qs).done, 0);
// (GPT #844) 같은 자리 열쇠라도 글이 다른 기록은 완료가 아니에요. 풀이 셈과 보고서가 같아야 해요
const stale = { '0-0-2': { ok: true, t: 'An old sentence here' }, '0-0': { ok: true, t: 'Hi, Tom. An old line.' } };
assert.equal(hwCount(hw, stale, {}, d.qs).done, 0);
assert.equal(hwReport(hw, stale, {}).find((u) => u.no === 1).done, 0);
// (GPT #844) 근거가 있어도 선생님 확인(kc)이 없으면 학생이 고르는 쪽으로
const noKc = cleanData({ qs: raw.qs.slice(0, 1).map((q) => ({ ...q, kc: undefined })) });
assert.equal(planHw(noKc, [0]).units[0].m, 'pick');
// (GPT #844) 16·17번이 대본을 같이 쓰고 둘 다 틀리면 문항마다 따로 고르고 따로 세요
const shared = cleanData({ qs: [{ ...raw.qs[0], no: 16, k: undefined, kc: undefined }, { no: 17, ans: 1, choices: ['a', 'b'], from: 16 }] });
const sh = planHw(shared, [0, 0]);
assert.deepEqual(sh.units.map((u) => [u.no, u.m, u.need]), [[16, 'pick', 2], [17, 'pick', 2]]);
const shLines = { '0-0-0': { ok: true, t: 'Hi, Tom.' }, '0-0-1': { ok: true, t: 'Where are you going?' } };
assert.deepEqual(hwCount(sh, shLines, { 0: ['0-0-0', '0-0-1'] }, shared.qs), { done: 2, total: 4 });
assert.deepEqual(hwCount(sh, shLines, { 0: ['0-0-0', '0-0-1'], 1: ['0-0-1', '0-0-0'] }, shared.qs), { done: 4, total: 4 });
assert.equal(dictHwDone(5, 6, 1), false);
assert.equal(dictHwDone(5, 6, null), true, '예전 행은 80%');

// ---- 3. 서버: 처음 낼 때 숙제를 고정하고, 문장 받아쓰기·고르기·예전 행을 처리해요
const db = new DatabaseSync(':memory:');
const mig = new URL('../migrations/', import.meta.url);
for (const f of readdirSync(mig).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, mig), 'utf8'));
const env = {
  DB: {
    prepare(sql) {
      const st = db.prepare(sql);
      let args = [];
      return {
        bind(...v) { args = v; return this; },
        all() { return { results: st.all(...args) }; },
        first() { return st.get(...args); },
        run() { return { meta: { changes: st.run(...args).changes } }; },
      };
    },
    batch(list) { return list.map((x) => x.all()); },
  },
};
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '검수반', 1)");
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, class_id, created_at) VALUES (1, 'student', 's1', '학생', 'x', 'x', 1, 1), (2, 'student', 's2', '예전 학생', 'x', 'x', 1, 1)");
db.prepare("INSERT INTO listen_tests (id, level, grade, year, month, kind, title, data, status, audio_key, created_at, updated_at) VALUES (5, 'high', 1, 2026, 10, 'hak', '가상 듣기', ?, 'ready', 'a.mp3', 1, 1)").run(JSON.stringify(d));
db.exec('INSERT INTO listen_classes (test_id, class_id, due_at, created_at, dict) VALUES (5, 1, 9999999999, 1, 1)');
const call = async (uid, path, body, method = 'POST') => {
  const r = await handleListenStudent(new Request(`https://x.invalid${path}`, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, path, { id: uid, role: 'student', class_id: 1 });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  return j;
};
// 1번만 맞힘 → 2·3·5·6번 숙제
const sub = await call(1, '/api/student/listen/5/submit', { answers: [2, 2, 2, 1, 2, 2] });
assert.equal(sub.dict_hw.pass, 1);
assert.deepEqual(sub.dict_hw.units.map((u) => [u.no, u.m]), [[2, 'line'], [3, 'pick'], [5, 'line'], [6, 'line']]);
const row = () => db.prepare('SELECT data, wdone, wtotal, wpass FROM listen_dict WHERE test_id = 5 AND user_id = ?').get(1);
const frozen = JSON.parse(row().data).hw;
assert.ok(frozen.rev && frozen.units.length === 4, '처음 낼 때 숙제를 판과 함께 적어 둬요');
assert.equal(row().wpass, 1);
// 엔진이 나중에 1번 근거를 바꿔도 하던 숙제는 그대로
const d2 = cleanData({ ...raw, qs: raw.qs.map((q, i) => (i === 2 ? { ...q, k: ['0.1'] } : q)) });
db.prepare('UPDATE listen_tests SET data = ? WHERE id = 5').run(JSON.stringify(d2));
await call(1, '/api/student/listen/5/submit', { answers: [2, 1, 1, 1, 1, 1] });
assert.deepEqual(JSON.parse(row().data).hw, frozen, '다시 풀어도, 자료가 바뀌어도 숙제 판은 그대로');
// 엔진이 1번 줄을 다시 나눠도(문장 범위가 바뀌어도) 숙제 문장은 정할 때의 글로 채점해요
const moved = JSON.parse(JSON.stringify(d2));
moved.qs[0].script[0].s = [{ a: 0, b: 29, t: [1, 5], v: 1 }, { a: 30, b: A.length, t: [5, 9], v: 1 }];
db.prepare('UPDATE listen_tests SET data = ? WHERE id = 5').run(JSON.stringify(cleanData(moved)));
// 문장 받아쓰기: 문장 원문으로 채점하고, 다시 들은 횟수를 모아요
let r = await call(1, '/api/student/listen/5/dict', { lines: { '0-0-1': { t: 'where are you going', p: 3 } } }, 'PUT');
assert.equal(r.lines['0-0-1'].ok, true);
assert.equal(r.lines['0-0-1'].p, 3);
r = await call(1, '/api/student/listen/5/dict', { lines: { '0-0-0': { t: 'Hi Tim' } } }, 'PUT');
assert.equal(r.lines['0-0-0'].ok, false);
// 고르기: 고를 수 있는 문장만, 해야 할 수만큼
r = await call(1, '/api/student/listen/5/dict', { lines: {}, picks: { 2: ['0-0-1', '9-9-9', '0-0-0'] } }, 'PUT');
assert.deepEqual(r.dict_hw.picks[2], ['0-0-1', '0-0-0']);
const before = r.dict_hw.done;
r = await call(1, '/api/student/listen/5/dict', { lines: { '0-0-0': { t: 'Hi, Tom!', p: 1 } } }, 'PUT');
assert.equal(r.dict_hw.done, before + 1);
// 줄 숙제(2·5·6번 대본 3줄 → 3줄 필요)
for (const [k, t] of [['1-0', 'Overlap here. Bad.'], ['4-0', 'one line only'], ['5-0', 'Rough times']]) r = await call(1, '/api/student/listen/5/dict', { lines: { [k]: { t } } }, 'PUT');
assert.equal(r.dict_hw.done, r.dict_hw.total, JSON.stringify(r.dict_hw));
assert.equal(dictHwDone(row().wdone, row().wtotal, row().wpass), true);
// 보고서: 문항마다 한 줄 (고른 답·원문 없이)
const rep = dictHwReport(JSON.stringify(JSON.parse(row().data).hw), JSON.stringify(JSON.parse(row().data).lines), JSON.stringify(JSON.parse(row().data).picks));
const r3 = rep.find((u) => u.no === 3);
assert.deepEqual({ ...r3 }, { no: 3, m: 'pick', need: 2, done: 2, cz: 0, plays: 4, fixes: 1 });
assert.deepEqual(rep.find((u) => u.m === 'line'), { nos: [2, 5, 6], m: 'line', need: 3, done: 3, lines: 3 });
const text = dictHwLines([{ year: 2026, month: 10, grade: 1, level: 'high', kind: 'hak', title: '가상', hwq: rep }]);
assert.ok(text.includes('2026년 10월 고1 학평 듣기 3번 틀림 → 고른 문장 2개 받아쓰기 끝 (다시 듣기 4번, 고쳐 쓰기 1번)'), text.join('\n'));
assert.ok(text.includes('2026년 10월 고1 학평 듣기 2·5·6번 틀림 → 대본 받아쓰기 3/3줄 끝'), text.join('\n'));

// 공용 대본 고르기를 서버로: 16·17번 선택을 따로 저장해 4/4
db.prepare("INSERT INTO listen_tests (id, level, grade, year, month, kind, title, data, status, audio_key, created_at, updated_at) VALUES (6, 'high', 1, 2026, 10, 'hak', '공용 대본', ?, 'ready', 'a.mp3', 1, 1)").run(JSON.stringify(shared));
db.exec('INSERT INTO listen_classes (test_id, class_id, due_at, created_at, dict) VALUES (6, 1, 9999999999, 1, 1)');
r = await call(1, '/api/student/listen/6/submit', { answers: [1, 2] });
assert.deepEqual(r.dict_hw.units.map((u) => u.no), [16, 17]);
await call(1, '/api/student/listen/6/dict', { lines: {}, picks: { 0: ['0-0-0', '0-0-1'] } }, 'PUT');
r = await call(1, '/api/student/listen/6/dict', { lines: {}, picks: { 1: ['0-0-1', '0-0-2'] } }, 'PUT');
assert.deepEqual(r.dict_hw.picks, { 0: ['0-0-0', '0-0-1'], 1: ['0-0-1', '0-0-2'] });
r = await call(1, '/api/student/listen/6/dict', { lines: { '0-0-0': { t: 'hi tom' }, '0-0-1': { t: 'where are you going' }, '0-0-2': { t: 'I am going to the library' } } }, 'PUT');
assert.deepEqual([r.dict_hw.done, r.dict_hw.total], [4, 4]);

// ---- 4. 예전 행(배포 전에 센 행: wtotal 은 있고 hw 는 없음)은 예전 방식(틀린 문항 대본 줄 80%) 그대로 마쳐요
db.prepare('UPDATE listen_tests SET data = ? WHERE id = 5').run(JSON.stringify(d));
db.prepare("INSERT INTO listen_attempts (test_id, user_id, try_no, answers, results, score, total, created_at) VALUES (5, 2, 1, '[]', '[1,0,0,1,1,1]', 4, 6, 1)").run();
db.prepare(`INSERT INTO listen_dict (test_id, user_id, data, done, total, updated_at, wdone, wtotal) VALUES (5, 2, '{"lines":{}}', 0, 4, 0, 0, 1)`).run();
r = await call(2, '/api/student/listen/5/dict', { lines: { '1-0': { t: 'Overlap here bad' } } }, 'PUT');
assert.deepEqual(r.dict_hw, { done: 1, total: 1, pass: 0.8 }, '예전 행: 3번(공용 대본)은 예전처럼 세지 않고, 2번 한 줄');
assert.equal(JSON.parse(db.prepare('SELECT data FROM listen_dict WHERE user_id = 2').get().data).hw, undefined);

// 날짜가 바뀌어 문장만 고르는 경우와 실제로 받아쓴 날을 보고서 API로 대조해요.
const stamp = (date) => Date.parse(date + 'T00:00:00+09:00') / 1000;
const report = async (testId, from, to, period) => {
  const path = '/api/admin/report';
  const query = new URLSearchParams({ class_id: 1, u: 1, from: stamp(from), to: stamp(to), period });
  const response = await handleReportAdmin(new Request(`https://x.invalid${path}?${query}`), env, path, { id: 7, role: 'admin' });
  assert.equal(response.status, 200);
  return ((await response.json()).dict[1] || []).filter((x) => x.test_id === testId);
};
const put = (testId, body) => call(1, `/api/student/listen/${testId}/dict`, body, 'PUT');
const putTest = db.prepare("INSERT INTO listen_tests (id, level, grade, year, month, kind, title, data, status, audio_key, created_at, updated_at) VALUES (?, 'high', 1, 2026, 10, 'hak', '기간 대조', ?, 'ready', 'a.mp3', 1, 1)");
const giveTest = db.prepare('INSERT INTO listen_classes (test_id, class_id, due_at, created_at, dict) VALUES (?, 1, 9999999999, 1, 1)');
const keys = ['0-0-0', '0-0-1', '0-0-2'];
const november = ['2026-11-01', '2026-12-01', 'm2026-11'];
const december = ['2026-12-01', '2027-01-01', 'm2026-12'];
const oldWeek = ['2026-11-23', '2026-11-30', 'w2026-11-23'];
const testId = 7;
const oldClock = Date.now;
try {
  putTest.run(testId, JSON.stringify(shared));
  giveTest.run(testId);
  Date.now = () => stamp('2026-11-23') * 1000;
  await call(1, `/api/student/listen/${testId}/submit`, { answers: [1, 2] });
  Date.now = () => stamp('2026-11-24') * 1000;
  await put(testId, { lines: {}, picks: { 0: [keys[0], keys[1]], 1: [keys[0], keys[2]] } });
  assert.deepEqual(await report(testId, ...oldWeek), []);
  Date.now = () => stamp('2026-11-25') * 1000;
  await put(testId, { lines: { [keys[0]]: { t: 'Hi, Tom.', p: 2 }, [keys[2]]: { t: 'I am going to the library.', p: 1 } } });
  const nov = await report(testId, ...november);
  assert.deepEqual(nov[0].hwq.map((q) => q.done), [1, 2]);
  assert.deepEqual(nov[0].days, [stamp('2026-11-25')]);
  assert.ok(nov[0].hwq.every((q) => !Object.hasOwn(q, 'plays')));
  const legacyId = 8;
  putTest.run(legacyId, JSON.stringify(shared));
  giveTest.run(legacyId);
  db.prepare('INSERT INTO listen_dict (test_id,user_id,data,done,total,updated_at,wdone,wtotal,wpass) SELECT ?,user_id,data,done,total,updated_at,wdone,wtotal,wpass FROM listen_dict WHERE test_id=? AND user_id=1')
    .run(legacyId, testId);
  db.prepare('INSERT INTO listen_attempts (test_id,user_id,try_no,answers,results,score,total,created_at) SELECT ?,user_id,try_no,answers,results,score,total,created_at FROM listen_attempts WHERE test_id=? AND user_id=1')
    .run(legacyId, testId);
  assert.equal((await report(legacyId, ...november)).length, 1);
  Date.now = () => stamp('2026-12-01') * 1000;
  const picked = await put(testId, { lines: {}, picks: { 0: [keys[0], keys[2]] } });
  assert.equal(picked.dict_hw.done, 4);
  await put(legacyId, { lines: {}, picks: { 0: [keys[0], keys[2]] } });
  assert.deepEqual((await report(legacyId, ...november))[0].hwq.map((q) => q.done), [1, 2]);
  assert.deepEqual(await report(legacyId, ...december), []);
  assert.deepEqual(await report(testId, ...oldWeek), nov);
  assert.deepEqual(await report(testId, ...november), nov);
  assert.deepEqual(await report(testId, ...december), []);
  Date.now = () => stamp('2026-12-02') * 1000;
  await put(testId, { lines: { [keys[2]]: { t: 'I am going to the library.', p: 3 } } });
  Date.now = () => stamp('2026-12-03') * 1000;
  await put(testId, { lines: { [keys[1]]: { t: 'Where are you going?', p: 1 } } });
  const dec = await report(testId, ...december);
  assert.deepEqual(dec[0].days, [stamp('2026-12-02'), stamp('2026-12-03')]);
  assert.deepEqual(dec[0].hwq.map((q) => q.done), [2, 2]);
  assert.deepEqual(await report(testId, ...november), nov);
  assert.ok(!JSON.stringify(dec).includes(A), '보고서 요약에는 대본과 답을 싣지 않아요');
} finally {
  Date.now = oldClock;
}
db.close();
console.log('문장 받아쓰기 숙제: 데이터 계약, 숙제 고정, 세 가지 판정, 공용 대본, 고르기, 예전 행, 보고서 통과');
