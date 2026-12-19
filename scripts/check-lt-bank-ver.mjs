// 레벨테스트 문항 판 (12/19 LT-AUDIT-1, core.js LT_MOVE·LT_EDIT): 2판은 듣기·문법 정답 위치만 고르게, 3판은 리딩·듣기 오답 보기 길이를 맞추고, 지난 기록은 그 판 그대로 그려야 해요
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const { LT_BANK, LT_GBANK, LT_LBANK, LT_BANK_VER, LT_EDIT, ltBlock, ltScoreBlock, ltAnalyzeLevel } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
eq(LT_BANK_VER, 7, '지금 판은 7판 (4판: 어휘 8문항·판정 방식, check-lt-v4.mjs / 5판: 단계마다 5문항, check-lt-v5.mjs / 6판: 발문 밑줄 고침, check-lt-superdeep.mjs / 7판: 확인 문항, check-lt-v7.mjs)');

// 1판은 문항 표 그대로
for (const [mod, B] of [['gram', LT_GBANK], ['listen', LT_LBANK]]) {
  for (let lv = 1; lv <= 12; lv++) {
    const v1 = ltBlock(mod, lv, 1);
    const v2 = ltBlock(mod, lv, 2);
    B[lv].items.forEach((it, i) => {
      eq(v1[i].opts, it.opts, `${mod} ${lv}-${i} 1판 보기 그대로`);
      eq(v1[i].a, it.a, `${mod} ${lv}-${i} 1판 정답 그대로`);
      // 2판: 같은 보기 묶음, 정답 글도 같고, 해설·발문 그대로
      eq([...v2[i].opts].map(String).sort(), [...it.opts].map(String).sort(), `${mod} ${lv}-${i} 보기 묶음 같음`);
      eq(String(v2[i].opts[v2[i].a]), String(it.opts[it.a]), `${mod} ${lv}-${i} 정답 글 같음`);
      eq(v2[i].q, it.q, `${mod} ${lv}-${i} 발문 같음`);
      eq(v2[i].why, it.why, `${mod} ${lv}-${i} 해설 같음`);
      // 오답 보기는 원래 차례
      const r1 = it.opts.filter((_, j) => j !== it.a);
      const r2 = v2[i].opts.filter((_, j) => j !== v2[i].a);
      eq(r2, r1, `${mod} ${lv}-${i} 오답 차례 그대로`);
    });
  }
}
// 옮기지 않는 문항: 그림, 어법 ①~⑤, 차례가 있는 숫자 보기
const keep = [['listen', 1, 0], ['listen', 1, 1], ['listen', 1, 2], ['listen', 3, 1], ['listen', 4, 1], ['listen', 5, 1], ['listen', 8, 0], ['listen', 8, 1], ['listen', 11, 1]];
for (let lv = 11; lv <= 12; lv++) for (let i = 0; i < 3; i++) keep.push(['gram', lv, i]);
for (const [mod, lv, i] of keep) eq(ltBlock(mod, lv, 2)[i].opts, ltBlock(mod, lv, 1)[i].opts, `${mod} ${lv}-${i} 옮기지 않음`);

// 정답 위치 분포 (2판)
const dist = (mod, from, to, n) => {
  const d = Array(n).fill(0);
  for (let lv = from; lv <= to; lv++) ltBlock(mod, lv, 2).forEach((it) => { if (it.opts.length === n && typeof it.opts[0] !== 'object' && !/^[①-⑤]$/.test(it.opts[0])) d[it.a]++; });
  return d;
};
eq(dist('listen', 2, 12, 4), [5, 5, 5, 6], '듣기 4지선다');
eq(dist('listen', 2, 12, 5), [2, 2, 2, 2, 1], '듣기 5지선다');
eq(dist('gram', 1, 12, 4), [6, 6, 6, 6], '문법 4지선다');
eq(dist('gram', 1, 12, 3), [2, 2, 2], '문법 3지선다');
// 한 단계 세 문항이 모두 같은 자리인 곳 없음
for (const mod of ['gram', 'listen']) for (let lv = 1; lv <= 12; lv++) ok(new Set(ltBlock(mod, lv, 2).map((x) => x.a)).size > 1, `${mod} ${lv} 세 문항 정답 자리가 다 같지 않음`);

