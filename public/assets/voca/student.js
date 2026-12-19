// 학생 앱 단어 탭: 오늘의 공부(오늘의 단어, 오늘의 문장, 시험, 못 고친 오답), 공부, 결과, 퀴즈, 단어장(단어, 문장, 오답), 자세히, 시험
// 단어 체험판과 같은 화면이에요. 저장은 강의실 서버로 하고(app.js), 공부하는 동안에는 딴 짓 경고를 해요
import { html, useState, useEffect, useRef, Icon, Ring, Seg, toast, confirmBox } from '../ui.js';
import { useFocusGuard, FocusNote } from '../focusguard.js';
import * as core from './core.js';
import { POS } from './library.js';
import { idiomWhy } from './idiom.js';

const posLbl = (p) => POS[p] || '';
const WEEK = '일월화수목금토';
const MODE_LBL = Object.fromEntries([...core.WORD_MODES, ...core.SENT_MODES.filter(([v]) => v !== 'mix')]);
const SRC_LBL = Object.fromEntries(core.QUIZ_SRC);

function TopBar({ title, name, back, backLabel, nav }) {
  return html`<header class="s-top">
    ${back ? html`<button class="vback2" onClick=${back} aria-label=${backLabel || '돌아가기'}><${Icon} name="chevronLeft" size="lg" /></button><div class="brand-s">${title}</div>`
      : html`<div class="brand-s"><div class="mark"><${Icon} name="bookOpen" size="sm" /></div>${title}</div>`}
    <span class="spacer"></span>
    ${name && html`<span class="s-me" aria-label=${`${name}, 학생 화면`}><${Icon} name="user" size="sm" /><span>${name}</span></span>`}
  </header>${nav || null}`;
}

function SynAnt({ w }) {
  if (!w.syn.length && !w.ant.length) return null;
  return html`<div class="vchips" style="margin-top:12px">
    ${w.syn.length > 0 && html`<span class="chip vchip-syn">= ${w.syn.join(', ')}</span>`}
    ${w.ant.length > 0 && html`<span class="chip vchip-ant">↔ ${w.ant.join(', ')}</span>`}
  </div>`;
}

// 책의 어원 분해 (VETERAN 1 어원편, 12/2 원장님 '책에 들어가는 내용은 단어책까지 모두'): 어원, 설명, 보탤 뜻·표현
function Ety({ w }) {
  if (!w.ety) return null;
  return html`<div class="card" style="padding:12px 14px;margin-top:12px;font-size:14px;line-height:1.55">
    <div style="font-size:12px;color:var(--muted);font-weight:650">어원${w.etyRoot ? ` · ${w.etyRoot}` : ''}</div>
    <div style="margin-top:4px;color:var(--ink);font-weight:600">${w.ety}</div>
    ${w.etyNote && html`<div style="margin-top:6px;color:var(--ink-2)">${w.etyNote}</div>`}
    ${(w.etyAdd || []).map((a, i) => html`<div key=${i} style="margin-top:6px;color:var(--ink-2)"><b style="color:var(--muted);font-weight:650;font-size:12px">${a[0]}</b> ${a[1]}</div>`)}
  </div>`;
}

function Chunks({ x }) {
  if (!x.chunks.some((c) => c.k)) return null;
  return html`<div class="vchunks">${x.chunks.map((c, i) => html`<div class="vch" key=${i}><span class="e">${c.e}</span><span class="k">${c.k}</span></div>`)}</div>`;
}

const idxOf = (ctx, track) => (track === 's' ? ctx.sindex : ctx.index);
const cardsKey = (track) => (track === 's' ? 'scards' : 'cards');

export function StudentApp({ ctx, openTest, openDay }) {
  const { stu, index, sindex, day, lab, tests } = ctx;
  // 홈의 단어 시험 카드로 오면 그 시험을 바로 열어요 (11/11)
  const open0 = openTest && tests.some((t) => t.id === openTest && core.itemsFor(t, stu.sid).length > 0) ? openTest : null;
  // 책의 QR 로 오면 (#/vm/s1/03) 그 Day 화면을 바로 열어요 (11/14)
  // 반 단어장에 없으면 자료 목록에서 그 권·Day 를 읽어 와요 (12/11 원장님: 반에 넣지 않아도 책 QR 이 열리게)
  const [qrTry, setQrTry] = useState(0);   // 0 아직, 1 읽는 중, 2 끝 (찾았든 못 찾았든)
  const day0 = openDay && openDay.day > 0 ? ctx.findBookDay(openDay.code, openDay.day) : null;
  useEffect(() => {
    if (day0 || !openDay || !(openDay.day > 0) || qrTry || !ctx.loadQrDay) return;
    setQrTry(1);
    ctx.loadQrDay(openDay.code, openDay.day).catch(() => null).then(() => setQrTry(2));
  }, [day0, qrTry]);
  const [scr, setScr] = useState(open0 ? 'test' : openDay && openDay.day > 0 ? 'bday' : 'home');
  const [detail, setDetail] = useState(null);
  const [testId, setTestId] = useState(open0);
  const [book, setBook] = useState('w');
  const [filter, setFilter] = useState('all');
  const [quizPre, setQuizPre] = useState(null);
  const sid0 = useRef(stu.sid);
  useEffect(() => { if (sid0.current === stu.sid) return; sid0.current = stu.sid; setScr('home'); setDetail(null); setTestId(null); setQuizPre(null); }, [stu.sid]);

  const today = (s) => (s && s.day === day ? s : null);
  const wses = today(stu.ses), sses = today(stu.sses), qses = today(stu.qses);
  const go = (s) => { setScr(s); window.scrollTo(0, 0); };

  const start = (track) => {
    ctx.touch();
    const cur = track === 's' ? sses : wses;
    const scrName = track === 's' ? 'ssession' : 'session';
    if (cur && !cur.fin) { go(scrName); ctx.sayCard(cur); return; }
    const n = core.buildSession({
      day, cards: core.cardsOf(stu, track), index: idxOf(ctx, track), track,
      dailyNew: track === 's' ? lab.dailyNewSent ?? 2 : lab.dailyNew, mode: track === 's' ? lab.sentMode || 'mix' : lab.wordMode || 'mix',
      pace: track === 's' ? 'count' : lab.pace || 'count',
    });
    if (!n.q.length) { toast(track === 's' ? '오늘 꺼낼 문장이 없어요' : '오늘 꺼낼 단어가 없어요'); return; }
    ctx.save({ ...stu, [track === 's' ? 'sses' : 'ses']: n });
    go(scrName);
    ctx.sayCard(n);
  };
  const startQuiz = (opt) => {
    ctx.touch();
    const index = ctx.quizIndex(opt);
    if (!index) { toast('이 단원의 단어장을 열 수 없어요'); return; }
    const q = core.buildQuiz({ cards: core.cardsOf(stu, opt.track), index, day, seed: (Date.now() % 1e9) + 7, ...opt });
    if (!q.q.length) { toast('퀴즈에 낼 것이 없어요'); return; }
    ctx.save({ ...stu, qses: ctx.finishQuiz ? { ...q, runId: crypto.randomUUID(), answerLedger: !!ctx.answerQuiz } : q }, true);
    go('quiz');
    ctx.sayCard(q);
  };
  const resumeQuiz = () => {
    go('quiz');
    ctx.sayCard(qses);
  };
  const openQuiz = (pre) => { setQuizPre(pre || null); if (qses && qses.fin) ctx.save({ ...stu, qses: null }); go('quiz'); };
  const open = (track, k) => { setDetail({ track, k }); go('detail'); };

  let page;
  const qi = scr === 'quiz' && qses ? ctx.quizIndex(qses) : null;
  // 책 QR 로 풀던 퀴즈를 새로 고침 뒤 일반 단어 탭에서 이어 풀면 그 세트를 자료 목록에서 다시 읽어요 (GPT #1115)
  const qSet = scr === 'quiz' && qses && !qi && qses.bookUnit ? qses.bookUnit.setId : '';
  const [qSetTry, setQSetTry] = useState('');   // 읽기를 시도한 세트 (한 번만)
  const [qSetBusy, setQSetBusy] = useState(false);
  useEffect(() => {
    if (!qSet || qSetTry === qSet || !ctx.loadQrSet) return;
    setQSetTry(qSet); setQSetBusy(true);
    ctx.loadQrSet(qSet).catch(() => null).then(() => setQSetBusy(false));
  }, [qSet]);
  const playing = (scr === 'session' && wses && !wses.fin) || (scr === 'ssession' && sses && !sses.fin) || (scr === 'quiz' && qi && !qses.fin);
  if (scr === 'session' && wses && !wses.fin) page = html`<${Play} ctx=${ctx} ses=${wses} field="ses" onQuit=${() => go('home')} onDone=${() => go('done')} />`;
  else if (scr === 'ssession' && sses && !sses.fin) page = html`<${Play} ctx=${ctx} ses=${sses} field="sses" onQuit=${() => go('home')} onDone=${() => go('sdone')} />`;
  else if (scr === 'quiz' && qses && !qi && qSet && (qSetBusy || qSetTry !== qSet) && ctx.loadQrSet) page = html`<div class="s-body"><div class="notice"><${Icon} name="info" /><div>책의 단어를 불러오는 중이에요…</div></div></div>`;
  else if (scr === 'quiz' && qses && !qi) page = html`<div class="s-body"><div class="notice amber"><${Icon} name="info" /><div>이 단원의 단어장을 열 수 없어요. 반에 배정된 교재를 확인해 주세요.</div></div><button class="btn secondary" onClick=${() => ctx.save({ ...stu, qses: null })}>다른 퀴즈 고르기</button></div>`;
  else if (scr === 'quiz' && qses && !qses.fin) page = html`<${Play} key=${stu.sid} ctx=${ctx} index=${qi} ses=${qses} field="qses" onQuit=${() => { ctx.save({ ...stu, qses: null }); go('quiz'); }} onDone=${() => go('quiz')} />`;
  else if (scr === 'quiz' && qses && qses.fin) page = html`<${QuizDone} ctx=${ctx} index=${qi} ses=${qses} again=${(keys) => startQuiz({ track: qses.track, mode: qses.mode, bookUnit: qses.bookUnit, keys, n: keys.length })} reset=${() => ctx.save({ ...stu, qses: null })} />`;
  else if (scr === 'quiz') page = html`<${QuizHome} ctx=${ctx} preset=${quizPre} onStart=${startQuiz} />`;
  else if (scr === 'done' && wses && wses.fin) page = html`<${Done} ctx=${ctx} ses=${wses} go=${go} start=${start} />`;
  else if (scr === 'sdone' && sses && sses.fin) page = html`<${Done} ctx=${ctx} ses=${sses} go=${go} start=${start} />`;
  else if (scr === 'bday' && !day0 && qrTry < 2) page = html`<div class="s-body"><div class="notice"><${Icon} name="info" /><div>책의 단어를 불러오는 중이에요…</div></div></div>`;
  else if (scr === 'bday') page = html`<${BookDayPage} ctx=${ctx} hit=${day0} want=${openDay} back=${() => go('home')} qses=${qses} resume=${resumeQuiz} start=${startQuiz} />`;
  else if (scr === 'book') page = html`<${Book} ctx=${ctx} tab=${book} setTab=${setBook} filter=${filter} setFilter=${setFilter} open=${open} quiz=${openQuiz} />`;
  else if (scr === 'detail' && detail) page = detail.track === 's'
    ? html`<${SentDetail} ctx=${ctx} k=${detail.k} back=${() => go('book')} />`
    : html`<${WordDetail} ctx=${ctx} k=${detail.k} back=${() => go('book')} />`;
  else if (scr === 'test' && testId && tests.find((t) => t.id === testId)) page = html`<${TestView} ctx=${ctx} test=${tests.find((t) => t.id === testId)} back=${() => go('home')} />`;
  else page = html`<${Home} ctx=${ctx} wses=${wses} sses=${sses} start=${start} go=${go} quiz=${openQuiz} openTest=${(id) => { setTestId(id); go('test'); }} />`;

  // 학생 앱 아래 탭은 공부하는 동안 숨겨요 (app.js → student.js)
  const pinnedQuiz = scr === 'quiz' && qses && !qses.fin ? qses.runId : null;
  useEffect(() => {
    ctx.pinQuiz?.(pinnedQuiz);
    return () => ctx.pinQuiz?.(null);
  }, [pinnedQuiz, ctx.pinQuiz]);
  useEffect(() => { if (ctx.onPlaying) ctx.onPlaying(!!playing); }, [!!playing]);
  useEffect(() => () => { if (ctx.onPlaying) ctx.onPlaying(false); }, []);
  // 딴 짓 경고: 오늘의 단어, 오늘의 문장, 퀴즈를 하는 동안. 두 번째는 그 공부를 첫 문제부터 다시 해요
  const field = scr === 'session' && wses && !wses.fin ? 'ses' : scr === 'ssession' && sses && !sses.fin ? 'sses' : scr === 'quiz' && qi && !qses.fin ? 'qses' : '';
  const guard = useFocusGuard({
    on: !!(ctx.focus && field),
    area: 'voca',
    ref: field ? `${ctx.dayKey}:${field}` : '',
    label: field === 'qses' ? '이 퀴즈' : field === 'sses' ? '오늘의 문장' : '오늘의 단어',
    onLeave: () => { try { window.speechSynthesis.cancel(); } catch (e) { /* 소리가 없는 기기 */ } },
    onReset: () => {
      const s0 = stu[field];
      if (s0) {
        const restarted = { ...s0, pos: 0, first: 0, again: {}, fb: null, picked: -1, fin: false };
        if (s0.runId) {
          rcLocal.del(stu.sid, rcLocal.id(field, s0));
          Object.assign(restarted, { runId: crypto.randomUUID(), q: s0.q.filter((card) => !card.retry), combo: 0, best: 0 });
          delete restarted.rc;
        }
        ctx.save({ ...stu, [field]: restarted }, field === 'qses');
      }
      window.scrollTo(0, 0);
    },
  });
  const tab = scr === 'book' || scr === 'detail' ? 'book' : scr === 'quiz' ? 'quiz' : 'home';
  const nav = ['home', 'book', 'quiz'].includes(scr) && !playing
    ? html`<div class="v-subnav"><${Seg} value=${tab} full label="단어 화면" onChange=${(v) => (v === 'quiz' ? openQuiz(null) : go(v))} options=${[['home', '오늘의 공부'], ['book', '내 단어장'], ['quiz', '퀴즈']]} /></div>`
    : null;
  ctx.subnav = nav;
  return html`<div class="voca-s">
    ${guard.on && html`<div class="v-fg"><${FocusNote} text="공부하는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 해요." /></div>`}
    ${page}
    ${guard.modal}
  </div>`;
}

