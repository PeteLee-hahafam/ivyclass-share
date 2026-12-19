// 레벨테스트 심층 분석 (12/19 형님 "심층분석이 가능하게 해줘 학생에 따른 세밀한 분석", src/lt/deep.js)
// - 응시 기록을 읽기만 하고 레벨·채점은 바꾸지 않아요 (지난 기록 포함)
// - 원장 화면: 응답 신호, 영역·단계·항목별 정답, 근거, 같은 학년 대비, 먼저 할 일
// - 학부모 결과지: 한 장 더(세밀하게 보면), 응답 신호와 순위는 넣지 않아요
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const deep = await import(new URL('../src/lt/deep.js', import.meta.url));
const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
const { ltBlock, ltScoreBlock, LT_GBANK, LT_LBANK } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

let seed = 99;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const logi = (x) => 1 / (1 + Math.exp(-x));
function take(grade, ans, bank, times) {
  const s = flow.newState({ name: '김시험', grade, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-19');
  if (bank === 0) delete s.bank; else if (bank) s.bank = bank;
  let n = 0;
  while (!s.done && n++ < 80) {
    const c = s.cur;
    const it = ltBlock(c.mod, c.key, core.ltVer(s.bank));
    flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: it.map((x) => ans(c.mod, x, c.key)), times: it.map((x) => (times ? times(x) : Math.round(x.limit * 500))) });
  }
  return s;
}

// 문법 항목은 모두 이름으로 묶음이 정해져요 (끝 묶음으로 떨어지는 것 없음)
for (let lv = 1; lv <= 12; lv++) {
  ltBlock('gram', lv, 5).forEach((it, i) => {
    ok(deep.LT_GCATS.some((c) => c.re.test(it.pt)), `문법 ${lv}-${i} '${it.pt}' 묶음 있음`);
  });
}

// 판마다 (판 없는 기록, 1~5판): 문항 수가 맞고, 기록과 레벨은 그대로
for (const bank of [0, 1, 2, 3, 4, 5]) {
  const s = take(8, (mod, x, key) => (rnd() < (mod === 'voc' ? 0.7 : logi(1.5 * (6 - key + 1))) ? x.a : Math.floor(rnd() * x.opts.length)), bank);
  const before = JSON.stringify(s);
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  eq(JSON.stringify(s), before, `${bank}판 심층 분석이 응시 기록을 바꾸지 않아요`);
  const d = a.deep;
  for (const k of ['voc', 'gram', 'read', 'listen']) {
    const n = s.res[k].steps.reduce((t, x) => t + x.answers.length, 0);
    eq(d.mods[k].n, n, `${bank}판 ${k} 문항 수`);
    eq(d.mods[k].ok, s.res[k].steps.reduce((t, x) => t + x.score, 0), `${bank}판 ${k} 맞힌 수`);
    if (k !== 'voc') eq(d.mods[k].groups.reduce((t, g) => t + g.n, 0), n, `${bank}판 ${k} 묶음 합 = 문항 수`);
  }
  ok(d.rx.length >= 1 && d.rx.length <= 3, `${bank}판 먼저 할 일 1~3개`);
  ok(d.why.length >= 1, `${bank}판 근거`);
  const html = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
  ok(html.includes('세밀하게 보면') && html.includes('1 / 4') && html.includes('4 / 4'), `${bank}판 결과지 네 장(세밀하게 보면 한 장 더)`);
  ok(!/undefined|NaN/.test(html), `${bank}판 결과지 빈 값 없음`);
  ok(!/응답 신호|어긋남|찍|지점이에요|같은 학년으로 본/.test(html), `${bank}판 학부모 결과지에 응답 신호, 순위 없음`);
  const det = ltAdminDetail(a, s, { peer: null });
  ok(det.deep.includes('응답 신호') && det.deep.includes('근거') && det.deep.includes('같은 학년 대비') && !/undefined|NaN/.test(det.deep), `${bank}판 원장 화면 심층 분석`);
  // 지난 결과 한 장이 있으면 다섯 장
  const h5 = core.ltReport2HTML(a, { academy: 'A', print: true, history: [{ date: '2026-09-01', overall: 3, mods: {} }] });
  ok(h5.includes('5 / 5') && h5.indexOf('세밀하게 보면') < h5.indexOf('지난 결과와 견주기'), `${bank}판 지난 결과까지 다섯 장, 차례`);
}