// 응시: 새 응시는 지금 판(7판)으로 고정, 판 번호 없는 지난 응시는 1판
const student = { name: '시험', grade: 9, years: '1to2', kind: 'new' };
const st = flow.newState(student, ['gram', 'listen'], '2026-12-19');
eq(st.bank, 7, '새 응시는 7판');
// 4판의 문법·듣기·리딩 문항과 보기는 3판과 같아요 (4판은 어휘 문항과 판정 방식만 바뀌어요)
for (const mod of ['gram', 'listen', 'read']) for (let lv = 1; lv <= 12; lv++) eq(ltBlock(mod, lv, 4), ltBlock(mod, lv, 3), `${mod} ${lv} 4판 = 3판 문항`);
const old = JSON.parse(JSON.stringify(st));
delete old.bank;
const pubNew = flow.publicView({ status: 'running' }, st).block;
const pubOld = flow.publicView({ status: 'running' }, old).block;
eq(pubOld.items.map((x) => x.opts), ltBlock(st.cur.mod, st.cur.key, 1).map((x) => x.opts.map(String)), '판 없는 응시는 1판 보기로 보여요');
eq(pubNew.items.map((x) => x.opts), ltBlock(st.cur.mod, st.cur.key, 7).map((x) => x.opts.map(String)), '새 응시는 7판 보기로 보여요');
eq(ltBlock(st.cur.mod, st.cur.key, 7), ltBlock(st.cur.mod, st.cur.key, 6), '7판 단계 찾기 문항(A형)은 6판과 같아요');
eq(pubNew.items.slice(0, 3).map((x) => x.opts), ltBlock(st.cur.mod, st.cur.key, 3).map((x) => x.opts.map(String)), '7판 앞 3문항은 3판 보기 그대로');
// 같은 글을 고르면 두 판 모두 맞아요 (채점이 판을 따라감)
const key = st.cur.key;
const pickText = (ver) => ltBlock('gram', key, ver).map((x) => x.opts.indexOf(x.opts[x.a]));
flow.submitBlock(st, { mod: 'gram', key, answers: pickText(7), times: [1000, 1000, 1000, 1000, 1000] });
flow.submitBlock(old, { mod: 'gram', key, answers: pickText(1), times: [1000, 1000, 1000] });
eq(st.res.gram.steps[0].score, 5, '7판 채점(5문항)');
eq(old.res.gram.steps[0].score, 3, '1판 채점');
eq(st.res.gram.steps[0].ver, 7, '7판 step');
eq(old.res.gram.steps[0].ver, 1, '1판 step');
// 결과 보기: 고른 답이 그 판의 보기로 그려져요
for (const S of [st, old]) {
  const a = ltAnalyzeLevel('gram', S.res.gram.steps);
  a.items.slice(0, 3).forEach((x) => eq(x.opts[x.pick], x.opts[x.a], '고른 답 = 정답 글'));
}
// ver 가 없는 지난 step 은 1판으로 그려요
const legacy = JSON.parse(JSON.stringify(old.res.gram.steps));
delete legacy[0].ver;
eq(ltAnalyzeLevel('gram', legacy).items[0].opts, ltBlock('gram', key, 1)[0].opts, '판 없는 step 은 1판');
// 잘못된 판 번호는 1판
eq(ltScoreBlock('gram', key, [0, 0, 0], [0, 0, 0], 99).ver, 1, '모르는 판은 1판');

