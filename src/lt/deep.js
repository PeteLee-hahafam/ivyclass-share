// 레벨테스트 심층 분석 (12/19 형님 "심층분석이 가능하게 해줘 학생에 따른 세밀한 분석", docs/review/curriculum/LT-DEEP.md)
// 응시 기록(state.res)과 분석(a)을 읽기만 해요. 레벨·채점·지난 기록은 바꾸지 않아요.
// - 원장 화면: 영역·단계별 정답, 문법 항목·리딩 유형·듣기 유형별 정답, 어휘 구간, 응답 신호(빠른 응답, 잘 모르겠어요, 시간 초과, 응답 어긋남), 레벨·반·교재 근거, 먼저 할 일, 같은 학년 대비(학원 기록 10명 이상일 때)
// - 학부모 결과지: 영역별 정답, 항목·유형별 정답 막대, 먼저 할 일 (응답 신호와 순위는 넣지 않아요)
import {
  LT_LEVELS, LT_SKILLS, LT_SKILL_ORDER, LT_MODNAME, LT_WEIGHT, LT_STUDY, LT_CLASSES, LT_VBANDS,
  ltBlock, ltVer, ltLvShort, ltEsc, ltMlFit, ltMlP, ltPassN, LT_EDIT,
} from './core.js';
import { ltMisOf, LT_MIS_HELP } from './mis.js';

const LT_DEEP_MODS = ['voc', 'gram', 'read', 'listen'];

/* 문법 항목 묶음: 문항의 pt(문법 항목) 이름으로 나눠요. 위에서부터 먼저 맞는 것 */
export const LT_GCATS = [
  { key: 'agree', name: '수일치, 도치', re: /수일치|도치/, todo: '긴 주어에서 진짜 주어를 찾아 동사와 맞추고, 부정어가 앞으로 나간 문장을 바꿔 써 봐요.' },
  { key: 'rel', name: '관계사', re: /관계/, todo: '두 문장을 관계사로 이어 한 문장으로 만들고, 관계사 뒤가 완전한지 불완전한지 표시해 봐요.' },
  { key: 'cond', name: '가정법', re: /가정법|I wish/, todo: '사실과 반대인 말을 가정법으로 바꿔 쓰고, 시제(지금, 지난 일)를 표로 정리해요.' },
  { key: 'part', name: '수동태, 분사', re: /분사|수동태/, todo: '주어가 하는 일인지 당하는 일인지 먼저 정하고 능동, 수동을 골라요. 분사구문은 원래 문장으로 풀어 써 봐요.' },
  { key: 'verbal', name: 'to부정사, 동명사', re: /to부정사|동명사|가주어/, todo: '동사마다 뒤에 to부정사가 오는지 동명사가 오는지 짝지어 외우고, 가주어 it 문장을 바꿔 써 봐요.' },
  { key: 'conj', name: '접속사, 간접의문문', re: /접속사|간접의문문/, todo: '접속사(뒤에 문장)와 전치사(뒤에 명사)를 구별하고, 간접의문문은 주어 + 동사 어순으로 바꿔 써요.' },
  { key: 'struct', name: '문장 형식', re: /감각동사|보어|help|사역/, todo: '동사 뒤에 무엇이 오는지(형용사 보어, 목적어 + 동사원형, 목적어 + p.p.) 문형별로 예문을 만들어 봐요.' },
  { key: 'comp', name: '비교', re: /비교|최상/, todo: '원급, 비교급, 최상급을 표로 만들고 불규칙 형태(good-better-best)를 외워요.' },
  { key: 'modal', name: '조동사, 명령문', re: /조동사|명령문/, todo: '조동사와 명령문 뒤에는 동사원형이 온다는 것을 문장 만들기로 익혀요.' },
  { key: 'be', name: 'be동사', re: /be동사/, todo: '주어에 맞는 am, is, are, was, were를 고르고 부정문, 의문문으로 바꿔 말해 봐요.' },
  { key: 'verb', name: '일반동사', re: /3인칭|일반동사/, todo: '주어가 3인칭 단수일 때 -s, -es, -ies 붙이기와 do, does 부정문, 의문문을 연습해요.' },
  { key: 'tense', name: '시제', re: /진행|과거|미래|완료/, todo: '현재, 과거, 미래, 진행, 현재완료를 같은 문장으로 바꿔 쓰며 때를 나타내는 말과 짝지어요.' },
  { key: 'noun', name: '명사, 관사', re: /a \/ an|복수|this/, todo: 'a, an 고르기와 복수형(-s, -es) 만들기를 그림 낱말로 연습해요.' },
];
/* 듣기 유형 묶음 */
const LT_LCATS = [
  { key: 'gist', name: '주제, 목적, 요지', re: /주제|목적|요지/, todo: '처음과 끝 문장에 집중해 듣고, 들은 내용을 한 문장으로 말해 봐요.' },
  { key: 'inf', name: '추론, 다음 행동', re: /추론|다음 행동/, todo: '대화 끝부분에서 할 일을 정하는 말(Let\'s, I\'ll)을 듣고 다음 행동을 짐작해 봐요.' },
  { key: 'why', name: '이유, 부탁', re: /이유|부탁/, todo: 'because, so, Can you 같은 말 뒤를 받아 적으며 이유와 부탁을 찾아요.' },
  { key: 'num', name: '숫자, 시각', re: /숫자|시각|나이/, todo: '값, 시간, 날짜를 들으며 메모하고 마지막에 바뀐 숫자가 없는지 확인해요.' },
  { key: 'detail', name: '세부 정보', re: /세부|장소|말하는 사람|위치/, todo: '문제를 먼저 읽고 찾을 정보(누가, 어디서, 무엇)를 정한 뒤 핵심어를 받아 적어요.' },
  { key: 'basic', name: '낱말, 기본 표현', re: /.*/, todo: '그림을 보며 낱말과 짧은 문장을 듣고 따라 말해요.' },
];
const catOf = (cats, pt) => cats.find((c) => c.re.test(String(pt || ''))) || cats[cats.length - 1];