// ------------------------------------------------------------ 홈
// 과제 내기 창에서 낸 시험의 마감 (초 단위 시각, 11/11)
const fmtDue = (sec) => {
  const d = new Date(sec * 1000);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
};
function Home({ ctx, wses, sses, start, go, quiz, openTest }) {
  const { stu, index, sindex, day, lab, tests, dateLbl, dateObj } = ctx;
  const sum = core.summary(stu, index, day);
  const plan = core.planToday({ day, cards: stu.cards || {}, index, dailyNew: lab.dailyNew, pace: lab.pace });
  // 세트(DAY)대로면 오늘 배울 세트 이름을 보여요 (오늘 몫을 끝냈으면 내일 배울 세트)
  const setNow = plan.set && plan.set.name;
  const nextSet = lab.pace === 'set' ? core.planToday({ day: day + 1, cards: stu.cards || {}, index, dailyNew: lab.dailyNew, pace: 'set' }) : null;
  const inProg = !!(wses && !wses.fin);
  const done = stu.lastDone === day && !inProg;
  const left = inProg ? wses.q.length - wses.pos : 0;
  const todayN = plan.due.length + plan.news.length;
  const minutes = Math.max(1, Math.round((inProg ? left : plan.due.length + plan.news.length * 2) * 22 / 60));
  const first = stu.name.length >= 3 ? stu.name.slice(1) : stu.name;
  const tmr = (() => { let n = 0; for (const k of index.order) { const c = (stu.cards || {})[k]; if (c && c.s > 0 && core.dueOf(c) <= day + 1) n++; } return n; })();
  // 아이비매니저 일정 시험(ivyplan.js)은 그날(open)부터 보여요
  const openDay = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const mine = (t) => core.itemsFor(t, stu.sid).length > 0 && !(t.open && t.open > openDay);
  const openTests = tests.filter((t) => mine(t) && (!(t.attempts && t.attempts[stu.sid]) || !vocaMastered(t.attempts[stu.sid], t.master)));
  const doneTests = tests.filter((t) => t.attempts && t.attempts[stu.sid] && vocaMastered(t.attempts[stu.sid], t.master));
  const streak = sum.streak;
  const prev = stu.act === day ? streak - 1 : streak;
  const openMiss = core.wrongStats(stu.cards || {}, index, day).filter((x) => !x.fixed).length;
  // 문장
  const hasSent = sindex.order.length > 0;
  const ssum = core.summary(stu, sindex, day, 's');
  const splan = core.planToday({ day, cards: stu.scards || {}, index: sindex, dailyNew: lab.dailyNewSent ?? 2 });
  const sIn = !!(sses && !sses.fin);
  const sDone = stu.slastDone === day && !sIn;
  const sLeft = sIn ? sses.q.length - sses.pos : 0;
  const sN = splan.due.length + splan.news.length;

  let big, sub, cheer, ring = 0, ringLbl = '0%';
  if (done) { big = '오늘 단어 끝!'; sub = sN && !sDone ? `이제 오늘의 문장 ${sN}개가 남았어요` : `내일 복습 ${tmr}개가 기다려요`; cheer = '잘했어. 내일 이맘때 또 보자.'; ring = 100; ringLbl = '끝'; }
  else if (inProg) { big = `남은 단어 ${left}개`; sub = `하던 곳부터 이어서 해요, 약 ${minutes}분`; cheer = '조금만 더 하면 오늘 몫이 끝나.'; ring = (wses.pos / wses.q.length) * 100; ringLbl = `${Math.round(ring)}%`; }
  else if (todayN) { big = `오늘의 단어 ${todayN}개`; sub = `${setNow ? `${setNow}, ` : ''}복습 ${plan.due.length}, 새 단어 ${plan.news.length}${sN && !sDone ? `, 문장 ${sN}` : ''}, 약 ${minutes}분`; cheer = '단어는 잊을 때쯤 다시 꺼내야 오래가.'; }
  else { big = '오늘은 쉬는 날'; sub = '복습할 단어도 새 단어도 없어요'; cheer = '선생님이 단어장을 넣으면 여기에 나타나요.'; ring = 100; ringLbl = '쉼'; }

  const week = [];
  for (let k = -6; k <= 0; k++) {
    const on = k < 0 ? -k <= prev : stu.act === day;
    week.push({ k, on, lbl: k === 0 ? '오늘' : WEEK[dateObj(day + k).getDay()] });
  }
  return html`<${TopBar} title="단어" name=${stu.name} nav=${ctx.subnav} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">안녕, ${first}!</div>
          <div class="sh-cheer">${cheer}</div>
          <div class="sh-big">${big}</div>
          <div class="sh-sub">${sub}</div>
        </div>
        <${Ring} value=${ring} size=${72} stroke=${7} label=${ringLbl} />
      </section>

      ${openTests.length > 0 && html`<div class="sec-h">시험 <span class="num">${openTests.length}</span></div>
        ${openTests.map((t) => html`<button class="card s-exam" key=${t.id} onClick=${() => openTest(t.id)}>
          <span class="se-ic"><${Icon} name="clipboardCheck" /></span>
          <span class="info"><span class="st">${t.name}</span><span class="ss">${t.eval ? `${t.eval === 'month' ? '월간 평가' : '주간 평가'}, 한 번만 봐요, ` : ''}${core.perMiss(t) ? '나만의 문제, ' : ''}${core.itemsFor(t, stu.sid).length}문항, ${t.due ? `${fmtDue(t.due)}까지` : `${dateLbl(t.day)}에 냈어요`}${t.note ? `, ${t.note}` : ''}</span></span>
          ${t.attempts && t.attempts[stu.sid] ? html`<span class="chip rose">다시 (기준 ${t.master}점)</span>` : html`<span class="chip amber">풀기</span>`}</button>`)}`}

      <div class="sec-h">오늘의 단어 <span class="chip v-mode">${MODE_LBL[lab.wordMode || 'mix']}</span></div>
      <div class="card v-card">
        <div style="display:flex;align-items:flex-end;gap:12px">
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:650;color:var(--muted)">${dateLbl(day)}</div>
            ${done ? html`<div style="font-size:21px;font-weight:800;letter-spacing:-.4px;margin-top:2px">오늘 몫을 다 했어요</div>
              <div style="font-size:13.5px;color:var(--ink-2);margin-top:2px">내일 복습 ${tmr}개, ${nextSet ? `${nextSet.set ? `${nextSet.set.name} ` : ''}새 단어 ${nextSet.news.length}개` : `새 단어 ${Math.min(lab.dailyNew, sum.newLeft)}개`}</div>`
            : html`<div style="font-size:27px;font-weight:800;letter-spacing:-.8px;line-height:1.2;margin-top:2px">${inProg ? left : todayN}개<span style="font-size:15px;font-weight:650;color:var(--muted);letter-spacing:0"> ${inProg ? '남았어요' : '꺼내 볼 단어'}</span></div>
              <div style="font-size:13.5px;color:var(--ink-2);margin-top:4px">${inProg ? '하던 곳부터 이어서 해요' : `복습 ${plan.due.length}, 새 단어 ${plan.news.length}`}${plan.backlog > 30 ? ', 복습이 많아서 새 단어를 줄였어요' : ''}</div>`}
          </div>
          ${!done && html`<span class="chip"><${Icon} name="clock" size="sm" />약 ${minutes}분</span>`}
        </div>
        <div class="v-week" aria-label="최근 7일 공부한 날">
          ${week.map((d) => html`<div class="vday" key=${d.k}><span class=${`vd ${d.on ? 'did' : d.k === 0 ? 'wait' : ''} ${d.k === 0 ? 'now' : ''}`}>${d.on && html`<${Icon} name="check" size="sm" />`}</span><span class=${`vwl ${d.k === 0 ? 'now' : ''}`}>${d.lbl}</span></div>`)}
        </div>
        <div style="font-size:13px;color:var(--ink-2);margin-top:10px;text-align:center">${stu.act === day ? `연속 ${streak}일째예요. 내일도 이어 가요!` : streak > 0 ? `연속 ${streak}일째, 오늘 하면 ${streak + 1}일이 돼요` : '오늘부터 하루씩 쌓아 가요'}</div>
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-2)">
          <div style="display:flex;align-items:baseline;justify-content:space-between;font-size:13px">
            <span style="font-weight:700">내 머릿속 단어</span>
            <span style="color:var(--muted)">기억함 이상 <b style="color:var(--ink)">${sum.known}</b> / ${sum.total}</span>
          </div>
          <div class="v-stack" style="margin-top:8px">${[3, 2, 1].map((s) => html`<i key=${s} class=${`st${s}`} style=${`width:${(sum.counts[s] / Math.max(1, sum.total)) * 100}%`}></i>`)}</div>
        </div>
        ${done ? html`<button class="btn secondary block lg" style="margin-top:16px" onClick=${() => go('book')}>내 단어장 보기</button>`
          : todayN || inProg ? html`<button class="btn primary block lg" style="margin-top:16px" onClick=${() => start('w')}>${inProg ? `이어서 하기, 남은 ${left}개` : '단어 시작하기'}</button>` : null}
      </div>

      ${hasSent && html`<div class="sec-h">오늘의 문장 <span class="chip v-mode">${MODE_LBL[lab.sentMode || 'mix'] || '섞어서'}</span></div>
        <div class="card v-card">
          <div style="display:flex;align-items:flex-end;gap:12px">
            <div style="flex:1;min-width:0">
              ${sDone ? html`<div style="font-size:19px;font-weight:800;letter-spacing:-.4px">오늘 문장 끝</div>
                  <div style="font-size:13.5px;color:var(--ink-2);margin-top:2px">외운 문장 ${ssum.known} / ${ssum.total}</div>`
                : html`<div style="font-size:23px;font-weight:800;letter-spacing:-.6px;line-height:1.2">${sIn ? sLeft : sN}개<span style="font-size:14.5px;font-weight:650;color:var(--muted);letter-spacing:0"> ${sIn ? '남았어요' : '꺼내 볼 문장'}</span></div>
                  <div style="font-size:13.5px;color:var(--ink-2);margin-top:4px">${sIn ? '하던 곳부터 이어서 해요' : sN ? `복습 ${splan.due.length}, 새 문장 ${splan.news.length}` : '오늘은 꺼낼 문장이 없어요'}</div>`}
            </div>
            <span class="chip"><${Icon} name="fileText" size="sm" />기억함 이상 ${ssum.known}</span>
          </div>
          <div class="v-stack" style="margin-top:12px">${[3, 2, 1].map((s) => html`<i key=${s} class=${`st${s}`} style=${`width:${(ssum.counts[s] / Math.max(1, ssum.total)) * 100}%`}></i>`)}</div>
          ${sDone ? html`<button class="btn secondary block" style="margin-top:14px" onClick=${() => go('book')}>문장 보기</button>`
            : sN || sIn ? html`<button class=${`btn ${done ? 'primary' : 'secondary'} block lg`} style="margin-top:14px" onClick=${() => start('s')}>${sIn ? `이어서 하기, 남은 ${sLeft}개` : '문장 시작하기'}</button>` : null}
        </div>`}

      ${openMiss > 0 && html`<div class="sec-h">오답</div>
        <button class="card s-exam" onClick=${() => quiz({ track: 'w', src: 'miss' })}>
          <span class="se-ic miss"><${Icon} name="refresh" /></span>
          <span class="info"><span class="st">아직 못 고친 단어 ${openMiss}개</span><span class="ss">틀린 것만 모아서 퀴즈로 다시 풀어요</span></span>
          <span class="chip rose">퀴즈</span></button>`}

      ${doneTests.length > 0 && html`<div class="sec-h">푼 시험 <span class="num">${doneTests.length}</span></div>
        ${doneTests.map((t) => { const a = t.attempts[stu.sid]; return html`<button class="card s-exam done" key=${t.id} onClick=${() => openTest(t.id)}>
          <span class="se-ic"><${Icon} name="clipboardCheck" /></span>
          <span class="info"><span class="st">${t.name}</span><span class="ss">${dateLbl(a.day)}에 냈어요</span></span>
          <span class="chip ivy num">${a.score}/${a.total}</span></button>`; })}`}
    </div>`;
}