// ---- 3판: 리딩·듣기 오답 보기 글 고쳐 쓰기
const BANK = { read: LT_BANK, listen: LT_LBANK };
for (const [mod, map] of Object.entries(LT_EDIT[3])) {
  for (const [id, rep] of Object.entries(map)) {
    const [lv, i] = id.split('-').map(Number);
    const it = BANK[mod][lv].items[i];
    for (const [from, to] of Object.entries(rep)) {
      ok(it.opts.includes(from), `${mod} ${id} 바꿀 보기 '${from}' 가 있어요`);
      ok(it.opts[it.a] !== from, `${mod} ${id} 정답 보기는 바꾸지 않아요`);
      ok(!it.opts.includes(to), `${mod} ${id} 새 보기 '${to}' 가 다른 보기와 같지 않아요`);
    }
    const v2 = ltBlock(mod, lv, 2)[i];
    const v3 = ltBlock(mod, lv, 3)[i];
    eq(v3.a, v2.a, `${mod} ${id} 정답 자리 그대로`);
    eq(v3.opts[v3.a], v2.opts[v2.a], `${mod} ${id} 정답 글 그대로`);
    eq(v3.q, v2.q, `${mod} ${id} 발문 그대로`);
    eq(v3.why, v2.why, `${mod} ${id} 해설 그대로`);
    eq(new Set(v3.opts).size, v3.opts.length, `${mod} ${id} 보기 겹침 없음`);
  }
}
// 3판에서는 정답이 눈에 띄게(2글자와 10%를 둘 다 넘게) 가장 긴 리딩·듣기 문항이 없어요
for (const mod of ['read', 'listen']) {
  for (let lv = 1; lv <= 12; lv++) ltBlock(mod, lv, 3).forEach((it, i) => {
    if (typeof it.opts[0] !== 'string' || /^[①-⑤]$/.test(it.opts[0])) return;
    const c = it.opts[it.a].length;
    const other = Math.max(...it.opts.filter((_, j) => j !== it.a).map((o) => o.length));
    ok(c <= Math.max(other * 1.1, other + 2), `${mod} ${lv}-${i} 정답 ${c}자, 가장 긴 오답 ${other}자`);
  });
}
// 1·2판 리딩은 문항 표 그대로 (지난 기록)
for (let lv = 1; lv <= 12; lv++) for (const v of [1, 2]) ltBlock('read', lv, v).forEach((it, i) => eq(it.opts, LT_BANK[lv].items[i].opts, `read ${lv}-${i} ${v}판 그대로`));
// 리딩 결과 보기(선생님 상세): 판 없는 기록은 1판 보기, 3판 기록은 3판 보기로 고른 답을 그려요
{
  const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
  const detail = (ver) => {
    const s = flow.newState({ name: '시험', grade: 3, years: '1to2', kind: 'new' }, ['read'], '2026-12-19');
    if (ver === 1) delete s.bank;
    else s.bank = ver;
    s.res.read.start = 3;
    s.cur = { mod: 'read', key: 3 };
    const n = ltBlock('read', 3, ver).length;
    flow.submitBlock(s, { mod: 'read', key: 3, answers: Array(n).fill(0), times: Array(n).fill(1000) });
    const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
    return JSON.stringify(ltAdminDetail(a, s));
  };
  const d1 = detail(1);
  const d3 = detail(3);
  ok(d1.includes('지나는 버스를 타고 학교에 가요.') && !d1.includes('지나는 엄마와 함께 버스를 타고'), '판 없는 리딩 기록은 1판 보기로 그려요');
  ok(d3.includes('지나는 엄마와 함께 버스를 타고 학교에 가요.'), '3판 리딩 기록은 3판 보기로 그려요');
  const d5 = detail(5);
  ok(d5.includes('지나는 엄마와 함께 버스를 타고 학교에 가요.') && !d5.includes('undefined'), '5판 리딩 기록: 앞 3문항은 3판 보기, 제한 시간도 5문항 모두');
  ok(d5.includes('/5 '), '5판 리딩 점수는 5문항 중');
}
console.log(`레벨테스트 문항 판 확인 ${checks}개 통과`);