const pct = (ok, n) => (n ? Math.round((ok / n) * 100) : null);

// 문항 하나하나: { mod, L, i, ok, pick, t, limit, cat, n(보기 수) }
function itemsOf(mod, steps) {
  const out = [];
  (steps || []).forEach((s) => {
    const its = ltBlock(mod, s.key, ltVer(s.ver), s.form);
    its.forEach((it, i) => {
      const cat = mod === 'gram' ? catOf(LT_GCATS, it.pt) : mod === 'listen' ? catOf(LT_LCATS, it.pt) : mod === 'read' ? { key: it.skill, name: LT_SKILLS[it.skill].name } : null;
      out.push({
        mis: mod === 'voc' || (s.correct && s.correct[i]) ? null : ltMisOf(mod, s.key, i, ltVer(s.ver), it, s.answers ? s.answers[i] : null, LT_EDIT[3], s.form),
        mod, L: s.key, i, ...(s.form === 'B' ? { form: 'B' } : {}), ok: !!(s.correct && s.correct[i]), pick: s.answers ? s.answers[i] : null,
        t: s.times ? s.times[i] : null, limit: it.limit, cat, n: Array.isArray(it.opts) ? it.opts.length : 4,
        label: mod === 'voc' ? it.en : mod === 'read' ? it.tag : it.pt,
      });
    });
  });
  return out;
}

// 묶음별 정답: 레벨(lv, 0단계면 1단계) 이하 문항에서 틀리면 '보완', 레벨보다 위에서만 틀리면 '다음 단계', 두 문항 이상 다 맞으면 '강점'
function groupBy(items, lv, order) {
  const g = {};
  items.forEach((x) => {
    const k = x.cat.key;
    if (!g[k]) g[k] = { key: k, name: x.cat.name, todo: x.cat.todo || null, n: 0, ok: 0, missBelow: 0, missAbove: 0, levels: [] };
    const r = g[k];
    r.n++;
    if (x.ok) r.ok++;
    else if (x.L <= Math.max(lv, 1)) r.missBelow++;
    else r.missAbove++;
    if (!r.levels.includes(x.L)) r.levels.push(x.L);
  });
  const rows = Object.values(g).map((r) => ({ ...r, pct: pct(r.ok, r.n), status: r.missBelow ? 'work' : r.missAbove ? 'next' : r.n >= 2 ? 'strong' : 'ok', levels: r.levels.sort((a, b) => a - b) }));
  if (order) rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  else rows.sort((a, b) => (a.status === 'work') - (b.status === 'work') || b.pct - a.pct);
  return rows;
}

// 단계별: 그 단계에서 본 문항과 맞힌 수, 통과 여부
function byLevel(mod, steps) {
  return (steps || []).map((s, si) => ({ no: si + 1, L: s.key, ...(s.form === 'B' ? { form: 'B' } : {}), n: s.correct ? s.correct.length : 0, ok: s.score, pass: !!s.pass, need: mod === 'voc' ? null : ltPassN(s.correct ? s.correct.length : 3), ms: s.ms, limit: s.limit }));
}

