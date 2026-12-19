// 응답 신호 시뮬레이션 (LT-OBJECTIVE.md 4절). 쓰는 법: node scripts/sim/lt-signals.mjs
const src = new URL('../../src', import.meta.url).href;
const core = await import(src + '/lt/core.js'); const flow = await import(src + '/lt/flow.js');
let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const logi = (x) => 1 / (1 + Math.exp(-x));
function take(grade, ans, times) { const s = flow.newState({ name: '김', grade, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-19'); let n = 0; while (!s.done && n++ < 80) { const c = s.cur; const it = core.ltBlock(c.mod, c.key, s.bank, c.form); flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form, answers: it.map((x) => ans(c.mod, x, c.key)), times: it.map((x) => times(x)) }); } return flow.analyze({}, s, core.LT_BOOKS_DEFAULT).deep.signals; }
const norm = (x) => Math.round(x.limit * 1000 * (0.3 + rnd() * 0.5));
const rate = (f, N = 300) => { let r = { retest: 0, fast: 0, fit: 0 }; for (let i = 0; i < N; i++) { const sg = f(); if (sg.retest) r.retest++; sg.flags.forEach((x) => { if (r[x.key] != null) r[x.key]++; }); } return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v / N * 100).toFixed(1) + '%'])); };
console.log('실력대로', rate(() => { const th = 1 + rnd() * 11; return take(Math.max(1, Math.min(12, Math.round(th + 1))), (m, x, k) => (rnd() < (m === 'voc' ? 0.7 : logi(1.5 * (th - k + 1))) ? x.a : Math.floor(rnd() * x.opts.length)), norm); }));
console.log('실력 없는 척(단어60 나머지40)', rate(() => take(8, (m, x) => (rnd() < (m === 'voc' ? 0.6 : 0.4) ? x.a : (x.a + 1 + Math.floor(rnd() * (x.opts.length - 1))) % x.opts.length), norm)));
console.log('실력 있는데 낮은 단계 일부러 틀림(θ9, 6단계 이하는 30%만)', rate(() => take(8, (m, x, k) => (rnd() < (m === 'voc' ? 0.8 : k <= 6 ? 0.3 : logi(1.5 * (9 - k + 1))) ? x.a : (x.a + 1) % x.opts.length), norm)));
console.log('빨리 찍기', rate(() => take(8, (m, x) => Math.floor(rnd() * x.opts.length), () => 1500)));
