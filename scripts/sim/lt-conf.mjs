// 레벨테스트 확인 단계 시뮬레이션 (docs/review/curriculum/LT-OBJECTIVE.md 4절). 쓰는 법: node scripts/sim/lt-conf.mjs
// 가상 학생 5,000명(학년 3~12, 실력 학년-4~+2) × 문법·리딩·듣기, 같은 학생 두 번 응시. 시드 77 고정.
// 확인 묶음은 B형 대신 같은 단계 A형 문항으로 흉내 내요(모형상 같은 단계는 같은 어려움). 실제 B형 난이도가 같은지는 학생 데이터로 다시 봐요.
const src = new URL('../../src', import.meta.url).href;
const core = await import(src + '/lt/core.js'); const flow = await import(src + '/lt/flow.js');
let seed = 77; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const logi = (x) => 1 / (1 + Math.exp(-x));
const MODS = ['gram', 'read', 'listen'];
const P = (th, L, n) => { const c = 1 / Math.max(2, n); return c + (1 - c) * logi(1.5 * (th - L + 1)); };
function block(mod, key, th) { const it = core.ltBlock(mod, key, 6); const ans = it.map((x) => (rnd() < logi(1.5 * (th - key + 1)) ? x.a : Math.floor(rnd() * x.opts.length))); return core.ltScoreBlock(mod, key, ans, it.map((x) => Math.round(x.limit * 500)), 6); }
function testMod(mod, th, start, variant) {
  const steps = [];
  let key = start; let n = 0;
  while (n++ < 12) { steps.push(block(mod, key, th)); const nx = core.ltModNext(mod, steps); if (nx.done) break; key = nx.key; }
  let L = core.ltMlLevel(mod, steps);
  const add = [];
  if (variant >= 1) add.push(Math.max(1, L));
  if (variant === 2) add.push(Math.min(12, Math.max(1, L) + 1));
  if (variant === 3) add.push(Math.max(1, L - 1));
  if (variant === 4) { add.push(Math.min(12, Math.max(1, L) + 1)); add.push(Math.max(1, L - 1)); }
  if (variant === 5 || variant === 6) {
    const b = Math.max(1, L); steps.push(block(mod, b, th)); add.push(b);
    const p = steps[steps.length - 1].pass;
    if (variant === 5) { const k = p ? Math.min(12, b + 1) : Math.max(1, b - 1); if (k !== b) { steps.push(block(mod, k, th)); add.push(k); } }
    else { if (b + 1 <= 12) { steps.push(block(mod, b + 1, th)); add.push(b + 1); } if (!p && b - 1 >= 1) { steps.push(block(mod, b - 1, th)); add.push(b - 1); } }
  } else add.forEach((k) => steps.push(block(mod, k, th)));
  if (add.length) L = core.ltMlLevel(mod, steps);
  const sec = steps.reduce((t, s) => t + core.ltBlock(mod, s.key, 6).reduce((u, x) => u + x.limit * 0.5, 0), 0);
  return { L, items: steps.length * 5, sec };
}
for (const variant of [0, 2, 4, 6]) {
  seed = 77; let over = 0; let bias = 0;
  const err = []; let same = 0; let within1 = 0; let N = 0; let items = 0; let sec = 0;
  for (let i = 0; i < 5000; i++) {
    const grade = 3 + (i % 10); const th = Math.max(0.5, Math.min(12.5, grade + (rnd() * 6 - 4)));
    const start = core.ltStartLevel(grade, '1to2');
    for (const mod of MODS) {
      const a = testMod(mod, th, start, variant); const b = testMod(mod, th, start, variant);
      err.push(Math.abs(a.L - th)); bias += a.L - th; if (a.L - th > 1) over++; N++; if (a.L === b.L) same++; if (Math.abs(a.L - b.L) <= 1) within1++; items += a.items; sec += a.sec;
    }
  }
  console.log(`변형 ${variant}: 평균 오차 ${(err.reduce((t, x) => t + x, 0) / N).toFixed(2)}, 1.5 넘게 틀림 ${(err.filter((x) => x > 1.5).length / N * 100).toFixed(1)}%, 재응시 같은 레벨 ${(same / N * 100).toFixed(1)}%, ±1 안 ${(within1 / N * 100).toFixed(1)}%, 영역당 문항 ${(items / N).toFixed(1)}, 영역당 ${(sec / N / 60).toFixed(1)}분, 높게 1 넘게 ${(over / N * 100).toFixed(1)}%, 평균 치우침 ${(bias / N).toFixed(2)}`);
}