/* 응답 신호 (원장 화면만)
   - 빠른 응답: 제한 시간의 15% 안, 그리고 4초 안에 고른 답 (지문을 읽기 전이면 찍었을 수 있어요)
   - 응답 어긋남: 레벨 계산과 같은 모형으로 '쉬운 문제를 틀리고 어려운 문제를 맞힌 정도'를 셈해요 (표준화 lz, -2 아래면 어긋남)
     높은 단계 문항을 낮은 단계 문항보다 뚜렷하게 더 맞혀도(거꾸로 지수 z > 2.33) 어긋남으로 봐요 (가장 그럴듯한 레벨이 0에 붙어 어긋남 지수가 못 잡는 경우).
     여러 영역 중 가장 큰 값으로 보고 문항이 적어서, 학생 한 명이 잘못 잡힐 확률을 1%로 읽으면 안 돼요. 의도를 짐작하지 않고 관찰한 패턴과 다시 확인할 방법만 보여 줘요. */
function signals(all, fits) {
  const timed = all.filter((x) => x.t != null && x.limit && x.pick !== -2 && x.pick !== -1);
  const fast = timed.filter((x) => x.t < Math.min(x.limit * 1000 * 0.15, 4000));
  const chance = fast.length ? fast.reduce((a, x) => a + 1 / Math.max(2, x.n), 0) / fast.length : 0;
  const idk = all.filter((x) => x.pick === -1).length;
  const over = all.filter((x) => x.pick === -2).length;
  let l0 = 0;
  let E = 0;
  let V = 0;
  let easyMiss = 0;
  let hardHit = 0;
  // 거꾸로 지수: 영역마다 문항을 단계 높은 쪽과 낮은 쪽으로 반씩 나눠, 높은 쪽 정답률이 낮은 쪽보다 얼마나 높은지(두 비율 z). 2.33(1%) 넘으면 어긋남
  let rev = null;
  fits.forEach((f) => {
    const sorted = [...f.items].sort((x, y) => x.L - y.L);
    const Ls = sorted.map((x) => x.L);
    const mid = Ls[Math.floor((Ls.length - 1) / 2)];
    const lo = sorted.filter((x) => x.L <= mid);
    const hi = sorted.filter((x) => x.L > mid);
    if (lo.length >= 5 && hi.length >= 5) {
      const a1 = hi.filter((x) => x.ok).length;
      const a0 = lo.filter((x) => x.ok).length;
      const pp = (a1 + a0) / (hi.length + lo.length);
      const se = Math.sqrt(pp * (1 - pp) * (1 / hi.length + 1 / lo.length));
      if (se > 0 && a1 >= 3) { const z = (a1 / hi.length - a0 / lo.length) / se; rev = rev == null ? z : Math.max(rev, z); }
    }
    f.items.forEach((x) => {
      const p = Math.min(0.999, Math.max(0.001, ltMlP(f.theta, x.L, x.n)));
      l0 += x.ok ? Math.log(p) : Math.log(1 - p);
      E += p * Math.log(p) + (1 - p) * Math.log(1 - p);
      V += p * (1 - p) * Math.log(p / (1 - p)) ** 2;
      if (!x.ok && x.L <= f.theta - 2) easyMiss++;
      if (x.ok && x.L >= f.theta + 2) hardHit++;
    });
  });
  // 판정은 반올림 전 값으로, 보여 줄 때만 소수 첫째 자리 (GPT 7869236900)
  const lz = V > 0 ? (l0 - E) / Math.sqrt(V) : null;
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const flags = [];
  // 빠른 응답은 관찰한 사실로 알리고, 그 정답률이 찍을 때와 비슷할 때만 다시 확인을 권해요 (빨리 맞힌 것은 문제가 아니에요)
  let fastLow = false;
  if (fast.length >= 4 && fast.length >= timed.length * 0.2) {
    const fp = fast.filter((x) => x.ok).length / fast.length;
    fastLow = fp <= chance + 0.15;
    flags.push({ key: 'fast', text: `빨리 고른 답이 ${fast.length}개(제한 시간의 15%, 4초 안)이고 그중 ${Math.round(fp * 100)}%를 맞혔어요${fastLow ? '. 찍었을 때 맞힐 비율과 비슷해요' : ''}.` });
  }
  const misfit = (lz != null && lz < -2) || (rev != null && rev > 2.33);
  if (misfit) flags.push({ key: 'fit', text: `응답 패턴이 어긋나요(어긋남 지수 ${r1(lz)}${rev != null && rev > 2.33 ? `, 높은 단계 정답률이 낮은 단계보다 높음 z ${r1(rev)}` : ''}): 자기 레벨보다 두 단계 이상 쉬운 문항 ${easyMiss}개를 틀리고, 두 단계 이상 어려운 문항 ${hardHit}개를 맞혔어요. 상담 때 쉬운 단계 문항 몇 개를 다시 물어 확인해 보세요.` });
  if (idk >= 5) flags.push({ key: 'idk', text: `'잘 모르겠어요'를 ${idk}번 눌렀어요.` });
  if (over >= 3) flags.push({ key: 'over', text: `시간 안에 못 푼 문항이 ${over}개예요.` });
  return { fast: fast.length, timed: timed.length, idk, over, lz: r1(lz), rev: r1(rev), easyMiss, hardHit, flags, retest: misfit || fastLow };
}

