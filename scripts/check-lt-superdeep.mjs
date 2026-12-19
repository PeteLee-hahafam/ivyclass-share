// 레벨테스트 초 심층 분석 (12/20 형님 "초 심층 분석으로 해 시간이 좀 더 걸려도 돼", "아이들이 확실히 레벨테스트되도록")
// - 6판: 문법 12-0 밑줄 고침 (③ which 를 지우면 분사구문으로도 고쳐져 답이 둘로 읽혔어요)
// - 오답 보기마다 오개념 이름(mis.js), 오개념별 진단·지도, 풀이 시간 패턴, 안내 시간
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const deep = await import(new URL('../src/lt/deep.js', import.meta.url));
const mis = await import(new URL('../src/lt/mis.js', import.meta.url));
const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
const { ltBlock, ltScoreBlock, LT_BANK_VER, LT_EDIT, LT_MODS } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

ok(LT_BANK_VER >= 6, '지금 판은 6판 이후 (7판은 check-lt-v7.mjs)');
// 6판 = 5판, 문법 12-0 발문만 다름
for (const mod of ['gram', 'read', 'listen']) for (let lv = 1; lv <= 12; lv++) {
  const v6 = ltBlock(mod, lv, 6);
  const v5 = ltBlock(mod, lv, 5);
  v6.forEach((it, i) => {
    if (mod === 'gram' && lv === 12 && i === 0) {
      eq({ ...it, q: '' }, { ...v5[i], q: '' }, '12-0 발문 밖은 그대로');
      for (let n = 1; n <= 5; n++) ok(it.q.includes(`{${n}:`), `12-0 밑줄 ${n}`);
      ok(!/\{\d:which\}/.test(it.q) && /\{4:leading\}/.test(it.q) && it.a === 3, '12-0 which 밑줄 없음, 답 ④ leading');
      ok(/\{2:began\}/.test(it.q) && /\{3:spread\}/.test(it.q), '12-0 ② began, ③ spread');
    } else eq(it, v5[i], `${mod} ${lv}-${i} 6판 = 5판`);
  });
}

// 오개념: 판마다 모든 오답 보기에 이름이 있고, 이름마다 쉬운 말과 지도 방법
const tags = new Set();
for (const v of [1, 2, 3, 4, 5, 6]) for (const mod of ['gram', 'read', 'listen']) for (let lv = 1; lv <= 12; lv++) {
  ltBlock(mod, lv, v).forEach((it, i) => it.opts.forEach((o, j) => {
    if (j === it.a) return;
    const t = mis.ltMisOf(mod, lv, i, v, it, j, LT_EDIT[3]);
    // 1~5판 문법 12-0 ③ which 는 답이 둘로 읽혀 오개념으로 세지 않아요 (GPT 7869586646)
    if (mod === 'gram' && lv === 12 && i === 0 && v < 6 && it.opts[j] === '③') { eq(t, null, `${v}판 12-0 ③ which 는 오개념 없음`); return; }
    ok(!!t, `${v}판 ${mod} ${lv}-${i} 보기 ${j + 1} 오개념`);
    tags.add(t);
  }));
}
for (const t of tags) ok(mis.LT_MIS_HELP[t] && mis.LT_MIS_HELP[t].easy && mis.LT_MIS_HELP[t].todo, `'${t}' 쉬운 말, 지도 방법`);
eq(mis.ltMisOf('gram', 3, 0, 6, ltBlock('gram', 3, 6)[0], ltBlock('gram', 3, 6)[0].a, LT_EDIT[3]), null, '정답은 오개념 없음');
eq(mis.ltMisOf('gram', 3, 0, 6, ltBlock('gram', 3, 6)[0], -1, LT_EDIT[3]), null, '잘 모르겠어요는 오개념 없음');
// 판이 달라 보기 자리가 바뀌어도 같은 보기면 같은 이름 (2판 정답 옮김)
{
  const v1 = ltBlock('gram', 3, 1)[0];
  const v2 = ltBlock('gram', 3, 2)[0];
  v1.opts.forEach((o, j) => { if (j === v1.a) return; eq(mis.ltMisOf('gram', 3, 0, 1, v1, j, LT_EDIT[3]), mis.ltMisOf('gram', 3, 0, 2, v2, v2.opts.indexOf(o), LT_EDIT[3]), `같은 보기 '${o}' 같은 이름`); });
}

