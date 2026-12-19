// 지난 판(1~6) 기록이 바뀌지 않는지: 옛 코드로 응시하고 새 코드와 옛 코드로 각각 분석·결과지·원장 화면·심층 분석을 그려 견줘요.
// 쓰는 법: node scripts/sim/lt-legacy.mjs <새 src 절대 경로> <옛 src 절대 경로>  (옛 코드는 git archive <커밋> cloud/src 로 꺼내요)
const [nw, od] = process.argv.slice(2);
const N = { core: await import(nw + '/lt/core.js'), flow: await import(nw + '/lt/flow.js'), admin: await import(nw + '/lt/admin.js') };
const O = { core: await import(od + '/lt/core.js'), flow: await import(od + '/lt/flow.js'), admin: await import(od + '/lt/admin.js') };
let seed = 31; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
let same = 0, total = 0; const diffs = [];
for (let i = 0; i < 600; i++) {
  const bank = 1 + (i % 6); const p = 0.3 + rnd() * 0.65;
  const s = O.flow.newState({ name: '김예시', grade: 1 + (i % 12), years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-19');
  // 옛 코드로 응시 (그 판으로), 기록만 새 코드에서 다시 분석
  s.bank = bank;
  if (bank === 1 && i % 2) delete s.bank;
  // 첫 블록은 newState 가 이미 열었어요 (판 번호와 무관한 시작 단계)
  let n = 0;
  while (!s.done && n++ < 80) { const c = s.cur; const it = O.core.ltBlock(c.mod, c.key, O.core.ltVer ? O.core.LT_BANK_VER && (s.bank || 1) : 1); O.flow.submitBlock(s, { mod: c.mod, key: c.key, answers: it.map((x) => (rnd() < p ? x.a : (x.a + 1) % x.opts.length)), times: it.map(() => 3000) }); }
  const run = (M) => { const a = M.flow.analyze({}, JSON.parse(JSON.stringify(s)), M.core.LT_BOOKS_DEFAULT); const AD = (...x) => { const r = M.admin.ltAdminDetail(...x); return r; }; return JSON.stringify([a.comment, a.plan, M.flow.messageText(a, 'A', '1', []), M.core.ltReport2HTML(a, { academy: 'A', print: true, history: [] }), AD(a, s), M.flow.summaryOf(a)]); };
  total++; const x = run(N), y = run(O); if (x === y) same++; else if (diffs.length < 2) diffs.push([i, bank]);
}
console.log('지난 판(1~6) 기록 분석이 main 과 같음', same, '/', total, diffs);