/* 먼저 할 일: 학년보다 낮은 영역부터, 그 안에서 자기 레벨 이하에서 틀린 묶음 */
function prescribe(a, mods) {
  const out = [];
  const ks = LT_DEEP_MODS.filter((k) => mods[k] && a.mods[k] && a.mods[k].level != null);
  ks.sort((x, y) => (a.mods[x].level - a.G) - (a.mods[y].level - a.G));
  for (const k of ks) {
    const m = mods[k];
    const lv = a.mods[k].level;
    if (k === 'voc') {
      const v = a.mods.voc;
      const band = v.prof.find((p) => p.p < 0.8);
      if (band && lv < a.G) out.push({ mod: k, title: `어휘 ${band.from.toLocaleString()}~${band.to.toLocaleString()}번째 낱말`, why: `이 구간에서 본 낱말로 짐작한 아는 비율이 약 ${Math.round(band.p * 100)}%예요.`, todo: LT_STUDY.voc });
      continue;
    }
    // 같은 오개념으로 두 번 넘게 틀렸으면 그것부터 (초 심층)
    const top = (m.mis || []).filter((x) => x.n >= 2 && x.help).slice(0, k === ks[0] ? 2 : 1);
    top.forEach((x) => {
      // 학부모용 why 는 반복해서 확인할 것과 횟수만 (같은 이름 두 번이 같은 원인을 입증하지는 않아요, GPT 7869586646). 원장용 whyAdmin 에 오개념 이름
      const lv2 = x.levels.map((L) => ltLvShort(L)).join(', ');
      out.push({ mod: k, mis: x.tag, title: `${LT_MODNAME[k]}: ${x.help.easy}`, why: `이 부분과 관련된 문항 ${x.n}개를 틀렸어요(${lv2} 문항). 다시 확인해 볼게요.`, whyAdmin: `'${x.tag}'로 볼 수 있는 오답 ${x.n}개(${lv2} 문항, ${x.items.join(', ')}). 상담 때 비슷한 문장으로 다시 확인해 보세요.`, todo: x.help.todo });
    });
    if (top.length) { if (out.length >= 3) break; continue; }
    m.groups.filter((g) => g.status === 'work').sort((x, y) => y.missBelow - x.missBelow).slice(0, k === ks[0] ? 2 : 1).forEach((g) => {
      out.push({ mod: k, title: `${LT_MODNAME[k]}: ${g.name}`, why: `${g.n}문항 중 ${g.ok}개 맞혔고, ${lv > 0 ? `자기 레벨(${ltLvShort(lv)}) 이하` : '초1'} 문항에서 ${g.missBelow}개를 틀렸어요.`, todo: g.todo || (k === 'read' ? LT_STUDY[g.key] : '') });
    });
    if (out.length >= 3) break;
  }
  if (!out.length) {
    const k = ks[0];
    if (k) out.push({ mod: k, title: `${LT_MODNAME[k]}: 한 단계 위 도전`, why: `자기 레벨 이하 문항은 모두 맞혔어요.`, todo: k === 'read' ? '한 단계 위 지문을 읽고 근거 문장을 표시해요.' : '한 단계 위 문항으로 넘어가요.' });
  }
  return out.slice(0, 3);
}

