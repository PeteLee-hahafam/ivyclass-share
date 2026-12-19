import {
  html, useState, useEffect, useRef, api, Icon, Btn, Field, Bar, Ring, Empty, Skel, Modal, toast, toastErr, fmtDur, fmtMin, fmtDate, ago, dueLabel, initial, useRoute, go, useEvent,
} from './ui.js';
import { StudentProgress } from './progress.js';
import { StudentSchoolExams } from './schoolexam.js';
import { Player } from './player.js';
import { isStandalone, isIOS, pushSupported, pushState, pushOn, pushOff, syncPush, pushForget } from './push.js';
import { SHELF_NAME, shelfOf, lecKindTag, kindTagTitle, KIND_TAG_CLS } from './shelf.js';
import { grLectureName, grLectureSub, grLectureBase } from './grammar/book.js';
// 강의 이름: 모의고사·부교재 강의는 [풀이]·[내신] 꼬리표를 색 칸으로 (11/30 원장님, 선생님 목록과 같은 모양)
const LecTitle = ({ l }) => { const t = lecKindTag(l); return html`${t ? html`<span class=${`kd ${KIND_TAG_CLS[t]}`} title=${kindTagTitle(l)}>${t}</span>` : null}${grLectureBase(l)}`; };
import { StudentQuiz, QuizEntry, HomeworkEntry, MockEntry, StudentMock, StudentReview } from './quizview.js';
import { useFocusGuard, FocusNote, allowLeave } from './focusguard.js';
import { ChunkEntry, StudentChunks, StudentCloze, StudentOrder } from './chunkread.js';

// ------------------------------------------------------------ 시청 구간 비트맵 (1초 = 1비트)
function decodeBits(b64, n) {
  const out = new Uint8Array(Math.ceil(n / 8));
  if (!b64) return out;
  try {
    const bin = atob(b64);
    for (let i = 0; i < Math.min(bin.length, out.length); i++) out[i] = bin.charCodeAt(i);
  } catch {
    /* 잘못된 값은 빈 것으로 봐요 */
  }
  return out;
}
function encodeBits(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function StudentApp({ info, me, onLogout, preview }) {
  const hashRoute = useRoute();
  const [inner, setInner] = useState('/');
  const scrRef = useRef(null);
  const route = preview ? inner : hashRoute;
  const nav = (p, { replace = false } = {}) => {
    if (preview) {
      setInner(p);
      const scr = scrRef.current && scrRef.current.closest('.scr');
      if (scr) scr.scrollTop = 0;
    } else if (replace) location.replace('#' + p);
    else go(p);
  };
  const q = preview ? `?as=${preview}` : '';
  // 로그아웃하면 이 휴대폰으로 그 학생 숙제 알림이 더 오지 않게 해요
  const logout = async () => {
    if (!preview) await pushForget().catch(() => {});
    onLogout();
  };
  const uid = me && me.id;
  const quizScope = preview ? `pv${preview}` : uid;
  // 단어 공부를 하는 동안에는 아래 탭을 숨겨요 (voca/student.js 가 알려 줘요)
  const [studying, setStudying] = useState(false);
  const parts = route.split('?')[0].split('/');
  const rq = new URLSearchParams(route.split('?')[1] || '');
  let page;
  if (parts[1] === 'gl') page = html`<${BookLecture} cid=${parts[2]} key=${`gl${parts[2]}`} nav=${nav} />`;
  else if (parts[1] === 'watch') page = html`<${Watch} id=${parts[2]} key=${parts[2]} q=${q} nav=${nav} preview=${preview} />`;
  else if (parts[1] === 'quiz') page = html`<${StudentQuiz} id=${parts[2]} key=${`q${parts[2]}:${quizScope}`} q=${q} nav=${nav} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'hw') page = html`<${StudentQuiz} kind="hw" id=${parts[2]} key=${`h${parts[2]}:${quizScope}`} q=${q} nav=${nav} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'mock') page = html`<${StudentMock} id=${parts[2]} key=${`m${parts[2]}:${quizScope}`} q=${q} nav=${nav} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'exam') page = html`<${StudentQuiz} kind="exam" id=${parts[2]} key=${`e${parts[2]}:${quizScope}`} q=${q} nav=${nav} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'review') page = html`<${StudentReview} q=${q} nav=${nav} preview=${preview} />`;
  else if (parts[1] === 'chunks' && rq.get('m') === 'ord') page = html`<${StudentOrder} id=${parts[2]} key=${`o${parts[2]}`} q=${q} nav=${nav} preview=${preview} />`;
  else if (parts[1] === 'chunks' && rq.get('m') === 'cz') page = html`<${StudentCloze} id=${parts[2]} key=${`z${parts[2]}`} q=${q} nav=${nav} preview=${preview} />`;
  else if (parts[1] === 'chunks') page = html`<${StudentChunks} id=${parts[2]} key=${`c${parts[2]}`} q=${q} nav=${nav} preview=${preview} />`;
  else if (parts[1] === 'listen') page = html`<${ListenPage} id=${parts[2]} key=${`l${parts[2] || ''}:${uid || 0}:${preview || 0}`} q=${q} nav=${nav} info=${info} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'vm') page = html`<${VocaPage} preview=${preview} onPlaying=${setStudying} openDay=${{ code: parts[2] || '', day: parseInt(parts[3] || '0', 10) || 0, part: (/[ab]$/i.exec(parts[3] || '') || [''])[0].toLowerCase() }} key=${`vm${parts[2]}${parts[3]}`} />`;
  else if (parts[1] === 'voca') page = html`<${VocaPage} preview=${preview} onPlaying=${setStudying} openTest=${rq.get('test')} />`;
  else if (parts[1] === 'grammar' && parts[2]) page = html`<${GrammarPage} id=${parts[2]} key=${`g${parts[2]}:${rq.get('c') || ''}:${uid || 0}:${preview || 0}`} c=${rq.get('c') || ''} label=${rq.get('n') || ''} q=${q} nav=${nav} uid=${uid} preview=${preview} />`;
  else if (parts[1] === 'grammar') page = html`<${GrammarTab} key=${q} q=${q} nav=${nav} info=${info} />`;
  else if (parts[1] === 'done') page = html`<${Home} q=${q} nav=${nav} info=${info} doneOnly />`;
  else if (parts[1] === 'me') page = html`<${Me} q=${q} me=${me} info=${info} onLogout=${logout} preview=${preview} />`;
  else page = html`<${Home} key=${`home:${quizScope}`} q=${q} nav=${nav} info=${info} uid=${uid} preview=${preview} />`;
  const tab = parts[1] || '';
  const MenuItem = preview ? 'button' : 'a';
  // 듣기를 푸는 화면은 문제 푸는 화면처럼 아래 탭 없이 꽉 차게
  const full = ['quiz', 'hw', 'mock', 'exam', 'chunks', 'review'].includes(tab) || (tab === 'listen' && !!parts[2]) || (tab === 'grammar' && !!parts[2]) || (tab === 'voca' && studying);
  return html`<div class=${`sapp ${full ? 'qz' : ''}`} ref=${scrRef}>
    ${preview && html`<div class="pv-banner"><${Icon} name="eye" size="sm" />미리보기예요. 여기서 본 기록은 남지 않아요</div>`}
    ${page}
    ${!full && tab !== 'watch' && html`<nav class="s-tabbar"><div class="in">
      ${[['', 'home', '홈'], ['voca', 'bookOpen', '단어'], ['listen', 'headphones', '듣기'], ['grammar', 'book', '문법'], ['done', 'trophy', '다 본 강의'], ['me', 'user', '내 정보']].map(
        ([p, ic, label]) => html`<${MenuItem} type=${preview ? 'button' : undefined} href=${preview ? undefined : `#/${p}`}
          class=${tab === p ? 'on' : ''} aria-current=${tab === p ? 'page' : undefined}
          onClick=${preview ? () => nav('/' + p) : undefined}><${Icon} name=${ic} size="lg" />${label}</${MenuItem}>`,
      )}</div></nav>`}
  </div>`;
}

// ------------------------------------------------------------ 단어 탭 (아이비 보카마스터). 화면 코드는 처음 열 때 불러요
let vocaMod = null;
function VocaPage(props) {
  const [M, setM] = useState(vocaMod);
  useEffect(() => {
    if (!vocaMod) {
      import('./voca/app.js')
        .then((m) => {
          vocaMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div class="s-body" style="padding-top:24px"><${Skel} h=${90} mb=${16} /><${Skel} h=${60} /><${Skel} h=${60} /></div>`;
  return html`<${M.VocaStudent} ...${props} />`;
}