// 응답 신호: 실제 실력대로 푼 학생은 거의 안 뜨고, 빨리 찍은 학생과 거꾸로 푼 학생은 떠요
{
  let flagged = 0;
  for (let i = 0; i < 200; i++) {
    const th = 2 + rnd() * 9;
    const s = take(Math.min(12, Math.max(1, Math.round(th))), (mod, x, key) => (rnd() < (mod === 'voc' ? 0.7 : logi(1.5 * (th - key + 1))) ? x.a : Math.floor(rnd() * x.opts.length)), 5, (x) => Math.round(x.limit * 1000 * (0.3 + rnd() * 0.5)));
    if (flow.analyze({}, s, core.LT_BOOKS_DEFAULT).deep.signals.retest) flagged++;
  }
  ok(flagged <= 20, `실력대로 푼 학생 200명 중 다시 볼 신호 ${flagged}명 (10% 이하)`);
  const fast = take(8, (mod, x) => Math.floor(rnd() * x.opts.length), 5, () => 1200);
  const fd = flow.analyze({}, fast, core.LT_BOOKS_DEFAULT).deep.signals;
  ok(fd.flags.some((f) => f.key === 'fast') && fd.retest, '1.2초씩 찍은 학생은 빠른 응답 신호');
  // 거꾸로: 어려운 단계는 다 맞히고 쉬운 단계는 다 틀림 (문법 기록을 직접 만들어요)
  const st = (key, n) => ltScoreBlock('gram', key, ltBlock('gram', key, 5).map((x, i) => (i < n ? x.a : (x.a + 1) % x.opts.length)), [5000, 5000, 5000, 5000, 5000], 5);
  const res = { gram: { steps: [st(9, 5), st(10, 4), st(11, 0), st(5, 0), st(3, 1), st(2, 0)] } };
  const a = { mods: { gram: core.ltAnalyzeLevel('gram', res.gram.steps) }, order: ['gram'], G: 8, overall: null, books: {} };
  const rd = deep.ltDeep(a, res).signals;
  ok(rd.flags.some((f) => f.key === 'fit') && rd.retest, `쉬운 단계를 틀리고 어려운 단계를 맞힌 기록은 어긋남 (어긋남 지수 ${rd.lz}, 거꾸로 지수 ${rd.rev})`);
}

// 빨리 맞힌 것만으로는 다시 확인을 권하지 않아요 (GPT 7869236900: 20문항 모두 정답, 4개만 1.5초)
{
  const st = (key) => ltScoreBlock('gram', key, ltBlock('gram', key, 5).map((x) => x.a), [1500, 10000, 10000, 10000, 10000], 5);
  const res = { gram: { steps: [st(5), st(6), st(7), st(8)] } };
  const a = { mods: { gram: core.ltAnalyzeLevel('gram', res.gram.steps) }, order: ['gram'], G: 8, overall: null, books: {} };
  const sg = deep.ltDeep(a, res).signals;
  eq(sg.retest, false, '모두 맞힌 학생은 빠른 응답이 있어도 다시 확인 권하지 않음');
}
// 학부모 결과지 어휘 비율은 짐작한 값이라고 밝혀요
{
  const s = take(9, (mod, x, key) => (mod === 'voc' ? (key <= 2 ? x.a : (x.a + 1) % x.opts.length) : x.a), 5);
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  const rx = a.deep.rx.find((r) => r.mod === 'voc');
  ok(!rx || rx.why.includes('짐작한'), '어휘 먼저 할 일: 짐작한 비율');
}
// 같은 학년 대비: 10명 미만이면 없음, 있으면 0~100
{
  const s = take(8, (mod, x) => x.a, 5);
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  eq(deep.ltPeer(a, Array.from({ length: 9 }, () => ({ overall: { level: 5 }, mods: { read: 5 } }))), null, '9명이면 같은 학년 대비 없음');
  const p = deep.ltPeer(a, Array.from({ length: 20 }, (_, i) => ({ overall: { level: i % 12 }, mods: { read: i % 12, gram: i % 10 } })));
  ok(p && p.n === 20 && p.pct >= 0 && p.pct <= 100, `같은 학년 20명 중 ${p && p.pct}%`);
  const det = ltAdminDetail(a, s, { peer: p });
  ok(det.deep.includes(`${p.pct}%`), '원장 화면에 같은 학년 대비');
}
console.log(`레벨테스트 심층 분석 확인 ${checks}개 통과`);
