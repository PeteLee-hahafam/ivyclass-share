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
  const day0 = openDay && openDay.day > 0 ? ctx.findBookDay(openDay.code, openDay.day) : null;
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
    const q = core.buildQuiz({ cards: core.cardsOf(stu, opt.track), index: idxOf(ctx, opt.track), day, seed: (Date.now() % 1e9) + 7, ...opt });
    if (!q.q.length) { toast('퀴즈에 낼 것이 없어요'); return; }
    ctx.save({ ...stu, qses: q });
    go('quiz');
    ctx.sayCard(q);
  };
  const openQuiz = (pre) => { setQuizPre(pre || null); if (qses && qses.fin) ctx.save({ ...stu, qses: null }); go('quiz'); };
  const open = (track, k) => { setDetail({ track, k }); go('detail'); };

  let page;
  const playing = (scr === 'session' && wses && !wses.fin) || (scr === 'ssession' && sses && !sses.fin) || (scr === 'quiz' && qses && !qses.fin);
  if (scr === 'session' && wses && !wses.fin) page = html`<${Play} ctx=${ctx} ses=${wses} field="ses" onQuit=${() => go('home')} onDone=${() => go('done')} />`;
  else if (scr === 'ssession' && sses && !sses.fin) page = html`<${Play} ctx=${ctx} ses=${sses} field="sses" onQuit=${() => go('home')} onDone=${() => go('sdone')} />`;
  else if (scr === 'quiz' && qses && !qses.fin) page = html`<${Play} ctx=${ctx} ses=${qses} field="qses" onQuit=${() => { ctx.save({ ...stu, qses: null }); go('quiz'); }} onDone=${() => go('quiz')} />`;
  else if (scr === 'quiz' && qses && qses.fin) page = html`<${QuizDone} ctx=${ctx} ses=${qses} again=${(keys) => startQuiz({ track: qses.track, mode: qses.mode, keys, n: keys.length })} reset=${() => ctx.save({ ...stu, qses: null })} />`;
  else if (scr === 'quiz') page = html`<${QuizHome} ctx=${ctx} preset=${quizPre} onStart=${startQuiz} />`;
  else if (scr === 'done' && wses && wses.fin) page = html`<${Done} ctx=${ctx} ses=${wses} go=${go} start=${start} />`;
  else if (scr === 'sdone' && sses && sses.fin) page = html`<${Done} ctx=${ctx} ses=${sses} go=${go} start=${start} />`;
  else if (scr === 'bday') page = html`<${BookDayPage} ctx=${ctx} hit=${day0} want=${openDay} back=${() => go('home')} start=${(keys) => startQuiz({ track: 'w', mode: lab.wordMode || 'mix', keys, n: keys.length })} />`;
  else if (scr === 'book') page = html`<${Book} ctx=${ctx} tab=${book} setTab=${setBook} filter=${filter} setFilter=${setFilter} open=${open} quiz=${openQuiz} />`;
  else if (scr === 'detail' && detail) page = detail.track === 's'
    ? html`<${SentDetail} ctx=${ctx} k=${detail.k} back=${() => go('book')} />`
    : html`<${WordDetail} ctx=${ctx} k=${detail.k} back=${() => go('book')} />`;
  else if (scr === 'test' && testId && tests.find((t) => t.id === testId)) page = html`<${TestView} ctx=${ctx} test=${tests.find((t) => t.id === testId)} back=${() => go('home')} />`;
  else page = html`<${Home} ctx=${ctx} wses=${wses} sses=${sses} start=${start} go=${go} quiz=${openQuiz} openTest=${(id) => { setTestId(id); go('test'); }} />`;

  // 학생 앱 아래 탭은 공부하는 동안 숨겨요 (app.js → student.js)
  useEffect(() => { if (ctx.onPlaying) ctx.onPlaying(!!playing); }, [!!playing]);
  useEffect(() => () => { if (ctx.onPlaying) ctx.onPlaying(false); }, []);
  // 딴 짓 경고: 오늘의 단어, 오늘의 문장, 퀴즈를 하는 동안. 두 번째는 그 공부를 첫 문제부터 다시 해요
  const field = scr === 'session' && wses && !wses.fin ? 'ses' : scr === 'ssession' && sses && !sses.fin ? 'sses' : scr === 'quiz' && qses && !qses.fin ? 'qses' : '';
  const guard = useFocusGuard({
    on: !!(ctx.focus && field),
    area: 'voca',
    ref: field ? `${ctx.dayKey}:${field}` : '',
    label: field === 'qses' ? '이 퀴즈' : field === 'sses' ? '오늘의 문장' : '오늘의 단어',
    onLeave: () => { try { window.speechSynthesis.cancel(); } catch (e) { /* 소리가 없는 기기 */ } },
    onReset: () => {
      const s0 = stu[field];
      if (s0) ctx.save({ ...stu, [field]: { ...s0, pos: 0, first: 0, again: {}, fb: null, picked: -1, fin: false } });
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
  const mine = (t) => core.itemsFor(t, stu.sid).length > 0;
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
function Play({ ctx, ses, field, onQuit, onDone }) {
  const { stu, day } = ctx;
  const track = ses.track || 'w';
  const index = idxOf(ctx, track);
  const ck = cardsKey(track);
  const card = ses.q[ses.pos];
  const x = card ? index.map.get(card.k) : null;
  const fb = ses.fb;

  const answer = (val) => {
    if (ses.fb) return;
    ctx.touch();
    const r = core.answer({ day, cards: stu[ck] || {}, index, ses }, val);
    ctx.save({ ...stu, [ck]: r.cards, [field]: r.ses });
    if (track === 'w' && r.ses.fb && card.t !== 'lc' && card.t !== 'l') ctx.speak(x.en);
  };
  const next = () => {
    ctx.touch();
    const n = core.next(ses);
    if (n.fin) {
      const done = field === 'qses' ? core.finishQuiz(stu, n, day) : core.finishDay(stu, n, day);
      ctx.save({ ...done, [field]: n });
      onDone();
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
    if (pos >= ses.q.length) { const n = { ...ses, pos, fb: null, picked: -1, fin: true }; ctx.save({ ...(field === 'qses' ? core.finishQuiz(stu, n, day) : core.finishDay(stu, n, day)), [field]: n }); onDone(); }
    else ctx.save({ ...stu, [field]: { ...ses, pos, fb: null, picked: -1 } });
  }, [ses.pos, !!x, idmWait]);
  if (idmWait) {
    const e = ctx.idiom.err;
    return html`<div class="s-body"><div class="notice amber" style="margin-top:16px"><${Icon} name="info" /><div>${e ? `숙어 자료를 불러오지 못해서 이어서 할 수 없어요. ${idiomWhy(e.message)}` : '숙어 자료를 불러오는 중이에요.'} 지금까지 한 것은 그대로 남아 있어요.
      <div class="row" style="gap:8px;margin-top:8px">${e && html`<button class="btn secondary sm" onClick=${ctx.idiom.retry}>다시 불러오기</button>`}<button class="btn ghost sm" onClick=${onQuit}>나가기</button></div></div></div></div>`;
  }
  if (!card || !x) return html`<div class="s-body"></div>`;

  const pct = Math.round((ses.pos / ses.q.length) * 100);
  const learnLbl = track === 's' ? '새 문장' : '새 단어';
  const tone = card.t === 'learn' ? 'amber' : track === 's' ? 'sky' : core.isChoice(card.t) ? 'ivy' : 'board';
  const qk = `${ses.pos}-${card.k}-${card.t}`;
  const common = { ctx, card, x, fb, ses, answer, next, key: qk };
  let body;
  if (card.t === 'learn') body = track === 's' ? html`<${LearnSent} ...${common} />` : html`<${LearnWord} ...${common} />`;
  else if (core.isChoice(card.t)) body = html`<${ChoiceQ} ...${common} />`;
  else if (card.t === 'k') body = html`<${LetterQ} ...${common} />`;
  else if (card.t === 'tm') body = html`<${MatchQ} ...${common} />`;
  else if (card.t === 'wc' || card.t === 'ww') body = html`<${OrderQ} ...${common} />`;
  else if (card.t === 'wt') body = html`<${WriteQ} ...${common} />`;
  else body = html`<${TypeQ} ...${common} />`;

  return html`<div class="vs">
    <header class="s-top">
      <button class="vback" onClick=${onQuit} aria-label=${ses.quiz ? '퀴즈 그만하기' : '그만하고 홈으로'}><${Icon} name="x" size="lg" /></button>
      <div class="vprog" role="progressbar" aria-valuenow=${pct} aria-valuemin="0" aria-valuemax="100"><i style=${`width:${pct}%`}></i></div>
      <span class="vcount num">${ses.pos + 1} / ${ses.q.length}</span>
    </header>
    <div class=${`vs-body ${fb ? 'fbpad' : ''}`}>
      <div class="vchips">
        ${ses.quiz && html`<span class="chip amber"><${Icon} name="zap" size="sm" />퀴즈</span>`}
        <span class=${`chip ${tone}`}>${card.t === 'learn' ? learnLbl : core.KIND_LABEL[card.t] || ''}</span>
        ${card.retry && html`<span class="chip rose">아까 틀린 ${track === 's' ? '문장' : '단어'}</span>`}
        ${ses.quiz && (ses.combo || 0) >= 2 && html`<span class="chip v-combo">연속 정답 ${ses.combo}</span>`}
        ${track === 's' && x.tag && card.t === 'learn' && html`<span class="chip rose">${x.tag}</span>`}
      </div>
      ${body}
    </div>
    ${fb && html`<${Feedback} ctx=${ctx} card=${card} x=${x} fb=${fb} next=${next} track=${track} quiz=${!!ses.quiz} />`}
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

function ChoiceQ({ ctx, card, x, fb, ses, answer }) {
  const t = card.t;
  const listen = t === 'lc' || t === 'tl';
  const long = t === 'tc' || t === 'tl';
  let prompt, ask;
  if (t === 'c') {
    prompt = html`<div style="margin-top:26px;display:flex;align-items:center;gap:12px"><div class="vword" style="flex:1;min-width:0">${x.en}</div><${SayBtn} ctx=${ctx} text=${x.en} /></div>`;
    ask = '알맞은 뜻을 고르세요';
  } else if (t === 'r') {
    prompt = html`<div style="margin-top:26px;font-size:13px;font-weight:650;color:var(--muted)">${posLbl(x.pos)}</div><div class="vko" style="margin-top:2px">${x.ko}</div>`;
    ask = '알맞은 영어를 고르세요';
  } else if (t === 'tc') {
    prompt = html`<div style="margin-top:22px;display:flex;align-items:flex-start;gap:12px"><p class="vsent" style="flex:1;min-width:0">${x.en}</p><${SayBtn} ctx=${ctx} text=${x.en} label="문장 듣기" /></div>`;
    ask = '알맞은 해석을 고르세요';
  } else {
    prompt = html`<div style="margin-top:26px;display:flex;flex-direction:column;align-items:center;gap:10px">
      <${SayBtn} ctx=${ctx} text=${x.en} big=${true} label="다시 듣기" />
      ${(!ctx.canSpeak || fb) && html`<div class=${t === 'tl' ? 'vsent c' : 'vword'} style=${t === 'tl' ? 'font-size:17px' : 'font-size:30px'}>${x.en}</div>`}
      ${!ctx.canSpeak && !fb && html`<div class="notice amber" style="width:100%"><${Icon} name="info" /><div>이 기기에서는 소리가 나지 않아서 글로 보여 줘요.</div></div>`}
    </div>`;
    ask = t === 'tl' ? '듣고 알맞은 해석을 고르세요' : '듣고 알맞은 뜻을 고르세요';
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
      const cls = fb ? (fb.ok ? 'okb' : 'badb') : c ? 'on' : '';
      return html`<span key=${i} class=${`vslot ${cls} ${isGhost ? 'ghost' : ''}`}>${isGhost ? target.charAt(0) : c}</span>`;
    })}
  </div>`;
}

// 단어 쓰기: s(첫 글자 보임) sx(힌트 없이) l(듣고 쓰기)
function TypeQ({ ctx, card, x: w, fb, answer, next }) {
  const t = card.t === 'b' ? 's' : card.t;
  const [typed, setTyped] = useState('');
  const inRef = useRef(null);
  useEffect(() => { if (inRef.current && ctx.touched()) { try { inRef.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } } }, []);
  const target = w.en;
  const len = target.replace(/ /g, '').length;
  const hint = t === 's' ? `${target.charAt(0)}로 시작, ${len}글자` : `${len}글자`;
  const submit = (e) => { e.preventDefault(); if (fb) next(); else if (typed.trim()) answer(typed); };
  return html`
    ${t !== 'l' && html`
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
        class=${fb ? (fb.ok ? 'okb' : 'badb') : ''} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어로 쓰세요" />
      ${!fb && html`<div style="display:flex;gap:8px;margin-top:4px">
        <button type="button" class="btn secondary lg" onClick=${() => answer(null)}>모르겠어요</button>
        <button type="submit" class="btn primary lg" style="flex:1" disabled=${!typed.trim()}>확인</button>
      </div>`}
    </form>`;
}

// 글자 맞추기: 섞인 글자를 차례대로 눌러 단어를 만들어요 (키보드로 쳐도 돼요)
function LetterQ({ ctx, card, x: w, fb, answer }) {
  const [sel, setSel] = useState([]);
  const letters = card.lt || [];
  const typed = sel.map((i) => letters[i]).join('');
  const full = sel.length === letters.length;
  const press = (i) => { if (fb || sel.includes(i) || full) return; ctx.touch(); setSel((s) => s.concat([i])); };
  const back = () => { if (!fb) setSel((s) => s.slice(0, -1)); };
  const check = () => { if (!fb && full) answer(w.en.split(' ').reduce((acc, part) => { const n = part.length; const piece = typed.slice(acc.at, acc.at + n); acc.out.push(piece); acc.at += n; return acc; }, { at: 0, out: [] }).out.join(' ')); };
  useEffect(() => {
    const onKey = (e) => {
      if (fb || e.metaKey || e.ctrlKey || e.altKey) return;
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
  const state = fb ? (fb.ok ? 'ok' : 'bad') : '';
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

// 직접 쓰기: 우리말을 보고 영어 문장을 써요
function WriteQ({ ctx, card, x, fb, answer, next }) {
  const [typed, setTyped] = useState('');
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ctx.touched()) { try { ref.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } } }, []);
  const submit = (e) => { e.preventDefault(); if (fb) next(); else if (typed.trim()) answer(typed); };
  return html`
    <div style="margin-top:22px;font-size:12.5px;font-weight:700;color:var(--muted)">이 뜻이 되게 영어로 쓰세요</div>
    <div class="vko-s" style="margin-top:4px;font-size:18px;font-weight:750;color:var(--ink)">${x.ko}</div>
    <div style="font-size:13.5px;color:var(--muted);margin-top:8px">낱말 ${x.words.length}개, '${x.words[0]}'로 시작해요. 문장부호와 대소문자는 채점하지 않아요.</div>
    <div style="flex:1;min-height:16px"></div>
    <form class="vform" onSubmit=${submit}>
      <label for="vwt">내 문장</label>
      <textarea id="vwt" ref=${ref} class=${`vta ${fb ? (fb.ok ? 'okb' : 'badb') : ''}`} value=${typed} readOnly=${!!fb} rows="4" onInput=${(e) => !fb && setTyped(e.target.value.slice(0, 600))}
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어 문장을 쓰세요"></textarea>
      ${!fb && html`<div style="display:flex;gap:8px;margin-top:4px">
        <button type="button" class="btn secondary lg" onClick=${() => answer(null)}>모르겠어요</button>
        <button type="submit" class="btn primary lg" style="flex:1" disabled=${!typed.trim()}>확인</button>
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
  const tone = fb.ok ? 'g' : fb.near ? 'a' : 'r';
  const title = fb.ok ? (fb.retry ? '이번엔 맞았어요' : typo ? '맞았어요, 철자만 확인해요' : '맞았어요')
    : t === 'tm' ? `덩어리 뜻을 ${fb.mist}번 헷갈렸어요` : fb.near ? (t === 'wt' ? '한 낱말만 달라요' : '철자 한 글자만 달라요') : fb.given ? '아쉬워요' : '정답을 보고 가요';
  const gap = fb.due - ctx.day;
  let sub;
  if (quiz) sub = fb.ok ? (fb.retry ? '좋아요, 이제 기억해요.' : '좋아요. 복습할 때가 된 것은 복습으로 쳐요.') : '조금 뒤에 다시 나오고, 내일 오늘의 복습에도 넣었어요.';
  else if (fb.ok) sub = fb.retry ? '내일 한 번 더 확인해요.' : fb.fresh ? `처음 본 ${sentTrack ? '문장' : '단어'}이에요. 내일 한 번 더 꺼내 볼게요.` : `다음 복습은 ${ctx.rel(gap)}, ${ctx.dateLbl(fb.due)}예요. 맞힐수록 간격이 길어져요.`;
  else sub = '조금 뒤에 한 번 더 나오고, 내일 다시 복습해요.';
  const ref = useRef(null);
  useEffect(() => { if (ref.current) try { ref.current.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }, []);
  const wordTyped = ['k', 's', 'sx', 'l', 'b'].includes(t);
  const sentOrder = ['wc', 'ww', 'wt'].includes(t);
  return html`<div class="vfb"><div class=${`vfb-in ${tone}`} role="status">
    <div class="ft"><span class="fi"><${Icon} name=${fb.ok ? 'check' : 'x'} /></span>${title}</div>
    ${core.isChoice(t) && !fb.ok && html`<div class="fa"><span class="lb">정답</span><b class=${t === 'r' ? 'en' : t === 'tc' || t === 'tl' ? 'kol' : ''}>${fb.target}</b></div>`}
    ${wordTyped && !fb.ok && html`<div class="fa"><span class="lb">정답</span>${(fb.dt || x.en.split('').map((c) => ({ c, bad: false }))).map((m, i) => html`<span key=${i} class=${`en ${m.bad ? 'bad1' : ''}`}>${m.c}</span>`)}</div>`}
    ${wordTyped && !fb.ok && fb.du && html`<div class="fa" style="margin-top:4px"><span class="lb">내 답</span>${fb.du.map((m, i) => html`<span key=${i} class=${`en sm ${m.bad ? 'bad2' : ''}`}>${m.c}</span>`)}</div>`}
    ${sentOrder && (!fb.ok || typo) && html`<div class="fsw"><span class="lb">정답</span><span class="e">${fb.dt ? html`<${Marks} list=${fb.dt} cls="ans" sep=${true} />` : x.en}</span></div>
      ${fb.du && html`<div class="fsw"><span class="lb">내 답</span><span class="e mine"><${Marks} list=${fb.du} cls="mine" sep=${true} /></span></div>`}`}
    <div class="fs">${sub}</div>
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

function QuizDone({ ctx, ses, again, reset }) {
  const { stu } = ctx;
  const index = idxOf(ctx, ses.track);
  const total = ses.q.filter((c) => !c.retry).length;
  const missed = Object.keys(ses.again).filter((k) => index.map.has(k));
  const pctv = total ? Math.round((ses.first / total) * 100) : 0;
  return html`<${TopBar} title="퀴즈 결과" name=${stu.name} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">퀴즈 끝!</div>
          <div class="sh-big">처음에 ${ses.first} / ${total} 맞혔어요</div>
          <div class="sh-sub">${missed.length ? '틀린 것은 다 다시 맞혔고, 내일 복습에 넣었어요.' : '하나도 안 틀렸어요. 잘 기억하고 있어요.'}</div>
        </div>
        <${Ring} value=${pctv} size=${72} stroke=${7} label=${`${pctv}%`} />
      </section>
      <div class="v-stat3">
        <div class="card"><div class="l">처음에 맞힘</div><div class="n num">${ses.first}</div></div>
        <div class="card"><div class="l">틀렸다 맞힘</div><div class="n num">${missed.length}</div></div>
        <div class="card"><div class="l">연속 정답 최고</div><div class="n num">${ses.best || 0}</div></div>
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
function BookDayPage({ ctx, hit, want, back, start }) {
  const { index, stu } = ctx;
  if (!hit) {
    return html`<${DetailTop} title="책의 Day" back=${back} />
      <div class="s-body"><div class="notice amber"><${Icon} name="info" /><div>이 QR의 단어장이 아직 우리 반에 없어요. 선생님께 말씀드려 주세요.</div></div></div>`;
  }
  // 책과 같은 차례로: 세트에 적힌 차례 그대로. 책은 Day 하나를 A(앞 절반)와 B(뒤 절반) 두 단원으로 실어요 (#/vm/s1/01a, 01b)
  const set = (ctx.allSets || {})[hit.id];
  const all = [...new Set(((set && set.words) || []).map((w) => w.k || core.keyOf(w.en)).filter((k) => k && index.map.has(k)))];
  const part = want && want.part === 'a' ? 'A' : want && want.part === 'b' ? 'B' : '';
  const keys = core.bookPart(all, part);
  // 이 Day 에 적힌 뜻 그대로 보여요 (같은 낱말이 다른 책에도 있으면 뜻이 다를 수 있어요)
  const own = new Map(((set && set.words) || []).map((w) => [w.k || core.keyOf(w.en), w]));
  const label = `Day ${hit.day}${part ? ` ${part}` : ''}`;
  if (!keys.length) {
    return html`<${DetailTop} title=${`${hit.book} ${label}`} back=${back} />
      <div class="s-body"><div class="notice amber"><${Icon} name="info" /><div>이 단어장이 우리 반에 켜져 있지 않아요. 선생님께 말씀드려 주세요.</div></div></div>`;
  }
  const known = keys.filter((k) => (stu.cards || {})[k] && stu.cards[k].s > 0).length;
  const sayAll = () => { keys.forEach((k, i) => setTimeout(() => ctx.speak(index.map.get(k).en), i * 1500)); };
  return html`<${DetailTop} title=${`${hit.book} ${label}`} back=${back} />
    <div class="s-body">
      <section class="s-hero chalkboard">
        <div style="flex:1;min-width:0">
          <div class="sh-hi">${hit.book}</div>
          <div class="sh-big">${label}, 단어 ${keys.length}개</div>
          <div class="sh-sub">${known ? `이 가운데 ${known}개를 배웠어요. ` : ''}단어를 누르면 발음이 나와요. 다 봤으면 시험을 봐요.</div>
        </div>
      </section>
      <div class="row" style="gap:8px;margin:12px 0">
        <button class="btn primary lg" style="flex:1" disabled=${!keys.length} onClick=${() => start(keys)}>${part ? '이 단원 시험 보기' : '이 Day 시험 보기'}</button>
        ${ctx.canSpeak && html`<button class="btn secondary lg" onClick=${sayAll}>모두 듣기</button>`}
      </div>
      <div class="card" style="padding:4px 16px">${keys.map((k, i) => { const w = index.map.get(k); return html`<button type="button" class="vt-res" key=${k} style="width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);cursor:pointer" onClick=${() => ctx.speak(w.en)}>
        <span class="faint" style="font-size:12px;width:22px">${i + 1}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:750">${(own.get(k) || w).en}</div><div style="font-size:13px;color:var(--muted)">${(own.get(k) || w).ko || w.ko}</div></div>
        ${ctx.canSpeak && html`<${Icon} name="volume" size="sm" />`}</button>`; })}</div>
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
  const [redo, setRedo] = useState(false);
  const [ans, setAns] = useState(() => items.map(() => null));
  // 찍기 구분(11/11): 답을 넣은 사이사이의 시간과 고른 보기의 화면 자리를 적어 둬요 (core.guessTest). at: 고르기 문항에서 누른 보기가 화면의 몇 번째였는지
  const tmr = useRef({ last: performance.now(), ev: [] });
  const setA = (i, v, at) => {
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
    if (blocked) return;
    const empty = items.filter((it, i) => isEmpty(ans[i], it)).length;
    if (empty && !(await confirmBox({ title: '아직 안 푼 문제가 있어요', body: `${empty}문제를 다 풀지 않았어요. 이대로 낼까요? 덜 푼 문제는 틀린 것으로 채점해요.`, ok: '그래도 내기' }))) return;
    const g = core.gradeTest(test, ans, index, stu.sid);
    // 찍기 구분: 걸린 시간(secs)과, 의심스러운 것이 있을 때만 fl 과 solid(의심 문항을 뺀 점수)를 같이 남겨요. 선생님 화면의 시험 결과에 보여요
    const gs = core.guessTest(items, g.res, tmr.current.ev);
    const a = { day, score: g.score, total: g.total, answers: ans, secs: gs.secs, ...(gs.fl ? { fl: gs.fl, solid: gs.solid } : {}), ...(att ? { tries: (att.tries || 1) + 1, first: att.first ?? att.score, best: Math.max(att.best ?? att.score, g.score) } : {}) };
    ctx.saveTest({ ...test, attempts: { ...(test.attempts || {}), [stu.sid]: a } });
    setRedo(false);
    ctx.save({ ...stu, [ck]: core.applyTest(stu[ck] || {}, g.res, day) });
    window.scrollTo(0, 0);
  };
  // 딴 짓 경고(11/11): 시험을 푸는 동안 다른 앱이나 창으로 나가면 경고, 두 번째는 고른 답을 비우고 처음부터
  const guard = useFocusGuard({
    on: !!(ctx.focus && (!att || redo) && items.length),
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
  if (att && !redo) {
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
  // 다시 볼 때(두 번째부터)는 문제 차례와 보기 차례를 바꿔요 (11/11: 답의 자리를 외워서 기준을 넘지 못하게).
  // 답은 원래 차례의 번호로 기억해서 채점과 기록은 그대로예요
  const tryNo = att ? (att.tries || 1) + 1 : 1;
  const seed = core.hash(`${test.id}:${stu.sid}:${tryNo}`);
  const idxs = items.map((_, i) => i);
  const ord = tryNo > 1 ? core.shuffle(idxs, core.rnd(seed)) : idxs;
  const optOrd = (it, i) => (tryNo > 1 ? core.shuffle(it.opts.map((_, j) => j), core.rnd(seed + i + 1)) : it.opts.map((_, j) => j));
  return html`${header}<div class="s-body">
    ${guard.on && html`<${FocusNote} text="시험을 보는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 풀어요." />`}
    ${guard.modal}
    <div class="notice" style="margin-bottom:12px"><${Icon} name="info" /><div>${items.length}문항이에요.${core.perMiss(test) ? ' 내가 틀렸던 것으로만 만든 나만의 시험이에요.' : ''}${tryNo > 1 ? ' 다시 보는 시험이라 문제와 보기 차례를 바꿨어요.' : ''} 다 풀고 맨 아래 '내기'를 누르세요.</div></div>
    <div class="card" style="padding:4px 16px">
      ${ord.map((i, pos) => { const it = items[i]; const x = core.itemView(it, index); if (!x || core.itemProblem(it)) return core.isIdmKey(it.k) ? html`<div class="vt-q" key=${i}><div class="qn">${pos + 1}. 이 문항 자료가 불완전해요</div></div>` : null; return html`<div class="vt-q" key=${i}>
        <div class="qn">${pos + 1}. ${it.t === 'c' ? '뜻을 고르세요' : it.t === 'r' ? '영어를 고르세요' : it.t === 'w' ? '영어로 쓰세요' : it.t === 'tc' ? '알맞은 해석을 고르세요' : '우리말에 맞게 차례대로 누르세요'}</div>
        ${it.t === 'c' && html`<div class="qw">${x.en}</div>`}
        ${it.t === 'r' && html`<div class="qk">${x.ko} ${!x.idm && html`<span style="font-size:13px;color:var(--muted);font-weight:600">(${posLbl(x.pos)})</span>`}</div>`}
        ${it.t === 'tc' && html`<div class="qs">${x.en}</div>`}
        ${(it.t === 'wc' || it.t === 'ww') && html`<div class="qk" style="font-size:15.5px">${x.ko}</div>`}
        ${it.opts && html`<div class="vopts">${optOrd(it, i).map((j, at) => html`<button key=${j} class=${`vopt ${ans[i] === j ? 'vpick' : ''} ${it.t === 'tc' ? 'long' : ''} ${it.t === 'r' ? 'en' : ''}`} aria-pressed=${ans[i] === j} onClick=${() => setA(i, j, at)}><span class="n">${at + 1}</span><span class="tx">${it.opts[j].t}</span></button>`)}</div>`}
        ${it.t === 'w' && html`<div class="qk">${x.ko} <span style="font-size:13px;color:var(--muted);font-weight:600">(${x.idm ? '' : `${posLbl(x.pos)}, `}${x.en.charAt(0)}로 시작)</span></div>
          <input aria-label=${`${pos + 1}번 답`} value=${ans[i] || ''} onInput=${(e) => setA(i, e.target.value)} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="영어로 쓰세요" />`}
        ${(it.t === 'wc' || it.t === 'ww') && html`<${OrderPick} it=${it} x=${x} value=${ans[i]} onChange=${(v) => setA(i, v)} />`}
      </div>`; })}
    </div>
    ${blocked && html`<div class="notice amber" style="margin-top:12px"><${Icon} name="info" /><div>이 시험의 숙어 문항 자료가 불완전해서 낼 수 없어요. 선생님께 알려 주세요.</div></div>`}
    <button class="btn primary block lg" style="margin-top:16px" disabled=${blocked} onClick=${submit}>내기${left ? `, ${left}문제 남음` : ''}</button>
  </div>`;
}
export { TestView as _TestViewForCheck }; // 검사(check 브라우저)용