// 응시: 같은 오답 까닭으로 두 번 틀리면 먼저 할 일에 오르고, 학부모 결과지에 쉬운 말로
{
  const pick3s = (key) => ltBlock('gram', key, 6).map((x) => x.a);
  // 3단계 문항 중 '3인칭 단수 -s 빠뜨림'(동사원형) 보기를 고르게
  const it3 = ltBlock('gram', 3, 6);
  const ans = it3.map((x, i) => { const j = x.opts.findIndex((o, k) => k !== x.a && mis.ltMisOf('gram', 3, i, 6, x, k, LT_EDIT[3]) === '3인칭 단수 -s 빠뜨림'); return j >= 0 ? j : x.a; });
  const nWrong = ans.filter((p, i) => p !== it3[i].a).length;
  ok(nWrong >= 2, `3단계에 -s 빠뜨림 보기 ${nWrong}개`);
  const steps = [ltScoreBlock('gram', 2, pick3s(2), [5000, 5000, 5000, 5000, 5000], 6), ltScoreBlock('gram', 3, ans, [5000, 5000, 5000, 5000, 5000], 6)];
  const a = { mods: { gram: core.ltAnalyzeLevel('gram', steps) }, order: ['gram'], G: 5, overall: { level: 3, value: 3 }, books: {} };
  const d = deep.ltDeep(a, { gram: { steps } });
  const top = d.mods.gram.mis[0];
  eq(top.tag, '3인칭 단수 -s 빠뜨림', '가장 많은 오개념');
  eq(top.n, nWrong, '오개념 횟수');
  ok(d.rx[0].mis === '3인칭 단수 -s 빠뜨림' && d.rx[0].todo === mis.LT_MIS_HELP['3인칭 단수 -s 빠뜨림'].todo, '먼저 할 일 1번이 그 오개념');
  const html = deep.ltDeepReportHTML(d, { ...a, mods: a.mods });
  ok(html.includes('틀린 답에서 보인 점') && html.includes(mis.LT_MIS_HELP['3인칭 단수 -s 빠뜨림'].easy), '학부모 결과지 쉬운 말');
  ok(!html.includes('3인칭 단수 -s 빠뜨림') && !html.includes('같은 까닭'), '학부모 결과지에 오개념 이름·같은 까닭 없음');
  const adm = deep.ltDeepAdminHTML(d, a, null);
  ok(adm.includes('틀린 답이 가리키는 것') && adm.includes('3인칭 단수 -s 빠뜨림') && adm.includes('풀이 시간'), '원장 화면 오개념 표, 풀이 시간');
}
// 풀이 시간: 맞혔지만 느림, 서두르다 틀림
{
  const it = ltBlock('gram', 6, 6);
  const slow = ltScoreBlock('gram', 6, it.map((x) => x.a), it.map((x) => Math.round(x.limit * 900)), 6);
  const rush = ltScoreBlock('gram', 5, ltBlock('gram', 5, 6).map((x) => (x.a + 1) % x.opts.length), ltBlock('gram', 5, 6).map((x) => Math.round(x.limit * 100)), 6);
  const a = { mods: { gram: core.ltAnalyzeLevel('gram', [slow, rush]) }, order: ['gram'], G: 8, overall: null, books: {} };
  const t = deep.ltDeep(a, { gram: { steps: [slow, rush] } }).mods.gram.time;
  ok(t.slow && t.slowOk === 5, '맞혔지만 느린 5문항');
  ok(t.rush && t.fastNo === 5, '서두르다 틀린 5문항');
}
// 실제 응시 흐름 (6판): 빈 값 없음, 학부모 결과지에 원장용 말 없음
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let g = 2; g <= 12; g += 2) {
    const s = flow.newState({ name: '김시험', grade: g, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-20');
    ok(s.bank >= 6, '새 응시 6판 이후');
    let n = 0;
    while (!s.done && n++ < 80) { const c = s.cur; const it = ltBlock(c.mod, c.key, s.bank, c.form); flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form, answers: it.map((x) => (rnd() < 0.6 ? x.a : Math.floor(rnd() * x.opts.length))), times: it.map((x) => Math.round(x.limit * 1000 * rnd())) }); }
    const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
    const html = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
    ok(!/undefined|NaN|null/.test(a.deepHTML), `${g}학년 학부모 심층 빈 값 없음`);
    ok(!/오개념|어긋남|지도|풀이 시간|단계-번호|같은 까닭/.test(a.deepHTML), `${g}학년 학부모 결과지에 원장용 말 없음`);
    for (const t of tags) if (t) ok(!a.deepHTML.includes(t), `${g}학년 학부모 결과지에 오개념 이름 '${t}' 없음`);
    const det = ltAdminDetail(a, s, { peer: null });
    ok(!/undefined|NaN/.test(det.deep), `${g}학년 원장 화면 빈 값 없음`);
    ok(html.includes('세밀하게 보면'), `${g}학년 결과지`);
  }
}
// 안내 시간 (5판 시뮬레이션, 중2 낮음 반 ~ 높음 80%)
eq(['voc', 'gram', 'read', 'listen'].map((k) => LT_MODS[k].mins), [[2, 5], [6, 13], [11, 21], [7, 12]], '안내 시간 (7판 확인 문항 포함, time7.mjs)');
console.log(`레벨테스트 초 심층 분석 확인 ${checks}개 통과`);