// ------------------------------------------------------------ 공부 (오늘의 단어, 오늘의 문장, 퀴즈가 같이 써요)
function Play({ ctx, ses, field, onQuit, onDone, index = idxOf(ctx, ses.track) }) {
  const { stu, day } = ctx;
  const track = ses.track || 'w';
  const ck = cardsKey(track);
  const card = ses.q[ses.pos];
  const x = card ? index.map.get(card.entry || card.k) : null;
  const fb = ses.fb;
  const readingFallback = !fb && card?.t === 'lc' && !ctx.canSpeak;
  const finishing = useRef(false);
  const pendingQuiz = useRef(null);
  const [finishState, setFinishState] = useState(null);
  const pendingAnswer = useRef(null);
  const savingAnswer = useRef(false);
  const [answerState, setAnswerState] = useState(null);
  useEffect(() => {
    if (pendingAnswer.current?.request.quizId !== ses.runId) {
      pendingAnswer.current = null;
      setAnswerState(null);
    }
  }, [ses.runId]);

  const complete = async (session) => {
    if (finishing.current) return;
    const done = field === 'qses' ? core.finishQuiz(stu, session, day) : core.finishDay(stu, session, day);
    if (field !== 'qses' || !ctx.finishQuiz) {
      ctx.save({ ...done, [field]: session });
      onDone();
      return;
    }
    if (!pendingQuiz.current) {
      const runId = session.runId || crypto.randomUUID();
      pendingQuiz.current = { session: { ...session, runId }, entry: done.qlog.at(-1) };
      if (!session.runId) ctx.save({ ...stu, qses: { ...ses, runId } });
    }
    finishing.current = true;
    setFinishState({ saving: true });
    try {
      const pending = pendingQuiz.current;
      if (!await ctx.finishQuiz(pending.session, pending.entry)) throw new Error('퀴즈를 저장할 수 없어요.');
      pendingQuiz.current = null;
      setFinishState(null);
      onDone();
    } catch (error) {
      setFinishState({ message: error instanceof TypeError ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : error.message });
    } finally {
      finishing.current = false;
    }
  };

  const saveAnswer = async () => {
    const pending = pendingAnswer.current;
    if (!pending || savingAnswer.current) return;
    savingAnswer.current = true;
    setAnswerState({ saving: true });
    try {
      if (!await ctx.answerQuiz(pending.request, pending.session)) throw new Error('답을 저장할 수 없어요.');
      rcLocal.del(stu.sid, rcLocal.id(field, pending.session));
      if (pendingAnswer.current === pending) {
        pendingAnswer.current = null;
        setAnswerState(null);
        if (track === 'w' && card.t !== 'lc' && card.t !== 'l') ctx.speak(x.en);
      }
    } catch (error) {
      if (pendingAnswer.current === pending) setAnswerState({ message: error instanceof TypeError ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : error.message });
    } finally {
      savingAnswer.current = false;
    }
  };

  const answer = (val, corrected = false) => {
    if (ses.fb || pendingAnswer.current) return;
    ctx.touch();
    const answerSession = readingFallback ? {
      ...ses, q: ses.q.map((item, i) => i === ses.pos ? { ...item, t: 'c' } : item),
    } : ses;
    const r = core.answer({ day, cards: stu[ck] || {}, index, ses: answerSession }, val);
    if (corrected) r.ses.fb.corrected = true;
    delete r.ses.rc;
    if (field === 'qses' && ses.answerLedger && ctx.answerQuiz && !card.retry) {
      const retryCard = r.ses.fb.ok ? null : r.ses.q[Math.min(ses.q.length, ses.pos + 4)];
      pendingAnswer.current = { session: r.ses, request: {
        quizId: ses.runId, itemNo: card.itemNo, track, key: card.k, day,
        kind: answerSession.q[ses.pos].t, ok: r.ses.fb.ok, feedback: r.ses.fb, picked: r.ses.picked, retryCard,
      } };
      void saveAnswer();
      return;
    }
    rcLocal.del(stu.sid, rcLocal.id(field, ses));
    ctx.save({ ...stu, [ck]: r.cards, [field]: r.ses });
    if (track === 'w' && r.ses.fb && card.t !== 'lc' && card.t !== 'l') ctx.speak(x.en);
  };
  const next = () => {
    ctx.touch();
    const n = core.next(ses);
    if (n.fin) {
      void complete(n);
      return;
    }
    ctx.save({ ...stu, [field]: n });
    ctx.sayCard(n);
    window.scrollTo(0, 0);
  };
  // 숙어 카드인데 숙어 자료를 아직 받지 못했으면(기다리는 중·실패) 건너뛰거나 끝내지 않고 기다려요.
  // '선생님이 뺀 카드'와 '자료를 아직 못 받은 카드'를 나눠요 (GPT PR604 7126446752)
  const idmWait = !!card && !x && core.isIdmKey(card.k) && !!ctx.idiom && !ctx.idiom.ready;
  // 선생님이 단어장에서 뺀 카드는 건너뛰어요
  useEffect(() => {
    if (!card || x || idmWait) return;
    const pos = ses.pos + 1;
    if (pos >= ses.q.length) void complete({ ...ses, pos, fb: null, picked: -1, fin: true });
    else ctx.save({ ...stu, [field]: { ...ses, pos, fb: null, picked: -1 } });
  }, [ses.pos, !!x, idmWait]);
  // 예전에 낸 영어 고르기(발문 사본 없음)인데 지금 뜻으로는 보기 가운데 둘이 맞는 답이 되면, 아직 답하지 않은 이 문제만 지금 자료로 다시 내요 (GPT VM-1202-03 #783)
  // 오답 보기 가운데 지금 뜻이 발문과 같은 낱말이나, 새로 이어진 유의어 짝(begin 의 start)이 있으면 다시 내요. 새 출제의 보기 거르기(core synOf)와 같은 범위예요
  const staleR = !!card && !!x && card.t === 'r' && !card.q && !fb && Array.isArray(card.opts) &&
    card.opts.some((o) => !o.ok && (
      (x.syn || []).some((s) => core.keyOf(s) === core.keyOf(o.t)) ||
      [...index.map.values()].some((y) => core.keyOf(y.en) === core.keyOf(o.t) && (y.ko === x.ko || (y.syn || []).some((s) => core.keyOf(s) === core.keyOf(x.en))))));
  useEffect(() => {
    if (!staleR) return;
    const q = ses.q.slice();
    q[ses.pos] = core.prep({ ...card, opts: undefined }, index, (day || 0) * 1000 + ses.pos + 911);
    ctx.save({ ...stu, [field]: { ...ses, q } });
  }, [staleR, ses.pos]);
  // 다시 낸 문제가 저장되기 전에는 옛 보기를 보여 주지 않아요 (보이는 보기와 채점 보기가 늘 같게)
  const saveState = answerState || finishState;
  const saveNotice = saveState && html`<div class="notice amber" role="status"><${Icon} name="info" />
      <div>${saveState.saving ? (answerState ? '답을 저장하고 있어요.' : '퀴즈 결과를 저장하고 있어요.') : saveState.message}
      ${!saveState.saving && html`<div style="margin-top:8px"><button class="btn secondary sm" onClick=${answerState ? saveAnswer : () => complete(pendingQuiz.current.session)}>${answerState ? '같은 답 다시 저장' : '같은 결과 다시 저장'}</button></div>`}</div></div>`;
  if (idmWait) {
    const e = ctx.idiom.err;
    return html`<div class="s-body"><div class="notice amber" style="margin-top:16px"><${Icon} name="info" /><div>${e ? `숙어 자료를 불러오지 못해서 이어서 할 수 없어요. ${idiomWhy(e.message)}` : '숙어 자료를 불러오는 중이에요.'} 지금까지 한 것은 그대로 남아 있어요.
      <div class="row" style="gap:8px;margin-top:8px">${e && html`<button class="btn secondary sm" onClick=${ctx.idiom.retry}>다시 불러오기</button>`}<button class="btn ghost sm" onClick=${onQuit}>나가기</button></div></div></div></div>`;
  }
  if (!card || !x || staleR) return html`<div class="s-body">${saveNotice}</div>`;

  const pct = Math.round((ses.pos / ses.q.length) * 100);
  const learnLbl = track === 's' ? '새 문장' : '새 단어';
  const tone = card.t === 'learn' ? 'amber' : track === 's' ? 'sky' : core.isChoice(card.t) ? 'ivy' : 'board';
  const qk = `${ses.pos}-${card.k}-${card.t}`;
  // 고쳐 쓰기를 기다리는 상태도 회차에 남겨서, 앱을 다시 열어 이어 해도 첫 답이 오답으로 남아요 (#766)
  // 서버 저장이 실패해도 이 기기에 같은 계정·회차·문항으로 잠깐 남겨 두었다가, 다시 열면 맞는 회차에만 돌려놔요 (GPT #770 재검)
  const sesId = rcLocal.id(field, ses);
  const rcOf = (v) => {
    if (!v || v.k !== card.k) return null;
    return (v.itemNo === undefined ? v.pos === ses.pos : v.itemNo === card.itemNo) ? v : null;
  };
  const rc = fb ? null : rcOf(ses.rc) || rcOf(rcLocal.get(stu.sid, sesId));
  const hold = (g) => {
    ctx.touch();
    const v = { pos: ses.pos, itemNo: card.itemNo, k: card.k, given: g.given, du: g.du };
    rcLocal.set(stu.sid, sesId, v);
    ctx.save({ ...stu, [field]: { ...ses, rc: v } });
  };
  const common = { ctx, card, x, fb, ses, answer, next, key: qk, saving: !!saveState };
  let body;
  if (card.t === 'learn') body = track === 's' ? html`<${LearnSent} ...${common} />` : html`<${LearnWord} ...${common} />`;
  else if (core.isChoice(card.t)) body = html`<${ChoiceQ} ...${common} readingFallback=${readingFallback} />`;
  else if (card.t === 'k') body = html`<${LetterQ} ...${common} />`;
  else if (card.t === 'tm') body = html`<${MatchQ} ...${common} />`;
  else if (card.t === 'wc' || card.t === 'ww') body = html`<${OrderQ} ...${common} />`;
  else if (card.t === 'wt') body = html`<${WriteQ} ...${common} rc=${rc} hold=${hold} />`;
  else body = html`<${TypeQ} ...${common} />`;

  return html`<div class="vs">
    <header class="s-top">
      <button class="vback" onClick=${onQuit} disabled=${!!saveState} aria-label=${ses.quiz ? '퀴즈 그만하기' : '그만하고 홈으로'}><${Icon} name="x" size="lg" /></button>
      <div class="vprog" role="progressbar" aria-valuenow=${pct} aria-valuemin="0" aria-valuemax="100"><i style=${`width:${pct}%`}></i></div>
      <span class="vcount num">${ses.pos + 1} / ${ses.q.length}</span>
    </header>
    <div class=${`vs-body ${fb || saveState ? 'fbpad' : ''}`} inert=${!!saveState}>
      <div class="vchips">
        ${ses.quiz && html`<span class="chip amber"><${Icon} name="zap" size="sm" />퀴즈</span>`}
        <span class=${`chip ${tone}`}>${card.t === 'learn' ? learnLbl : core.KIND_LABEL[readingFallback ? 'c' : card.t] || ''}</span>
        ${card.retry && html`<span class="chip rose">아까 틀린 ${track === 's' ? '문장' : '단어'}</span>`}
        ${ses.quiz && (ses.combo || 0) >= 2 && html`<span class="chip v-combo">연속 정답 ${ses.combo}</span>`}
        ${track === 's' && x.tag && card.t === 'learn' && html`<span class="chip rose">${x.tag}</span>`}
      </div>
      ${body}
    </div>
    ${saveNotice ? html`<div class="vfb">${saveNotice}</div>` : fb && html`<${Feedback} ctx=${ctx} card=${card} x=${x} fb=${fb} next=${next} track=${track} quiz=${!!ses.quiz} />`}
  </div>`;
}

function SayBtn({ ctx, text, big, label }) {
  const say = () => { ctx.touch(); if (!ctx.canSpeak) { toast('이 기기에서는 소리가 나지 않아요'); return; } ctx.speak(text); };
  return html`<button class=${`vsay ${big ? 'big' : ''}`} onClick=${say} aria-label=${label || '발음 듣기'}><${Icon} name="volume" size=${big ? '' : 'lg'} /></button>`;
}

function LearnWord({ ctx, x: w, next }) {
  return html`
    <div style="margin-top:22px;display:flex;align-items:center;gap:12px">
      <div style="flex:1;min-width:0">
        <div class="vword">${w.en}</div>
        <div style="font-size:16px;color:var(--ink-2);margin-top:8px"><b style="color:var(--muted);font-weight:650">${posLbl(w.pos)}</b> ${w.kl}</div>
      </div>
      <${SayBtn} ctx=${ctx} text=${w.en} />
    </div>
    <${SynAnt} w=${w} />
    <${Ety} w=${w} />
    <div style="flex:1;min-height:16px"></div>
    <div style="font-size:13px;color:var(--muted);text-align:center;margin:16px 0 10px">한 번 보고 넘어가면, 조금 뒤에 바로 물어볼게요.</div>
    <button class="btn primary block lg" onClick=${next}>봤어요, 다음</button>`;
}

function LearnSent({ ctx, x, next }) {
  return html`
    <div style="margin-top:20px;display:flex;align-items:flex-start;gap:12px">
      <p class="vsent" style="flex:1;min-width:0">${x.en}</p>
      <${SayBtn} ctx=${ctx} text=${x.en} label="문장 듣기" />
    </div>
    <div class="vko-s">${x.ko}</div>
    ${x.chunks.some((c) => c.k) && html`<div class="card" style="padding:12px 16px;margin-top:16px">
      <div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:4px">끊어 읽기</div>
      <${Chunks} x=${x} />
    </div>`}
    ${x.src && html`<div style="font-size:12.5px;color:var(--muted);margin-top:10px">${x.src}</div>`}
    <div style="flex:1;min-height:16px"></div>
    <div style="font-size:13px;color:var(--muted);text-align:center;margin:16px 0 10px">덩어리별 뜻을 보며 한 번 읽고 넘어가면, 조금 뒤에 바로 물어볼게요.</div>
    <button class="btn primary block lg" onClick=${next}>봤어요, 다음</button>`;
}