// ------------------------------------------------------------ 문법 문제지 풀기 (아이비 그래머). 화면 코드는 처음 열 때 불러요
let grammarMod = null;
function GrammarPage(props) {
  const [M, setM] = useState(grammarMod);
  useEffect(() => {
    if (!grammarMod) {
      import('./grammar/student.js')
        .then((m) => {
          grammarMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div class="s-body" style="padding-top:24px"><${Skel} h=${60} mb=${16} /><${Skel} h=${220} /></div>`;
  if (props.id === 'practice') return html`<${M.GrammarPractice} ...${props} />`;
  return props.id === 'wrong' ? html`<${M.WrongNote} ...${props} />` : html`<${M.GrammarSolve} ...${props} />`;
}

// 문법 문제지 카드 한 장 (홈의 '문법 문제'와 문법 탭이 같이 써요)
function dueDetail(ts, prefix = ', ') {
  return ts ? html`${prefix}<span class="s-task-date">${fmtDate(ts)}까지</span>` : null;
}

function studentDue(ts) {
  const d = dueLabel(ts);
  return d && { text: d.text, tone: d.text.startsWith('D-') ? '' : d.tone };
}

function TaskCard({ title, detail, icon, due, badge, done, featured, action = '시작하기', onClick }) {
  const dateChip = due && html`<span class=${`chip ${due.tone}`}>${due.text}</span>`;
  if (featured) return html`<button type="button" class="s-home-next" onClick=${onClick}>
    <span class="s-home-next-meta"><${Icon} name=${icon} size="sm" />먼저 할 숙제</span>
    ${dateChip}
    <strong>${title}</strong><span class="s-home-next-detail">${detail}</span>
    <span class="s-home-next-action">${action}<${Icon} name="arrowRight" size="sm" /></span>
  </button>`;
  return html`<button type="button" class=${`card s-exam ${done ? 'done' : ''}`} onClick=${onClick}>
    <span class="se-ic"><${Icon} name=${icon} /></span>
    <span class="info"><span class="st">${title}</span><span class="ss">${detail}</span></span>
    ${badge || dateChip || html`<span class="chip">풀기</span>`}
  </button>`;
}

function grCard(a, nav, featured = false) {
  const done = !!(a.me && a.me.submitted_at);
  const detail = html`${a.eval ? `${a.eval === 'month' ? '월간 평가' : '주간 평가'}, ` : ''}${a.n}문항${done ? `, ${fmtDate(a.me.submitted_at)}에 냈어요` : dueDetail(a.due_at)}${a.eval && !done ? ', 한 번만 낼 수 있어요' : ''}`;
  const badge = done && html`<span class="chip ivy num">${a.me.score}/${a.me.total}</span>`;
  return html`<${TaskCard} title=${a.title} detail=${detail} icon="book" due=${studentDue(a.due_at)} badge=${badge}
    done=${done} featured=${featured} onClick=${() => nav(`/grammar/${a.id}`)} />`;
}
const wrongCard = (nav, any) => html`<button class="card s-exam" onClick=${() => nav('/grammar/wrong')}>
  <span class="se-ic"><${Icon} name="refresh" /></span>
  <span class="info"><span class="st">문법 오답 노트</span><span class="ss">${any ? '틀린 문제를 모아 정답과 근거를 보고 다시 풀어요' : '틀린 문제가 생기면 여기에 개념별로 모여요'}</span></span>
  ${any ? html`<span class="chip rose">다시 보기</span>` : null}</button>`;

// 홈의 '듣기 숙제'와 '단어 시험' 카드 (11/11 원장님 '리스닝도 보카도 숙제로'): 아직 안 푼 것과 선생님 숙달 기준 아래라 다시 할 것.
// 다 한 것은 듣기 탭, 단어 탭에서 봐요. 목록은 홈이 강의와 함께 한 번에 받아요 (/api/student/lectures 의 hw)
// 교재 QR 로 들어온 문법 강의 (11/14): 교재 한 강의 번호로 가장 최근 강의를 찾아 바로 틀어요
export function BookLecture({ cid, nav, teacher = false }) {
  const [st, setSt] = useState('');
  useEffect(() => {
    let active = true;
    api(`/api/student/gr/lec?cid=${encodeURIComponent(cid || '')}`)
      .then((r) => {
        if (!active) return;
        if (!r.id) setSt('none');
        else if (teacher) location.replace(`#/lecture/${r.id}`);
        else nav(`/watch/${r.id}`, { replace: true });
      })
      .catch(() => { if (active) setSt('err'); });
    return () => { active = false; };
  }, [cid, teacher]);
  if (!st) return html`<div class="s-body"><${Skel} h=${200} /></div>`;
  return html`<div class="s-body"><${Empty} icon="bookOpen" title=${st === 'none' ? '이 강의는 아직 준비 중이에요' : '강의를 열 수 없어요'} action=${html`<${Btn} onClick=${() => nav('/')}>홈으로</${Btn}>`}>${st === 'none' ? '강의가 올라오면 같은 QR 로 바로 볼 수 있어요.' : '잠시 뒤에 다시 해 주세요.'}</${Empty}></div>`;
}
function hwCard(x, icon, onClick, featured) {
  // 틀린 문항 받아쓰기가 남은 듣기 숙제 (dwait): 문제는 다 풀었고 받아쓰기만 하면 끝나요
  const again = x.tried && x.master && !x.dwait;
  // 지문 듣기(문제가 없는 듣기)는 받아쓰기로 끝내요
  const size = x.passage ? `듣고 받아쓰기${x.tried ? `, 지금 ${x.best}/${x.total}줄` : ''}` : `${x.n}문항`;
  const detail = html`${x.eval ? `${x.eval === 'month' ? '월간 평가' : '주간 평가'}, 한 번만 봐요, ` : ''}${x.mine ? '나만의 문제, ' : ''}${size}${again ? `, 지금 ${x.best}/${x.total}` : ''}${x.dwait ? `, 틀린 문항 받아쓰기${x.dtotal ? ` ${x.ddone}/${x.dtotal}줄` : ''}` : ''}${dueDetail(x.due_at)}${x.note ? `, ${x.note}` : ''}`;
  const action = x.dwait ? '받아쓰기' : again ? `다시 풀기 (기준 ${x.master}점)` : '시작하기';
  const badge = (x.dwait || again) && html`<span class="chip rose">${action}</span>`;
  return html`<${TaskCard} title=${x.title} detail=${detail} icon=${icon} due=${studentDue(x.due_at)} badge=${badge}
    action=${action} featured=${featured} onClick=${onClick} />`;
}
// 내 문법 숙달도 (11/11 '매쓰홀릭처럼 숙달된 건 잘됐는지'): 지금까지 낸 문제지로 개념마다 단계를 보여요.
// 기준은 선생님 화면, 학습 보고서와 같아요 (grammar/levels.js). 찍은 것 같은 답은 맞힌 것으로 치지 않아요
function GrammarLevels({ q, nav }) {
  const [d, setD] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([api(`/api/student/gr/levels${q}`), import('./grammar/levels.js')])
      .then(([r, L]) => {
        if (!alive) return;
        const m = [...L.eventsFromMarks(r.marks, r.qs).values()][0] || new Map();
        const rows = [];
        for (const [c, ev] of m) {
          const lv = r.cl[c] ? L.levelOf(ev) : null;
          if (lv && lv.lv !== 'few') rows.push({ c, label: r.cl[c][0], ...lv });
        }
        setD({ rows });
      })
      .catch(() => alive && setD({ rows: [] }));
    return () => {
      alive = false;
    };
  }, [q]);
  if (!d || !d.rows.length) return null;
  const pick = (...lv) => d.rows.filter((r) => lv.includes(r.lv));
  const weak = pick('weak', 'work').sort((a, b) => a.o / a.n - b.o / b.n || b.n - a.n);
  const check = pick('check').sort((a, b) => b.n - a.n);
  const ok = pick('ok');
  const firm = pick('firm');
  // 더 연습할 개념, 한 번 더 확인할 개념은 그 개념 문제를 스스로 풀어 보는 '연습'으로 이어져요 (점수에는 안 들어가요)
  const practice = (r) => nav && html`<button type="button" class="btn secondary sm glv-go" onClick=${() => nav(`/grammar/practice?c=${encodeURIComponent(r.c)}&n=${encodeURIComponent(r.label)}`)}>연습</button>`;
  const row = (r, note, go) => html`<li class=${`glv ${r.lv}`}><span class="glv-t"><b>${r.label}</b>${note ? html`<small>${note}</small>` : null}</span><span class="glv-n num">${r.o}/${r.n}</span>${go ? practice(r) : null}</li>`;
  const cut = (list, n) => (all ? list : list.slice(0, n));
  const hidden = weak.length - cut(weak, 5).length + check.length - cut(check, 3).length + ok.length - cut(ok, 3).length;
  return html`<div class="sec-h">내 문법 숙달도</div>
    <div class="card glv-card">
      <div class="glv-sum"><span class="firm"><b class="num">${firm.length}</b>완전 숙달</span><span class="ok"><b class="num">${ok.length}</b>숙달</span><span class="check"><b class="num">${check.length}</b>한 번 더 확인</span><span class="weak"><b class="num">${weak.length}</b>더 연습</span></div>
      ${weak.length > 0 && html`<div class="glv-h">더 연습할 개념<small>연습을 눌러 그 개념 문제를 더 풀어 봐요</small></div><ul class="glv-list">${cut(weak, 5).map((r) => row(r, r.lv === 'work' ? '절반 넘게 맞혀요. 조금만 더 하면 돼요' : '', true))}</ul>`}
      ${check.length > 0 && html`<div class="glv-h">한 번 더 확인할 개념</div><ul class="glv-list">${cut(check, 3).map((r) => row(r, r.solid < r.o ? '너무 빨리 고른 답은 맞힌 것으로 치지 않아요. 끝까지 읽고 풀어요' : r.n < 4 ? '문항이 적어요. 조금 더 풀면 숙달이에요' : '다음에 한 번 더 맞히면 숙달이에요', true))}</ul>`}
      ${ok.length > 0 && html`<div class="glv-h">숙달한 개념<small>다른 날 한 번 더 맞히면 완전 숙달이에요</small></div><ul class="glv-list">${cut(ok, 3).map((r) => row(r, ''))}</ul>`}
      ${firm.length > 0 && html`<div class="glv-h">완전 숙달</div><div class="glv-firm">${firm.map((r) => html`<span>${r.label}</span>`)}</div>`}
      ${hidden > 0 && html`<button class="btn link" style="margin-top:8px" onClick=${() => setAll(true)}>개념 ${hidden}개 더 보기</button>`}
      <p class="faint" style="font-size:12.5px;margin:10px 0 0">숫자는 지금까지 맞힌 문항 수와 푼 문항 수예요. 서로 다른 날에 맞혀야 완전 숙달이에요.</p>
    </div>`;
}

