import { parentReady, parentFacts, familyContact } from './parent.js';
import { downloadWeek, downloadLinks } from './weekly.js';
// 학습 보고서 인쇄 화면 (/report#c=반&p=w|m&d=YYYY-MM-DD&u=all|학생번호): 학생마다 A4 한 장 (주간, 월간)
// 선생님 계정으로만 열려요. 'PDF로 저장'으로 인쇄 창을 열어 PDF로 저장하고, 부모님께 카카오톡으로 보내요
// 영역마다 칸 하나: 단어(아이비 보카마스터), 강의(리딩, 구문, 문법 강의), 듣기(아이비 리스닝), 문법(아이비 그래머), 시험.
// 기록이 없는 영역은 빼요. 영역이 늘면 AREAS 와 칸 하나를 더하고 서버(src/api_report.js)에 기록을 더하면 돼요
import { html, render, useState, useEffect, useRef, api, copyText, Toasts } from '../ui.js';
import { loadVocaCtx, dayOfDate, vocaDate } from '../voca/app.js';
import { vocaPeriod } from '../voca/report.js';
import { shelfOf, lecKindTag } from '../shelf.js';
import { levelOf, eventsFromMarks } from '../grammar/levels.js';
import { noteDraft, lvShort, ltChange, LT_AREAS, mdOf, planBooks, REPORT_NOTE_LIMIT, dictHwLines } from './draft.js';