// 책 선택형(동의어와 반의어 4·5부)의 제시문: 자료의 marks(원문 속 실제 꼴, 차례대로)를 굵게 보여요 (GPT #1124)
function MqStem({ mq }) {
  return html`<p class="vsent en" style="margin-top:6px">${core.markSegs(mq.stem, mq.marks).map((g, i) => (g.b ? html`<b key=${i}>${g.t}</b>` : g.t))}</p>`;
}
// 문맥 카드(동의어와 반의어 2부)의 뜻 고르기: 책 예문에서 그 말을 굵게 보여요 (GPT #1120)
function CxSen({ cx }) {
  const at = cx && cx.form ? cx.sen.toLowerCase().indexOf(cx.form.toLowerCase()) : -1;
  return html`<p class="vsent en" style="margin-top:10px;font-size:15px">${at < 0 ? cx.sen : html`${cx.sen.slice(0, at)}<b>${cx.sen.slice(at, at + cx.form.length)}</b>${cx.sen.slice(at + cx.form.length)}`}</p>`;
}
function ChoiceQ({ ctx, card, x, fb, ses, answer, readingFallback }) {
  const t = card.t;
  const listen = t === 'lc' || t === 'tl';
  const long = t === 'tc' || t === 'tl' || t === 'mq';
  let prompt, ask;
  if (t === 'mq' && card.mq) {
    prompt = html`<div style="margin-top:22px;font-size:13px;font-weight:650;color:var(--muted)">${x.ko}</div><${MqStem} mq=${card.mq} />`;
    ask = card.mq.ask;
  } else if (t === 'c') {
    prompt = html`<div style="margin-top:26px;display:flex;align-items:center;gap:12px"><div class="vword" style="flex:1;min-width:0">${x.en}</div>${ctx.canSpeak && html`<${SayBtn} ctx=${ctx} text=${x.en} />`}</div>${card.cx && html`<${CxSen} cx=${card.cx} />`}`;
    ask = card.cx ? '이 문장에서의 뜻을 고르세요' : '알맞은 뜻을 고르세요';
  } else if (t === 'r') {
    prompt = html`<div style="margin-top:26px;font-size:13px;font-weight:650;color:var(--muted)">${posLbl(x.pos)}</div><div class="vko" style="margin-top:2px">${card.q || x.ko}</div>`;
    ask = '알맞은 영어를 고르세요';
  } else if (t === 'tc') {
    prompt = html`<div style="margin-top:22px;display:flex;align-items:flex-start;gap:12px"><p class="vsent" style="flex:1;min-width:0">${x.en}</p><${SayBtn} ctx=${ctx} text=${x.en} label="문장 듣기" /></div>`;
    ask = '알맞은 해석을 고르세요';
  } else {
    prompt = html`<div style="margin-top:26px;display:flex;flex-direction:column;align-items:center;gap:10px">
      ${!readingFallback && html`<${SayBtn} ctx=${ctx} text=${x.en} big=${true} label="다시 듣기" />`}
      ${(!ctx.canSpeak || fb) && html`<div class=${t === 'tl' ? 'vsent c' : 'vword'} style=${t === 'tl' ? 'font-size:17px' : 'font-size:30px'}>${x.en}</div>`}
      ${!ctx.canSpeak && !fb && html`<div class="notice amber" style="width:100%"><${Icon} name="info" /><div>이 기기에서는 소리가 나지 않아서 글로 보여 줘요.</div></div>`}
    </div>`;
    ask = t === 'tl' ? '듣고 알맞은 해석을 고르세요' : readingFallback ? '알맞은 뜻을 고르세요' : '듣고 알맞은 뜻을 고르세요';
  }
  return html`${prompt}
    <div style=${`font-size:14px;color:var(--muted);margin-top:${listen ? 14 : 6}px;${listen ? 'text-align:center' : ''}`}>${ask}</div>
    <div class="vopts">
      ${card.opts.map((o, i) => {
        const cls = !fb ? '' : o.ok ? 'ok' : i === ses.picked ? 'bad' : 'dim';
        return html`<button key=${i} class=${`vopt ${cls} ${long ? 'long' : ''} ${t === 'r' ? 'en' : ''}`} disabled=${!!fb} onClick=${() => answer(i)}>
          <span class="n">${i + 1}</span><span class="tx">${o.t}</span>
          ${fb && o.ok && html`<${Icon} name="check" />`}${fb && !o.ok && i === ses.picked && html`<${Icon} name="x" />`}
        </button>`;
      })}
    </div>`;
}

function Slots({ target, typed, fb, ghost, center }) {
  const chars = target.split('');
  const small = target.length > 9;
  let ti = 0;
  return html`<div class=${`vslots ${small ? 'sm' : ''} ${center ? 'c' : ''}`} aria-hidden="true">
    ${chars.map((ch, i) => {
      if (ch === ' ') return html`<span key=${i} class="vslot gap"></span>`;
      const c = (typed.replace(/ /g, '') || '').charAt(ti++);
      const isGhost = ghost && !typed && i === 0;
      const cls = fb && !fb.elsewhere ? (fb.ok ? 'okb' : 'badb') : c ? 'on' : '';
      return html`<span key=${i} class=${`vslot ${cls} ${isGhost ? 'ghost' : ''}`}>${isGhost ? target.charAt(0) : c}</span>`;
    })}
  </div>`;
}

// 단어 쓰기: s(첫 글자 보임) sx(힌트 없이) l(듣고 쓰기) rb(책 떠올리기 빈칸, 동의어와 반의어 2부)
function TypeQ({ ctx, card, x: w, fb, answer, next }) {
  const t = card.t === 'b' ? 's' : card.t;
  const [typed, setTyped] = useState('');
  const inRef = useRef(null);
  useEffect(() => { if (inRef.current && ctx.touched()) { try { inRef.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } } }, []);
  const target = core.targetOf(card, w);
  const len = target.replace(/ /g, '').length;
  const hint = t === 's' ? `${target.charAt(0)}로 시작, ${len}글자` : `${len}글자`;
  const rb = t === 'rb' && card.rb;
  const submit = (e) => { e.preventDefault(); if (fb) next(); else if (typed.trim()) answer(typed); };
  return html`
    ${rb && html`
      <div style="margin-top:22px;font-size:13px;font-weight:650;color:var(--muted)">덮고 떠올리기 · ${rb.u}단원 ${'①②③④⑤⑥⑦⑧⑨'[rb.q - 1] || rb.q}${rb.new ? ' · 새 문장' : ''}</div>
      <p class="vsent en" style="margin-top:6px">${rb.sen.split('____').map((p, i) => (i ? html`<u style="display:inline-block;min-width:72px;border-bottom:2px solid currentColor">${fb ? html`<b>${rb.ans}</b>` : ' '}</u>${p}` : p))}</p>
      ${rb.cue && html`<div class="vtr" style="margin-top:6px">${rb.cue}</div>`}
      <div style="font-size:14px;color:var(--muted);margin-top:6px">빈칸에 알맞은 말을 쓰세요, ${len}글자</div>
      <${Slots} target=${target} typed=${typed} fb=${fb} ghost=${false} />`}
    ${t !== 'l' && !rb && html`
      <div style="margin-top:26px;font-size:13px;font-weight:650;color:var(--muted)">${posLbl(w.pos)}</div>
      <div class="vko" style="margin-top:2px">${w.ko}</div>
      <div style="font-size:14px;color:var(--muted);margin-top:6px">영어로 쓰세요, ${hint}</div>
      <${Slots} target=${target} typed=${typed} fb=${fb} ghost=${t === 's'} />`}
    ${t === 'l' && html`
      <div style="margin-top:30px;display:flex;flex-direction:column;align-items:center;gap:12px">
        <${SayBtn} ctx=${ctx} text=${w.en} big=${true} label="다시 듣기" />
        <div style="font-size:14px;color:var(--muted);text-align:center">눌러서 듣고, 들리는 단어를 쓰세요, ${hint}</div>
        ${!ctx.canSpeak && html`<div class="notice amber" style="width:100%"><${Icon} name="info" /><div>이 기기에서는 소리가 나지 않아요. 뜻을 보고 써 보세요: <b>${w.ko}</b></div></div>`}
      </div>
      <${Slots} target=${target} typed=${typed} fb=${fb} center=${true} />
      ${fb && html`<div class="vtr" style="text-align:center">${w.en}: ${w.ko}</div>`}`}
    <div style="flex:1;min-height:16px"></div>
    <form class="vform" onSubmit=${submit}>
      <label for="vans">내 답</label>
      <input id="vans" ref=${inRef} value=${typed} onInput=${(e) => !fb && setTyped(e.target.value.slice(0, 40))} readOnly=${!!fb}
        class=${fb && !fb.elsewhere ? (fb.ok ? 'okb' : 'badb') : ''} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어로 쓰세요" />
      ${!fb && html`<div style="display:flex;gap:8px;margin-top:4px">
        <button type="button" class="btn secondary lg" onClick=${() => answer(null)}>모르겠어요</button>
        <button type="submit" class="btn primary lg" style="flex:1" disabled=${!typed.trim()}>확인</button>
      </div>`}
    </form>`;
}