/* 레벨·반·교재 근거 (원장 화면) */
function reasons(a, mods) {
  const out = [];
  const ks = a.order.filter((k) => a.mods[k] && a.mods[k].level != null);
  if (a.overall) {
    const parts = ks.map((k) => `${LT_MODNAME[k]} ${a.mods[k].level}단계 × ${LT_WEIGHT[k]}`).join(' + ');
    const cls = LT_CLASSES.find((c) => a.overall.level >= c.min && a.overall.level <= c.max);
    out.push({ key: 'overall', text: `종합 ${a.overall.level}단계 = (${parts}) ÷ 가중치 합 = ${a.overall.value}${cls ? `. 반 기준 ${cls.min}~${cls.max}단계에 들어요` : ''}.` });
  }
  for (const k of ks) {
    const m = mods[k];
    const lv = a.mods[k].level;
    let t = '';
    if (k === 'voc') t = `구간마다 아는 비율을 더해 약 ${a.mods.voc.size.toLocaleString()}개로 셈했어요.`;
    else if (m && m.rows.length) {
      const passed = m.rows.filter((r) => r.pass).map((r) => r.L);
      const top = passed.length ? Math.max(...passed) : null;
      const above = m.rows.filter((r) => !r.pass && top != null && r.L > top).sort((x, y) => x.L - y.L)[0];
      const cf = m.rows.filter((r) => r.form === 'B');
      t = `${top != null ? `통과한 가장 높은 단계 ${top}단계` : '통과한 단계 없음'}${above ? `, ${above.L}단계는 ${above.n}문항 중 ${above.ok}개` : ''}${cf.length ? ` (확인 문항 ${cf.map((r) => `${r.L}단계 ${r.ok}/${r.n}`).join(', ')} 포함)` : ''}. 본 문항 ${m.n}개 전체로 셈한 값 ${m.theta != null ? m.theta.toFixed(1) : '-'}${m.theta != null && top != null && Math.round(m.theta) > top ? `(통과 단계를 넘지 않게 ${top})` : ''} → ${lv}단계.`;
    }
    const b = a.books && a.books[k];
    if (b) t += ` 교재 '${b.name}'(${b.from}~${b.to}단계).`;
    if (t) out.push({ key: k, text: `${LT_MODNAME[k]}: ${t}` });
  }
  return out;
}

/* 오개념 (초 심층, mis.js): 고른 오답 보기마다 붙인 이름을 세요. 자기 레벨+1 단계까지 문항만 (그 위는 아직 배울 것이라 오개념으로 보지 않아요) */
function misOf(items, lv) {
  const g = {};
  items.forEach((x) => {
    if (!x.mis || x.L > Math.max(lv, 1) + 1) return;
    const r = g[x.mis] || (g[x.mis] = { tag: x.mis, n: 0, levels: [], items: [] });
    r.n++;
    if (!r.levels.includes(x.L)) r.levels.push(x.L);
    r.items.push(`${LT_LEVELS[x.L] ? LT_LEVELS[x.L].short : x.L}${x.form === 'B' ? '확인' : ''}-${x.i + 1}`);
  });
  return Object.values(g).map((r) => ({ ...r, levels: r.levels.sort((p, q) => p - q), help: LT_MIS_HELP[r.tag] || null })).sort((p, q) => q.n - p.n || p.levels[0] - q.levels[0]);
}
/* 풀이 시간 (초 심층): 맞힌 문항에 제한 시간의 80% 넘게 쓴 것, 25% 안에 틀린 것. 원인은 짐작하지 않고 횟수만 (GPT 7869586646) */
function timeOf(items) {
  const t = items.filter((x) => x.t != null && x.limit && x.pick !== -2 && x.pick !== -1);
  const r = (x) => x.t / (x.limit * 1000);
  const ok = t.filter((x) => x.ok);
  const no = t.filter((x) => !x.ok);
  const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + r(x), 0) / xs.length) * 100) : null);
  const slowOk = ok.filter((x) => r(x) > 0.8).length;
  const fastNo = no.filter((x) => r(x) < 0.25).length;
  return { n: t.length, okAvg: avg(ok), noAvg: avg(no), slowOk, okN: ok.length, fastNo, noN: no.length, slow: slowOk >= 3 && slowOk >= ok.length * 0.3, rush: fastNo >= 3 && fastNo >= no.length * 0.4 };
}

export function ltDeep(a, res) {
  const R = res || {};
  const mods = {};
  const fits = [];
  const all = [];
  for (const k of LT_DEEP_MODS) {
    const steps = R[k] && R[k].steps;
    if (!steps || !steps.length || !a.mods[k]) continue;
    const items = itemsOf(k, steps);
    all.push(...items);
    const lv = a.mods[k].level;
    const m = { key: k, n: items.length, ok: items.filter((x) => x.ok).length, rows: byLevel(k, steps) };
    m.pct = pct(m.ok, m.n);
    const own = items.filter((x) => x.L <= Math.max(lv, 1));
    m.ownN = own.length;
    m.ownPct = pct(own.filter((x) => x.ok).length, own.length);
    m.time = timeOf(items);
    if (k !== 'voc') {
      m.mis = misOf(items, lv);
      m.groups = groupBy(items, lv, k === 'read' ? LT_SKILL_ORDER : null);
      const f = ltMlFit(k, steps);
      m.theta = f.theta;
      fits.push(f);
    }
    mods[k] = m;
  }
  return { mods, signals: signals(all, fits), rx: prescribe(a, mods), why: reasons(a, mods) };
}

