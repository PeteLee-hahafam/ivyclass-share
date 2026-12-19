// 레벨테스트 5판 (12/19 형님 "좀 더 레테를 강화해"): 문법·리딩·듣기 단계마다 5문항(앞 3문항은 3판 그대로), 4개 이상 맞혀야 통과
// - 5문항을 모두 맞히고 빨리 끝내야 두 단계 위로
// - 판 번호가 1~4인 지난 기록은 그대로 (3문항, 2개 통과)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
const { LT_BANK, LT_GBANK, LT_LBANK, LT_BANK_VER, LT_MORE5, LT_SKILLS, ltBlock, ltScoreBlock, ltModNext, ltMlLevel, ltReadLimits, ltPassN } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const pics = readFileSync(new URL('../public/assets/lt/pics.js', import.meta.url), 'utf8');

ok(LT_BANK_VER >= 5, '지금 판은 5판 이후 (6판은 check-lt-superdeep.mjs)');
eq(ltPassN(3), 2, '3문항은 2개 통과');
eq(ltPassN(5), 4, '5문항은 4개 통과');

// ---- 문항
const BANK = { gram: LT_GBANK, read: LT_BANK, listen: LT_LBANK };
for (const mod of ['gram', 'read', 'listen']) {
  for (let lv = 1; lv <= 12; lv++) {
    const v5 = ltBlock(mod, lv, 5);
    const v3 = ltBlock(mod, lv, 3);
    const v4 = ltBlock(mod, lv, 4);
    eq(v5.length, 5, `${mod} ${lv} 5판 5문항`);
    eq(v4.length, 3, `${mod} ${lv} 4판 3문항 그대로`);
    eq(v5.slice(0, 3), v3, `${mod} ${lv} 5판 앞 3문항 = 3판`);
    ok(new Set(v5.map((x) => x.a)).size > 1, `${mod} ${lv} 다섯 문항 정답 자리가 다 같지 않음`);
    eq(LT_MORE5[mod][lv].length, 2, `${mod} ${lv} 새 문항 2개`);
    v5.slice(3).forEach((it, j) => {
      const id = `${mod} ${lv}-${3 + j}`;
      ok(Array.isArray(it.opts) && it.opts.length >= 3, `${id} 보기 3개 이상`);
      ok(Number.isInteger(it.a) && it.a >= 0 && it.a < it.opts.length, `${id} 정답 번호`);
      ok(it.q && it.why, `${id} 발문, 해설`);
      ok(new Set(it.opts.map((o) => JSON.stringify(o))).size === it.opts.length, `${id} 보기 겹침 없음`);
      ok(it.limit >= 5, `${id} 제한 시간 ${it.limit}`);
      eq(it.i == null ? 3 + j : it.i, 3 + j, `${id} 번호`);
      it.opts.forEach((o) => { if (o && typeof o === 'object') ok(pics.includes(`${o.pic}:`), `${id} 그림 ${o.pic} 있음`); });
      if (mod === 'gram') {
        ok(it.pt, `${id} 문법 항목`);
        if (LT_GBANK[lv].kind === 'error') {
          eq(it.opts, ['①', '②', '③', '④', '⑤'], `${id} 어법 보기`);
          for (let n = 1; n <= 5; n++) ok(it.q.includes(`{${n}:`), `${id} 밑줄 ${n}`);
          eq(it.kind, 'gerr', `${id} 어법형`);
        } else {
          ok(it.q.includes('___'), `${id} 빈칸`);
          eq(it.opts.length, LT_GBANK[lv].items[0].opts.length, `${id} 보기 수는 같은 단계와 같음`);
        }
      }
      if (mod === 'read') {
        ok(LT_SKILLS[it.skill], `${id} 독해 영역 ${it.skill}`);
        ok(it.tag, `${id} 유형 이름`);
        eq(it.opts.length, LT_BANK[lv].items[0].opts.length, `${id} 보기 수는 같은 지문과 같음`);
      }
      if (mod === 'listen') {
        ok(it.pt, `${id} 듣기 항목`);
        if (LT_LBANK[lv].kind === 'set') ok(!it.say, `${id} 같은 대본으로 풀어요`);
        else ok(Array.isArray(it.say) && it.say.length > 0, `${id} 문항마다 소리`);
        eq(it.opts.length, LT_LBANK[lv].items[0].opts.length, `${id} 보기 수는 같은 단계와 같음`);
      }
      // 정답이 눈에 띄게 가장 긴 보기가 아님 (3판과 같은 기준)
      if (mod !== 'gram' && typeof it.opts[0] === 'string') {
        const c = it.opts[it.a].length;
        const other = Math.max(...it.opts.filter((_, k) => k !== it.a).map((o) => o.length));
        ok(c <= Math.max(other * 1.1, other + 2), `${id} 정답 ${c}자, 가장 긴 오답 ${other}자`);
      }
    });
  }
}
// 리딩 제한 시간: 5문항 모두, 첫 문항에만 지문 읽는 시간
for (let lv = 1; lv <= 12; lv++) {
  const lims = ltBlock('read', lv, 5).map((x) => x.limit);
  eq(lims.slice(0, 3), ltReadLimits(lv), `read ${lv} 앞 3문항 제한 시간 그대로`);
  ok(lims.slice(1).every((x) => x <= lims[0]), `read ${lv} 첫 문항이 가장 길어요`);
}