// 글자 맞추기: 섞인 글자를 차례대로 눌러 단어를 만들어요 (키보드로 쳐도 돼요)
function LetterQ({ ctx, card, x: w, fb, answer, saving }) {
  const [sel, setSel] = useState([]);
  const letters = card.lt || [];
  const typed = sel.map((i) => letters[i]).join('');
  const full = sel.length === letters.length;
  const press = (i) => { if (fb || sel.includes(i) || full) return; ctx.touch(); setSel((s) => s.concat([i])); };
  const back = () => { if (!fb) setSel((s) => s.slice(0, -1)); };
  const check = () => { if (!fb && full) answer(w.en.split(' ').reduce((acc, part) => { const n = part.length; const piece = typed.slice(acc.at, acc.at + n); acc.out.push(piece); acc.at += n; return acc; }, { at: 0, out: [] }).out.join(' ')); };
  useEffect(() => {
    const onKey = (e) => {
      if (fb || saving || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') { e.preventDefault(); back(); return; }
      if (e.key === 'Enter') { e.preventDefault(); check(); return; }
      if (e.key.length !== 1) return;
      const i = letters.findIndex((ch, j) => ch.toLowerCase() === e.key.toLowerCase() && !sel.includes(j));
      if (i >= 0) { e.preventDefault(); press(i); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return html`
    <div style="margin-top:26px;font-size:13px;font-weight:650;color:var(--muted)">${posLbl(w.pos)}</div>
    <div class="vko" style="margin-top:2px">${w.ko}</div>
    <div style="font-size:14px;color:var(--muted);margin-top:6px">글자를 차례대로 눌러 단어를 만드세요</div>
    <${Slots} target=${w.en} typed=${typed} fb=${fb} />
    <div class="vtiles letters">${letters.map((ch, i) => html`<button key=${i} class=${`vtile lt ${sel.includes(i) ? 'gone' : ''}`} disabled=${!!fb || sel.includes(i)} onClick=${() => press(i)} aria-label=${`${ch} 글자`}>${ch}</button>`)}</div>
    <div style="flex:1;min-height:16px"></div>
    ${!fb && html`<div style="display:flex;gap:8px;margin-top:18px">
      <button class="btn secondary lg" onClick=${back} disabled=${!sel.length}><${Icon} name="undo" />지우기</button>
      <button class="btn primary lg" style="flex:1" disabled=${!full} onClick=${check}>확인</button>
    </div>`}`;
}

// 덩어리 뜻 잇기: 밑줄 친 덩어리부터 차례로 뜻을 골라요
function MatchQ({ ctx, card, x, fb, answer }) {
  const [cur, setCur] = useState(0);
  const [mist, setMist] = useState(0);
  const [bad, setBad] = useState(-1);
  const chs = core.chunksOf(card, x, 'session');
  const order = card.mo || chs.map((_, i) => i);
  const pick = (i) => {
    if (fb || cur >= chs.length) return;
    ctx.touch();
    if (i === cur) {
      const n = cur + 1;
      setCur(n);
      setBad(-1);
      if (n >= chs.length) setTimeout(() => answer(mist), 280);
    } else {
      setMist((m) => m + 1);
      setBad(i);
      setTimeout(() => setBad((b) => (b === i ? -1 : b)), 650);
    }
  };
  return html`
    <div style="margin-top:20px;display:flex;align-items:flex-start;gap:12px">
      <p class="vsent vmatch" style="flex:1;min-width:0">${chs.map((c, i) => html`<span key=${i} class=${`vmc ${i < cur || fb ? 'done' : i === cur ? 'cur' : ''}`}>${c.e}${(i < cur || fb) && html`<small>${c.k}</small>`}</span>`)}</p>
      <${SayBtn} ctx=${ctx} text=${x.en} label="문장 듣기" />
    </div>
    <div style="font-size:14px;color:var(--muted);margin-top:4px">${cur < chs.length ? `밑줄 친 덩어리의 뜻을 고르세요 (${cur + 1}/${chs.length})` : '다 이었어요'}${mist ? `, 헷갈림 ${mist}번` : ''}</div>
    <div class="vopts">
      ${order.filter((i) => i >= cur).map((i) => html`<button key=${i} class=${`vopt ${bad === i ? 'bad' : ''}`} disabled=${!!fb} onClick=${() => pick(i)}><span class="tx">${chs[i].k}</span></button>`)}
    </div>`;
}

// 덩어리 배열 (wc), 단어 배열 (ww): 우리말을 보고 조각을 차례대로 눌러요
function OrderQ({ ctx, card, x, fb, answer }) {
  const toks = card.t === 'wc' ? core.chunksOf(card, x, 'session').map((c) => c.e) : x.words;
  const tiles = card.tiles || [];
  const [sel, setSel] = useState([]);
  const pre = toks.slice(0, card.pre || 0);
  const post = card.post ? toks.slice(toks.length - card.post) : [];
  const full = sel.length === tiles.length;
  const add = (i) => { if (fb || sel.includes(i)) return; ctx.touch(); setSel((s) => s.concat([i])); };
  const remove = (i) => { if (!fb) setSel((s) => s.filter((v) => v !== i)); };
  const state = fb && !fb.elsewhere ? (fb.ok ? 'ok' : 'bad') : '';
  return html`
    <div style="margin-top:22px;font-size:12.5px;font-weight:700;color:var(--muted)">이 뜻이 되게</div>
    <div class="vko-s" style="margin-top:4px;font-size:18px;font-weight:750;color:var(--ink)">${x.ko}</div>
    <div style="font-size:14px;color:var(--muted);margin-top:8px">${card.t === 'wc' ? '덩어리를' : '낱말을'} 차례대로 누르세요${pre.length || post.length ? `. ${pre.length ? '앞' : '뒤'}부분은 채워 두었어요` : ''}</div>
    <div class=${`vans ${state}`} aria-label="내가 만든 문장">
      ${pre.map((t, i) => html`<span key=${`p${i}`} class="vtile fix">${t}</span>`)}
      ${sel.map((i) => html`<button key=${`s${i}`} class="vtile on" disabled=${!!fb} onClick=${() => remove(i)}>${toks[i]}</button>`)}
      ${!full && (pre.length > 0 || post.length > 0) && html`<span class="vans-slot">${tiles.length - sel.length}개 더 놓아요</span>`}
      ${!sel.length && !pre.length && !post.length && html`<span class="vans-ph">여기에 차례대로 놓여요</span>`}
      ${post.map((t, i) => html`<span key=${`q${i}`} class="vtile fix">${t}</span>`)}
    </div>
    <div class="vtiles">${tiles.map((i) => html`<button key=${i} class=${`vtile ${sel.includes(i) ? 'gone' : ''}`} disabled=${!!fb || sel.includes(i)} onClick=${() => add(i)}>${toks[i]}</button>`)}</div>
    <div style="flex:1;min-height:16px"></div>
    ${!fb && html`<div style="display:flex;gap:8px;margin-top:18px">
      <button class="btn secondary lg" onClick=${() => setSel([])} disabled=${!sel.length}><${Icon} name="refresh" />다시</button>
      <button class="btn primary lg" style="flex:1" disabled=${!full} onClick=${() => answer(sel)}>확인</button>
    </div>`}`;
}

// 고쳐 쓰기를 기다리는 첫 답의 기기 사본: 계정(sid)마다 하나. 회차(필드·날·문항 목록)와 위치·낱말이 모두 같을 때만 써요.
// 답을 내면 지우고, 다른 회차가 열리면 맞지 않아 쓰지 않아요
const rcLocal = {
  // 계정마다 한 칸에 {회차 id: 대기 첫 답} 을 둬요. 오늘 단어·오늘 문장·퀴즈가 동시에 대기해도 서로 지우지 않아요 (GPT #770 재검)
  key: (sid) => `ivy-voca-rc-${sid}`,
  id: (field, ses) => ses.runId ? `${field}|${ses.runId}` : `${field}|${ses.day}|${ses.track || 'w'}|${ses.q.length}|${ses.q.map((c) => c.k).join(',').length}|${ses.q.slice(0, 3).map((c) => c.k).join(',')}`,
  all(sid) {
    try {
      const v = JSON.parse(localStorage.getItem(rcLocal.key(sid)) || 'null');
      return v && typeof v === 'object' && !Array.isArray(v) && !('id' in v) ? v : {};
    } catch { return {}; }
  },
  put(sid, m) {
    try {
      const keys = Object.keys(m);
      if (!keys.length) localStorage.removeItem(rcLocal.key(sid));
      else localStorage.setItem(rcLocal.key(sid), JSON.stringify(Object.fromEntries(keys.slice(-6).map((k) => [k, m[k]]))));
    } catch { /* 저장이 막힌 브라우저 */ }
  },
  get(sid, id) { return rcLocal.all(sid)[id] || null; },
  set(sid, id, rc) { const m = rcLocal.all(sid); delete m[id]; m[id] = rc; rcLocal.put(sid, m); },
  del(sid, id) { const m = rcLocal.all(sid); if (id in m) { delete m[id]; rcLocal.put(sid, m); } },
};

// 직접 쓰기: 우리말을 보고 영어 문장을 써요
function WriteQ({ ctx, card, x, fb, answer, next, rc = null, hold = null }) {
  const [typed, setTyped] = useState(rc ? rc.given : '');
  const [recheck, setRecheck] = useState(rc);
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ctx.touched()) { try { ref.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } } }, []);
  const submit = (e) => {
    e.preventDefault();
    if (fb) return next();
    if (!typed.trim()) return;
    const grade = core.grade(card, x, typed);
    if (!recheck && grade.recheck) {
      setRecheck(grade);
      if (hold) hold(grade);
      ref.current?.focus();
    } else if (recheck && grade.ok) answer(recheck.given, true);
    else answer(typed);
  };
  return html`
    <div style="margin-top:22px;font-size:12.5px;font-weight:700;color:var(--muted)">배운 문장을 떠올려 영어로 쓰세요</div>
    <div class="vko-s" style="margin-top:4px;font-size:18px;font-weight:750;color:var(--ink)">${x.ko}</div>
    <div style="font-size:13.5px;color:var(--muted);margin-top:8px">낱말 ${x.words.length}개, '${x.words[0]}'로 시작해요. 문장부호와 대소문자는 채점하지 않아요.</div>
    <div style="flex:1;min-height:16px"></div>
    <form class="vform" onSubmit=${submit}>
      <label for="vwt">내 문장</label>
      <textarea id="vwt" ref=${ref} class=${`vta ${fb && !fb.elsewhere ? (fb.ok || fb.corrected ? 'okb' : 'badb') : ''}`} value=${typed} readOnly=${!!fb} rows="4" onInput=${(e) => !fb && setTyped(e.target.value.slice(0, 600))}
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어 문장을 쓰세요"></textarea>
      ${recheck && !fb && html`<div class="notice amber" role="status"><div>표시한 낱말을 한 번 더 확인해요. <b><${Marks} list=${recheck.du} cls="mine" sep=${true} /></b></div></div>`}
      ${!fb && html`<div style="display:flex;gap:8px;margin-top:4px">
        <button type="button" class="btn secondary lg" onClick=${() => answer(recheck ? recheck.given : null)}>${recheck ? '정답 보기' : '모르겠어요'}</button>
        <button type="submit" class="btn primary lg" style="flex:1" disabled=${!typed.trim()}>${recheck ? '다시 확인' : '확인'}</button>
      </div>`}
    </form>`;
}

function Marks({ list, cls, sep }) {
  return html`${list.map((m, i) => html`<span key=${i} class=${`${cls} ${m.bad ? (cls === 'mine' ? 'bad2' : 'bad1') : ''}`}>${m.c}${sep && i < list.length - 1 ? ' ' : ''}</span>`)}`;
}

function Feedback({ ctx, card, x, fb, next, track, quiz }) {
  const t = card.t;
  const sentTrack = track === 's';
  const typo = fb.ok && fb.dt && t === 'wt';
  const tone = fb.ok ? 'g' : fb.corrected || fb.near ? 'a' : 'r';
  const title = fb.corrected ? '고쳐 쓴 문장이 맞아요' : fb.ok ? (fb.retry ? '이번엔 맞았어요' : typo ? '맞았어요, 철자만 확인해요' : '맞았어요')
    : t === 'tm' ? `덩어리 뜻을 ${fb.mist}번 헷갈렸어요` : fb.near ? (t === 'wt' ? '한 낱말만 달라요' : '철자 한 글자만 달라요') : fb.given ? '아쉬워요' : '정답을 보고 가요';
  const gap = fb.due - ctx.day;
  let sub;
  if (quiz) sub = fb.ok ? (fb.retry ? '좋아요, 이제 기억해요.' : '좋아요. 복습할 때가 된 것은 복습으로 쳐요.') : '조금 뒤에 다시 나오고, 내일 오늘의 복습에도 넣었어요.';
  else if (fb.ok) sub = fb.retry ? '내일 한 번 더 확인해요.' : fb.fresh ? `처음 본 ${sentTrack ? '문장' : '단어'}이에요. 내일 한 번 더 꺼내 볼게요.` : `다음 복습은 ${ctx.rel(gap)}, ${ctx.dateLbl(fb.due)}예요. 맞힐수록 간격이 길어져요.`;
  else sub = '조금 뒤에 한 번 더 나오고, 내일 다시 복습해요.';
  const ref = useRef(null);
  useEffect(() => { if (ref.current) try { ref.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }, []);
  if (fb.elsewhere) return html`<div class="vfb"><div class="vfb-in g" role="status">
    <div class="ft">이 문제의 답은 다른 화면에서 이미 저장했어요.</div>
    <button ref=${ref} class="btn primary block lg" onClick=${next}>계속</button>
  </div></div>`;
  const wordTyped = ['k', 's', 'sx', 'l', 'b', 'rb'].includes(t);
  const sentOrder = ['wc', 'ww', 'wt'].includes(t);
  return html`<div class="vfb"><div class=${`vfb-in ${tone}`} role="status">
    <div class="ft"><span class="fi"><${Icon} name=${fb.ok || fb.corrected ? 'check' : 'x'} /></span>${title}</div>
    ${core.isChoice(t) && !fb.ok && html`<div class="fa"><span class="lb">정답</span><b class=${t === 'r' ? 'en' : t === 'tc' || t === 'tl' ? 'kol' : ''}>${fb.target}</b></div>`}
    ${wordTyped && !fb.ok && html`<div class="fa"><span class="lb">정답</span>${(fb.dt || String(fb.target || x.en).split('').map((c) => ({ c, bad: false }))).map((m, i) => html`<span key=${i} class=${`en ${m.bad ? 'bad1' : ''}`}>${m.c}</span>`)}</div>`}
    ${wordTyped && !fb.ok && fb.du && html`<div class="fa" style="margin-top:4px"><span class="lb">내 답</span>${fb.du.map((m, i) => html`<span key=${i} class=${`en sm ${m.bad ? 'bad2' : ''}`}>${m.c}</span>`)}</div>`}
    ${sentOrder && (!fb.ok || typo) && html`<div class="fsw"><span class="lb">정답</span><span class="e">${fb.dt ? html`<${Marks} list=${fb.dt} cls="ans" sep=${true} />` : x.en}</span></div>
      ${fb.du && html`<div class="fsw"><span class="lb">${fb.corrected ? '처음 쓴 답' : '내 답'}</span><span class="e mine"><${Marks} list=${fb.du} cls="mine" sep=${true} /></span></div>`}`}
    <div class="fs">${sub}</div>
    ${t === 'mq' && card.mq && (card.mq.why || card.mq.why2) && html`<div class="fsen"><div class="k">${card.mq.why}</div>${card.mq.why2 && html`<div class="k" style="margin-top:4px">${card.mq.why2}</div>`}</div>`}
    ${sentTrack && html`<div class="fsen">
      ${(core.isChoice(t) || t === 'tm' || (sentOrder && fb.ok && !typo)) && html`<div class="e">${x.en}</div>`}
      <div class="k">${x.ko}</div>
      ${t === 'tm' && !fb.ok && html`<${Chunks} x=${x} />`}
    </div>`}
    <button ref=${ref} class="btn primary block lg" onClick=${next}>계속</button>
  </div></div>`;
}

// ------------------------------------------------------------ 결과
function Done({ ctx, ses, go, start }) {
  const { stu, day, dateObj, lab } = ctx;
  const track = ses.track || 'w';
  const index = idxOf(ctx, track);
  const cards = core.cardsOf(stu, track);
  const noun = track === 's' ? '문장' : '단어';
  const total = ses.q.filter((c) => !c.retry && c.t !== 'learn').length;
  const again = Object.keys(ses.again).length;
  const ups = Object.keys(ses.before).filter((k) => ses.before[k] >= 1 && core.stageOf(cards[k]) > ses.before[k]).map((k) => ({ k, x: index.map.get(k), from: ses.before[k], to: core.stageOf(cards[k]) })).filter((u) => u.x);
  const n7 = [];
  for (let d = 1; d <= 7; d++) { let n = 0; for (const k of index.order) { const c = cards[k]; if (c && c.s > 0 && core.dueOf(c) === day + d) n++; } n7.push(n); }
  const mx = Math.max(1, ...n7);
  const streak = core.streakNow(stu, day);
  const sLeft = track === 'w' && ctx.sindex.order.length > 0 && stu.slastDone !== day ? (() => { const p = core.planToday({ day, cards: stu.scards || {}, index: ctx.sindex, dailyNew: lab.dailyNewSent ?? 2 }); return p.due.length + p.news.length; })() : 0;
  return html`<${TopBar} title=${`오늘의 ${noun}`} name=${stu.name} />
    <div class="s-body">
      <section class="s-hero chalkboard" style="margin-bottom:0">
        <span class="stamp" style="box-shadow:0 0 0 3px var(--board),0 0 0 4.5px rgba(240,192,74,.55)"><b>완료</b></span>
        <div style="flex:1;min-width:0">
          <div class="sh-hi">오늘 ${noun} 끝!</div>
          <div class="sh-big">${noun} ${total}개를 꺼내 봤어요</div>
          <div class="sh-sub">연속 ${streak}일째, 내일 복습 ${n7[0]}개</div>
        </div>
      </section>
      <div class="v-stat3">
        <div class="card"><div class="l">처음에 맞힘</div><div class="n num">${ses.first}</div></div>
        <div class="card"><div class="l">다시 해서 맞힘</div><div class="n num">${again}</div></div>
        <div class="card"><div class="l">새로 배운 ${noun}</div><div class="n num">${ses.news}</div></div>
      </div>
      ${sLeft > 0 && html`<button class="card s-exam" style="margin-top:12px" onClick=${() => start('s')}>
        <span class="se-ic"><${Icon} name="fileText" /></span>
        <span class="info"><span class="st">오늘의 문장 ${sLeft}개도 해요</span><span class="ss">단어를 문장 속에서 다시 만나면 더 오래가요</span></span>
        <span class="chip ivy">시작</span></button>`}
      <div class="card" style="padding:14px 16px;margin-top:12px">
        <div style="font-weight:750;font-size:15px">기억 단계가 올라간 ${noun}</div>
        ${ups.length ? ups.map((u) => html`<div key=${u.k} style="display:flex;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--line-2);margin-top:6px">
            <div style="flex:1;min-width:0">${track === 's' ? html`<span class="serif v-clamp" style="font-size:14.5px">${u.x.en}</span>` : html`<span class="serif" style="font-size:16px;font-weight:600">${u.x.en}</span><span style="font-size:12.5px;color:var(--muted);margin-left:6px">${u.x.ko}</span>`}</div>
            <span style="font-size:12px;color:var(--muted);white-space:nowrap">${core.STAGES[u.from]} →</span><span class=${`chip sc${u.to}`}>${core.STAGES[u.to]}</span></div>`)
          : html`<div style="font-size:13.5px;color:var(--muted);margin-top:6px">다음 복습에서 올라가요. 날을 달리해 맞혀야 단계가 올라가요.</div>`}
      </div>
      <div class="card" style="padding:14px 16px;margin-top:12px">
        <div style="font-weight:750;font-size:15px">앞으로 7일 복습</div>
        <div class="v-bars">${n7.map((n, i) => html`<div key=${i}><span class="bn num">${n}</span><span class=${`bb ${i === 0 ? 't' : n ? '' : 'z'}`} style=${`height:${n ? Math.max(8, Math.round((n / mx) * 72)) : 3}px`}></span><span class="bl">${i === 0 ? '내일' : i === 1 ? '모레' : WEEK[dateObj(day + i + 1).getDay()]}</span></div>`)}</div>
        <div style="font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.5">맞힌 것은 점점 더 띄엄띄엄 돌아오고, 틀린 것은 내일 바로 다시 나와요.</div>
      </div>
      <div style="display:flex;gap:8px;margin-top:16px">
        <button class="btn secondary lg" style="flex:1" onClick=${() => go('book')}>단어장 보기</button>
        <button class="btn primary lg" style="flex:1" onClick=${() => go('home')}>홈으로</button>
      </div>
    </div>`;
}

// ------------------------------------------------------------ 퀴즈
function QuizHome({ ctx, preset, onStart }) {
  const { stu, day, lab, dateLbl } = ctx;
  const [track, setTrackRaw] = useState((preset && preset.track) || 'w');
  const [src, setSrc] = useState((preset && preset.src) || '');
  const [mode, setMode] = useState(() => ((preset && preset.track) === 's' ? lab.sentMode : lab.wordMode) || 'mix');
  const [n, setN] = useState(10);
  const setTrack = (t) => { setTrackRaw(t); setMode((t === 's' ? lab.sentMode : lab.wordMode) || 'mix'); };
  const index = idxOf(ctx, track);
  const cards = core.cardsOf(stu, track);
  const counts = Object.fromEntries(core.QUIZ_SRC.map(([v]) => [v, core.quizPool({ cards, index, day, src: v }).length]));
  const cur = src && counts[src] ? src : core.QUIZ_SRC.map(([v]) => v).find((v) => counts[v] > 0) || 'all';
  const avail = counts[cur] || 0;
  const noun = track === 's' ? '문장' : '단어';
  const logs = (stu.qlog || []).slice(-5).reverse();
  return html`<${TopBar} title="퀴즈" name=${stu.name} nav=${ctx.subnav} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">외울 때까지 퀴즈</div>
          <div class="sh-big">배운 ${noun}${core.josa(noun, '으로', '로')} 더 연습해요</div>
          <div class="sh-sub">틀린 것은 맞힐 때까지 다시 나오고, 내일 복습에도 들어가요.</div>
        </div>
        <span class="v-qmark"><${Icon} name="zap" size="lg" /></span>
      </section>
      <div class="card v-card">
        <div class="v-qrow"><span class="lb">무엇을</span><${Seg} value=${track} onChange=${setTrack} label="무엇을" options=${[['w', '단어'], ['s', '문장']]} /></div>
        <div class="v-qrow col"><span class="lb">어디서</span>
          <div class="v-filter" role="group" aria-label="어디서" style="margin:0;padding:0;flex-wrap:wrap;overflow:visible">
            ${core.QUIZ_SRC.map(([v, t]) => html`<button key=${v} class=${cur === v ? 'on' : ''} aria-pressed=${cur === v} disabled=${!counts[v]} onClick=${() => setSrc(v)}>${t} ${counts[v]}</button>`)}
          </div></div>
        <div class="v-qrow"><span class="lb">방식</span><${Seg} value=${mode} onChange=${setMode} label="방식" options=${track === 's' ? core.SENT_MODES : core.WORD_MODES} /></div>
        <div class="v-qrow"><span class="lb">문제 수</span><${Seg} value=${n} onChange=${setN} label="문제 수" options=${[[10, '10'], [20, '20']]} /></div>
        <div style="font-size:12.5px;color:var(--muted);line-height:1.55;margin-top:4px">${core.MODE_STEPS[track === 's' && mode === 'mix' ? 'smix' : mode]} 내 기억 단계에 맞는 문제로 나와요.</div>
        <button class="btn primary block lg" style="margin-top:14px" disabled=${!avail} onClick=${() => onStart({ track, src: cur, mode, n })}>${avail ? `퀴즈 시작, ${Math.min(n, avail)}문제` : `아직 배운 ${noun}${core.josa(noun, '이', '가')} 없어요`}</button>
      </div>
      ${logs.length > 0 && html`<div class="sec-h">최근 퀴즈</div>
        <div class="card" style="padding:4px 16px">${logs.map((l, i) => html`<div class="vt-res" key=${i}>
          <span class=${`chip ${l.first === l.n ? 'ivy' : 'amber'}`}>${l.first}/${l.n}</span>
          <div style="flex:1;min-width:0">${l.track === 's' ? '문장' : '단어'}, ${l.src === 'again' ? '틀린 것 다시' : SRC_LBL[l.src] || ''}<div style="font-size:12px;color:var(--muted)">${dateLbl(l.day)}${l.best > 1 ? `, 연속 정답 ${l.best}` : ''}</div></div>
          ${l.miss.length > 0 && html`<span style="font-size:12.5px;color:#a3402c">틀림 ${l.miss.length}</span>`}</div>`)}</div>`}
    </div>`;
}

function QuizDone({ ctx, ses, index, again, reset }) {
  const { stu } = ctx;
  const saved = ses.answerLedger ? (stu.qlog || []).find((result) => result.runId === ses.runId) : null;
  const total = saved?.n ?? ses.q.filter((c) => !c.retry).length;
  const first = saved?.first ?? ses.first;
  const best = saved?.best ?? (ses.best || 0);
  const missedEntries = saved?.wrongItems
    ? ses.q.filter((card) => saved.wrongItems.includes(card.itemNo)).map((card) => card.entry || card.k)
    : Object.keys(ses.again);
  const missed = [...new Set(missedEntries)].filter((k) => index.map.has(k));
  const skipped = saved?.wrongItems && first + saved.wrongItems.length < total;
  const pctv = total ? Math.round((first / total) * 100) : 0;
  return html`<${TopBar} title="퀴즈 결과" name=${stu.name} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">퀴즈 끝!</div>
          <div class="sh-big">처음에 ${first} / ${total} 맞혔어요</div>
          <div class="sh-sub">${skipped ? '풀지 못한 문항이 있어요. 저장된 첫 답을 표시했어요.' : missed.length ? '처음에 틀린 문제를 내일 복습에 넣었어요.' : '하나도 안 틀렸어요. 잘 기억하고 있어요.'}</div>
        </div>
        <${Ring} value=${pctv} size=${72} stroke=${7} label=${`${pctv}%`} />
      </section>
      <div class="v-stat3">
        <div class="card"><div class="l">처음에 맞힘</div><div class="n num">${first}</div></div>
        <div class="card"><div class="l">처음에 틀림</div><div class="n num">${missed.length}</div></div>
        <div class="card"><div class="l">연속 정답 최고</div><div class="n num">${best}</div></div>
      </div>
      ${missed.length > 0 && html`<div class="card" style="padding:12px 16px;margin-top:12px">
        <div style="font-weight:750;font-size:15px;margin-bottom:4px">틀린 것</div>
        ${missed.map((k) => { const x = index.map.get(k); return html`<div class="vt-res" key=${k}>
          <div style="flex:1;min-width:0">${ses.track === 's' ? html`<div class="serif v-clamp" style="font-size:14.5px">${x.en}</div><div style="font-size:12.5px;color:var(--muted)">${x.ko}</div>` : html`<span class="serif" style="font-weight:600;font-size:16px">${x.en}</span> <span style="color:var(--muted)">${x.ko}</span>`}</div></div>`; })}
      </div>`}
      <div style="display:flex;gap:8px;margin-top:16px">
        ${missed.length > 0 && html`<button class="btn primary lg" style="flex:1" onClick=${() => again(missed)}>틀린 것만 다시</button>`}
        <button class=${`btn ${missed.length ? 'secondary' : 'primary'} lg`} style="flex:1" onClick=${reset}>퀴즈 처음으로</button>
      </div>
    </div>`;
}

// ------------------------------------------------------------ 단어장 (단어, 문장, 오답)
function Book({ ctx, tab, setTab, filter, setFilter, open, quiz }) {
  const { stu, index, sindex, day } = ctx;
  const openW = core.wrongStats(stu.cards || {}, index, day);
  const openS = core.wrongStats(stu.scards || {}, sindex, day);
  const nMiss = openW.length + openS.length;
  return html`<${TopBar} title="내 단어장" name=${stu.name} nav=${ctx.subnav} />
    <div class="s-body">
      <div style="margin-bottom:14px"><${Seg} value=${tab} onChange=${setTab} full label="단어장 고르기" options=${[['w', `단어 ${index.order.length}`], ['s', `문장 ${sindex.order.length}`], ['miss', `오답 ${nMiss}`]]} /></div>
      ${tab === 'w' && html`<${Words} ctx=${ctx} filter=${filter} setFilter=${setFilter} open=${(k) => open('w', k)} />`}
      ${tab === 's' && html`<${Sents} ctx=${ctx} open=${(k) => open('s', k)} />`}
      ${tab === 'miss' && html`<${WrongNote} ctx=${ctx} ww=${openW} sw=${openS} open=${open} quiz=${quiz} />`}
    </div>`;
}

function Words({ ctx, filter, setFilter, open }) {
  const { stu, index, day, rel } = ctx;
  const cards = stu.cards || {};
  const sum = core.summary(stu, index, day);
  const lapsed = (k) => ((cards[k] || {}).hist || []).some((h) => h[1] !== 1);
  const lec = (k) => index.map.get(k).from.some((f) => f.kind === 'lecture');
  const F = [['all', '전체', sum.total], ['learn', '익히는 중', sum.counts[1]], ['known', '기억함 이상', sum.known], ['miss', '틀린 적 있음', index.order.filter(lapsed).length], ['lec', '강의 단어', index.order.filter(lec).length], ['new', '새 단어', sum.counts[0]]];
  const pass = (k) => {
    const sg = core.stageOf(cards[k]);
    return filter === 'all' || (filter === 'learn' && sg === 1) || (filter === 'known' && sg >= 2) || (filter === 'miss' && lapsed(k)) || (filter === 'lec' && lec(k)) || (filter === 'new' && sg === 0);
  };
  const keys = index.order.filter(pass).slice().sort((a, b) => (core.dueOf(cards[a]) - core.dueOf(cards[b])) || (core.ret(cards[a], day) - core.ret(cards[b], day)) || index.order.indexOf(a) - index.order.indexOf(b));
  return html`
    <div class="card v-card">
      <div style="display:flex;align-items:flex-end;gap:10px">
        <div style="flex:1">
          <div style="font-size:13px;font-weight:650;color:var(--muted)">기억한 단어</div>
          <div style="font-size:31px;font-weight:800;letter-spacing:-1px;line-height:1.15">${sum.known}<span style="font-size:16px;font-weight:700;color:var(--muted);letter-spacing:0"> / ${sum.total}</span></div>
        </div>
        <span class=${`chip ${sum.due ? 'rose' : 'ivy'}`}>${sum.due ? `오늘 복습 ${sum.due}개` : '오늘 복습 끝'}</span>
      </div>
      <div class="v-stack" style="height:10px;margin-top:12px">${[3, 2, 1].map((s) => html`<i key=${s} class=${`st${s}`} style=${`width:${(sum.counts[s] / Math.max(1, sum.total)) * 100}%`}></i>`)}</div>
      <div class="v-legend">${[3, 2, 1, 0].map((s) => html`<div key=${s}><span><i class=${`st${s}`}></i>${core.STAGES[s]}</span><b class="num">${sum.counts[s]}</b></div>`)}</div>
      <div style="font-size:12.5px;color:var(--muted);margin-top:12px;line-height:1.5">'기억함'은 날을 달리해 여러 번 꺼내서 맞혀 복습 간격이 일주일을 넘은 단어예요. 틀리면 다음 날 바로 다시 나와요.</div>
    </div>
    <div class="v-filter" role="group" aria-label="단어 고르기">
      ${F.map(([v, t, n]) => html`<button key=${v} class=${filter === v ? 'on' : ''} aria-pressed=${filter === v} onClick=${() => setFilter(v)}>${t} ${n}</button>`)}
    </div>
    <div class="card v-list">
      ${keys.length === 0 && html`<div class="empty">이 조건에 맞는 단어가 없어요.</div>`}
      ${keys.map((k) => {
        const w = index.map.get(k), c = cards[k], sg = core.stageOf(c), R = core.ret(c, day), du = core.dueOf(c);
        return html`<button key=${k} class="vrow" onClick=${() => open(k)}>
          <div style="flex:1;min-width:0"><div class="w">${w.en}</div><div class="k">${w.ko}</div></div>
          <div class="r"><span class=${`sg si${sg}`}>${core.STAGES[sg]}</span><span class="mb"><i class=${`st${sg}`} style=${`width:${Math.round(R * 100)}%`}></i></span>
            <span class=${`du ${c && c.s && du <= day ? 'hot' : ''}`}>${!c || !c.s ? '곧 배워요' : du <= day ? '오늘 복습' : `${rel(du - day)} 복습`}</span></div>
          <${Icon} name="chevronRight" size="sm" cls="faint" />
        </button>`;
      })}
    </div>`;
}

function Sents({ ctx, open }) {
  const { stu, sindex, day, rel } = ctx;
  const cards = stu.scards || {};
  const sum = core.summary(stu, sindex, day, 's');
  if (!sindex.order.length) return html`<div class="card"><div class="empty">아직 넣은 문장이 없어요. 선생님이 문장을 넣으면 여기에 나타나요.</div></div>`;
  const keys = sindex.order.slice().sort((a, b) => (core.dueOf(cards[a]) - core.dueOf(cards[b])) || sindex.order.indexOf(a) - sindex.order.indexOf(b));
  return html`
    <div class="card v-card">
      <div style="display:flex;align-items:flex-end;gap:10px">
        <div style="flex:1">
          <div style="font-size:13px;font-weight:650;color:var(--muted)">기억한 문장</div>
          <div style="font-size:31px;font-weight:800;letter-spacing:-1px;line-height:1.15">${sum.known}<span style="font-size:16px;font-weight:700;color:var(--muted);letter-spacing:0"> / ${sum.total}</span></div>
        </div>
        <span class=${`chip ${sum.due ? 'rose' : 'ivy'}`}>${sum.due ? `오늘 복습 ${sum.due}개` : '오늘 복습 끝'}</span>
      </div>
      <div class="v-stack" style="height:10px;margin-top:12px">${[3, 2, 1].map((s) => html`<i key=${s} class=${`st${s}`} style=${`width:${(sum.counts[s] / Math.max(1, sum.total)) * 100}%`}></i>`)}</div>
      <div class="v-legend">${[3, 2, 1, 0].map((s) => html`<div key=${s}><span><i class=${`st${s}`}></i>${core.STAGES[s]}</span><b class="num">${sum.counts[s]}</b></div>`)}</div>
    </div>
    <div class="card v-list">
      ${keys.map((k) => {
        const x = sindex.map.get(k), c = cards[k], sg = core.stageOf(c), du = core.dueOf(c);
        return html`<button key=${k} class="vrow s" onClick=${() => open(k)}>
          <div style="flex:1;min-width:0"><div class="ws v-clamp">${x.en}</div><div class="k">${x.ko}</div></div>
          <div class="r"><span class=${`sg si${sg}`}>${core.STAGES[sg]}</span>
            <span class=${`du ${c && c.s && du <= day ? 'hot' : ''}`}>${!c || !c.s ? '곧 배워요' : du <= day ? '오늘 복습' : `${rel(du - day)} 복습`}</span></div>
          <${Icon} name="chevronRight" size="sm" cls="faint" />
        </button>`;
      })}
    </div>`;
}

function WrongNote({ ctx, ww, sw, open, quiz }) {
  const { index, sindex, dateLbl } = ctx;
  const fixed = ww.filter((x) => x.fixed).length;
  const sOpen = sw.filter((x) => !x.fixed).length;
  const srcTxt = (s) => [s.d && `오늘 공부 ${s.d}`, s.q && `퀴즈 ${s.q}`, s.t && `시험 ${s.t}`].filter(Boolean).join(', ');
  const row = (x, track) => {
    const it = (track === 's' ? sindex : index).map.get(x.k);
    return html`<button key=${x.k} class="vrow vw" onClick=${() => open(track, x.k)}>
      <div style="flex:1;min-width:0">${track === 's' ? html`<div class="ws v-clamp">${it.en}</div>` : html`<div class="w">${it.en}</div>`}<div class="k">${it.ko}</div>
        <div class="vw-src">${x.n}번 틀림, 마지막 ${dateLbl(x.last)}${srcTxt(x.src) ? ` (${srcTxt(x.src)})` : ''}</div></div>
      <span class=${`chip ${x.fixed ? 'ivy' : 'rose'}`}>${x.fixed ? '다시 맞힘' : '아직'}</span>
    </button>`;
  };
  if (!ww.length && !sw.length) return html`<div class="card"><div class="empty">아직 틀린 것이 없어요. 오늘의 공부, 퀴즈, 시험에서 틀린 것이 여기에 모여요.</div></div>`;
  return html`
    <div class="card v-card">
      <div style="display:flex;align-items:flex-end;gap:10px">
        <div style="flex:1"><div style="font-size:13px;font-weight:650;color:var(--muted)">틀린 적 있는 단어</div>
          <div style="font-size:31px;font-weight:800;letter-spacing:-1px;line-height:1.15">${ww.length}<span style="font-size:15px;font-weight:700;color:var(--muted);letter-spacing:0">개</span></div></div>
        <div style="text-align:right;font-size:13px;color:var(--ink-2);line-height:1.6">다시 맞힘 <b>${fixed}</b><br />아직 <b style="color:#a3402c">${ww.length - fixed}</b></div>
      </div>
      <div class="v-stack" style="height:10px;margin-top:12px"><i class="st2" style=${`width:${(fixed / Math.max(1, ww.length)) * 100}%`}></i><i style=${`width:${((ww.length - fixed) / Math.max(1, ww.length)) * 100}%;background:var(--coral)`}></i></div>
      <div style="font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.5">오늘의 공부, 퀴즈, 시험에서 틀린 것을 모두 모았어요. 틀린 뒤에 다시 맞히면 '다시 맞힘'으로 바뀌어요.</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
        ${ww.length > 0 && html`<button class="btn primary" style="flex:1" onClick=${() => quiz({ track: 'w', src: 'miss' })}><${Icon} name="zap" />틀린 단어 퀴즈</button>`}
        ${sw.length > 0 && html`<button class="btn secondary" style="flex:1" onClick=${() => quiz({ track: 's', src: 'miss' })}>틀린 문장 퀴즈${sOpen ? ` (${sOpen})` : ''}</button>`}
      </div>
    </div>
    ${ww.length > 0 && html`<div class="sec-h">단어 <span class="num">${ww.length}</span></div><div class="card v-list">${ww.map((x) => row(x, 'w'))}</div>`}
    ${sw.length > 0 && html`<div class="sec-h">문장 <span class="num">${sw.length}</span></div><div class="card v-list">${sw.map((x) => row(x, 's'))}</div>`}`;
}

function History({ ctx, hist }) {
  const { dateLbl } = ctx;
  return html`<div class="card v-hist" style="padding:14px 16px;margin-top:12px">
    <div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:4px">내 기록</div>
    ${hist.length ? hist.map((h, i) => html`<div key=${i}><span class="d">${dateLbl(h[0])}</span><span class="k">${h[3] === 'q' ? '퀴즈, ' : ''}${core.KIND_LABEL[h[2]] || ''}</span><span class=${`chip ${h[1] === 1 ? 'ivy' : 'rose'}`}>${h[1] === 1 ? '맞음' : '틀림'}</span></div>`)
      : html`<div style="font-size:13.5px;color:var(--muted);padding:6px 0">아직 배우지 않았어요.</div>`}
  </div>`;
}

function Memory({ ctx, c }) {
  const { day, rel, dateLbl } = ctx;
  const sg = core.stageOf(c), R = core.ret(c, day), du = core.dueOf(c);
  return html`<div class="card" style="padding:16px;margin-top:16px">
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px"><span style="font-weight:700;font-size:14px">지금 기억하고 있을 확률</span><span style="font-size:24px;font-weight:800">${c && c.s ? `${Math.round(R * 100)}%` : '아직'}</span></div>
    <div class="bar" style="height:8px;margin-top:8px"><i class=${`st${sg}`} style=${`width:${Math.round(R * 100)}%;background:${['var(--field)', 'var(--yellow)', 'var(--green)', 'var(--board)'][sg]}`}></i></div>
    <div style="font-size:13.5px;color:var(--ink-2);margin-top:10px">다음 복습 <b>${!c || !c.s ? '곧 새로 나와요' : du <= day ? '오늘' : rel(du - day)}</b> ${c && c.s ? `(${dateLbl(du)})` : ''}</div>
    <div style="font-size:12.5px;color:var(--muted);margin-top:2px">${c && c.s ? `지금 복습 간격은 약 ${Math.max(1, Math.round(c.s))}일이에요. 맞힐수록 길어지고, 틀리면 다음 날 다시 나와요.` : '배우기 전이에요.'}</div>
  </div>`;
}

function DetailTop({ title, back }) {
  return html`<header class="s-top">
    <button class="vback2" onClick=${back} aria-label="단어장으로 돌아가기"><${Icon} name="chevronLeft" size="lg" /></button>
    <div class="brand-s">${title}</div>
  </header>`;
}

// 책의 QR 로 연 Day 화면 (11/14): 그 Day 단어를 듣고, 그 Day 단어로 바로 시험을 봐요
function BookDayPage({ ctx, hit, want, back, qses, resume, start }) {
  const { stu } = ctx;
  const stopReading = useRef(null);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const stop = () => stopReading.current?.();
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [hit?.id, want?.part]);
  if (!hit) {
    return html`<${DetailTop} title="책의 Day" back=${back} />
      <div class="s-body"><div class="notice amber"><${Icon} name="info" /><div>이 QR의 단어장을 찾을 수 없어요. 책의 권과 Day 를 확인하고, 그래도 안 되면 선생님께 말씀드려 주세요.</div></div></div>`;
  }
  // 책과 같은 차례로: 세트에 적힌 차례 그대로. 책은 Day 하나를 A(앞 절반)와 B(뒤 절반) 두 단원으로 실어요 (#/vm/s1/01a, 01b)
  const part = want && want.part === 'a' ? 'A' : want && want.part === 'b' ? 'B' : '';
  const index = ctx.quizIndex({ bookUnit: { setId: hit.id, part } });
  const keys = index?.order || [];
  const label = `Day ${hit.day}${part ? ` ${part}` : ''}`;
  if (!keys.length) {
    const otherPart = part === 'A' ? 'B' : 'A';
    const hasOtherPart = part && ctx.quizIndex({ bookUnit: { setId: hit.id, part: otherPart } })?.order.length;
    return html`<${DetailTop} title=${`${hit.book} ${label}`} back=${back} />
      <div class="s-body"><div class="notice"><${Icon} name="info" /><div>이 단원에는 아직 단어가 없어요.${hasOtherPart ? ` Day ${hit.day} ${otherPart}에는 단어가 있어요.` : ''}</div></div></div>`;
  }
  const bookUnit = { setId: hit.id, part, version: index.bookVersion };
  const savedUnit = qses?.bookUnit;
  const card = Number.isInteger(qses?.pos) ? qses.q?.[qses.pos] : null;
  const canResume = card && !qses.fin && savedUnit && savedUnit.setId === hit.id && savedUnit.part === part &&
    savedUnit.version === index.bookVersion && index.map.has(card.entry || card.k);
  const startUnit = () => start({ track: 'w', mode: ctx.lab.wordMode || 'mix', bookUnit, keys, n: keys.length });
  let quizLabel = part ? '이 단원 시험 보기' : '이 Day 시험 보기';
  if (canResume) quizLabel = qses.fb ? `${qses.pos + 1}번 채점 결과 보기` : `${qses.pos + 1}번부터 이어 풀기`;
  const known = keys.filter((k) => stu.cards?.[index.map.get(k).memoryKey]?.s > 0).length;
  const sayAll = () => {
    if (reading) { stopReading.current?.(); return; }
    setReading(true);
    stopReading.current = ctx.speak(keys.map((k) => index.map.get(k).en), 0.9, () => setReading(false));
  };
  const sayWord = (word) => { stopReading.current = ctx.speak(word); };
  const WordRow = ctx.canSpeak ? 'button' : 'div';
  const studyHint = ctx.canSpeak
    ? '단어를 누르면 발음이 나와요. 다 봤으면 시험을 봐요.'
    : '이 기기에서는 발음을 재생할 수 없어요. 단어와 뜻을 읽고 시험을 봐요.';
  return html`<${DetailTop} title=${`${hit.book} ${label}`} back=${back} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">${hit.book}</div>
          <div class="sh-big">${label}, 단어 ${keys.length}개</div>
          <div class="sh-sub">${known ? `이 가운데 ${known}개를 배웠어요. ` : ''}${studyHint}</div>
        </div>
      </section>
      <div class="row" style="gap:8px;margin:12px 0">
        <button class="btn primary lg" style="flex:1" disabled=${!canResume && !keys.length} onClick=${canResume ? resume : startUnit}>${quizLabel}</button>
        ${ctx.canSpeak && html`<button class="btn secondary lg" onClick=${sayAll}>${reading ? '듣기 멈추기' : '모두 듣기'}</button>`}
      </div>
      <div class="card" style="padding:4px 16px">${keys.map((k, i) => { const w = index.map.get(k); return html`<${WordRow} type=${ctx.canSpeak ? 'button' : undefined} class="vt-res" key=${k} style=${{ width: '100%', textAlign: 'left', background: 'none', border: 0, borderBottom: '1px solid var(--line)', cursor: ctx.canSpeak ? 'pointer' : undefined }} onClick=${ctx.canSpeak ? () => sayWord(w.en) : undefined}>
        <span class="faint" style="font-size:12px;width:22px">${i + 1}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:750">${w.en}</div><div style="font-size:13px;color:var(--muted)">${w.ko}</div></div>
        ${ctx.canSpeak && html`<${Icon} name="volume" size="sm" />`}<//>`; })}</div>
    </div>`;
}

function WordDetail({ ctx, k, back }) {
  const { stu, index } = ctx;
  const w = index.map.get(k);
  if (!w) return html`<div class="s-body"><button class="btn secondary" onClick=${back}>돌아가기</button></div>`;
  const c = (stu.cards || {})[k];
  const sg = core.stageOf(c);
  return html`<${DetailTop} title="단어 자세히" back=${back} />
    <div class="s-body">
      <div style="display:flex;align-items:center;gap:12px">
        <div style="flex:1;min-width:0">
          <div class="vword" style="font-size:34px">${w.en}</div>
          <div style="font-size:15px;color:var(--ink-2);margin-top:6px"><b style="color:var(--muted);font-weight:650">${posLbl(w.pos)}</b> ${w.kl}</div>
        </div>
        <${SayBtn} ctx=${ctx} text=${w.en} />
      </div>
      <div class="vchips" style="margin-top:12px">
        <span class=${`chip sc${sg}`}>${core.STAGES[sg]}</span>
        ${w.f > 0 && html`<span class="chip sky">기출 75회 중 ${w.f}회 출현</span>`}
      </div>
      <${Memory} ctx=${ctx} c=${c} />
      <${SynAnt} w=${w} />
      <${Ety} w=${w} />
      <div class="card" style="padding:14px 16px;margin-top:12px">
        <div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:6px">어디서 만난 단어인지</div>
        ${w.from.map((f) => html`<div key=${f.id} style="display:flex;align-items:center;gap:8px;padding:5px 0;font-size:13.5px"><span class=${`chip ${f.kind === 'lecture' ? 'ivy' : f.kind === 'day' || f.kind === 'mock' ? 'sky' : 'amber'}`}>${f.kind === 'lecture' ? '강의' : f.kind === 'day' ? '기출 어휘' : f.kind === 'mock' ? '모의고사' : '선생님'}</span><span style="color:var(--ink-2)">${f.name}</span></div>`)}
        ${w.from.length > 1 && html`<div style="font-size:12px;color:var(--muted);margin-top:4px">여러 곳에 나온 단어도 하나로 합쳐서 한 번만 외워요.</div>`}
      </div>
      <${History} ctx=${ctx} hist=${((c && c.hist) || []).slice().reverse()} />
    </div>`;
}

function SentDetail({ ctx, k, back }) {
  const { stu, sindex } = ctx;
  const x = sindex.map.get(k);
  if (!x) return html`<div class="s-body"><button class="btn secondary" onClick=${back}>돌아가기</button></div>`;
  const c = (stu.scards || {})[k];
  const sg = core.stageOf(c);
  return html`<${DetailTop} title="문장 자세히" back=${back} />
    <div class="s-body">
      <div style="display:flex;align-items:flex-start;gap:12px">
        <p class="vsent" style="flex:1;min-width:0;margin:0">${x.en}</p>
        <${SayBtn} ctx=${ctx} text=${x.en} label="문장 듣기" />
      </div>
      <div class="vko-s">${x.ko}</div>
      <div class="vchips" style="margin-top:12px"><span class=${`chip sc${sg}`}>${core.STAGES[sg]}</span>${x.tag && html`<span class="chip rose">${x.tag}</span>`}${x.src && html`<span class="chip sky">${x.src}</span>`}</div>
      ${x.chunks.some((ch) => ch.k) && html`<div class="card" style="padding:12px 16px;margin-top:14px"><div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:4px">끊어 읽기</div><${Chunks} x=${x} /></div>`}
      <${Memory} ctx=${ctx} c=${c} />
      <${History} ctx=${ctx} hist=${((c && c.hist) || []).slice().reverse()} />
    </div>`;
}

// ------------------------------------------------------------ 시험
function OrderPick({ it, x, value, onChange, disabled }) {
  const toks = it.t === 'wc' ? core.chunksOf(it, x).map((c) => c.e) : x.words;
  const sel = Array.isArray(value) ? value : [];
  return html`<div>
    <div class="vans sm">${sel.map((i) => html`<button key=${i} class="vtile on" disabled=${disabled} onClick=${() => onChange(sel.filter((v) => v !== i))}>${toks[i]}</button>`)}${!sel.length && html`<span class="vans-ph">조각을 차례대로 누르세요</span>`}</div>
    <div class="vtiles sm">${it.tiles.map((i) => html`<button key=${i} class=${`vtile ${sel.includes(i) ? 'gone' : ''}`} disabled=${disabled || sel.includes(i)} onClick=${() => onChange(sel.concat([i]))}>${toks[i]}</button>`)}</div>
  </div>`;
}

const TEST_KIND = { c: '뜻 고르기', r: '영어 고르기', w: '영어 쓰기', tc: '해석 고르기', wc: '덩어리 배열', ww: '단어 배열' };
// 단어 시험 숙달: 기준이 없거나 가장 높은 점수(best, 처음이면 score)가 기준 이상
export const vocaMastered = (a, master) => !master || !a || !a.total || ((a.best ?? a.score) / a.total) * 100 >= master;
function TestView({ ctx, test, back }) {
  const { stu, day } = ctx;
  const track = test.track || 'w';
  const index = idxOf(ctx, track);
  const ck = cardsKey(track);
  const items = core.itemsFor(test, stu.sid);
  const att = test.attempts && test.attempts[stu.sid];
  // 숙달 기준(선생님이 과제 내기에서 정한 master %, 11/11): 가장 높은 점수가 기준 아래면 다시 시험을 봐요
  const resume = ctx.pendingTest?.(test.id);
  const [redo, setRedo] = useState(() => !!resume && !!att);
  const [ans, setAns] = useState(() => resume?.answers || items.map(() => null));
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const submitting = useRef(false);
  const pendingTest = useRef(resume || null);
  useEffect(() => {
    if (!att || !pendingTest.current || resume || submitting.current) return;
    pendingTest.current = null;
    setRedo(false);
    setSubmitError('');
  }, [att, resume]);
  // 찍기 구분(11/11): 답을 넣은 사이사이의 시간과 고른 보기의 화면 자리를 적어 둬요 (core.guessTest). at: 고르기 문항에서 누른 보기가 화면의 몇 번째였는지
  const tmr = useRef({ last: performance.now(), ev: [] });
  const setA = (i, v, at) => {
    if (submitting.current || pendingTest.current) return;
    const t = tmr.current;
    const now = performance.now();
    t.ev.push({ i, ms: now - t.last, ...(at !== undefined ? { at } : {}) });
    t.last = now;
    setAns((a) => { const b = a.slice(); b[i] = v; return b; });
  };
  const resetTimer = () => { tmr.current = { last: performance.now(), ev: [] }; };
  const isEmpty = (a, it) => a === null || a === '' || ((it.t === 'wc' || it.t === 'ww') && (!Array.isArray(a) || a.length < it.tiles.length));
  // 숙어 문항 사본이 불완전한 시험은 내지 못해요 (설계 stage3 6-2: 점수 저장과 복습 기록 갱신 모두 하지 않아요)
  const blocked = core.idiomBlocked(test, stu.sid);
  const submit = async () => {
    if (blocked || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setSubmitError('');
    try {
      if (!pendingTest.current) {
        const empty = items.filter((it, i) => isEmpty(ans[i], it)).length;
        if (empty && !(await confirmBox({ title: '아직 안 푼 문제가 있어요', body: `${empty}문제를 다 풀지 않았어요. 이대로 낼까요? 덜 푼 문제는 틀린 것으로 채점해요.`, ok: '그래도 내기' }))) return;
        const g = core.gradeTest(test, ans, index, stu.sid);
        const gs = core.guessTest(items, g.res, tmr.current.ev);
        const a = { day, score: g.score, total: g.total, answers: ans, secs: gs.secs, ...(gs.fl ? { fl: gs.fl, solid: gs.solid } : {}) };
        if (ctx.submitTest) {
          pendingTest.current = { ...a, testId: test.id, itemsHash: core.hash(JSON.stringify(items)), submissionId: crypto.randomUUID(), correct: g.res.map((item) => item.ok) };
        } else {
          const result = att ? { ...a, tries: (att.tries || 1) + 1, first: att.first ?? att.score, best: Math.max(att.best ?? att.score, g.score) } : a;
          ctx.saveTest({ ...test, attempts: { ...(test.attempts || {}), [stu.sid]: result } });
          ctx.save({ ...stu, [ck]: core.applyTest(stu[ck] || {}, g.res, day) });
        }
      }
      if (pendingTest.current) await ctx.submitTest(pendingTest.current);
      pendingTest.current = null;
      setRedo(false);
      window.scrollTo(0, 0);
    } catch (error) {
      setSubmitError(error instanceof TypeError ? '인터넷을 확인하고 같은 답을 다시 내 주세요.' : error.message);
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };
  // 딴 짓 경고(11/11): 시험을 푸는 동안 다른 앱이나 창으로 나가면 경고, 두 번째는 고른 답을 비우고 처음부터
  const guard = useFocusGuard({
    on: !!(ctx.focus && (!att || redo) && items.length && !pendingTest.current),
    area: 'voca',
    ref: `t:${test.id}:${att ? (att.tries || 1) + 1 : 1}`,
    label: '이 시험',
    getUndo: () => ({ answered: items.filter((it, i) => !isEmpty(ans[i], it)).length }),
    onReset: () => {
      setAns(items.map(() => null));
      resetTimer();
      window.scrollTo(0, 0);
    },
  });
  const header = html`<${TopBar} title=${test.name} back=${back} backLabel="홈으로" />`;
  if (att && !redo && !pendingTest.current) {
    const g = core.gradeTest(test, att.answers, index, stu.sid);
    const ok = vocaMastered(att, test.master);
    // 주간, 월간 평가: 마감 전에는 점수만 보여요 (문항마다 맞았는지와 정답은 평가가 끝난 뒤에)
    const evalOpen = !!test.eval && !!test.due && test.due * 1000 > Date.now();
    return html`${header}<div class="s-body">
      <div class="card" style="padding:18px;display:flex;align-items:center;gap:16px">
        <div style="flex:1"><div style="font-size:13px;color:var(--muted);font-weight:650">내 점수${att.tries > 1 ? ` (${att.tries}번째, 처음 ${att.first}/${att.total})` : ''}</div><div class="qz-big num">${att.score}<small>/${att.total}</small></div></div>
        <span class="stamp sm"><b>채점</b></span>
      </div>
      ${test.master && (ok
        ? html`<div class="notice" style="margin-top:12px"><${Icon} name="checkCircle" /><div>기준 ${test.master}점을 넘었어요. 이 시험은 숙달했어요.</div></div>`
        : html`<div class="notice amber" style="margin-top:12px"><${Icon} name="rotate" /><div>선생님 기준은 ${test.master}점이에요. 틀린 것을 아래에서 확인하고 다시 시험을 봐요.</div></div>
          <button class="btn primary block" style="margin-top:10px" onClick=${() => { setAns(items.map(() => null)); resetTimer(); setRedo(true); window.scrollTo(0, 0); }}><${Icon} name="rotate" />다시 시험 보기</button>`)}
      <div class="notice" style="margin:12px 0"><${Icon} name="info" /><div>${evalOpen ? `평가가 끝나면(${fmtDue(test.due)} 뒤) 문항마다 채점과 정답을 여기서 볼 수 있어요. ` : ''}틀린 ${track === 's' ? '문장은' : '단어는'} 내일 오늘의 복습에 다시 나오고, 단어장의 오답에도 남아요.</div></div>
      <div class="card" style=${`padding:4px 16px;${evalOpen ? 'display:none' : ''}`}>
        ${g.res.map((r, i) => { const it = items[i]; const x = core.itemView(it, index); return html`<div class="vt-res" key=${i}>
          <span class=${`chip ${r.bad ? 'amber' : r.ok ? 'ivy' : 'rose'}`}>${r.bad ? '자료 불완전' : r.ok ? '맞음' : '틀림'}</span>
          <div style="flex:1;min-width:0">${track === 's' ? html`<div class="serif" style="font-size:14px">${x ? x.en : ''}</div><div style="font-size:12.5px;color:var(--muted)">${x ? x.ko : ''}</div>` : html`<span class="serif" style="font-weight:600">${x ? x.en : r.k}</span> <span style="color:var(--muted)">${x ? x.ko : ''}</span>`}
            ${!r.ok && html`<div style="font-size:12.5px;color:#a3402c">내 답: ${r.given || '(비움)'}</div>`}</div>
          <span class="faint" style="font-size:12px;white-space:nowrap">${TEST_KIND[it.t] || ''}</span></div>`; })}
      </div>
      <button class="btn primary block lg" style="margin-top:16px" onClick=${back}>홈으로</button>
    </div>`;
  }
  const left = items.filter((it, i) => isEmpty(ans[i], it)).length;
  const retrying = !!pendingTest.current;
  const submitLabel = sending ? '저장 중' : retrying ? '같은 답 다시 내기' : '내기';
  const submitHint = sending ? '시험을 저장하고 있어요.'
    : retrying ? `답을 그대로 두고 맨 아래 '${submitLabel}'를 누르세요.` : `다 풀고 맨 아래 '${submitLabel}'를 누르세요.`;
  // 다시 볼 때(두 번째부터)는 문제 차례와 보기 차례를 바꿔요 (11/11: 답의 자리를 외워서 기준을 넘지 못하게).
  // 답은 원래 차례의 번호로 기억해서 채점과 기록은 그대로예요
  const tryNo = att ? (att.tries || 1) + 1 : 1;
  const seed = core.hash(`${test.id}:${stu.sid}:${tryNo}`);
  const idxs = items.map((_, i) => i);
  const ord = tryNo > 1 ? core.shuffle(idxs, core.rnd(seed)) : idxs;
  const optOrd = (it, i) => (tryNo > 1 && it.t !== 'mq' ? core.shuffle(it.opts.map((_, j) => j), core.rnd(seed + i + 1)) : it.opts.map((_, j) => j));
  return html`${header}<div class="s-body">
    ${guard.on && html`<${FocusNote} text="시험을 보는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 풀어요." />`}
    ${guard.modal}
    <div class="notice" style="margin-bottom:12px"><${Icon} name="info" /><div>${items.length}문항이에요.${core.perMiss(test) ? ' 내가 틀렸던 것으로만 만든 나만의 시험이에요.' : ''}${tryNo > 1 ? ' 다시 보는 시험이라 문제와 보기 차례를 바꿨어요.' : ''} ${submitHint}</div></div>
    <div class="card" style="padding:4px 16px">
      ${ord.map((i, pos) => { const it = items[i]; const x = core.itemView(it, index); if (!x || core.itemProblem(it)) return core.isIdmKey(it.k) ? html`<div class="vt-q" key=${i}><div class="qn">${pos + 1}. 이 문항 자료가 불완전해요</div></div>` : null; return html`<div class="vt-q" key=${i}>
        <div class="qn">${pos + 1}. ${it.t === 'mq' ? '책 문항' : it.t === 'c' ? ((x.cx || it.cx) ? '이 문장에서의 뜻을 고르세요' : '뜻을 고르세요') : it.t === 'r' ? '영어를 고르세요' : it.t === 'w' ? '영어로 쓰세요' : it.t === 'tc' ? '알맞은 해석을 고르세요' : '우리말에 맞게 차례대로 누르세요'}</div>
        ${it.t === 'c' && html`<div class="qw">${x.en}</div>${(x.cx || it.cx) && html`<${CxSen} cx=${x.cx || it.cx} />`}`}
        ${it.t === 'mq' && (x.mq || it.mq) && html`<div class="qk" style="font-size:14px">${(x.mq || it.mq).ask}</div><${MqStem} mq=${x.mq || it.mq} />`}
        ${it.t === 'r' && html`<div class="qk">${x.ko} ${!x.idm && html`<span style="font-size:13px;color:var(--muted);font-weight:600">(${posLbl(x.pos)})</span>`}</div>`}
        ${it.t === 'tc' && html`<div class="qs">${x.en}</div>`}
        ${(it.t === 'wc' || it.t === 'ww') && html`<div class="qk" style="font-size:15.5px">${x.ko}</div>`}
        ${it.opts && html`<div class="vopts">${optOrd(it, i).map((j, at) => html`<button key=${j} class=${`vopt ${ans[i] === j ? 'vpick' : ''} ${it.t === 'tc' || it.t === 'mq' ? 'long' : ''} ${it.t === 'r' ? 'en' : ''}`} aria-pressed=${ans[i] === j} onClick=${() => setA(i, j, at)}><span class="n">${at + 1}</span><span class="tx">${it.opts[j].t}</span></button>`)}</div>`}
        ${it.t === 'w' && html`<div class="qk">${x.ko} <span style="font-size:13px;color:var(--muted);font-weight:600">(${x.idm ? '' : `${posLbl(x.pos)}, `}${x.en.charAt(0)}로 시작)</span></div>
          <input aria-label=${`${pos + 1}번 답`} value=${ans[i] || ''} onInput=${(e) => setA(i, e.target.value)} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어로 쓰세요" />`}
        ${(it.t === 'wc' || it.t === 'ww') && html`<${OrderPick} it=${it} x=${x} value=${ans[i]} onChange=${(v) => setA(i, v)} />`}
      </div>`; })}
    </div>
    ${blocked && html`<div class="notice amber" style="margin-top:12px"><${Icon} name="info" /><div>이 시험의 숙어 문항 자료가 불완전해서 낼 수 없어요. 선생님께 알려 주세요.</div></div>`}
    ${submitError && html`<p class="notice" role="alert">${submitError}</p>`}
    <button class="btn primary block lg" style="margin-top:16px" disabled=${blocked || sending} onClick=${submit}>${submitLabel}${!sending && !retrying && left ? `, ${left}문제 남음` : ''}</button>
  </div>`;
}
export { TestView as _TestViewForCheck }; // 검사(check 브라우저)용