/* 같은 학년 대비 (원장 화면): 학원에서 같은 학년으로 본 결과 요약(summary)들과 견줘요. 10명 미만이면 쓰지 않아요 */
export function ltPeer(a, peers) {
  const list = (peers || []).filter((p) => p && p.overall && p.overall.level != null);
  if (list.length < 10 || !a.overall) return null;
  const rank = (mine, vals) => {
    const below = vals.filter((v) => v < mine).length;
    const same = vals.filter((v) => v === mine).length;
    return Math.round(((below + same / 2) / vals.length) * 100);
  };
  const mods = {};
  for (const k of a.order) {
    if (!a.mods[k] || a.mods[k].level == null) continue;
    const vals = list.map((p) => (p.mods ? p.mods[k] : null)).filter((v) => v != null);
    if (vals.length >= 10) mods[k] = { n: vals.length, pct: rank(a.mods[k].level, vals) };
  }
  return { n: list.length, pct: rank(a.overall.level, list.map((p) => p.overall.level)), mods };
}

/* ---------- 그리기 ---------- */
const CHIP = { strong: '강점', ok: '안정', next: '다음 단계', work: '보완' };
function bars(groups) {
  return `<div class="rp-vbars rp-dbars">${groups.map((g) => `<div class="rp-vb"><span>${ltEsc(g.name)}</span><i><b style="width:${g.pct}%"></b></i><em class="num">${g.ok}/${g.n}</em><span class="rp-chip ${g.status}">${CHIP[g.status]}</span></div>`).join('')}</div>`;
}
function modTable(d, a) {
  const rows = LT_DEEP_MODS.filter((k) => d.mods[k]).map((k) => {
    const m = d.mods[k];
    return `<tr><td>${LT_MODNAME[k]}</td><td class="lv">${ltLvShort(a.mods[k].level)}</td><td class="num">${m.ok}/${m.n}</td><td class="num">${m.pct}%</td><td class="num">${m.ownPct != null ? `${m.ownPct}%` : '-'}</td></tr>`;
  }).join('');
  return `<table class="rp-gt rp-dt"><thead><tr><th>영역</th><th>레벨</th><th>맞힌 문항</th><th>정답률</th><th>자기 레벨 이하 문항</th></tr></thead><tbody>${rows}</tbody></table>`;
}
/* 학부모용 '왜 이 레벨인지' (7판 확인 문항이 있는 영역만, docs/RULES.md 2026-12-20 00:42)
   단계 찾기에서 통과한 가장 높은 단계와, 새 문항으로 다시 확인한 단계별 맞힌 수를 그대로 적어요 */
