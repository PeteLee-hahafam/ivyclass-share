// 레벨테스트 7판: 확인 문항(B형) (12/20 형님 "객관적인 기준으로 납득할만한 레벨테스트를 만들어", "최대 1시간까지도 분석하도록 해")
// - 문법·리딩·듣기는 단계 찾기가 끝나면 찾은 레벨 L, L+1, L-1 에서 새 문항 5개씩을 더 봐요 (docs/RULES.md 2026-12-20 00:42)
// - B형은 같은 단계 A형과 같은 기준(보기 수, 형식, 지문 길이 ±15%, 읽기 지수 ±1, 재생 횟수)
// - 1~6판 기록은 그대로, 학부모 결과지에 '왜 이 레벨인지'
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const deep = await import(new URL('../src/lt/deep.js', import.meta.url));
const mis = await import(new URL('../src/lt/mis.js', import.meta.url));
const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
const { LT_BFORM, LT_BANK, LT_GBANK, LT_LBANK, LT_BANK_VER, ltBlock, ltScoreBlock, ltModNext, ltMlLevel, ltConfKeys, ltStepsA, ltWords, ltFK } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const MODS = ['gram', 'read', 'listen'];
const keysOf = (o) => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => (Array.isArray(o) ? keysOf(v) : [k, ...keysOf(v)])) : []);

eq(LT_BANK_VER, 7, '지금 판은 7판');

