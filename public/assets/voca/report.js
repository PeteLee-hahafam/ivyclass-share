// 학습 보고서의 단어 칸 (report/page.js): 기간(날 번호 d0~d1) 동안 학생 한 명의 단어 공부를 모아요. 화면 없는 계산
// - 오늘의 공부(log, slog), 퀴즈(qlog), 학생 앱 시험(attempts), 종이 시험(marks), 기간 안에 틀린 단어(카드 기록 + 종이 시험 틀린 번호)
import * as core from './core.js';
import { paperItems, paperWrongKeys } from './paper.js';

export function vocaPeriod(ctx, stu, d0, d1) {
  const inP = (d) => d != null && d >= d0 && d <= d1;
  // 날마다 한 것: w 단어 문항, s 문장 문항, q 퀴즈 문항, t 시험 문항
  const days = new Map();
  const add = (d, k, n) => {
    if (!inP(d) || !n) return;
    const x = days.get(d) || { w: 0, s: 0, q: 0, t: 0 };
    x[k] += n;
    days.set(d, x);
  };
  let answered = 0;
  let first = 0;
  let news = 0;
  let snews = 0;
  let sAnswered = 0;
  for (const e of stu.log || []) {
    if (!inP(e.day)) continue;
    add(e.day, 'w', e.n || 0);
    answered += e.n || 0;
    first += e.first || 0;
    news += e.news || 0;
  }
  for (const e of stu.slog || []) {
    if (!inP(e.day)) continue;
    add(e.day, 's', e.n || 0);
    sAnswered += e.n || 0;
    snews += e.news || 0;
  }
  let quizN = 0;
  for (const e of stu.qlog || []) {
    if (!inP(e.day)) continue;
    add(e.day, 'q', e.n || 0);
    quizN += 1;
  }
  // 시험: 학생 앱 시험(맞힌 수), 종이 시험(틀린 개수를 넣은 것)
  const tests = [];
  const appTests = [...(ctx.tests || []), ...(ctx.archivedTests || [])];
  for (const t of appTests) {
    const a = (t.attempts || {})[stu.sid];
    if (!a) continue;
    const d = a.day != null ? a.day : t.day;
    if (!inP(d)) continue;
    tests.push({ day: d, name: t.name, kind: 'app', track: t.track || 'w', total: a.total || 0, ok: a.score || 0, eval: t.eval === 'week' || t.eval === 'month' ? t.eval : null });
    add(d, 't', a.total || 0);
  }
  const paperMiss = [];
  for (const p of ctx.papers || []) {
    const mk = (p.marks || {})[stu.sid];
    if (!mk || !inP(p.day)) continue;
    const total = mk.total || (paperItems(p, stu.sid) || []).length || p.count || 0;
    tests.push({ day: p.day, name: p.name, kind: 'paper', track: p.track || 'w', total, ok: Math.max(0, total - (mk.n || 0)) });
    add(p.day, 't', total);
    if ((p.track || 'w') === 'w') paperMiss.push(...paperWrongKeys(p, stu.sid));
  }
  tests.sort((a, b) => a.day - b.day);
  // 기간 안에 틀린 단어 (몇 번 틀렸는지): 오늘의 공부, 퀴즈, 학생 앱 시험은 카드 기록에, 종이 시험은 틀린 번호에서
  const miss = new Map();
  for (const [k, c] of Object.entries(stu.cards || {})) {
    for (const h of c.hist || []) if (h[1] !== 1 && inP(h[0])) miss.set(k, (miss.get(k) || 0) + 1);
  }
  for (const k of paperMiss) miss.set(k, (miss.get(k) || 0) + 1);
  // 숙어 문항(idm:)은 지금 색인에 없어도 시험·종이 기록에 담긴 사본의 글로 보여요 (설계 stage3 6-1, GPT PR603)
  const snapOf = new Map();
  for (const t of [...appTests, ...(ctx.papers || [])]) {
    const lists = [t.items || [], ...Object.values(t.per || {}), t.sheet || [], ...Object.values(t.sheets || {})];
    for (const it of lists.flat()) if (it && it.snap && core.isIdmKey(it.k) && !snapOf.has(it.k)) snapOf.set(it.k, it.snap);
  }
  const missList = [...miss.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, n]) => {
      const x = (ctx.index && ctx.index.map.get(k)) || snapOf.get(k);
      return { k, en: x ? x.en : k, ko: x ? x.ko : '', n };
    });
  const sum = ctx.index ? core.summary(stu, ctx.index, ctx.day) : { known: 0, streak: 0, total: 0 };
  const sum2 = ctx.sindex && ctx.sindex.order.length ? core.summary(stu, ctx.sindex, ctx.day, 's') : null;
  const sumT = (kind) => tests.filter((t) => t.kind === kind).reduce((a, t) => ({ total: a.total + t.total, ok: a.ok + t.ok, n: a.n + 1 }), { total: 0, ok: 0, n: 0 });
  return {
    days, // Map 날 번호 → {w, s, q, t}
    studyDays: days.size,
    answered,
    firstRate: answered ? first / answered : null,
    news,
    snews,
    sAnswered,
    quizN,
    tests,
    app: sumT('app'),
    paper: sumT('paper'),
    miss: missList,
    missN: missList.reduce((a, x) => a + x.n, 0),
    known: sum.known || 0,
    learned: (sum.known || 0) + (sum.learning || 0),
    sKnown: sum2 ? sum2.known : 0,
    streak: sum.streak || 0,
    words: ctx.index ? ctx.index.order.length : 0,
  };
}