function levelWhy(d, a) {
  const lines = ['gram', 'read', 'listen'].filter((k) => d.mods[k] && d.mods[k].rows.some((r) => r.form === 'B')).map((k) => {
    const rows = d.mods[k].rows;
    const pa = rows.filter((r) => r.form !== 'B' && r.pass).map((r) => r.L);
    const cf = rows.filter((r) => r.form === 'B').slice().sort((x, y) => x.L - y.L);
    const path = pa.length ? `단계를 찾을 때 ${ltLvShort(Math.max(...pa))}까지 통과했고` : '단계를 찾을 때 통과한 단계가 없었고';
    const lv = a.mods[k].level;
    const allPass = rows.filter((r) => r.pass).map((r) => r.L);
    const hi = allPass.length ? Math.max(...allPass) : null;
    // 통과한 단계보다 낮게 정해지면 까닭을 한 문장 더 (한 묶음 통과는 운이 섞일 수 있어서 본 문항 전체로 정해요)
    const lower = hi != null && lv < hi ? ` ${ltLvShort(hi)} 묶음도 통과했지만, 본 문항 ${d.mods[k].n}개를 단계마다 맞힌 비율로 모두 따지면 ${ltLvShort(lv)}에 가장 가까워요.` : '';
    return `<li><b>${LT_MODNAME[k]} ${ltLvShort(lv)}</b> ${path}, 새 문항으로 다시 확인했을 때 ${cf.map((r) => `${ltLvShort(r.L)} ${r.n}문항 중 ${r.ok}개`).join(', ')}를 맞혔어요.${lower}</li>`;
  });
  if (!lines.length) return '';
  return `<h4>왜 이 레벨인지</h4><p class="rp-sub">한 단계에서 5문항 중 4개 이상 맞히면 그 단계를 통과한 것으로 봐요. 레벨은 단계 찾기와 다시 확인한 문항을 모두 넣어 정하고, 통과한 가장 높은 단계를 넘지 않아요.</p><ul class="rp-whyl">${lines.join('')}</ul>`;
}
// 학부모용 한 줄: 틀린 답에서 보인 점 (쉬운 말, 세 개까지)
function misLine(m) {
  const xs = (m.mis || []).filter((x) => x.help).slice(0, 3);
  return xs.length ? `<p class="rp-misl"><b>틀린 답에서 보인 점</b> ${xs.map((x) => `${ltEsc(x.help.easy)}${x.n > 1 ? ` (${x.n}문항)` : ''}`).join(', ')}</p>` : '';
}
// 원장용 표: 오개념, 횟수, 문항, 지도 방법
function misTable(k, m) {
  if (!m.mis || !m.mis.length) return '';
  return `<table class="rp-gt rp-dt lt-mis"><thead><tr><th>${LT_MODNAME[k]}: 틀린 답이 가리키는 것</th><th>문항</th><th>지도</th></tr></thead><tbody>${m.mis.map((x) => `<tr><td><b>${ltEsc(x.tag)}</b>${x.n > 1 ? ` <span class="rp-chip work">${x.n}번</span>` : ''}</td><td class="num">${x.items.join(', ')}</td><td>${x.help ? ltEsc(x.help.todo) : ''}</td></tr>`).join('')}</tbody></table>`;
}
function timeLine(k, m) {
  const t = m.time;
  if (!t || !t.n) return '';
  const notes = [];
  if (t.slow) notes.push(`맞힌 ${t.okN}문항 중 ${t.slowOk}개에 제한 시간의 80% 넘게 썼어요(시간 재고 풀기 연습을 권해요)`);
  if (t.rush) notes.push(`틀린 ${t.noN}문항 중 ${t.fastNo}개를 제한 시간의 25% 안에 골랐어요(근거를 확인하고 고르는 연습을 권해요)`);
  return `<li><b>${LT_MODNAME[k]}</b> 맞힌 문항 평균 제한의 ${t.okAvg ?? '-'}%, 틀린 문항 ${t.noAvg ?? '-'}%${notes.length ? `. ${notes.join('. ')}.` : '.'}</li>`;
}
function rxList(d, admin) {
  return `<ol class="rp-rx">${d.rx.map((r) => `<li><b>${ltEsc(r.title)}</b><span>${ltEsc(admin && r.whyAdmin ? r.whyAdmin : r.why)}</span>${r.todo ? `<span class="todo">${ltEsc(r.todo)}</span>` : ''}</li>`).join('')}</ol>`;
}

// 학부모 결과지 한 장
export function ltDeepReportHTML(d, a) {
  if (!d || !Object.keys(d.mods).length) return '';
  const parts = [];
  if (d.mods.gram) parts.push(`<h4>문법 항목별</h4>${bars(d.mods.gram.groups)}${misLine(d.mods.gram)}`);
  if (d.mods.read) parts.push(`<h4>리딩 유형별</h4>${bars(d.mods.read.groups)}${misLine(d.mods.read)}`);
  if (d.mods.listen) parts.push(`<h4>듣기 유형별</h4>${bars(d.mods.listen.groups)}${misLine(d.mods.listen)}`);
  const why = levelWhy(d, a);
  const head = `<h3>세밀하게 보면</h3>
    <p class="rp-sub">푼 문항을 영역과 항목별로 나눴어요. '자기 레벨 이하 문항'은 학생 레벨까지의 단계에서 나온 문항이에요. 여기서 틀린 항목이 먼저 다질 곳이에요.</p>
    ${modTable(d, a)}`;
  // 7판(확인 문항이 있는 결과)은 결과지 한 장에 다 들어가지 않아서 '왜 이 레벨인지, 먼저 할 일'을 다음 장으로 나눠요. 6판까지는 한 장 그대로
  if (why) {
    return `<section class="rp-sec rp-deep">
    ${head}
    ${parts.join('')}
  </section><!--rp-split--><section class="rp-sec rp-deep">
    <h3>레벨을 정한 근거와 먼저 할 일</h3>
    ${why}
    <h4>먼저 할 일</h4>
    ${rxList(d)}
  </section>`;
  }
  return `<section class="rp-sec rp-deep">
    ${head}
    ${parts.join('')}
    <h4>먼저 할 일</h4>
    ${rxList(d)}
  </section>`;
}