// ---- B형 문항: 단계마다 5문항, A형과 같은 형식, 답 범위, 오답마다 오개념
const optKey = (o) => (typeof o === 'string' ? o : JSON.stringify(o));
for (const mod of MODS) {
  const pos = {};
  for (let L = 1; L <= 12; L++) {
    const A = ltBlock(mod, L, 7);
    const B = ltBlock(mod, L, 7, 'B');
    eq(B.length, 5, `${mod} ${L} B형 5문항`);
    eq(A.length, 5, `${mod} ${L} A형 5문항`);
    B.forEach((it, i) => {
      ok(it.form === 'B' && it.key === L && it.mod === mod, `${mod} ${L}-${i} B 표시`);
      eq(it.kind, A[0].kind, `${mod} ${L}-${i} 형식이 A형과 같음`);
      if (mod !== 'read') eq(it.limit, A[0].limit, `${mod} ${L}-${i} 제한 시간이 A형과 같음`);
      else ok(it.limit >= 5 && it.limit % 5 === 0, `read ${L}-${i} 제한 시간 5초 단위`);
      ok(Array.isArray(it.opts) && Number.isInteger(it.a) && it.a >= 0 && it.a < it.opts.length, `${mod} ${L}-${i} 정답 범위`);
      eq(new Set(it.opts.map(optKey)).size, it.opts.length, `${mod} ${L}-${i} 보기가 겹치지 않음`);
      ok(it.q && it.why, `${mod} ${L}-${i} 발문과 해설`);
      // 같은 단계 A형과 보기 수가 같음 (리딩은 같은 단계 A형 문항들 중 하나와)
      ok(A.some((x) => x.opts.length === it.opts.length), `${mod} ${L}-${i} 보기 수가 A형과 같음`);
      // A형 문항을 그대로 쓰지 않음
      ok(!A.some((x) => x.q === it.q && optKey(x.opts) === optKey(it.opts) && (x.box || '') === (it.box || '')), `${mod} ${L}-${i} A형과 다른 문항`);
      if (mod === 'gram') ok(it.pt, `${mod} ${L}-${i} 문법 항목`);
      if (mod === 'read') ok(core.LT_SKILLS[it.skill] && it.tag, `${mod} ${L}-${i} 리딩 유형`);
      if (mod === 'listen') ok(it.pt && (it.kind === 'lset' || (Array.isArray(it.say) && it.say.length)), `${mod} ${L}-${i} 듣기 대본`);
      // 오답 보기마다 오개념 이름, 이름마다 쉬운 말과 지도 방법
      it.opts.forEach((o, j) => {
        const t = mis.ltMisOf(mod, L, i, 7, it, j, null, 'B');
        if (j === it.a) { eq(t, null, `${mod} ${L}-${i} 정답은 오개념 없음`); return; }
        ok(!!t, `${mod} ${L}-${i} 보기 ${j + 1} 오개념`);
        ok(mis.LT_MIS_HELP[t] && mis.LT_MIS_HELP[t].easy && mis.LT_MIS_HELP[t].todo, `${mod} ${L}-${i} '${t}' 쉬운 말·지도`);
      });
      const n = it.opts.length;
      pos[n] = pos[n] || Array(n).fill(0);
      pos[n][it.a]++;
    });
    // 리딩은 지문 길이로 첫 문항 시간이 정해져서, 묶음 제한 합이 A형의 ±10% 안
    if (mod === 'read') { const sa = A.reduce((t, x) => t + x.limit, 0); const sb = B.reduce((t, x) => t + x.limit, 0); ok(Math.abs(sb - sa) / sa <= 0.1, `read ${L} 제한 합 ${sb} vs A ${sa}`); }
    // 문법 어법형(11~12)은 ①~⑤
    if (mod === 'gram' && LT_GBANK[L].kind === 'error') B.forEach((it, i) => { eq(it.opts, ['①', '②', '③', '④', '⑤'], `gram ${L}-${i} 어법형 보기`); ok(/\{1:.+\{5:/.test(it.q), `gram ${L}-${i} 밑줄 5개`); });
  }
  // 정답 위치가 한쪽으로 쏠리지 않음: 보기 수가 같은 문항끼리 한 자리 몫이 45% 이하 (5문항 이상인 무리만)
  for (const [n, c] of Object.entries(pos)) {
    const tot = c.reduce((a, b) => a + b, 0);
    if (tot >= 5) ok(Math.max(...c) / tot <= 0.45, `${mod} ${n}지선다 정답 위치 고르게 ${c}`);
  }
}

// ---- 학생 화면에 나가는 B형 글에는 가운뎃점(·)을 쓰지 않아요 (AGENTS.md)
for (const mod of MODS) for (let L = 1; L <= 12; L++) {
  const B = LT_BFORM[mod][L];
  const texts = [B.passage, ...(B.audio || []).map((x) => x[1])];
  B.items.forEach((it) => texts.push(it.q, it.box, it.why, ...(it.opts || []).filter((o) => typeof o === 'string'), ...(it.say || []).map((x) => x[1])));
  texts.filter(Boolean).forEach((t) => ok(!t.includes('·'), `${mod} ${L} 가운뎃점 없음: ${t.slice(0, 30)}`));
}

// ---- 리딩 B형 지문: 같은 단계 A형과 길이 ±15%, 읽기 지수(FK) ±1. 듣기는 형식과 재생 횟수가 같음
for (let L = 2; L <= 12; L++) {
  const a = LT_BANK[L].passage;
  const b = LT_BFORM.read[L].passage;
  const wa = ltWords(a);
  const wb = ltWords(b);
  ok(Math.abs(wb - wa) / wa <= 0.15, `리딩 ${L} 길이 ${wb} vs ${wa}`);
  ok(Math.abs(ltFK(b) - ltFK(a)) <= 1, `리딩 ${L} FK ${ltFK(b)} vs ${ltFK(a)}`);
}
eq(LT_BFORM.read[1].passage, undefined, '리딩 1단계는 지문 없이 문장 상자');
for (let L = 1; L <= 12; L++) {
  eq(LT_BFORM.listen[L].kind, LT_LBANK[L].kind, `듣기 ${L} 형식`);
  eq(LT_BFORM.listen[L].plays || null, LT_LBANK[L].plays || null, `듣기 ${L} 재생 횟수`);
  if (LT_LBANK[L].kind === 'set') ok(Array.isArray(LT_BFORM.listen[L].audio) && LT_BFORM.listen[L].audio.length, `듣기 ${L} 대본`);
}

// ---- 확인 단계 차례: L, L+1, L-1 (1~12 안), 단계 찾기(ltModNext)에는 넣지 않음
const mk = (mod, key, right, form) => {
  const it = ltBlock(mod, key, 7, form);
  return ltScoreBlock(mod, key, it.map((x, i) => (i < right ? x.a : (x.a + 1) % x.opts.length)), it.map(() => 3000), 7, form);
};
eq(mk('gram', 5, 5, 'B').form, 'B', 'B 기록에 form');
eq(mk('gram', 5, 5).form, undefined, 'A 기록에는 form 없음');
eq(ltScoreBlock('gram', 5, [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 6, 'B').form, undefined, '6판에서는 B를 만들지 않음');
{
  const st = [mk('gram', 8, 5), mk('gram', 9, 2)];
  eq(ltConfKeys('gram', st), [8, 9, 7], 'L=8 → 8, 9, 7');
  eq(ltConfKeys('gram', [mk('gram', 1, 0)]), [1, 2], 'L=0 → 1, 2 (0단계는 없음)');
  eq(ltConfKeys('gram', [mk('gram', 12, 5)]), [12, 11], 'L=12 → 12, 11');
  const withB = st.concat([mk('gram', 8, 5, 'B'), mk('gram', 9, 4, 'B')]);
  eq(ltModNext('gram', ltStepsA(withB)), ltModNext('gram', st), 'B 기록은 단계 찾기에 안 들어감');
  eq(ltStepsA(withB).length, 2, 'A 기록만 고르기');
  // 레벨 계산에는 들어가요: 확인에서 9단계를 통과하면 9로 올라갈 수 있고, 8단계를 못 넘으면 내려갈 수 있어요
  eq(ltMlLevel('gram', st), 8, '단계 찾기만: 8');
  eq(ltMlLevel('gram', withB.concat([mk('gram', 7, 5, 'B')])), 8, '단계 찾기 9단계 2/5, 확인 9단계 4/5 → 8 (9단계 10문항 중 6개)');
  eq(ltMlLevel('gram', st.concat([mk('gram', 8, 5, 'B'), mk('gram', 9, 5, 'B'), mk('gram', 7, 5, 'B')])), 9, '확인에서 9단계 5/5 → 9로 올라감');
  const down = st.concat([mk('gram', 8, 1, 'B'), mk('gram', 9, 0, 'B'), mk('gram', 7, 2, 'B')]);
  ok(ltMlLevel('gram', down) < 8, `확인에서 8, 7단계를 못 넘으면 내려가요 (${ltMlLevel('gram', down)})`);
}

// ---- 응시 흐름: 새 응시는 7판, 문법·리딩·듣기 끝에 확인 묶음, 어휘는 없음, 화면에 정답이 나가지 않음
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const logi = (x) => 1 / (1 + Math.exp(-x));
const runs = [];
for (let i = 0; i < 120; i++) {
  const grade = 1 + (i % 12);
  const th = Math.max(0.3, Math.min(12.7, grade + (rnd() * 6 - 4)));
  const s = flow.newState({ name: '김확인', grade, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-20');
  eq(s.bank, 7, '새 응시 7판');
  let n = 0;
  const seen = [];
  while (!s.done && n++ < 80) {
    const c = s.cur;
    const pub = flow.publicView({ status: 'running' }, s).block;
    eq(pub.form || 'A', c.form || 'A', '화면 묶음 표시');
    ok(!keysOf(pub).some((k) => k === 'a' || k === 'mis' || k === 'why' || k === 'pt' || k === 'tag'), '화면에 정답, 오개념, 해설, 문법 이름 없음');
    if (c.form === 'B' && c.mod === 'read' && c.key >= 2) eq(pub.passage, LT_BFORM.read[c.key].passage, 'B 지문');
    if (c.form === 'B' && c.mod === 'listen' && pub.set) eq(pub.audio, LT_BFORM.listen[c.key].audio, 'B 대본');
    const it = ltBlock(c.mod, c.key, 7, c.form);
    seen.push(`${c.mod}:${c.form || 'A'}:${c.key}`);
    flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: it.map((x) => (rnd() < (c.mod === 'voc' ? logi(2 * (th - c.key * 1.2)) : logi(1.5 * (th - c.key + 1))) ? x.a : Math.floor(rnd() * x.opts.length))), times: it.map((x) => Math.round(x.limit * 500)) });
  }
  ok(s.done, '끝까지 감');
  for (const mod of ['gram', 'read', 'listen']) {
    const R = s.res[mod];
    const A = ltStepsA(R.steps);
    const B = R.steps.filter((x) => x.form === 'B');
    ok(A.length >= 1 && A.length <= 9, `${mod} 단계 찾기 1~9묶음`);
    eq(B.map((x) => x.key), ltConfKeys(mod, A), `${mod} 확인 차례 = 단계 찾기 결과로 정한 L, L+1, L-1`);
    eq(R.steps.slice(A.length), B, `${mod} 확인 묶음은 단계 찾기 뒤에`);
    ok(B.length >= 2 && B.length <= 3, `${mod} 확인 2~3묶음`);
    eq((R.conf || []).length, 0, `${mod} 확인 차례를 다 봄`);
  }
  ok(!s.res.voc.steps.some((x) => x.form), '어휘는 확인 묶음 없음');
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  for (const mod of ['gram', 'listen']) {
    eq(a.mods[mod].steps.length, ltStepsA(s.res[mod].steps).length, `${mod} 분석 steps 는 단계 찾기만`);
    eq(a.mods[mod].conf.length, s.res[mod].steps.length - a.mods[mod].steps.length, `${mod} 분석 conf`);
    eq(a.mods[mod].items.length, s.res[mod].steps.length * 5, `${mod} 문항 분석은 확인 문항까지`);
    eq(a.mods[mod].level, ltMlLevel(mod, s.res[mod].steps), `${mod} 레벨 = 모든 문항으로 셈`);
  }
  eq(a.mods.read.items.length, s.res.read.steps.length * 5, '리딩 문항 분석은 확인 문항까지');
  eq(a.mods.read.result, ltMlLevel('read', s.res.read.steps), '리딩 레벨 = 모든 문항으로 셈');
  ok(a.mods.read.conf.length >= 2, '리딩 conf');
  // 학부모 결과지: 왜 이 레벨인지 (확인 문항 맞힌 수), 오개념 이름 없음
  ok(a.deepHTML.includes('왜 이 레벨인지') && a.deepHTML.includes('새 문항으로 다시 확인했을 때'), '학부모 결과지에 왜 이 레벨인지');
  for (const mod of ['gram', 'read', 'listen']) {
    const B = s.res[mod].steps.filter((x) => x.form === 'B').sort((x, y) => x.key - y.key);
    ok(a.deepHTML.includes(B.map((r) => `${core.ltLvShort(r.key)} 5문항 중 ${r.score}개`).join(', ')), `${mod} 확인 맞힌 수가 결과지에`);
  }
  ok(!/오개념|어긋남|확인 문항<\/span>/.test(a.deepHTML), '학부모 결과지에 원장용 말 없음');
  // 인쇄 결과지: 7판 심층 분석은 두 장(세밀하게 보면 / 레벨을 정한 근거와 먼저 할 일)
  const pr = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
  ok(pr.includes('rp-sheet s2d s2e') && pr.includes('레벨을 정한 근거와 먼저 할 일'), '7판 인쇄 결과지 심층 분석 두 장');
  ok(pr.includes('rp-pno">3 / 5') && pr.includes('rp-pno">5 / 5'), '7판 인쇄 결과지 5쪽');
  // 원장 화면: 확인 문항 표시
  const ad = ltAdminDetail(a, s);
  const adHTML = JSON.stringify(ad);
  ok(adHTML.includes('확인 문항'), '원장 화면 단계 길에 확인 문항');
  ok(adHTML.includes('확인 지문'), '원장 화면 리딩 기록에 확인 지문');
  runs.push(seen.length);
}
ok(Math.max(...runs) <= 40, `한 응시 묶음 수 ${Math.max(...runs)} 이하`);

// ---- 화면이 보낸 묶음(form)이 다르면 받지 않아요. form 을 안 보내는 옛 화면은 받아요
{
  const s = flow.newState({ name: '김', grade: 8, years: '1to2', kind: 'new' }, ['gram'], '2026-12-20');
  let n = 0;
  while (s.cur && s.cur.form !== 'B' && n++ < 20) { const c = s.cur; const it = ltBlock(c.mod, c.key, 7); flow.submitBlock(s, { mod: c.mod, key: c.key, form: 'A', answers: it.map((x) => x.a), times: it.map(() => 1000) }); }
  eq(s.cur.form, 'B', '확인 묶음 차례');
  const c = s.cur;
  const it = ltBlock(c.mod, c.key, 7, 'B');
  assert.throws(() => flow.submitBlock(JSON.parse(JSON.stringify(s)), { mod: c.mod, key: c.key, form: 'A', answers: it.map((x) => x.a), times: it.map(() => 1000) }), /지금 풀 문제가 아니에요/);
  checks++;
  // form 을 보내지 않으면 확인 묶음으로 받지 않아요 (A형 답을 다시 보낸 요청이 확인 문항에 저장되지 않게, GPT 7870236788)
  assert.throws(() => flow.submitBlock(JSON.parse(JSON.stringify(s)), { mod: c.mod, key: c.key, answers: it.map((x) => x.a), times: it.map(() => 1000) }), /지금 풀 문제가 아니에요/);
  checks++;
  const s2 = JSON.parse(JSON.stringify(s));
  flow.submitBlock(s2, { mod: c.mod, key: c.key, form: 'B', answers: it.map((x) => x.a), times: it.map(() => 1000) });
  eq(s2.res.gram.steps[s2.res.gram.steps.length - 1].form, 'B', 'form: B 로 보낸 확인 묶음만 받음');
}
// 다시 보낸 요청: 초1 문법만, 1단계 A를 다 틀려 같은 1단계 B로 넘어간 뒤 같은 A 요청(form 없음, form A)을 다시 보내도 B에 저장되지 않아요
{
  const s = flow.newState({ name: '김', grade: 1, years: '0', kind: 'new' }, ['gram'], '2026-12-20');
  const c = s.cur;
  const it = ltBlock('gram', c.key, 7);
  const body = { mod: 'gram', key: c.key, answers: it.map((x) => (x.a + 1) % x.opts.length), times: it.map(() => 1000) };
  flow.submitBlock(s, { ...body });
  let guard = 0;
  while (s.cur && s.cur.form !== 'B' && guard++ < 10) { const k = s.cur.key; const its = ltBlock('gram', k, 7); flow.submitBlock(s, { mod: 'gram', key: k, answers: its.map((x) => (x.a + 1) % x.opts.length), times: its.map(() => 1000) }); }
  ok(s.cur && s.cur.form === 'B', '확인 묶음 차례');
  if (s.cur.key === c.key) {
    const before = JSON.stringify(s.res.gram.steps);
    for (const b of [{ ...body }, { ...body, form: 'A' }]) { assert.throws(() => flow.submitBlock(s, b), /지금 풀 문제가 아니에요/); checks++; }
    eq(JSON.stringify(s.res.gram.steps), before, '다시 보낸 A형 요청은 아무것도 저장하지 않음');
  }
  eq(s.cur.key, 1, '0단계 학생의 확인 묶음은 1단계부터');
}
// 1~6판은 그대로: form 없는 요청을 받아요
{
  const s = flow.newState({ name: '김', grade: 3, years: '1to2', kind: 'new' }, ['gram'], '2026-12-19');
  s.bank = 6;
  const c = s.cur;
  const it = ltBlock('gram', c.key, 6);
  flow.submitBlock(s, { mod: 'gram', key: c.key, answers: it.map((x) => x.a), times: it.map(() => 1000) });
  eq(s.res.gram.steps.length, 1, '6판은 form 없는 요청을 받음');
}

// ---- 6판으로 시작한 응시는 새 코드에서도 확인 묶음 없이 끝나요
{
  const s = flow.newState({ name: '김', grade: 8, years: '1to2', kind: 'new' }, ['gram', 'read', 'listen'], '2026-12-19');
  s.bank = 6;
  let n = 0;
  while (!s.done && n++ < 40) { const c = s.cur; ok(!c.form, '6판은 확인 묶음 없음'); const it = ltBlock(c.mod, c.key, 6); flow.submitBlock(s, { mod: c.mod, key: c.key, answers: it.map((x, i) => (i < 3 ? x.a : (x.a + 1) % x.opts.length)), times: it.map(() => 1000) }); }
  ok(s.done, '6판 응시 끝');
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  ok(!a.deepHTML.includes('왜 이 레벨인지'), '6판 결과지에는 왜 이 레벨인지를 넣지 않음 (지난 기록 그대로)');
  const pr = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
  ok(!pr.includes('s2e') && pr.includes('rp-pno">4 / 4'), '6판 인쇄 결과지는 4쪽 그대로');
}

console.log(`레벨테스트 7판 확인 ${checks}개 통과`);