// 영역 (달력 점과 칸 색)
const AREAS = [
  ['voca', '단어'],
  ['lec', '강의'],
  ['listen', '듣기'],
  ['gram', '문법'],
  ['exam', '시험'],
];
const WEEK = '일월화수목금토';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymdTs = (t) => ymd(new Date(t * 1000));
const dLbl = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
const md = (t) => {
  const d = new Date(t * 1000);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const pct = (x) => (x == null ? '-' : `${Math.round(x * 100)}%`);
const rate = (ok, total) => (total ? ok / total : null);

function parseHash() {
  const q = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  return { cid: Number(q.get('c')) || 0, p: q.get('p') === 'm' ? 'm' : 'w', d: q.get('d') || '', u: q.get('u') || 'all' };
}
function setHash(h) {
  location.hash = `c=${h.cid}&p=${h.p}&d=${h.d}&u=${h.u}`;
}

// 기간: 주간은 월요일부터 일요일, 월간은 그 달 1일부터 말일
export function periodOf(p, dStr) {
  let d = dStr ? new Date(`${dStr}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (p === 'm') {
    const s = new Date(d.getFullYear(), d.getMonth(), 1);
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return withElapsed({ p, start: s, end: e, key: `m${s.getFullYear()}-${pad(s.getMonth() + 1)}`, label: `${s.getFullYear()}년 ${s.getMonth() + 1}월`, short: `${s.getMonth() + 1}월`, days: Math.round((e - s) / 86400000), title: '월간 학습 보고서' });
  }
  const dow = (d.getDay() + 6) % 7;
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
  const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7);
  const last = new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1);
  return withElapsed({ p, start: s, end: e, key: `w${ymd(s)}`, label: `${s.getFullYear()}년 ${dLbl(s)} ~ ${dLbl(last)}`, short: `${s.getMonth() + 1}월 ${Math.ceil(s.getDate() / 7)}주`, days: 7, title: '주간 학습 보고서' });
}
// 지금 진행 중인 기간이면 오늘까지 지난 날만 세요 (공부한 날 '10일 가운데')
function withElapsed(per) {
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const n = Math.round((today - per.start) / 86400000) + 1;
  return { ...per, elapsed: Math.max(0, Math.min(per.days, n)), today: ymd(today) };
}
const shift = (per, k) => (per.p === 'm' ? ymd(new Date(per.start.getFullYear(), per.start.getMonth() + k, 1)) : ymd(new Date(per.start.getFullYear(), per.start.getMonth(), per.start.getDate() + 7 * k)));

// 칭찬과 걱정을 색으로: 정답률, 공부한 날
const TONES = { great: '아주 좋아요', good: '좋아요', soso: '조금 더 힘내요', low: '살펴 주세요', none: '기록 없음' };
const toneRate = (r) => (r == null ? 'none' : r >= 0.9 ? 'great' : r >= 0.75 ? 'good' : r >= 0.55 ? 'soso' : 'low');
const toneDays = (n, per) => {
  if (!n) return 'low';
  const r = n / Math.max(1, per.elapsed || per.days);
  return r >= (per.p === 'm' ? 0.55 : 0.7) ? 'great' : r >= (per.p === 'm' ? 0.35 : 0.4) ? 'good' : 'soso';
};

// ------------------------------------------------------------ 문법 개념 (11/11): 이 기간에 푼 개념을 지금까지의 기록으로 단계를 매겨요
// 선생님 화면의 개념별 숙달도(grammar/levels.js)와 같은 기준이에요. 찍기 의심 문항은 맞힌 것으로 치지 않아요.
// 더 연습할 개념(취약, 연습 중), 다시 확인할 개념(맞혔지만 근거가 약함), 잘하는 개념(숙달, 완전 숙달). 한 문항만 푼 개념은 빼요
function gramConcepts(gr, uid, from, to) {
  const m = gr && gr.ev.get(uid);
  if (!m) return null;
  const rows = [];
  for (const [c, ev] of m) {
    if (!gr.cl[c] || !ev.some((e) => e.at >= from && e.at < to)) continue;
    const lv = levelOf(ev);
    if (!lv || lv.lv === 'few') continue;
    rows.push({ c, label: gr.cl[c][0], ...lv });
  }
  if (!rows.length) return null;
  return {
    n: rows.length,
    weak: rows.filter((r) => r.lv === 'weak' || r.lv === 'work').sort((a, b) => a.pct - b.pct || b.n - a.n),
    check: rows.filter((r) => r.lv === 'check').sort((a, b) => b.n - a.n),
    good: rows.filter((r) => r.lv === 'firm' || r.lv === 'ok').sort((a, b) => (b.lv === 'firm') - (a.lv === 'firm') || b.n - a.n),
  };
}

// 주간, 월간 평가 (11/11): 문법 평가 문제지, 단어 평가, 강의 문제로 만든 평가 시험(이름에 '주간 평가', '월간 평가')
const EVAL_NAME = { week: '주간 평가', month: '월간 평가' };
const examEval = (title) => (/월간 평가/.test(title || '') ? 'month' : /주간 평가/.test(title || '') ? 'week' : null);
// 평가 묶음 이름: 주간만, 월간만, 둘 다 (GPT PR607: 섞여 있을 때 합계를 '월간 평가'로 부르던 것)
const evalsName = (evals) => { const k = new Set(evals.map((e) => e.kind)); return k.has('month') && k.has('week') ? '주간·월간 평가' : k.has('month') ? '월간 평가' : '주간 평가'; };

// ------------------------------------------------------------ 학생 한 명의 기록 모으기
function studentData(st, rep, voca, per, gr) {
  const uid = st.id;
  const d0 = dayOfDate(per.start);
  const d1 = dayOfDate(new Date(per.end.getFullYear(), per.end.getMonth(), per.end.getDate() - 1));
  const vstu = voca ? voca.students.find((s) => s.sid === `u${uid}`) : null;
  const v = vstu ? vocaPeriod(voca, vstu, d0, d1) : null;
  const vocaAssigned = !!(voca?.lab && [...(voca.lab.sets || []), ...(voca.lab.ssets || [])].some((s) => s.on));
  const act = new Map();
  const mark = (dk, area) => {
    if (!act.has(dk)) act.set(dk, new Set());
    act.get(dk).add(area);
  };
  if (v) for (const d of v.days.keys()) mark(ymd(vocaDate(d)), 'voca');
  const g = (k) => (rep[k] || {})[uid] || [];
  const lecKind = (r) => {
    const sh = shelfOf({ options: { shelf: r.shelf || undefined }, source: r.source });
    return sh === 'syntax' ? '구문' : sh === 'grammar' ? '문법' : '리딩';
  };
  const watch = g('watch');
  for (const r of watch) mark(ymdTs(r.updated_at), 'lec');
  for (const k of ['quiz', 'hw', 'mock']) for (const r of g(k)) mark(ymdTs(r.at), 'lec');
  for (const r of g('listen')) mark(ymdTs(r.at), 'listen');
  for (const r of g('dict')) for (const day of r.days || [r.at]) mark(ymdTs(day), 'listen');
  for (const r of g('grammar')) mark(ymdTs(r.at), 'gram');
  for (const r of g('exam')) mark(ymdTs(r.at), 'exam');
  // 복습 퀴즈: 강의를 다 본 뒤 날을 두고 다시 푼 것 (강의 영역으로 세요)
  const review = g('review');
  for (const r of review) mark(ymdTs(r.at), 'lec');
  const rvsum = review.reduce((a, r) => ({ ok: a.ok + (r.score || 0), total: a.total + (r.total || 0) }), { ok: 0, total: 0 });
  // 끊어 읽기 연습: 강의를 다 본 뒤 문장을 덩어리로 끊어 뜻을 맞춘 것. ok 는 처음 풀 때 한 번에 맞힌 문장 수 (강의 영역으로 세요)
  // 12/2 (0048, GPT #764): 그날 기록(chunkDays)이 있으면 그날·그 종류로 세고, 이 기간에 처음 푼 문장 가운데 한 번에 맞힌 수를 보여요.
  //   그날 기록이 없는 예전 줄(0048 전 저장)만 예전처럼 마지막 저장 시각과 누적 수로 봐요
  const cdays = g('chunkDays');
  const withDays = new Set(cdays.map((r) => r.lecture_id));
  const legacy = g('chunk').filter((r) => !withDays.has(r.lecture_id));
  for (const r of cdays) mark(ymdTs(r.at), 'lec');
  for (const r of legacy) mark(ymdTs(r.at), 'lec');
  const daySum = (kind) => cdays.filter((r) => (r.kind || '') === kind).reduce((a, r) => ({ ok: a.ok + (r.first || 0), total: a.total + (r.fresh || 0) }), { ok: 0, total: 0 });
  const plus = (a, b) => ({ ok: a.ok + b.ok, total: a.total + b.total });
  const cksum = plus(daySum(''), legacy.reduce((a, r) => ({ ok: a.ok + (r.first_clean || 0), total: a.total + (r.total || 0) }), { ok: 0, total: 0 }));
  // 본문 빈칸 쓰기와 영작 배열 (0033, 0034): 처음 풀 때 다 맞힌 문장 수
  const czsum = plus(daySum('cz'), legacy.reduce((a, r) => ({ ok: a.ok + (r.cz_first || 0), total: a.total + (r.cz_total || 0) }), { ok: 0, total: 0 }));
  const odsum = plus(daySum('ord'), legacy.reduce((a, r) => ({ ok: a.ok + (r.ord_first || 0), total: a.total + (r.ord_total || 0) }), { ok: 0, total: 0 }));
  // 뜻 맞추기를 한 강의 (보고서의 '강의 N개')
  const chunk = [...new Set([...cdays.filter((r) => !r.kind && r.fresh > 0).map((r) => r.lecture_id), ...legacy.filter((r) => r.total > 0).map((r) => r.lecture_id)])];
  // 강의: 이 기간 과제(마감), 본 강의, 확인 문제와 숙제 점수
  const asg = g('asg').map((r) => ({ ...r, kind: lecKind(r) }));
  // 모의고사·부교재 강의는 [풀이]·[내신] 꼬리표 (11/30, 서버가 lkind 로 보내요)
  const lecName = (r) => { const t = lecKindTag({ options: { shelf: r.shelf || undefined, kind: r.lkind || undefined }, source: r.source }); return `${t ? `[${t}] ` : ''}${r.source || r.title}`; };
  const scores = {};
  for (const k of ['quiz', 'hw', 'mock']) for (const r of g(k)) {
    const x = scores[r.lecture_id] || (scores[r.lecture_id] = {});
    x[k] = r;
  }
  const lecs = new Map();
  for (const r of asg) lecs.set(r.lecture_id, { id: r.lecture_id, name: lecName(r), sub: r.source ? r.title : '', kind: r.kind, due: r.due_at, percent: r.progress_unknown ? null : (r.percent || 0), done: r.done, hw: r.hw, asg: true, watched: !!r.completed_at, needHw: r.hv != null && !r.hw });
  for (const r of watch) if (!lecs.has(r.lecture_id)) lecs.set(r.lecture_id, { id: r.lecture_id, name: lecName(r), sub: r.source ? r.title : '', kind: lecKind(r), percent: r.percent || 0, done: !!r.completed_at, asg: false });
  for (const [id, x] of Object.entries(scores)) {
    const r = x.quiz || x.hw || x.mock;
    if (!lecs.has(Number(id))) lecs.set(Number(id), { id: Number(id), name: lecName(r), sub: r.source ? r.title : '', kind: lecKind(r), percent: null, done: null, asg: false });
  }
  const lecList = [...lecs.values()].map((l) => ({ ...l, sc: scores[l.id] || {} }));
  const asgDone = asg.filter((r) => r.done).length;
  const listen = g('listen');
  const lsum = listenSummary(listen);
  const gram = g('grammar');
  const gsum = gram.reduce((a, r) => ({ ok: a.ok + (r.score || 0), total: a.total + (r.total || 0) }), { ok: 0, total: 0 });
  const exam = g('exam');
  const esum = exam.reduce((a, r) => ({ ok: a.ok + (r.score || 0), total: a.total + (r.total || 0) }), { ok: 0, total: 0 });
  const dates = [...act.keys()].filter((dk) => dk >= ymd(per.start) && dk < ymd(per.end));
  const vtest = v ? { ok: v.app.ok + v.paper.ok, total: v.app.total + v.paper.total } : { ok: 0, total: 0 };
  // 평가: 영역마다 한 줄 (문법, 단어, 독해)
  const evals = [
    ...gram.filter((r) => r.eval && r.total).map((r) => ({ area: '문법', kind: r.eval, name: r.title, at: r.at, ok: r.score || 0, total: r.total })),
    ...(v ? v.tests.filter((t) => t.eval && t.total).map((t) => ({ area: '단어', kind: t.eval, name: t.name, at: Math.floor(vocaDate(t.day).getTime() / 1000), ok: t.ok, total: t.total })) : []),
    ...exam.filter((r) => examEval(r.title) && r.total).map((r) => ({ area: '독해', kind: examEval(r.title), name: r.title, at: r.at, ok: r.score || 0, total: r.total })),
  ].sort((a, b) => a.at - b.at);
  const evsum = evals.reduce((a, r) => ({ ok: a.ok + r.ok, total: a.total + r.total }), { ok: 0, total: 0 });
  return {
    st, v, act, studyDays: dates.length, asg, asgDone, lecList, listen, lsum, dict: g('dict'), dhw: dictHwLines(g('dict')), gram, gsum, exam, esum, vtest, evals, evsum, review, rvsum, chunk, cksum, czsum, odsum,
    gcon: gramConcepts(gr, uid, Math.floor(per.start.getTime() / 1000), Math.floor(per.end.getTime() / 1000)),
    focus: rep.focus[uid] || 0, note: rep.notes[uid] || '',
    lt: ((rep.lt || {})[uid] || [])[0] || null, ltPrev: ((rep.lt || {})[uid] || [])[1] || null, plan: (rep.plans || {})[uid] || null,
    vocaAssigned, hasVoca: !!(v && (vocaAssigned || v.studyDays || v.tests.length)),
  };
}

// 보고 기간 안에서 같은 시험의 첫 제출과 가장 나중 회차의 재풀이를 짝지어요.
function listenSummary(rows) {
  const tests = new Map();
  let score = 0, total = 0, firstCount = 0;
  for (const r of rows) {
    if (!tests.has(r.test_id)) tests.set(r.test_id, { first: null, last: null });
    const test = tests.get(r.test_id);
    if (r.try_no === 1) {
      test.first = r;
      firstCount++;
      score += r.score;
      total += r.total;
    } else if (r.try_no > 1 && (!test.last || r.try_no > test.last.try_no)) {
      test.last = r;
    }
  }
  const retries = [...tests.values()].filter((t) => t.last).sort((a, b) => b.last.at - a.last.at);
  const summary = total > 0 ? `첫 풀이 ${score}/${total}점 (${pct(rate(score, total))})`
    : !firstCount && retries.length ? '이번 기간은 재풀이만' : '';
  return { score, total, firstCount, summary, retries };
}

function listenComparison({ first, last }) {
  const start = first ? `첫 풀이 ${first.score}/${first.total}점` : '이번 기간은 재풀이만';
  return `${last.title} · ${start}, 마지막 재풀이 ${last.score}/${last.total}점`;
}

// 요약 칸 (많아야 4개): 공부한 날, 단어, 강의, 듣기, 문법, 시험 가운데 기록이 있는 것
function tilesOf(x, per) {
  const cutoff = per.elapsed && per.elapsed < per.days ? ` (${per.today} 기준)` : '';
  const t = [{ k: '공부한 날', v: `${x.studyDays}일`, sub: `${per.elapsed || per.days}일 가운데${cutoff}`, tone: toneDays(x.studyDays, per) }];
  if (x.evsum.total) t.push({ k: evalsName(x.evals), v: pct(rate(x.evsum.ok, x.evsum.total)), sub: `${x.evsum.total}문제 가운데 ${x.evsum.ok}개 맞힘`, tone: toneRate(rate(x.evsum.ok, x.evsum.total)) });
  if (x.v && x.vtest.total) t.push({ k: '단어 시험 정답률', v: pct(rate(x.vtest.ok, x.vtest.total)), sub: `${x.vtest.total}문제 가운데 ${x.vtest.ok}개 맞힘`, tone: toneRate(rate(x.vtest.ok, x.vtest.total)) });
  else if (x.hasVoca) t.push({ k: '새로 익힌 단어', v: `${x.v.news}개`, sub: x.vocaAssigned ? `지금까지 배운 단어 ${x.v.learned}개` : '', tone: x.v.news ? 'good' : 'soso' });
  if (x.asg.length) t.push({ k: '강의 숙제', v: `${x.asgDone}/${x.asg.length}`, sub: x.asgDone === x.asg.length ? '모두 끝냈어요' : `${x.asg.length - x.asgDone}개 남았어요`, tone: toneRate(rate(x.asgDone, x.asg.length)) });
  if (x.lsum.total) t.push({ k: '듣기 첫 풀이', v: pct(rate(x.lsum.score, x.lsum.total)), sub: `${x.lsum.firstCount}개 시험 · ${x.lsum.score}/${x.lsum.total}점`, tone: toneRate(rate(x.lsum.score, x.lsum.total)) });
  else if (x.lsum.summary) t.push({ k: '듣기', v: '재풀이만', sub: `이번 기간 ${x.lsum.retries.length}개 시험`, tone: '' });
  if (x.gsum.total) t.push({ k: '문법 정답률', v: pct(rate(x.gsum.ok, x.gsum.total)), sub: `문제지 ${x.gram.length}개`, tone: toneRate(rate(x.gsum.ok, x.gsum.total)) });
  if (x.esum.total) t.push({ k: '시험 평균', v: pct(rate(x.esum.ok, x.esum.total)), sub: `${x.exam.length}번 봤어요`, tone: toneRate(rate(x.esum.ok, x.esum.total)) });
  return t.slice(0, 4);
}

// ------------------------------------------------------------ 그림 조각
const Bar = ({ r, tone }) => html`<span class=${`rp-bar ${tone || toneRate(r)}`}><i style=${`width:${Math.max(0, Math.min(100, Math.round((r || 0) * 100)))}%`}></i></span>`;
const Dots = ({ set }) => html`<span class="rp-dots">${AREAS.filter(([k]) => set && set.has(k)).map(([k, t]) => html`<i class=${`a-${k}`} title=${t}></i>`)}</span>`;

function Calendar({ x, per }) {
  if (per.p === 'w') {
    const days = Array.from({ length: 7 }, (_, i) => new Date(per.start.getFullYear(), per.start.getMonth(), per.start.getDate() + i));
    return html`<div class="rp-week">${days.map((d) => {
      const set = x.act.get(ymd(d));
      const later = ymd(d) > per.today;
      return html`<div class=${`rp-day ${set ? 'on' : ''} ${later ? 'later' : ''}`}><div class="rp-dh"><b>${WEEK[d.getDay()]}</b><span>${d.getMonth() + 1}/${d.getDate()}</span></div>
        <div class="rp-tags">${set ? AREAS.filter(([k]) => set.has(k)).map(([k, t]) => html`<span class=${`rp-tag a-${k}`}>${t}</span>`) : html`<span class="rp-rest">${later ? '' : '쉼'}</span>`}</div></div>`;
    })}</div>`;
  }
  const first = per.start;
  const lead = (first.getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let i = 0; i < per.days; i++) cells.push(new Date(first.getFullYear(), first.getMonth(), i + 1));
  while (cells.length % 7) cells.push(null);
  return html`<div class="rp-month">
    ${['월', '화', '수', '목', '금', '토', '일'].map((w) => html`<div class="rp-mh">${w}</div>`)}
    ${cells.map((d) => {
      if (!d) return html`<div class="rp-mc off"></div>`;
      const set = x.act.get(ymd(d));
      return html`<div class=${`rp-mc ${set ? 'on' : ''} ${ymd(d) > per.today ? 'later' : ''}`}><span class="n">${d.getDate()}</span><${Dots} set=${set} /></div>`;
    })}
  </div>`;
}

// ------------------------------------------------------------ 영역 칸
// dense (0, 1, 2): 한 장에 넘치면 줄 수를 줄여요 (App 의 fit 이 재서 올려요)
const cut = (dense, a, b, c) => [a, b, c][dense || 0];

function VocaCard({ x, per, dense }) {
  const v = x.v;
  if (!v) return null;
  const tests = v.tests.slice(-(per.p === 'm' ? cut(dense, 4, 3, 3) : cut(dense, 6, 4, 3)));
  return html`<section class="rp-card a-voca-c">
    <h3><i class="a-voca"></i>단어 <small>아이비 보카마스터</small></h3>
    <div class="rp-nums">
      <div><b>${v.studyDays}일</b><span>단어 공부한 날</span></div>
      <div><b>${v.news}개</b><span>새로 익힌 단어</span></div>
      ${x.vocaAssigned && html`<div><b>${v.learned}개</b><span>지금까지 배운 단어${v.known ? `, 그중 오래 기억 ${v.known}개` : ''}</span></div>`}
      <div><b>${pct(v.firstRate)}</b><span>처음 물었을 때 맞힌 비율</span></div>
    </div>
    ${tests.length > 0 ? html`<table class="rp-t"><thead><tr><th>날짜</th><th>시험</th><th class="num">맞힘</th><th class="w">정답률</th></tr></thead>
      <tbody>${tests.map((t) => html`<tr><td class="d">${`${vocaDate(t.day).getMonth() + 1}/${vocaDate(t.day).getDate()}`}</td><td class="nm"><span class=${`rp-kind ${t.kind}`}>${t.kind === 'paper' ? '종이' : '앱'}</span>${t.name}</td>
        <td class="num">${t.ok}/${t.total}</td><td class="w"><${Bar} r=${rate(t.ok, t.total)} /><span class="p">${pct(rate(t.ok, t.total))}</span></td></tr>`)}</tbody></table>`
      : html`<p class="rp-none">${v.studyDays ? '이 기간에 본 단어 시험은 없어요.' : '이 기간에는 단어 공부 기록이 없어요.'}</p>`}
    ${v.miss.length > 0 && html`<div class="rp-miss"><span class="lb">이 기간에 틀린 단어</span>${v.miss.slice(0, per.p === 'm' ? cut(dense, 8, 5, 4) : cut(dense, 10, 6, 4)).map((m) => html`<span class="w"><b>${m.en}</b>${m.ko ? html`<em>${m.ko}</em>` : ''}${m.n > 1 ? html`<i>${m.n}번</i>` : ''}</span>`)}</div>`}
  </section>`;
}

function LectureCard({ x, per, dense }) {
  const subs = html`${x.rvsum.total > 0 && html`<p class="rp-sub">복습 퀴즈(며칠 뒤 다시 풀기): ${x.review.length}번, ${x.rvsum.total}문제 가운데 ${x.rvsum.ok}개 맞힘 (${pct(rate(x.rvsum.ok, x.rvsum.total))})</p>`}
    ${x.cksum.total > 0 && html`<p class="rp-sub">끊어 읽기 연습(덩어리마다 뜻 맞추기): 강의 ${x.chunk.length}개, ${x.cksum.total}문장 가운데 ${x.cksum.ok}문장을 처음에 한 번에 맞힘 (${pct(rate(x.cksum.ok, x.cksum.total))})</p>`}
    ${(x.czsum.total > 0 || x.odsum.total > 0) && html`<p class="rp-sub">${[x.czsum.total ? `본문 빈칸 쓰기: ${x.czsum.total}문장 가운데 ${x.czsum.ok}문장을 처음에 다 맞힘` : '', x.odsum.total ? `영작 배열: ${x.odsum.total}문장 가운데 ${x.odsum.ok}문장을 처음에 맞힘` : ''].filter(Boolean).join(', ')}</p>`}`;
  if (!x.lecList.length) {
    // 이 기간에 새로 본 강의는 없어도 복습 퀴즈나 끊어 읽기 연습을 했으면 그것만 보여요
    if (!x.rvsum.total && !x.cksum.total && !x.czsum.total && !x.odsum.total) return null;
    return html`<section class="rp-card a-lec-c"><h3><i class="a-lec"></i>강의 <small>복습</small></h3>${subs}</section>`;
  }
  const list = [...x.lecList].sort((a, b) => (b.asg - a.asg) || ((a.due || 0) - (b.due || 0))).slice(0, per.p === 'm' ? cut(dense, 6, 5, 4) : cut(dense, 7, 5, 4));
  const kinds = [...new Set(x.lecList.map((l) => l.kind))].join(', ');
  return html`<section class="rp-card a-lec-c">
    <h3><i class="a-lec"></i>강의 <small>${kinds}</small>${x.asg.length > 0 && html`<span class="rp-h-r">숙제 ${x.asgDone}/${x.asg.length} 끝냄</span>`}</h3>
    <table class="rp-t"><thead><tr><th>강의</th><th class="w">본 정도</th><th>확인 문제, 숙제</th></tr></thead>
      <tbody>${list.map((l) => {
        const sc = [l.sc.quiz && `확인 ${l.sc.quiz.score}/${l.sc.quiz.total}`, l.sc.hw && `숙제 ${l.sc.hw.score}/${l.sc.hw.total}`, l.sc.mock && `모의 ${l.sc.mock.score}/${l.sc.mock.total}`].filter(Boolean).join(', ');
        return html`<tr><td class="nm"><span class="rp-kind lec">${l.kind}</span>${l.name}${l.asg && l.due ? html`<small class="due">마감 ${md(l.due)}</small>` : ''}</td>
          <td class="w">${l.percent == null ? html`<span class="faint">-</span>` : html`<${Bar} r=${l.watched || l.done ? 1 : (l.percent || 0) / 100} tone=${l.done ? 'great' : l.watched ? 'good' : l.percent >= 50 ? 'soso' : 'low'} /><span class="p">${l.done || l.watched ? '다 봄' : `${l.percent || 0}%`}</span>`}</td>
          <td class="sc">${sc}${l.asg && !l.done ? html`${sc ? ', ' : ''}<span class="warn">${l.watched && l.needHw ? '숙제 아직' : '아직 덜 봤어요'}</span>` : ''}</td></tr>`;
      })}</tbody></table>
    ${x.lecList.length > list.length && html`<p class="rp-more">이 밖에 강의 ${x.lecList.length - list.length}개를 더 봤어요.</p>`}
    ${subs}
  </section>`;
}

function ListenCard({ x, half, dense }) {
  if (!x.listen.length && !x.dict.length) return null;
  const list = x.listen.slice(-(half ? cut(dense, 4, 3, 3) : cut(dense, 6, 4, 3)));
  const retries = x.lsum.retries.slice(0, cut(dense, 3, 2, 1));
  return html`<section class="rp-card a-listen-c">
    <h3><i class="a-listen"></i>듣기 <small>아이비 리스닝</small>${x.lsum.summary && html`<span class="rp-h-r">${x.lsum.summary}</span>`}</h3>
    ${list.length > 0 && html`<table class="rp-t"><thead><tr><th>날짜</th><th>듣기 평가</th><th class="num">점수</th><th class="w">정답률</th></tr></thead>
      <tbody>${list.map((r) => html`<tr><td class="d">${md(r.at)}</td><td class="nm">${r.title}${r.try_no > 1 ? html`<small class="due">${r.try_no}번째</small>` : ''}</td><td class="num">${r.score}/${r.total}</td>
        <td class="w"><${Bar} r=${rate(r.score, r.total)} /><span class="p">${pct(rate(r.score, r.total))}</span></td></tr>`)}</tbody></table>`}
    ${retries.map((test) => html`<p class="rp-sub">${listenComparison(test)}</p>`)}
    ${x.lsum.retries.length > retries.length && html`<p class="rp-more">외 ${x.lsum.retries.length - retries.length}개 시험</p>`}
    ${x.dhw.slice(0, cut(dense, 4, 3, 2)).map((l) => html`<p class="rp-sub">${l}</p>`)}
    ${x.dhw.length > cut(dense, 4, 3, 2) && html`<p class="rp-more">받아쓰기 숙제 ${x.dhw.length - cut(dense, 4, 3, 2)}개 더</p>`}
    ${x.dict.length > 0 && html`<p class="rp-sub">받아쓰기: ${x.dict.map((d) => `${d.title.replace(/영어 듣기( 평가)?$/, '').trim()} ${d.periodProgress ? '기간 내 마지막 ' : ''}${d.done}/${d.total}`).slice(0, 3).join(', ')}${x.dict.length > 3 ? ` 외 ${x.dict.length - 3}개` : ''}</p>`}
  </section>`;
}

// 개념 이름 조각 (맞힌 수/푼 수, 지금까지 푼 것을 모두 세요). 많으면 앞의 몇 개만
const conChips = (rows, max) => html`${rows.slice(0, max).map((r) => html`<span class="w">${r.label}<i>${r.o}/${r.n}</i></span>`)}${rows.length > max ? html`<span class="more">외 ${rows.length - max}개</span>` : ''}`;

function GrammarCard({ x, half, dense }) {
  if (!x.gram.length) return null;
  const list = x.gram.slice(-(half ? cut(dense, 4, 3, 3) : cut(dense, 6, 4, 3)));
  const c = x.gcon;
  return html`<section class="rp-card a-gram-c">
    <h3><i class="a-gram"></i>문법 <small>아이비 그래머</small>${x.gsum.total > 0 && html`<span class="rp-h-r">정답률 ${pct(rate(x.gsum.ok, x.gsum.total))}</span>`}</h3>
    <table class="rp-t"><thead><tr><th>날짜</th><th>문제지</th><th class="num">맞힘</th><th class="w">정답률</th></tr></thead>
      <tbody>${list.map((r) => html`<tr><td class="d">${md(r.at)}</td><td class="nm">${r.eval ? html`<span class="rp-kind ev">평가</span>` : ''}${r.title}${r.tries > 1 && r.first_score != null && r.first_score !== r.score ? html`<small class="due">처음 ${r.first_score}개</small>` : ''}</td><td class="num">${r.score}/${r.total}</td>
        <td class="w"><${Bar} r=${rate(r.score, r.total)} /><span class="p">${pct(rate(r.score, r.total))}</span></td></tr>`)}</tbody></table>
    ${c && html`<div class="rp-con">
      ${c.weak.length > 0 && html`<div class="rp-con-r weak"><span class="lb">더 연습할 개념</span>${conChips(c.weak, half ? 3 : cut(dense, 5, 4, 3))}</div>`}
      ${c.check.length > 0 && html`<div class="rp-con-r check"><span class="lb">다시 확인할 개념</span>${conChips(c.check, half ? 2 : cut(dense, 4, 3, 2))}</div>`}
      ${c.good.length > 0 && html`<div class="rp-con-r good"><span class="lb">잘하는 개념</span>${conChips(c.good, half ? 3 : cut(dense, 5, 4, 3))}</div>`}
      ${dense === 2 ? '' : html`<p class="rp-con-n">개념 옆 숫자는 지금까지 맞힌 문항 수와 푼 문항 수예요.${c.check.length > 0 ? ' 다시 확인할 개념은 맞혔지만 문항이 적거나, 고르는 문제로만 맞혔거나, 너무 빨리 고른 답이 있어서 한 번 더 확인할 개념이에요.' : ''}</p>`}
    </div>`}
  </section>`;
}

// 주간, 월간 평가: 영역마다 한 줄
function EvalCard({ x }) {
  if (!x.evals.length) return null;
  const month = x.evals.some((e) => e.kind === 'month');
  return html`<section class="rp-card a-eval-c">
    <h3><i class="a-exam"></i>${month && x.evals.some((e) => e.kind === 'week') ? '평가' : month ? '월간 평가' : '주간 평가'} <small>숙제로 낸 단원에서 숙제와 다른 문제로 봤어요</small><span class="rp-h-r">모두 ${x.evsum.ok}/${x.evsum.total} (${pct(rate(x.evsum.ok, x.evsum.total))})</span></h3>
    <table class="rp-t"><thead><tr><th>날짜</th><th>평가</th><th class="num">점수</th><th class="w">정답률</th></tr></thead>
      <tbody>${x.evals.map((r) => html`<tr><td class="d">${md(r.at)}</td><td class="nm"><span class="rp-kind ev">${r.area}</span>${r.name}</td><td class="num">${r.ok}/${r.total}</td>
        <td class="w"><${Bar} r=${rate(r.ok, r.total)} /><span class="p">${pct(rate(r.ok, r.total))}</span></td></tr>`)}</tbody></table>
  </section>`;
}

function ExamCard({ x, half, dense }) {
  if (!x.exam.length) return null;
  return html`<section class="rp-card a-exam-c">
    <h3><i class="a-exam"></i>시험${x.esum.total > 0 && html`<span class="rp-h-r">평균 ${pct(rate(x.esum.ok, x.esum.total))}</span>`}</h3>
    <table class="rp-t"><thead><tr><th>날짜</th><th>시험</th><th class="num">점수</th><th class="w">정답률</th></tr></thead>
      <tbody>${x.exam.slice(-(half ? cut(dense, 4, 3, 3) : cut(dense, 5, 4, 3))).map((r) => html`<tr><td class="d">${md(r.at)}</td><td class="nm">${r.title}</td><td class="num">${r.score}/${r.total}</td>
        <td class="w"><${Bar} r=${rate(r.score, r.total)} /><span class="p">${pct(rate(r.score, r.total))}</span></td></tr>`)}</tbody></table>
  </section>`;
}

// 선생님 한마디: 화면에서는 적는 칸, 인쇄에는 글
// 한마디 저장기: 학생+기간마다 하나씩, 화면(Note) 밖에 둬요 (GPT PR607 r2: 학생을 바꿨다 돌아오면 새 Note 가 따로 저장해서 늦은 옛 저장이 최신 글을 덮던 것).
// 저장은 차례대로 하고, 끝날 때마다 최신 글이 남았는지 보고 이어서 저장해요. 돌아온 Note 는 저장 중·실패 상태를 그대로 이어받아요.
const savers = new Map();
function saverOf(uid, period, saved) {
  const k = `${uid}:${period}`;
  if (!savers.has(k)) savers.set(k, { last: saved, want: saved, running: false, state: '', subs: new Set() });
  return savers.get(k);
}
function saveNote(uid, period, v) {
  const sv = saverOf(uid, period, v);
  sv.want = v;
  const tell = (st) => { sv.state = st; for (const f of sv.subs) f(st); };
  if (sv.running) return; // 진행 중인 저장이 끝나면 최신 글을 이어서 저장해요
  sv.running = true;
  (async () => {
    try {
      while (sv.want !== sv.last) {
        const cur = sv.want;
        tell('저장하는 중');
        await api('/api/admin/report/note', { method: 'PUT', body: { user_id: uid, period, note: cur } });
        sv.last = cur;
      }
      tell('저장했어요');
    } catch (e) {
      tell('저장하지 못했어요');
    } finally {
      sv.running = false;
    }
  })();
}
// 인쇄는 작성 중인 글을 반영해요. 한도를 넘으면 마지막으로 적용한 한마디를 인쇄하고, 입력칸의 글은 줄일 수 있게 그대로 둬요.
function Note({ x, per, onSaved }) {
  const sv = saverOf(x.st.id, per.key, x.note);
  const [t, setT] = useState(x.note);
  const [state, setState] = useState(sv.state);
  useEffect(() => { sv.subs.add(setState); setState(sv.state); return () => sv.subs.delete(setState); }, [sv]);
  const area = useRef(null);
  const overLimit = t.trim().length > REPORT_NOTE_LIMIT;
  const printed = overLimit ? x.note : t;
  const limitId = `rp-note-limit-${x.st.id}`;
  const save = (v) => {
    if (v.trim().length > REPORT_NOTE_LIMIT) return;
    onSaved(x.st.id, v); // 화면과 인쇄는 지금 글로
    if (v === sv.want && !sv.running && sv.state !== '저장하지 못했어요') return;
    saveNote(x.st.id, per.key, v);
  };
  return html`<section class=${`rp-note ${printed.trim() ? '' : 'empty'}`}>
    <h3>선생님 한마디${!overLimit && state && html`<span class=${`rp-saved ${state === '저장하지 못했어요' ? 'bad' : ''}`}>${state}</span>`}${!overLimit && state === '저장하지 못했어요' && html`<button type="button" class="rp-draft screen" onClick=${() => saveNote(x.st.id, per.key, sv.want)}>다시 저장</button>`}${!t.trim() && html`<button type="button" class="rp-draft screen" title="이 보고서의 숫자(공부한 날, 숙제, 평가, 단어, 문법 개념)로 초안을 넣어요. 넣은 뒤 고쳐 써 주세요" onClick=${() => { const d = noteDraft(x, per); setT(d); save(d); if (area.current) area.current.focus(); }}>숫자로 초안 만들기</button>`}</h3>
    <textarea class="screen" ref=${area} value=${t} rows="3" aria-describedby=${limitId} aria-invalid=${overLimit ? 'true' : null} placeholder=${per.p==="m"?"이번 달 한 줄 · 다음 달 실천 한 줄 (학부모용은 300자까지)":"부모님께 드릴 말을 적어 주세요. 적은 말은 저장되고 보고서에 들어가요. 비워 두면 이 칸은 빠져요."} onInput=${(e) => setT(e.target.value)} onBlur=${(e) => save(e.currentTarget.value)}></textarea>
    <p id=${limitId} class=${`rp-saved screen ${overLimit ? 'bad' : ''}`} aria-live="polite">${overLimit ? '저장하려면 ' : '최대 '}${REPORT_NOTE_LIMIT.toLocaleString('ko-KR')}자${overLimit ? '로 줄여 주세요.' : ''}</p>
    <div class="print">${printed}</div>
  </section>`;
}

function assignedLevels(plan) {
  return LT_AREAS.flatMap(([key, name]) => {
    const level = plan.areas?.[key]?.lv;
    return level == null ? [] : [[name, lvShort(level)]];
  });
}

function Sheet({ x, per, cls, info, onNote, dense = 0 }) {
  const tiles = tilesOf(x, per);
  const empty = !x.studyDays && !x.lecList.length && !x.listen.length && !x.gram.length && !x.exam.length && !(x.v && x.v.tests.length) && !x.evals.length;
  return html`<article class=${`rp-sheet ${(x.note || '').trim() ? '' : 'no-note'}`} data-k=${`${x.st.id}-${per.key}`} data-dense=${dense}><div class="rp-inner">
    <header class="rp-head">
      <div class="rp-brand">${info.logo_url ? html`<img src=${info.logo_url} alt="" />` : html`<span class="rp-mark">${(info.academy_name || '').slice(0, 1)}</span>`}<span>${info.academy_name || ''}</span></div>
      <div class="rp-title">${per.title}</div>
    </header>
    <div class="rp-who"><b>${x.st.name}</b><span>${cls.name}${x.st.school ? `, ${x.st.school}` : ''}</span><span class="rp-when">${per.label}</span></div>
    ${x.lt && html`<div class="rp-level"><span class="k">영어 레벨 <small>(학년 수준)</small></span><b>종합 ${lvShort(x.lt.overall)}</b>
      ${LT_AREAS.filter(([k]) => x.lt.mods[k] != null).map(([k, t]) => html`<span class="m">${t} <b>${lvShort(x.lt.mods[k])}</b></span>`)}
      <span class="d">${mdOf(x.lt.at)} 레벨테스트${ltChange(x.lt, x.ltPrev) ? `, ${ltChange(x.lt, x.ltPrev)}` : ''}</span></div>`}
    ${!x.lt && x.plan && x.plan.overall != null && html`<div class="rp-level"><span class="k">영어 레벨 <small>(학년 수준, 선생님이 정함)</small></span><b>종합 ${lvShort(x.plan.overall)}</b>
      ${assignedLevels(x.plan).map(([name, level]) => html`<span class="m">${name} <b>${level}</b></span>`)}</div>`}
    ${planBooks(x.plan).length > 0 && html`<div class="rp-books"><span class="k">지금 교재</span>${planBooks(x.plan).map(([t, b]) => html`<span><i>${t}</i> ${b}</span>`)}</div>`}
    <div class="rp-tiles">${tiles.map((t) => html`<div class=${`rp-tile ${t.tone}`}><span class="k">${t.k}</span><b>${t.v}</b><span class="s">${t.sub}</span><span class="tone">${TONES[t.tone]}</span></div>`)}</div>
    <section class="rp-cal">
      <h3>이 기간에 공부한 날<span class="rp-legend">${AREAS.map(([k, t]) => html`<span><i class=${`a-${k}`}></i>${t}</span>`)}</span></h3>
      <${Calendar} x=${x} per=${per} />
    </section>
    ${empty ? html`<p class="rp-empty">이 기간에는 강의실 공부 기록이 없어요.</p>` : html`
      <div class="rp-grid">
        <${EvalCard} x=${x} />
        ${x.hasVoca && html`<${VocaCard} x=${x} per=${per} dense=${dense} />`}
        <${LectureCard} x=${x} per=${per} dense=${dense} />
        ${(() => {
          // 듣기, 문법, 시험이 둘 이상이면 나란히 놓아서 한 장에 들어가게 해요
          const small = [(x.listen.length || x.dict.length) && 'listen', x.gram.length && 'gram', x.exam.length && 'exam'].filter(Boolean);
          const half = small.length >= 2;
          const cards = { listen: html`<${ListenCard} x=${x} half=${half} dense=${dense} />`, gram: html`<${GrammarCard} x=${x} half=${half} dense=${dense} />`, exam: html`<${ExamCard} x=${x} half=${half} dense=${dense} />` };
          return half ? html`<div class="rp-pair">${small.map((k) => cards[k])}</div>` : small.map((k) => cards[k]);
        })()}
      </div>`}
    <${Note} x=${x} per=${per} onSaved=${onNote} />
    <footer class="rp-foot"><span>${info.academy_name || ''} ${cls.name}</span><span>${(() => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 발행`; })()}</span></footer>
  </div></article>`;
}

// 카톡으로 보낼 짧은 글
function kakaoText(x, per, info) {
  const lines = [`[${info.academy_name || ''}] ${x.st.name} ${per.p === 'm' ? `${per.short} 학습 보고서` : `${per.short} 주간 학습 보고서`}`];
  if (x.lt) lines.push(`영어 레벨: 종합 ${lvShort(x.lt.overall)} (${LT_AREAS.filter(([k]) => x.lt.mods[k] != null).map(([k, t]) => `${t} ${lvShort(x.lt.mods[k])}`).join(', ')}), ${mdOf(x.lt.at)} 레벨테스트${ltChange(x.lt, x.ltPrev) ? `. ${ltChange(x.lt, x.ltPrev)}` : ''}`);
  else if (x.plan?.overall != null) {
    const areas = assignedLevels(x.plan).map(([name, level]) => `${name} ${level}`);
    lines.push(`영어 레벨 (선생님이 정함): ${[`종합 ${lvShort(x.plan.overall)}`, ...areas].join(', ')}`);
  }
  if (planBooks(x.plan).length) lines.push(`지금 교재: ${planBooks(x.plan).map(([t, b]) => `${t} ${b}`).join(', ')}`);
  lines.push(`공부한 날: ${x.studyDays}일`);
  if (x.evsum.total) lines.push(`${evalsName(x.evals)}: ${x.evals.map((e) => `${e.area} ${e.ok}/${e.total}`).join(', ')} (${x.evals.length > 1 ? '모두 ' : ''}${pct(rate(x.evsum.ok, x.evsum.total))})`);
  if (x.hasVoca) {
    const learned = x.vocaAssigned ? `, 지금까지 외운 단어 ${x.v.known}개` : '';
    const tests = x.vtest.total ? `, 단어 시험 ${x.vtest.total}문제 가운데 ${x.vtest.ok}개 맞힘 (${pct(rate(x.vtest.ok, x.vtest.total))})` : '';
    lines.push(`단어: 새로 익힌 단어 ${x.v.news}개${learned}${tests}`);
  }
  if (x.asg.length) lines.push(`강의 숙제: ${x.asg.length}개 가운데 ${x.asgDone}개 끝냄`);
  if (x.rvsum.total) lines.push(`복습 퀴즈: ${x.review.length}번, 정답률 ${pct(rate(x.rvsum.ok, x.rvsum.total))}`);
  if (x.cksum.total) lines.push(`끊어 읽기 연습: 강의 ${x.chunk.length}개, 처음에 한 번에 맞힌 문장 ${pct(rate(x.cksum.ok, x.cksum.total))}`);
  if (x.lsum.summary) lines.push(`듣기: ${x.lsum.summary}`);
  for (const test of x.lsum.retries) lines.push(listenComparison(test));
  for (const l of x.dhw) lines.push(l);
  if (x.gsum.total) lines.push(`문법: 문제지 ${x.gram.length}개, 정답률 ${pct(rate(x.gsum.ok, x.gsum.total))}`);
  const names = (rows) => rows.slice(0, 3).map((r) => `'${r.label}'`).join(', ');
  if (x.gcon && x.gcon.weak.length) lines.push(`문법에서 더 연습할 개념: ${names(x.gcon.weak)}${x.gcon.weak.length > 3 ? ` 외 ${x.gcon.weak.length - 3}개` : ''}`);
  if (x.gcon && x.gcon.good.length) lines.push(`문법에서 잘하는 개념: ${names(x.gcon.good)}${x.gcon.good.length > 3 ? ` 외 ${x.gcon.good.length - 3}개` : ''}`);
  if (x.esum.total) lines.push(`시험: ${x.exam.length}번, 평균 ${pct(rate(x.esum.ok, x.esum.total))}`);
  if (x.note) lines.push('', x.note);
  return lines.join('\n');
}

const EXTRA_LABELS = { voca: '단어 기록', gr: '문법 개념별 기록' };

async function loadReportExtras(cid, per, keys = Object.keys(EXTRA_LABELS)) {
  const read = {
    voca: () => loadVocaCtx(cid, { reportDays: { from: dayOfDate(per.start), to: dayOfDate(per.end) - 1 } }),
    gr: async () => {
      const gm = await api(`/api/admin/gr/asg/marks?class_id=${cid}&cs=1`);
      const to = Math.floor(per.end.getTime() / 1000);
      return gm?.qs ? { ev: eventsFromMarks(gm.marks, gm.qs, to), cl: gm.cl || {} } : null;
    },
  };
  const results = await Promise.allSettled(keys.map((key) => read[key]()));
  return Object.fromEntries(keys.map((key, i) => [key, results[i]]));
}

function Family({ x, per, route, leave, contact }) {
  const ref=useRef(null);
  const [ready,setReady]=useState(false);
  const facts=parentFacts(x);
  const any=facts.rows.some(([,v])=>v!=null);
  const matches=()=>location.hash===route;
  const fits=()=>{
    const el=ref.current;
    if(!el?.isConnected||!matches()||document.fonts.status!=='loaded')return false;
    // 인쇄 크기로 먼저 재고 화면의 미리보기만 줄입니다.
    const paper=el.parentElement;
    paper.style.zoom='';
    const ok=el.scrollHeight<=Math.ceil(297*96/25.4)&&el.scrollWidth<=el.clientWidth+1;
    const room=Math.max(1,document.documentElement.clientWidth-16);
    if(el.offsetWidth>room)paper.style.zoom=String(room/el.offsetWidth);
    return ok;
  };
  useEffect(()=>{
    let active=true;
    const measure=()=>{if(active)setReady(fits());};
    const guard=()=>{if(ref.current)ref.current.classList.toggle('family-block',!fits());};
    document.fonts.ready.then(measure);
    window.addEventListener('beforeprint',guard);
    window.addEventListener('resize',measure);
    return ()=>{active=false;window.removeEventListener('beforeprint',guard);window.removeEventListener('resize',measure);};
  },[route,x.note]);
  return html`<div>
    <div class="rb-bar"><div class="rb-in">
      <button class="rb-btn" onClick=${leave}>기본 보고서로</button>
      <button class="rb-btn pri" disabled=${!ready} onClick=${()=>fits()?window.print():setReady(false)}>학부모용 PDF 저장</button>
      ${!ready&&html`<span role="status">한 쪽에 맞는지 확인 중입니다. 계속 넘치면 기본 보고서에서 한마디를 줄여 주세요.</span>`}
    </div></div>
    <main id="paper"><article ref=${ref} class=${'rp-sheet family'+(ready?'':' family-block')}>
      <div class="rp-inner">
        <header><b>${contact.name}</b><h1>${x.st.name} · ${per.label} 학습 보고서</h1>
          <span>${per.today} 조회 · ${+per.end>Date.now()?'중간 집계':'월 마감 후 집계'}</span></header>
        <h2>한 달의 학습 기록</h2>
        ${any&&facts.rows.map(([label,value,hint])=>html`<div class="family-row"><strong>${label}</strong><b>${value??'—'}</b><span>${hint}</span></div>`)}
        ${any?html`<small>— 표시는 계산할 자료가 부족한 항목입니다.</small>`:html`<p>${x.studyDays||x.asg.length||x.evals.length||x.listen.length?'표시할 수 있는 월간 집계가 없습니다.':'이번 달 기록이 아직 없습니다.'}</p>`}
        ${facts.strength&&html`<div><h2>잘한 것</h2>${facts.strength}</div>`}
        ${facts.practice&&html`<div><h2>더 연습할 것</h2>${facts.practice}</div>`}
        ${x.note.trim()&&html`<div class="family-note"><h2>선생님 한마디</h2>${x.note.trim()}</div>`}
        ${contact.phone&&html`<footer>${contact.name} · 문의 ${contact.phone}</footer>`}
      </div>
    </article></main></div>`;
}

function App() {
  const [family,setFamily]=useState(null);
  const [h, setH] = useState(parseHash());
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState({});
  // 한 장에 넘치는 보고서는 줄 수를 줄여요 (학생과 기간마다 0, 1, 2)
  const [dense, setDense] = useState({});
  const paper = useRef(null);
  useEffect(() => {
    const on = () => {setFamily(null); setH(parseHash());};
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    if (!h.cid) {
      setErr('어느 반의 보고서인지 알 수 없어요. 반 → 보고서에서 다시 열어 주세요.');
      return;
    }
    setData(null);
    setErr('');
    const per = periodOf(h.p, h.d);
    const from = Math.floor(per.start.getTime() / 1000);
    const to = Math.floor(per.end.getTime() / 1000);
    let alive = true;
    Promise.all([
      api('/api/public/info'),
      api(`/api/admin/report?class_id=${h.cid}&from=${from}&to=${to}&period=${per.key}`),
      loadReportExtras(h.cid, per),
    ])
      .then(([info, rep, extras]) => alive && setData({ per, info, rep, extras }))
      .catch((e) => alive && setErr(e && (e.status === 401 || e.status === 403) ? '선생님 계정으로 로그인한 뒤 다시 열어 주세요.' : (e && e.message) || '보고서를 만들지 못했어요.'));
    return () => {
      alive = false;
    };
  }, [h.cid, h.p, h.d]);
  // 한 장에 넘치면 그 장만 조금 줄여서 A4 한 장에 넣어요 (80%까지). 그래도 넘치면 그 장의 줄 수를 줄여서 다시 재요 (dense).
  // 좁은 화면에서는 A4 를 줄여서 보여요 (인쇄는 그대로)
  useEffect(() => {
    const fit = () => {
      const el = paper.current;
      if (!el) return;
      el.style.zoom = '';
      const A4 = (297 * 96) / 25.4;
      const more = {};
      for (const sh of el.querySelectorAll('.rp-sheet')) {
        const inner = sh.querySelector('.rp-inner');
        if (!inner) continue;
        inner.style.zoom = '';
        // 한마디를 비워 두면 인쇄에서 빠지니까 빼고 재요
        const note = sh.classList.contains('no-note') ? sh.querySelector('.rp-note') : null;
        const h = sh.scrollHeight - (note ? note.offsetHeight + 14 : 0);
        if (h > A4 + 1) {
          const z = (A4 - 4) / h;
          const lv = Number(sh.dataset.dense) || 0;
          if (z < 0.8 && lv < 2) more[sh.dataset.k] = lv + 1;
          inner.style.zoom = String(Math.max(0.8, z));
        }
      }
      if (Object.keys(more).length) setDense((d) => ({ ...d, ...more }));
      const w = el.scrollWidth;
      const room = document.documentElement.clientWidth - 16;
      if (w > room) el.style.zoom = String(room / w);
    };
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [data, h.u, notes, dense, family]);
  if (err) return html`<div class="rb-bar"><div class="rb-in"><b>학습 보고서</b></div><div class="rb-msg">${err}</div></div>`;
  if (!data) return html`<div class="rb-bar"><div class="rb-in"><b>학습 보고서</b></div><div class="rb-msg">보고서를 만드는 중이에요… 단어 기록을 읽느라 처음에는 조금 걸려요.</div></div>`;
  const { per, info, rep, extras, retrying } = data;
  if (Number(rep.class.id)!==h.cid || per.key!==periodOf(h.p,h.d).key) return null;
  const voca = extras.voca.value;
  const gr = extras.gr.value;
  const failed = Object.keys(EXTRA_LABELS).filter((key) => extras[key].status === 'rejected');
  const retryExtras = async () => {
    setData((current) => current?.per === per ? { ...current, retrying: true } : current);
    const results = await loadReportExtras(h.cid, per, failed);
    // 보고 기간이나 반이 바뀌면 앞서 눌렀던 다시 읽기 결과를 적용하지 않아요.
    setData((current) => current?.per === per ? { ...current, extras: { ...current.extras, ...results }, retrying: false } : current);
  };
  // 화면에서 고친 한마디는 기간마다 따로 기억해요 (GPT PR607: 학생 번호로만 기억해서 다른 기간 보고서에 이번 주 한마디가 보이던 것)
  const mine = Object.fromEntries(Object.entries(notes).filter(([k]) => k.startsWith(`${per.key}:`)).map(([k, v]) => [k.slice(per.key.length + 1), v]));
  const all = rep.students.map((st) => studentData(st, { ...rep, notes: { ...rep.notes, ...mine } }, voca, per, gr));
  const shown = h.u === 'all' ? all : all.filter((x) => String(x.st.id) === String(h.u));
  const one = shown.length === 1 ? shown[0] : null;
  document.title = one ? `${one.st.name} ${per.short} 학습 보고서` : `${rep.class.name} ${per.short} 학습 보고서`;
  const showFamily=()=>{
    const live=parseHash();
    const typed=paper.current?.querySelector('.rp-note textarea')?.value;
    if(!one||live.cid!==h.cid||live.p!==h.p||live.d!==h.d||live.u!==h.u||
       !parentReady(h,per,rep,one,failed,retrying,saverOf(one.st.id,per.key,one.note),typed)){
      window.alert('반과 학생, 조회 기간, 자료 로딩과 한마디 저장을 확인하세요. 학부모용은 300자까지입니다.');
      return;
    }
    setFamily(location.hash);
  };
  if(family) return family===location.hash&&one?html`<${Family} contact=${familyContact(info,rep.academyPhone)} x=${one} per=${per} route=${family} leave=${()=>setFamily(null)} />`:null;
  const go = (patch) => setHash({ ...h, ...patch });
  return html`
    <div class="rb-bar"><div class="rb-in">
      <b>${rep.class.name} 학습 보고서</b>
      <div class="rb-seg"><button class=${per.p === 'w' ? 'on' : ''} onClick=${() => go({ p: 'w', d: ymd(new Date()) })}>주간</button><button class=${per.p === 'm' ? 'on' : ''} onClick=${() => go({ p: 'm', d: ymd(new Date()) })}>월간</button></div>
      <div class="rb-per"><button aria-label="이전 기간" onClick=${() => go({ d: shift(per, -1) })}>‹</button><span>${per.p === 'm' ? per.label : `${per.short} (${per.label.replace(/^\d+년 /, '')})`}</span><button aria-label="다음 기간" onClick=${() => go({ d: shift(per, 1) })}>›</button></div>
      <select class="rb-sel" value=${h.u} onChange=${(e) => go({ u: e.target.value })} aria-label="학생">
        <option value="all">학생 모두 (${all.length}명)</option>
        ${all.map((x) => html`<option value=${String(x.st.id)}>${x.st.name}</option>`)}
      </select>
      <span class="rb-sp"></span>
      ${one && h.u!=="all" && per.p==="m" && html`<button class="rb-btn" disabled=${!!failed.length||!!retrying||!per.elapsed} onClick=${showFamily}>학부모용 한 장</button>`}
      ${one && html`<button class="rb-btn" onClick=${() => copyText(kakaoText(one, per, info), '복사했어요. 카톡 채팅방에 붙여 넣어 주세요')}>카톡 글 복사</button>`}
      ${rep.weekKeys && h.u==='all' && all.length>0 && per.p==='w' && per.key===periodOf(h.p,h.d).key && Number(rep.class.id)===h.cid && per.elapsed>0 && !failed.length && !retrying && html`<span><button class="rb-btn" onClick=${() => downloadWeek(rep,per,all)}>반 주간 수치 CSV</button><button class="rb-btn" onClick=${() => downloadLinks(rep,per,all)}>연결표 · 원장 전용</button></span>`}
      <button class="rb-btn pri" disabled=${!shown.length} onClick=${() => window.print()}>PDF로 저장</button>
    </div>
    <div class="rb-msg">${shown.length ? `'PDF로 저장'을 누르고 인쇄 창의 대상을 'PDF로 저장'으로 고르세요. ${one ? `${one.st.name} 이름으로 저장돼요.` : '학생 한 명을 고르면 그 학생 보고서만 따로 저장해요.'} 선생님 한마디는 보고서 안 칸에 바로 적어요.` : '이 반에 학생이 없어요.'}</div>
    ${failed.length > 0 && html`<div class="rb-in">
      <strong role="status">${failed.map((key) => EXTRA_LABELS[key]).join('과 ')}을 불러오지 못했어요.</strong>
      <button class="rb-btn" type="button" disabled=${retrying} onClick=${retryExtras}>${retrying ? '다시 불러오는 중' : '빠진 기록 다시 불러오기'}</button>
    </div>`}</div>
    <main id="paper" ref=${paper}>${shown.map((x) => html`<${Sheet} key=${`${x.st.id}-${per.key}`} x=${x} per=${per} cls=${rep.class} info=${info} dense=${dense[`${x.st.id}-${per.key}`] || 0} onNote=${(uid, t) => setNotes((n) => ({ ...n, [`${per.key}:${uid}`]: t }))} />`)}</main>
    <${Toasts} />`;
}

render(html`<${App} />`, document.getElementById('app'));
