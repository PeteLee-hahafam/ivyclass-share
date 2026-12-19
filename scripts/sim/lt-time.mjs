// 레벨테스트 시간 시뮬레이션 (LT-OBJECTIVE.md 4절 시간 표). 쓰는 법: node scripts/sim/lt-time.mjs [src 폴더 URL] <판>
// 예: node scripts/sim/lt-time.mjs '' 7 . 가상 학생 1,000명, 시드 7 고정. 제한 시간의 50%/80%를 쓸 때, 듣기는 소리 시간 포함.
// src 폴더 URL 을 빈 값('')으로 주면 이 저장소의 src 를 써요
const [srcArg, verArg] = process.argv.slice(2); const src = srcArg || new URL('../../src', import.meta.url).href; const V = Number(verArg);
const core = await import(src + '/lt/core.js'); const flow = await import(src + '/lt/flow.js');
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const logi = (x) => 1 / (1 + Math.exp(-x));
const words = (say) => (say || []).reduce((t, x) => t + String(x[1]).split(/\s+/).length, 0);
function audio(key, form, items) {
  const S = form === 'B' ? core.LT_BFORM.listen[key] : core.LT_LBANK[key];
  if (S.kind === 'set') return (words(S.audio) / 2.3 + 2 * S.audio.length) * (S.plays || 1);
  return items.reduce((t, it) => t + (words(it.say) / 1.5 + 2) * 2, 0);
}
const L = { voc: [], gram: [], read: [], listen: [] }; const A = { voc: [], gram: [], read: [], listen: [] }; const tot = { m: [], s: [] }; const NI = { voc: 0, gram: 0, read: 0, listen: 0 };
for (let i = 0; i < 1000; i++) {
  const grade = 3 + (i % 10); const th = Math.max(0.5, Math.min(12.5, grade + (rnd() * 6 - 4)));
  const s = flow.newState({ name: '김', grade, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-20'); s.bank = V;
  const lim = { voc: 0, gram: 0, read: 0, listen: 0 }; const au = { voc: 0, gram: 0, read: 0, listen: 0 }; let n = 0;
  while (!s.done && n++ < 80) { const c = s.cur; const it = core.ltBlock(c.mod, c.key, V, c.form);
    lim[c.mod] += it.reduce((a, x) => a + x.limit, 0); NI[c.mod] += it.length; if (c.mod === 'listen') au.listen += audio(c.key, c.form, it);
    flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form, answers: it.map((x) => (rnd() < (c.mod === 'voc' ? logi(2 * (th - c.key * 1.2)) : logi(1.5 * (th - c.key + 1))) ? x.a : Math.floor(rnd() * x.opts.length))), times: it.map((x) => Math.round(x.limit * 500)) }); }
  for (const k in lim) { L[k].push(lim[k] / 60); A[k].push(au[k] / 60); }
  tot.m.push(Object.keys(lim).reduce((t, k) => t + lim[k] * 0.5 + au[k], 0) / 60);
  tot.s.push(Object.keys(lim).reduce((t, k) => t + lim[k] * 0.8 + au[k], 0) / 60);
}
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))]; };
for (const k in L) { const m = L[k].map((x, i) => x * 0.5 + A[k][i]); const sl = L[k].map((x, i) => x * 0.8 + A[k][i]); console.log(`${V}판 ${k}: 문항 ${(NI[k] / 1000).toFixed(1)}개, 절반 쓰면 10% ${q(m, .1).toFixed(1)} 중간 ${q(m, .5).toFixed(1)} | 80% 쓰면 중간 ${q(sl, .5).toFixed(1)} 90% ${q(sl, .9).toFixed(1)} 최대 ${Math.max(...sl).toFixed(1)}`); }
console.log(`${V}판 네 영역 합(라이팅 빼고): 절반 쓰면 중간 ${q(tot.m, .5).toFixed(0)}분 (10% ${q(tot.m, .1).toFixed(0)}, 90% ${q(tot.m, .9).toFixed(0)}), 80% 쓰면 중간 ${q(tot.s, .5).toFixed(0)}분 90% ${q(tot.s, .9).toFixed(0)} 최대 ${Math.max(...tot.s).toFixed(0)}`);