// 원장 화면
export function ltDeepAdminHTML(d, a, peer) {
  if (!d || !Object.keys(d.mods).length) return '<p class="rp-sub">심층 분석할 영역이 없어요.</p>';
  const s = d.signals;
  const sig = s.flags.length
    ? `<ul class="lt-flags">${s.flags.map((f) => `<li>${ltEsc(f.text)}</li>`).join('')}</ul>${s.retest ? '<p class="lt-note">이 결과로 반을 정하기 전에 상담 때 몇 문항을 다시 물어보거나, 다른 날 다시 보는 것을 권해요. 짧은 시험이라 확정이 아니라 다시 볼 신호예요.</p>' : ''}`
    : '<p class="lt-note">눈에 띄는 응답 신호가 없어요.</p>';
  const lvRows = LT_DEEP_MODS.filter((k) => d.mods[k]).map((k) => {
    const m = d.mods[k];
    const step = (r) => `<span class="lt-step ${r.pass ? 'ok' : 'no'}">${k === 'voc' ? `${LT_VBANDS[r.L - 1].from.toLocaleString()}~${LT_VBANDS[r.L - 1].to.toLocaleString()}번째` : LT_LEVELS[r.L].short} ${r.ok}/${r.n}</span>`;
    const cf = m.rows.filter((r) => r.form === 'B');
    return `<tr><td>${LT_MODNAME[k]}</td><td>${m.rows.filter((r) => r.form !== 'B').map(step).join(' → ')}${cf.length ? ` <span class="lt-conf">확인 문항</span> ${cf.map(step).join(' ')}` : ''}</td></tr>`;
  }).join('');
  const peerHTML = peer
    ? `<p class="lt-peer">학원에서 같은 학년으로 본 ${peer.n}명 가운데 종합 레벨이 <b>${peer.pct}%</b> 지점이에요(0% 가장 낮음, 100% 가장 높음).${Object.keys(peer.mods).length ? ` ${Object.entries(peer.mods).map(([k, v]) => `${LT_MODNAME[k]} ${v.pct}%`).join(', ')}.` : ''}</p>`
    : '<p class="lt-note">학원에서 같은 학년으로 5판(12/19) 이후 본 기록이 10명 이상 쌓이면 같은 학년 대비 위치를 보여 드려요. 이 결과가 5판 전이면 보여 드리지 않아요.</p>';
  return `<div class="lt-deep">
    <h3>응답 신호</h3>${sig}
    <p class="lt-note">빠른 응답 ${s.fast}/${s.timed}개, 잘 모르겠어요 ${s.idk}개, 시간 초과 ${s.over}개${s.lz != null ? `, 어긋남 지수 ${s.lz}(0 근처가 보통, -2 아래면 어긋남)` : ''}.</p>
    <h3>영역별 정답</h3>${modTable(d, a)}
    <h3>단계를 지나온 길</h3><table class="rp-gt rp-dt"><tbody>${lvRows}</tbody></table>
    ${d.mods.gram ? `<h3>문법 항목별</h3>${bars(d.mods.gram.groups)}` : ''}
    ${d.mods.read ? `<h3>리딩 유형별</h3>${bars(d.mods.read.groups)}` : ''}
    ${d.mods.listen ? `<h3>듣기 유형별</h3>${bars(d.mods.listen.groups)}` : ''}
    <h3>틀린 답이 가리키는 것 (오개념)</h3>
    <p class="lt-note">고른 오답 보기마다 붙인 이름을 셌어요. 자기 레벨보다 두 단계 이상 위 문항은 아직 배울 것이라 빼요. 문항은 '단계-번호'예요.${Object.values(d.mods).some((m) => m.rows && m.rows.some((r) => r.form === 'B')) ? " 확인 문항은 '단계확인-번호'예요." : ''}</p>
    ${['gram', 'read', 'listen'].filter((k) => d.mods[k]).map((k) => misTable(k, d.mods[k])).join('') || '<p class="lt-note">자기 레벨 근처에서 틀린 문항이 없어요.</p>'}
    <h3>풀이 시간</h3><ul class="lt-why">${LT_DEEP_MODS.filter((k) => d.mods[k]).map((k) => timeLine(k, d.mods[k])).join('')}</ul>
    <h3>레벨, 반, 교재 근거</h3><ul class="lt-why">${d.why.map((w) => `<li>${ltEsc(w.text)}</li>`).join('')}</ul>
    <h3>같은 학년 대비</h3>${peerHTML}
    <h3>먼저 할 일</h3>${rxList(d, true)}
  </div>`;
}