// 문법 탭 (아이비 그래머, 11/10 원장님 '문법이 안 보여요'): 받은 문법 문제지(풀 것, 푼 것)와 오답 노트를 늘 보여요.
// 홈의 '문법 문제'는 풀 것이나 최근에 푼 것이 있을 때만 나와요
function GrammarTab({ q, nav, info }) {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api(`/api/student/gr${q}`)
      .then((d) => {
        if (!active) return;
        if (Array.isArray(d?.list)) setList(d.list);
        else setFailed(true);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [q, attempt]);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  const all = list || [];
  const todo = all.filter((a) => a.mode === 'app' && !(a.me && a.me.submitted_at) && !a.closed);
  const done = all.filter((a) => a.me && a.me.submitted_at).sort((a, b) => b.me.submitted_at - a.me.submitted_at);
  const wrong = done.some((a) => a.me.score < a.me.total);
  return html`<${TopBar} info=${info} title="문법" />
    <div class="s-body">
      ${!list && !failed ? html`<div style="padding-top:8px"><${Skel} h=${64} mb=${12} /><${Skel} h=${64} mb=${12} /><${Skel} h=${64} /></div>`
        : html`<div class="sec-h">풀 문제지 ${todo.length > 0 && html`<span class="num">${todo.length}</span>`}</div>
          ${failed ? html`<${Empty} icon="wifiOff" title="문법 문제지를 불러오지 못했어요" action=${html`<${Btn} onClick=${retry}>다시 시도</${Btn}>`} />`
            : todo.length ? todo.map((a) => grCard(a, nav)) : html`<div class="card pad muted" style="font-size:14.5px">지금 풀 문법 문제지가 없어요. 선생님이 문제지를 내면 여기에 나와요.</div>`}
          <div class="sec-h">오답 노트</div>
          ${wrongCard(nav, wrong)}
          ${done.length > 0 && html`<${GrammarLevels} q=${q} nav=${nav} />`}
          ${done.length > 0 && html`<div class="sec-h">푼 문제지 <span class="num">${done.length}</span></div>${done.map((a) => grCard(a, nav))}`}`}
    </div>`;
}

// ------------------------------------------------------------ 듣기 탭 (아이비 리스닝). 화면 코드는 처음 열 때 불러요
let listenMod = null;
function ListenPage(props) {
  const [M, setM] = useState(listenMod);
  useEffect(() => {
    if (!listenMod) {
      import('./listen/student.js')
        .then((m) => {
          listenMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div class="s-body" style="padding-top:24px"><${Skel} h=${90} mb=${16} /><${Skel} h=${60} /><${Skel} h=${60} /></div>`;
  return props.id ? html`<${M.ListenTest} ...${props} />` : html`<${M.ListenHome} ...${props} />`;
}

function TopBar({ info, title, right }) {
  return html`<header class="s-top">
    <div class="brand-s"><div class="mark">${info.logo_url ? html`<img src=${info.logo_url} alt="" />` : html`<${Icon} name="penLine" size="sm" />`}</div>${title || info.app_name}</div>
    <span class="spacer"></span>${right}
  </header>`;
}

function Thumb({ l, done }) {
  return html`<span class="thumb">
    ${l.has_thumb ? html`<img src=${`/media/lecture/${l.id}/thumb`} alt="" loading="lazy" />` : html`<span class="tt"></span>`}
    ${done ? html`<${Stamp} small />` : html`<span class="pi"><span><${Icon} name="play" size="sm" /></span></span>`}
  </span>`;
}

function LectureCard({ l, nav, featured }) {
  const d = studentDue(l.due_at);
  const done = !!l.completed_at;
  // 문법 강의, 구문 강의는 카드에 자료실 이름도 (모의고사는 출처에 시험 이름이 있어요)
  const sh = shelfOf(l);
  const meta = [(sh === 'grammar' || sh === 'syntax') && SHELF_NAME[sh], fmtMin(l.duration)].filter(Boolean).join(', ');
  if (featured) {
    const description = [grLectureSub(l), meta].filter(Boolean).join(', ');
    const detail = html`${description}${dueDetail(l.due_at, description ? ', ' : '')}`;
    return html`<${TaskCard} featured title=${html`<${LecTitle} l=${l} />`} detail=${detail} icon="video" due=${d}
      action=${l.percent > 0 ? `이어 보기 ${l.percent}%` : '시작하기'} onClick=${() => nav(`/watch/${l.id}`)} />`;
  }
  // 출처를 먼저 써요 (모의고사 몇 번, 교과서 몇 과로 찾기 쉽게)
  return html`<button type="button" class=${`card s-card ${done ? 'done' : ''}`} onClick=${() => nav(`/watch/${l.id}`)}>
    <${Thumb} l=${l} done=${done} />
    <span class="info">
      <span class="st"><${LecTitle} l=${l} /></span>
      ${grLectureSub(l) && html`<span class="sk2 ellipsis">${grLectureSub(l)}</span>`}
      ${meta && html`<span class="ss ellipsis">${meta}</span>`}
      ${((l.quiz_n > 0 && (l.quiz_score !== null || done)) || (l.hw_n > 0 && (l.hw_score !== null || done))) && html`<span class="s-chips">
        ${l.quiz_n > 0 && (l.quiz_score !== null || done) && html`<span class=${`chip ${l.quiz_score !== null ? 'ivy' : 'amber'}`}><${Icon} name="circleHelp" size="sm" />${l.quiz_score !== null ? `확인 문제 ${l.quiz_score}/${l.quiz_total}` : '확인 문제 안 풀었어요'}</span>`}
        ${l.hw_n > 0 && (l.hw_score !== null || done) && html`<span class=${`chip ${l.hw_score !== null ? 'ivy' : 'amber'}`}><${Icon} name="clipboard" size="sm" />${l.hw_score !== null ? `숙제 ${l.hw_score}/${l.hw_total}` : '숙제 안 냈어요'}</span>`}</span>`}
      ${done ? html`<span class="faint" style="font-size:12.5px">${fmtDate(l.completed_at)}에 다 봤어요</span>`
        : html`${l.percent > 0 && html`<span class="row" style="gap:8px"><span style="flex:1"><${Bar} value=${l.percent} thin as="span" /></span><span class="num" style="font-size:12.5px;font-weight:800">${l.percent}%</span></span>`}
          <span class="faint" style="font-size:12px">${l.percent > 0 ? `${fmtDur(l.last_pos)}부터 이어 보기` : '아직 안 봤어요'}</span>`}
    </span>
    ${!done && !l.closed && d && html`<span class=${`due-note ${d.tone}`}>${d.text}</span>`}
  </button>`;
}

// 강의는 다 봤는데 숙제를 아직 안 낸 강의 한 줄 (누르면 숙제가 바로 열려요)
function LecHwCard({ l, nav, featured }) {
  const detail = html`강의는 다 봤어요, 숙제 ${l.hw_n}문항${dueDetail(l.due_at)}`;
  return html`<${TaskCard} title=${html`<${LecTitle} l=${l} />`} detail=${detail} icon="clipboard" due=${studentDue(l.due_at)}
    featured=${featured} onClick=${() => nav(`/hw/${l.id}`)} />`;
}

// 선생님이 낸 시험 한 줄 (풀기, 점수, 마감)
function ExamCard({ e, nav, featured }) {
  const done = e.score !== null;
  const detail = html`${e.n}문항${done ? `, ${fmtDate(e.done_at)}에 냈어요` : e.closed ? ', 마감됐어요' : dueDetail(e.due_at)}`;
  const badge = done ? html`<span class="chip ivy num">${e.score}/${e.total}</span>` : e.closed && html`<span class="chip">마감</span>`;
  return html`<${TaskCard} title=${e.title} detail=${detail} icon="clipboardCheck" due=${studentDue(e.due_at)} badge=${badge}
    done=${done} featured=${featured} onClick=${() => nav(`/exam/${e.id}`)} />`;
}

// ------------------------------------------------------------ 홈 인사: 들어올 때마다 바뀌는 응원 한마디
// 늘 쓰는 말에 지금 시간, 요일, 남은 숙제(강의, 문법, 듣기, 단어, 시험)에 맞는 말을 섞어서 고르고, 바로 전에 본 말은 빼요
const CHEERS = [
  '오늘도 파이팅!',
  '한 강의씩 차근차근, 오늘도 파이팅!',
  '어제보다 한 걸음 더! 오늘도 응원할게.',
  '꾸준함이 실력이 돼. 오늘도 한 강의 해 보자!',
  '오늘 배운 문장 하나가 시험 날 큰 힘이 돼.',
  '천천히 해도 괜찮아. 멈추지만 않으면 돼.',
  '영어는 매일 조금씩! 오늘도 같이 가 보자.',
  '오늘의 10분이 쌓여서 큰 실력이 돼.',
  '할 수 있어! 선생님이 늘 응원하고 있어.',
  '집중 모드 켜고, 오늘도 멋지게 끝내 보자!',
  '모르는 건 괜찮아. 한 번 더 보면 내 것이 돼.',
  '오늘도 와 줘서 고마워. 파이팅!',
  '작은 성공이 모이면 큰 실력이 돼.',
  '문장 하나하나 정확하게, 오늘도 잘할 거야.',
  '끝까지 보는 사람이 결국 이겨. 파이팅!',
  '오늘도 영어 실력 한 칸 올려 보자!',
  '잘하고 있어. 지금처럼만 해 보자!',
  '해석이 술술 되는 그날까지, 오늘도 파이팅!',
  '오늘 공부한 너, 내일은 더 잘할 거야.',
  '단어 하나, 문장 하나가 모여 1등급이 돼.',
];
const CHEER_TIME = [
  [5, 11, ['좋은 아침! 상쾌하게 한 강의로 시작해 볼까?', '아침 공부는 머리에 쏙쏙 들어와. 오늘도 파이팅!']],
  [11, 18, ['오후에도 힘내자! 딱 한 강의만 해 보자.', '점심 먹고 졸리지? 강의 하나로 잠 깨우자!']],
  [18, 23, ['오늘 하루도 수고 많았어. 마무리로 한 강의 어때?', '저녁 먹고 딱 한 강의, 오늘의 마무리!']],
];
const CHEER_NIGHT = ['늦은 시간까지 대단해! 너무 무리하지는 말자.', '오늘은 하나만 보고 푹 자자. 잠도 실력이야.'];
export function cheerLine({ total = 0, todo = 0, dueSoon = false, overdue = false, exams = 0 } = {}, when = new Date(), rand = Math.random) {
  const h = when.getHours();
  const day = when.getDay();
  const pool = [...CHEERS];
  const t = CHEER_TIME.find(([a, b]) => h >= a && h < b);
  pool.push(...(t ? t[2] : CHEER_NIGHT));
  if (day === 1) pool.push('새로운 한 주 시작! 이번 주도 같이 힘내 보자.');
  if (day === 5) pool.push('금요일이다! 강의 하나 끝내고 기분 좋게 쉬자.');
  if (day === 0 || day === 6) pool.push('주말에도 들어오다니 정말 멋지다!', '주말엔 가볍게 한 강의만, 어때?');
  // 지금 상황에 맞는 말은 더 자주 나와요
  const now = [];
  if (total > 0 && todo === 0) now.push('할 일을 다 끝냈네! 오늘 최고야.', '다 끝냈다니 정말 대단해. 복습도 한 번 해 볼까?');
  if (overdue) now.push('마감이 지난 숙제가 있어. 지금 바로 끝내 보자!');
  else if (dueSoon) now.push('마감이 얼마 안 남은 숙제가 있어. 그것부터 끝내 보자!');
  if (exams > 0) now.push('기다리는 시험이 있어. 차분하게 풀어 보자!');
  const all = [...pool, ...now, ...now, ...now];
  let last = '';
  try {
    last = localStorage.getItem('ivy.cheer') || '';
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
  const left = all.filter((x) => x !== last);
  const pick = left[Math.floor(rand() * left.length)] || all[0];
  try {
    localStorage.setItem('ivy.cheer', pick);
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
  return pick;
}

// ------------------------------------------------------------ 안 끝낸 숙제 경고 창
// 학생 앱을 열 때 마감이 지났거나 곧 마감인 숙제를 아직 안 끝냈으면 띄워요 (서버가 고른 data.alerts, src/alerts.js).
// 같은 경고는 6시간에 한 번만, 새 숙제가 늦어지거나 새로 곧 마감이 되면 바로 다시 띄워요. 띄우면 서버에 '경고를 봤어요'를 알려요
const WARN_EVERY = 6 * 3600 * 1000;
const warnKey = (a) => `${a.id}:${a.late ? 1 : 0}`;
function warnDue(alerts, key) {
  if (!alerts || !alerts.length) return false;
  if (!key) return true;
  let last = {};
  try {
    last = JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {
    /* 기억하지 못하면 띄워요 */
  }
  const seen = new Set(last.keys || []);
  return alerts.some((a) => !seen.has(warnKey(a))) || Date.now() - (last.at || 0) > WARN_EVERY;
}
function warnShown(alerts, key) {
  try {
    if (key) localStorage.setItem(key, JSON.stringify({ at: Date.now(), keys: alerts.map(warnKey) }));
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
  // 경고 창을 본 기록은 강의 과제만 남겨요 (문법, 듣기, 단어 시험, 시험 경고는 번호가 글자예요)
  const ids = alerts.map((a) => a.id).filter((id) => typeof id === 'number');
  if (ids.length) api('/api/student/alerts/seen', { method: 'POST', body: { ids } }).catch(() => {});
}

function HwWarn({ alerts, nav, preview, onClose }) {
  const late = alerts.filter((a) => a.late).length;
  const shown = alerts.slice(0, 4);
  const open = (a) => {
    onClose();
    nav(a.path || (a.watch ? `/watch/${a.id}` : `/hw/${a.id}`));
  };
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!preview && pushSupported() && Notification.permission !== 'denied') pushState().then((st) => setAsk(st === 'off')).catch(() => {});
  }, []);
  const turnOn = async () => {
    try {
      await pushOn();
      toast('숙제 알림을 켰어요');
      setAsk(false);
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<${Modal} title=${late ? '마감이 지난 숙제가 있어요' : '마감이 다가오는 숙제가 있어요'} onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>나중에 할게요</${Btn}><${Btn} kind="primary" icon="play" onClick=${() => open(alerts[0])}>지금 할게요</${Btn}>`}>
    <p class="hw-lead">${late ? `마감이 지난 숙제 ${late}개${alerts.length > late ? `, 곧 마감인 숙제 ${alerts.length - late}개` : ''}를 아직 안 끝냈어요. 지금 끝내 볼까요?` : '곧 마감인 숙제를 아직 안 끝냈어요. 미리 끝내 두면 마음이 편해요.'}</p>
    <ul class="hw-warn">${shown.map((a) => html`<li><button class=${`hw-w ${a.late ? 'late' : 'soon'}`} onClick=${() => open(a)}>
      <span class="hw-ic"><${Icon} name=${a.late ? 'alert' : 'clock'} size="sm" /></span>
      <span class="hw-tx">${a.source && html`<small class="ellipsis">${a.source}</small>`}<b>${a.title}</b><span class="hw-st">${a.due_text}. ${a.need_text}.</span></span>
      <${Icon} name="chevronRight" size="sm" /></button></li>`)}</ul>
    ${alerts.length > shown.length && html`<div class="faint" style="font-size:13px;margin-top:8px">그 밖에 ${alerts.length - shown.length}개가 더 있어요. 홈에서 볼 수 있어요.</div>`}
    ${ask && html`<div class="hw-push"><${Icon} name="bell" size="sm" /><span>마감 전에 휴대폰 알림으로도 알려 줄까요?</span><button class="btn link" onClick=${turnOn}>알림 받기</button></div>`}
  </${Modal}>`;
}

// 홈 위쪽 '숙제 알림 받기' (아직 안 켰을 때만, 괜찮아요를 누르면 일주일 동안 안 보여요)
function PushAsk() {
  const [st, setSt] = useState('');
  useEffect(() => {
    let hide = false;
    try {
      hide = Date.now() - Number(localStorage.getItem('ivy.pushask.no') || 0) < 7 * 86400000;
    } catch {
      /* 기억하지 못하면 보여요 */
    }
    if (!hide && pushSupported()) pushState().then(setSt).catch(() => {});
  }, []);
  // 경고 창이나 내 정보에서 켜면 이 칸도 닫혀요
  useEvent('ivy:push', () => pushState().then((x) => setSt((cur) => (cur === 'off' ? x : cur))).catch(() => {}));
  if (st !== 'off') return null;
  const no = () => {
    try {
      localStorage.setItem('ivy.pushask.no', String(Date.now()));
    } catch {
      /* 기억하지 못해도 괜찮아요 */
    }
    setSt('');
  };
  const on = async () => {
    try {
      await pushOn();
      toast('숙제 알림을 켰어요');
      setSt('on');
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<div class="card push-ask"><span class="pa-ic"><${Icon} name="bell" /></span>
    <div class="pa-tx"><b>숙제 알림 받기</b><span>마감이 다가오거나 지난 숙제를 휴대폰 알림으로 알려 줄게요.</span></div>
    <div class="pa-b"><${Btn} kind="primary" size="sm" onClick=${on}>알림 받기</${Btn}><${Btn} kind="ghost" size="sm" onClick=${no}>괜찮아요</${Btn}></div></div>`;
}

// ------------------------------------------------------------ 홈 / 다 본 강의
function Home({ q, nav, info, doneOnly, uid, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [warn, setWarn] = useState(null);
  const cheer = useRef('');
  const warnedOnce = useRef(false);
  const load = () => api(`/api/student/lectures${q}`).then((d) => { setData(d); setErr(null); }).catch(setErr);
  useEffect(() => {
    load();
    const onVis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [q]);
  // 경고 창: 미리보기에서는 선생님이 보시게 한 번 띄우고, 학생 앱에서는 6시간에 한 번 (새 경고면 바로)
  const alerts = (data && data.alerts) || [];
  useEffect(() => {
    if (doneOnly || !alerts.length || warn) return;
    if (preview) {
      if (!warnedOnce.current) setWarn(alerts);
      warnedOnce.current = true;
      return;
    }
    // 같은 기기에서 다른 학생이 보면 그 학생에게도 경고를 띄워요.
    const key = Number.isSafeInteger(uid) && uid > 0 ? `ivy.warned.${uid}` : null;
    if (warnDue(alerts, key)) {
      warnShown(alerts, key);
      setWarn(alerts);
    }
  }, [data]);
  useEffect(() => {
    if (!preview && uid && data) syncPush(uid).catch(() => {});
  }, [!!data]);
  if (err && !data) return html`<${TopBar} info=${info} /><div class="s-body"><${Empty} icon="wifiOff" title="불러오지 못했어요" action=${html`<${Btn} onClick=${load}>다시 시도</${Btn}>`}>${err.message}</${Empty}></div>`;
  if (!data) return html`<${TopBar} info=${info} /><div class="s-body"><${Skel} h=${60} mb=${18} /><${Skel} h=${96} mb=${18} /><${Skel} h=${84} /><${Skel} h=${84} /></div>`;
  const all = data.lectures;
  const todo = all.filter((l) => !l.completed_at && !l.closed);
  const archived = all.filter((l) => !l.completed_at && l.closed);
  const done = all.filter((l) => l.completed_at);
  // 강의는 다 봤는데 숙제를 안 낸 것도 남은 숙제예요 (11/11: 선생님 과제 화면과 경고 창은 안 끝낸 것으로 세는데 홈에서는 빠져 있었어요).
  // 선생님이 목록에서 지운 과제는 빼요
  const hwTodo = done.filter((l) => l.hw_n > 0 && l.hw_score === null && !l.closed).sort((a, b) => (a.due_at || 9e12) - (b.due_at || 9e12));
  // 시험: 풀 것 먼저(마감 가까운 차례), 그다음 푼 것(최근 2주), 마감된 것은 빼요
  const exams = data.exams || [];
  const exTodo = exams.filter((e) => e.score === null && !e.closed).sort((a, b) => (a.due_at || 9e12) - (b.due_at || 9e12));
  const exDone = exams.filter((e) => e.score !== null);
  const exRecent = exDone.filter((e) => e.done_at > Date.now() / 1000 - 14 * 86400);
  const name = data.student.name;
  const firstName = name.length >= 3 ? name.slice(1) : name;
  // 안녕, 하준아! (선생님이 정한 부를 이름이 있으면 그것으로)
  const hi = `안녕, ${data.student.call || firstName}!`;
  // 강의 말고 받은 숙제 (11/11): 문법 문제지, 듣기, 단어 시험. 아직 안 했거나 숙달 기준 아래인 것
  const hw = data.hw || { grammar: [], listen: [], voca: [] };
  const byDue = (a, b) => (a.due_at || 9e12) - (b.due_at || 9e12);
  const grTodo = hw.grammar.filter((x) => x.todo).sort(byDue);
  const lsTodo = hw.listen.filter((x) => x.todo).sort(byDue);
  const vcTodo = hw.voca.filter((x) => x.todo).sort(byDue);
  // 오답 노트 카드: 틀린 문제가 있는 문제지가 있을 때 (아직 안 끝난 평가는 정답을 가려서 빼요)
  const evalOpen = (x) => x.eval && !x.closed && !(x.due_at && x.due_at * 1000 < Date.now());
  const grWrong = hw.grammar.some((x) => x.done && !evalOpen(x) && x.total > 0 && x.score < x.total);
  const leftAll = [...todo, ...hwTodo, ...exTodo, ...grTodo, ...lsTodo, ...vcTodo];
  // 복습 퀴즈: 지금 복습할 강의 수 (숙제는 아니라서 남은 숙제에는 안 넣어요)
  const rvN = (data.review && data.review.n) || 0;
  // 끊어 읽기 연습: 다 봤는데 아직 연습을 안 한 강의 (최근에 다 본 것부터. 숙제는 아니에요)
  const ckTodo = data.chunks || [];
  const leftN = leftAll.length;
  // 끝낸 숙제: 다 본 강의, 푼 시험, 낸 문법 문제지, 기준을 넘긴 듣기와 단어 시험
  const doneN = done.length - hwTodo.length + exDone.length + hw.grammar.filter((x) => x.done).length + hw.listen.filter((x) => x.tried && !x.todo && !x.stuck).length + hw.voca.filter((x) => x.tried && !x.todo).length;
  const anyN = all.length - archived.length + exams.length + hw.grammar.length + hw.listen.length + hw.voca.length;
  const lateN = leftAll.filter((x) => !x.closed && x.due_at && x.due_at * 1000 < Date.now()).length;
  // 응원 한마디는 그대로 둬요 (11/30 원장님 '응원문구는 그대로'): 인사 아래 한 줄
  if (!doneOnly && !cheer.current) {
    const left = (l) => l.due_at * 1000 - Date.now();
    const dues = leftAll.filter((l) => l.due_at);
    cheer.current = cheerLine({ total: anyN, todo: leftN, overdue: dues.some((l) => left(l) < 0), dueSoon: dues.some((l) => left(l) >= 0 && left(l) < 36 * 3600000), exams: exTodo.length });
  }
  const right = html`<button class="s-me" onClick=${() => nav('/me')} aria-label=${`${name}, 내 정보`}><${Icon} name="user" size="sm" /><span>${name}</span></button>`;
  if (doneOnly) {
    return html`<${TopBar} info=${info} title="다 본 강의" right=${right} />
      <div class="s-body">
        ${done.length ? doneShelves(done).map(([t, ls], i) => html`<div class="sec-h" style=${i ? 'margin-top:22px' : ''}>${t} <span class="num">${ls.length}</span></div>${ls.map((l) => html`<${LectureCard} l=${l} nav=${nav} />`)}`)
          : html`<div class="card" style="margin-top:8px"><${Empty} icon="trophy" title="아직 다 본 강의가 없어요">강의를 끝까지 보면 여기에 모여요.</${Empty}></div>`}
        ${exDone.length > 0 && html`<div class="sec-h" style="margin-top:22px">푼 시험 <span class="num">${exDone.length}</span></div>${exDone.map((e) => html`<${ExamCard} e=${e} nav=${nav} />`)}`}
      </div>`;
  }
  const sections = [
    // 선생님이 지정한 레벨테스트 (12/1): 누르면 시험 화면으로 가요. 점수가 아니라 레벨을 보는 시험이라 남은 숙제 수에는 넣지 않아요
    ...(data.lt && !preview ? [{ title: '레벨테스트', items: [data.lt], icon: 'clipboardCheck', card: (x, first) => html`<${TaskCard} featured=${first} title="영어 레벨테스트" detail=${`선생님이 정해 준 시험이에요, ${x.mods.length}개 영역`} icon="clipboardCheck" action="시작하기" onClick=${() => { location.href = `/lt?a=${x.id}`; }} />` }] : []),
    { title: '시험', items: exTodo, icon: 'clipboardCheck', card: (e, first) => html`<${ExamCard} e=${e} nav=${nav} featured=${first} />` },
    { title: '해야 할 강의', items: todo.sort(byDue), icon: 'video', card: (l, first) => html`<${LectureCard} l=${l} nav=${nav} featured=${first} />` },
    { title: '강의 숙제', items: hwTodo, icon: 'clipboard', card: (l, first) => html`<${LecHwCard} l=${l} nav=${nav} featured=${first} />` },
    { title: '문법 문제', items: grTodo, icon: 'book', card: (a, first) => grCard({ ...a, me: null }, nav, first) },
    { title: '듣기 숙제', items: lsTodo, icon: 'headphones', card: (a, first) => hwCard(a, 'headphones', () => nav(`/listen/${a.id}`), first) },
    { title: '단어 시험', items: vcTodo, icon: 'clipboardCheck', card: (a, first) => hwCard(a, 'clipboardCheck', () => nav(`/voca?test=${encodeURIComponent(a.id)}`), first) },
  ].filter((s) => s.items.length).sort((a, b) => byDue(a.items[0], b.items[0]));
  const [firstSection] = sections;
  return html`<${TopBar} info=${info} right=${right} />
    <div class="s-body s-home">
      ${anyN > 0 ? html`<section class="s-hero s-home-hero chalkboard">
        <div class="s-home-summary">
          <div>
            <div class="sh-hi">${hi}</div>
            <div class="sh-cheer">${cheer.current}</div>
            <h1 class="sh-big">${leftN ? `남은 숙제 ${leftN}개` : '숙제를 모두 끝냈어요'}</h1>
            <p class="sh-sub">${lateN ? `마감이 지난 숙제 ${lateN}개` : leftN ? `지금까지 ${doneN}개 끝냈어요` : '새 숙제가 오면 여기에 나타나요.'}</p>
          </div>
          ${doneN + leftN > 0 && html`<div aria-hidden="true"><${Ring} value=${(doneN / (doneN + leftN)) * 100} size=${64} stroke=${5} label=${`${doneN}/${doneN + leftN}`} /></div>`}
        </div>
        ${firstSection && firstSection.card(firstSection.items[0], true)}
      </section>` : html`<div class="hello"><h2>${hi}</h2><p>${cheer.current}</p></div>`}
      ${!data.student.class_name ? html`<div class="notice amber" style="margin-bottom:16px"><${Icon} name="info" /><div>아직 반이 정해지지 않았어요. 선생님께 말씀드려 주세요.</div></div>` : null}
      ${warn && html`<${HwWarn} alerts=${warn} nav=${nav} preview=${preview} onClose=${() => setWarn(null)} />`}
      ${sections.map((s) => {
        const items = s === firstSection ? s.items.slice(1) : s.items;
        return items.length > 0 && html`<section class="s-home-group" key=${s.title}>
          <h2 class="sec-h"><${Icon} name=${s.icon} size="sm" />${s.title}<span class="num">${items.length}</span></h2>
          ${items.map((item) => s.card(item, false))}
        </section>`;
      })}
      ${anyN === 0 ? html`<div class="card"><${Empty} icon="video" title=${archived.length ? '지금 해야 할 숙제가 없어요' : '아직 받은 숙제가 없어요'}>선생님이 강의나 숙제를 내 주면 여기에 나타나요.</${Empty}></div>` : null}
      <${StudentProgress} preview=${preview} />
      ${rvN > 0 || grWrong || ckTodo.length > 0 ? html`<section class="s-home-group"><h2 class="sec-h"><${Icon} name="rotate" size="sm" />복습</h2>
        ${rvN > 0 ? html`<button class="card s-exam" onClick=${() => nav('/review')}><span class="se-ic"><${Icon} name="rotate" /></span>
          <span class="info"><span class="st">복습 퀴즈</span><span class="ss">지난 강의 ${rvN}개에서 몇 문제씩 다시 풀어요. 날을 두고 다시 풀면 오래 기억해요</span></span>
          <span class="chip amber">풀기</span></button>` : null}
        ${ckTodo.length > 0 ? html`<button class="card s-exam" onClick=${() => nav(`/chunks/${ckTodo[0].id}`)}><span class="se-ic"><${Icon} name="scissors" /></span>
          <span class="info"><span class="st">끊어 읽기 연습</span><span class="ss ellipsis">${ckTodo[0].source || ckTodo[0].title}, ${ckTodo[0].n}문장${ckTodo.length > 1 ? `. 이것 말고 ${ckTodo.length - 1}개 더 있어요` : ''}</span>
            <span class="ss">다 본 강의의 문장을 덩어리로 끊어 뜻을 맞춰요</span></span>
          <span class="chip amber">하기</span></button>` : null}
        ${grWrong ? wrongCard(nav, true) : null}</section>` : null}
      ${exRecent.length > 0 && html`<section class="s-home-group"><h2 class="sec-h"><${Icon} name="clipboardCheck" size="sm" />최근에 본 시험</h2>${exRecent.map((e) => html`<${ExamCard} e=${e} nav=${nav} />`)}</section>`}
      ${archived.length > 0 && html`<section class="s-home-group"><h2 class="sec-h"><${Icon} name="video" size="sm" />지난 강의</h2>${archived.map((l) => html`<${LectureCard} l=${l} nav=${nav} />`)}</section>`}
      ${done.length > 0 && html`<button class="sec-link" onClick=${() => nav('/done')}>다 본 강의 ${done.length}개 보기<${Icon} name="chevronRight" size="sm" /></button>`}
      ${!preview && anyN > 0 && html`<${PushAsk} />`}
    </div>`;
}

// 다 본 강의는 자료실(모의고사 강의, 문법 강의, 구문 강의, 그 밖의 강의)이 여럿이면 나눠 보여요
function doneShelves(done) {
  const groups = Object.entries(SHELF_NAME).map(([k, t]) => [t, done.filter((l) => shelfOf(l) === k)]).filter(([, g]) => g.length);
  return groups.length > 1 ? groups : [['완료한 강의', done]];
}

// ------------------------------------------------------------ 강의 보기
// 어떤 기기로 봤는지 (선생님 시청 기록에 끊김과 함께 보여요): 예) 아이폰 사파리, 안드로이드 폰 카카오톡 안, 윈도우 PC 크롬
function deviceLabel() {
  const ua = navigator.userAgent || '';
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const os = /iPhone/.test(ua) ? '아이폰' : ipad ? '아이패드' : /Android/.test(ua) ? (/Mobile/.test(ua) ? '안드로이드 폰' : '안드로이드 태블릿')
    : /Windows/.test(ua) ? '윈도우 PC' : /CrOS/.test(ua) ? '크롬북' : /Mac/.test(ua) ? '맥' : '기타 기기';
  const br = /KAKAOTALK/i.test(ua) ? '카카오톡 안' : /NAVER\(inapp/.test(ua) ? '네이버 앱 안' : /Instagram|FBAN|FBAV/.test(ua) ? 'SNS 앱 안'
    : /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Whale/.test(ua) ? '웨일' : /Edg\//.test(ua) ? '엣지' : /CriOS|Chrome/.test(ua) ? '크롬'
    : /FxiOS|Firefox/.test(ua) ? '파이어폭스' : /Safari/.test(ua) ? '사파리' : '';
  return [os, isStandalone() ? '앱' : br].filter(Boolean).join(' ');
}

// 잘라낸 구간은 빼고 셉니다
function cutMask(cuts, n) {
  const m = new Uint8Array(n);
  for (const [a, b] of cuts || []) for (let i = Math.max(0, Math.ceil(a)); i < Math.min(n, Math.floor(b)); i++) m[i] = 1;
  return m;
}

function Watch({ id, q, nav, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [pct, setPct] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [resume, setResume] = useState(null);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false);
  const [chap, setChap] = useState(-1);
  const pl = useRef(null);
  const st = useRef({
    bits: null, dur: 0, skip: null, lastT: null, maxReached: 0, startedPending: false, started: false, dirty: false, completed: false, rules: {},
    // 아직 서버에 안 보낸 시청 모습: 앞으로 넘긴 횟수, 다른 화면을 보며 틀어 둔 초, 가장 빠른 배속. sent 는 보낸 끊김 기록
    ev: { skips: 0, away: 0, rate: 1 },
    sent: { stalls: 0, stallMs: 0, errs: 0, frames: 0, dropped: 0 },
  });

  useEffect(() => {
    api(`/api/student/lectures/${id}${q}`)
      .then((d) => {
        const s = st.current;
        s.dur = Math.ceil(d.lecture.duration || 0);
        s.bits = decodeBits(d.progress.bits, s.dur || 1);
        s.skip = cutMask(d.lecture.cuts, s.dur || 1);
        s.maxReached = d.progress.max_pos || 0;
        s.completed = !!d.progress.completed_at;
        s.rules = d.rules;
        // 딴 짓 두 번째 경고로 처음부터 다시 보게 된 때 (그 전 구간은 서버가 받지 않아요)
        s.epoch = d.progress.reset_at || 0;
        setCompleted(s.completed);
        setPct(d.progress.percent || 0);
        const lp = d.progress.last_pos || 0;
        if (lp > 15 && (!s.dur || lp < s.dur - 15)) setResume(lp);
        setData(d);
      })
      .catch(setErr);
  }, [id]);

  const localPct = () => {
    const s = st.current;
    if (!s.dur) return 0;
    let seen = 0;
    let need = 0;
    for (let i = 0; i < s.dur; i++) {
      if (s.skip && s.skip[i]) continue;
      need++;
      if (s.bits[i >> 3] & (1 << (i & 7))) seen++;
    }
    return Math.min(100, Math.round((seen / Math.max(1, need)) * 100));
  };
  const gapAt = () => {
    const s = st.current;
    for (let i = 0; i < s.dur; i++) if (!(s.skip && s.skip[i]) && !(s.bits[i >> 3] & (1 << (i & 7)))) return i;
    return -1;
  };

  const flush = (keepalive) => {
    const s = st.current;
    const P = pl.current;
    const v = P && P.video;
    const ps = P && P.stats ? P.stats() : null;
    const ev = {
      skips: s.ev.skips,
      away: Math.round(s.ev.away),
      rate: s.ev.rate,
      stalls: ps ? ps.stalls - s.sent.stalls : 0,
      stall_ms: ps ? ps.stallMs - s.sent.stallMs : 0,
      errs: ps ? ps.errs - s.sent.errs : 0,
      // 보여 준 장면과 놓친 장면 (컴퓨터가 영상을 버거워하면 놓친 장면이 늘어요)
      frames: ps ? Math.max(0, ps.frames - s.sent.frames) : 0,
      dropped: ps ? Math.max(0, ps.dropped - s.sent.dropped) : 0,
    };
    const news = ev.skips || ev.away || ev.stalls || ev.errs;
    if (!s.dur || (!s.dirty && !s.startedPending && !news)) return;
    const body = { lecture_id: Number(id), bits: encodeBits(s.bits), pos: v ? v.currentTime : 0, duration: s.dur, started: s.startedPending, ev, device: deviceLabel(), epoch: s.epoch || 0 };
    const was = { ev: s.ev, sent: s.sent };
    s.ev = { skips: 0, away: s.ev.away - ev.away, rate: 1 };
    if (ps) s.sent = { stalls: ps.stalls, stallMs: ps.stallMs, errs: ps.errs, frames: ps.frames, dropped: ps.dropped };
    s.startedPending = false;
    s.dirty = false;
    const undo = () => {
      // 못 보냈으면 다음에 같이 보내요
      s.ev = { skips: s.ev.skips + was.ev.skips, away: s.ev.away + ev.away, rate: Math.max(s.ev.rate, was.ev.rate) };
      s.sent = was.sent;
    };
    fetch('/api/student/progress', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: !!keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Ivy': '1' },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.preview || !d.ok) return;
        if (d.reset) {
          // 처음부터 다시 보기로 바뀌었어요: 이 화면이 가진 예전 구간도 비워요
          restart(d.reset_at);
          return;
        }
        if (d.bits) {
          const srv = decodeBits(d.bits, s.dur);
          for (let i = 0; i < s.bits.length; i++) s.bits[i] |= srv[i];
        }
        setPct(Math.max(d.percent || 0, localPct()));
        if (d.completed && !s.completed) {
          s.completed = true;
          setCompleted(true);
          toast('강의를 다 봤어요. 완료 도장을 찍었어요!');
        }
      })
      .catch(() => {
        undo();
        s.dirty = true;
      });
  };

  // 딴 짓 두 번째 경고: 본 구간을 비우고 처음부터 (서버는 시청 기록을 지우지 않고 옮겨 둬요, focus.js)
  const restart = (at) => {
    const s = st.current;
    s.bits = decodeBits(null, s.dur || 1);
    s.maxReached = 0;
    s.lastT = null;
    s.dirty = false;
    s.epoch = at || Math.floor(Date.now() / 1000);
    setPct(0);
    setResume(null);
    setEnded(false);
    const P = pl.current;
    if (P && P.video) {
      P.video.pause();
      P.seek(0);
      if (P.redraw) P.redraw();
    }
  };
  const guard = useFocusGuard({
    on: !!(data && data.focus && !completed),
    area: 'lecture',
    ref: String(id),
    label: '이 강의',
    onLeave: () => {
      const v = pl.current && pl.current.video;
      if (v && !v.paused) v.pause();
    },
    onReset: (r) => restart(r && r.reset_at),
  });

  useEffect(() => {
    if (!data || !ready) return;
    const P = pl.current;
    const v = P.video;
    const s = st.current;
    const markRange = (a, b) => {
      const from = Math.max(0, Math.floor(a));
      const to = Math.min(s.dur - 1, Math.floor(b));
      for (let i = from; i <= to; i++) s.bits[i >> 3] |= 1 << (i & 7);
    };
    const onMeta = () => {
      if (!s.dur && v.duration && Number.isFinite(v.duration)) {
        s.dur = Math.ceil(v.duration);
        s.bits = decodeBits(null, s.dur);
        s.skip = cutMask(data.lecture.cuts, s.dur);
      }
    };
    const onTime = () => {
      const t = v.currentTime;
      if (!v.paused && !v.seeking && s.lastT !== null && s.dur) {
        const d = t - s.lastT;
        if (d > 0 && d < 3.5) {
          markRange(s.lastT, t);
          s.dirty = true;
          if (t > s.maxReached) s.maxReached = t;
          // 다른 탭이나 앱을 보는 동안 소리만 틀어 둔 분량, 가장 빠른 배속
          if (document.visibilityState === 'hidden') s.ev.away += d;
          if ((v.playbackRate || 1) > s.ev.rate) s.ev.rate = v.playbackRate;
        }
      }
      s.lastT = t;
      const ch = data.lecture.chapters || [];
      let k = -1;
      for (let i = 0; i < ch.length; i++) if (t + 0.3 >= ch[i].t) k = i;
      setChap(k);
    };
    const onSeeking = () => {
      if (P.autoSeek) {
        s.maxReached = Math.max(s.maxReached, v.currentTime);
      } else if (s.lastT !== null && s.dur) {
        // 학생이 앞으로 넘겨서 안 본 곳을 5초 넘게 건너뛰면 '넘긴 횟수'로 세요 (본 곳을 다시 지나가는 건 세지 않아요)
        const from = Math.floor(s.lastT);
        const to = Math.min(s.dur, Math.floor(v.currentTime));
        let miss = 0;
        for (let i = Math.max(0, from + 1); i < to; i++) if (!(s.skip && s.skip[i]) && !(s.bits[i >> 3] & (1 << (i & 7)))) miss++;
        if (miss >= 5) s.ev.skips++;
      }
      s.lastT = null;
    };
    const onSeeked = () => {
      s.lastT = v.currentTime;
    };
    const onPlay = () => {
      if (!s.started) {
        s.started = true;
        s.startedPending = true;
      }
      s.lastT = v.currentTime;
      setResume(null);
      setEnded(false);
    };
    const onPause = () => flush();
    const onEnded = () => {
      if (s.dur && s.lastT !== null && s.dur - s.lastT < 3.5) markRange(s.lastT, s.dur);
      s.dirty = true;
      flush();
      setEnded(true);
      P.redraw();
    };
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('seeking', onSeeking);
    v.addEventListener('seeked', onSeeked);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    const tick = setInterval(() => {
      flush(); // 본 곳이나 끊김 기록이 새로 생겼을 때만 보내요
      if (s.dur) setPct((p) => Math.max(p, localPct()));
    }, 10000);
    const ui = setInterval(() => {
      if (!v.paused && s.dur) setPct((p) => Math.max(p, localPct()));
    }, 2500);
    const onHide = () => document.visibilityState === 'hidden' && flush(true);
    const onPageHide = () => flush(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      flush(true);
      clearInterval(tick);
      clearInterval(ui);
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('seeking', onSeeking);
      v.removeEventListener('seeked', onSeeked);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [data, ready]);

  const back = () => nav('/');
  if (err) return html`<div class="s-body" style="padding-top:24px"><${Empty} icon="alert" title="강의를 열 수 없어요" action=${html`<${Btn} onClick=${back}>목록으로</${Btn}>`}>${err.message}</${Empty}></div>`;
  if (!data) return html`<div class="s-watch"><div class="vid"><div class="vtop"><button class="vback" onClick=${back}><${Icon} name="chevronLeft" /></button></div><div style="aspect-ratio:16/9;background:#000"></div></div><div class="wb"><${Skel} h=${26} w="70%" /><${Skel} h=${16} w="40%" mb=${24} /><${Skel} h=${110} /></div></div>`;
  const l = data.lecture;
  const thr = data.rules.complete_threshold;
  const d = dueLabel(l.due_at);
  const gap = ended && !completed && st.current.dur ? gapAt() : -1;
  const goTo = (t) => {
    const P = pl.current;
    if (!P) return;
    if (P.seek(t)) P.play();
  };
  const canSeek = (t) => {
    const s = st.current;
    if (s.rules.prevent_skip && !s.completed && t > s.maxReached + 2) return '처음 볼 때는 안 본 곳으로 넘길 수 없어요';
    return true;
  };
  const chapters = l.chapters || [];
  return html`<div class="s-watch">
    <div class="vid">
      <div class="vtop"><button class="vback" onClick=${back} aria-label="뒤로"><${Icon} name="chevronLeft" /></button><div class="vt ellipsis">${grLectureName(l)}</div></div>
      <${Player} src=${data.files.video || `/media/lecture/${l.id}/video`} fallback=${data.files.video ? `/media/lecture/${l.id}/video` : ''} poster=${l.has_thumb ? `/media/lecture/${l.id}/thumb` : undefined}
        subtitle=${data.files.subtitle} duration=${l.duration} cuts=${l.cuts} chapters=${chapters} strokes=${l.strokes}
        slots=${data.name ? data.name.slots : []} name=${data.name} canSeek=${canSeek}
        watched=${() => ({ bits: st.current.bits, dur: st.current.dur })}
        onApi=${(a) => { pl.current = a; setReady(true); }} />
    </div>
    <div class="wb">
      ${guard.on && html`<${FocusNote} text="강의를 보는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 봐요." />`}
      <h2><${LecTitle} l=${l} /></h2>
      ${grLectureSub(l) && html`<div class="w-sub">${grLectureSub(l)}</div>`}
      <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">${completed ? html`<span class="chip ivy"><${Icon} name="check" size="sm" />다 봤어요</span>` : d && html`<span class="chip ${d.tone}">${d.text}</span>`}
        ${l.due_at && html`<span class="chip">${fmtDate(l.due_at)}까지</span>`}${l.duration ? html`<span class="chip">${fmtMin(l.duration)}</span>` : null}</div>
      ${resume !== null && html`<div class="resume"><${Icon} name="clock" /><div style="flex:1">지난번에 <b class="num">${fmtDur(resume)}</b>까지 봤어요.</div><${Btn} kind="primary" size="sm" onClick=${() => goTo(resume)}>이어 보기</${Btn}></div>`}
      ${gap >= 0 && html`<div class="resume warn"><${Icon} name="alert" /><div style="flex:1">건너뛴 부분이 있어요. <b class="num">${fmtDur(gap)}</b>부터 마저 보면 완료돼요.</div><${Btn} size="sm" onClick=${() => goTo(gap)}>마저 보기</${Btn}></div>`}
      ${l.note && html`<div class="t-note"><div class="avatar" style="width:30px;height:30px;font-size:12px">T</div><div><div class="faint" style="font-size:12px;font-weight:700">선생님 한마디</div><div>${l.note}</div></div></div>`}
      <div class=${`card prog-card ${completed ? 'done' : ''}`}>
        <div class="row between"><div><div class="label">내가 본 만큼</div><div class="pv num">${pct}<small>%</small></div></div>
          ${completed ? html`<${Stamp} text="완료" />` : html`<div class="faint" style="font-size:12.5px;text-align:right">${thr}% 이상 보면<br />완료 도장을 찍어 줘요</div>`}</div>
        <div class="hl-track"><i style=${`width:${pct}%`}></i></div>
        <div class="faint" style="font-size:12.5px;margin-top:8px">영상 아래 노란 줄이 실제로 본 곳이에요. 빨리 넘긴 곳은 빠져요.</div>
      </div>
      <${QuizEntry} id=${l.id} quiz=${data.quiz} result=${data.quiz_result} completed=${completed} nav=${nav} />
      <${HomeworkEntry} id=${l.id} hw=${data.homework} result=${data.homework_result} nav=${nav} />
      <${MockEntry} id=${l.id} mock=${data.mock} nav=${nav} />
      <${ChunkEntry} id=${l.id} chunk=${data.chunk} completed=${completed} nav=${nav} />
      ${chapters.length > 0 && html`<div class="card w-toc"><div class="label" style="margin-bottom:6px"><${Icon} name="listOrdered" size="sm" /> 목차</div>
        ${chapters.map((c, i) => html`<button class=${`toc-i ${i === chap ? 'on' : ''}`} onClick=${() => goTo(c.t)}><span class="num">${fmtDur(c.t)}</span><span>${c.title}</span></button>`)}</div>`}
      ${l.summary && html`<${Study} sm=${l.summary} />`}
      ${(data.files.note || data.files.practice || l.has_script) && html`<div class="label" style="margin:4px 0 10px">학습 자료</div>
        <div class="res" onClick=${(e) => e.target.closest('a') && allowLeave(5 * 60 * 1000)}>
          ${l.has_script && html`<a href=${`/note.html#${l.id}/board`} target="_blank" rel="noopener"><span class="ri"><${Icon} name="penLine" /></span><span><div>필기 노트</div><div class="faint" style="font-size:12px;font-weight:500">인쇄해서 판서를 따라 적어요</div></span></a>`}
          ${data.files.note && html`<a href=${data.files.note} target="_blank" rel="noopener"><span class="ri"><${Icon} name="pencil" /></span><span><div>판서노트</div><div class="faint" style="font-size:12px;font-weight:500">PDF로 보고 인쇄할 수 있어요</div></span></a>`}
          ${data.files.practice && html`<a href=${data.files.practice} target="_blank" rel="noopener"><span class="ri"><${Icon} name="clipboard" /></span><span><div>${l.summary && !data.files.note ? '복습 노트' : '연습지'}</div><div class="faint" style="font-size:12px;font-weight:500">PDF로 보고 인쇄할 수 있어요</div></span></a>`}
        </div>`}
    </div>
    ${guard.modal}
  </div>`;
}

// 완료 도장
export function Stamp({ text = '완료', small }) {
  const Tag = small ? 'span' : 'div';
  return html`<${Tag} class=${`stamp ${small ? 'sm' : ''}`} aria-label=${text}><svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M50 6c24 .5 44 19 43.6 44.3C93.2 75 74.6 94 49.6 93.8 25 93.6 6.4 74.7 6.6 49.6 6.8 25.3 25.6 5.6 50 6Z" />
    <path d="M50 15c19 .3 35 15.5 34.6 35.2C84.2 69.6 69.3 85 49.8 84.8 30.3 84.6 15.4 69.3 15.6 49.8 15.8 30.5 30.8 14.7 50 15Z" /></svg><b>${text}</b></${Tag}>`;
}

// AI 요약과 스스로 풀어 보기 (점수를 남기지 않는 짧은 문제)
function Study({ sm }) {
  const [pick, setPick] = useState({});
  const quiz = sm.quiz || [];
  return html`<div class="card w-study">
    <div class="label" style="margin-bottom:8px"><${Icon} name="bookOpen" size="sm" /> 강의 요약</div>
    ${sm.one_line && html`<p class="one">${sm.one_line}</p>`}
    ${(sm.points || []).length > 0 && html`<ul class="pts">${sm.points.map((x) => html`<li>${x}</li>`)}</ul>`}
    ${(sm.vocab || []).length > 0 && html`<div class="voc">${sm.vocab.map((v) => html`<span><b>${v.en}</b> ${v.ko}</span>`)}</div>`}
    ${quiz.length > 0 && html`<div class="label" style="margin:16px 0 8px"><${Icon} name="circleHelp" size="sm" /> 스스로 풀어 보기</div>
      ${quiz.map((qz, i) => {
        const p = pick[i];
        return html`<div class="qz"><div class="qq"><b class="num">${i + 1}</b>${qz.q}</div>
          <div class="qc">${qz.choices.map((c, k) => html`<button class=${p === undefined ? '' : k === qz.answer ? 'ok' : k === p ? 'no' : 'dim'} disabled=${p !== undefined} onClick=${() => setPick({ ...pick, [i]: k })}>${c}</button>`)}</div>
          ${p !== undefined && html`<div class=${`qw ${p === qz.answer ? 'ok' : 'no'}`}>${p === qz.answer ? '맞았어요! ' : '아쉬워요. '}${qz.why || ''}</div>`}</div>`;
      })}`}
  </div>`;
}

// ------------------------------------------------------------ 내 정보
// 숙제 알림 켜기, 끄기 (이 휴대폰에서)
function PushRow({ preview }) {
  const [st, setSt] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => pushState().then(setSt).catch(() => setSt('unsupported'));
  useEffect(() => {
    load();
  }, []);
  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      toast(msg);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
    load();
  };
  const note = (t) => html`<div class="muted" style="font-size:14px">${t}</div>`;
  let body = null;
  if (preview) body = note('미리보기에서는 켤 수 없어요.');
  else if (st === 'on') {
    body = html`<div class="row between" style="gap:10px"><div class="row" style="gap:8px;color:var(--ivy-700);font-weight:650"><${Icon} name="checkCircle" />이 휴대폰으로 알림을 받고 있어요</div>
      <${Btn} kind="ghost" size="sm" busy=${busy} onClick=${() => run(pushOff, '숙제 알림을 껐어요')}>끄기</${Btn}></div>`;
  } else if (st === 'off') {
    body = html`<p class="muted" style="margin:0 0 12px;font-size:14px">마감이 다가오거나 지난 숙제를 휴대폰 알림으로 알려 줄게요.</p>
      <${Btn} icon="bell" busy=${busy} onClick=${() => run(pushOn, '숙제 알림을 켰어요')}>알림 받기</${Btn}>`;
  } else if (st === 'denied') body = note('알림이 막혀 있어요. 휴대폰 설정에서 이 앱의 알림을 허용하면 받을 수 있어요.');
  else if (st === 'install') body = note('아이폰은 홈 화면에 추가한 앱에서 알림을 켤 수 있어요. 위 순서대로 추가한 다음 홈 화면의 앱으로 열어 주세요.');
  else if (st === 'unsupported') body = note('이 브라우저에서는 알림을 받을 수 없어요. 휴대폰의 크롬이나 사파리로 열어 주세요.');
  return html`<div class="card pad push-row"><div style="font-weight:800;margin-bottom:6px">숙제 알림</div>${body}</div>`;
}

function Me({ q, me, info, onLogout, preview }) {
  const [data, setData] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const [canInstall, setCanInstall] = useState(!!window.__ivyInstall);
  useEffect(() => {
    api(`/api/student/lectures${q}`).then(setData).catch(() => {});
    const on = () => setCanInstall(!!window.__ivyInstall);
    window.addEventListener('ivy:installable', on);
    return () => window.removeEventListener('ivy:installable', on);
  }, []);
  const install = async () => {
    const e = window.__ivyInstall;
    if (!e) return;
    e.prompt();
    await e.userChoice.catch(() => {});
    window.__ivyInstall = null;
    setCanInstall(false);
  };
  const change = async () => {
    setBusy(true);
    try {
      await api('/api/me/password', { method: 'POST', body: pw });
      toast('비밀번호를 바꿨어요');
      setPw({ current: '', next: '' });
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const name = (data && data.student.name) || (me && me.name) || '';
  const cls = data ? data.student.class_name : me && me.class_name;
  const total = data ? data.lectures.length : 0;
  const done = data ? data.lectures.filter((l) => l.completed_at).length : 0;
  return html`<${TopBar} info=${info} title="내 정보" />
    <div class="s-body stack">
      <div class="card pad" style="display:flex;align-items:center;gap:14px">
        <div class="avatar" style="width:54px;height:54px;font-size:20px">${initial(name)}</div>
        <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:18px">${name}</div><div class="muted" style="font-size:13.5px">${[cls || '반 없음', me && me.login_id ? `아이디 ${me.login_id}` : ''].filter(Boolean).join(', ')}</div></div>
        ${data && html`<div style="text-align:right"><div class="num" style="font-weight:800;font-size:20px;color:var(--ivy-700)">${done}/${total}</div><div class="faint" style="font-size:12px">완료한 강의</div></div>`}
      </div>
      <div class="card pad">
        <div style="font-weight:800;margin-bottom:6px">휴대폰 앱으로 쓰기</div>
        ${isStandalone() ? html`<div class="row" style="gap:8px;color:var(--ivy-700);font-weight:650"><${Icon} name="checkCircle" />앱으로 쓰고 있어요</div>`
          : canInstall ? html`<p class="muted" style="margin:0 0 12px;font-size:14px">홈 화면에 아이콘을 만들어 앱처럼 바로 열 수 있어요.</p><${Btn} kind="primary" icon="download" onClick=${install}>앱 설치하기</${Btn}>`
          : isIOS() ? html`<ol class="how">
              <li>Safari에서 이 주소를 열어요.</li>
              <li>아래쪽 <b>공유</b> 버튼 <span class="kbd"><${Icon} name="share" size="sm" /></span>을 눌러요.</li>
              <li><b>홈 화면에 추가</b> <span class="kbd"><${Icon} name="squarePlus" size="sm" /></span>를 누르고 <b>추가</b>를 눌러요.</li></ol>`
          : html`<ol class="how"><li>Chrome에서 이 주소를 열어요.</li><li>오른쪽 위 <b>⋮</b> 메뉴를 눌러요.</li><li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러요.</li></ol>`}
      </div>
      <${StudentSchoolExams} preview=${preview} />
      <${PushRow} preview=${preview} />
      <div class="card pad stack">
        <div style="font-weight:800">비밀번호 바꾸기</div>
        ${preview ? html`<div class="muted" style="font-size:14px">미리보기에서는 바꿀 수 없어요.</div>` : html`
          <${Field} label="지금 비밀번호"><input type="password" value=${pw.current} onInput=${(e) => setPw({ ...pw, current: e.target.value })} autocomplete="current-password" /></${Field}>
          <${Field} label="새 비밀번호" hint="4자 이상"><input type="password" value=${pw.next} onInput=${(e) => setPw({ ...pw, next: e.target.value })} autocomplete="new-password" /></${Field}>
          <div><${Btn} icon="lock" busy=${busy} disabled=${!pw.current || pw.next.length < 4} onClick=${change}>바꾸기</${Btn}></div>`}
      </div>
      ${!preview && html`<${Btn} kind="danger" icon="logout" block onClick=${onLogout}>로그아웃</${Btn}>`}
      <div class="faint" style="text-align:center;font-size:12.5px;padding:4px 0 8px">${info.academy_name}</div>
    </div>`;
}