// ---- 채점과 이동
const gk = 6;
const its = ltBlock('gram', gk, 5);
const ans = (n) => its.map((x, i) => (i < n ? x.a : (x.a + 1) % x.opts.length));
eq(ltScoreBlock('gram', gk, ans(3), [0, 0, 0, 0, 0], 5).pass, false, '5판 3/5 통과 못 함');
eq(ltScoreBlock('gram', gk, ans(4), [0, 0, 0, 0, 0], 5).pass, true, '5판 4/5 통과');
const its4 = ltBlock('gram', gk, 4);
eq(ltScoreBlock('gram', gk, its4.map((x, i) => (i < 2 ? x.a : (x.a + 1) % x.opts.length)), [0, 0, 0], 4).pass, true, '4판 2/3 통과 그대로');
// 빨리 다 맞히면 두 단계, 4/5면 한 단계
const step = (n, ms) => ({ ...ltScoreBlock('gram', gk, ans(n), [ms, ms, ms, ms, ms], 5) });
eq(ltModNext('gram', [step(5, 1000)]).key, gk + 2, '5/5 빨리 → 두 단계 위');
eq(ltModNext('gram', [step(4, 1000)]).key, gk + 1, '4/5 → 한 단계 위');
eq(ltModNext('gram', [step(3, 1000)]).key, gk - 1, '3/5 → 한 단계 아래');
// 레벨 상한: 통과(4/5)한 가장 높은 단계
{
  const s1 = step(4, 5000);
  const s2 = { ...ltScoreBlock('gram', gk + 1, ltBlock('gram', gk + 1, 5).map((x, i) => (i < 3 ? x.a : (x.a + 1) % x.opts.length)), [5000, 5000, 5000, 5000, 5000], 5) };
  ok(ltMlLevel('gram', [s1, s2]) <= gk, '3/5 단계는 레벨 상한이 아니에요');
}

// ---- 응시 흐름: 새 응시는 5판, 블록 5문항, 리포트
{
  const s = flow.newState({ name: '김시험', grade: 8, years: '1to2', kind: 'new' }, flow.LT_PRESETS.new.mods, '2026-12-19');
  ok(s.bank >= 5, '새 응시 5판 이후');
  let n = 0;
  const seen = {};
  while (!s.done && n++ < 80) {
    const c = s.cur;
    const pub = flow.publicView({ status: 'running' }, s).block;
    seen[c.mod] = pub.items.length;
    const it = ltBlock(c.mod, c.key, s.bank, c.form);
    flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: it.map((x, i) => (i % 2 ? x.a : (x.a + 1) % x.opts.length)), times: it.map(() => 3000) });
  }
  ok(s.done, '응시 끝');
  eq(seen, { voc: 8, gram: 5, read: 5, listen: 5 }, '블록 문항 수: 어휘 8, 나머지 5');
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  ok(a.overall.level <= 3, `반쯤 맞히는 중2 종합 ${a.overall.level} (초3 이하)`);
  const html = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
  ok(!html.includes('undefined') && !html.includes('NaN'), '리포트에 빈 값 없음');
  const det = JSON.stringify(ltAdminDetail(a, s));
  ok(/>\d\/5</.test(det), '선생님 상세 진행 그림 점수 /5');
  ok(!det.includes('undefined') && !det.includes('NaN'), '선생님 상세에 빈 값 없음');
}
// 4판 응시는 3문항 점수 그대로
{
  const s = flow.newState({ name: '김시험', grade: 8, years: '1to2', kind: 'new' }, ['read'], '2026-12-19');
  s.bank = 4;
  let n = 0;
  while (!s.done && n++ < 20) { const c = s.cur; const it = ltBlock(c.mod, c.key, 4); flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: it.map((x) => x.a), times: it.map(() => 3000) }); }
  const det = JSON.stringify(ltAdminDetail(flow.analyze({}, s, core.LT_BOOKS_DEFAULT), s));
  ok(/>3\/3</.test(det) && !/\/5</.test(det), '4판 선생님 상세 점수 /3');
}
console.log(`레벨테스트 5판 확인 ${checks}개 통과`);
