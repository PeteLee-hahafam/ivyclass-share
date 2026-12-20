// 선생님 화면: 오늘, 강의, 반, 설정
// 위쪽 칠판 막대에 메뉴 네 개만 두고, 나머지는 각 화면 안에서 해결해요. Ctrl+K(맥은 ⌘K)나 / 로 무엇이든 찾아요.
import {
  html, useState, useEffect, useRef, api, Icon, Btn, Field, Seg, Switch, Bar, Ring, Empty, Skel, Modal, StatusChip, STATUS, ChalkLine,
  toast, toastErr, staleReload, confirmBox, fmtDur, fmtDate, ago, dueLabel, fmtBytes, initial, useRoute, go, goBack, entryGet, entrySet, useAsync, useScrollFade, uploadFile, videoDuration, videoThumb, copyText,
  matches, matchScore, useEvent, emit, MOD_KEY, RecoveryCard, KeyWarn, useCapsLock, StuckNote, restartTask, creditWait, queuedText, BILLING_URL, shareText,
} from './ui.js';
import { lessonOf, lessonForLecture, LESSONS, BOOK as GR_BOOK, grLesson as grLessonOf, grLectureName, grLectureSub, grLectureBase } from './grammar/book.js';
import { BookLecture, StudentApp } from './student.js';
import { Player, fmtT } from './player.js';
import { TodayMetrics } from './today-metrics.js';
import { QuizItem, AREA, isOk } from './quizview.js';
import { HomeworkCard, MockCard, MaterialsCard, uploadMaterial } from './bankcards.js';
import { mountBoard, VIEW_LABEL, normalizeStyle, STYLE_PRESETS, DEFAULT_STYLE } from './board.js';
import { DEMO_SCRIPT } from './board-demo.js';
import { Editor } from './editor.js';
import { alignPassage, outline, planParts, splitTranslation } from './material.js';
import { DuePicker, ymd, daysLater, endOfDay } from './due.js';
import { PlanCard, useClassPlans, LevelCell } from './plan.js';
import { ClassProgress } from './progress.js';
import { ClassSchoolExams } from './schoolexam.js';
import { MockBankPanel, dupCheck, lectureTr } from './mockbank.js';
import { ExamsPage, ExamBuilder, ExamDetail, ClassScores } from './exams.js';
import { QBankPage } from './qbank.js';
import { BooksPanel } from './books.js';
import { IdiomPanel } from './idiompanel.js';
import { SHELVES, SHELF_NAME, SHELF_SHORT, MOCK_MONTHS, monthName, parseMock, mockOf, shelfOf, parseNo, examName, mockSource, sameMock, noText, lecKindTag, lecKindOf, kindTagTitle, KIND_TAG_CLS } from './shelf.js';
import { syncAppIcon, previewIcon, ICON_BGS } from './appicon.js';

const WORKING = ['queued', 'scripting', 'render_queued', 'rendering'];
// 11/28: 아이비 그래머(교재, 강의, 문제)를 맨 위 메뉴로 꺼냈어요. 처음 쓰는 분도 '문법'을 바로 찾아요
const NAV = [['/', '오늘', 'today', 'home'], ['/lectures', '강의', 'lectures', 'library'], ['/grammar', '문법', 'grammar', 'book'], ['/classes', '반', 'classes', 'users'], ['/settings', '설정', 'settings', 'settings']];
// 휴대폰 아래 메뉴 (11/29 형님: 가운데 숙제 단추가 가운데가 아니에요). 문법을 더한 뒤 왼쪽 둘, 오른쪽 셋이 됐어요.
// 설정은 위쪽 이름 단추 메뉴로 옮기고 양쪽 둘씩 두어 종이비행기가 한가운데 오게 해요. 컴퓨터 화면 위쪽 메뉴에는 설정이 그대로 있어요
const TABS = NAV.filter(([, , key]) => key !== 'settings');
const SECTION = { '': 'today', lectures: 'lectures', new: 'lectures', lecture: 'lectures', gl: 'lectures', review: 'lectures', edit: 'lectures', exams: 'lectures', listen: 'lectures', grammar: 'grammar', classes: 'classes', settings: 'settings' };
// 뒤로 가기의 위 화면: 앱 안 이전 화면이 없을 때(처음 연 화면, 알림·공유 주소로 바로 들어온 화면) 여기로 가요
function parentOf(path) {
  const ps = path.split('/').filter(Boolean);
  const [a, b, c] = ps;
  if (!a) return '/';
  if (['lecture', 'review', 'edit', 'new', 'gl'].includes(a)) return a === 'gl' ? '/grammar' : '/lectures';
  if (a === 'exams') return c === 'edit' ? `/exams/${b}` : b ? '/exams' : '/lectures';
  if (a === 'listen') return b ? '/listen' : '/lectures';
  if (a === 'vm') return ps.length > 1 ? `/${ps.slice(0, -1).join('/')}` : '/lectures';
  if (a === 'grammar' || a === 'classes') return ps.length > 1 ? `/${ps.slice(0, -1).join('/')}` : '/';
  return '/';
}
const TITLES = { '': '오늘', lectures: '강의', new: '새 강의', lecture: '강의', review: '검수', edit: '강의 편집', exams: '시험', listen: '듣기 평가', grammar: '아이비 그래머', classes: '반', settings: '설정' };

function engineOnline(last) {
  return !!last && Date.now() / 1000 - last < 150;
}

// 예전 주소로 들어와도 새 화면으로 열어요 (북마크, 안내서 주소 그대로 쓰게)
function mapOld(route) {
  const [p, qs = ''] = route.split('?');
  const q = new URLSearchParams(qs);
  if (p === '/create') return '/new';
  if (p === '/library') return `/lectures${qs ? `?${qs}` : ''}`;
  if (p === '/watch') return q.get('class') ? `/classes/${q.get('class')}/watch` : '/classes?tab=watch';
  if (p === '/assign') return '/classes';
  if (p === '/preview') return '/settings/preview';
  if (p === '/board-style') return '/settings/board';
  return route;
}

// 선생님 이름 부르기: 김태희 → 김태희 선생님. 이름에 이미 선생님, 원장님, 쌤이 붙어 있으면 그대로 둬요
function teacherTitle(name) {
  const n = String(name || '').trim();
  if (!n || n === '선생님') return { name: '선생님', title: '' };
  return /(선생님|원장님|쌤)$/.test(n) ? { name: n, title: '' } : { name: n, title: '선생님' };
}
const teacherCall = (name) => {
  const t = teacherTitle(name);
  return t.title ? `${t.name} ${t.title}` : t.name;
};
// 만드는 강의에 '김태희 선생님 제작' (선생님 계정이 생기기 전에 만든 강의는 비워요)
const madeBy = (l) => (l && l.creator ? `${teacherCall(l.creator)} 제작` : '');

// 학생 이름 부르기 미리 보기 (서버 util.js callText 와 같은 규칙)
export function callPreview(name) {
  const base = String(name || '').trim();
  if (!base) return '하준아';
  const isH = (ch) => ch >= '가' && ch <= '힣';
  const given = base.length === 3 && [...base].every(isH) ? base.slice(1) : base;
  const last = given[given.length - 1];
  return isH(last) ? given + ((last.charCodeAt(0) - 0xac00) % 28 ? '아' : '야') : given;
}

// 아직 안 끝낸 학생 이름과 남은 것: 김하준(숙제), 이서윤(강의, 숙제). 숙제가 없는 강의는 이름만
function missText(p, st) {
  if (!st || st.hw == null) return p.name;
  const left = [!p.watched ? '강의' : '', !p.hw ? '숙제' : ''].filter(Boolean);
  return left.length ? `${p.name}(${left.join(', ')})` : p.name;
}

// 단톡방에 붙여 넣을 과제 알림
function reminderText(a, academy) {
  const st = a.stats || {};
  if (a.gr || a.ls || a.vc || a.ex) {
    // 앱에서 푸는 숙제: 아이비 그래머 문법 문제지, 아이비 리스닝 듣기, 아이비 보카마스터 단어 시험 (11/11)
    const what = a.gr ? ['문법 숙제', '문법 문제를', '풀어 주세요', '문법 탭'] : a.ls ? ['듣기 숙제', '듣기를', '풀어 주세요', '듣기 탭'] : a.ex ? ['시험', '시험을', '봐 주세요', '홈'] : ['단어 시험', '단어 시험을', '봐 주세요', '단어 탭'];
    const lines = [`[${academy}] ${a.class_name} ${a.eval ? EVAL_NAME[a.eval] || what[0] : what[0]} 안내`, `「${a.title}」 ${what[1]} ${a.due_at ? `${fmtDate(a.due_at)}까지 ` : ''}학생 앱 ${what[3]}에서 ${what[2]}.${a.eval || a.ex ? ' 한 번만 낼 수 있어요.' : ''}`];
    if (a.mastery) lines.push(`${a.mastery.master}점을 넘을 때까지 다시 풀어요.`);
    if (a.ls && a.dict) lines.push('틀린 문항은 다시 듣고 받아쓰기까지 해야 끝나요.');
    if ((st.pending || []).length) lines.push(`${a.mastery ? '아직 기준을 넘지 못한 학생' : a.vc ? '아직 시험을 안 본 학생' : '아직 안 푼 학생'}: ${st.pending.map((p) => p.name).join(', ')}`);
    lines.push(`강의실: ${location.origin}`);
    return lines.join('\n');
  }
  const names = (st.pending || []).map((p) => missText(p, st));
  const what = st.hw != null ? '끝까지 보고 숙제까지 내 주세요' : '끝까지 봐 주세요';
  const lines = [`[${academy}] ${a.class_name} 강의 숙제 안내`, `「${a.title}」 강의를 ${a.due_at ? `${fmtDate(a.due_at)}까지 ` : ''}${what}.`];
  if (names.length) lines.push(`아직 끝내지 않은 학생: ${names.join(', ')}`);
  lines.push(`강의실: ${location.origin}`);
  return lines.join('\n');
}


// ---------------------------------------------------------------- 어디서나 여는 과제 내기 창
let assignSetter = null;
export function openAssign(opts = {}) {
  if (assignSetter) assignSetter(opts);
}
function AssignHost() {
  const [o, setO] = useState(null);
  useEffect(() => {
    assignSetter = setO;
    return () => {
      assignSetter = null;
    };
  }, []);
  return o ? html`<${AssignModal} ...${o} onClose=${() => setO(null)} />` : null;
}

// ---------------------------------------------------------------- 주간, 월간 평가 내기 (11/11 원장님 '주간, 월간 평가로 기존의 숙제 단원을 시험볼 수 있게')
// 고른 기간에 그 반에 숙제로 낸 단원에서 숙제와 다른 문제로 평가를 만들어요. 반마다 자기 숙제로 따로 만들어요.
//  - 문법: 그 기간 문법 숙제의 개념에서 반에 한 번도 안 낸 문항 (grammar/admin.js evalGrammarPlan). 한 번만 풀고 정답은 평가가 끝난 뒤에
//  - 단어: 그 기간에 낸 단어 시험과 새로 배운 단어에서 (voca/app.js vocaEvalPlan). 한 번만
//  - 강의: 그 기간 강의 과제의 변형 문제(문제 은행, 숙제와 다른 시험에 안 쓴 것 먼저)로 시험을 만들어 내요. 정답은 선생님이 열 때까지 가려요
let evalSetter = null;
// ---------------------------------------------------------------- 학생이 '문제나 정답이 이상해요'로 알린 문항 (0029, 11/11)
// 학생이 낸 뒤 정답과 해설을 보다가 알린 문항을 모아 봐요 (오늘 화면의 챙길 일에서 열어요). 문법은 정답 확인 화면에서 맞아요나 고치기를 하면 저절로 닫혀요
const FLAG_KIND = { gr: '문법', quiz: '확인 문제', hw: '숙제', exam: '시험', listen: '듣기' };
let flagsSetter = null;
export function openFlags() {
  if (flagsSetter) flagsSetter(true);
}
function FlagsHost() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    flagsSetter = setOn;
    return () => {
      flagsSetter = null;
    };
  }, []);
  return on ? html`<${FlagsModal} onClose=${() => setOn(false)} />` : null;
}
export function FlagsModal({ onClose }) {
  const { data, loading, reload } = useAsync(() => api('/api/admin/flags'), []);
  const [busy, setBusy] = useState('');
  const groups = [];
  for (const f of (data && data.flags) || []) {
    const k = `${f.kind}:${f.ref}:${f.qid}`;
    let g = groups.find((x) => x.k === k);
    if (!g) groups.push((g = { k, kind: f.kind, ref: f.ref, qid: f.qid, title: f.title, no: f.no, item: f.item && f.item.q ? f.item : null, ver: f.qver || null, list: [] }));
    g.list.push(f);
  }
  const done = async (g) => {
    setBusy(g.k);
    try {
      await api('/api/admin/flags/done', { method: 'POST', body: { ids: g.list.map((f) => f.id), result: 'seen' } });
      toast('살펴본 것으로 적었어요');
      reload(true);
      emit('ivy:changed');
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  // 창에서 바로 처리 (확인 문제, 숙제): 한 학생 답을 맞은 것으로, 이 문항 정답 고치기 (api_flags.js accept, fix)
  const [fixOf, setFixOf] = useState(null);
  const canFix = (g) => (g.kind === 'quiz' || g.kind === 'hw') && g.item && g.ver;
  const accept = async (g, f) => {
    if (busy) return;
    setBusy(`a${f.id}`);
    try {
      const r = await api('/api/admin/flags/accept', { method: 'POST', body: { id: f.id, ver: g.ver, att: f.fatt ?? null } });
      toast(`${f.name} 학생 답을 맞은 것으로 바꿨어요 (${r.score}/${r.total})`);
      reload(true);
      emit('ivy:changed');
    } catch (e) {
      toastErr(e);
      if (e && e.status === 409) reload(true);
    }
    setBusy('');
  };
  const saveFix = async (g, v) => {
    if (!(await confirmBox({ title: `${g.no || g.qid}번 정답을 고칠까요?`, body: `이 ${FLAG_KIND[g.kind]}를 지금 문제로 푼 학생 답안을 모두 다시 채점해요. 선생님이 맞음이나 틀림으로 정한 답은 그대로 둬요. 이 문항의 알림은 '고쳤어요'로 닫혀요.`, ok: '고치고 다시 채점' }))) return;
    if (busy) return;
    setBusy(`f${g.k}`);
    try {
      const r = await api('/api/admin/flags/fix', { method: 'POST', body: { kind: g.kind, ref: g.ref, qid: g.qid, ver: g.ver, item: g.item, ...v } });
      toast(r.regraded ? `정답을 고치고 답안 ${r.regraded}개의 채점이 바뀌었어요` : '정답을 고쳤어요. 채점이 바뀐 답안은 없어요');
      setFixOf(null);
      reload(true);
      emit('ivy:changed');
    } catch (e) {
      toastErr(e);
      if (e && e.status === 409) { setFixOf(null); reload(true); }
    }
    setBusy('');
  };
  // 그 문항이 있는 화면으로: 문법은 정답 확인(그 문항만), 강의 문제는 그 강의, 시험, 듣기는 그 화면
  const openQ = (g) => {
    onClose();
    go(g.kind === 'gr' ? `/grammar/keys/${encodeURIComponent(g.qid)}` : g.kind === 'exam' ? `/exams/${g.ref}` : g.kind === 'listen' ? `/listen/${g.ref}` : `/lecture/${g.ref}`);
  };
  return html`<${Modal} title="학생이 이상하다고 알린 문항" wide onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>닫기</${Btn}>`}>
    <p class="muted" style="margin:0 0 12px;font-size:14px">학생이 답안을 낸 뒤 정답과 해설을 보다가 알린 문항이에요. 확인 문제와 숙제는 이 창에서 학생 답을 맞은 것으로 바꾸거나 문항 정답을 고칠 수 있어요 (고치면 푼 답안을 다시 채점해요). 문법은 정답 확인 화면에서 맞아요나 고치기를 누르면 저절로 닫혀요.</p>
    ${loading && !data ? html`<${Skel} h=${80} /><${Skel} h=${80} />`
      : !groups.length ? html`<${Empty} icon="checkCircle" title="알린 문항이 없어요">학생이 알리면 여기에 모여요.</${Empty}>`
      : html`<ul class="flag-list">${groups.map((g) => html`<li key=${g.k}>
          <div class="fl-top"><span class="chip board">${FLAG_KIND[g.kind] || '문제'}</span><b class="ellipsis">${g.title || '지워진 숙제'}</b><span class="num muted">${g.no ? `${g.no}번` : ''}</span>
            <span class="spacer"></span><span class="chip rose">${g.list.length}명</span></div>
          <ul class="fl-who">${g.list.map((f) => html`<li><b>${f.name}</b>${f.class_name ? html`<span class="faint"> ${f.class_name}</span>` : null}
            ${f.note ? html`<span class="fl-note">${f.note}</span>` : html`<span class="faint">적은 말 없음</span>`}${f.given ? html`<span class="faint">낸 답: ${f.given}</span>` : null}
            ${canFix(g) && (f.res === 0 || f.res === 3) ? html`<${Btn} size="sm" kind="ghost" icon="check" busy=${busy === `a${f.id}`} disabled=${!!busy && busy !== `a${f.id}`} onClick=${() => accept(g, f)}>이 학생 답을 맞은 것으로</${Btn}>` : null}
            ${canFix(g) && f.res === 2 ? html`<span class="chip ivy">맞은 것으로 바꿈</span>` : null}
            ${canFix(g) && f.res === null ? html`<span class="faint" title="학생이 알린 뒤 문제가 바뀌었거나 학생이 다시 풀었어요">지금 답안과 달라서 강의 화면에서 봐 주세요</span>` : null}</li>`)}</ul>
          ${g.item ? html`<div class="fl-item"><${QuizItem} it=${g.item} i=${(g.no || Number(g.qid) || 1) - 1} mode="key" /></div>` : null}
          ${fixOf === g.k && html`<${FixKey} it=${g.item} busy=${busy === `f${g.k}`} onSave=${(v) => saveFix(g, v)} onCancel=${() => setFixOf(null)} />`}
          <div class="fl-acts">${canFix(g) && fixOf !== g.k ? html`<${Btn} size="sm" icon="pencil" disabled=${!!busy} onClick=${() => setFixOf(g.k)}>이 문항 정답 고치기</${Btn}>` : null}<${Btn} size="sm" kind="primary" icon="arrowRight" onClick=${() => openQ(g)}>${g.kind === 'gr' ? '정답 확인하기' : g.kind === 'exam' ? '시험 열기' : g.kind === 'listen' ? '듣기 열기' : '강의 열기'}</${Btn}>
            <${Btn} size="sm" icon="check" busy=${busy === g.k} onClick=${() => done(g)}>살펴봤어요</${Btn}></div>
        </li>`)}</ul>`}
  </${Modal}>`;
}

// 알린 문항 창의 정답 고치기: 객관식은 보기를 고르고, 주관식은 정답과 함께 맞는 답(쉼표로)을 적어요
const CIRC_KEY = ['①', '②', '③', '④', '⑤'];
const MARK_KEYS = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ'];
function FixKey({ it, busy, onSave, onCancel }) {
  const [ans, setAns] = useState(it.type === 'mc' ? it.answer : it.answer || '');
  const [acc, setAcc] = useState((it.accept || []).join(', '));
  const [mark, setMark] = useState(it.mark || '');
  const save = () => onSave(it.type === 'mc' ? { answer: ans } : { answer: String(ans).trim(), accept: acc.split(/[,，]/).map((x) => x.trim()).filter(Boolean), ...(it.kind === 'fix' ? { mark } : {}) });
  const same = it.type === 'mc' ? ans === it.answer : String(ans).trim() === it.answer && acc.split(/[,，]/).map((x) => x.trim()).filter(Boolean).join('|') === (it.accept || []).join('|') && (it.kind !== 'fix' || mark === it.mark);
  return html`<div class="fl-fix">
    ${it.type === 'mc'
      ? html`<div class="fl-fix-mc" role="radiogroup" aria-label="정답 보기">${it.choices.map((c, k) => html`<label class=${`fl-fix-c ${ans === k ? 'on' : ''}`}><input type="radio" name="flfix" checked=${ans === k} onChange=${() => setAns(k)} /><b>${CIRC_KEY[k]}</b> ${c}${k === it.answer ? html` <span class="faint">(지금 정답)</span>` : null}</label>`)}</div>`
      : html`<div class="stack sm">
          ${it.kind === 'fix' && html`<label class="field"><span>고칠 곳 기호</span><select class="input sm" value=${mark} onChange=${(e) => setMark(e.target.value)}>${MARK_KEYS.map((m) => html`<option value=${m}>${m}</option>`)}</select></label>`}
          <label class="field"><span>정답</span><input class="input sm" lang="en" value=${ans} onInput=${(e) => setAns(e.target.value)} /></label>
          <label class="field"><span>함께 맞는 답 (쉼표로 나눠요)</span><input class="input sm" lang="en" value=${acc} onInput=${(e) => setAcc(e.target.value)} placeholder="예: color, colour" /></label></div>`}
    <div class="row" style="gap:8px;justify-content:flex-end;margin-top:8px"><${Btn} size="sm" onClick=${onCancel}>그만두기</${Btn}><${Btn} size="sm" kind="primary" busy=${busy} disabled=${same || (it.type !== 'mc' && !String(ans).trim())} onClick=${save}>고치고 다시 채점</${Btn}></div>
  </div>`;
}

export function openEval(opts = {}) {
  if (evalSetter) evalSetter(opts);
}
function EvalHost() {
  const [o, setO] = useState(null);
  useEffect(() => {
    evalSetter = setO;
    return () => {
      evalSetter = null;
    };
  }, []);
  return o ? html`<${EvalModal} ...${o} onClose=${() => setO(null)} />` : null;
}
const EVAL_PERIODS = { week: [['w7', '최근 7일'], ['lastweek', '지난주 (월~일)']], month: [['m30', '최근 30일'], ['thismonth', '이번 달'], ['lastmonth', '지난달']] };
// 기간 [시작, 끝) 을 초로
function evalPeriod(key) {
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86400000;
  let a = d0 - 6 * day;
  let b = d0 + day;
  if (key === 'lastweek') {
    b = d0 - ((now.getDay() + 6) % 7) * day;
    a = b - 7 * day;
  } else if (key === 'm30') a = d0 - 29 * day;
  else if (key === 'thismonth') a = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  else if (key === 'lastmonth') {
    a = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    b = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }
  return [Math.floor(a / 1000), Math.floor(b / 1000)];
}
function evalTitle(kind, key) {
  const [, to] = evalPeriod(key);
  const d = new Date(to * 1000 - 1000);
  return kind === 'month' ? `${d.getMonth() + 1}월 월간 평가` : `${d.getMonth() + 1}월 ${Math.ceil(d.getDate() / 7)}주 주간 평가`;
}
// 그 기간에 이 반에 과제로 낸 강의 (마감이 기간 안이거나, 기간 안에 낸 과제)
async function lectureEvalPlan(cid, from, to) {
  const r = await api(`/api/admin/assignments?class_id=${cid}`);
  const seen = new Set();
  const out = [];
  for (const a of r.assignments || []) {
    const hit = (a.due_at && a.due_at >= from && a.due_at < to) || (a.created_at >= from && a.created_at < to);
    if (!hit || a.status !== 'done' || seen.has(a.lecture_id)) continue;
    seen.add(a.lecture_id);
    out.push({ id: a.lecture_id, title: a.title, source: a.source });
  }
  return out.sort(bySource).slice(0, 15);
}
// 강의마다 변형 문제를 per 개씩 골라 시험을 만들고 반에 내요 (숙제와 다른 시험에 안 쓴 객관식 먼저, 모자라면 확인 문제). 문항 수를 돌려줘요
async function makeLectureEval(cid, lectures, { per = 2, title, due = null }) {
  const picks = [];
  for (const l of lectures) {
    const p = await api(`/api/admin/lectures/${l.id}/pool`).catch(() => null);
    if (!p) continue;
    const bank = (p.bank || []).filter((x) => x.type === 'mc' && !(x.used || []).includes('exam'));
    const fresh = bank.filter((x) => !(x.used || []).length);
    // 유형이 겹치지 않게 골라요 (주제, 요지, 빈칸 같은 유형마다 하나씩 먼저)
    const byArea = [];
    const usedArea = new Set();
    for (const x of [...fresh, ...bank.filter((y) => (y.used || []).length)]) {
      if (usedArea.has(x.area)) continue;
      usedArea.add(x.area);
      byArea.push(x);
    }
    const rest = [...fresh, ...bank].filter((x) => !byArea.includes(x));
    const chosen = [...byArea, ...rest].slice(0, per).map((x) => ({ k: 'bank', l: l.id, id: x.bank_id }));
    if (chosen.length < per && p.quiz) for (const it of p.quiz.items.filter((x) => x.type === 'mc').slice(0, per - chosen.length)) chosen.push({ k: 'quiz', l: l.id, n: it.no, v: p.quiz.ver });
    picks.push(...chosen);
  }
  if (!picks.length) return 0;
  const e = await api('/api/admin/exams', { method: 'POST', body: { title, picks: picks.slice(0, 60), reveal: false } });
  await api(`/api/admin/exams/${e.id}/classes`, { method: 'POST', body: { class_ids: [cid], due_at: due } });
  return e.n || picks.length;
}
function EvalModal({ classId, onClose, onDone }) {
  const [classes, setClasses] = useState(null);
  const [pick, setPick] = useState(classId ? [Number(classId)] : []);
  const [kind, setKind] = useState('week');
  const [pkey, setPkey] = useState('w7');
  const [on, setOn] = useState({ gr: true, vc: true, lec: true });
  const [per, setPer] = useState({ gr: 3, vc: 20, lec: 2 });
  const [due, setDue] = useState(daysLater(3));
  const [noDue, setNoDue] = useState(false);
  const [title, setTitle] = useState('');
  const [plans, setPlans] = useState({}); // 반 번호 → { gr, vc, lec } (읽는 중이면 없음)
  const [step, setStep] = useState('');
  useEffect(() => {
    api('/api/admin/classes').then((r) => setClasses(r.classes)).catch(toastErr);
  }, []);
  const [from, to] = evalPeriod(pkey);
  // 고른 반마다 그 기간의 숙제를 읽어요 (문법 자료는 처음 한 번 몇 초 걸려요)
  useEffect(() => {
    let alive = true;
    for (const cid of pick) {
      const k = `${cid}:${from}:${to}`;
      if (plans[k]) continue;
      setPlans((p) => ({ ...p, [k]: { loading: true } }));
      (async () => {
        const [gm, vm] = await Promise.all([import('./grammar/admin.js'), import('./voca/app.js')]);
        const [gr, vc, lec] = await Promise.all([
          gm.evalGrammarPlan(cid, from, to).catch(() => null),
          vm.vocaEvalPlan(cid, from, to).catch(() => null),
          lectureEvalPlan(cid, from, to).catch(() => []),
        ]);
        if (alive) setPlans((p) => ({ ...p, [k]: { gr, vc, lec } }));
      })();
    }
    return () => {
      alive = false;
    };
  }, [pick.join(','), from, to]);
  const planOf = (cid) => plans[`${cid}:${from}:${to}`];
  const ready = pick.length > 0 && pick.every((cid) => planOf(cid) && !planOf(cid).loading);
  const counts = (cid) => {
    const p = planOf(cid);
    if (!p || p.loading) return null;
    const gr = on.gr && p.gr ? Math.min(40, p.gr.concepts.reduce((t, x) => t + Math.min(per.gr, x.avail), 0)) : 0;
    const vc = on.vc && p.vc ? Math.min(per.vc, p.vc.keys.length) : 0;
    const lec = on.lec ? Math.min(60, (p.lec || []).length * per.lec) : 0;
    return { gr, vc, lec, grC: p.gr ? p.gr.concepts.length : 0, vcK: p.vc ? p.vc.keys.length : 0, lecN: (p.lec || []).length };
  };
  const any = ready && pick.some((cid) => { const c = counts(cid); return c && c.gr + c.vc + c.lec > 0; });
  const name = title.trim() || evalTitle(kind, pkey);
  const toggle = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  const grades = [...new Set((classes || []).map((c) => gradeOfClass(c.name)).filter(Boolean))].sort((a, b) => GRADE_ORDER(a) - GRADE_ORDER(b));
  const gradeIds = (g) => (classes || []).filter((c) => gradeOfClass(c.name) === g).map((c) => c.id);
  const save = async () => {
    const dueAt = noDue || !due ? null : endOfDay(due);
    let made = 0;
    try {
      const [gm, vm] = await Promise.all([import('./grammar/admin.js'), import('./voca/app.js')]);
      for (const cid of pick) {
        const p = planOf(cid);
        const c = counts(cid);
        const cname = (classes.find((x) => x.id === cid) || {}).name || '';
        if (c.gr) {
          setStep(`${cname} 문법 평가를 만드는 중`);
          made += (await gm.makeEvalGrammar(cid, p.gr, { per: per.gr, kind, title: `${name} (문법)`, due: dueAt || 0 })) ? 1 : 0;
        }
        if (c.vc) {
          setStep(`${cname} 단어 평가를 만드는 중`);
          made += (await vm.makeVocaEval(cid, p.vc, { n: per.vc, kind, title: `${name} (단어)`, due: dueAt || 0 })) ? 1 : 0;
        }
        if (c.lec) {
          setStep(`${cname} 강의 평가를 만드는 중`);
          made += (await makeLectureEval(cid, p.lec, { per: per.lec, title: `${name} (독해)`, due: dueAt })) ? 1 : 0;
        }
      }
      toast(made ? `${name}${pick.length > 1 ? `를 ${pick.length}개 반에` : '를'} 냈어요. 학생 앱에 바로 나타나요` : '낼 수 있는 문제가 없었어요', made ? undefined : 'err');
      emit('ivy:assigned');
      emit('ivy:changed');
      if (onDone) onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setStep('');
  };
  const part = (k, label, hint, opts) => html`<div class="ev-part"><label class="wt-all"><input type="checkbox" checked=${on[k]} onChange=${(e) => setOn({ ...on, [k]: e.target.checked })} /><b>${label}</b></label>
    ${on[k] && html`<${Seg} value=${per[k]} onChange=${(v) => setPer({ ...per, [k]: v })} label=${`${label} 문항 수`} options=${opts} />`}<span class="faint">${hint}</span></div>`;
  return html`<${Modal} wide title="주간, 월간 평가 내기" onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" icon="send" busy=${!!step} disabled=${!any} onClick=${save}>${step || (!pick.length ? '반을 골라 주세요' : !ready ? '숙제를 읽는 중이에요' : any ? `${name} 내기` : '이 기간에 낸 숙제가 없어요')}</${Btn}>`}>
    <div class="asg-grid">
      <div class="asg-col">
        <div class="field"><label>평가</label><${Seg} full value=${kind} onChange=${(v) => { setKind(v); setPkey(EVAL_PERIODS[v][0][0]); setDue(daysLater(v === 'month' ? 5 : 3)); }} label="평가 종류" options=${[['week', '주간 평가'], ['month', '월간 평가']]} /></div>
        <div class="field"><label>어느 기간의 숙제에서</label><${Seg} value=${pkey} onChange=${setPkey} label="기간" options=${EVAL_PERIODS[kind]} />
          <div class="hint">${fmtDate(from)}부터 ${fmtDate(to - 1)}까지 낸 숙제의 단원에서, 숙제와 다른 문제로 만들어요.</div></div>
        <div class="field"><label>무엇을</label>
          ${part('gr', '문법', '그 기간 문법 숙제의 개념마다, 반에 낸 적 없는 문항', [[2, '개념마다 2'], [3, '3'], [4, '4']])}
          ${part('vc', '단어', '그 기간에 시험 보거나 새로 배운 단어', [[20, '20문항'], [30, '30'], [40, '40']])}
          ${part('lec', '독해', '그 기간 강의 숙제의 변형 문제', [[1, '강의마다 1'], [2, '2'], [3, '3']])}
        </div>
        <div class="hint">평가는 한 번만 낼 수 있고, 푸는 동안 딴 짓 경고가 켜져요. 문법과 단어의 정답은 평가가 끝난 뒤(마감일이 지나거나 선생님이 마감한 뒤), 독해는 시험 화면에서 정답을 열어 주면 보여요. 결과는 학습 보고서에 들어가요.</div>
      </div>
      <div class="asg-col">
        <div class="field"><label>반 <span class="faint">반마다 자기 숙제로 따로 만들어요</span></label>
          ${grades.length > 0 && html`<div class="pick-row asg-grades" role="group" aria-label="학년으로 고르기"><span class="faint">학년으로</span>${grades.map((g) => { const ids = gradeIds(g); const all = ids.every((id) => pick.includes(id)); return html`<button type="button" class=${`pick ${all ? 'on' : ''}`} aria-pressed=${all} onClick=${() => setPick(all ? pick.filter((x) => !ids.includes(x)) : [...new Set([...pick, ...ids])])}>${g} 모두</button>`; })}</div>`}
          ${classes === null ? html`<${Skel} h=${38} />` : html`<div class="pick-row">${classes.map((c) => html`<button type="button" class=${`pick ${pick.includes(c.id) ? 'on' : ''}`} aria-pressed=${pick.includes(c.id)} onClick=${() => toggle(c.id)}><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span>${c.name}<small>${c.students}명</small></button>`)}</div>`}</div>
        ${pick.length > 0 && html`<div class="field"><label>이렇게 만들어요</label><ul class="ev-plan">${pick.map((cid) => {
          const c = counts(cid);
          const cname = ((classes || []).find((x) => x.id === cid) || {}).name || '';
          if (!c) return html`<li><b>${cname}</b><span class="faint">그 기간의 숙제를 읽는 중이에요. 문법 자료는 처음 한 번 몇 초 걸려요.</span></li>`;
          const lines = [on.gr ? (c.gr ? `문법 ${c.gr}문항 (개념 ${c.grC}개)` : '문법 숙제 없음') : '', on.vc ? (c.vc ? `단어 ${c.vc}문항 (단어 ${c.vcK}개에서)` : '단어 없음') : '', on.lec ? (c.lec ? `독해 ${c.lec}문항까지 (강의 ${c.lecN}개)` : '강의 숙제 없음') : ''].filter(Boolean);
          return html`<li><b>${cname}</b><span>${lines.join(', ') || '고른 것이 없어요'}</span></li>`;
        })}</ul></div>`}
        <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} quick=${[[1, '내일'], [3, '3일 뒤'], [5, '5일 뒤'], [7, '1주 뒤']]} />
        <${Field} label="평가 이름"><input value=${title} maxlength="40" onInput=${(e) => setTitle(e.target.value)} placeholder=${evalTitle(kind, pkey)} /></${Field}>
      </div>
    </div>
  </${Modal}>`;
}

function useLite(route) {
  const [d, setD] = useState(null);
  const load = () => api('/api/admin/dashboard?lite=1').then(setD).catch(() => {});
  useEffect(() => {
    load();
  }, [route]);
  useEffect(() => {
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);
  useEvent('ivy:changed', load);
  return d;
}

// ================================================================ 뼈대
export function TeacherApp({ info, me, onLogout, onInfo }) {
  useEffect(() => {
    warmGrammar();
  }, []);
  const raw = useRoute();
  // 휴대폰 앱 아이콘: 원장님 화면이 열리면 학원 로고로 만들어 둬요 (로고를 바꾸거나 로고 아이콘으로 돌리면 다시)
  useEffect(() => {
    if (me.owner) syncAppIcon(info).catch(() => {});
  }, [info.logo_ver, info.app_icon_mode, info.app_icon_bg]);
  // 형님 자료 신청 (12/20, src/share.js shareLink): 원장님 학원 사이트는 원장님이 강의실을 열면 형님 사이트에 자료를 신청하고,
  // 형님이 허락했으면 열쇠를 받아 넣어요. 형님 사이트나 열쇠가 이미 있는 사이트는 서버가 바로 끝내요 (형님 사이트에 묻는 것은 1분에 한 번까지)
  useEffect(() => {
    if (me.owner) api('/api/admin/share-key/link', { method: 'POST', body: {} }).catch(() => {});
  }, []);
  const route = mapOld(raw);
  useEffect(() => {
    if (route !== raw) history.replaceState(history.state, '', `#${route}`);
  }, [route, raw]);
  const [path, qs = ''] = route.split('?');
  const query = new URLSearchParams(qs);
  const parts = path.split('/');
  const p1 = parts[1] || '';
  const sec = SECTION[p1] || '';
  const lite = useLite(route);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement;
      const typing = el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('.backdrop')) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => setPalette(false), [route]);

  let page;
  if (!p1) page = html`<${Today} me=${me} info=${info} />`;
  else if (p1 === 'new') page = html`<${Composer} mode0=${query.get('mode')} />`;
  else if (p1 === 'lectures') page = html`<${Lectures} f0=${query.get('f') || ''} />`;
  else if (p1 === 'gl') page = html`<${BookLecture} cid=${parts[2]} key=${parts[2]} nav=${go} teacher=${true} />`;
  else if (p1 === 'vm') page = html`<${VocaAdmin} bookCode=${parts[2] || ''} dayTag=${parts[3] || ''} key=${route} />`;
  else if (p1 === 'lecture') page = html`<${LectureDetail} id=${parts[2]} key=${parts[2]} info=${info} />`;
  else if (p1 === 'review') page = html`<${Review} id=${parts[2]} key=${parts[2]} />`;
  else if (p1 === 'edit') page = html`<${Editor} id=${parts[2]} key=${parts[2]} />`;
  else if (p1 === 'exams') {
    if (parts[2] === 'qbank') page = html`<${QBankPage} />`;
    else if (parts[2] === 'new') page = html`<${ExamBuilder} key=${`new${qs}`} lectureId=${query.get('l')} fromId=${query.get('from')} />`;
    else if (/^\d+$/.test(parts[2] || '') && parts[3] === 'edit') page = html`<${ExamBuilder} key=${`edit${parts[2]}`} editId=${parts[2]} />`;
    else if (/^\d+$/.test(parts[2] || '')) page = html`<${ExamDetail} id=${parts[2]} key=${parts[2]} />`;
    else page = html`<${ExamsPage} />`;
  }
  else if (p1 === 'listen') page = html`<${ListenAdmin} view=${parts[2] ? 'detail' : 'library'} id=${parts[2]} key=${parts[2] || 'lib'} />`;
  else if (p1 === 'grammar') page = html`<${GrammarAdmin} parts=${parts} />`;
  else if (p1 === 'classes') page = html`<${ClassHub} sel0=${parts[2]} tab0=${parts[3] || query.get('tab')} qs=${qs} info=${info} ltNew=${lite && lite.counts ? lite.counts.lt_new || 0 : 0} />`;
  else if (p1 === 'settings') page = html`<${SettingsPage} section=${parts[2] || 'academy'} rc=${query.get('rc')} info=${info} me=${me} onInfo=${onInfo} onLogout=${onLogout} />`;
  else page = html`<div class="page"><${Empty} title="없는 화면이에요" action=${html`<${Btn} onClick=${() => go('/')}>오늘로</${Btn}>`} /></div>`;

  const review = lite && lite.counts ? lite.counts.review : 0;
  const ltNew = lite && lite.counts ? lite.counts.lt_new || 0 : 0;
  const eng = lite && lite.engine;
  const on = eng && engineOnline(eng.last_seen);
  const waiting = on && creditWait(eng.info);
  const engTitle = !eng ? '제작 엔진' : waiting ? '제작 엔진 켜짐, Claude API 크레딧 충전을 기다리는 중' : on ? `제작 엔진 켜짐: ${(eng.info && eng.info.host) || '학원 PC'}` : eng.connected ? `제작 엔진 꺼짐, 마지막 연결 ${ago(eng.last_seen)}` : '제작 엔진 연결 전';
  return html`<div class="t-app">
    <header class="tbar chalkboard">
      <div class="tbar-in">
        <a class="tb-brand" href="#/" aria-label=${`${info.app_name}, 오늘`}><span class="mark">${info.logo_url ? html`<img src=${info.logo_url} alt="" />` : html`<${Icon} name="penLine" size="sm" />`}</span><span class="bt">${info.app_name}</span></a>
        ${p1 ? html`<button type="button" class="tb-ico tb-back" onClick=${() => goBack(parentOf(path))} aria-label="뒤로 가기" title="뒤로 가기"><${Icon} name="arrowLeft" size="sm" /></button>` : null}
        <span class="tb-title">${TITLES[p1] || info.app_name}</span>
        <nav class="tb-nav" aria-label="메뉴">${NAV.map(([p, label, key]) => html`<a href=${'#' + p} class=${sec === key ? 'on' : ''} aria-current=${sec === key ? 'page' : undefined}>${label}
          ${key === 'lectures' && review > 0 && html`<span class="badge num" title=${`검수 대기 ${review}개`}>${review}</span>`}${key === 'classes' && ltNew > 0 && html`<span class="badge num" title=${`새 레벨테스트 결과 ${ltNew}개`}>${ltNew}</span>`}${sec === key && html`<${ChalkLine} key=${route.split('/')[1] || 'today'} />`}</a>`)}</nav>
        <span class="spacer hide-m"></span>
        <button class="tb-search" onClick=${() => setPalette(true)} aria-label="찾기" title=${`찾기 (${MOD_KEY} K)`}><${Icon} name="search" size="sm" /><span>강의, 반, 학생 찾기</span><kbd>${MOD_KEY} K</kbd></button>
        <a class="btn on-board sm tb-new" href="#/new"><${Icon} name="plus" size="sm" />새 강의</a>
        <button type="button" class="btn chalk sm tb-new" onClick=${() => openAssign({})}><${Icon} name="send" size="sm" />숙제 내기</button>
        <button class="tb-ico" title=${engTitle} aria-label=${engTitle} onClick=${() => go('/settings/engine')}><span class=${`eng-dot ${waiting ? 'wait' : on ? 'on' : eng && eng.connected ? 'off' : ''}`}></span></button>
        <${MeMenu} me=${me} onLogout=${onLogout} />
      </div>
    </header>
    <main class="t-main">${page}</main>
    <nav class="t-tabs" aria-label="메뉴">
      ${TABS.slice(0, 2).map(([p, label, key, ic]) => html`<a href=${'#' + p} class=${sec === key ? 'on' : ''}><${Icon} name=${ic} size="lg" />${label}${key === 'lectures' && review > 0 && html`<span class="tb-badge num">${review}</span>`}</a>`)}
      <button type="button" class="plus" onClick=${() => openAssign({})} aria-label="숙제 내기"><span><${Icon} name="send" size="lg" /></span></button>
      ${TABS.slice(2).map(([p, label, key, ic]) => html`<a href=${'#' + p} class=${sec === key ? 'on' : ''}><${Icon} name=${ic} size="lg" />${label}${key === 'classes' && ltNew > 0 && html`<span class="tb-badge num">${ltNew}</span>`}</a>`)}
    </nav>
    ${palette && html`<${Palette} me=${me} onClose=${() => setPalette(false)} onLogout=${onLogout} />`}
    <${AssignHost} />
    <${EvalHost} />
    <${FlagsHost} />
  </div>`;
}

function MeMenu({ me, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return html`<div class="tb-me" ref=${ref}>
    <button class="me-pill" aria-haspopup="menu" aria-expanded=${open} aria-label=${`${teacherCall(me.name)}, 내 계정 메뉴`} onClick=${() => setOpen(!open)}>
      <span class="nm">${teacherTitle(me.name).name}</span>${teacherTitle(me.name).title && html`<span class="rl">${teacherTitle(me.name).title}</span>`}<${Icon} name="chevronDown" size="sm" /></button>
    ${open && html`<div class="pop" role="menu">
      <div class="pop-h"><div style="font-weight:750">${me.name}</div><div class="faint" style="font-size:12.5px">${me.owner ? '원장님' : '선생님'}, 아이디 ${me.login_id}</div></div>
      <a href="#/settings" role="menuitem" onClick=${() => setOpen(false)}><${Icon} name="settings" />설정</a>
      <a href="#/settings/account" role="menuitem" onClick=${() => setOpen(false)}><${Icon} name="user" />내 계정</a>
      <a href="#/settings/preview" role="menuitem" onClick=${() => setOpen(false)}><${Icon} name="phone" />학생 화면 보기</a>
      <button class="pi" role="menuitem" onClick=${() => { setOpen(false); onLogout(); }}><${Icon} name="logout" />로그아웃</button>
    </div>`}
  </div>`;
}

// ================================================================ 빠른 찾기 (Ctrl+K)
let palCache = null;
function Palette({ me, onClose, onLogout }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [data, setData] = useState(palCache);
  const inp = useRef(null);
  const box = useRef(null);
  useEffect(() => {
    if (inp.current) inp.current.focus();
    if (!palCache || Date.now() - palCache.t > 60000) {
      Promise.all([api('/api/admin/lectures'), api('/api/admin/classes'), api('/api/admin/students')])
        .then(([l, c, s]) => {
          palCache = { t: Date.now(), lectures: l.lectures, classes: c.classes, students: s.students };
          setData(palCache);
        })
        .catch(() => setData({ lectures: [], classes: [], students: [] }));
    }
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, []);
  const run = (it) => {
    onClose();
    if (typeof it.to === 'function') it.to();
    else go(it.to);
  };
  const acts = [
    { icon: 'sparkles', label: '새 강의 만들기', hint: '지문을 붙여 넣어 판서 강의를 만들어요', to: '/new' },
    { icon: 'upload', label: '내 영상 올리기', hint: '직접 찍은 강의 영상을 올려요', to: '/new?mode=upload' },
    { icon: 'send', label: '숙제 내기', hint: '완성된 강의를 반에 내요', to: () => openAssign({}) },
    { icon: 'userPlus', label: '학생 넣기', to: () => go(`/classes?add=${Date.now()}`) },
    { icon: 'plus', label: '반 만들기', to: () => go(`/classes?new=${Date.now()}`) },
    { icon: 'chart', label: '시청표 보기', hint: '학생마다 강의를 얼마나 봤는지', to: '/classes?tab=watch' },
    { icon: 'clipboardCheck', label: '시험 만들기', hint: '확인 문제와 문제 은행에서 골라 시험지를 만들어요', to: '/exams/new' },
    { icon: 'list', label: '시험 목록', hint: '만든 시험, 인쇄, 반에 내기, 결과', to: '/exams' },
    { icon: 'book', label: '문법 문제 고르기', hint: '아이비 그래머: 개념별 문제로 문제지, 시험지, 정답지를 만들어요', to: '/grammar' },
    { icon: 'printer', label: '만든 문법 문제지', hint: '아이비 그래머에서 만든 문제지 인쇄', to: '/grammar/sets' },
    { icon: 'trophy', label: '성적 보기', hint: '반 학생들의 확인 문제, 숙제, 시험 점수', to: '/classes?tab=scores' },
    { icon: 'clipboard', label: '레벨테스트', hint: '시험 링크 보내기, 결과와 리포트', to: '/classes/lt' },
    { icon: 'type', label: '판서 스타일', to: '/settings/board', owner: true },
    { icon: 'cpu', label: '제작 엔진', to: '/settings/engine' },
    { icon: 'phone', label: '학생 화면 보기', to: '/settings/preview' },
    { icon: 'school', label: '학원 정보', to: '/settings', owner: true },
    { icon: 'users', label: '선생님 계정', hint: '선생님을 더하고 비밀번호를 다시 정해요', to: '/settings/teachers', owner: true },
    { icon: 'user', label: '내 계정', hint: '비밀번호 바꾸기', to: '/settings/account' },
    { icon: 'logout', label: '로그아웃', to: onLogout },
  ].filter((a) => !a.owner || (me && me.owner));
  // 앞부분이 맞는 것부터: 묶음 안에서도, 묶음끼리도 점수 높은 쪽이 위로 와요
  const best = (fields) => Math.max(...fields.map((x) => matchScore(x, q)));
  const rank = (list) => list.filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
  let groups = [];
  const A = rank(acts.map((a) => ({ ...a, sc: best([a.label]) })));
  if (A.length) groups.push(['할 일', q ? A : A.slice(0, 5)]);
  if (data) {
    const L = rank(data.lectures.map((l) => ({ icon: l.status === 'done' ? 'video' : 'hourglass', label: lecMain(l), hint: [lecSub(l), STATUS[l.status] ? STATUS[l.status][0] : ''].filter(Boolean).join(', '), to: `/lecture/${l.id}`, sc: best([l.title, l.source]) }))).slice(0, q ? 8 : 5);
    if (L.length) groups.push([q ? '강의' : '최근 강의', L]);
    if (q) {
      const C = rank(data.classes.map((c) => ({ icon: 'users', label: c.name, hint: `학생 ${c.students}명`, to: `/classes/${c.id}`, sc: best([c.name]) }))).slice(0, 5);
      if (C.length) groups.push(['반', C]);
      const S = rank(data.students.map((x) => ({ icon: 'user', label: x.name, hint: `${x.class_name || '반 없음'}, 아이디 ${x.login_id}`, to: `/classes/${x.class_id || 'none'}/students?s=${x.id}`, sc: best([x.name, x.login_id]) }))).slice(0, 8);
      if (S.length) groups.push(['학생', S]);
      groups = groups.map((g, i) => [g, i]).sort((a, b) => b[0][1][0].sc - a[0][1][0].sc || a[1] - b[1]).map((x) => x[0]);
    }
  }
  const flat = groups.flatMap((g) => g[1]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    const el = box.current && box.current.querySelector('.po.on');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(flat.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flat[sel]) run(flat[sel]);
    }
  };
  let k = -1;
  return html`<div class="palette-bd" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <div class="palette" role="dialog" aria-modal="true" aria-label="빠른 찾기">
      <div class="pin"><${Icon} name="search" size="lg" />
        <input ref=${inp} value=${q} onInput=${(e) => setQ(e.target.value)} onKeyDown=${onKey} placeholder="강의, 반, 학생, 할 일 찾기 (초성도 돼요)" aria-label="찾기" autocomplete="off" spellcheck="false" />
        <kbd class="hide-m">Esc</kbd><button class="btn ghost sm hide-d" onClick=${onClose}>닫기</button></div>
      <div class="pres" ref=${box} role="listbox">
        ${groups.map(([g, items]) => html`<div class="pg">${g}</div>${items.map((it) => {
          k += 1;
          const i = k;
          return html`<button class=${`po ${i === sel ? 'on' : ''}`} role="option" aria-selected=${i === sel} onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => run(it)}>
            <span class="pi"><${Icon} name=${it.icon} size="sm" /></span><span class="pt"><div>${it.label}</div>${it.hint && html`<small>${it.hint}</small>`}</span></button>`;
        })}`)}
        ${!flat.length && html`<div class="pempty">${data ? `'${q}'에 맞는 것이 없어요` : '불러오는 중…'}</div>`}
      </div>
      <div class="pfoot hide-m"><span>↑↓ 고르기</span><span>Enter 열기</span><span>${MOD_KEY} K 열고 닫기</span></div>
    </div>
  </div>`;
}

// ================================================================ 표지 (썸네일이 없으면 작은 칠판)
// 강의 이름은 출처가 먼저예요 (모의고사 몇 번, 교과서 몇 과로 바로 알아보게). 출처가 없으면 제목
export const lecMain = grLectureName;
// 목록과 강의 화면 제목: [풀이]·[내신] 꼬리표를 색 칸으로 (11/30 원장님 '모의고사 풀이인지 내신 강의인지 구분이 가게')
export const KindPill = ({ l }) => { const t = lecKindTag(l); return t ? html`<span class=${`kd ${KIND_TAG_CLS[t]}`} title=${kindTagTitle(l)}>${t}</span>` : null; };
export const LecTitle = ({ l }) => html`<${KindPill} l=${l} />${grLectureBase(l)}`;
export const lecSub = grLectureSub;
const grLesson = grLessonOf;
// 찾는 말: 이름, 제목, 출처에 더해 '2권 3강'처럼 0 없이 쓴 번호로도 찾아요
const lecFind = (l) => { const x = grLesson(l); return `${lecMain(l)} ${l.title || ''} ${l.source || ''}${x ? ` ${x.vol}권 ${x.n}강` : ''}`; };
// 출처 차례: 숫자는 크기대로(3과 < 10과), 출처가 없는 강의는 뒤에 제목 차례로
const LEC_SORTS = [['src', '출처 차례'], ['az', '가나다순 (ㄱ → ㅎ)'], ['za', '가나다 역순 (ㅎ → ㄱ)'], ['new', '최근 만든 순'], ['old', '오래된 순']];
const SORT_KO = typeof Intl !== 'undefined' ? new Intl.Collator('ko', { numeric: true, sensitivity: 'base' }) : null;
export const bySource = (a, b) => {
  const ka = a.source ? `0${a.source}\u0000${a.title || ''}` : `1${a.title || ''}`;
  const kb = b.source ? `0${b.source}\u0000${b.title || ''}` : `1${b.title || ''}`;
  return SORT_KO ? SORT_KO.compare(ka, kb) : ka < kb ? -1 : ka > kb ? 1 : 0;
};

export function Cover({ lec, sm }) {
  const working = WORKING.includes(lec.status);
  const dim = working || ['review', 'failed', 'manual'].includes(lec.status);
  return html`<div class=${`cover chalkboard ${sm ? 'sm' : ''} ${dim ? 'work' : ''}`}>
    ${lec.has_thumb ? html`<img src=${`/media/lecture/${lec.id}/thumb`} alt="" loading="lazy" />`
      : html`<div class="cv"><div class="cs">${lec.source ? lec.title : lec.tool === 'manual' ? '내가 찍은 강의' : '지문 강의'}</div><div class="ctt">${lecMain(lec)}</div></div>`}
    ${!sm && lec.status !== 'done' && html`<div class="state"><${StatusChip} status=${lec.status} /></div>`}
    ${lec.status === 'done' && lec.duration ? html`<span class="dur num">${fmtDur(lec.duration)}</span>` : null}
    ${!sm && working && lec.progress > 0 ? html`<div class="prog"><${Bar} value=${lec.progress} thin /></div>` : null}
  </div>`;
}

// 아직 안 끝낸 학생 가운데 앱 알림을 켠 학생 휴대폰에 지금 숙제 알림을 보내요 (서버가 몇 명씩 보내서 남으면 이어서 불러요)
async function sendAsgPush(a) {
  const n = (a.stats && a.stats.push) || 0;
  if (!(await confirmBox({ title: `${n}명에게 앱 알림을 보낼까요?`, body: `${a.class_name ? `${a.class_name} ` : ''}「${a.title}」 아직 안 끝낸 학생 가운데 알림을 켠 학생 휴대폰에 숙제 알림이 떠요.`, ok: '보내기' }))) return;
  let after = 0;
  let sent = 0;
  try {
    for (let i = 0; i < 30; i++) {
      const r = await api(`/api/admin/assignments/${a.id}/push`, { method: 'POST', body: { after } });
      sent += r.sent || 0;
      if (r.next == null) break;
      after = r.next;
    }
    toast(sent ? `${sent}명에게 알림을 보냈어요` : '알림을 보내지 못했어요. 학생이 알림을 다시 켜야 할 수 있어요', sent ? undefined : 'err');
  } catch (e) {
    toastErr(e);
  }
}

// 과제 한 줄: 반, 마감, 끝낸 학생(강의를 다 보고 숙제까지), 강의, 확인 문제, 숙제를 한 학생 수, 아직 안 끝낸 학생, 카톡으로 보내기, 경고와 앱 알림
function AsgRow({ a, academy, showClass = true, showTitle = true, onClick, actions }) {
  const d = dueLabel(a.due_at);
  const st = a.stats || { total: 0, done: 0, watched: 0, quiz: null, hw: null };
  const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
  const left = st.total - st.done;
  const pend = st.pending;
  const kinds = [['강의', st.watched], ['확인 문제', st.quiz], ['숙제', st.hw]].filter(([, n]) => n != null);
  return html`<li class=${`asg ${onClick ? 'click' : ''} ${a.closed_at ? 'closed' : ''} ${hwKind(a) ? 'gr' : ''}`} onClick=${onClick}>
    <div class="asg-top">
      ${showClass && html`<span class="cls-tag" style=${a.class_color ? `--c:${a.class_color}` : ''}>${a.class_name}</span>`}
      ${hwChip(a)}
      ${a.picked ? html`<span class="chip sky" title=${pickedTitle(a)}>${whoText(a)}</span>` : null}
      ${showTitle ? html`<b class="asg-t ellipsis">${lecMain(a)}</b>` : null}
      <span class="spacer"></span>
      ${a.closed_at ? html`<span class="chip">목록에서 지움</span>` : d ? html`<span class=${`chip ${d.tone}`}>${d.text}</span>` : html`<span class="chip">마감 없음</span>`}
      ${actions}
    </div>
    ${showTitle && lecSub(a) && html`<div class="asg-sub ellipsis">${lecSub(a)}</div>`}
    ${a.gr && html`<div class="asg-sub ellipsis">${a.per ? '학생마다 틀린 문제' : `${a.n}문항`}, ${a.mode === 'paper' ? '종이로 풀기' : '학생 앱에서 풀기'}${a.closed ? ', 마감함' : ''}${a.avg != null ? `, 평균 ${a.avg}%` : ''}</div>`}
    ${(a.ls || a.vc || a.ex) && html`<div class="asg-sub ellipsis">${hwSub(a)}</div>`}
    <div class="asg-prog"><${Bar} value=${pct} /><span class="n num">${st.done}/${st.total}명 ${doneWord(a)}</span></div>
    ${st.total > 0 && kinds.length > 1 && html`<div class="asg-kinds">${kinds.map(([t, n]) => html`<span class=${n >= st.total ? 'full' : ''}>${t} <b class="num">${n}/${st.total}</b></span>`)}</div>`}
    ${st.total > 0 && left > 0 && html`<div class="asg-pend">
      <span>아직 ${pend && pend.length ? html`<b>${pend.slice(0, 5).map((p) => missText(p, st)).join(', ')}</b>${left > 5 ? ` 외 ${left - 5}명` : ''}` : html`<b>${left}명</b>`}</span>
      ${pend && html`<button class="btn link" onClick=${(e) => { e.stopPropagation(); shareText(reminderText(a, academy)); }}>카톡으로 보내기</button>`}</div>`}
    ${st.total > 0 && left > 0 && pend && (st.seen > 0 || st.push > 0) && html`<div class="asg-alert">
      ${st.seen > 0 && html`<span title="학생 앱을 열 때 이 숙제 경고 창을 본 학생"><${Icon} name="alert" size="sm" />경고 창을 본 학생 ${st.seen}명</span>`}
      ${st.push > 0 && html`<span title="학생 앱에서 숙제 알림을 켠 학생"><${Icon} name="bell" size="sm" />앱 알림을 켠 학생 ${st.push}명</span>`}
      ${st.push > 0 && a.id && html`<button class="btn link" onClick=${(e) => { e.stopPropagation(); sendAsgPush(a); }}>지금 앱 알림 보내기</button>`}</div>`}
    ${st.total > 0 && left === 0 && html`<div class="asg-all"><${Icon} name="checkCircle" size="sm" />${allDone(a)}</div>`}
  </li>`;
}
// 아이비 그래머 숙제를 반 화면 문법 칸에서 열기
const grPath = (a) => `/classes/${a.class_id}/grammar?asg=${a.gr_id || a.id}`;
// 앱에서 푸는 숙제 (11/11): 문법 문제지(gr), 듣기(ls), 단어 시험(vc). 과제 판과 반 → 과제에서 강의 과제와 같이 보여요
const HW_KIND = { gr: ['문법', '아이비 그래머 문법 문제지'], ls: ['듣기', '아이비 리스닝 듣기 평가'], vc: ['단어', '아이비 보카마스터 단어 시험'], ex: ['시험', '확인 문제와 문제 은행으로 만든 시험'] };
const hwKind = (a) => (a.gr ? 'gr' : a.ls ? 'ls' : a.vc ? 'vc' : a.ex ? 'ex' : '');
const EVAL_NAME = { week: '주간 평가', month: '월간 평가' };
const hwChip = (a, cls = '') => {
  const k = hwKind(a);
  return k ? html`<span class=${`chip board ${cls}`} title=${HW_KIND[k][1]}>${HW_KIND[k][0]}</span>${a.eval ? html`<span class=${`chip amber ${cls}`} title="한 번만 풀고, 정답은 평가가 끝난 뒤에 보여요">${EVAL_NAME[a.eval] || '평가'}</span>` : null}` : null;
};
// 반에서 보기: 문법은 그 문제지, 듣기는 반 → 듣기, 단어 시험은 반 → 단어에서 그 시험
const hwPath = (a) => (a.gr ? grPath(a) : a.ls ? `/classes/${a.class_id}/listen` : a.vc ? `/classes/${a.class_id}/voca?test=${encodeURIComponent(a.test_id)}` : a.ex ? `/exams/${a.exam_id}` : `/classes/${a.class_id}`);
// 듣기, 단어 시험 줄 설명: '17문항, 학생 앱 듣기 탭에서 풀기, 숙달 기준 80점, 처음 점수 평균 72%'
const hwSub = (a) => [
  a.vc ? `${a.track === 's' ? '문장' : '단어'} ${a.per ? `학생마다 틀린 것 (평균 ${a.n}문항)` : `${a.n}문항`}` : `${a.n}문항`,
  a.ls ? '학생 앱 듣기 탭에서 풀기' : a.ex ? '학생 앱 홈에서 한 번만 풀기' : '학생 앱 단어 탭에서 시험',
  a.mastery ? `숙달 기준 ${a.mastery.master}점` : '',
  a.ls && a.dict ? '틀린 문항은 받아쓰기까지' : '',
  a.avg != null ? `처음 점수 평균 ${a.avg}%` : '',
  a.note || '',
].filter(Boolean).join(', ');
const doneWord = (a) => (a.mastery ? '숙달' : a.gr || a.ls ? '풀었음' : a.vc || a.ex ? '시험 봄' : '끝냄');
const allDone = (a) => (a.mastery ? '모두 숙달했어요' : a.gr || a.ls ? '모두 풀었어요' : a.vc || a.ex ? '모두 시험을 봤어요' : a.stats && a.stats.hw != null ? '모두 강의를 다 보고 숙제까지 냈어요' : '모두 다 봤어요');

// ================================================================ 오늘
// 학습 도구 바로 가기 (11/10 원장님 '문법, 리스닝, 단어가 안 보여요'): 위 메뉴는 네 개 그대로 두고, 오늘 화면 위쪽에 한 판으로 크게 보여요.
// 단어는 반마다 설정이라 반 화면 단어 탭(첫 반)으로 가요
const TOOLS = [
  ['#/classes?tab=voca', 'bookOpen', '단어', '아이비 보카마스터'],
  ['#/listen', 'headphones', '듣기', '아이비 리스닝'],
  ['#/grammar', 'book', '문법', '아이비 그래머'],
  ['#/exams', 'clipboardCheck', '시험', '시험지 만들기'],
];
function ToolRow() {
  return html`<nav class="tools-row" aria-label="학습 도구">${TOOLS.map(([href, ic, t, name]) => html`<a class="tool" href=${href}>
    <span class="ti"><${Icon} name=${ic} /></span><span class="tt"><b>${t}</b><small>${name}</small></span><${Icon} name="chevronRight" size="sm" /></a>`)}</nav>`;
}

function TodayVocaNotice({ assignments }) {
  return html`<div class="notice"><${Icon} name="info" /><div>지금 단어 시험 ${assignments.filter((a) => a.vc).length}개를 보여요. 이전 시험은 반의 숙제에서 더 볼 수 있어요.</div><a class="btn link sm" href="#/classes">반 목록</a></div>`;
}

function buildTodos(data, on, academy, owner) {
  const out = [];
  const c = data.counts;
  // Claude API 크레딧이 없어서 엔진이 대본과 문제 만들기를 멈춰 뒀어요. 충전하면 저절로 이어서 만들어요
  if (on && creditWait(data.engine.info)) {
    out.push(owner
      ? { text: 'Claude API 크레딧이 없어서 대본과 문제 만들기를 멈춰 두었어요', sub: '충전하면 저절로 이어서 만들어요. Claude 앱 구독과는 따로 충전해요', go: '충전하기', act: () => window.open(BILLING_URL, '_blank', 'noopener') }
      : { text: 'Claude API 크레딧이 없어서 대본과 문제 만들기를 멈춰 두었어요', sub: '원장님이 충전하면 저절로 이어서 만들어요', go: '엔진 보기', act: () => go('/settings/engine') });
  }
  for (const j of data.jobs.filter((x) => x.status === 'review')) out.push({ text: `「${j.title}」 대본과 판서를 확인해 주세요`, sub: j.source, go: '검수하기', act: () => go(`/review/${j.id}`) });
  for (const j of data.jobs.filter((x) => x.status === 'failed')) out.push({ text: `「${j.title}」 만들기가 멈췄어요`, sub: j.error, go: '살펴보기', act: () => go(`/lecture/${j.id}`) });
  // 곧 마감인 과제: 같은 묶음(같은 시험, 같은 과를 같은 학생에게 같은 마감으로)은 한 줄로 (11/10)
  const soon = Date.now() + 2 * 86400000;
  const soonList = data.assignments.filter((a) => a.stats && a.due_at && a.due_at * 1000 >= Date.now() && a.due_at * 1000 <= soon && a.stats.total - a.stats.done > 0);
  for (const b of asgBundles(soonList)) {
    const a = b.items[0];
    const many = b.items.length > 1;
    const who = whoText(a);
    const names = many ? [...new Map(b.items.flatMap((x) => (x.stats.pending || []).map((p) => [p.id, p.name]))).values()] : (a.stats.pending || []).map((p) => missText(p, a.stats));
    out.push({
      text: `${a.class_name}${who ? ` ${who}` : ''} ${many ? `「${b.title || b.stem}」 강의 ${b.items.length}개` : `「${a.title}」`} ${dueLabel(a.due_at).text}, 아직 ${many ? bundleStat(b.items).left : a.stats.total - a.stats.done}명이 끝내지 않았어요`,
      sub: names.slice(0, 8).join(', '),
      go: '카톡으로 보내기',
      act: () => shareText(reminderSetText(b.items, academy)),
    });
  }
  // 학습 보고서: 주말과 월요일에는 주간, 달 초 사흘은 월간 (반 → 보고서)
  if (c.classes && c.students) {
    const t = new Date();
    if (t.getDate() <= 3) out.push({ text: '지난달 월간 학습 보고서를 부모님께 보내 주세요', sub: '반 → 보고서에서 학생마다 PDF로 저장해요', go: '보고서', act: () => go('/classes?tab=report&p=m') });
    else if ([6, 0, 1].includes(t.getDay())) out.push({ text: t.getDay() === 1 ? '지난주 학습 보고서를 부모님께 보내 주세요' : '이번 주 학습 보고서를 보낼 때예요', sub: '반 → 보고서에서 학생마다 PDF로 저장해요', go: '보고서', act: () => go('/classes?tab=report') });
  }
  // 기록 백업: 엔진이 일주일에 한 번 받아요. 9일 넘게 못 받았으면(엔진이 꺼져 있었으면) 원장님께 알려요
  if (owner && data.backup_at != null && c.students > 0) {
    const bd = data.backup_at ? Math.floor((Date.now() / 1000 - data.backup_at) / 86400) : null;
    if (bd === null || bd > 9) out.push({ text: bd === null ? '학생 기록을 아직 한 번도 내려받지 않았어요' : `학생 기록을 내려받은 지 ${bd}일 지났어요`, sub: '학원 PC의 제작 엔진을 켜 두면 일주일에 한 번 스스로 받아요. 지금 직접 받을 수도 있어요', go: '내려받기', act: () => go('/settings/backup') });
  }
  if (c.flags > 0) out.push({ text: `학생이 문제나 정답이 이상하다고 알린 문항이 ${c.flags}개 있어요`, sub: '정답을 확인하거나 고쳐 주세요. AI가 만든 정답의 틀린 곳을 학생이 찾아 준 것일 수 있어요', go: '살펴보기', act: () => openFlags() });
  if (owner && c.share_asks > 0) out.push({ text: `원장님 학원 ${c.share_asks}곳이 교재 자료를 신청했어요`, sub: '허락하면 10분 안에 그 학원 강의실에 교재 자료가 들어가요', go: '살펴보기', act: () => go('/settings') });
  if (c.lt_new > 0) out.push({ text: `새 레벨테스트 결과가 ${c.lt_new}개 있어요`, sub: '결과를 확인하고 학부모님께 리포트를 보내 주세요', go: '결과 보기', act: () => go('/classes/lt') });
  if (!data.engine.connected) out.push(owner ? { text: '학원 PC에 제작 엔진을 설치해 주세요', sub: '설치 파일 하나만 실행하면 돼요', go: '설치하기', act: () => go('/settings/engine') } : { text: '제작 엔진이 아직 연결되지 않았어요', sub: '원장님 계정에서 학원 PC에 설치해요', go: '엔진 보기', act: () => go('/settings/engine') });
  else if (!on && c.working > 0) out.push({ text: `강의 ${c.working}개가 제작 엔진을 기다리고 있어요`, sub: '학원 PC에서 제작 엔진을 켜 주세요', go: '엔진 보기', act: () => go('/settings/engine') });
  if (!c.classes) out.push({ text: '반을 만들고 학생을 넣어 주세요', sub: '학생은 받은 아이디로 휴대폰에서 강의를 봐요', go: '반 만들기', act: () => go(`/classes?new=${Date.now()}`) });
  // 복구 코드가 없으면 할 일이 많아도 이 줄은 꼭 보여요
  const rec = data.recovery_ready === false ? { text: '비밀번호를 잊을 때를 대비해 복구 코드를 만들어 두세요', sub: '사진이나 종이로 보관해 두면 언제든 새 비밀번호를 정할 수 있어요', go: '만들기', act: () => go('/settings/account?rc=1') } : null;
  return rec ? [...out.slice(0, 5), rec] : out.slice(0, 6);
}

function Today({ me, info }) {
  const { data, loading, reload } = useAsync(() => api('/api/admin/dashboard'), []);
  const [todayView, setTodayViewRaw] = useState(() => {
    try {
      return localStorage.getItem('ivy.today') || 'new';
    } catch {
      return 'new';
    }
  });
  const setTodayView = (v) => {
    setTodayViewRaw(v);
    try {
      localStorage.setItem('ivy.today', v);
    } catch {
      /* 기억 못 해도 괜찮아요 */
    }
  };
  // 예전 오늘 화면의 과제 판 탭 (고르기 전에는 마감 다가옴 → 진행 중 → 마감 지남 가운데 과제가 있는 첫 칸)
  const [asgTab0, setAsgTab] = useState(null);
  useEvent('ivy:changed', () => reload(true));
  useEffect(() => {
    const working = data && data.jobs.some((j) => WORKING.includes(j.status));
    const t = setInterval(() => reload(true), working ? 6000 : 30000);
    return () => clearInterval(t);
  }, [data]);
  const now = new Date();
  const dateStr = `${now.getMonth() + 1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}요일`;
  if (loading && !data) return html`<div class="page"><div class="today chalkboard" style="min-height:190px"></div><div class="today-grid"><${Skel} h=${260} /><${Skel} h=${260} /></div></div>`;
  if (!data) return html`<div class="page"><${Empty} title="불러오지 못했어요" action=${html`<${Btn} onClick=${() => reload()}>다시 시도</${Btn}>`} /></div>`;
  const eng = data.engine;
  const on = engineOnline(eng.last_seen);
  const academy = data.academy_name || info.academy_name;
  const todos = buildTodos(data, on, academy, me.owner);
  const engLine = on ? `제작 엔진 켜짐, ${(eng.info && eng.info.status) || '대기 중'}` : eng.connected ? `제작 엔진 꺼짐, ${ago(eng.last_seen)}` : '제작 엔진 연결 전';
  if (todayView !== 'old') return html`<${TodayNew} me=${me} data=${data} on=${on} academy=${academy} todos=${todos} engLine=${engLine} dateStr=${dateStr} onOld=${() => setTodayView('old')} />`;
  const nowS = Math.floor(Date.now() / 1000);
  const aGroups = data.assignments.map((a) => asgGroup(a, nowS));
  const liveN = aGroups.filter((g) => g !== 'late').length;
  const asgTab = asgTab0 || (aGroups.includes('soon') ? 'soon' : aGroups.includes('open') ? 'open' : 'late');
  return html`<div class="page">
    <section class="today chalkboard" aria-label="오늘 할 일">
      <div class="today-top">
        <div><div class="date">${dateStr}</div><h1>안녕하세요, ${teacherCall(me.name)}</h1></div>
        <button class="eng" onClick=${() => go('/settings/engine')}><span class=${`eng-dot ${on && creditWait(eng.info) ? 'wait' : on ? 'on' : eng.connected ? 'off' : ''}`}></span>${engLine}</button>
      </div>
      ${todos.length ? html`<ul class="todo">${todos.map((t) => html`<li><button class="todo-i" onClick=${t.act}><span class="box"></span>
          <span class="tx">${t.text}${t.sub ? html`<small class="ellipsis">${t.sub}</small>` : null}</span><span class="go">${t.go}<${Icon} name="chevronRight" size="sm" /></span></button></li>`)}</ul>`
        : html`<div class="todo-calm"><span>오늘 챙길 일은 없어요. 새 지문으로 강의를 만들어 볼까요?</span><a class="btn chalk sm" href="#/new"><${Icon} name="plus" size="sm" />새 강의</a></div>`}
    </section>
    <${ToolRow} />
    ${data.voca_more && html`<${TodayVocaNotice} assignments=${data.assignments} />`}
    <div class="today-grid">
      <section class="panel td2-asg">
        <div class="panel-h"><h2>숙제</h2>${liveN > 0 && html`<span class="count num">${liveN}</span>`}<span class="spacer"></span>
          <${Btn} kind="ghost" size="sm" icon="clipboardCheck" onClick=${() => openEval({})}>평가 내기</${Btn}>
          ${data.assignments.length > 0 && html`<${Btn} kind="ghost" size="sm" icon="send" onClick=${() => openAssign({})}>숙제 내기</${Btn}>`}</div>
        ${data.assignments.length ? html`<${AsgBoard} asg=${data.assignments} academy=${academy} tab=${asgTab} setTab=${setAsgTab} />`
          : html`<${Empty} icon="send" title="진행 중인 숙제가 없어요" action=${html`<${Btn} kind="soft" icon="send" onClick=${() => openAssign({})}>숙제 내기</${Btn}>`}>완성된 강의를 반에 내면, 누가 다 봤는지 여기서 바로 보여요.</${Empty}>`}
      </section>
      <div class="stack lg">
        <section class="panel">
          <div class="panel-h"><h2>만드는 강의</h2><span class="spacer"></span><a class="btn ghost sm" href="#/lectures">강의 전체<${Icon} name="chevronRight" size="sm" /></a></div>
          ${data.jobs.length ? html`<ul class="rows">${data.jobs.map((j) => html`<${TodayJobRow} key=${j.id} job=${j} />`)}</ul>`
            : html`<${Empty} icon="sparkles" title="만드는 강의가 없어요">지문을 넣으면 학원 PC가 판서 강의 영상을 만들어요.</${Empty}>`}
        </section>
        <section class="panel">
          <div class="panel-h"><h2>최근 시청</h2></div>
          ${data.recent.length ? html`<ul class="rows feed">${data.recent.map((r) => html`<${TodayWatchRow} key=${`${r.user_id}/${r.lecture_id}`} record=${r} />`)}</ul>`
            : html`<${Empty} icon="eye" title="아직 시청 기록이 없어요">학생이 강의를 보면 여기에 바로 나타나요.</${Empty}>`}
        </section>
      </div>
    </div>
    <div class="td-foot"><button class="btn link" onClick=${() => setTodayView('new')}>새 오늘 화면으로 보기</button></div>
  </div>`;
}

// ================================================================ 오늘 (새 화면): 한눈에 보는 숫자 네 칸, 챙길 일, 과제는 한 줄씩(누르면 펼쳐요), 오른쪽에 만드는 강의와 최근 시청
const DAY = 86400;
function asgGroup(a, nowS) {
  if (a.due_at && a.due_at < nowS) return 'late';
  if (a.due_at && a.due_at - nowS <= 3 * DAY) return 'soon';
  return 'open';
}
function TodayNew({ me, data, on, academy, todos, engLine, dateStr, onOld }) {
  const nowS = Math.floor(Date.now() / 1000);
  const asg = data.assignments || [];
  const groups = { soon: [], open: [], late: [] };
  for (const a of asg) groups[asgGroup(a, nowS)].push(a);
  groups.soon.sort((a, b) => a.due_at - b.due_at);
  const first = groups.soon.length ? 'soon' : groups.open.length ? 'open' : 'late';
  // 직접 고른 탭은 기억하고, 기본 탭은 최신 숙제에 맞춰요.
  const [tabChoice, setTab] = useState(null);
  const tab = tabChoice ?? first;
  const [allTodo, setAllTodo] = useState(false);
  const live = asg.filter((a) => asgGroup(a, nowS) !== 'late');
  const working = data.jobs.filter((j) => WORKING.includes(j.status));
  const allReviews = data.counts?.review;
  const reviewCount = allReviews ?? data.jobs.filter((j) => j.status === 'review').length;
  const recentFailures = data.jobs.filter((j) => j.status === 'failed').length;
  const jobNotices = [];
  if (reviewCount) jobNotices.push(`${allReviews == null ? '최근 ' : ''}대본 검토 ${reviewCount}개`);
  if (recentFailures) jobNotices.push(`최근 제작 실패 ${recentFailures}개`);
  const eng = data.engine;
  const showSection = (id) => requestAnimationFrame(() => {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  });
  const todoList = allTodo ? todos : todos.slice(0, 3);
  return html`<div class="page td2">
    <header class="td2-h">
      <div><div class="td2-date">${dateStr}</div><h1>안녕하세요, ${teacherCall(me.name)}</h1></div>
      <button class="td2-eng" onClick=${() => go('/settings/engine')}><span class=${`eng-dot ${on && creditWait(eng.info) ? 'wait' : on ? 'on' : eng.connected ? 'off' : ''}`}></span><span class="ellipsis">${engLine}</span></button>
    </header>
    <${TodayMetrics} live=${live} recent=${data.recent || []} working=${working} workingCount=${data.counts?.working ?? working.length}
      lateCount=${groups.late.length} jobNotice=${jobNotices.join(', ')} engineOn=${on}
      openAssignments=${() => {
        setTab(null);
        showSection('td-asg');
      }} openRecent=${() => showSection('td-recent')} openLectures=${() => go('/lectures')} />
    <${ToolRow} />
    ${data.voca_more && html`<${TodayVocaNotice} assignments=${asg} />`}
    ${todos.length > 0 && html`<section class="panel td2-todo" aria-label="챙길 일">
      <div class="panel-h"><h2>챙길 일</h2><span class="count num">${todos.length}</span></div>
      <ul>${todoList.map((t) => html`<li><button class="td2-todo-i" onClick=${t.act}><span class="tx"><b>${t.text}</b>${t.sub ? html`<small class="ellipsis">${t.sub}</small>` : null}</span><span class="go">${t.go}<${Icon} name="chevronRight" size="sm" /></span></button></li>`)}</ul>
      ${todos.length > 3 && html`<button class="btn link td2-more" onClick=${() => setAllTodo(!allTodo)}>${allTodo ? '접기' : `${todos.length - 3}개 더 보기`}</button>`}
    </section>`}
    <div class="td2-grid">
      <section class="panel td2-asg" id="td-asg" tabindex="-1">
        <div class="panel-h"><h2>숙제</h2><span class="spacer"></span><${Btn} kind="ghost" size="sm" icon="clipboardCheck" title="그 기간에 숙제로 낸 단원에서 숙제와 다른 문제로 주간, 월간 평가를 만들어 내요" onClick=${() => openEval({})}>평가 내기</${Btn}>${asg.length > 0 && html`<${Btn} kind="ghost" size="sm" icon="send" onClick=${() => openAssign({})}>숙제 내기</${Btn}>`}</div>
        ${!asg.length ? html`<${Empty} icon="send" title="진행 중인 숙제가 없어요" action=${html`<${Btn} kind="soft" icon="send" onClick=${() => openAssign({})}>숙제 내기</${Btn}>`}>완성된 강의를 반에 내면, 누가 다 봤는지 여기서 바로 보여요.</${Empty}>`
          : html`<${AsgBoard} asg=${asg} academy=${academy} tab=${tab} setTab=${setTab} />`}
      </section>
      <div class="stack lg">
        <section class="panel">
          <div class="panel-h"><h2>만드는 강의</h2><span class="spacer"></span><a class="btn ghost sm" href="#/lectures">강의 전체<${Icon} name="chevronRight" size="sm" /></a></div>
          ${data.jobs.length ? html`<ul class="rows td2-jobs">${data.jobs.slice(0, 6).map((j) => html`<${TodayJobRow} key=${j.id} job=${j} compact />`)}</ul>`
            : html`<p class="faint td2-none">만드는 강의가 없어요.</p>`}
        </section>
        <section class="panel" id="td-recent" tabindex="-1">
          <div class="panel-h"><h2>최근 시청</h2></div>
          ${data.recent.length ? html`<ul class="rows feed">${data.recent.slice(0, 6).map((r) => html`<${TodayWatchRow} key=${`${r.user_id}/${r.lecture_id}`} record=${r} />`)}</ul>`
            : html`<p class="faint td2-none">아직 시청 기록이 없어요.</p>`}
        </section>
      </div>
    </div>
    <div class="td-foot"><button class="btn link" onClick=${onOld}>예전 오늘 화면으로 보기</button></div>
  </div>`;
}

function TodayJobRow({ job, compact = false }) {
  const detail = compact ? '' : [lecSub(job), madeBy(job), job.progress_msg].filter(Boolean).join(', ');
  return html`<li class="td-row"><a class="td-row-body" href=${`#/lecture/${job.id}`}>
    <div class="row" style="gap:10px"><b class="ellipsis" style="flex:1;min-width:0">${lecMain(job)}</b><${StatusChip} status=${job.status} /></div>
    ${detail && html`<div class="faint ellipsis" style="font-size:13px;margin-top:2px">${detail}</div>`}
    ${WORKING.includes(job.status) && job.progress > 0 && html`<div style=${`margin-top:${compact ? 7 : 8}px`}><${Bar} value=${job.progress} thin tone="seen" /></div>`}
  </a></li>`;
}

function TodayWatchRow({ record }) {
  const r = record;
  const Wrapper = r.class_id ? 'a' : 'div';
  return html`<li class="td-row"><${Wrapper} class="td-row-body td-watch-row" href=${r.class_id ? `#/classes/${r.class_id}/watch` : undefined}>
    <div class="avatar">${initial(r.student)}</div>
    <div style="flex:1;min-width:0"><div class="ellipsis"><span class="who">${r.student}</span> <span class="faint" style="font-size:13px">${r.class_name || ''}</span></div><div class="what ellipsis">${lecMain(r)}</div></div>
    <div class="pct"><div class="num" style=${`color:${r.completed_at ? 'var(--green)' : 'var(--ink)'}`}>${r.percent}%</div><div class="faint" style="font-size:12px;font-weight:500">${ago(r.updated_at)}</div></div>
  </${Wrapper}></li>`;
}

// 과제 한 줄: 반, 제목, 마감, 끝낸 학생 막대. 누르면 아직 안 끝낸 학생, 카톡으로 보내기, 앱 알림이 펼쳐져요
function AsgLine({ a, academy, open, onToggle }) {
  const d = dueLabel(a.due_at);
  const st = a.stats || { total: 0, done: 0 };
  const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
  const left = st.total - st.done;
  const kinds = [['강의', st.watched], ['확인 문제', st.quiz], ['숙제', st.hw]].filter(([, n]) => n != null);
  return html`<li class=${`td2-line ${open ? 'open' : ''}`}>
    <button class="td2-line-h" onClick=${onToggle} aria-expanded=${open}>
      <span class="cls-tag" style=${a.class_color ? `--c:${a.class_color}` : ''}>${a.class_name}</span>
      ${hwChip(a)}
      <span class="t ellipsis">${lecMain(a)}</span>
      ${a.picked ? html`<span class="chip sky td2-who" title=${pickedTitle(a)}><${Icon} name="user" size="sm" />${whoText(a)}</span>` : null}
      ${a.mastery && a.mastery.working.length > 0 ? html`<span class="chip amber" title=${`숙달 기준 ${a.mastery.master}점 아래라 다시 푸는 중: ${a.mastery.working.join(', ')}`}>다시 푸는 중 ${a.mastery.working.length}</span>` : null}
      ${a.ls && a.dleft && a.dleft.length > 0 ? html`<span class="chip amber" title=${`문제는 풀었고 틀린 문항 받아쓰기가 남았어요: ${a.dleft.join(', ')}`}>받아쓰기 남음 ${a.dleft.length}</span>` : null}
      ${d ? html`<span class=${`chip ${d.tone}`}>${d.text}</span>` : html`<span class="chip">마감 없음</span>`}
      <span class="p"><${Bar} value=${pct} thin /><span class="num">${st.done}/${st.total}명</span></span>
      <${Icon} name=${open ? 'chevronUp' : 'chevronDown'} size="sm" />
    </button>
    ${open && html`<div class="td2-line-b">
      ${lecSub(a) && html`<div class="faint ellipsis">${lecSub(a)}</div>`}
      ${a.picked && st.to && st.to.length > 3 ? html`<div class="faint">받는 학생: ${st.to.join(', ')}</div>` : null}
      ${a.gr && html`<div class="faint ellipsis">${a.per ? '학생마다 틀린 문제' : `${a.n}문항`}, 학생 앱에서 풀기${a.avg != null ? `, 평균 ${a.avg}%` : ''}${a.mastery ? `, 숙달 기준 ${a.mastery.master}점(끝낸 학생은 숙달한 학생)` : ''}</div>`}
      ${(a.ls || a.vc || a.ex) && html`<div class="faint ellipsis">${hwSub(a)}</div>`}
      ${a.gr && a.guess && a.guess.length > 0 ? html`<div class="warn" style="font-size:13px">찍은 것 같은 답안: ${a.guess.join(', ')} (반에서 보기를 누르면 문항마다 쓴 시간이 보여요)</div>` : null}
      ${(a.ls || a.vc) && a.mastery ? html`<div class="faint">끝낸 학생은 ${a.mastery.master}점을 넘은 학생이에요${a.mastery.working.length ? `. 기준 아래라 다시 하는 학생: ${a.mastery.working.join(', ')}` : ''}</div>` : null}
      ${a.mastery && a.mastery.stuck.length > 0 ? html`<div class="warn" style="font-size:13px">3회차까지 풀었지만 아직 기준 아래: ${a.mastery.stuck.join(', ')}</div>` : null}
      ${a.ls && a.dict ? html`<div class="faint">틀린 문항은 다시 듣고 받아쓰기까지 해야 끝낸 학생으로 세요${a.dleft && a.dleft.length ? `. 받아쓰기가 남은 학생: ${a.dleft.join(', ')}` : ''}</div>` : null}
      ${st.total > 0 && kinds.length > 1 && html`<div class="asg-kinds">${kinds.map(([t, n]) => html`<span class=${n >= st.total ? 'full' : ''}>${t} <b class="num">${n}/${st.total}</b></span>`)}</div>`}
      ${left > 0 ? html`<div class="td2-pend">아직 <b>${(st.pending || []).slice(0, 12).map((p) => missText(p, st)).join(', ') || `${left}명`}</b>${left > 12 ? ` 외 ${left - 12}명` : ''}</div>`
        : html`<div class="asg-all"><${Icon} name="checkCircle" size="sm" />${allDone(a)}</div>`}
      <div class="td2-acts">
        ${left > 0 && st.pending && html`<${Btn} size="sm" kind="soft" icon="send" onClick=${() => shareText(reminderText(a, academy))}>카톡으로 보내기</${Btn}>`}
        ${left > 0 && st.push > 0 && a.id && html`<${Btn} size="sm" kind="ghost" icon="bell" onClick=${() => sendAsgPush(a)}>앱 알림 보내기 (${st.push}명)</${Btn}>`}
        <span class="spacer"></span>
        <${Btn} size="sm" kind="ghost" onClick=${() => go(hwPath(a))}>반에서 보기<${Icon} name="chevronRight" size="sm" /></${Btn}>
      </div>
    </div>`}
  </li>`;
}

// ================================================================ 오늘: 과제 판 (11/10 원장님 '숙제 낸 게 잘 안 보여요')
// 예전 오늘 화면과 새 오늘 화면이 같이 써요. 서버가 진행 중인 과제를 모두 보내요(예전에는 마감이 이른 8개까지만).
// 탭: 마감 다가옴(3일 안), 진행 중, 마감 지남. 같은 반에 같은 마감으로 같은 학생에게 낸 같은 묶음(같은 시험, 같은 과) 강의는 한 줄로 묶고,
// 고른 학생에게만 낸 과제는 받은 학생 이름이 줄에 바로 보여요
const whoKey = (a) => (!a.picked ? 'all' : schoolsOfA(a) ? `s:${schoolsOfA(a).join(',')}` : `o:${(a.only || []).slice().sort((x, y) => x - y).join(',')}`);
function asgBundles(list) {
  const m = new Map();
  const out = [];
  for (const a of list) {
    const stem = hwKind(a) ? '' : stemOf(a);
    const k = stem ? `${a.class_id}|${a.due_at || 0}|${whoKey(a)}|${stem}` : `one|${a.id}`;
    if (!m.has(k)) {
      const b = { key: k, stem, items: [] };
      m.set(k, b);
      out.push(b);
    }
    m.get(k).items.push(a);
  }
  for (const b of out) {
    if (b.items.length < 2) continue;
    // 모의고사 묶음은 문항 번호 차례(출처를 다르게 적은 강의가 섞여도), 나머지는 출처 차례
    const noOf = (x) => (mockOf(x) || {}).no || 0;
    if (b.items.every(noOf)) {
      b.items.sort((x, y) => noOf(x) - noOf(y));
      b.title = `${b.stem} ${b.items.map((x) => noText(mockOf(x))).join(', ').replace(/번(?=,)/g, '')}`;
    } else b.items.sort(bySource);
  }
  return out;
}
// 묶음을 단톡방에 한 번에 알리는 글
function reminderSetText(items, academy) {
  if (items.length === 1) return reminderText(items[0], academy);
  const a = items[0];
  const hw = items.some((x) => x.stats && x.stats.hw != null);
  const lines = [`[${academy}] ${a.class_name} 강의 숙제 안내`, `아래 강의 ${items.length}개를 ${a.due_at ? `${fmtDate(a.due_at)}까지 ` : ''}${hw ? '끝까지 보고 숙제까지 내 주세요' : '끝까지 봐 주세요'}.`];
  for (const x of items) {
    const names = ((x.stats && x.stats.pending) || []).map((p) => missText(p, x.stats));
    lines.push(`- ${lecMain(x)}${names.length ? `: 아직 ${names.join(', ')}` : ': 모두 끝냄'}`);
  }
  lines.push(`강의실: ${location.origin}`);
  return lines.join('\n');
}
// 묶음 숫자: 막대는 강의마다 끝낸 수를 모두 더한 비율, 글자는 묶음을 다 끝낸 학생 수 (같은 학생들에게 낸 묶음이라 받은 학생 수는 같아요)
function bundleStat(items) {
  let done = 0;
  let tot = 0;
  const left = new Set();
  for (const x of items) {
    const st = x.stats || { total: 0, done: 0 };
    done += st.done || 0;
    tot += st.total || 0;
    for (const p of st.pending || []) left.add(p.id);
  }
  const people = Math.max(0, ...items.map((x) => (x.stats && x.stats.total) || 0));
  return { pct: tot ? Math.round((done / tot) * 100) : 0, all: Math.max(0, people - left.size), people, left: left.size };
}
function AsgBoard({ asg, academy, tab, setTab }) {
  const nowS = Math.floor(Date.now() / 1000);
  const groups = { soon: [], open: [], late: [] };
  for (const a of asg) groups[asgGroup(a, nowS)].push(a);
  const [openKey, setOpenKey] = useState(null);
  const tabs = [['soon', '마감 다가옴'], ['open', '진행 중'], ['late', '마감 지남']];
  const bundles = asgBundles(groups[tab] || []);
  return html`<div class="td2-board">
    <div class="td2-tabs" role="tablist">${tabs.map(([k, t]) => html`<button role="tab" aria-selected=${tab === k} class=${tab === k ? 'on' : ''} onClick=${() => { setTab(k); setOpenKey(null); }}>${t}<span class="num">${groups[k].length}</span></button>`)}</div>
    ${!bundles.length ? html`<p class="faint td2-none">${tab === 'soon' ? '3일 안에 마감인 숙제가 없어요.' : tab === 'late' ? '지난 7일 동안 마감 지난 숙제가 없어요.' : '이 칸에 숙제가 없어요.'}</p>`
      : html`<ul class="td2-rows">${bundles.map((b) => (b.items.length > 1
        ? html`<${AsgBundleLine} key=${b.key} b=${b} academy=${academy} open=${openKey === b.key} onToggle=${() => setOpenKey(openKey === b.key ? null : b.key)} />`
        : html`<${AsgLine} key=${b.key} a=${b.items[0]} academy=${academy} open=${openKey === b.key} onToggle=${() => setOpenKey(openKey === b.key ? null : b.key)} />`))}</ul>`}
  </div>`;
}
// 묶음 한 줄: 반, 묶음 이름(강의 수), 받는 학생, 마감, 막대. 누르면 강의마다 아직 안 끝낸 학생과 카톡으로 보내기
function AsgBundleLine({ b, academy, open, onToggle }) {
  const a = b.items[0];
  const d = dueLabel(a.due_at);
  const s = bundleStat(b.items);
  const who = whoText(a);
  return html`<li class=${`td2-line ${open ? 'open' : ''}`}>
    <button class="td2-line-h" onClick=${onToggle} aria-expanded=${open}>
      <span class="cls-tag" style=${a.class_color ? `--c:${a.class_color}` : ''}>${a.class_name}</span>
      <span class="t ellipsis">${b.title || b.stem}<small class="td2-n">강의 ${b.items.length}개</small></span>
      ${who ? html`<span class="chip sky td2-who" title=${pickedTitle(a)}><${Icon} name="user" size="sm" />${who}</span>` : null}
      ${d ? html`<span class=${`chip ${d.tone}`}>${d.text}</span>` : html`<span class="chip">마감 없음</span>`}
      <span class="p" title="막대는 강의마다 끝낸 수를 모두 더한 비율, 숫자는 묶음을 다 끝낸 학생이에요"><${Bar} value=${s.pct} thin /><span class="num">${s.all}/${s.people}명</span></span>
      <${Icon} name=${open ? 'chevronUp' : 'chevronDown'} size="sm" />
    </button>
    ${open && html`<div class="td2-line-b">
      ${a.picked && a.stats && a.stats.to && a.stats.to.length > 3 ? html`<div class="faint">받는 학생: ${a.stats.to.join(', ')}</div>` : null}
      <ul class="td2-sub">${b.items.map((x) => {
        const st = x.stats || { total: 0, done: 0 };
        const pend = (st.pending || []).map((p) => missText(p, st));
        return html`<li><a href=${`#/lecture/${x.lecture_id}`} class="ellipsis" title=${lecSub(x) || ''}>${lecMain(x)}</a>
          <span class="num">${st.done}/${st.total}</span>
          <span class="td2-sub-p">${pend.length ? html`아직 <b>${pend.slice(0, 8).join(', ')}</b>${pend.length > 8 ? ` 외 ${pend.length - 8}명` : ''}` : html`<span class="ok"><${Icon} name="checkCircle" size="sm" />모두 끝냄</span>`}</span></li>`;
      })}</ul>
      <div class="td2-acts">
        ${s.left > 0 && html`<${Btn} size="sm" kind="soft" icon="send" onClick=${() => shareText(reminderSetText(b.items, academy))}>카톡으로 보내기</${Btn}>`}
        <span class="spacer"></span>
        <${Btn} size="sm" kind="ghost" onClick=${() => go(`/classes/${a.class_id}`)}>반에서 보기<${Icon} name="chevronRight" size="sm" /></${Btn}>
      </div>
    </div>`}
  </li>`;
}

// ================================================================ 강의 목록
// 예전 강의(확인 문제, 숙제 기능이 생기기 전에 만든 강의)에 한 번에 만들기. 강의마다 Claude 사용료가 들어서 버튼으로 둬요
function BackfillBar() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/admin/backfill').then(setD).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!d || !d.working) return undefined;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [d && d.working]);
  if (!d) return null;
  if (d.working > 0) {
    return html`<div class="notice bf-bar"><${Icon} name="sparkles" /><div><b>예전 강의의 확인 문제와 숙제를 만드는 중이에요</b>
      <div class="muted" style="font-size:13px">남은 작업 ${d.working}개예요. 학원 PC 제작 엔진이 새 강의와 레벨테스트 채점을 먼저 하고, 쉬는 동안 차례대로 만들어요.</div></div></div>`;
  }
  if (!d.lectures) return null;
  const make = async () => {
    const parts = [d.quiz ? `확인 문제 ${d.quiz}개` : '', d.bank ? `숙제 문제 ${d.bank}개` : ''].filter(Boolean).join(', ');
    const body = parts
      ? `${parts}를 학원 PC 제작 엔진이 차례대로 만들어요. 새 강의와 레벨테스트 채점을 먼저 하고, 강의마다 Claude 사용료가 들어요. 숙제 문제가 다 만들어지면 사이트 숙제도 저절로 생겨요.`
      : '이미 만들어 둔 문제로 사이트 숙제를 바로 뽑아요.';
    if (!(await confirmBox({ title: `강의 ${d.lectures}개에 확인 문제와 숙제를 만들까요?`, body, ok: '만들기' }))) return;
    setBusy(true);
    try {
      const r = await api('/api/admin/backfill', { method: 'POST', body: {} });
      toast(r.quiz || r.bank ? `강의 ${r.lectures}개를 만들기 시작했어요` : `숙제 ${r.hw}개를 뽑았어요`);
      load();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<div class="notice amber bf-bar"><${Icon} name="circleHelp" /><div style="flex:1;min-width:0"><b>확인 문제나 숙제가 없는 강의가 ${d.lectures}개 있어요</b>
      <div class="muted" style="font-size:13px">확인 문제와 숙제는 새로 만든 강의에만 저절로 생겨요. 그 전에 만든 강의는 여기서 한 번에 만들 수 있어요.</div></div>
    <${Btn} kind="soft" size="sm" icon="sparkles" busy=${busy} onClick=${make}>한 번에 만들기</${Btn}></div>`;
}

function Lectures({ f0 }) {
  const [filter, setFilter] = useState(f0);
  // 검색어는 이 화면 칸에 적어 둬요: 강의를 열었다 뒤로 돌아오면 그대로 (GPT #842)
  const [q, setQRaw] = useState(() => String(entryGet('ivyLecQ', '') || ''));
  const setQ = (v) => {
    setQRaw(v);
    entrySet('ivyLecQ', v);
  };
  const [view, setView] = useState(() => store.get('ivy.lview', 'tiles'));
  const { data, loading, reload } = useAsync(() => api('/api/admin/lectures'), []);
  useEffect(() => setFilter(f0), [f0]);
  useEffect(() => {
    const working = data && data.lectures.some((l) => WORKING.includes(l.status));
    if (!working) return;
    const t = setInterval(() => reload(true), 6000);
    return () => clearInterval(t);
  }, [data]);
  const setV = (v) => {
    setView(v);
    store.set('ivy.lview', v);
  };
  // 차례: 출처 차례(처음), 가나다순, 가나다 역순, 최근 순, 오래된 순 (고른 것은 다음에도 그대로)
  // 11/28 선생님 건의 '강의 목록을 자음 순서(올림차순, 내림차순)로 정렬하면 보기 편할 것 같다'
  const [sortBy, setSortBy] = useState(() => { const v = store.get('ivy.lsort', 'src'); return LEC_SORTS.some(([k]) => k === v) ? v : 'src'; });
  const setSort = (v) => {
    setSortBy(v);
    store.set('ivy.lsort', v);
  };
  // 자료실(교과서 강의, 모의고사 강의, 부교재 강의, 문법 강의, 구문 강의, 그 밖의 강의). 모의고사는 학년을 고르고 연도와 시험 달 표로, 나머지는 학년으로 나눠요 (고른 것은 다음에도 그대로)
  const [cell, setCell] = useState(null); // 모의고사 표에서 고른 칸 ('2025-9')
  // 고른 적이 없으면 강의가 있는 첫 자료실부터 (교과서, 모의고사, 부교재, 문법, 구문, 그 밖의 차례)
  const [shelf0, setShelf] = useState(() => {
    const v = store.get('ivy.lshelf', '');
    return SHELF_NAME[v] ? v : null;
  });
  const setS = (v) => {
    setShelf(v);
    setCell(null);
    store.set('ivy.lshelf', v);
  };
  const [grade, setGrade] = useState(() => {
    const v = store.get('ivy.lgrade', '');
    return LEVEL_NAME[v] || v === 'none' ? v : '';
  });
  const setG = (g) => {
    setGrade(g);
    store.set('ivy.lgrade', g);
  };
  const [mg, setMg] = useState(() => {
    const v = store.get('ivy.mgrade', '');
    return ['0', '1', '2', '3'].includes(v) ? Number(v) : null;
  });
  const setMG = (g) => {
    setMg(g);
    setCell(null);
    store.set('ivy.mgrade', String(g));
  };
  const [mkd, setMkd] = useState(() => {
    const v = store.get('ivy.mkind', '');
    return ['solve', 'naesin'].includes(v) ? v : '';
  });
  const setMK = (v) => {
    setMkd(v);
    store.set('ivy.mkind', v);
  };
  const [qk0, setQk0] = useState('');
  const lectures = data ? data.lectures : [];
  const searching = !!q.trim();
  const shelfCount = (k) => lectures.filter((l) => shelfOf(l) === k).length;
  const shelf = shelf0 || (SHELVES.find(([k]) => shelfCount(k) > 0) || ['mock'])[0];
  const shelves = SHELVES.filter(([k]) => k !== 'other' || shelfCount('other') > 0 || shelf === 'other');
  const isMock = shelf === 'mock' && !searching;
  // ---- 모의고사: 학년 → 연도와 시험 달 표
  const mocks = isMock ? lectures.filter((l) => shelfOf(l) === 'mock').map((l) => ({ l, m: mockOf(l) || {} })) : [];
  const mgCount = (g) => mocks.filter((x) => (x.m.grade || 0) === g).length;
  const mgrades = [1, 2, 3].concat(mgCount(0) || mg === 0 ? [0] : []);
  const firstG = [1, 2, 3, 0].find((g) => mgCount(g) > 0);
  const mgCur = mg !== null && mgrades.includes(mg) ? mg : firstG !== undefined ? firstG : 1;
  const scopeAll = mocks.filter((x) => (x.m.grade || 0) === mgCur);
  // 강의 종류 (11/30 원장님 '모의고사 풀이 강의인지 모의고사 지문의 내신 강의인지 구분이 가게'): 모두, 풀이(hs_mock), 내신(그 밖의 지문 강의)
  const kindOk = (l, k) => !k || (k === 'solve') === (lecKindOf(l) === 'hs_mock');
  const scope = scopeAll.filter((x) => kindOk(x.l, mkd));
  const mkCount = (k) => scopeAll.filter((x) => kindOk(x.l, k)).length;
  const months = [...new Set([...(MOCK_MONTHS[mgCur] || []), ...scopeAll.filter((x) => x.m.month).map((x) => x.m.month)])].sort((a, b) => a - b);
  const years = [...new Set([THIS_YEAR, ...scopeAll.filter((x) => x.m.year).map((x) => x.m.year)])].sort((a, b) => b - a);
  const cellOf = (m) => (m && m.year && m.month ? `${m.year}-${m.month}` : '');
  const counts = new Map();
  for (const x of scope) if (cellOf(x.m)) counts.set(cellOf(x.m), (counts.get(cellOf(x.m)) || 0) + 1);
  const heat = (n) => (n >= 12 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : 1);
  const cellExam = (k) => ({ year: Number(k.split('-')[0]), grade: mgCur, month: Number(k.split('-')[1]) });
  // 빈 칸이나 빈 시험에서 새 강의: 그 시험으로 시작해요
  const newFor = (y, mo, no, k = mkd) => {
    composerPreset = { shelf: 'mock', mock: { grade: mgCur || 1, year: y, month: mo, noText: no ? String(no) : '' }, ...(k ? { kind: k === 'solve' ? 'hs_mock' : 'hs_naesin' } : {}) };
    go('/new');
  };
  // 고른 시험의 문항 지도 (18~45번): 강의가 있는 문항은 그 강의로, 빈 문항은 그 번호로 새 강의
  // 문항 지도는 한 종류씩 보여요 (같은 번호에 풀이와 내신이 다 있을 수 있어서). 위에서 종류를 골랐으면 그 종류, 아니면 이 시험에 풀이 강의가 있으면 풀이부터
  const cellAll = cell ? scopeAll.filter((y) => cellOf(y.m) === cell && y.m.no) : [];
  const qk = mkd || qk0 || (cellAll.some((x) => kindOk(x.l, 'solve')) ? 'solve' : 'naesin');
  const qkN = (k) => new Set(cellAll.filter((x) => kindOk(x.l, k)).flatMap((x) => Array.from({ length: (x.m.no2 || x.m.no) - x.m.no + 1 }, (_, i) => x.m.no + i))).size;
  const qmap = new Map();
  if (cell) {
    for (const x of cellAll.filter((y) => kindOk(y.l, qk)).sort((a, b) => mockSort(a.m, b.m))) {
      for (let k = x.m.no; k <= (x.m.no2 || x.m.no); k++) if (!qmap.has(k)) qmap.set(k, x.l);
    }
  }
  const qnums = [...new Set([...Array.from({ length: 28 }, (_, i) => i + 18), ...qmap.keys()])].sort((a, b) => a - b);
  // ---- 나머지 자료실: 학년으로
  const every = searching ? lectures : isMock ? scope.map((x) => x.l) : lectures.filter((l) => shelfOf(l) === shelf);
  // 문법 자료실은 학년이 아니라 교재(아이비 그래머마스터 개념서) 진도대로: 권 → 강 차례, 강 번호와 쪽 (11/24 원장님)
  const isGram = shelf === 'grammar' && !searching;
  const byGrade = !isMock && !isGram && !searching;
  const gradeCount = (g) => every.filter((l) => (g === 'none' ? !levelOf(l) : levelOf(l) === g)).length;
  const grades = [...LEVELS.map(([k, t]) => [k, t]), ['none', '학년 없음']].filter(([k]) => gradeCount(k) > 0 || grade === k);
  let all = byGrade && grade ? every.filter((l) => (grade === 'none' ? !levelOf(l) : levelOf(l) === grade)) : every;
  if (isMock && cell) all = all.filter((l) => cellOf(mockOf(l)) === cell);
  // 탭 숫자도 찾는 말로 거른 뒤의 수예요 (GPT PR587 실화면: 검색 결과 1개인데 탭에 134개로 보이던 것)
  const hit = q.trim() ? all.filter((l) => matches(lecFind(l), q)) : all;
  const by = {
    '': hit,
    working: hit.filter((l) => WORKING.includes(l.status)),
    review: hit.filter((l) => l.status === 'review'),
    done: hit.filter((l) => l.status === 'done'),
    failed: hit.filter((l) => l.status === 'failed'),
  };
  const tabs = [['', '전체'], ['working', '만드는 중'], ['review', '검수 대기'], ['done', '완성'], ['failed', '실패']].filter(([k]) => !k || k === 'done' || by[k].length || filter === k);
  const list = (by[filter] || hit).slice();
  if (sortBy === 'src') list.sort(bySource);
  else if (sortBy === 'az' || sortBy === 'za') {
    const key = (l) => `${lecMain(l)} ${lecSub(l) || ''}`.trim();
    list.sort((a, b) => (sortBy === 'az' ? 1 : -1) * (SORT_KO ? SORT_KO.compare(key(a), key(b)) : key(a) < key(b) ? -1 : 1));
  } else if (sortBy === 'old') list.sort((a, b) => (a.created_at || 0) - (b.created_at || 0) || a.id - b.id);
  else if (sortBy === 'new') list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0) || b.id - a.id);
  // 모의고사는 시험마다 묶어요 (최근 시험 먼저, 같은 시험은 문항 번호 차례)
  const UNKNOWN = '연도나 시험 달을 모르는 강의';
  let groups = [[null, list]];
  if (isMock) {
    const gs = new Map();
    for (const x of list.map((l) => ({ l, m: mockOf(l) || {} })).sort((a, b) => mockSort(a.m, b.m))) {
      const k = cellOf(x.m) || 'none';
      if (!gs.has(k)) gs.set(k, [k === 'none' ? UNKNOWN : examName({ ...x.m, grade: mgCur }), []]);
      gs.get(k)[1].push(x.l);
    }
    groups = [...gs.values()].sort((a, b) => (a[0] === UNKNOWN) - (b[0] === UNKNOWN));
  }
  // 문법: 권마다 묶고 강 차례로 (같은 강은 최근 것 먼저). 교재에 없는 강의는 맨 뒤에
  const gramMissing = {};
  // 같은 강에 완성 영상이 둘 이상이면 가장 최근에 만든 것이 대표예요 (GPT PR585: 1권 01·05·12강, 2권 19강, 3권 04강)
  // 예전 영상은 목록에 그대로 두되 '예전 영상' 표시를 붙이고, 권 전체 과제에서는 빼요 (하나씩 골라 낼 수는 있어요)
  const olderIds = new Set();
  // 판정은 검색·상태 거르기 전 전체 강의의 문법 자료실 완성 강의로 해요 (GPT PR587 검수: 검색어나 고른 자료실에 따라 표시가 사라지지 않게)
  {
    const best = new Map();
    for (const l of lectures) {
      if (shelfOf(l) !== 'grammar') continue;
      if (l.status !== 'done') continue;
      const x = lessonForLecture(l);
      if (!x) continue;
      const k = `${x.vol}-${x.n}`;
      const cur = best.get(k);
      if (!cur) best.set(k, l);
      else if (l.id > cur.id) { olderIds.add(cur.id); best.set(k, l); } else olderIds.add(l.id);
    }
  }
  if (isGram) {
    const withL = list.map((l) => ({ l, ls: lessonForLecture(l) }));
    groups = GR_BOOK.map((b) => {
      const ls = withL.filter((x) => x.ls && x.ls.vol === b.vol).sort((a, c) => a.ls.n - c.ls.n || c.l.id - a.l.id).map((x) => x.l);
      const have = new Set(withL.filter((x) => x.ls && x.ls.vol === b.vol).map((x) => x.ls.n));
      gramMissing[b.name] = LESSONS.filter((x) => x.vol === b.vol && !have.has(x.n));
      return [b.name, ls];
    }).filter(([, ls]) => ls.length || (!filter && !q));
    const rest = withL.filter((x) => !x.ls).map((x) => x.l);
    if (rest.length) groups.push(['교재 밖 문법 강의', rest]);
  }
  const lessonTag = (l) => {
    const x = shelfOf(l) === 'grammar' ? lessonForLecture(l) : null;
    return x ? `${x.vol}권 ${String(x.n).padStart(2, '0')}강${x.page ? ` · ${x.page}쪽` : ''}` : '';
  };
  const subOf = (l) => lecSub(l) || (l.tool === 'manual' ? '내가 찍은 강의' : '');
  const shelfChip = (l, cls = '') => (lessonTag(l) ? html`<span class=${`chip ivy ${cls}`} title="개념서 강 번호와 시작 쪽">${lessonTag(l)}</span>${olderIds.has(l.id) ? html`<span class=${`chip ${cls}`} title="같은 강의 더 최근 영상이 대표예요. 권 전체 숙제에서는 빠져요">예전 영상</span>` : null}`
    : shelfOf(l) === 'grammar' || shelfOf(l) === 'syntax' ? html`<span class=${`chip ${cls}`}>${shelfOf(l) === 'grammar' ? '문법' : '구문'}</span>` : null);
  const gradeChip = (l, cls = '') => (levelOf(l) && !lessonTag(l) ? html`<span class=${`chip ${cls}`}>${LEVEL_NAME[levelOf(l)]}</span>` : null);
  // 목록 날짜: 행과 표지 보기가 같은 기준이에요. 완성한 강의는 완성한 때, 완성 기록이 없는 예전 자료는 마지막으로 고친 때 (GPT PR588 검수)
  const whenText = (l) => (l.done_at ? `${ago(l.done_at)} 완성` : `${ago(l.updated_at)} 고침`);
  const rowsOf = (ls) => html`<div class="panel"><ul class="rows lrows">${ls.map((l) => html`<li class="click" onClick=${() => go(`/lecture/${l.id}`)}>
      <${Cover} lec=${l} sm />
      <div style="min-width:0"><div class="lt clamp2"><${LecTitle} l=${l} /></div>${subOf(l) && html`<div class="ls ellipsis">${subOf(l)}</div>`}${l.status !== 'done' && madeBy(l) && html`<div class="ls ellipsis">${madeBy(l)}</div>`}</div>
      <div class="lm">${shelfChip(l)}${gradeChip(l)}${l.status !== 'done' ? html`<${StatusChip} status=${l.status} />`
        : html`${l.duration ? html`<span class="num">${fmtDur(l.duration)}</span>` : null}${l.assigned_classes ? html`<span class="chip ivy">${l.assigned_classes}개 반 숙제</span>` : html`<span class="chip">숙제 전</span>`}`}
        <span class="hide-m">${whenText(l)}</span></div></li>`)}</ul></div>`;
  const tilesOf = (ls) => html`<div class="tiles">${ls.map((l) => html`<a class="tile" href=${`#/lecture/${l.id}`}>
      <${Cover} lec=${l} />
      <div class="tb"><div class="tt clamp2"><${LecTitle} l=${l} /></div>
        ${subOf(l) && html`<div class="ts tsub ellipsis">${subOf(l)}</div>`}
        <div class="tmeta">${shelfChip(l, 'grade')}${gradeChip(l, 'grade')}${l.status === 'done'
          ? html`${l.assigned_classes ? html`<span class="chip ivy">${l.assigned_classes}개 반 숙제</span>` : html`<span class="chip">숙제 전</span>`}<span>${whenText(l)}</span>`
          : html`<span class="ellipsis">${[madeBy(l), l.status === 'review' ? '대본과 판서를 확인해 주세요' : l.status === 'failed' ? '다시 시도할 수 있어요' : l.progress_msg && (!STATUS[l.status] || l.progress_msg !== STATUS[l.status][0]) ? l.progress_msg : `${ago(l.updated_at)} 요청`].filter(Boolean).join(', ')}</span>`}</div></div></a>`)}</div>`;
  const emptyTitle = filter || q ? '찾는 강의가 없어요'
    : isMock ? (cell ? `${examName(cellExam(cell))} 강의가 아직 없어요` : `${mgCur ? `고${mgCur}` : '학년을 모르는'} 모의고사 강의가 아직 없어요`)
    : !every.length ? `${SHELF_NAME[shelf]} 자료실이 아직 비어 있어요`
    : grade ? `${grade === 'none' ? '학년을 정하지 않은' : LEVEL_NAME[grade]} 강의가 아직 없어요` : '아직 강의가 없어요';
  const startNew = (e) => {
    if (!isMock) return;
    e.preventDefault();
    if (cell) newFor(cellExam(cell).year, cellExam(cell).month);
    else newFor(THIS_YEAR, latestMonth(mgCur || 1, THIS_YEAR));
  };
  return html`<div class="page">
    <div class="ph lec-ph"><div><h1>강의</h1><div class="sub">만든 강의와 올린 강의가 자료실마다 모여 있어요.</div></div>
      <div class="actions">
        <div class="search-in"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="출처, 제목으로 찾기" aria-label="강의 찾기" /></div>
        ${!isMock && !isGram && html`<label class="lec-sort" title="강의 차례"><${Icon} name="listOrdered" size="sm" /><select class="input sm" value=${sortBy} onChange=${(e) => setSort(e.target.value)} aria-label="강의 정렬">${LEC_SORTS.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select></label>`}
        <${Seg} value=${view} onChange=${setV} label="보기 방식" options=${[['tiles', html`<${Icon} name="grid" size="sm" />`, '표지로 보기'], ['rows', html`<${Icon} name="listOrdered" size="sm" />`, '목록으로 보기']]} />
        <a class="btn secondary" href="#/classes?tab=voca" title="반마다 단어 세트와 진도를 정해요 (아이비 보카마스터)"><${Icon} name="bookOpen" />단어</a>
        <a class="btn secondary" href="#/exams" title="확인 문제와 문제 은행에서 골라 시험지를 만들어요"><${Icon} name="clipboardCheck" />시험</a>
        <a class="btn secondary" href="#/listen" title="모의고사 듣기, 시도 듣기평가, 지문 듣기를 학생 앱에서 풀고 채점해요"><${Icon} name="headphones" />듣기</a>
        <a class="btn secondary" href="#/grammar" title="영문법 자료실의 개념과 문제로 문제지, 시험지, 정답지를 만들어요 (아이비 그래머)"><${Icon} name="book" />문법</a>
        <button type="button" class="btn secondary" title="강의 여러 개를 반, 학교, 학생에게 한 번에 내요" onClick=${() => openAssign({})}><${Icon} name="send" />숙제 내기</button>
        <a class="btn primary" href="#/new"><${Icon} name="plus" />새 강의</a>
      </div></div>
    ${lectures.some((l) => l.status === 'done') && html`<${BackfillBar} />`}
    <div class="pick-row shelf-row" role="group" aria-label="강의 자료실">${shelves.map(([k, t]) => html`<button type="button" class=${`pick shelf ${shelf === k && !searching ? 'on' : ''}`} aria-pressed=${shelf === k && !searching} onClick=${() => { setS(k); setQ(''); }}>
      <${Icon} name=${SHELF_ICON[k] || 'library'} size="sm" />${t}<small>${shelfCount(k)}</small></button>`)}</div>
    ${searching ? html`<div class="faint" style="font-size:13px;margin:-4px 0 12px">모든 자료실에서 찾았어요</div>` : null}
    ${isMock && data && html`<section class="panel mock-map" aria-label="모의고사 강의 표">
      <div class="mm-head">
        <div class="seg mm-grades" role="group" aria-label="모의고사 학년">${mgrades.map((g) => html`<button type="button" class=${mgCur === g ? 'on' : ''} aria-pressed=${mgCur === g} onClick=${() => setMG(g)}>${g ? `고${g}` : '학년 모름'}<small class="num">${mgCount(g)}</small></button>`)}</div>
        <div class="seg mm-kinds" role="group" aria-label="강의 종류">${[['', '모두'], ['solve', '모의고사 풀이'], ['naesin', '내신 대비']].map(([k, t]) => html`<button type="button" class=${mkd === k ? 'on' : ''} aria-pressed=${mkd === k} title=${k === 'solve' ? '문제를 그대로 두고 정답 근거와 오답을 푸는 강의' : k === 'naesin' ? '모의고사 지문으로 만든 내신 대비 강의 (해석, 어법, 어휘, 변형)' : '두 종류 모두'} onClick=${() => setMK(k)}>${t}<small class="num">${mkCount(k)}</small></button>`)}</div>
        ${cell ? html`<button type="button" class="btn ghost sm mm-clear" onClick=${() => setCell(null)}><${Icon} name="x" size="sm" />${examName(cellExam(cell))}만 보는 중</button>`
          : html`<span class="mm-hint">칸을 누르면 그 시험 강의만, 빈 칸은 그 시험으로 새 강의를 만들어요</span>`}
      </div>
      ${mgCur ? html`<div class="mm-body"><div class="mm-left"><div class="mm-scroll"><div class="mm-grid" style=${`grid-template-columns:58px repeat(${months.length}, minmax(54px, 104px));--mm-n:${months.length}`}>
        <span class="mm-corner"></span>${months.map((mo) => html`<span class="mm-col">${monthName(mgCur, mo)}</span>`)}
        ${years.map((y) => html`<span class="mm-year num">${y}</span>${months.map((mo) => {
          const k = `${y}-${mo}`;
          const n = counts.get(k) || 0;
          const name = examName({ year: y, grade: mgCur, month: mo });
          return n ? html`<button type="button" class=${`mm-cell l${heat(n)} ${cell === k ? 'on' : ''}`} aria-pressed=${cell === k} title=${`${name} 강의 ${n}개`} aria-label=${`${name} 강의 ${n}개`} onClick=${() => setCell(cell === k ? null : k)}><b class="num">${n}</b><small>강</small></button>`
            : html`<button type="button" class="mm-cell empty" title=${`${name} 새 강의 만들기`} aria-label=${`${name} 새 강의 만들기`} onClick=${() => newFor(y, mo)}><${Icon} name="plus" size="sm" /></button>`;
        })}`)}
      </div></div>
      <div class="mm-foot" aria-hidden="true"><span>강의 수</span>${[['l1', '1~2'], ['l2', '3~5'], ['l3', '6~11'], ['l4', '12 이상']].map(([c, t]) => html`<i class=${c}>${t}</i>`)}</div></div>
      ${cell && html`<div class="mm-qs" aria-label=${`${examName(cellExam(cell))} 문항`}>
        <div class="mm-qs-h"><b>${examName(cellExam(cell))}</b><span>${qmap.size}문항 강의</span></div>
        ${!mkd && html`<div class="seg mm-qkind" role="group" aria-label="문항 지도 강의 종류">${[['solve', '풀이'], ['naesin', '내신']].map(([k, t]) => html`<button type="button" class=${qk === k ? 'on' : ''} aria-pressed=${qk === k} onClick=${() => setQk0(k)}><span class=${`kd ${k === 'solve' ? 's' : 'n'}`}>${t}</span><small class="num">${qkN(k)}</small></button>`)}</div>`}
        <div class="mm-qgrid">${qnums.map((k) => (qmap.has(k)
          ? html`<a class=${`mq on num ${qk === 'solve' ? 'ks' : 'kn'}`} href=${`#/lecture/${qmap.get(k).id}`} title=${`${k}번 ${qk === 'solve' ? '풀이' : '내신'}: ${qmap.get(k).title}`} aria-label=${`${k}번 ${qk === 'solve' ? '풀이' : '내신 대비'} 강의 보기`}>${k}</a>`
          : html`<button type="button" class="mq num" title=${`${k}번 새 강의 만들기`} aria-label=${`${k}번 새 강의 만들기`} onClick=${() => newFor(cellExam(cell).year, cellExam(cell).month, k, qk)}>${k}</button>`))}</div>
        <div class="mm-qs-f">${qk === 'solve' ? '모의고사 풀이' : '내신 대비'} 강의 지도예요. 색칠한 번호는 강의로 가요. 빈 번호를 누르면 그 문항으로 ${qk === 'solve' ? '풀이' : '내신 대비'} 강의를 새로 만들어요</div>
      </div>`}</div>` : null}
    </section>`}
    ${byGrade && every.length > 0 && html`<div class="pick-row grade-row" role="group" aria-label="학년">
      <button type="button" class=${`pick ${!grade ? 'on' : ''}`} aria-pressed=${!grade} onClick=${() => setG('')}>모든 학년<small>${every.length}</small></button>
      ${grades.map(([k, t]) => html`<button type="button" class=${`pick ${grade === k ? 'on' : ''}`} aria-pressed=${grade === k} onClick=${() => setG(k)}>${t}<small>${gradeCount(k)}</small></button>`)}</div>`}
    <div class="tabs" role="tablist">${tabs.map(([k, label]) => html`<button role="tab" aria-selected=${filter === k} class=${filter === k ? 'on' : ''} onClick=${() => setFilter(k)}>${label}<span class="n num">${by[k].length}</span></button>`)}</div>
    ${loading && !data ? html`<div class="tiles">${[1, 2, 3, 4].map(() => html`<div><div class="skel" style="aspect-ratio:16/9;margin-bottom:10px"></div><${Skel} h=${16} w="80%" /><${Skel} h=${12} w="50%" /></div>`)}</div>`
      : list.length || (isGram && !filter && !q) ? groups.map(([t, ls]) => {
        // 모의고사 한 회차는 완성된 강의를 한꺼번에 과제로 낼 수 있어요
        const done = ls.filter((l) => l.status === 'done' && !olderIds.has(l.id)).map((l) => l.id);
        const miss = isGram && gramMissing[t] ? gramMissing[t] : [];
        return html`${t && html`<div class="lgroup-h"><h3>${t}</h3><span class="num">${ls.length}강</span>
          ${done.length > 1 && html`<button type="button" class="btn ghost sm" onClick=${() => openAssign({ lectureIds: done })}><${Icon} name="send" size="sm" />${done.length}개 한꺼번에 숙제 내기</button>`}</div>`}${miss.length && !filter && !q ? html`<div class="faint" style="font-size:12.5px;margin:-4px 0 10px">아직 강의가 없는 강: ${miss.map((x) => `${String(x.n).padStart(2, '0')}강 ${x.title}`).join(', ')}</div>` : null}${view === 'rows' ? rowsOf(ls) : tilesOf(ls)}`;
      })
      : html`<div class="panel"><${Empty} icon="library" title=${emptyTitle}
          action=${!filter && !q && html`<a class="btn soft" href="#/new" onClick=${startNew}><${Icon} name="plus" />새 강의 만들기</a>`}>${filter || q ? '다른 말로 찾아보세요. 초성(ㅁㅅ)으로도 찾을 수 있어요.' : isMock ? '지문을 넣고 시험을 고르면 이 표의 칸에 들어가요.' : '지문을 넣거나 영상을 올리면 여기에 모여요.'}</${Empty}></div>`}
    <${BooksPanel} />
    <${IdiomPanel} />
  </div>`;
}

// localStorage 읽고 쓰기 (못 해도 괜찮아요)
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 저장 못 해도 괜찮아요 */
    }
  },
};

// ================================================================ 새 강의 (한 화면에서)
const LEVELS = [['mid1', '중1'], ['mid2', '중2'], ['mid3', '중3'], ['high1', '고1'], ['high2', '고2'], ['high3', '고3']];
const LEVEL_NAME = Object.fromEntries(LEVELS);
const levelOf = (l) => (l && l.options && LEVEL_NAME[l.options.level] ? l.options.level : '');
// 새 강의 자료실은 마지막에 고른 자료실로 시작해요 (처음에는 교과서 강의)
function lastShelf() {
  try {
    const v = localStorage.getItem('ivy.shelf');
    return SHELF_NAME[v] ? v : 'naesin';
  } catch {
    return 'naesin';
  }
}
// 모의고사 고르기: 학년(고1~고3), 시험 본 해, 시험 달, 문항 번호
const THIS_YEAR = new Date().getFullYear();
const MOCK_YEARS = Array.from({ length: 12 }, (_, i) => THIS_YEAR - i);
// 그 학년에서 가장 최근에 본 시험 달 (올해는 이번 달까지, 지난해는 마지막 시험)
function latestMonth(grade, year) {
  const ms = MOCK_MONTHS[grade] || MOCK_MONTHS[1];
  if (year < THIS_YEAR) return ms[ms.length - 1];
  const past = ms.filter((m) => m <= new Date().getMonth() + 1);
  return past.length ? past[past.length - 1] : ms[0];
}
const mockPick0 = (grade = 1) => ({ grade, year: THIS_YEAR, month: latestMonth(grade, THIS_YEAR), noText: '' });
// 강의의 모의고사 정보 → 고르기 칸 (모르는 값은 기본값으로)
function pickOf(m, level) {
  const g = m && m.grade ? m.grade : /^high[123]$/.test(level || '') ? Number(level.slice(-1)) : 1;
  const year = m && m.year ? m.year : THIS_YEAR;
  return { grade: g, year, month: m && m.month ? m.month : latestMonth(g, year), noText: m && m.no ? (m.no2 ? `${m.no}~${m.no2}` : String(m.no)) : '' };
}
const mockOut = (v) => ({ year: v.year, grade: v.grade, month: v.month, ...parseNo(v.noText) });
const pickSource = (v) => mockSource(mockOut(v));
// 모의고사 강의 차례: 최근 시험 먼저, 같은 시험은 문항 번호 차례
const examKey = (m) => `${(m && m.year) || 0}-${(m && m.grade) || 0}-${(m && m.month) || 0}`;
function mockSort(a, b) {
  return ((b.year || 0) - (a.year || 0)) || ((b.month || 0) - (a.month || 0)) || ((a.grade || 9) - (b.grade || 9)) || ((a.no || 99) - (b.no || 99));
}
// 강의 목록 모의고사 표의 빈 칸을 누르면 그 시험으로 새 강의를 시작해요
let composerPreset = null;

function MockPicker({ v, onChange }) {
  // 고를 수 있는 달 + 이 강의에 이미 적힌 달 (예전 고3 7월처럼 지금 목록에 없는 달도 골라져 보이게)
  const base = MOCK_MONTHS[v.grade] || MOCK_MONTHS[1];
  const months = v.month && !base.includes(v.month) ? [...base, v.month].sort((a, b) => a - b) : base;
  const years = MOCK_YEARS.includes(v.year) ? MOCK_YEARS : [...MOCK_YEARS, v.year].sort((a, b) => b - a);
  const set = (patch) => onChange({ ...v, ...patch });
  return html`<div class="mock-pick">
    <${Seg} full value=${v.grade} onChange=${(g) => set({ grade: g, month: (MOCK_MONTHS[g] || []).includes(v.month) ? v.month : latestMonth(g, v.year) })} options=${[[1, '고1'], [2, '고2'], [3, '고3']]} label="모의고사 학년" />
    <div class="mp-row">
      <select class="input mp-year" value=${v.year} onChange=${(e) => set({ year: Number(e.target.value) })} aria-label="시험 본 해">${years.map((y) => html`<option value=${y}>${y}년</option>`)}</select>
      <div class="mp-no"><input class="input" inputmode="numeric" value=${v.noText} onInput=${(e) => set({ noText: e.target.value.replace(/[^0-9~\-\s]/g, '').slice(0, 7) })} placeholder="31" aria-label="문항 번호" /><span aria-hidden="true">번</span></div>
    </div>
    <div class="mp-months" role="group" aria-label="시험 달">${months.map((mo) => html`<button type="button" class=${`pick ${v.month === mo ? 'on' : ''}`} aria-pressed=${v.month === mo} title=${v.grade === 3 && mo === 11 ? `${v.year}년 11월에 본 ${v.year + 1}학년도 수능` : undefined} onClick=${() => set({ month: mo })}>${monthName(v.grade, mo)}</button>`)}</div>
  </div>`;
}
function keepShelf(v) {
  try {
    localStorage.setItem('ivy.shelf', v);
  } catch {
    /* 저장 못 해도 괜찮아요 */
  }
}
// 새 강의 학년은 마지막에 고른 학년으로 시작해요 (중1 강의를 이어서 만들 때 편하게)
function lastLevel() {
  try {
    const v = localStorage.getItem('ivy.level');
    return LEVEL_NAME[v] ? v : 'high1';
  } catch {
    return 'high1';
  }
}
function keepLevel(v) {
  try {
    localStorage.setItem('ivy.level', v);
  } catch {
    /* 저장 못 해도 괜찮아요 */
  }
}
// 강의 종류 (엔진 1.7.0, src/util.js LECTURE_KINDS): 학교급 탭, 자료실(교과서, 모의고사, 부교재), 종류 카드. 고른 종류에 맞는 입력 칸과 대본으로 만들어요.
// 11/10 원장님: 교과서는 내용 정리와 내신 대비, 모의고사는 내신 대비와 문제 풀이, 부교재(EBS 교재 등)는 셋 다 (mats: 그 종류를 고를 수 있는 자료실).
// 11/14 원장님: 내용 정리와 내신 대비가 따로일 필요가 없어요. 내용 정리(hs_text, ms_text)는 새 강의에서 고르지 않고(old) 내신 대비 하나로 합쳤어요 (엔진 1.11.10 이 내용 정리부터 해요).
// 수능형 변형(hs_variant)은 내신 대비와 겹쳐서 새 강의에서는 고르지 않아요(old). 예전 강의는 이름이 그대로 보여요
const KIND_GROUPS = [['high', '고등부'], ['mid', '중등부'], ['grammar', '문법']];
const KINDS = {
  hs_text: { g: 'high', name: '내용 정리', desc: '진도 나갈 때. 문장마다 해석, 구문, 어휘, 단락 내용 정리', icon: 'bookOpen', mats: ['naesin', 'sub'], old: true },
  hs_naesin: { g: 'high', name: '내용 정리와 내신 대비', desc: '내용 정리부터 해석, 어법, 어휘와 동의어와 반의어, 변형 가능 문제까지 한 번에', icon: 'flag', mats: ['naesin', 'mock', 'sub'] },
  hs_mock: { g: 'high', name: '문제 풀이', desc: '문제와 정답을 넣으면 정답 근거와 오답 선지를 하나씩', icon: 'fileText', mats: ['mock', 'sub'] },
  hs_variant: { g: 'high', name: '수능형 변형', desc: '교과서 지문을 주제, 빈칸, 순서 같은 수능 문제 3~4개로 바꿔 풀이', icon: 'layers', mats: ['naesin', 'mock', 'sub'], old: true },
  ms_text: { g: 'mid', name: '내용 정리', desc: '진도 나갈 때. 문장마다 해석, 단원 문법, 어휘, 내용 확인', icon: 'bookOpen', mats: ['naesin', 'sub'], old: true },
  ms_naesin: { g: 'mid', name: '내용 정리와 내신 대비', desc: '내용 정리부터 해석, 어법, 어휘와 동의어와 반의어, 서술형과 변형 가능 문제까지 한 번에', icon: 'clipboardCheck', mats: ['naesin', 'sub'] },
  ms_dialogue: { g: 'mid', name: '대화문', desc: '교과서 대화. 역할별 대화, 의사소통 표현, 같은 뜻 다른 표현', icon: 'messageSquare', mats: ['naesin'] },
  gr_concept: { g: 'grammar', name: '개념 강의', desc: '자료를 주시면 형태, 쓰임, 예문 판서, 헷갈리는 점, 시험 포인트', icon: 'sparkles', mats: ['grammar'] },
  gr_problems: { g: 'grammar', name: '문제 풀이', desc: '문제와 정답을 주시면 문제마다 묻는 것, 단서, 정답, 오답 이유', icon: 'listOrdered', mats: ['grammar'] },
};
// 학교급마다 고르는 자료실 (문법 탭은 문법 자료실)
const MATS = { high: [['naesin', '교과서'], ['mock', '모의고사'], ['sub', '부교재']], mid: [['naesin', '교과서'], ['sub', '부교재']], grammar: [] };
const MAT_NAME = { naesin: '교과서', mock: '모의고사', sub: '부교재' };
// 강의 화면 머리의 종류 이름: '모의고사 내신 대비', '교과서 내용 정리', '문법 개념 강의' (자료실이 다른 곳이면 '고등 내신 대비')
const kindLabel = (l) => {
  const k = l && l.options && l.options.kind;
  if (!KINDS[k]) return '';
  const mat = KINDS[k].g !== 'grammar' && MAT_NAME[shelfOf(l)];
  return mat ? `${mat} ${KINDS[k].name}` : KIND_NAME[k];
};
const SHELF_ICON = { naesin: 'bookOpen', mock: 'fileText', sub: 'scroll', grammar: 'book', syntax: 'layers', other: 'library' };
// 대본 단계 이름: 강의 종류마다 붙인 판서 상자 이름(script.labels)을 먼저 써요. 대화문 문장은 '말', 문제 단계는 '문제'
const LABEL_KEY = { summary: 'sum', memo: 'memo', vocab: 'voc', flow: 'flow', exam: 'exam' };
const viewName = (sc, st) => {
  const L = (sc && sc.labels) || {};
  if (st.view === 'sentence' && sc && sc.kind === 'ms_dialogue') return '말';
  if (st.view === 'question' && st.q && sc && Array.isArray(sc.questions)) {
    const q = sc.questions.find((x) => x && x.id === st.q);
    if (q && q.no) return `${q.no}번 문제`;
  }
  return L[LABEL_KEY[st.view]] || VIEW_LABEL[st.view] || st.view;
};
const PASSAGE_TITLE = { ms_dialogue: '대화문', gr_concept: '문법 자료', gr_problems: '문제' }; // 강의 화면의 자료 칸 이름
const KIND_NAME = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, `${v.g === 'high' ? '고등' : v.g === 'mid' ? '중등' : '문법'} ${v.name}`]));
// 종류마다 자료 칸 이름과 예시, 사진 읽는 방법
const KIND_INPUT = {
  ms_dialogue: { label: '대화문', ph: 'A: Excuse me. How can I get to the library?\nB: Go straight two blocks and turn left.\n\n말한 사람과 말을 한 줄에 하나씩 넣어 주세요. 대화 제목은 줄 앞에 ## 를 붙여요.', read: 'dialogue' },
  gr_concept: { label: '문법 자료', ph: '가르칠 문법의 설명과 예문을 붙여 넣거나 사진, PDF로 넣어 주세요. 한국어 설명이 섞여도 괜찮아요.', read: 'grammar' },
  gr_problems: { label: '문제', ph: '1. 빈칸에 알맞은 말은?\n______ he said was true.\n① What ② That ③ Which ④ Who ⑤ Whom\n\n번호, 발문, 선택지를 그대로 붙여 넣거나 사진, PDF로 넣어 주세요.', read: 'grammar' },
  hs_mock: { label: '영어 지문', ph: '영어 지문만 붙여 넣어 주세요. 발문과 선택지는 아래 문제 칸에 따로 넣어요.', read: 'mock' },
};
// ---- 참고 풀이 (1.8.0): 해설 글을 붙여 넣거나 해설지 사진, PDF를 올리면 학원 PC 엔진이 글자를 그대로 읽어 넣어요.
// 엔진은 풀이 순서와 근거만 따르고, 해설의 끊어 읽기와 문장은 쓰지 않아요 (끊어 읽기와 판서 표시는 판서 규칙대로)
function RefBox({ value, onInput, onAppend, files, setFiles, on }) {
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState(null);
  const seen = useRef(new Set());
  useEffect(() => {
    if (!task || !['queued', 'running'].includes(task.status)) return;
    const t = setInterval(async () => {
      try {
        const r = await api(`/api/admin/tasks/${task.id}`);
        if (seen.current.has(r.task.id)) return;
        if (r.task.status === 'done' || r.task.status === 'failed') seen.current.add(r.task.id);
        setTask(r.task);
        if (r.task.status === 'done' && r.task.result && r.task.result.passage) {
          onAppend(String(r.task.result.passage).trim());
          toast('해설지에서 읽은 글을 참고 풀이 칸에 넣었어요');
        }
        if (r.task.status === 'failed') toast(`해설지를 읽지 못했어요: ${r.task.error || ''}`, 'err');
      } catch (e) {
        if (e && e.status === 404) setTask(null);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [task && task.id, task && task.status]);
  const pick = async (list) => {
    if (!list || !list.length) return;
    setBusy(true);
    const added = [];
    for (const file of [...list].slice(0, 8)) {
      try {
        added.push(await uploadMaterial(file, { purpose: 'passage' }));
      } catch (e) {
        toastErr(e);
      }
    }
    setBusy(false);
    if (!added.length) return;
    setFiles([...files, ...added]);
    try {
      const r = await api('/api/admin/materials/read', { method: 'POST', body: { ids: added.map((x) => x.id), mode: 'reference' } });
      setTask({ id: r.task_id, status: 'queued', progress: 0 });
    } catch (e) {
      toastErr(e);
    }
  };
  const running = task && ['queued', 'running'].includes(task.status);
  return html`<div class="stack sm">
    <div class="row between" style="gap:10px;align-items:flex-start"><div class="faint" style="font-size:12.5px;flex:1">해설지 글을 붙여 넣거나 사진, PDF로 넣어 주세요. AI는 정답 근거와 푸는 순서만 따르고 설명은 새로 써요. 해설의 끊어 읽기와 문장은 쓰지 않아요.</div>
      <label class=${`btn secondary sm ${busy ? 'busy' : ''}`} style="cursor:pointer;flex-shrink:0"><${Icon} name="image" size="sm" />${busy ? '올리는 중…' : '사진, PDF로 넣기'}
        <input type="file" multiple accept="image/*,application/pdf" class="sr" disabled=${busy} onChange=${(e) => { pick(e.target.files); e.target.value = ''; }} /></label></div>
    ${files.length > 0 && html`<div class="photo-list">${files.map((x) => html`<span class="photo-chip"><${Icon} name=${x.mime === 'application/pdf' ? 'fileText' : 'image'} size="sm" /><span class="ellipsis">${x.name}</span></span>`)}</div>`}
    ${running && html`<div class="task-run"><div class="row between" style="font-size:13.5px"><b>${task.status === 'queued' ? (on ? queuedText(task, '엔진이 해설지를 읽을 차례를 기다리는 중') : '제작 엔진이 꺼져 있어요. 학원 PC에서 켜면 해설지를 읽어요') : task.progress_msg || '해설지를 읽는 중'}</b><span class="num muted">${task.progress || 0}%</span></div><div class="hl-track"><i style=${`width:${task.progress || 0}%`}></i></div></div>`}
    <textarea class="input" rows="6" value=${value} onInput=${(e) => onInput(e.target.value)} spellcheck="false"
      placeholder=${'예: 정답 ②. 3번 문장 Therefore 뒤가 필자의 주장이에요.\n① 지문에 길들이자는 말은 없어요.\n③ 피하라가 아니라 존중하라예요.'}></textarea>
  </div>`;
}

// ---- 내 설명 영상이나 녹음 (1.8.0): 올리면 학원 PC 엔진이 말을 받아 적어서, 선생님이 설명한 순서와 근거, 예시대로 대본을 써요
const MEDIA_EXT = { m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', amr: 'audio/amr', ogg: 'audio/ogg', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', '3gp': 'video/3gpp' };
const mediaType = (file) => (/^(audio|video)\//.test(file.type || '') ? file.type : MEDIA_EXT[(file.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()] || '');
async function uploadExplain(file, onProgress) {
  const mime = mediaType(file);
  const st = await api('/api/admin/materials/up/start', { method: 'POST', body: { name: file.name, mime, size: file.size } });
  const PART = 8 * 1024 * 1024;
  const n = Math.max(1, Math.ceil(file.size / PART));
  const parts = [];
  for (let i = 0; i < n; i++) {
    const chunk = file.slice(i * PART, Math.min(file.size, (i + 1) * PART));
    for (let tries = 0; ; tries++) {
      try {
        parts.push(await api(`/api/admin/materials/up/part?key=${encodeURIComponent(st.key)}&uploadId=${encodeURIComponent(st.uploadId)}&n=${i + 1}`, { method: 'PUT', body: chunk, raw: true, headers: { 'Content-Type': 'application/octet-stream' } }));
        break;
      } catch (e) {
        if (tries >= 2) {
          await api('/api/admin/materials/up/abort', { method: 'POST', body: { key: st.key, uploadId: st.uploadId } }).catch(() => {});
          throw e;
        }
      }
    }
    onProgress(Math.round(((i + 1) / n) * 100));
  }
  const r = await api('/api/admin/materials/up/complete', { method: 'POST', body: { key: st.key, uploadId: st.uploadId, parts, name: file.name, mime } });
  return r.material;
}
function ExplainBox({ value, onChange, onBusy }) {
  const [pct, setPct] = useState(null);
  const pick = async (file) => {
    if (!file) return;
    if (!mediaType(file)) return toast('영상이나 녹음 파일(MP4, MOV, M4A, MP3, WAV)을 골라 주세요', 'err');
    setPct(0);
    onBusy(true);
    try {
      const m = await uploadExplain(file, setPct);
      if (value) api(`/api/admin/materials/${value.id}`, { method: 'DELETE' }).catch(() => {});
      onChange({ id: m.id, name: m.name, size: m.size });
    } catch (e) {
      toastErr(e);
    }
    setPct(null);
    onBusy(false);
  };
  const drop = () => {
    api(`/api/admin/materials/${value.id}`, { method: 'DELETE' }).catch(() => {});
    onChange(null);
  };
  return html`<div class="stack sm">
    <div class="faint" style="font-size:12.5px">휴대폰으로 녹음하거나 찍은 내 풀이를 올리면 학원 PC가 말을 받아 적어서, 설명한 순서와 근거, 예시대로 판서 강의를 만들어요. 끊어 읽기와 판서는 판서 규칙대로 하고, 강의 길이는 옆의 강의 길이를 따라요.</div>
    ${value ? html`<div class="photo-list"><span class="photo-chip"><${Icon} name="mic" size="sm" /><span class="ellipsis">${value.name}</span><span class="faint num" style="font-size:12px">${fmtBytes(value.size)}</span>
        <button class="btn ghost icon sm" aria-label="빼기" onClick=${drop}><${Icon} name="x" size="sm" /></button></span></div>`
      : pct !== null ? html`<div><div class="row between" style="font-size:13px;margin-bottom:6px"><span>올리는 중</span><span class="num">${pct}%</span></div><${Bar} value=${pct} tone="seen" /></div>`
      : html`<label class="btn secondary sm" style="cursor:pointer;align-self:flex-start"><${Icon} name="mic" size="sm" />영상, 녹음 파일 고르기
          <input type="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.mov,.mp4" class="sr" onChange=${(e) => { pick(e.target.files[0]); e.target.value = ''; }} /></label>`}
  </div>`;
}

// 그 종류를 담을 자료실: 지금 자료실을 고를 수 있으면 그대로, 아니면 그 종류의 첫 자료실 (11/10: 종류가 자료실을 바꾸지 않아요.
// 예전에는 내신 대비를 고르면 교과서 자료실로 옮겨져서 모의고사 지문 강의가 교과서 자료실에 들어갔어요)
const shelfFor = (kind, cur) => (KINDS[kind].mats.includes(cur) ? cur : KINDS[kind].mats[0]);
function lastKind(level) {
  try {
    const v = localStorage.getItem('ivy.kind');
    if (KINDS[v] && !KINDS[v].old) return v;
  } catch {
    /* 기억 못 해도 괜찮아요 */
  }
  return /^mid/.test(level) ? 'ms_naesin' : 'hs_naesin';
}
function keepKind(v) {
  try {
    localStorage.setItem('ivy.kind', v);
  } catch {
    /* 저장 못 해도 괜찮아요 */
  }
}
// 학교급 탭 → 자료실(교과서, 모의고사, 부교재) → 그 자료실에서 고를 수 있는 종류 카드.
// 자료실을 바꿨는데 지금 종류를 그 자료실에서 고를 수 없으면 그 자료실의 첫 종류로 바꿔요 (onPick(종류, 자료실))
function KindPick({ kind, shelf, onPick }) {
  const g = KINDS[kind] ? KINDS[kind].g : 'high';
  const [tab, setTab] = useState(g);
  useEffect(() => setTab(g), [g]);
  const mats = MATS[tab] || [];
  const mat = mats.length ? (mats.some(([k]) => k === shelf) ? shelf : mats[0][0]) : 'grammar';
  const can = (k, m) => KINDS[k].g === tab && !KINDS[k].old && KINDS[k].mats.includes(m);
  const list = Object.keys(KINDS).filter((k) => can(k, mat));
  const pickMat = (m) => onPick(can(kind, m) ? kind : Object.keys(KINDS).find((k) => can(k, m)), m);
  // 학교급 탭을 바꾸면 그 학교급의 첫 종류로 바로 바꿔요. 종류 카드를 누르기 전에도 학년(중1~중3, 고1~고3)과 입력 칸이 그 학교급에 맞게 보여요 (11/21 원장님)
  const pickTab = (t) => {
    setTab(t);
    if (KINDS[kind] && KINDS[kind].g === t) return;
    const ms = MATS[t] || [];
    const m = ms.length ? (ms.some(([k]) => k === shelf) ? shelf : ms[0][0]) : 'grammar';
    const first = Object.keys(KINDS).find((k) => KINDS[k].g === t && !KINDS[k].old && KINDS[k].mats.includes(m));
    if (first) onPick(first, ms.length ? m : undefined);
  };
  return html`<div class="kind-pick">
    <div class="row between" style="gap:10px;flex-wrap:wrap"><span class="label">강의 종류</span><${Seg} value=${tab} onChange=${pickTab} options=${KIND_GROUPS} label="학교급" /></div>
    ${mats.length > 0 && html`<div class="kind-mats"><span class="km-l">자료실</span><${Seg} value=${mat} onChange=${pickMat} options=${mats} label="자료실" />
      <span class="km-h">${mat === 'mock' ? '모의고사 지문은 모의고사 자료실에 모여요' : mat === 'sub' ? (tab === 'high' ? 'EBS 교재 같은 부교재 지문은 부교재 자료실에 모여요' : '부교재 지문은 부교재 자료실에 모여요') : '교과서 지문은 교과서 자료실에 모여요'}</span></div>`}
    <div class=${`kind-cards n${list.length}`}>${list.map((k) => html`<button type="button" class=${`kind-card ${k === kind ? 'on' : ''}`} aria-pressed=${k === kind} onClick=${() => onPick(k, mat)}>
      <span class="ki"><${Icon} name=${KINDS[k].icon} size="sm" /></span><span class="kt"><b>${KINDS[k].name}</b><span class="kd">${KINDS[k].desc}</span></span>
      ${k === kind && html`<span class="kc"><${Icon} name="check" size="sm" /></span>`}</button>`)}</div>
  </div>`;
}

// 강의 말투: 반말 강의체, 반존대(존댓말에 반말을 섞어요), 존댓말
const TONE_OPTS = [['banmal', '반말', '반말 강의체'], ['banjon', '반존대', '존댓말을 바탕으로 반말을 섞어요'], ['jondaet', '존댓말', '존댓말 강의체']];
const FOCUS = [['balanced', '골고루'], ['grammar', '어법'], ['reading', '독해 흐름'], ['vocab', '어휘']];

// 붙여 넣은 자료를 정리한 결과 한 줄 (뺀 줄은 마우스를 올리면 보여요)
function prepSummary(p) {
  if (!p) return '지문을 정렬했어요.';
  const bits = [];
  if (p.spaces) bits.push(`벌어진 간격 ${p.spaces}곳`);
  if (p.joins) bits.push(`빈 줄로 끊긴 문장 ${p.joins}곳`);
  if (p.headings) bits.push(`소제목 ${p.headings}개 떼기`);
  if (p.dropped.length) {
    const why = {};
    for (const d of p.dropped) why[d.why] = (why[d.why] || 0) + 1;
    bits.push(`지문이 아닌 줄 ${p.dropped.length}개 빼기(${Object.entries(why).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  }
  return bits.length ? `지문을 정렬했어요: ${bits.join(', ')}. 끊긴 줄도 이었어요.` : '지문을 정렬했어요. 끊긴 줄을 이었어요.';
}

function Composer({ mode0 }) {
  const [mode, setMode] = useState(mode0 === 'upload' ? 'upload' : 'passage');
  // 강의 목록 모의고사 표의 빈 칸에서 왔으면 그 시험으로, 아이비 그래머 개념 화면에서 왔으면 그 개념 카드 글로 시작해요
  // (문법 화면은 따로 불러오는 코드라 sessionStorage 'ivy-composer-preset' 로 넘겨요: {kind, title, source, passage, note})
  const [preset] = useState(() => {
    let p = composerPreset;
    composerPreset = null;
    if (!p) {
      try {
        const raw = sessionStorage.getItem('ivy-composer-preset');
        if (raw) {
          sessionStorage.removeItem('ivy-composer-preset');
          p = JSON.parse(raw);
        }
      } catch {
        /* 못 읽으면 빈 칸으로 시작해요 */
      }
    }
    return p && typeof p === 'object' ? p : null;
  });
  const [f, setF] = useState(() => ({ title: (preset && preset.title) || '', source: (preset && preset.source) || '', passage: (preset && preset.passage) || '', translation: '', question: '', answer: '', ref: '' }));
  const [o, setO] = useState(() => {
    let shelf = preset && preset.shelf ? preset.shelf : lastShelf();
    let level = preset && preset.mock ? `high${preset.mock.grade}` : lastLevel();
    // 강의 종류: 문법 개념에서 왔으면 개념 강의, 아니면 마지막에 고른 종류. 모의고사 표에서 왔는데 마지막 종류를 모의고사에서 고를 수 없으면
    // 내신 대비로 (11/10: 모의고사 강의는 거의 내신 대비예요). 학년과 자료실을 종류에 맞춰요
    let kind = preset && KINDS[preset.kind] ? preset.kind : lastKind(level);
    if (preset && preset.mock && !KINDS[kind].mats.includes('mock')) kind = 'hs_naesin';
    const g = KINDS[kind].g;
    if (g === 'high' && !/^high/.test(level)) level = 'high1';
    if (g === 'mid' && !/^mid/.test(level)) level = 'mid2';
    shelf = shelfFor(kind, shelf);
    return { minutes: 15, tone: 'banmal', focus: g === 'grammar' ? 'grammar' : 'balanced', level, shelf, practice: true, auto_approve: false, call_names: true, memo: '', kind };
  });
  // 모의고사 고르기 (학년, 시험 본 해, 시험 달, 문항 번호). 출처는 고른 대로 저절로 채워요 (출처를 직접 고치면 그대로 둬요)
  const [mk, setMk] = useState(() => (preset && preset.mock ? preset.mock : pickOf(null, o.level)));
  const [srcAuto, setSrcAuto] = useState(() => !(preset && preset.source));
  useEffect(() => {
    if (o.shelf === 'mock') setF((x) => (x.source.trim() ? x : { ...x, source: pickSource(mk) }));
  }, []);
  const setLevel = (v) => {
    setO((x) => ({ ...x, level: v }));
    keepLevel(v);
  };
  const setMock = (v) => {
    if (v.grade !== mk.grade) setLevel(`high${v.grade}`);
    setMk(v);
    if (srcAuto) setF((x) => ({ ...x, source: pickSource(v) }));
  };
  // 자료실: 문법 강의를 고르면 설명 중점도 어법으로 (골고루였을 때만)
  const setShelf = (v) => {
    setO((x) => ({ ...x, shelf: v, focus: v === 'grammar' && x.focus === 'balanced' ? 'grammar' : x.focus }));
    keepShelf(v);
    if (v === 'mock' && (srcAuto || !f.source.trim())) {
      setSrcAuto(true);
      setF((x) => ({ ...x, source: pickSource(mk) }));
    } else if (v !== 'mock' && srcAuto) setF((x) => ({ ...x, source: '' }));
  };
  const pickKind = (k, mat) => {
    const v = KINDS[k];
    // 문법 강의에서 저절로 '어법'이 된 설명 중점은 다른 종류로 오면 '골고루'로 되돌려요 (문법 강의에서는 이 칸이 안 보여요)
    const wasGrammar = KINDS[o.kind] && KINDS[o.kind].g === 'grammar';
    setO((x) => ({ ...x, kind: k, focus: wasGrammar && v.g !== 'grammar' && x.focus === 'grammar' ? 'balanced' : x.focus }));
    keepKind(k);
    if (v.g === 'high' && !/^high/.test(o.level)) setLevel(`high${mk.grade || 1}`);
    if (v.g === 'mid' && !/^mid/.test(o.level)) setLevel('mid2');
    // 자료실: 종류 카드 위에서 고른 자료실 (그 종류를 담을 수 없는 자료실이면 그 종류의 첫 자료실)
    const want = shelfFor(k, mat || o.shelf);
    if (want !== o.shelf) setShelf(want);
  };
  const onSource = (e) => {
    const v = e.target.value;
    setF((x) => ({ ...x, source: v }));
    setSrcAuto(!v.trim());
    // 출처에 모의고사를 적으면 고르기 칸도 맞춰요 (2024 고2 3월 학평 20번)
    const p = o.shelf === 'mock' ? parseMock(v) : null;
    if (p) {
      const nx = { ...mk, ...(p.grade ? { grade: p.grade } : {}), ...(p.year ? { year: p.year } : {}), ...(p.month ? { month: p.month } : {}), ...(p.no ? { noText: p.no2 ? `${p.no}~${p.no2}` : String(p.no) } : {}) };
      if (nx.grade !== mk.grade) setLevel(`high${nx.grade}`);
      setMk(nx);
    }
  };
  const isMock = o.shelf === 'mock';
  const mockSrc = pickSource(mk);
  const mockBox = isMock ? html`<${MockPicker} v=${mk} onChange=${setMock} />
      ${f.source.trim() === mockSrc ? html`<div class="mp-out"><${Icon} name="checkCircle" size="sm" /><span>출처: ${mockSrc}</span></div>`
        : html`<button type="button" class="mp-out fix" onClick=${() => { setSrcAuto(true); setF((x) => ({ ...x, source: mockSrc })); }}><${Icon} name="refresh" size="sm" /><span>출처를 '${mockSrc}'(으)로 바꾸기</span></button>`}` : null;
  // 내 영상 올리기는 자료실을 여기서 골라요
  const shelfPick = html`<div class="opt-g"><div class="label">자료실</div><${Seg} full value=${o.shelf} onChange=${setShelf} options=${SHELF_SHORT} label="자료실" />
    ${isMock ? html`<div class="label" style="margin-top:14px">모의고사</div>${mockBox}`
      : html`<div class="faint" style="font-size:12.5px;margin-top:6px">${SHELF_NAME[o.shelf]} 자료실에 저장돼요.</div>`}</div>`;
  // 지문으로 만들기는 자료실을 종류 카드 위에서 골라요. 모의고사 자료실이면 시험을 여기서 골라요
  const mockPick = isMock ? html`<div class="opt-g"><div class="label">모의고사</div>${mockBox}</div>` : null;
  const mockOpt = isMock ? { mock: mockOut(mk) } : {};
  // 기출 문제 은행에서 한 문항을 골라 위 칸에 채워요 (고친 뒤 만들기). 풀이는 문제·정답·해설까지, 내신 대비는 지문과 해석만
  const fillFromBank = (it, kind) => {
    setF((x) => ({ ...x, title: '', source: it.source, passage: kind === 'hs_naesin' && it.plain ? it.plain : it.passage, translation: lectureTr(it, kind), question: kind === 'hs_mock' ? it.question || '' : '', answer: kind === 'hs_mock' ? it.answer || '' : '', ref: kind === 'hs_mock' ? it.ref || '' : '' }));
    setSrcAuto(false);
    if (`high${it.grade}` !== o.level) setLevel(`high${it.grade}`);
    setMk({ grade: it.grade, year: it.year, month: it.month, noText: it.no2 ? `${it.no}~${it.no2}` : String(it.no) });
    if (kind !== o.kind) pickKind(kind, 'mock');
  };
  const bankPanel = isMock && mode !== 'upload' && (o.kind === 'hs_mock' || o.kind === 'hs_naesin')
    ? html`<${MockBankPanel} grade=${mk.grade} year=${mk.year} month=${mk.month} way0=${o.kind} base=${{ minutes: o.minutes, tone: o.tone, focus: o.focus, practice: o.practice, auto_approve: o.auto_approve, call_names: o.call_names, memo: o.memo }} onFill=${fillFromBank} />` : null;
  const [up, setUp] = useState({ auto_subtitle: true, auto_summary: true });
  const [files, setFiles] = useState({ video: null, note: null, practice: null });
  const [busy, setBusy] = useState(false);
  const [upPct, setUpPct] = useState(0);
  const [eng, setEng] = useState(null);
  const [showTr, setShowTr] = useState(false);
  const [showMemo, setShowMemo] = useState(false);
  const [showRef, setShowRef] = useState(false); // 참고 풀이 칸
  const [refPhotos, setRefPhotos] = useState([]); // 참고 풀이로 읽은 해설지 사진, PDF
  const [showEx, setShowEx] = useState(false); // 내 설명 영상, 녹음 칸
  const [explain, setExplain] = useState(null); // 올린 내 설명 파일 { id, name, size }
  const [exBusy, setExBusy] = useState(false);
  const [undo, setUndo] = useState(null);
  const [prep, setPrep] = useState(null); // 붙여 넣은 자료를 정리한 결과 { dropped, headings }
  const [split, setSplit] = useState(null); // 나눠서 만들기: null 이면 길이에 따라 저절로
  const [drag, setDrag] = useState(false);
  const [photos, setPhotos] = useState([]); // 지문을 읽을 교과서 사진·PDF (올린 자료)
  const [reading, setReading] = useState(null); // 사진 읽기 작업 { id, status, progress, progress_msg, error }
  const [photoBusy, setPhotoBusy] = useState(false);
  const readDone = useRef(new Set()); // 지문 칸에 넣은 읽기 작업 (두 번 넣지 않게)
  // 사진 읽기 작업이 끝날 때까지 지켜봐요
  useEffect(() => {
    if (!reading || !['queued', 'running'].includes(reading.status)) return;
    const t = setInterval(async () => {
      try {
        const r = await api(`/api/admin/tasks/${reading.id}`);
        if (readDone.current.has(r.task.id)) return;
        if (r.task.status === 'done' || r.task.status === 'failed') readDone.current.add(r.task.id);
        setReading(r.task);
        if (r.task.status === 'done' && r.task.result) applyRead(r.task.result);
        if (r.task.status === 'failed') toast(`사진을 읽지 못했어요: ${r.task.error || ''}`, 'err');
      } catch (e) {
        if (e && e.status === 404) setReading(null);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [reading && reading.id, reading && reading.status]);
  useEffect(() => {
    api('/api/admin/settings').then((r) => {
      setEng(r.settings);
      setO((x) => ({ ...x, minutes: r.settings.default_minutes || 15, tone: r.settings.default_tone || 'banmal' }));
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (mode0) setMode(mode0 === 'upload' ? 'upload' : 'passage');
  }, [mode0]);
  // 내 영상 올리기에서 구문이나 그 밖의 자료실을 골랐다가 지문으로 만들기로 오면 종류에 맞는 자료실로 돌려요
  useEffect(() => {
    if (mode !== 'passage') return;
    const w = shelfFor(o.kind, o.shelf);
    if (w !== o.shelf) setShelf(w);
  }, [mode]);
  const switchMode = (m) => {
    setMode(m);
    history.replaceState(history.state, '', m === 'upload' ? '#/new?mode=upload' : '#/new');
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const upload = mode === 'upload';
  const K = KINDS[o.kind] || KINDS.hs_naesin;
  const KI = KIND_INPUT[o.kind] || {};
  const isGrammar = K.g === 'grammar';
  const freeText = isGrammar || o.kind === 'ms_dialogue'; // 줄과 한국어를 그대로 두는 자료
  const text = f.passage.trim();
  const words = text ? text.replace(/^#+.*$/gm, '').split(/\s+/).filter(Boolean).length : 0;
  const turns = o.kind === 'ms_dialogue' ? text.split('\n').filter((x) => /^\s*(?:[A-Za-z][A-Za-z .'-]{0,24}?|[가-힣]{1,8})\s*[:：]\s*.*[A-Za-z]/.test(x)).length : 0;
  // 지문 구성: 소제목(## 줄)과 문단, 문장 수. 길면 소제목(없으면 문단)마다 나눠 강의 여러 개로 만들어요
  const ol = upload || freeText ? null : outline(f.passage);
  const sents = ol ? ol.total : 0;
  const parts = ol && sents >= 20 ? planParts(ol) : [];
  const mustSplit = sents > 40;
  const splitOn = parts.length >= 2 && (mustSplit || (split === null ? sents > 30 : split));
  const tooLong = !upload && !splitOn && (mustSplit || f.passage.length > 12000);
  // 지문 정렬하기를 누르면 바뀌는 곳이 있으면 버튼을 노랗게 (벌어진 간격, 끊긴 줄, 지문이 아닌 줄)
  const needsAlign = !upload && !freeText && !!text && alignPassage(f.passage).text !== text;
  const enough = isGrammar ? text.length >= 40 : o.kind === 'ms_dialogue' ? turns >= 2 && text.length >= 40 : words >= 20;
  const canGo = upload ? !!(f.title.trim() && files.video) : enough && !tooLong && !exBusy;
  const hasRef = o.kind === 'hs_mock' || o.kind === 'gr_problems'; // 참고 풀이를 넣는 종류 (문제를 푸는 강의)
  // 지문 정렬하기: 벌어진 간격과 끊긴 줄 바로잡기, 소제목 떼기, 쪽 번호·어휘 풀이 줄 빼기 (되돌리기 가능).
  // 여러 줄을 붙여 넣는 순간에도 저절로 해요
  const tidyNow = (raw) => {
    const r = alignPassage(raw);
    if (r.text === raw.trim()) {
      toast('고칠 곳이 없어요. 지문이 이미 가지런해요');
      return;
    }
    setUndo(raw);
    setF((x) => ({ ...x, passage: r.text }));
    setPrep({ dropped: r.dropped, headings: r.headings, spaces: r.spaces, joins: r.joins });
  };
  const onPaste = (e) => {
    if (freeText) return;
    const clip = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (!clip || !/\n/.test(clip.trim())) return;
    const el = e.target;
    const raw = f.passage.slice(0, el.selectionStart) + clip + f.passage.slice(el.selectionEnd);
    if (alignPassage(raw).text === raw.trim()) return;
    e.preventDefault();
    tidyNow(raw);
  };
  const on = eng && engineOnline(eng.engine_last_seen);
  // 교과서 사진·PDF 올리기 → 학원 PC 엔진이 지문 글자를 읽어 칸을 채워요
  const readPhotos = async (list) => {
    try {
      const r = await api('/api/admin/materials/read', { method: 'POST', body: { ids: list.map((x) => x.id), mode: KI.read || 'passage' } });
      setReading({ id: r.task_id, status: 'queued', progress: 0 });
    } catch (e) {
      toastErr(e);
    }
  };
  const pickPhotos = async (files) => {
    if (!files || !files.length) return;
    setPhotoBusy(true);
    const added = [];
    for (const file of [...files].slice(0, 12)) {
      try {
        added.push(await uploadMaterial(file, { purpose: 'passage' }));
      } catch (e) {
        toastErr(e);
      }
    }
    setPhotoBusy(false);
    if (!added.length) return;
    const all = [...photos, ...added];
    setPhotos(all);
    readPhotos(all);
  };
  const dropPhoto = async (x) => {
    try {
      await api(`/api/admin/materials/${x.id}`, { method: 'DELETE' });
    } catch {
      /* 이미 지워졌으면 그냥 빼요 */
    }
    setPhotos(photos.filter((y) => y.id !== x.id));
  };
  const applyRead = async (r) => {
    const cur = document.getElementById('psg');
    const has = cur && cur.value.trim();
    if (has && !(await confirmBox({ title: '지문 칸을 사진에서 읽은 글로 바꿀까요?', body: '지금 지문 칸에 있는 글은 지워져요.', ok: '바꾸기' }))) return;
    setF((x) => ({
      ...x,
      passage: r.passage || x.passage,
      title: x.title.trim() ? x.title : r.title || '',
      source: x.source.trim() && !(srcAuto && r.source) ? x.source : r.source || '',
      translation: r.translation ? r.translation : x.translation,
      question: r.question ? r.question : x.question,
    }));
    if (r.translation) setShowTr(true);
    if (srcAuto && r.source) onSource({ target: { value: r.source } });
    setUndo(null);
    setPrep(null);
    toast(r.note ? `사진에서 지문을 읽었어요. ${r.note}` : '사진에서 지문을 읽었어요. 틀린 글자가 없는지 한 번 봐 주세요.');
  };
  const attachPhotos = async (lectureId, withExtra = false) => {
    const ids = [...photos, ...(withExtra ? [...(hasRef ? refPhotos : []), ...(explain ? [explain] : [])] : [])].map((x) => x.id);
    if (!ids.length) return;
    await api('/api/admin/materials/attach', { method: 'POST', body: { lecture_id: lectureId, ids } }).catch(() => {});
  };
  const pickVideo = (file) => {
    if (!file) return;
    if (!/^video\//.test(file.type) && !/\.mp4$/i.test(file.name)) return toast('MP4 영상 파일을 골라 주세요', 'err');
    setFiles((x) => ({ ...x, video: file }));
    if (!f.title.trim()) setF((x) => ({ ...x, title: file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 120) }));
  };
  // 이미 만든 강의가 있으면 만들기 전에 알려 줘요 (11/23 원장님 '모르고 다시 만들 때가 있다'). 같은 종류의 강의만 봐요 (풀이와 내신 대비는 다른 강의)
  // 12개씩 나눠 모두 묻고, 돌아온 수가 다르거나 확인이 안 되면 그냥 만들어요
  const dupOk = (items) => dupCheck(items);
  const submit = async () => {
    if (!canGo || busy) return;
    setBusy(true);
    try {
      const checkItems = upload
        ? [{ title: f.title.trim(), source: f.source.trim() }]
        : splitOn
          ? parts.map((pt, i) => ({ title: f.title.trim() ? `${f.title.trim()} ${i + 1}부` : '', source: f.source.trim() ? `${f.source.trim()} (${i + 1}/${parts.length})` : '', passage: pt.text, kind: o.kind }))
          : [{ title: f.title.trim(), source: f.source.trim(), passage: f.passage, kind: o.kind }];
      if (!(await dupOk(checkItems))) { setBusy(false); return; }
      if (upload) {
        const dur = await videoDuration(files.video);
        const r = await api('/api/admin/lectures', { method: 'POST', body: { title: f.title, source: f.source, manual: true, tool: 'manual', options: { ...up, level: o.level, shelf: o.shelf, ...mockOpt } } });
        await uploadFile(files.video, r.id, 'video', (p) => setUpPct(Math.round(p * 0.85)), { duration: dur });
        const thumb = await videoThumb(files.video);
        if (thumb) await uploadFile(thumb, r.id, 'thumb').catch(() => {});
        if (files.note) await uploadFile(files.note, r.id, 'note');
        setUpPct(93);
        if (files.practice) await uploadFile(files.practice, r.id, 'practice');
        await api(`/api/admin/lectures/${r.id}/finish`, { method: 'POST', body: { duration: dur } });
        toast('강의를 올렸어요');
        emit('ivy:changed');
        go(`/lecture/${r.id}`);
      } else if (splitOn) {
        // 나눠서 만들기: 부마다 강의를 하나씩 만들어요 (제목·출처 뒤에 몇 부인지 붙여요)
        const N = parts.length;
        const trs = splitTranslation(f.translation, parts, sents);
        for (let i = 0; i < N; i++) {
          setUpPct(Math.round((i / N) * 100));
          const made = await api('/api/admin/lectures', {
            method: 'POST',
            body: {
              title: f.title.trim() ? `${f.title.trim()} ${i + 1}부` : '',
              source: f.source.trim() ? `${f.source.trim()} (${i + 1}/${N})` : `${i + 1}/${N}부`,
              passage: parts[i].text,
              translation: trs ? trs[i] : f.translation,
              tool: 'passage',
              options: { ...o, ...mockOpt },
            },
          });
          if (i === 0) await attachPhotos(made.id);
        }
        toast(`강의 ${N}개를 만들도록 요청했어요`);
        emit('ivy:changed');
        go('/lectures');
      } else {
        const qa = { ...(o.kind === 'hs_mock' ? { question: f.question } : {}), ...(o.kind === 'hs_mock' || o.kind === 'gr_problems' ? { answer: f.answer } : {}) };
        const extra = { ...(hasRef && f.ref.trim() ? { ref: f.ref } : {}), ...(explain ? { explain: explain.id } : {}) };
        const r = await api('/api/admin/lectures', { method: 'POST', body: { title: f.title.trim(), source: f.source, passage: f.passage, translation: isGrammar ? '' : f.translation, tool: 'passage', options: { ...o, ...mockOpt, ...qa, ...extra, ...(preset && preset.gr_cid && o.kind === 'gr_concept' ? { gr_cid: preset.gr_cid } : {}) } } });
        await attachPhotos(r.id, true);
        toast('제작을 요청했어요');
        emit('ivy:changed');
        go(`/lecture/${r.id}`);
      }
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };
  const pdfRow = (k, label) => html`<label class="drop"><div class="di"><${Icon} name=${files[k] ? 'checkCircle' : 'file'} /></div>
    <div style="flex:1;min-width:0"><div style="font-weight:700;font-size:14.5px">${label}</div><div class="muted ellipsis" style="font-size:13px">${files[k] ? `${files[k].name}, ${fmtBytes(files[k].size)}` : 'PDF, 눌러서 고르기 (선택)'}</div></div>
    ${files[k] && html`<button class="btn ghost icon sm" aria-label="빼기" onClick=${(e) => { e.preventDefault(); setFiles({ ...files, [k]: null }); }}><${Icon} name="x" size="sm" /></button>`}
    <input type="file" accept="application/pdf" class="sr" onChange=${(e) => setFiles({ ...files, [k]: e.target.files[0] || null })} /></label>`;
  return html`<div class="page" onKeyDown=${onKey}>
    <div class="ph"><div><h1>새 강의</h1><div class="sub">${upload ? '직접 찍은 강의 영상을 올리면 자막, 목차, AI 요약을 붙여 학생에게 낼 수 있어요.' : '강의 종류를 고르고 자료를 넣으면 판서 강의 영상과 판서노트, 연습지를 만들어요.'}</div></div>
      <div class="actions"><${Seg} value=${mode} onChange=${switchMode} label="만드는 방법" options=${[['passage', '지문으로 만들기'], ['upload', '내 영상 올리기']]} /></div></div>
    ${!upload ? html`<div class="composer">
      <div class="stack lg">
        <${KindPick} kind=${o.kind} shelf=${o.shelf} onPick=${pickKind} />
        <div class="grid2">
          <${Field} label="강의 제목" hint=${isGrammar ? '비워 두면 AI가 문법 이름으로 지어요' : o.kind === 'ms_dialogue' ? '비워 두면 AI가 대화의 의사소통 기능으로 지어요' : '비워 두면 AI가 시험의 제목 고르기 정답처럼 영어로 지어요'}><input value=${f.title} onInput=${set('title')}
            placeholder=${isGrammar ? '예: 관계대명사 what' : o.kind === 'ms_dialogue' ? '예: 길 묻고 답하기' : '예: Why Wild Animals Are Not Always to Blame'} /></${Field}>
          <${Field} label="출처" hint=${isMock ? '모의고사를 고르면 저절로 채워져요. 강의 목록에서 제목보다 먼저 보여요' : '강의 목록에서 제목보다 먼저 보여서 찾기 쉬워요'}><input value=${f.source} onInput=${onSource}
            placeholder=${isMock ? '예: 2025 고1 9월 모의고사 31번' : isGrammar ? '예: 중2 문법 프린트 3과' : o.kind === 'ms_dialogue' ? '예: 중2 천재 2과 Listen and Speak 1' : o.shelf === 'sub' ? (K.g === 'mid' ? '예: 중2 부교재 3과 외부 지문' : '예: 수능특강 영어 3강 2번') : K.g === 'mid' ? '예: 중2 천재 2과 본문' : '예: 공통영어2 능률(민) 4과 본문'} /></${Field}>
        </div>
        <div class="stack sm">
          <div class="row between wrap" style="gap:10px"><label class="label" for="psg">${KI.label || '영어 지문'}</label><span class="spacer"></span>
            ${!freeText && html`<${Btn} kind=${needsAlign ? 'soft' : 'secondary'} size="sm" icon="wand" disabled=${!text} onClick=${() => tidyNow(f.passage)} title="복사하면서 벌어진 간격과 끊긴 줄을 바로잡아요">지문 정렬하기</${Btn}>`}
            <label class=${`btn secondary sm ${photoBusy ? 'busy' : ''}`} style="cursor:pointer"><${Icon} name="image" size="sm" />${photoBusy ? '올리는 중…' : '사진, PDF로 넣기'}
              <input type="file" multiple accept="image/*,application/pdf" class="sr" disabled=${photoBusy} onChange=${(e) => { pickPhotos(e.target.files); e.target.value = ''; }} /></label></div>
          ${preset && preset.note && html`<div class="notice"><${Icon} name="info" /><div>${preset.note}</div></div>`}
          ${photos.length > 0 && html`<div class="photo-box">
            <div class="photo-list">${photos.map((x) => html`<span class="photo-chip"><${Icon} name=${x.mime === 'application/pdf' ? 'fileText' : 'image'} size="sm" /><span class="ellipsis">${x.name}</span>
              <button class="btn ghost icon sm" aria-label="빼기" onClick=${() => dropPhoto(x)}><${Icon} name="x" size="sm" /></button></span>`)}</div>
            ${reading && ['queued', 'running'].includes(reading.status) && html`<div class="task-run"><div class="row between" style="font-size:13.5px"><b>${reading.status === 'queued' ? (on ? queuedText(reading, '엔진이 사진을 읽을 차례를 기다리는 중') : '제작 엔진이 꺼져 있어요. 학원 PC에서 켜면 사진을 읽어요') : reading.progress_msg || '사진에서 지문을 읽는 중'}</b><span class="num muted">${reading.progress || 0}%</span></div><div class="hl-track"><i style=${`width:${reading.progress || 0}%`}></i></div>
              ${reading.status === 'running' && html`<${StuckNote} quiet=${reading.quiet} onRestart=${() => restartTask(reading.id)} />`}</div>`}
            ${reading && reading.status === 'done' && html`<div class="faint" style="font-size:13px">사진에서 읽은 지문을 아래 칸에 넣었어요. 틀린 글자가 없는지 확인해 주세요. 사진은 강의를 만들면 강의 화면의 문제 자료 칸에 남고, 언제든 지울 수 있어요.</div>`}
            ${reading && reading.status === 'failed' && html`<div class="row wrap" style="gap:8px"><span class="warn" style="font-size:13px">사진을 읽지 못했어요: ${reading.error || ''}</span><button class="btn link" onClick=${() => readPhotos(photos)}>다시 읽기</button></div>`}
          </div>`}
          <div class="passage-box"><textarea id="psg" class="input" value=${f.passage} onPaste=${onPaste} onInput=${(e) => { setF({ ...f, passage: e.target.value }); setUndo(null); setPrep(null); }} spellcheck="false"
            placeholder=${KI.ph || '지문이나 교과서 본문을 그대로 붙여 넣어 주세요. 소제목은 따로 떼고, 쪽 번호, 어휘 풀이 같은 줄은 저절로 빼요.'}></textarea></div>
          <div class="meta-line">${isGrammar ? html`<span class="num">${text.length}자</span>` : o.kind === 'ms_dialogue' ? html`<span class="num">말 ${turns}개</span>` : html`<span class="num">${words}단어</span>`}${sents > 0 && html`<span class="num">문장 ${sents}개</span>`}${ol && ol.headings > 0 && html`<span class="num">소제목 ${ol.headings}개</span>`}
            ${!freeText && words > 0 && words < 20 && html`<span class="warn">20단어 이상 넣어 주세요</span>`}
            ${o.kind === 'ms_dialogue' && text && turns < 2 && html`<span class="warn">"A: …"처럼 말한 사람과 말을 한 줄에 하나씩 넣어 주세요</span>`}
            ${isGrammar && text && text.length < 40 && html`<span class="warn">조금 더 넣어 주세요</span>`}
            ${undo !== null && html`<span title=${prep && prep.dropped.length ? `뺀 줄:\n${prep.dropped.map((d) => `- ${d.text} (${d.why})`).join('\n')}` : ''}>${prepSummary(prep)}</span><button class="btn link" onClick=${() => { setF({ ...f, passage: undo }); setUndo(null); setPrep(null); }}>되돌리기</button>`}</div>
          ${ol && ol.headings > 0 && html`<div class="meta-line">'## '로 시작하는 줄은 소제목이에요. 판서에서 그 문단 위에 따로 써요. 소제목이 아니면 ## 를 지우고, 빠진 소제목은 줄 앞에 ## 를 붙여 주세요.</div>`}
          ${parts.length >= 2 && html`<div class="split-box">
            <${Switch} checked=${splitOn} onChange=${(v) => setSplit(mustSplit ? true : v)} title=${`나눠서 강의 ${parts.length}개 만들기`}
              desc=${mustSplit ? '문장이 40개를 넘어서 한 강의로는 만들 수 없어요. 나눠서 만들어요.' : `문장이 ${sents}개예요. ${ol.headings ? '소제목' : '문단'}마다 나누면 문장 하나하나를 더 자세히 설명해요.`} />
            ${splitOn && html`<ol class="part-list">${parts.map((p, i) => html`<li><b>${i + 1}부</b><span class="pt">${p.headings.length ? p.headings.join(', ') : `${p.first.slice(0, 60)}${p.first.length > 60 ? '…' : ''}`}</span><span class="num">문장 ${p.n}개</span></li>`)}</ol>`}
          </div>`}
          ${tooLong && html`<div class="notice amber"><${Icon} name="alert" /><div>${mustSplit ? `문장이 ${sents}개라 한 강의로는 만들 수 없어요. 빈 줄로 문단을 나누거나 줄 앞에 ## 를 붙여 소제목을 표시하면 나눠서 만들 수 있어요.` : freeText ? '자료가 너무 길어요 (12,000자까지). 두 강의로 나눠 넣어 주세요.' : '지문이 너무 길어요 (12,000자까지). 나눠서 만들기를 켜 주세요.'}</div></div>`}
        </div>
        ${o.kind === 'hs_mock' && html`<div class="stack sm">
          <label class="label" for="qtext">문제 <span class="faint" style="font-weight:550">(발문과 선택지 그대로)</span></label>
          <textarea id="qtext" class="input" rows="6" value=${f.question} onInput=${set('question')} spellcheck="false"
            placeholder=${'다음 글의 주제로 가장 적절한 것은?\n① ...\n② ...\n③ ...\n④ ...\n⑤ ...'}></textarea>
          <div class="faint" style="font-size:12.5px">비워 두면 출처의 문항 유형에 맞게 AI가 만들어요. 사진으로 넣으면 지문과 문제를 함께 읽어요.</div>
        </div>`}
        ${(o.kind === 'hs_mock' || o.kind === 'gr_problems') && html`<${Field} label="정답" hint=${o.kind === 'gr_problems' ? '문제 번호와 함께 적어 주세요. 예: 1 ③, 2 ②, 3 what' : '예: ③. 넣어 주시면 AI가 정답을 틀리지 않아요'}>
          <input value=${f.answer} onInput=${set('answer')} placeholder=${o.kind === 'gr_problems' ? '1 ③, 2 ②, 3 what' : '③'} /></${Field}>`}
        ${!isGrammar && html`<div class="stack sm">
          <button class=${`more-t ${showTr ? 'open' : ''}`} aria-expanded=${showTr} onClick=${() => setShowTr(!showTr)}><${Icon} name="chevronDown" size="sm" />해석도 넣기<span class="faint" style="font-weight:550">(선택, 넣으면 이 해석을 기준으로 설명해요)</span></button>
          ${showTr && html`<textarea class="input" rows="4" value=${f.translation} onInput=${set('translation')} placeholder="문장마다 해석을 붙여 넣어 주세요"></textarea>`}
        </div>`}
        ${hasRef && html`<div class="stack sm">
          <button class=${`more-t ${showRef ? 'open' : ''}`} aria-expanded=${showRef} onClick=${() => setShowRef(!showRef)}><${Icon} name="chevronDown" size="sm" />참고 풀이 넣기<span class="faint" style="font-weight:550">(선택, 해설지대로 풀어요)</span>${!showRef && f.ref.trim() && html`<span class="chip" style="margin-left:6px">넣음</span>`}</button>
          ${showRef && html`<${RefBox} value=${f.ref} onInput=${(v) => setF((x) => ({ ...x, ref: v }))} onAppend=${(t) => setF((x) => ({ ...x, ref: x.ref.trim() ? `${x.ref.trim()}\n\n${t}` : t }))}
            files=${refPhotos} setFiles=${setRefPhotos} on=${on} />`}
        </div>`}
        ${!splitOn && html`<div class="stack sm">
          <button class=${`more-t ${showEx ? 'open' : ''}`} aria-expanded=${showEx} onClick=${() => setShowEx(!showEx)}><${Icon} name="chevronDown" size="sm" />내 설명 영상, 녹음으로 만들기<span class="faint" style="font-weight:550">(선택, 선생님 설명대로 강의해요)</span>${!showEx && explain && html`<span class="chip" style="margin-left:6px">올림</span>`}</button>
          ${showEx && html`<${ExplainBox} value=${explain} onChange=${setExplain} onBusy=${setExBusy} />`}
        </div>`}
        <div class="stack sm">
          <button class=${`more-t ${showMemo ? 'open' : ''}`} aria-expanded=${showMemo} onClick=${() => setShowMemo(!showMemo)}><${Icon} name="chevronDown" size="sm" />AI에게 따로 부탁하기<span class="faint" style="font-weight:550">(선택)</span></button>
          ${showMemo && html`<textarea class="input" rows="3" value=${o.memo} onInput=${(e) => setO({ ...o, memo: e.target.value })} placeholder="예: 3번 문장 분사구문을 특히 자세히, 시험에 자주 나오는 어휘 위주로"></textarea>`}
        </div>
      </div>
      <aside class="panel pad opts">
        <div class="opt-g"><div class="label">강의 길이</div><${Seg} full value=${o.minutes} onChange=${(v) => setO({ ...o, minutes: v })} options=${[[10, '10분'], [15, '15분'], [20, '20분']]} /></div>
        <div class="opt-g"><div class="label">말투</div><${Seg} full value=${o.tone} onChange=${(v) => setO({ ...o, tone: v })} options=${TONE_OPTS} /></div>
        ${mockPick}
        ${bankPanel}
        <div class="opt-g"><div class="label">학년</div><${Seg} full value=${o.level} onChange=${setLevel} options=${K.g === 'high' ? LEVELS.slice(3) : K.g === 'mid' ? LEVELS.slice(0, 3) : LEVELS} /></div>
        ${!isGrammar && html`<div class="opt-g"><div class="label">설명 중점</div><${Seg} full value=${o.focus} onChange=${(v) => setO({ ...o, focus: v })} options=${FOCUS} /></div>`}
        <div style="margin-top:8px">
          <${Switch} checked=${o.call_names} onChange=${(v) => setO({ ...o, call_names: v })} title="학생 이름 불러 주기" desc="강의 중 3~4번, 보는 학생 이름을 불러요" />
          <${Switch} checked=${o.practice} onChange=${(v) => setO({ ...o, practice: v })} title="연습지 만들기" desc="어법, 어휘, 해석 연습지 PDF" />
          <${Switch} checked=${!o.auto_approve} onChange=${(v) => setO({ ...o, auto_approve: !v })} title="영상 전에 검수하기" desc="대본과 판서를 먼저 보고 고쳐요 (추천)" />
          ${!freeText && html`<${Switch} checked=${o.review !== false} onChange=${(v) => setO({ ...o, review: v })} title="AI 자료 검토" desc="문제나 지시문처럼 지문이 아닌 문장은 빼고, 붙은 소제목은 떼요" />`}
        </div>
        <div class="go-box">
          ${eng && !on && html`<div class="notice amber" style="font-size:13px;padding:10px 12px"><${Icon} name="alert" size="sm" /><div>제작 엔진이 꺼져 있어요. 요청은 저장되고, 학원 PC에서 켜면 그때 만들어요.</div></div>`}
          ${on && creditWait(eng.engine_info) && html`<div class="notice amber" style="font-size:13px;padding:10px 12px"><${Icon} name="alert" size="sm" /><div>Claude API 크레딧이 없어서 대본 만들기를 멈춰 두었어요. 요청은 저장되고, 충전하면 저절로 이어서 만들어요.</div></div>`}
          <${Btn} kind="primary" size="lg" block icon="wand" busy=${busy} disabled=${!canGo} onClick=${submit}>${splitOn ? `강의 ${parts.length}개 만들기` : '강의 만들기'}</${Btn}>
          <div class="hint">${MOD_KEY}+Enter로도 만들어요. ${splitOn ? '강의마다 차례로 만들어요. 하나에 ' : ''}대본과 판서는 2~3분, 영상은 10분 안팎 걸려요.</div>
        </div>
      </aside>
    </div>`
    : html`<div class="composer">
      <div class="stack lg">
        <label class=${`dropzone ${drag ? 'drag' : ''} ${files.video ? 'has' : ''}`}
          onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
          onDrop=${(e) => { e.preventDefault(); setDrag(false); pickVideo(e.dataTransfer.files[0]); }}>
          <div class="di"><${Icon} name=${files.video ? 'checkCircle' : 'filmUp'} size="xl" /></div>
          <div class="dt ellipsis" style="max-width:100%">${files.video ? files.video.name : '강의 영상을 여기에 끌어다 놓으세요'}</div>
          <div class="dd">${files.video ? `${fmtBytes(files.video.size)}, 다른 영상으로 바꾸려면 다시 누르세요` : 'MP4 파일, 또는 눌러서 고르기'}</div>
          <input type="file" accept="video/mp4,video/*" class="sr" onChange=${(e) => pickVideo(e.target.files[0])} />
        </label>
        <div class="grid2">
          <${Field} label="강의 제목"><input value=${f.title} onInput=${set('title')} placeholder="예: 맹수는 정말 범인이었을까" /></${Field}>
          <${Field} label="출처 (선택)"><input value=${f.source} onInput=${onSource} placeholder=${isMock ? '예: 2025 고1 9월 모의고사 31번' : '예: 올림포스 영어독해 기본 1, 18번'} /></${Field}>
        </div>
        <div class="grid2">${pdfRow('note', '판서노트')}${pdfRow('practice', '연습지')}</div>
      </div>
      <aside class="panel pad opts">
        ${shelfPick}
        <div class="opt-g"><div class="label">학년</div><${Seg} full value=${o.level} onChange=${setLevel} options=${LEVELS} /></div>
        <h3 style="margin:0 0 6px;font-size:16px;font-weight:750">올린 다음에</h3>
        <${Switch} checked=${up.auto_subtitle} onChange=${(v) => setUp({ ...up, auto_subtitle: v, auto_summary: v && up.auto_summary })} title="자동 자막" desc="학원 PC가 영상의 말을 받아 적어요" />
        <${Switch} checked=${up.auto_summary} onChange=${(v) => setUp({ ...up, auto_summary: v, auto_subtitle: v || up.auto_subtitle })} title="AI 요약과 복습 노트" desc="자막으로 요약, 목차, 확인 문제를 만들어요" />
        <div class="go-box">
          ${busy && html`<div><div class="row between" style="font-size:13px;margin-bottom:6px"><span>올리는 중</span><span class="num">${upPct}%</span></div><${Bar} value=${upPct} tone="seen" /></div>`}
          <${Btn} kind="primary" size="lg" block icon="upload" busy=${busy} disabled=${!canGo} onClick=${submit}>올리기</${Btn}>
          <div class="hint">올린 뒤 강의 편집에서 자르기, 목차, 영상 위에 그리기를 할 수 있어요.</div>
        </div>
      </aside>
    </div>`}
  </div>`;
}

// ================================================================ 과제 내기 창
// 학교 이름 맞추기 (src/util.js schoolKey 와 같아요): 띄어쓰기, '등학교'나 '학교', 뒤에 붙은 학년을 떼요 (가좌고등학교, 가좌고2 → 가좌고)
export const schoolKey = (s) => String(s || '').replace(/\s+/g, '').replace(/(\d+학년|\d+)$/, '').replace(/등학교$/, '').replace(/학교$/, '').slice(0, 40);
// 반 학생을 학교마다 묶어요: 학생 많은 학교 먼저, 학교를 안 적은 학생은 맨 뒤 ([[학교, 학생들]])
function schoolGroups(list) {
  const m = new Map();
  for (const s of list) {
    const k = schoolKey(s.school);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(s);
  }
  return [...m.entries()].sort((a, b) => !a[0] - !b[0] || b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'));
}
// 학교별로 낸 과제 표시: '가좌고 7명' (고른 학생에게만 낸 과제는 '7명에게만')
const schoolsOfA = (a) => {
  let x = a && a.schools;
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      x = null;
    }
  }
  return Array.isArray(x) && x.length ? x : null;
};
const pickedText = (a, n) => (schoolsOfA(a) ? `${schoolsOfA(a).join(', ')} ${n}명` : `${n}명에게만`);
// 받는 학생: 반 전체면 빈 글자, 고른 학생에게만 낸 과제는 이름 ('권혁진만', '권선아, 김도훈 외 5명'), 학교별 과제는 학교 이름 (11/10)
// 이름은 서버가 stats.to 로 보내요 (오늘 화면, 반 과제 목록)
function whoText(a) {
  if (!a || !a.picked) return '';
  const n = (a.stats && a.stats.total) || 0;
  if (schoolsOfA(a)) return pickedText(a, n);
  const to = (a.stats && a.stats.to) || [];
  if (!to.length) return pickedText(a, n);
  return to.length <= 3 ? `${to.join(', ')}만` : `${to.slice(0, 2).join(', ')} 외 ${to.length - 2}명`;
}
const pickedTitle = (a) => (schoolsOfA(a) ? '학교별로 낸 숙제예요. 나중에 이 반에 들어오는 같은 학교 학생도 받아요'
  : `고른 학생에게만 낸 숙제예요${a && a.stats && a.stats.to && a.stats.to.length ? `: ${a.stats.to.join(', ')}` : ''}`);
const LEC_CHUNK = 20; // 서버가 한 번에 받는 강의 수 (api_admin.js), 더 많으면 나눠 보내요
const WHO_OPTS = [['all', '반 전체'], ['school', '학교별'], ['some', '학생 고르기']];

// 과제 내기 창 왼쪽 탭: 낼 것 (11/11 원장님 '문법, 리스닝, 보카도 숙제로, 학생별, 반별, 학년별로')
const ASG_KINDS = [['lec', '강의', 'bookOpen'], ['gr', '문법', 'book'], ['listen', '듣기', 'headphones'], ['voca', '단어', 'type']];
// 반 이름의 학년 ('아이비에듀 고1' → '고1'). 학년으로 반을 한 번에 골라요
const gradeOfClass = (name) => {
  const m = /(초|중|고)\s*([1-6])/.exec(String(name || ''));
  return m ? `${m[1]}${m[2]}` : '';
};
const GRADE_ORDER = (g) => ({ 초: 0, 중: 10, 고: 20 }[g[0]] || 30) + Number(g.slice(1));
// 을/를: 끝 글자에 받침이 있으면 '을' ('단어 시험을', '듣기 2개를')
const eul = (w) => {
  const c = String(w || '').trim().slice(-1);
  return c >= '가' && c <= '힣' && (c.charCodeAt(0) - 0xac00) % 28 ? `${w}을` : `${w}를`;
};
let vocaAsgMod = null;
function VocaAsgBox(props) {
  const [M, setM] = useState(vocaAsgMod);
  useEffect(() => {
    if (!vocaAsgMod) import('./voca/app.js').then((m) => { vocaAsgMod = m; setM(m); }).catch(toastErr);
  }, []);
  return M ? html`<${M.VocaAssign} ...${props} />` : html`<${Skel} h=${120} />`;
}
// 문법 '개념으로 바로 만들기' (11/11): 문법 화면 코드는 고를 때만 불러요
let grAsgMod = null;
function GrQuickBox(props) {
  const [M, setM] = useState(grAsgMod);
  useEffect(() => {
    if (!grAsgMod) import('./grammar/admin.js').then((m) => { grAsgMod = m; setM(m); }).catch(toastErr);
  }, []);
  return M ? html`<${M.QuickPick} ...${props} />` : html`<${Skel} h=${160} />`;
}
function ListenPick({ tests, sel, setSel }) {
  const [lv, setLv] = useState('');
  const [q, setQ] = useState('');
  const shown = tests.filter((t) => (!lv || t.level === lv) && (!q.trim() || matches(t.title, q)));
  const flip = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return html`<div class="lec-pick">
    <div class="row" style="gap:8px;flex-wrap:wrap"><${Seg} value=${lv} onChange=${setLv} label="학교급" options=${[['', '전체'], ['high', '고등'], ['mid', '중등'], ['elem', '초등']]} />
      <div class="search-in" style="flex:1;min-width:140px"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="제목으로 찾기" aria-label="듣기 찾기" /></div></div>
    <div class="lp-list">${shown.length ? shown.slice(0, 200).map((t) => html`<label class=${`lp-row ${sel.includes(t.id) ? 'on' : ''}`}><input type="checkbox" checked=${sel.includes(t.id)} onChange=${() => flip(t.id)} />
      <span class="lp-tx"><span class="lp-t">${t.title}</span><span class="lp-src">${[t.kind === 'passage' ? '지문 듣기' : t.n ? `${t.n}문항` : '', t.duration ? `${Math.round(t.duration / 60)}분` : ''].filter(Boolean).join(', ')}</span></span></label>`)
      : html`<div class="hint" style="padding:12px">찾는 듣기가 없어요</div>`}</div>
  </div>`;
}

// 목록을 못 읽었을 때: 자료가 없다고 말하지 않고 다시 읽기 (11/22)
function LoadFail({ what, retry }) {
  return html`<div class="notice amber"><${Icon} name="alert" /><div>${eul(what)} 읽지 못했어요. 자료가 없는 것이 아니에요. <button type="button" class="btn link" onClick=${retry}>다시 읽기</button></div></div>`;
}
export function AssignModal({ lectureId, lectureIds, classId, studentIds, kind: kind0, grSetIds, grConcepts, onClose, onDone }) {
  // 낼 강의 (여러 개). 강의 화면에서 열면 그 강의가 골라져 있고, 같은 묶음(같은 시험, 같은 과)을 한 번에 더할 수 있어요
  const first = lectureIds && lectureIds.length ? lectureIds.map(Number) : lectureId ? [Number(lectureId)] : [];
  const [classes, setClasses] = useState(null);
  const [lectures, setLectures] = useState(null);
  const [lecs, setLecs] = useState(first);
  const [pick, setPick] = useState(classId ? [Number(classId)] : []);
  // 받을 학생: 반 전체(all), 학교별(school, 고른 학교 학생 모두), 학생 고르기(some). 학생 화면에서 열면 그 학생이 골라져 있어요
  const [who, setWho] = useState(studentIds && studentIds.length ? 'some' : 'all');
  const [sel, setSel] = useState(() => new Set((studentIds || []).map(Number)));
  const [schs, setSchs] = useState(() => new Set()); // '반 번호|학교'
  const [studs, setStuds] = useState(null);
  const [due, setDue] = useState(daysLater(7));
  const [noDue, setNoDue] = useState(false);
  // 강의마다 마감 따로 정하기 (11/10): 켜면 고른 강의마다 날짜를 정해요. 비운 강의는 마감 없음
  const [perDue, setPerDue] = useState(false);
  const [dues, setDues] = useState({}); // 강의 번호 → 'YYYY-MM-DD' (아직 안 정한 강의는 위 마감을 따라요)
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null); // 강의가 많아 나눠 보낼 때 [보내는 묶음, 모든 묶음]
  // 아이비 그래머 문제지 (강의 → 문법에서 만든 문제지)도 같은 반, 같은 학생, 같은 마감으로 함께 내요 (11/10)
  const [grSets, setGrSets] = useState(null);
  // 문법 강 화면에서 열면 (11/28): 방금 만든 문제지(grSetIds)나 그 강의 개념(grConcepts)이 골라져 있어요
  const [grSel, setGrSel] = useState(() => (grSetIds || []).map(Number));
  // 문법 '개념으로 바로 만들기' (11/11): 문제지 없이 개념만 골라 내면 문제지를 만들어 같이 내요
  const [grMode, setGrMode] = useState(grSetIds && grSetIds.length ? 'sets' : grConcepts && grConcepts.length ? 'quick' : null); // sets | quick (처음에는 만든 문제지가 있으면 sets)
  const [grq, setGrq] = useState({ concepts: (grConcepts || []).slice(0, 12), per: 10, title: '' });
  // 듣기 (아이비 리스닝, 11/11): 듣기 자료실에서 '풀 수 있어요'인 것
  const [lsTests, setLsTests] = useState(null);
  const [lsSel, setLsSel] = useState([]);
  // 단어 시험 (아이비 보카마스터, 11/11): 반마다 하나씩 만들어 넣어요
  const [vc, setVc] = useState({ on: false, track: 'w', scope: 'sets', sets: [], n: 20, type: 'mix', name: '' });   // on: 범위를 골랐을 때 켜져요 (탭을 열기만 해서는 내지 않아요, 11/22)
  const [kind, setKind] = useState(kind0 && ASG_KINDS.some(([k]) => k === kind0) ? kind0 : 'lec');
  // 숙달될 때까지 다시 (11/11): 문법은 기준 아래면 틀린 문제와 그 개념의 새 문제로 다시 풀기를 저절로 (3회차까지),
  // 듣기와 단어는 기준을 넘을 때까지 다시 풀게 해요. 0 이면 끔
  const [master, setMaster] = useState(80);
  const [masterOn, setMasterOn] = useState(true);
  // 듣기: 틀린 문항은 다시 듣고 받아쓰기까지 해야 끝나요 (11/14, 0038)
  const [lsDict, setLsDict] = useState(true);
  const [step, setStep] = useState('');
  // 내고 난 뒤 일부만 나갔을 때의 결과 (11/22): { ok: [글], bad: [[글, 까닭]], unsure: [[글, 까닭]] }
  const [res, setRes] = useState(null);
  // 세 걸음 가운데 지금 걸음 (11/22): 반이나 학생 화면에서 열면 받는 사람이 정해져 있어서 '무엇을'부터
  const [stage, setStage] = useState(classId ? 2 : 1);
  const [vcPv, setVcPv] = useState(null);   // 단어 시험 미리보기 (반마다 계획)
  const vcStamp = useRef('');   // 단어 시험 번호의 앞머리: 다시 보낼 때 같은 번호를 써요
  // 단어 시험이 이미 나간 반과 그 반에서 받은 학생 (반 번호 → { all, ids, n }). 다시 누르면 못 나간 반, 새로 고른 학생에게만 보내요
  // (11/22 GPT 검토, 11/28 GPT PR503 재검수: 받는 사람을 바꾸면 반 번호만으로는 끝났는지 알 수 없어서 받은 학생까지 기억해요)
  const vcDone = useRef(new Map());
  // 나갔는지 확인하지 못한(lost) 시도: 다시 보낼 때 받는 사람을 바꿨더라도 그 시도를 같은 번호, 같은 받는 사람으로 먼저 다시 해요
  // (GPT PR665: 실제로는 저장됐는데 받는 사람을 바꿔 다시 보내면 이미 있는 시험을 찾고 새 학생도 받았다고 잘못 기억하던 것)
  const vcPend = useRef(new Map());
  const vcKey = JSON.stringify({ ...vc, on: true });
  useEffect(() => {   // 시험 범위나 방식을 바꾸면 새 시험이에요
    vcStamp.current = '';
    vcDone.current = new Map();
    vcPend.current = new Map();
  }, [vcKey]);
  // 문법 문제지, 듣기 목록: 못 읽으면 false (빈 목록과 나눠서 '다시 읽기'를 보여요, 11/22)
  const loadGr = () => { setGrSets(null); api('/api/admin/gr/sets').then((r) => setGrSets(r.sets || [])).catch(() => setGrSets(false)); };
  const loadLs = () => { setLsTests(null); api('/api/admin/listen').then((r) => setLsTests((r.tests || []).filter((t) => t.status === 'ready'))).catch(() => setLsTests(false)); };
  useEffect(() => {
    api('/api/admin/classes').then((r) => setClasses(r.classes)).catch(toastErr);
    api('/api/admin/lectures?status=done').then((r) => {
      setLectures(r.lectures);
      // 문법 개념으로 만든 강의면 그 개념 문제를 함께 내도록 미리 골라 둬요 (11/11: 강의 → 개념 정리 → 문제 → 확인)
      const cids = [...new Set(first.map((id) => (r.lectures.find((l) => l.id === id) || {}).options).map((op) => op && op.gr_cid).filter(Boolean))];
      if (cids.length) {
        // 교재의 한 강으로 만든 강의면 그 강의 개념을 모두 골라요 (grammar/book.js)
        const all = [...new Set(cids.flatMap((c) => (lessonOf(c) || { cs: [c] }).cs))];
        setGrq((x) => (x.concepts.length ? x : { ...x, concepts: all.slice(0, 6) }));
        setGrMode((x) => x || 'quick');
      }
    }).catch(toastErr);
    loadGr();
    loadLs();
  }, []);
  useEffect(() => {
    if (who !== 'all' && !studs) api('/api/admin/students').then((r) => setStuds(r.students)).catch(toastErr);
  }, [who]);
  const toggle = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  // 학년으로 고르기: 그 학년 반을 모두 (다 골라져 있으면 모두 빼요)
  const grades = [...new Set((classes || []).map((c) => gradeOfClass(c.name)).filter(Boolean))].sort((a, b) => GRADE_ORDER(a) - GRADE_ORDER(b));
  const gradeIds = (g) => (classes || []).filter((c) => gradeOfClass(c.name) === g).map((c) => c.id);
  const gradeOn = (g) => gradeIds(g).every((id) => pick.includes(id));
  const toggleGrade = (g) => {
    const ids = gradeIds(g);
    setPick(gradeOn(g) ? pick.filter((x) => !ids.includes(x)) : [...new Set([...pick, ...ids])]);
  };
  const inClass = (cid) => (studs || []).filter((s) => s.class_id === cid);
  // 반마다 받을 학생 번호와 학교 이름 (학교를 안 적은 학생 묶음은 학교 이름 없이 그 학생만)
  const plan = pick.map((cid) => {
    if (who === 'school') {
      const gs = schoolGroups(inClass(cid)).filter(([k]) => schs.has(`${cid}|${k}`));
      return { cid, ids: gs.flatMap(([, ss]) => ss.map((s) => s.id)), keys: gs.map(([k]) => k).filter(Boolean) };
    }
    if (who === 'some') return { cid, ids: inClass(cid).filter((s) => sel.has(s.id)).map((s) => s.id), keys: [] };
    return { cid, ids: null, keys: [] };
  });
  const chosenN = who === 'all' ? 0 : plan.reduce((t, p) => t + p.ids.length, 0);
  // 단어 시험을 아직 보낼 곳: 안 나간 반은 그대로, 이미 나간 반에 새로 고른 학생이 있으면 그 학생에게만 새 번호로 (이미 받은 학생이 같은 시험을 두 번 받지 않게)
  const vcTodo = () => plan.flatMap((p) => {
    const pend = vcPend.current.get(p.cid);
    if (pend) return [pend];
    const ids = p.ids ? p.ids : studs ? inClass(p.cid).map((s) => s.id) : null;
    const d = vcDone.current.get(p.cid);
    if (!d) return [{ cid: p.cid, only: p.ids, all: !p.ids, ids: ids || [] }];
    if (d.all) return [];
    if (!ids) return [{ cid: p.cid, only: null, all: true, ids: [], stamp: `${vcStamp.current}r${d.n + 1}`, again: true }];
    const add = ids.filter((id) => !d.ids.has(id));
    return add.length ? [{ cid: p.cid, only: add, all: false, ids: add, stamp: `${vcStamp.current}r${d.n + 1}`, again: true }] : [];
  });
  const schoolNames = [...new Set(plan.flatMap((p) => p.keys))];
  const groupsOf = () => pick.map((cid) => [classes.find((c) => c.id === cid), inClass(cid)]).filter(([c]) => c);
  const noSchool = who === 'school' && studs && pick.some((cid) => inClass(cid).some((s) => !schoolKey(s.school)));
  // 고른 반 이름의 학년(고1~고3) 모의고사를 목록 위에 (11/10)
  const prefer = [...new Set(pick.map((cid) => (/고\s*([123])/.exec(((classes || []).find((c) => c.id === cid) || {}).name || '') || [])[1]).filter(Boolean).map(Number))];
  // 강의 화면에서 열었으면 그 강의의 묶음(같은 시험, 같은 과)을 한 번에 더하는 단추
  const home = lectures && first.length === 1 ? lectureGroups(lectures, prefer).find(([, g, set]) => set && g.length > 1 && g.some((l) => l.id === first[0])) : null;
  const homeLeft = home ? home[1].filter((l) => !lecs.includes(l.id)).length : 0;
  const save = async () => {
    setBusy(true);
    try {
      // 강의는 목록에 보이는 차례(모의고사는 문항 번호 차례)로 보내요. 학생 앱에도 그 차례로 보여요
      const order = lectures ? lectureGroups(lectures, prefer).flatMap(([, g]) => g.map((l) => l.id)) : [];
      const ids = [...lecs].sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9));
      const body = { class_ids: pick, due_at: noDue || !due ? null : endOfDay(due), note };
      if (perDue && ids.length > 1) body.dues = Object.fromEntries(ids.map((id) => { const d = id in dues ? dues[id] : noDue ? '' : due; return [id, d ? endOfDay(d) : null]; }));
      if (who !== 'all') body.only = Object.fromEntries(plan.map((p) => [p.cid, p.ids]));
      if (who === 'school') body.schools = Object.fromEntries(plan.filter((p) => p.keys.length).map((p) => [p.cid, p.keys]));
      // 일부만 나갔을 때 (11/22): 종류마다 따로 보내고, 나간 것과 못 나간 것을 나눠 알려요. 나간 것은 고른 것에서 빼서, 다시 누르면 못 나간 것만 나가요.
      // 강의와 듣기는 같은 것을 다시 보내도 겹치지 않아요 (서버가 고쳐 써요). 단어 시험은 같은 번호로 다시 보내요. 문법만 겹칠 수 있어서, 응답이 끊기면 나갔는지 먼저 물어봐요
      const t0 = Math.floor(Date.now() / 1000) - 10;
      const okL = [], badL = [], unsureL = [], skipL = [];
      const lost = (e) => !e || !e.status || e.status >= 500;   // 인터넷이 끊겼거나 서버가 답을 못 함: 나갔는지 알 수 없어요
      const why = (e) => (e && e.message) || '문제가 생겼어요.';
      const parts = [];
      for (let i = 0; i < ids.length; i += LEC_CHUNK) parts.push(ids.slice(i, i + LEC_CHUNK));
      let base = 0;
      const kept = new Set();
      const lecDone = [];
      try {
        for (let k = 0; k < parts.length; k++) {
          if (parts.length > 1) setSent([k + 1, parts.length]);
          const r = await api('/api/admin/assignments', { method: 'POST', body: { ...body, lecture_ids: parts[k], ...(base ? { base, seq: k * LEC_CHUNK } : {}) } });
          base = base || r.base || 0;
          for (const id of r.kept_all || []) kept.add(id);
          lecDone.push(...parts[k]);
        }
      } catch (e) {
        badL.push([`강의 ${ids.length - lecDone.length}개`, why(e)]);
      }
      if (lecDone.length) okL.push(`강의 ${lecDone.length}개`);
      setSent(null);
      // 문법 문제지: 자료와 정답을 받아 문항마다 담아 보내요 (처음 한 번은 몇 초 걸려요)
      let grN = 0;
      const grLeft = [];   // 못 보내서 고른 채로 둘 문제지
      let grNew = null;    // '개념으로 바로 만들기'로 방금 만든 문제지
      if (grSel.length || grqReady) {
        try {
          const gm = await import('./grammar/admin.js');
          const sets = grSel.map((id) => (grSets || []).find((x) => x.id === id)).filter(Boolean);
          if (grqReady) {
            setStep('문법 문제지를 만드는 중');
            grNew = await gm.makeQuickSet(grq);
            sets.push(grNew);
            setGrq({ concepts: [], per: grq.per, title: '' });
            api('/api/admin/gr/sets').then((r) => setGrSets(r.sets || [])).catch(() => {});
          }
          const grBody = { class_ids: pick, due_at: body.due_at || 0, ...(body.only ? { only: body.only } : {}), ...(body.schools ? { schools: body.schools } : {}), ...(masterOn ? { master } : {}) };
          // 응답이 끊겼을 때: 반마다 방금 생긴 그 문제지 숙제가 있는지 봐요 ('all' 다 나감, 'none' 안 나감, 'part' 일부 반만)
          const grSent = async (sid) => {
            const rs = await Promise.all(pick.map((cid) => api(`/api/admin/gr/asg?class_id=${cid}`)));
            const n = rs.filter((r) => (r.list || []).some((a) => a.set_id === sid && a.created_at >= t0)).length;
            return n === pick.length ? 'all' : n ? 'part' : 'none';
          };
          for (const s of sets) {
            const name = `문법 문제지 '${s.title || '이름 없음'}'`;
            try {
              grN += await gm.assignSets([s], grBody, setStep);   // 쓸 수 있는 문항이 없는 문제지는 건너뛰어요 (0)
            } catch (e) {
              const st = lost(e) ? await grSent(s.id).catch(() => null) : 'none';
              if (st === 'all') grN++;
              else if (st === 'none') { badL.push([name, why(e)]); grLeft.push(s.id); }
              else unsureL.push([name, st === 'part' ? '일부 반에만 나갔어요.' : why(e)]);
            }
          }
        } catch (e) {
          badL.push(['문법', why(e)]);
          grLeft.push(...grSel);
        }
        if (grN) okL.push(`문법 문제지 ${grN}개`);
      }
      // 듣기: 반 여러 개, 고른 학생, 학교 그대로 (11/11)
      let lsOk = false;
      if (lsSel.length) {
        setStep('듣기를 내는 중');
        try {
          await api('/api/admin/listen/assign', { method: 'POST', body: { class_ids: pick, test_ids: lsSel, due_at: body.due_at, note, dict: lsDict ? 1 : 0, ...(body.only ? { only: body.only } : {}), ...(body.schools ? { schools: body.schools } : {}), ...(masterOn ? { master } : {}) } });
          lsOk = true;
          okL.push(`듣기 ${lsSel.length}개`);
        } catch (e) {
          badL.push([`듣기 ${lsSel.length}개`, why(e)]);
        }
      }
      // 단어 시험: 반마다 하나씩 (받을 학생을 골랐으면 그 학생에게만)
      // 반마다 결과를 따로 봐요 (11/22 GPT 검토 PR503): 보냄, 대상 없음, 읽기 실패, 확인 못 함. 못 나간 반은 고른 채로 두고, 다시 누르면 그 반에만 보내요
      let vcN = 0;
      let vcOk = false;
      if (vcReady) {
        setStep('단어 시험을 만드는 중');
        try {
          const vm = await import('./voca/app.js');
          vcStamp.current = vcStamp.current || Date.now().toString(36);
          const nm = (cid) => (classes.find((c) => c.id === cid) || {}).name || `반 ${cid}`;
          // 확인 못 한 시도를 먼저 다시 하고, 그 뒤에도 새로 고른 학생이 남았으면 한 번 더 보내요 (GPT PR669)
          let rs = [];
          let todo = [];
          const mark = (cid) => {
            const t = [...todo].reverse().find((x) => x.cid === cid);
            if (!t) return;
            const was = vcDone.current.get(cid) || { all: false, ids: new Set(), n: 0 };
            vcDone.current.set(cid, { all: was.all || t.all, ids: new Set([...was.ids, ...(t.ids || [])]), n: was.n + (t.again ? 1 : 0) });
          };
          for (let round = 0; round < 2; round++) {
            const hadPend = vcPend.current.size > 0;
            const td = vcTodo();
            if (!td.length) break;
            const r1 = await vm.makeVocaTests(td.map((t) => ({ cid: t.cid, only: t.only, stamp: t.stamp })), { ...vc, stamp: vcStamp.current, due: body.due_at || null, note, ...(masterOn ? { master } : {}) });
            todo = [...todo, ...td];
            const by1 = (st) => r1.filter((r) => r.st === st).map((r) => r.cid);
            for (const cid of by1('sent')) { mark(cid); vcPend.current.delete(cid); }
            for (const cid of [...by1('fail'), ...by1('empty')]) vcPend.current.delete(cid);   // 저장되지 않은 것이 확실하면 다음에 새로 계산해요
            for (const cid of by1('lost')) {
              const t = td.find((x) => x.cid === cid);
              if (t) vcPend.current.set(cid, { ...t, stamp: t.stamp || vcStamp.current });
            }
            // 같은 반이 두 번 나오면 나중 결과로
            rs = [...rs.filter((x) => !r1.some((y) => y.cid === x.cid)), ...r1];
            if (!hadPend || r1.some((r) => r.st !== 'sent')) break;
          }
          const by = (st) => rs.filter((r) => r.st === st).map((r) => r.cid);
          vcN = by('sent').length;
          const one = pick.length === 1;
          const label = (cids) => (one ? '단어 시험' : `단어 시험 (${cids.map(nm).join(', ')})`);
          // 낼 단어가 없는 반: 한 반이라도 나갔으면 그 반만 건너뛰었다고 알려요. 하나도 안 나갔으면 못 낸 거예요
          const empty = by('empty');
          if (empty.length && (vcN || vcDone.current.size)) {
            for (const cid of empty) mark(cid);
            skipL.push(`${empty.map(nm).join(', ')}에는 낼 ${vc.track === 's' ? '문장' : '단어'}가 없어서 단어 시험을 내지 않았어요`);
          } else if (empty.length) badL.push([label(empty), who === 'all' ? '고른 범위에 낼 단어가 없어요. 범위를 다시 골라 주세요' : '고른 학생에게 낼 단어가 없어요. 범위나 학생을 다시 골라 주세요']);
          if (by('fail').length) badL.push([label(by('fail')), '그 반의 단어 자료를 읽지 못했어요. 다시 누르면 그 반에만 보내요']);
          if (by('lost').length) badL.push([label(by('lost')), '나갔는지 확인하지 못했어요. 다시 누르면 이미 나간 반은 건너뛰고 나머지만 보내요']);
          if (vcN) okL.push(one ? '단어 시험' : `단어 시험 ${vcN}개 반`);
          // 끝났는지는 지금 고른 반과 받는 학생 모두가 받았는지로 봐요 (예전에 받은 반을 고른 것에서 빼도 남은 반이 실패면 끝나지 않아요)
          const left = vcTodo();
          if (left.length && !by('fail').length && !by('lost').length && !(by('empty').length && !vcN)) {
            badL.push([`단어 시험 (${[...new Set(left.map((t) => nm(t.cid)))].join(', ')})`, '아직 받지 못한 학생이 있어요. 다시 누르면 그 학생에게만 보내요']);
          }
          if (!left.length) {
            vcOk = true;
            vcStamp.current = '';
            vcDone.current = new Map();
            vcPend.current = new Map();
          }
        } catch (e) {
          badL.push(['단어 시험', why(e)]);
        }
      }
      if (badL.length || unsureL.length) {
        // 나간 것은 고른 것에서 빼요. 창은 그대로 두고 위에 결과를 보여 줘요
        if (lecDone.length) setLecs((x) => x.filter((id) => !lecDone.includes(id)));
        if (grSel.length || grNew) {
          setGrSel(grLeft);
          if (grLeft.length) setGrMode('sets');
          if (grNew && grLeft.includes(grNew.id)) setGrSets((x) => ((x || []).some((s) => s.id === grNew.id) ? x : [{ id: grNew.id, title: grNew.title, n: grNew.n }, ...(x || [])]));
        }
        if (lsOk) setLsSel([]);
        if (vcOk) setVc((v) => ({ ...v, on: false, scope: 'sets', sets: [] }));
        setRes({ ok: okL, bad: badL, unsure: unsureL, skip: skipL });
        toast(okL.length ? '일부만 나갔어요. 창 위의 안내를 봐 주세요.' : '내지 못했어요. 창 위의 안내를 봐 주세요.', 'err');
        if (okL.length) {
          emit('ivy:assigned');
          emit('ivy:changed');
        }
      } else {
        setRes(null);
        const keptNames = [...kept].map((id) => (classes.find((c) => c.id === id) || {}).name).filter(Boolean);
        const parts2 = [ids.length ? `강의 ${ids.length}개` : '', grN ? `문법 문제지 ${grN}개` : '', lsSel.length ? `듣기 ${lsSel.length}개` : '', vcN ? '단어 시험' : ''].filter(Boolean);
        const what = parts2.length > 1 || (parts2.length === 1 && !ids.length) || ids.length > 1 ? `${eul(parts2.join(', '))} ` : '';
        const skipT = skipL.length ? ` ${skipL.join('. ')}.` : '';
        toast(skipT ? `숙제를 냈어요.${skipT}` : keptNames.length ? `${keptNames.join(', ')}에는 이미 반 전체에 낸 숙제가 있어서 반 전체로 두고, 고른 학생도 받게 했어요`
          : who === 'school' ? `${what}${schoolNames.length ? `${schoolNames.join(', ')} ` : ''}학생 ${chosenN}명에게 냈어요.${schoolNames.length ? ' 나중에 그 반에 들어오는 같은 학교 학생도 받아요' : ''}`
          : who === 'some' ? `${what}${chosenN}명에게 숙제로 냈어요. 그 학생 앱에만 나타나요`
          : `${what ? `${what}숙제로 냈어요` : '숙제를 냈어요'}. 학생 앱에 바로 나타나요`);
        emit('ivy:assigned');
        emit('ivy:changed');
        if (onDone) onDone();
        onClose();
      }
    } catch (e) {
      toastErr(e);
    }
    setSent(null);
    setStep('');
    setBusy(false);
  };
  const vcReady = vc.on && (vc.scope === 'miss' || vc.scope === 'day' || (vc.sets || []).length > 0);
  // 단어 시험 미리보기 (11/22 GPT 검토 PR503): 보낼 때와 같은 계산으로 이름, 문항 수, 범위를 세요. 읽기만 해요
  const vcPlanKey = JSON.stringify([vcReady, vcKey, plan.map((p) => [p.cid, p.ids])]);
  useEffect(() => {
    if (!vcReady) { setVcPv(null); return undefined; }
    let on = true;
    setVcPv(null);
    import('./voca/app.js').then((vm) => vm.previewVocaTests(plan.map((p) => ({ cid: p.cid, only: p.ids })), vc)).then((r) => on && setVcPv(r)).catch(() => on && setVcPv([]));
    return () => { on = false; };
  }, [vcPlanKey]);
  const grqReady = grq.concepts.length > 0;
  const grN0 = grSel.length + (grqReady ? 1 : 0);
  const partsW = [lecs.length ? `강의 ${lecs.length}개` : '', grN0 ? `문법 ${grN0}개` : '', lsSel.length ? `듣기 ${lsSel.length}개` : '', vcReady ? '단어 시험' : ''].filter(Boolean);
  const what = partsW.length > 1 || (partsW.length === 1 && !lecs.length) || lecs.length > 1 ? partsW.join(', ') : '';
  const nothing = !lecs.length && !grN0 && !lsSel.length && !vcReady;
  const cnt = { lec: lecs.length, gr: grN0, listen: lsSel.length, voca: vcReady ? 1 : 0 };
  const grMode1 = grMode || (grSets && grSets.length ? 'sets' : 'quick');
  // 다시 보낼 때 (GPT 검토 PR515): 단어 시험만 남았으면 아직 못 나간 반 수로 적어요
  const leftN = vcDone.current.size && !lecs.length && !grN0 && !lsSel.length ? vcTodo().length : pick.length;
  const target = who === 'all' ? (leftN > 1 ? `${leftN}개 반에` : leftN < pick.length ? `남은 ${leftN}개 반에` : '') : `${who === 'school' && schoolNames.length === 1 ? `${schoolNames[0]} ` : ''}${chosenN}명에게`;
  const label = nothing ? '낼 것을 골라 주세요' : !pick.length ? '반을 골라 주세요'
    : who === 'school' && !chosenN ? '학교를 골라 주세요' : who === 'some' && !chosenN ? '학생을 골라 주세요'
    : step || (sent ? `보내는 중 ${sent[0]}/${sent[1]}` : target ? `${what ? `${eul(what)} ` : ''}${target} 내기` : what ? `${what} 내기` : '숙제 내기');
  const ready = !nothing && pick.length && (who === 'all' || chosenN);
  // 아래 요약 (11/22): 무엇을, 누구에게, 언제까지, 끝나는 기준을 창 아래에 늘 보여 줘요. 어느 탭에 있든 지금 낼 것이 다 보여요
  const clsOf = (cid) => (classes || []).find((c) => c.id === cid);
  const pickNames = pick.map((cid) => (clsOf(cid) || {}).name).filter(Boolean);
  const clsLabel = pickNames.length <= 2 ? pickNames.join(', ') : `${pickNames[0]} 외 ${pickNames.length - 1}개 반`;
  const allN = pick.reduce((t, cid) => t + ((clsOf(cid) || {}).students || 0), 0);
  const whoNames = who === 'some' && studs ? plan.flatMap((p) => p.ids).map((id) => (studs.find((s) => s.id === id) || {}).name).filter(Boolean) : [];
  const sumWhat = partsW.join(', ');
  const sumWho = !pick.length ? '' : who === 'all' ? `${clsLabel} 전체 (${allN}명)`
    : !chosenN ? '' : who === 'school' ? `${clsLabel}의 ${schoolNames.length ? `${schoolNames.join(', ')} ` : ''}${chosenN}명`
    : `${clsLabel}의 ${whoNames.length && whoNames.length <= 3 ? `${whoNames.join(', ')} (${chosenN}명)` : `학생 ${chosenN}명`}`;
  const dueText = noDue || !due ? '마감 없음' : `${fmtDate(endOfDay(due))} 밤 11시 59분까지`;
  const sumDue = perDue && lecs.length > 1 ? `강의는 강의마다 따로${grN0 || lsSel.length || vcReady ? `, 나머지는 ${dueText}` : ''}` : dueText;
  const sumDone = [
    lecs.length ? '강의는 끝까지 보고, 숙제가 있으면 내기' : '',
    grN0 ? (masterOn ? `문법은 ${master}점 아래면 다시 풀기 (3회차까지)` : '문법은 풀어서 내기') : '',
    lsSel.length ? `듣기는 ${[masterOn ? `${master}점 이상이 될 때까지 다시 풀기 (3번까지)` : '', lsDict ? '틀린 문항 받아쓰기까지' : ''].filter(Boolean).join(', ') || '한 번 풀기'}` : '',
    vcReady ? (masterOn ? `단어는 ${master}점 이상이 될 때까지 다시 시험` : '단어는 시험 한 번 보기') : '',
  ].filter(Boolean);
  const sumRow = (k, v, none) => html`<div><b>${k}</b>${v ? html`<span>${v}</span>` : html`<span class="none">${none}</span>`}</div>`;
  const summary = html`<div class="asg-sum" role="status" aria-label="낼 숙제 요약">
    ${sumRow('무엇을', sumWhat, '아직 고르지 않았어요')}
    ${sumRow('누구에게', sumWho, !pick.length ? '반을 골라 주세요' : who === 'school' ? '학교를 골라 주세요' : '학생을 골라 주세요')}
    ${sumRow('언제까지', sumDue)}
    ${sumDone.length > 0 && html`<div><b>끝나는 기준</b><span>${sumDone.map((x) => html`<span class="ln">${x}</span>`)}</span></div>`}
  </div>`;
  // 세 걸음 (11/22 원장님 '처음 보는 사람도 숙제를 낼 수 있게', GPT 답275 검토): 누구에게 → 무엇을 → 언제까지. 한 화면에 한 가지만 물어요
  const whoOk = !!(pick.length && (who === 'all' || chosenN));
  const STEPS = [[1, '누구에게', whoOk ? sumWho : '반을 골라 주세요'], [2, '무엇을', nothing ? '아직 담지 않았어요' : sumWhat], [3, '언제까지', sumDue]];
  const canGo = (n) => n <= stage || (n === 2 && whoOk) || (n === 3 && whoOk && !nothing);
  const lecName = (id) => { const l = (lectures || []).find((x) => x.id === id); return l ? l.title || l.source || `강의 ${id}` : `강의 ${id}`; };
  const grName = (id) => { const s = (grSets || []).find((x) => x.id === id); return s ? s.title || '이름 없는 문제지' : '문법 문제지'; };
  const lsName = (id) => { const t = (lsTests || []).find((x) => x.id === id); return t ? t.title : '듣기'; };
  // 담은 숙제 (11/22 GPT 검토 PR503): { k 종류, id, t 이름, sub 출처나 범위, rm 빼기 }. 마감은 이름이 아니라 번호로 찾아요 (제목이 같은 강의가 있어도 제 마감이 보여요)
  const lecOf = (id) => (lectures || []).find((x) => x.id === id);
  const vcNoun = vc.track === 's' ? '문장' : '단어';
  const vcScope = vc.scope === 'miss' ? `학생마다 틀린 ${vcNoun}` : vc.scope === 'day' ? (() => { const d0 = Math.max(1, +vc.d0 || 1), d1 = Math.max(d0, +vc.d1 || d0); return `책의 Day ${d0}${d1 > d0 ? `~${d1}` : ''}`; })() : `${vcNoun}장 ${(vc.sets || []).length}개`;
  const vcOkPv = (vcPv || []).filter((r) => r.st === 'ok');
  const vcMin = vcOkPv.length ? Math.min(...vcOkPv.map((r) => r.min)) : 0, vcMax = vcOkPv.length ? Math.max(...vcOkPv.map((r) => r.max)) : 0;
  const vcCount = !vcPv ? '문항 수를 세는 중' : !vcOkPv.length ? `낼 ${vcNoun}가 없어요` : `${vc.n >= 999 ? '전부, ' : ''}${vcMin === vcMax ? `${vcMax}문항` : `학생마다 ${vcMin}~${vcMax}문항`}`;
  const vcMiss = (vcPv || []).filter((r) => r.st !== 'ok').map((r) => `${(clsOf(r.cid) || {}).name || `반 ${r.cid}`}${r.st === 'fail' ? '은 단어 자료를 읽지 못했어요' : `에는 낼 ${vcNoun}가 없어요`}`);
  const basket = [
    ...lecs.map((id) => ({ k: '강의', id, t: lecMain(lecOf(id)) || lecName(id), sub: lecSub(lecOf(id)), rm: () => setLecs(lecs.filter((x) => x !== id)) })),
    ...(vcReady ? [{ k: '단어', id: 'voca', t: vcPv && vcPv[0] && vcPv[0].name ? vcPv[0].name : `${vcNoun} 시험`, sub: `${vcScope}에서, ${vcCount}${vcMiss.length ? `. ${vcMiss.join(', ')}` : ''}`, rm: () => setVc({ ...vc, on: false }) }] : []),
    ...lsSel.map((id) => ({ k: '듣기', id, t: lsName(id), sub: '', rm: () => setLsSel(lsSel.filter((x) => x !== id)) })),
    ...grSel.map((id) => ({ k: '문법', id, t: grName(id), sub: '', rm: () => setGrSel(grSel.filter((x) => x !== id)) })),
    ...(grqReady ? [{ k: '문법', id: 'quick', t: `개념 ${grq.concepts.length}개로 새로 만들 문제지`, sub: `개념마다 ${grq.per}문항`, rm: () => setGrq({ ...grq, concepts: [] }) }] : []),
  ];
  const KCARDS = [
    ['lec', '강의', 'bookOpen', '판서 강의를 끝까지 보고, 딸린 숙제를 내요', cnt.lec],
    ['voca', '단어 시험', 'type', '단어장이나 책의 Day 에서 시험을 내요', cnt.voca],
    ['listen', '듣기', 'headphones', '듣기를 풀고, 틀린 문항은 받아써요', cnt.listen],
    ['gr', '문법', 'book', '개념을 골라 문제지를 만들거나, 만든 문제지를 내요', cnt.gr],
  ];
  // 학생 앱에 보일 모습 (학생 앱 홈의 숙제 줄과 같은 내용)
  const doneOf = (k) => ({
    강의: '끝까지 보고, 딸린 숙제가 있으면 내면 끝',
    단어: masterOn ? `${master}점 이상이 될 때까지 다시 시험` : '시험을 한 번 보면 끝',
    듣기: [masterOn ? `${master}점 이상이 될 때까지 다시 풀기 (3번까지)` : '한 번 풀면 끝', lsDict ? '틀린 문항은 받아쓰기까지' : ''].filter(Boolean).join(', '),
    문법: masterOn ? `${master}점 아래면 다시 풀기 (3회차까지)` : '풀어서 내면 끝',
  }[k]);
  const dueOf = (it) => {
    if (it.k === '강의' && perDue && lecs.length > 1) {
      const id = it.id;
      const d = id in dues ? dues[id] : noDue ? '' : due;
      return d ? `${fmtDate(endOfDay(d))} 밤 11시 59분까지` : '마감 없음';
    }
    return dueText;
  };
  const preview = html`<div class="asg-pv" aria-label="학생에게는 이렇게 보여요">
    ${basket.slice(0, 6).map((it) => html`<div class="asg-pv-row" key=${`${it.k}-${it.id}`}><span class="asg-pv-k">${it.k}</span><div class="asg-pv-tx"><b>${it.t}</b>${it.sub && html`<span class="faint">${it.sub}</span>`}<span>${dueOf(it)}. ${doneOf(it.k)}</span></div></div>`)}
    ${basket.length > 6 && html`<div class="hint">그 밖에 ${basket.length - 6}개가 같은 모양으로 보여요</div>`}
    ${note.trim() && html`<div class="asg-pv-note"><${Icon} name="messageSquare" size="sm" />${note.trim()}</div>`}
  </div>`;
  const nextLabel = stage === 1 ? (whoOk ? '다음: 무엇을 낼까요' : !pick.length ? '반을 골라 주세요' : who === 'school' ? '학교를 골라 주세요' : '학생을 골라 주세요')
    : nothing ? '숙제를 담아 주세요' : '다음: 언제까지';
  // 아래 요약은 마지막 걸음에서만 (앞 걸음은 위 차례 칸에 이미 보여요)
  const footer = html`${stage === 3 ? summary : html`<span class="spacer"></span>`}<div class="asg-fa">
    ${stage > 1 ? html`<${Btn} icon="chevronLeft" onClick=${() => setStage(stage - 1)}>이전</${Btn}>` : html`<${Btn} onClick=${onClose}>취소</${Btn}>`}
    ${stage < 3 ? html`<${Btn} kind="primary" disabled=${stage === 1 ? !whoOk : nothing} onClick=${() => setStage(stage + 1)}>${nextLabel}</${Btn}>`
      : html`<${Btn} kind="primary" icon="send" busy=${busy} disabled=${!ready} onClick=${save}>${label}</${Btn}>`}</div>`;
  return html`<${Modal} wide title="숙제 내기" onClose=${onClose} footer=${footer}>
    ${res && html`<div class="asg-res" role="alert">
      ${res.ok.length > 0 && html`<div class="notice"><${Icon} name="check" /><div><b>나갔어요:</b> ${res.ok.join(', ')}. 학생 앱에 나타나요. 다시 보내지 않아요.</div></div>`}
      ${(res.skip || []).length > 0 && html`<div class="notice"><${Icon} name="info" /><div>${res.skip.join('. ')}.</div></div>`}
      ${res.bad.length > 0 && html`<div class="notice rose"><${Icon} name="alert" /><div><b>못 나갔어요:</b> ${res.bad.map(([w, m], i) => html`${i ? ', ' : ''}${w} <span class="faint">(${m})</span>`)}. 고른 것은 그대로 있어요. 아래 단추를 다시 누르면 이것만 나가요.</div></div>`}
      ${res.unsure.length > 0 && html`<div class="notice amber"><${Icon} name="info" /><div><b>나갔는지 확인하지 못했어요:</b> ${res.unsure.map(([w, m], i) => html`${i ? ', ' : ''}${w} <span class="faint">(${m})</span>`)}. 두 번 나가지 않게 고른 것에서 뺐어요. <a href=${`#/classes/${pick[0]}/grammar`} target="_blank" rel="noopener">반 → 문법</a>에서 나갔는지 보고, 안 나갔으면 문법 탭에서 다시 골라 주세요.</div></div>`}
    </div>`}
    <ol class="asg-steps" aria-label="숙제 내는 차례">${STEPS.map(([n, t, s]) => html`<li class=${`${stage === n ? 'on' : ''} ${n < stage ? 'done' : ''}`}>
      <button type="button" disabled=${!canGo(n)} aria-current=${stage === n ? 'step' : undefined} onClick=${() => setStage(n)}><span class="no">${n < stage ? html`<${Icon} name="check" size="sm" />` : n}</span><span class="tx"><b>${t}</b><small>${s}</small></span></button></li>`)}</ol>
    <div class="asg-grid asg-one">
      ${stage === 1 && html`<div class="asg-col">
        <div class="field"><label>반 <span class="faint">여러 개 고를 수 있어요</span></label>
          ${grades.length > 0 && html`<div class="pick-row asg-grades" role="group" aria-label="학년으로 고르기"><span class="faint">학년으로 반 고르기</span>${grades.map((g) => html`<button type="button" class=${`pick ${gradeOn(g) ? 'on' : ''}`} aria-pressed=${gradeOn(g)} onClick=${() => toggleGrade(g)}>${g} 반 모두</button>`)}</div>`}
          ${classes === null ? html`<${Skel} h=${38} />` : classes.length ? html`<div class="pick-row">${classes.map(
            (c) => html`<button type="button" class=${`pick ${pick.includes(c.id) ? 'on' : ''}`} aria-pressed=${pick.includes(c.id)} onClick=${() => toggle(c.id)}><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span>${c.name}<small>${c.students}명</small></button>`,
          )}</div>` : html`<div class="notice"><${Icon} name="info" /><div>반이 없어요. 반 화면에서 반을 먼저 만들어 주세요.</div></div>`}</div>
        ${classes && classes.length > 0 && html`<div class="field"><label>받을 학생</label>
          <${Seg} full value=${who} onChange=${setWho} options=${WHO_OPTS} label="받을 학생" />
          ${who !== 'all' && (!pick.length ? html`<div class="hint">반을 먼저 고르면 그 반 학생이 나와요</div>`
            : studs === null ? html`<${Skel} h=${38} />`
            : who === 'school' ? html`<${SchoolPick} groups=${groupsOf()} sel=${schs} setSel=${setSchs} />
              <div class="hint">고른 학교 학생이 모두 받아요. 나중에 그 반에 들어오는 같은 학교 학생도 받아요.${noSchool ? ' 학교를 안 적은 학생은 반 → 학생에서 학교를 적으면 학교로 묶여요.' : ''}</div>`
            : html`<${StudentPick} groups=${groupsOf()} sel=${sel} setSel=${setSel} />`)}</div>`}
      </div>`}
      ${stage === 2 && html`<div class="asg-col">
        <div class="asg-cards" role="group" aria-label="무엇을 낼까요">${KCARDS.map(([k, t, ic, d, n]) => html`<button type="button" class=${`asg-card ${kind === k ? 'on' : ''}`} aria-pressed=${kind === k} onClick=${() => setKind(k)}>
          <span class="ic"><${Icon} name=${ic} /></span><span class="tx"><b>${t}${n ? html`<span class="num">${n}</span>` : null}</b><small>${d}</small></span></button>`)}</div>
        ${basket.length > 0 && html`<div class="asg-basket"><div class="asg-basket-h">담은 숙제 <b>${basket.length}</b>개 <span class="faint">종류를 섞어 담아도 돼요</span></div>
          <ul>${basket.map((it) => html`<li key=${`${it.k}-${it.id}`}><span class="asg-pv-k">${it.k}</span><span class="t">${it.t}${it.sub && html`<span class="asg-sub">${it.sub}</span>`}</span><button type="button" class="btn ghost icon sm" aria-label=${`${it.t} 빼기`} onClick=${it.rm}><${Icon} name="x" size="sm" /></button></li>`)}</ul></div>`}
        ${kind === 'lec' && html`<div class="field"><label>강의 <span class="faint">여러 개 고를 수 있어요</span></label>
          ${lectures === null ? html`<${Skel} h=${220} />` : lectures.length ? html`
            ${homeLeft > 0 && html`<button type="button" class="btn soft sm asg-quick" onClick=${() => setLecs([...new Set([...lecs, ...home[1].map((l) => l.id)])])}><${Icon} name="plus" size="sm" />${home[0]} ${home[1].length}개 모두 고르기</button>`}
            <${LecturePick} lectures=${lectures} sel=${lecs} setSel=${setLecs} focus=${first[0]} prefer=${prefer} />`
            : html`<div class="notice"><${Icon} name="info" /><div>완성된 강의가 없어요.</div></div>`}</div>`}
        ${kind === 'gr' && html`<div class="field"><label>아이비 그래머 문법 숙제</label>
          ${grSets === null ? html`<${Skel} h=${160} />` : grSets === false ? html`<${LoadFail} what="만든 문법 문제지" retry=${loadGr} />` : html`
            <${Seg} full value=${grMode1} onChange=${setGrMode} label="문법 숙제 고르기" options=${[['quick', `개념으로 바로 만들기${grqReady ? ` (${grq.concepts.length})` : ''}`], ['sets', `만든 문제지${grSets.length ? ` ${grSets.length}개` : ''}${grSel.length ? `, ${grSel.length}개 고름` : ''}`]]} />
            ${grMode1 === 'quick' ? html`<${GrQuickBox} spec=${grq} setSpec=${setGrq} />`
              : grSets.length ? html`<${GrSetPick} sets=${grSets} sel=${grSel} setSel=${setGrSel} />`
              : html`<div class="notice"><${Icon} name="info" /><div>아직 만든 문법 문제지가 없어요. '개념으로 바로 만들기'에서 개념만 고르면 문제지를 만들어 같이 내요. 문제를 하나씩 골라 만들려면 <a href="#/grammar" onClick=${onClose}>강의 → 문법</a>에서 담아 만들어요.</div></div>`}
            <div class="hint">학생 앱에서 풀고 내면 바로 채점돼요. 결과는 반 → 문법에서 봐요.${perDue ? ' 문법 숙제는 위 마감을 따라요.' : ''}</div>`}</div>`}
        ${kind === 'listen' && html`<div class="field"><label>아이비 리스닝 듣기 <span class="faint">여러 개 고를 수 있어요</span></label>
          ${lsTests === null ? html`<${Skel} h=${220} />` : lsTests === false ? html`<${LoadFail} what="듣기 목록" retry=${loadLs} />` : lsTests.length ? html`<${ListenPick} tests=${lsTests} sel=${lsSel} setSel=${setLsSel} />
            <label class="wt-all" style="margin-top:8px"><input type="checkbox" checked=${lsDict} onChange=${(e) => setLsDict(e.target.checked)} />틀린 문항은 다시 듣고 받아쓰기까지 해야 끝나요</label>
            <div class="hint">학생 앱 듣기 탭 맨 위에 나와요. 처음 낸 점수가 반 → 듣기에 보여요.${lsDict ? ' 처음에 틀린 문항의 대본을 받아쓰기(빈칸 채우기도 돼요)로 80% 이상 맞혀야 숙제가 끝나요. 이미 낸 회차를 다시 골라 내면 그 회차에도 받아쓰기가 붙어요.' : ''}</div>`
          : html`<div class="notice"><${Icon} name="info" /><div>풀 수 있는 듣기가 아직 없어요.</div></div>`}</div>`}
        ${kind === 'voca' && html`<div class="field"><label>아이비 보카마스터 단어 시험</label>
          <${VocaAsgBox} cids=${pick} spec=${vc} setSpec=${setVc} names=${Object.fromEntries((classes || []).map((c) => [c.id, c.name]))} /></div>`}
      </div>`}
      ${stage === 3 && html`<div class="asg-col">
        <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />
        ${lecs.length > 1 && html`<label class="wt-all per-due-on"><input type="checkbox" checked=${perDue} onChange=${(e) => setPerDue(e.target.checked)} />강의마다 마감 따로 정하기</label>
          ${perDue && html`<${PerLectureDue} lectures=${lectures || []} ids=${lecs} dues=${dues} setDues=${setDues} base=${noDue ? '' : due} />`}`}
        ${(grN0 > 0 || lsSel.length > 0 || vcReady) && html`<div class="field asg-master"><label class="wt-all"><input type="checkbox" checked=${masterOn} onChange=${(e) => setMasterOn(e.target.checked)} />부족하면 숙달될 때까지 다시 풀기</label>
          ${masterOn && html`<${Seg} value=${master} onChange=${setMaster} label="숙달 기준" options=${[[70, '70점'], [80, '80점'], [90, '90점'], [100, '100점']]} />
          <div class="hint">${[grN0 ? '문법: 기준 아래면 틀린 문제와 그 개념의 새 문제로 다시 풀기를 그 학생에게 저절로 내요(3회차까지)' : '', lsSel.length ? '듣기: 기준 점수 이상이 될 때까지 다시 풀어요(3번까지)' : '', vcReady ? '단어: 기준 점수 이상이 될 때까지 다시 시험을 봐요' : ''].filter(Boolean).join('. ')}.</div>`}</div>`}
        <${Field} label="학생에게 남길 말 (선택)"><input value=${note} onInput=${(e) => setNote(e.target.value)} placeholder="예: 연습지까지 풀어 오세요" /></${Field}>
        <div class="field"><label>학생에게는 이렇게 보여요 <span class="faint">학생 앱 홈의 숙제 목록</span></label>${preview}</div>
      </div>`}
    </div>
  </${Modal}>`;
}

// 강의 묶음 이름: 모의고사는 시험 이름, 나머지는 출처에서 끝의 번호를 뗀 이름
// ('공통영어2 능률(민) 4과 본문 (1/4)' → '공통영어2 능률(민) 4과 본문', '2023년 12월 고1 29번' → '2023년 고1 12월 모의고사')
function stemOf(l) {
  const m = mockOf(l);
  if (m && m.year && m.month) return examName(m);
  return String(l.source || '')
    .replace(/\s*\(\s*\d+\s*\/\s*\d+\s*\)\s*$/, '')
    .replace(/\s*\d{1,2}\s*(?:[~∼〜\-–]\s*\d{1,2}\s*)?번\s*$/, '')
    .replace(/[\s,:\-–]+$/, '')
    .trim();
}

// 과제 내기 창의 강의 묶음 [이름, 강의들, 한 묶음인지, 모의고사 시험인지]: 모의고사는 학년 차례(고른 반의 학년 먼저)로,
// 학년 안에서는 최근 시험 먼저, 시험 안에서는 문항 번호 차례 (11/10). 나머지는 자료실마다 (교과서, 부교재, 그 밖의 강의는 학년마다).
// 같은 묶음(같은 과, 같은 시험) 강의가 둘 이상이면 따로 묶어 한 번에 골라요
const examSort = (prefer) => (a, b) =>
  (prefer.includes(a.grade) ? 0 : 1) - (prefer.includes(b.grade) ? 0 : 1) || (a.grade || 9) - (b.grade || 9) || (b.year || 0) - (a.year || 0) || (b.month || 0) - (a.month || 0) || (a.no || 99) - (b.no || 99);
function lectureGroups(ls, prefer = []) {
  const exams = new Map();
  for (const x of ls.filter((l) => shelfOf(l) === 'mock').map((l) => ({ l, m: mockOf(l) || {} })).sort((a, b) => examSort(prefer)(a.m, b.m))) {
    const k = examKey(x.m);
    const known = !!(x.m.year && x.m.month);
    if (!exams.has(k)) exams.set(k, [known ? examName(x.m) : '모의고사 (시험을 모르는 강의)', [], known, known]);
    exams.get(k)[1].push(x.l);
  }
  const out = [...exams.values()];
  const bySet = (title, list) => {
    const m = new Map();
    for (const l of [...list].sort(bySource)) {
      const k = stemOf(l);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(l);
    }
    const rest = [];
    for (const [k, g] of m) {
      if (k && g.length > 1) out.push([k, g, true]);
      else rest.push(...g);
    }
    out.push([title, rest, false]);
  };
  const otherLs = ls.filter((l) => shelfOf(l) === 'other');
  // 교과서 강의와 부교재 강의는 학년마다
  for (const sh of ['naesin', 'sub']) {
    const shLs = ls.filter((l) => shelfOf(l) === sh);
    for (const [k, t] of LEVELS) bySet(`${SHELF_NAME[sh]}, ${t}`, shLs.filter((l) => levelOf(l) === k));
    bySet(SHELF_NAME[sh], shLs.filter((l) => !levelOf(l)));
  }
  bySet('문법 강의', ls.filter((l) => shelfOf(l) === 'grammar'));
  bySet('구문 강의', ls.filter((l) => shelfOf(l) === 'syntax'));
  for (const [k, t] of LEVELS) bySet(`그 밖의 강의, ${t}`, otherLs.filter((l) => levelOf(l) === k));
  bySet('그 밖의 강의', otherLs.filter((l) => !levelOf(l)));
  return out.filter(([, g]) => g.length);
}

// 과제 내기에서 강의마다 마감 정하기: 고른 강의를 보낼 차례대로, 강의마다 날짜 (비우면 마감 없음).
// 아직 안 정한 강의는 위 마감을 따라요. '모두 이 날짜로'로 한꺼번에 바꿔요
function PerLectureDue({ lectures, ids, dues, setDues, base }) {
  const order = lectureGroups(lectures).flatMap(([, g]) => g.map((l) => l.id));
  const list = [...ids].sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9)).map((id) => lectures.find((l) => l.id === id)).filter(Boolean);
  const val = (id) => (id in dues ? dues[id] : base);
  const [all, setAll] = useState(base || daysLater(7));
  // 모의고사 강의는 '21번 제목', 나머지는 제목 (출처가 길어 잘리면 번호가 안 보여서)
  const name = (l) => {
    const m = shelfOf(l) === 'mock' ? mockOf(l) : null;
    return m && m.no ? `${noText(m)} ${lecSub(l)}`.trim() : lecSub(l) || lecMain(l);
  };
  return html`<div class="per-due">
    <div class="per-due-all"><span>모두 이 날짜로</span><input type="date" class="input sm" value=${all} onInput=${(e) => setAll(e.target.value)} aria-label="모든 강의 마감일" />
      <button type="button" class="btn soft sm" disabled=${!all} onClick=${() => setDues(Object.fromEntries(list.map((l) => [l.id, all])))}>모두 바꾸기</button>
      <button type="button" class="btn link" onClick=${() => setDues(Object.fromEntries(list.map((l) => [l.id, ''])))}>모두 마감 없음</button></div>
    <ul class="per-due-list">${list.map((l) => html`<li><span class="ellipsis" title=${name(l)}>${name(l)}</span>
      <input type="date" class="input sm" value=${val(l.id)} onInput=${(e) => setDues({ ...dues, [l.id]: e.target.value })} aria-label=${`${name(l)} 마감일`} />
      ${val(l.id) ? html`<button type="button" class="btn link" onClick=${() => setDues({ ...dues, [l.id]: '' })}>마감 없음</button>` : html`<span class="faint">마감 없음</span>`}</li>`)}</ul>
  </div>`;
}

// 강의 여러 개 고르기 (11/10 다시 짬): 찾기(찾은 강의 모두 고르기), 묶음 머리의 체크로 시험 하나나 교과서 한 과를 한꺼번에,
// 모의고사 시험은 문항 번호 칸을 눌러 골라요 (번호를 적지 않아요). 점은 이미 과제로 낸 적 있는 강의
function LecturePick({ lectures, sel, setSel, focus, prefer = [] }) {
  const [q, setQ] = useState('');
  const box = useRef(null);
  const list = q.trim() ? lectures.filter((l) => matches(lecFind(l), q)) : lectures;
  const groups = lectureGroups(list, prefer);
  const flip = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const setAll = (g, on) => setSel(on ? [...new Set([...sel, ...g.map((l) => l.id)])] : sel.filter((id) => !g.some((l) => l.id === id)));
  const found = q.trim() ? list.filter((l) => !sel.includes(l.id)).length : 0;
  // 강의 화면에서 열면 그 강의가 보이게 목록을 내려 둬요
  useEffect(() => {
    const el = focus && box.current && box.current.querySelector(`[data-lid="${focus}"]`);
    const g = el && el.closest('.lp-g');
    if (g) box.current.scrollTop = Math.max(0, g.offsetTop - 8);
  }, []);
  const anyExam = groups.some((x) => x[3]);
  const anyDone = list.some((l) => l.assigned_classes);
  return html`<div class="lec-pick">
    <div class="row" style="gap:10px"><div class="search-in" style="flex:1"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="제목, 출처로 찾기" aria-label="강의 찾기" /></div>
      ${sel.length > 0 && html`<span class="lp-n num">${sel.length}개 고름</span><button type="button" class="btn link" onClick=${() => setSel([])}>모두 빼기</button>`}</div>
    ${found > 1 && html`<button type="button" class="btn link" style="align-self:flex-start" onClick=${() => setAll(list, true)}>찾은 강의 ${found}개 모두 고르기</button>`}
    <div class="lp-list" ref=${box}>${groups.length ? groups.map(([t, g, set, exam]) => {
      const n = g.filter((l) => sel.includes(l.id)).length;
      const all = n === g.length;
      return html`<div class=${`lp-g ${set ? 'set' : ''} ${exam ? 'exam' : ''}`}>
        <label class="lp-h"><input type="checkbox" checked=${all} indeterminate=${n > 0 && !all} onChange=${() => setAll(g, !all)} />
          <span class="ellipsis">${t}</span><span class="faint num">${n ? `${n}/${g.length}` : g.length}</span></label>
        ${exam ? html`<div class="lp-nums">${g.map((l) => {
          const m = mockOf(l) || {};
          const on = sel.includes(l.id);
          const lab = noText(m) || lecMain(l);
          return html`<label class=${`lp-num ${on ? 'on' : ''}`} data-lid=${l.id} title=${`${lab} ${lecSub(l) || ''}${l.assigned_classes ? `, ${l.assigned_classes}개 반에 숙제로 냈어요` : ''}`.trim()}>
            <input type="checkbox" checked=${on} onChange=${() => flip(l.id)} aria-label=${`${t} ${lab}`} /><span>${lab}</span>${l.assigned_classes ? html`<i class="lp-dot"></i>` : null}</label>`;
        })}</div>`
          : g.map((l) => html`<label class=${`lp-row ${sel.includes(l.id) ? 'on' : ''}`} data-lid=${l.id}><input type="checkbox" checked=${sel.includes(l.id)} onChange=${() => flip(l.id)} />
            <span class="lp-tx"><span class="lp-t">${lecMain(l)}</span>${lecSub(l) && html`<span class="lp-src">${lecSub(l)}</span>`}</span>
            ${l.assigned_classes ? html`<span class="lp-m" title="이 강의를 숙제로 낸 반 수">${l.assigned_classes}개 반 숙제</span>` : null}</label>`)}</div>`;
    }) : html`<div class="hint" style="padding:12px">찾는 강의가 없어요</div>`}</div>
    ${anyExam && anyDone && html`<div class="lp-legend"><i class="lp-dot"></i>번호의 점은 숙제로 낸 적 있는 강의예요. 시험 이름의 체크는 그 시험을 모두 골라요.</div>`}
  </div>`;
}

// 과제 내기 창의 아이비 그래머 문제지 고르기 (강의 → 문법 → 만든 문제지)
function GrSetPick({ sets, sel, setSel }) {
  const [q, setQ] = useState('');
  const list = q.trim() ? sets.filter((x) => matches(x.title, q)) : sets;
  const flip = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return html`<div class="lec-pick">
    ${sets.length > 6 && html`<div class="search-in"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="문제지 이름으로 찾기" aria-label="문법 문제지 찾기" /></div>`}
    <div class="lp-list lp-short">${list.length ? list.map((x) => html`<label class=${`lp-row ${sel.includes(x.id) ? 'on' : ''}`}><input type="checkbox" checked=${sel.includes(x.id)} onChange=${() => flip(x.id)} />
      <span class="lp-tx"><span class="lp-t">${x.title}</span><span class="lp-src">${x.n}문항, ${fmtDate(x.updated_at)}</span></span></label>`) : html`<div class="hint" style="padding:12px">찾는 문제지가 없어요</div>`}</div>
  </div>`;
}

// 과제에서 받을 학생 고르기: 반마다, 학교가 여럿이면 학교마다 학생 이름 단추 (누르면 고르고, 다시 누르면 빼요)
function StudentPick({ groups, sel, setSel }) {
  const flip = (id) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const setAll = (list, on) => {
    const n = new Set(sel);
    for (const s of list) on ? n.add(s.id) : n.delete(s.id);
    setSel(n);
  };
  const names = (list) => html`<div class="pick-row">${list.map((s) => html`<button type="button" class=${`pick ${sel.has(s.id) ? 'on' : ''}`} aria-pressed=${sel.has(s.id)} onClick=${() => flip(s.id)}>${s.name}</button>`)}</div>`;
  return html`<div class="stu-pick">${groups.map(([c, list]) => {
    const n = list.filter((s) => sel.has(s.id)).length;
    const gs = schoolGroups(list);
    return html`<div class="sp-g">
      <div class="sp-h"><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span><b>${c.name}</b><span class="faint num">${n}/${list.length}명</span><span class="spacer"></span>
        ${list.length > 0 && html`<button type="button" class="btn link" onClick=${() => setAll(list, n < list.length)}>${n < list.length ? '모두 고르기' : '모두 빼기'}</button>`}</div>
      ${!list.length ? html`<div class="hint">이 반에 학생이 없어요</div>`
        : gs.length > 1 ? gs.map(([k, ss]) => {
          const m = ss.filter((s) => sel.has(s.id)).length;
          return html`<div class="sp-s"><div class="sp-sh"><span>${k || '학교 안 적음'}</span><span class="faint num">${m}/${ss.length}</span>
              <button type="button" class="btn link" onClick=${() => setAll(ss, m < ss.length)}>${m < ss.length ? '모두 고르기' : '모두 빼기'}</button></div>${names(ss)}</div>`;
        })
        : names(list)}</div>`;
  })}</div>`;
}

// 학교별로 내기: 반마다 학교 단추 (누르면 그 반의 그 학교 학생 모두). sel 은 '반 번호|학교'
function SchoolPick({ groups, sel, setSel }) {
  const flip = (id) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  return html`<div class="stu-pick">${groups.map(([c, list]) => {
    const gs = schoolGroups(list);
    const got = gs.filter(([k]) => sel.has(`${c.id}|${k}`)).flatMap(([, ss]) => ss);
    return html`<div class="sp-g">
      <div class="sp-h"><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span><b>${c.name}</b><span class="faint num">${got.length}/${list.length}명</span></div>
      ${gs.length ? html`<div class="pick-row">${gs.map(([k, ss]) => {
        const id = `${c.id}|${k}`;
        return html`<button type="button" class=${`pick ${sel.has(id) ? 'on' : ''}`} aria-pressed=${sel.has(id)} title=${ss.map((s) => s.name).join(', ')} onClick=${() => flip(id)}>${k || '학교 안 적음'}<small>${ss.length}명</small></button>`;
      })}</div>${got.length > 0 && html`<div class="sp-names">${got.map((s) => s.name).join(', ')}</div>`}`
        : html`<div class="hint">이 반에 학생이 없어요</div>`}</div>`;
  })}</div>`;
}

// 과제 고치기: 마감, 남길 말, 받는 학생 (반 전체, 학교별, 고른 학생만)
function DueModal({ a, onClose, onDone }) {
  const [due, setDue] = useState(a.due_at ? ymd(new Date(a.due_at * 1000)) : daysLater(7));
  const [noDue, setNoDue] = useState(!a.due_at);
  const [note, setNote] = useState(a.note || '');
  const aSch = schoolsOfA(a);
  const [who, setWho] = useState(aSch ? 'school' : a.only ? 'some' : 'all');
  const [sel, setSel] = useState(() => new Set(a.only || []));
  const [schs, setSchs] = useState(() => new Set((aSch || []).map((k) => `${a.class_id}|${k}`)));
  const [busy, setBusy] = useState(false);
  const stu = useAsync(() => (who !== 'all' ? api(`/api/admin/students?class_id=${a.class_id}`) : Promise.resolve(null)), [who]);
  const list = (stu.data && stu.data.students) || [];
  const gs = schoolGroups(list).filter(([k]) => schs.has(`${a.class_id}|${k}`));
  const picked = who === 'school' ? gs.flatMap(([, ss]) => ss.map((s) => s.id)) : list.filter((s) => sel.has(s.id)).map((s) => s.id);
  const keys = who === 'school' ? gs.map(([k]) => k).filter(Boolean) : [];
  const same = (x, y) => x.length === y.length && x.every((v) => y.includes(v));
  const sameWho = who === 'all' ? !a.only : who === 'school' ? !!aSch && same(keys, aSch) : !!a.only && !aSch && same(picked, a.only);
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/assignments/${a.id}`, { method: 'PUT', body: { due_at: noDue || !due ? null : endOfDay(due), note, ...(sameWho ? {} : { students: who === 'all' ? null : picked, ...(who === 'school' ? { schools: keys } : {}) }) } });
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const cls = { id: a.class_id, name: a.class_name, color: a.class_color };
  return html`<${Modal} title="숙제 고치기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} disabled=${who !== 'all' && !picked.length} onClick=${save}>저장</${Btn}>`}>
    <div class="stack"><div class="muted">「${lecMain(a)}」, ${a.class_name}</div>
      <div class="field"><label>받을 학생</label>
        <${Seg} full value=${who} onChange=${setWho} options=${WHO_OPTS} label="받을 학생" />
        ${who !== 'all' && (stu.loading && !stu.data ? html`<${Skel} h=${38} />`
          : who === 'school' ? html`<${SchoolPick} groups=${[[cls, list]]} sel=${schs} setSel=${setSchs} /><div class="hint">나중에 이 반에 들어오는 같은 학교 학생도 받아요.</div>`
          : html`<${StudentPick} groups=${[[cls, list]]} sel=${sel} setSel=${setSel} />`)}
        ${who !== 'all' && !a.only && html`<div class="hint">받지 않는 학생 앱에서는 이 숙제가 사라져요. 본 기록과 점수는 남아요.</div>`}</div>
      <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />
      <${Field} label="학생에게 남길 말"><input value=${note} onInput=${(e) => setNote(e.target.value)} /></${Field}></div></${Modal}>`;
}

// ================================================================ 강의 하나
const TASK_NAME = { transcribe: '자막', summarize: 'AI 요약', quiz: '확인 문제' };

function EditCard({ lec, tasks, reload }) {
  // 여기서는 자막과 요약 작업만 (확인 문제와 문제 은행 작업은 그 칸에서 따로 보여 줘요)
  const mine = tasks.filter((x) => x.kind === 'transcribe' || x.kind === 'summarize');
  const run = mine.find((x) => x.status === 'queued' || x.status === 'running');
  const failed = mine.find((x) => x.status === 'failed');
  const e = lec.edit || {};
  const items = [
    ['captions', '자막', lec.has_subtitle ? '있어요' : lec.tool !== 'manual' ? '영상에 있어요' : '없어요', lec.has_subtitle || lec.tool !== 'manual'],
    ['sparkles', 'AI 요약', lec.has_summary ? '있어요' : '없어요', lec.has_summary],
    ['flag', '목차', (e.chapters || []).length ? `${e.chapters.length}개` : '없어요', (e.chapters || []).length > 0],
    ['scissors', '잘라낸 곳', (e.cuts || []).length ? `${e.cuts.length}곳` : '없어요', (e.cuts || []).length > 0],
    ['penLine', '영상 위 그림', (e.strokes || []).length ? `${e.strokes.length}개` : '없어요', (e.strokes || []).length > 0],
  ];
  if (lec.name_slots) items.push(['audioLines', '이름 부르기', `${lec.name_slots}곳`, true]);
  return html`<section class="panel"><div class="panel-h"><h2>편집과 학습 도구</h2><span class="spacer"></span><${Btn} size="sm" icon="scissors" onClick=${() => go(`/edit/${lec.id}`)}>편집하기</${Btn}></div>
    <div class="panel-b stack">
      <div class="tool-grid">${items.map(([ic, k, v, on]) => html`<div class=${`tool-i ${on ? 'on' : ''}`}><${Icon} name=${ic} size="sm" /><span>${k}</span><b>${v}</b></div>`)}</div>
      ${run && html`<div class="task-run"><div class="row between" style="font-size:13.5px"><b>${TASK_NAME[run.kind] || run.kind}: ${run.status === 'queued' ? queuedText(run, '차례를 기다리는 중') : run.progress_msg || '만드는 중'}</b><span class="num muted">${run.progress || 0}%</span></div><div class="hl-track"><i style=${`width:${run.progress || 0}%`}></i></div>
        ${run.status === 'running' && html`<${StuckNote} quiet=${run.quiet} onRestart=${() => restartTask(run.id, reload)} />`}</div>`}
      ${!run && failed && html`<div class="notice rose"><${Icon} name="alert" /><div style="font-size:13.5px">${TASK_NAME[failed.kind] || failed.kind}을 만들지 못했어요: ${failed.error || ''}</div></div>`}
    </div></section>`;
}

// 학습지 인쇄: 강의 대본의 문장과 단어로 단어 시험, 해석 시험, 영작 노트를 하나씩 따로 인쇄해요 (note.html)
function NotesCard({ lec }) {
  const sc = lec.script || {};
  const sents = (sc.sentences || []).filter((x) => x && x.en);
  if (!sents.length) return null;
  const words = new Set([...(sc.words || []), ...(sc.vocab || [])].filter((w) => w && w.en && w.ko).map((w) => String(w.en).toLowerCase())).size;
  const rows = [
    ['voc', 'listOrdered', '단어 시험 노트', words ? `단어와 숙어 ${words}개로 뜻 쓰기, 영어 쓰기` : '이 대본에는 단어 목록이 없어요', words > 0],
    ['tr', 'bookOpen', '해석 시험 노트', `문장 ${sents.length}개를 우리말로 해석해요`, true],
    ['comp', 'penLine', '영작 노트', '우리말을 보고 영어 문장을 써요', true],
    ['board', 'pencil', '필기용 강의노트', '판서를 따라 적는 빈 노트예요. 학생도 강의 화면에서 열어요', true],
  ];
  return html`<section class="panel"><div class="panel-h"><h2>학습지 인쇄</h2></div>
    <ul class="rows">${rows.map(([k, ic, t, sub, on]) => html`<li class="row">
      <span class="mat-ic"><${Icon} name=${ic} size="sm" /></span>
      <div style="flex:1;min-width:0"><b>${t}</b><div class="faint" style="font-size:12.5px">${sub}</div></div>
      ${on && html`<a class="btn ghost sm" href=${`/note.html#${lec.id}/${k}`} target="_blank" rel="noopener"><${Icon} name="printer" size="sm" />열기</a>`}</li>`)}</ul>
  </section>`;
}

// 강의 화면의 끊어 읽기 연습 칸 (0031): 학생이 강의를 다 본 뒤 문장을 덩어리로 끊어 뜻을 맞춘 기록.
// c: {n 문장 수, students [{name, class_name, runs, total, first_clean, clean, at}], sents [{n, en, tried, missed}]}
function ChunkCard({ c }) {
  const [all, setAll] = useState(false);
  const hard = c.sents.filter((x) => x.tried >= 1 && x.missed > 0).sort((a, b) => b.missed / b.tried - a.missed / a.tried || b.missed - a.missed).slice(0, 3);
  const list = all ? c.students : c.students.slice(0, 8);
  return html`<section class="panel"><div class="panel-h"><h2>끊어 읽기 연습</h2><span class="count">${c.n}문장</span></div>
    <div class="panel-b stack">
      <p class="muted" style="margin:0;font-size:14px">학생이 강의를 다 보면 이 지문의 문장을 끊어 읽기 덩어리로 나눠 덩어리마다 뜻을 맞춰요. 강의 화면과 학생 홈의 복습 칸에 떠요. 숙제는 아니에요.</p>
      ${c.students.length === 0 ? html`<p class="faint" style="margin:0;font-size:13.5px">아직 연습한 학생이 없어요.</p>` : html`
        ${hard.length > 0 && html`<div><div class="label" style="margin-bottom:6px">처음에 많이 틀린 문장</div>
          <ul class="rows qk-rows">${hard.map((x) => html`<li class="row" style="align-items:flex-start"><div style="flex:1;min-width:0;font-family:var(--serif);font-size:14px;line-height:1.5">${x.en}</div>
            <span class="faint num" style="font-size:12.5px;white-space:nowrap">${x.tried}명 가운데 ${x.missed}명</span></li>`)}</ul></div>`}
        <div><div class="label" style="margin-bottom:6px">연습한 학생 ${c.students.length}명</div>
          <ul class="rows qk-rows">${list.map((s) => html`<li class="row">
            <div style="flex:1;min-width:0"><b>${s.name}</b> <span class="faint" style="font-size:12.5px">${s.class_name || ''}</span></div>
            ${s.total > 0 && html`<span class="faint num" style="font-size:12.5px" title="연습한 횟수와 지금까지 한 번이라도 한 번에 맞힌 문장 수">${s.runs}번, 지금 ${s.clean}/${s.total}</span>`}
            ${s.cz && html`<span class="faint num" style="font-size:12.5px" title="본문 빈칸 쓰기: 처음 풀 때 빈칸을 다 맞힌 문장 수">빈칸 처음 ${s.cz.first_clean}/${s.cz.total}</span>`}
            ${s.ord && html`<span class="faint num" style="font-size:12.5px" title="영작 배열: 처음 풀 때 한 번에 맞게 놓은 문장 수">배열 처음 ${s.ord.first_clean}/${s.ord.total}</span>`}
            <b class="num qk-sc" title="처음 풀 때 한 번에 맞힌 문장 수">${s.total ? `처음 ${s.first_clean}/${s.total}` : '뜻 맞추기 안 함'}</b></li>`)}</ul>
          ${c.students.length > 8 && html`<button class="sec-link" style="margin-top:6px" onClick=${() => setAll(!all)}>${all ? '접기' : `${c.students.length}명 모두 보기`}</button>`}</div>
        <p class="faint" style="margin:0;font-size:12.5px">'처음'은 처음 풀 때 한 번에 맞힌 문장 수예요. 찍어서는 올릴 수 없는 수라서 처음부터 얼마나 알았는지를 보여 줘요. '지금'은 연습해서 익힌 것까지 센 수예요.</p>`}
    </div>
  </section>`;
}

// 아이비 그래머 자료 미리 받기 (11/11 원장님 '최대한 빨리 뜨게'): 문법 자료(문항 3만여 개, 받을 때 2.7MB쯤)는 처음 받을 때 몇 초가 걸려요.
// 선생님 화면을 열고 잠깐 뒤에 조용히 받아 두면, 아이비 그래머를 누를 때는 이 기기에 이미 있어서 바로 떠요.
// 주소가 내용 이름표(h)라 한 번 받으면 다시 받지 않아요. 화면 코드(grammar/admin.js)도 같이 불러 둬요
let grWarm = false;
export function warmGrammar() {
  if (grWarm) return;
  grWarm = true;
  setTimeout(async () => {
    try {
      if (navigator.connection && navigator.connection.saveData) return;
      import('./grammar/admin.js').catch(() => {});
      const d = await api('/api/admin/gr');
      if (!d || !d.state) return;
      try {
        localStorage.setItem('ivy.gr.info', JSON.stringify(d));
      } catch {
        /* 못 적어도 괜찮아요 */
      }
      const f = d.state.files;
      for (const n of ['cat', 'cards', 'q']) if (f[n]) await fetch(`/api/admin/gr/d/${n}?h=${f[n].h}`, { credentials: 'same-origin' }).then((r) => r.arrayBuffer()).catch(() => {});
    } catch {
      /* 미리 받기는 실패해도 괜찮아요 */
    }
  }, 2500);
}

function LectureDetail({ id, info }) {
  const { data, loading, reload } = useAsync(() => api(`/api/admin/lectures/${id}`), [id]);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState('');
  const [files, setFiles] = useState({ video: null, note: null, practice: null });
  const [upPct, setUpPct] = useState(0);
  const [showPassage, setShowPassage] = useState(false);
  const [replace, setReplace] = useState(false);
  // 문법 자료는 강의를 만들 때 저장한 글이라 그 뒤 교재를 고치면 예전 글이 남아요. 기본은 '강의 만들 때 저장한 자료'(대본 다시 만들기 입력)를 보이고, 교재가 바뀌었으면 알려 주고 '지금 교재'로 바꿔 볼 수 있게 해요. 저장 자료는 그대로 둬요 (11/24 113강 확인, GPT 검수: 자동 대체로 불일치를 숨기지 않기)
  const grCid = data && data.lecture && data.lecture.options && data.lecture.options.kind === 'gr_concept' ? data.lecture.options.gr_cid || '' : '';
  const [bookText, setBookText] = useState('');
  const [useBook, setUseBook] = useState(false);
  useEffect(() => {
    setBookText(''); setUseBook(false);
    if (!grCid) return undefined;
    let live = true;
    Promise.all([import('./grammar/lessons.js'), import('./grammar/lessons_extra.js')]).then(([m, x]) => { if (live) setBookText(String((m.LESSON_TEXT && m.LESSON_TEXT[grCid]) || (x.LESSON_TEXT_EXTRA && x.LESSON_TEXT_EXTRA[grCid]) || '').trim()); }).catch(() => {});
    return () => { live = false; };
  }, [grCid]);
  useEvent('ivy:assigned', () => reload(true));
  const lec = data && data.lecture;
  // 아이비 그래머 강의면 교재의 어느 강인지 (11/28: 강의 ↔ 교재 ↔ 문제 잇기)
  const grL = lec && (shelfOf(lec) === 'grammar' || (lec.options && lec.options.kind === 'gr_concept')) ? lessonForLecture(lec) : null;
  const taskBusy = !!(data && data.tasks && data.tasks.some((x) => x.status === 'queued' || x.status === 'running'));
  useEffect(() => {
    if (!lec || (!WORKING.includes(lec.status) && !taskBusy)) return;
    const t = setInterval(() => reload(true), 4000);
    return () => clearInterval(t);
  }, [lec && lec.status, taskBusy]);
  if (loading && !data) return html`<div class="page"><${Skel} h=${30} w="50%" mb=${20} /><div class="detail"><${Skel} h=${380} /><${Skel} h=${220} /></div></div>`;
  if (!lec) return html`<div class="page"><${Empty} title="강의를 찾을 수 없어요" action=${html`<${Btn} onClick=${() => go('/lectures')}>강의 목록으로</${Btn}>`} /></div>`;
  const act = async (action, msg) => {
    setBusy(action);
    try {
      await api(`/api/admin/lectures/${lec.id}/${action}`, { method: 'POST', body: {} });
      toast(msg);
      emit('ivy:changed');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const del = async () => {
    if (!(await confirmBox({ title: '강의를 지울까요?', body: '영상, PDF, 숙제, 학생 시청 기록이 모두 지워지고 되돌릴 수 없어요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/lectures/${lec.id}`, { method: 'DELETE' });
      toast('지웠어요');
      emit('ivy:changed');
      go('/lectures');
    } catch (e) {
      toastErr(e);
    }
  };
  const uploadManual = async () => {
    setBusy('upload');
    try {
      let dur = null;
      if (files.video) {
        dur = await videoDuration(files.video);
        await uploadFile(files.video, lec.id, 'video', (p) => setUpPct(p), { duration: dur });
        const thumb = lec.tool === 'manual' ? await videoThumb(files.video) : null;
        if (thumb) await uploadFile(thumb, lec.id, 'thumb').catch(() => {});
      }
      if (files.note) await uploadFile(files.note, lec.id, 'note');
      if (files.practice) await uploadFile(files.practice, lec.id, 'practice');
      if (lec.status === 'manual') await api(`/api/admin/lectures/${lec.id}/finish`, { method: 'POST', body: { duration: dur } });
      toast('올렸어요');
      setFiles({ video: null, note: null, practice: null });
      setReplace(false);
      setUpPct(0);
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const stIdx = { queued: 0, scripting: 0, review: 1, render_queued: 2, rendering: 2, done: 4, failed: -1 }[lec.status];
  const tl = [['대본과 판서', 'pencil'], ['검수', 'eye'], ['영상 만들기', 'video'], ['완성', 'checkCircle']];
  const generated = lec.tool !== 'manual' && lec.status !== 'manual';
  const showUpload = lec.status === 'manual' || (lec.tool === 'manual' && replace);
  const f = data.files || {};
  const done = lec.status === 'done';
  const academy = info.academy_name;
  const meta = [kindLabel(lec), !kindLabel(lec) && (shelfOf(lec) === 'grammar' || shelfOf(lec) === 'syntax') && SHELF_NAME[shelfOf(lec)], LEVEL_NAME[levelOf(lec)], !lec.source && '출처 없음', lec.creator ? `${fmtDate(lec.created_at)}에 만듦, ${madeBy(lec)}` : `${fmtDate(lec.created_at)}에 만듦`, lec.done_at && fmtDate(lec.done_at) !== fmtDate(lec.created_at) && `${fmtDate(lec.done_at)} 완성`].filter(Boolean).join(', '); // 목록은 완성한 날, 여기는 만든 날이라 날이 다르면 둘 다 (GPT 실화면 지적)
  return html`<div class="page">
    <button class="crumb" onClick=${() => go('/lectures')}><${Icon} name="chevronLeft" size="sm" />강의</button>
    <div class="lec-head">
      <div style="min-width:0;flex:1"><div class="row wrap" style="gap:10px"><h1><${LecTitle} l=${lec} /></h1>
        <button class="btn ghost icon sm" title="제목, 출처 고치기" aria-label="제목, 출처 고치기" onClick=${() => setEdit(true)}><${Icon} name="pencil" size="sm" /></button><${StatusChip} status=${lec.status} /></div>${lecSub(lec) && html`<div class="lec-title">${lecSub(lec)}</div>`}<div class="sub">${meta}</div></div>
      <div class="actions">
        <${Btn} size="sm" icon="pencil" onClick=${() => setEdit(true)}>제목, 출처 고치기</${Btn}>
        ${done && lec.has_video && html`<${Btn} size="sm" icon="scissors" onClick=${() => go(`/edit/${lec.id}`)}>편집</${Btn}>`}
        ${done && html`<${Btn} kind="primary" size="sm" icon="send" onClick=${() => openAssign({ lectureId: lec.id })}>숙제 내기</${Btn}>`}
      </div>
    </div>
    <div class="detail">
      <div class="stack lg">
        ${generated && !done && html`<section class="pipe chalkboard">
          <div class="pipe-steps">${tl.map(([t, ic], i) => {
            const cls = lec.status === 'failed' ? '' : i < stIdx ? 'done' : i === stIdx ? 'now' : '';
            return html`<div class=${`ps ${cls}`}><div class="c">${cls === 'done' ? html`<${Icon} name="check" size="sm" />` : html`<${Icon} name=${ic} size="sm" />`}</div>${t}</div>`;
          })}</div>
          <div class="pipe-msg">
            ${madeBy(lec) && html`<div class="pipe-by"><${Icon} name="user" size="sm" />${madeBy(lec)}</div>`}
            ${WORKING.includes(lec.status) && html`<div><div class="row between" style="margin-bottom:10px"><b>${lec.progress_msg || STATUS[lec.status][0]}</b><span class="num" style="color:var(--chalk-2)">${lec.progress || 0}%</span></div><${Bar} value=${lec.progress || 0} />
              <p class="note">학원 PC의 제작 엔진이 만들고 있어요. 이 화면은 저절로 새로 고쳐져요.</p>
              ${['scripting', 'rendering'].includes(lec.status) && html`<${StuckNote} board quiet=${lec.quiet} onRestart=${() => act('restart', '다시 시작했어요. 엔진이 켜져 있으면 곧 처음부터 만들어요')} />`}</div>`}
            ${lec.status === 'review' && html`<div><b style="font-size:17px">대본과 판서가 준비됐어요</b><p class="note" style="margin-top:4px">확인하고 고칠 곳을 고친 다음 영상을 만들어 주세요.</p>
              <div class="row wrap" style="margin-top:14px"><a class="btn chalk" href=${`#/review/${lec.id}`}><${Icon} name="eye" />검수하기</a>
                <${Btn} kind="on-board" icon="video" busy=${busy === 'approve'} onClick=${() => act('approve', '영상 만들기를 요청했어요')}>바로 영상 만들기</${Btn}></div></div>`}
            ${lec.status === 'failed' && html`<div><b style="font-size:17px">만들지 못했어요</b><p class="note" style="margin-top:4px;color:var(--chalk-2)">${lec.error || '알 수 없는 문제가 생겼어요.'}</p>
              <div class="row" style="margin-top:14px"><${Btn} kind="chalk" icon="refresh" busy=${busy === 'retry'} onClick=${() => act('retry', '다시 요청했어요')}>다시 시도</${Btn}></div></div>`}
          </div></section>`}
        ${showUpload && html`<section class="panel pad stack"><div class="row"><h3 style="margin:0;font-size:16px">${lec.status === 'manual' ? '영상 올리기' : '파일 바꾸기'}</h3><span class="spacer"></span>${lec.status !== 'manual' && html`<button class="btn ghost icon sm" onClick=${() => setReplace(false)} aria-label="닫기"><${Icon} name="x" /></button>`}</div>
          <p class="muted" style="margin:0">${lec.status === 'manual' ? '영상을 올려야 완성돼요. PDF는 나중에 올려도 돼요.' : '바꿀 파일만 골라 주세요. 학생 시청 기록은 그대로 남아요.'}</p>
          ${[['video', '강의 영상 (MP4)', 'video/mp4'], ['note', '판서노트 (PDF)', 'application/pdf'], ['practice', '연습지 (PDF)', 'application/pdf']].map(
            ([k, label, accept]) => html`<label class="drop"><div class="di"><${Icon} name=${files[k] ? 'checkCircle' : k === 'video' ? 'filmUp' : 'file'} /></div>
              <div style="flex:1;min-width:0"><div style="font-weight:700">${label}</div><div class="muted ellipsis" style="font-size:13px">${files[k] ? files[k].name : '눌러서 파일 고르기'}</div></div>
              <input type="file" accept=${accept} class="sr" onChange=${(e) => setFiles({ ...files, [k]: e.target.files[0] || null })} /></label>`,
          )}
          ${busy === 'upload' && html`<${Bar} value=${upPct} tone="seen" />`}
          <div><${Btn} kind="primary" icon="upload" busy=${busy === 'upload'} disabled=${lec.status === 'manual' ? !files.video && !lec.has_video : !files.video && !files.note && !files.practice} onClick=${uploadManual}>올리기</${Btn}></div></section>`}
        ${done && html`<section class="stage">
          ${lec.has_video ? html`<${Player} src=${`/media/lecture/${lec.id}/video`} poster=${lec.has_thumb ? `/media/lecture/${lec.id}/thumb` : undefined} subtitle=${f.subtitle}
            duration=${lec.duration} cuts=${lec.edit.cuts} chapters=${lec.edit.chapters} strokes=${lec.edit.strokes} />` : html`<div class="player"></div>`}
          <div class="stage-f">
            ${f.video && html`<a class="btn secondary sm" href=${f.video} download><${Icon} name="download" size="sm" />영상</a>`}
            ${f.note && html`<a class="btn secondary sm" href=${f.note} target="_blank" rel="noopener"><${Icon} name="fileText" size="sm" />판서노트</a>`}
            ${f.practice && html`<a class="btn secondary sm" href=${f.practice} target="_blank" rel="noopener"><${Icon} name="clipboard" size="sm" />${lec.tool === 'manual' && lec.has_summary ? '복습 노트' : '연습지'}</a>`}
            ${f.subtitle && html`<a class="btn secondary sm" href=${`${f.subtitle}&dl=1`} download><${Icon} name="captions" size="sm" />자막</a>`}
            <span class="meta num">${fmtDur(lec.duration)}${lec.video_bytes ? `, ${fmtBytes(lec.video_bytes)}` : ''}</span>
          </div></section>`}
        ${done && lec.has_video && html`<${EditCard} lec=${lec} tasks=${data.tasks || []} reload=${reload} />`}
        ${done && html`<${QuizCard} lec=${lec} />`}
        ${done && html`<${HomeworkCard} lec=${lec} />`}
        ${done && html`<${MockCard} lec=${lec} />`}
        ${done && data.chunks && html`<${ChunkCard} c=${data.chunks} />`}
      </div>
      <div class="stack lg">
        ${done && html`<section class="panel"><div class="panel-h"><h2>숙제</h2>${data.assignments.length > 0 && html`<span class="count">${data.assignments.length}개 반</span>`}<span class="spacer"></span>
            <${Btn} kind="ghost" size="sm" icon="plus" onClick=${() => openAssign({ lectureId: lec.id })}>반 더하기</${Btn}></div>
          ${data.assignments.length ? html`<ul class="rows">${data.assignments.map((a) => html`<${AsgRow} a=${{ ...a, title: lec.title }} academy=${academy} showTitle=${false} onClick=${() => go(`/classes/${a.class_id}`)}
              actions=${a.closed_at ? html`<button class="btn ghost sm" onClick=${async (e) => { e.stopPropagation(); try { await api('/api/admin/assignments/close', { method: 'POST', body: { ids: [a.id], closed: false } }); toast('다시 목록에 보여요'); reload(true); } catch (err) { toastErr(err); } }}><${Icon} name="undo" size="sm" />다시 보이기</button>` : null} />`)}</ul>`
            : html`<${Empty} icon="send" title="아직 숙제로 내지 않았어요" action=${html`<${Btn} kind="soft" icon="send" onClick=${() => openAssign({ lectureId: lec.id })}>숙제 내기</${Btn}>`}>반을 고르면 학생 앱에 바로 나타나요.</${Empty}>`}</section>`}
        ${grL && html`<section class="panel gr-link"><div class="panel-h"><h2>아이비 그래머</h2><span class="spacer"></span><span class="faint num">${grL.vol}권 ${grL.n}강</span></div>
          <div class="gr-link-b">
            <b>${grL.title}</b><div class="faint" style="font-size:13px">${grL.vol}권 ${grL.pi}부 ${grL.part}${grL.page ? `, 개념서 ${grL.page}쪽` : ''}</div>
            <div class="gr-link-a">
              <a class="btn secondary sm" href=${`#/grammar/l/${grL.id}`}><${Icon} name="layers" size="sm" />문제 고르기</a>
              <a class="btn ghost sm" href=${`#/grammar/l/${grL.id}/concept`}><${Icon} name="bookOpen" size="sm" />개념교재</a>
              <a class="btn ghost sm" href=${`#/grammar/l/${grL.id}/work`}><${Icon} name="clipboard" size="sm" />문제교재</a>
              ${done && html`<${Btn} kind="soft" size="sm" icon="send" onClick=${() => openAssign({ lectureId: lec.id, kind: 'gr', grConcepts: grL.cs })}>문법 숙제 함께 내기</${Btn}>`}
            </div>
            <p class="hint" style="margin:0">강 화면에서 문제를 골라 담으면 이 강의와 같은 반, 같은 마감으로 함께 낼 수 있어요. 담지 않고 내면 이 강 개념의 문제를 쉬운 것부터 고르게 골라요.</p>
          </div></section>`}
        ${lec.has_script && html`<${NotesCard} lec=${lec} />`}
        ${done && html`<${MaterialsCard} lec=${lec} />`}
        ${lec.script && lec.script.material && html`<${MaterialNote} m=${lec.script.material} />`}
        ${lec.passage && html`<section class="panel"><div class="panel-h"><h2>${PASSAGE_TITLE[lec.options && lec.options.kind] || '지문'}</h2><span class="spacer"></span><${Btn} kind="ghost" size="sm" onClick=${() => setShowPassage(!showPassage)}>${showPassage ? '접기' : '모두 보기'}</${Btn}></div>
          <div class="panel-b">${bookText && bookText !== String(lec.passage).trim() && html`<div class="stack sm" style="margin-bottom:10px"><${Seg} value=${useBook ? 'book' : 'made'} onChange=${(v) => setUseBook(v === 'book')} label="문법 자료 판" options=${[['made', '강의 만들 때 저장한 자료'], ['book', '지금 교재 (참고)']]} />
            <div class="muted" style="font-size:14px">${useBook ? '지금 교재의 참고 자료예요. 영상의 설명과 일부 다를 수 있어요. 대본을 다시 만들 때는 이 글이 아니라 저장한 자료가 들어가요.' : '강의를 만들 때 저장한 자료예요. 대본을 다시 만들 때 이 글이 들어가요. 그 뒤 교재 글이 바뀌어서 지금 교재 글도 볼 수 있어요.'}</div></div>`}<p class=${`passage-text ${showPassage ? '' : 'clip'}`}>${useBook && bookText ? bookText : lec.passage}</p>
            ${showPassage && lec.options && (lec.options.question || lec.options.answer || lec.options.ref) && html`<div class="stack sm" style="margin-top:16px">
              ${lec.options.question && html`<div class="label">문제</div><p class="passage-text">${lec.options.question}</p>`}
              ${lec.options.answer && html`<div class="muted" style="font-size:13.5px">정답: ${lec.options.answer}</div>`}
              ${lec.options.ref && html`<div class="label" style="margin-top:6px">참고 풀이</div><p class="passage-text" style="font-family:var(--font);font-size:14.5px">${lec.options.ref}</p>`}</div>`}
            ${lec.options && lec.options.explain && html`<div class="row" style="gap:6px;margin-top:12px;font-size:13.5px;color:var(--muted)"><${Icon} name="mic" size="sm" />선생님이 올린 설명 영상이나 녹음을 받아 적어 그 설명대로 만든 강의예요.</div>`}</div></section>`}
        <section class="panel"><div class="panel-h"><h2>관리</h2></div><div class="panel-b" style="padding-top:2px"><div class="mng">
          ${done && lec.has_script && html`<button onClick=${() => go(`/review/${lec.id}`)}><${Icon} name="pencil" />대본 고쳐서 다시 만들기</button>`}
          ${['done', 'failed', 'review'].includes(lec.status) && lec.passage && html`<button disabled=${busy === 'rescript'} onClick=${async () => {
            if (await confirmBox({ title: '대본부터 새로 만들까요?', body: grCid ? '지금 대본은 지워지고 AI가 처음부터 다시 써요. 문법 자료는 지금 교재가 아니라 강의 만들 때 저장한 자료로 써요.' : '지금 대본은 지워지고 AI가 처음부터 다시 써요.', ok: '새로 만들기' })) act('rescript', '대본을 새로 만들어요');
          }}><${Icon} name="refresh" />대본부터 새로 만들기</button>`}
          ${done && lec.tool === 'manual' && !replace && html`<button onClick=${() => setReplace(true)}><${Icon} name="upload" />영상, PDF 바꾸기</button>`}
          <button class="danger" onClick=${del}><${Icon} name="trash" />강의 지우기</button>
        </div></div></section>
      </div>
    </div>
    ${edit && html`<${RenameModal} lec=${lec} onClose=${() => setEdit(false)} onDone=${() => reload(true)} />`}
  </div>`;
}

// ------------------------------------------------------------ 확인 문제 (강의를 듣고 푸는 문제와 학생 점수)
function QuizCard({ lec }) {
  const { data, reload } = useAsync(() => api(`/api/admin/lectures/${lec.id}/quiz`), [lec.id]);
  const [showKey, setShowKey] = useState(false);
  const [stu, setStu] = useState(null);
  const [busy, setBusy] = useState(false);
  const task = data && data.task;
  const making = !!(task && ['queued', 'running'].includes(task.status));
  useEffect(() => {
    if (!making) return;
    const t = setInterval(() => reload(true), 4000);
    return () => clearInterval(t);
  }, [making]);
  const canMake = lec.has_script || lec.has_transcript;
  const make = async (again) => {
    if (again && !(await confirmBox({ title: '확인 문제를 새로 만들까요?', body: '새 문제로 바뀌면 학생들은 새 문제를 다시 풀어요. 지금까지 푼 점수는 시청표에서 빠져요.', ok: '새로 만들기' }))) return;
    setBusy(true);
    try {
      await api(`/api/admin/lectures/${lec.id}/tasks`, { method: 'POST', body: { kind: 'quiz' } });
      toast('확인 문제를 만들기 시작했어요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const quiz = data && data.quiz;
  const atts = (data && data.attempts) || [];
  const pend = (data && data.pending) || [];
  const n = quiz ? quiz.items.length : 0;
  const avg = atts.length ? atts.reduce((t, a) => t + a.score, 0) / atts.length : 0;
  const hard = quiz && atts.length >= 3
    ? quiz.items.map((it, i) => ({ it, i, rate: data.right[i] / atts.length })).filter((x) => x.rate < 0.6).sort((a, b) => a.rate - b.rate).slice(0, 3)
    : [];
  const head = html`<div class="panel-h"><h2>확인 문제</h2>${quiz && html`<span class="count">${n}문항</span>`}<span class="spacer"></span>
    ${quiz && html`<${Btn} size="sm" icon="printer" onClick=${() => window.open(`/print.html#q${lec.id}`, '_blank')}>인쇄</${Btn}><${Btn} size="sm" icon="eye" onClick=${() => setShowKey(true)}>문제 보기</${Btn}>`}</div>`;
  if (!data) return html`<section class="panel">${head}<div class="panel-b"><${Skel} h=${60} /></div></section>`;
  return html`<section class="panel">${head}
    <div class="panel-b stack">
      ${making && html`<div class="task-run"><div class="row between" style="font-size:13.5px"><b>${task.status === 'queued' ? `확인 문제: ${queuedText(task, '차례를 기다리는 중')}` : task.progress_msg || '확인 문제를 만드는 중'}</b><span class="num muted">${task.progress || 0}%</span></div>
        <div class="hl-track"><i style=${`width:${task.progress || 0}%`}></i></div>
        ${task.status === 'queued' && html`<div class="faint" style="font-size:12.5px;margin-top:6px">학원 PC의 제작 엔진이 1.1.8 이상이어야 만들어요. 엔진은 저절로 업데이트돼요.</div>`}
        ${task.status === 'running' && html`<${StuckNote} quiet=${task.quiet} onRestart=${() => restartTask(task.id, reload)} />`}</div>`}
      ${!quiz && !making && task && task.status === 'failed' && html`<div class="notice rose"><${Icon} name="alert" /><div style="font-size:13.5px">확인 문제를 만들지 못했어요: ${task.error || ''}</div></div>`}
      ${!quiz && !making && html`<div class="row wrap" style="gap:12px"><p class="muted" style="margin:0;flex:1;min-width:220px;font-size:14px">${canMake ? '강의를 듣고 푸는 객관식 25문항을 AI가 만들어요. 어휘(동의어, 반의어), 문법, 해석, 내용, 변형 유형을 내신처럼 묻고, 만든 뒤 한 번 더 검사해서 억지 문제는 빼요. 학생은 폰이나 PC에서 풀면 바로 채점돼요.' : '확인 문제는 강의 대본이나 자막으로 만들어요. 자막을 먼저 만들어 주세요.'}</p>
        <${Btn} kind="soft" icon="sparkles" busy=${busy} disabled=${!canMake} onClick=${() => make(false)}>${task && task.status === 'failed' ? '다시 시도' : '확인 문제 만들기'}</${Btn}></div>`}
      ${quiz && html`<div class="qk-stats">
          <div><span>푼 학생</span><b class="num">${atts.length}명</b></div>
          <div><span>평균</span><b class="num">${atts.length ? `${avg.toFixed(1)}점` : '-'}</b></div>
          <div><span>아직 안 푼 학생</span><b class="num">${pend.length}명</b></div></div>
        ${hard.length > 0 && html`<div class="qk-hard"><div class="label">많이 틀린 문제</div>${hard.map(({ it, i, rate }) => html`<button class="qk-h" onClick=${() => setShowKey(true)}>
          <b class="num">${i + 1}번</b><span class="ellipsis">${AREA[it.area]}, ${it.q}</span><span class="num rate">${Math.round(rate * 100)}%</span></button>`)}</div>`}
        ${atts.length > 0 ? html`<ul class="rows qk-rows">${atts.map((a) => html`<li class="row" style="cursor:pointer" onClick=${() => setStu(a)}>
            <div style="flex:1;min-width:0"><b>${a.name}</b> <span class="faint" style="font-size:12.5px">${a.class_name || ''}</span></div>
            <span class="faint num" style="font-size:12.5px">${fmtDate(a.created_at)}</span><b class="num qk-sc">${a.score}/${a.total}</b></li>`)}</ul>`
          : html`<p class="muted" style="margin:0;font-size:14px">아직 푼 학생이 없어요. 숙제로 낸 반 학생들은 강의 화면에서 바로 풀 수 있어요.</p>`}
        ${pend.length > 0 && html`<p class="faint" style="margin:0;font-size:13px">안 푼 학생: ${pend.slice(0, 30).map((x) => x.name).join(', ')}${pend.length > 30 ? ` 외 ${pend.length - 30}명` : ''}</p>`}
        <div class="row wrap" style="justify-content:flex-end;gap:6px"><a class="btn ghost sm" href=${`#/exams/new?l=${lec.id}`}><${Icon} name="clipboardCheck" size="sm" />골라서 시험 만들기</a>
          <${Btn} kind="ghost" size="sm" icon="refresh" busy=${busy} disabled=${making || !canMake} onClick=${() => make(true)}>새로 만들기</${Btn}></div>`}
    </div>
    ${showKey && quiz && html`<${QuizKeyModal} lec=${lec} data=${data} onClose=${() => setShowKey(false)} onDeleted=${() => { setShowKey(false); reload(true); }} />`}
    ${stu && quiz && html`<${QuizAnswerModal} quiz=${quiz} a=${stu} onClose=${() => setStu(null)} onChanged=${() => reload(true)} />`}
  </section>`;
}

function QuizKeyModal({ lec, data, onClose, onDeleted }) {
  const quiz = data.quiz;
  const n = data.attempts.length;
  const del = async () => {
    if (!(await confirmBox({ title: '확인 문제를 지울까요?', body: '학생 화면에서 확인 문제가 사라져요. 필요하면 나중에 새로 만들 수 있어요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/lectures/${lec.id}/quiz`, { method: 'DELETE' });
      toast('확인 문제를 지웠어요');
      onDeleted();
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<${Modal} title=${`확인 문제, ${quiz.items.length}문항`} onClose=${onClose} wide
    footer=${html`<button class="btn danger" onClick=${del}><${Icon} name="trash" size="sm" />확인 문제 지우기</button><span class="spacer"></span><button class="btn primary" onClick=${onClose}>닫기</button>`}>
    <div class="qk-list">${quiz.items.map((it, i) => html`<${QuizItem} it=${it} i=${i} mode="key" stat=${n ? { rate: data.right[i] / n } : null} />`)}</div>
  </${Modal}>`;
}

function QuizAnswerModal({ quiz, a, onClose, onChanged }) {
  const [res, setRes] = useState(a.results);
  const [score, setScore] = useState(a.score);
  const setOk = async (i, ok) => {
    try {
      const r = await api(`/api/admin/quiz-attempts/${a.id}`, { method: 'PUT', body: { i, ok } });
      setRes(r.results);
      setScore(r.score);
      onChanged();
    } catch (e) {
      toastErr(e);
    }
  };
  const reset = async () => {
    if (!(await confirmBox({ title: `${a.name} 학생이 다시 풀게 할까요?`, body: '지금 점수와 답안이 지워지고, 학생이 처음부터 다시 풀어요.', ok: '다시 풀게 하기', danger: true }))) return;
    try {
      await api(`/api/admin/quiz-attempts/${a.id}`, { method: 'DELETE' });
      toast('다시 풀 수 있게 했어요');
      onChanged();
      onClose();
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<${Modal} title=${`${a.name}, ${score}/${a.total}점`} onClose=${onClose} wide
    footer=${html`<button class="btn danger" onClick=${reset}><${Icon} name="refresh" size="sm" />다시 풀게 하기</button><span class="spacer"></span><button class="btn primary" onClick=${onClose}>닫기</button>`}>
    <p class="muted" style="margin:0 0 10px;font-size:13.5px">${a.class_name || ''} ${fmtDate(a.created_at, true)}에 냈어요. 서술형은 답이 맞는데 틀리게 채점됐으면 '맞음'으로 바꿔 주세요.</p>
    <div class="qk-list">${quiz.items.map((it, i) => html`<div class="qk-ans">
      <${QuizItem} it=${it} i=${i} mode="review" value=${a.answers[i]} result=${res[i]} />
      ${it.type === 'sa' && html`<div class="row" style="gap:6px;justify-content:flex-end;margin:-4px 0 12px">
        ${isOk(res[i]) ? html`<${Btn} size="sm" kind="ghost" onClick=${() => setOk(i, false)}>틀림으로 바꾸기</${Btn}>` : html`<${Btn} size="sm" kind="soft" onClick=${() => setOk(i, true)}>맞음으로 바꾸기</${Btn}>`}
        ${res[i] >= 2 && html`<${Btn} size="sm" kind="ghost" onClick=${() => setOk(i, null)}>자동 채점으로</${Btn}>`}</div>`}</div>`)}</div>
  </${Modal}>`;
}

function RenameModal({ lec, onClose, onDone }) {
  const [title, setTitle] = useState(lec.title);
  const [source, setSource] = useState(lec.source || '');
  const [level, setLevel] = useState(levelOf(lec) || '');
  const [shelf, setShelf] = useState(shelfOf(lec));
  const [mk, setMk] = useState(() => pickOf(mockOf(lec), levelOf(lec)));
  const [busy, setBusy] = useState(false);
  // 모의고사 고르기를 바꾸면 출처도 맞춰요 (출처가 비었거나, 예전 고르기와 같은 시험을 적은 출처일 때만. '2023 고1 …'처럼 예전 모양이어도 같은 시험이면 바꿔요)
  const setMock = (v) => {
    if (!source.trim() || source.trim() === pickSource(mk) || sameMock(parseMock(source), mockOut(mk))) setSource(pickSource(v));
    if (v.grade !== mk.grade && (!level || /^high/.test(level))) setLevel(`high${v.grade}`);
    setMk(v);
  };
  // 출처에 연도나 시험을 고쳐 적으면 고르기 칸도 맞춰요. 그래야 저장할 때 강의가 고친 연도, 시험의 자료실 칸으로 옮겨 가요 (11/10)
  const onSource = (e) => {
    const v = e.target.value;
    setSource(v);
    const p = shelf === 'mock' ? parseMock(v) : null;
    if (!p) return;
    const nx = { ...mk, ...(p.grade ? { grade: p.grade } : {}), ...(p.year ? { year: p.year } : {}), ...(p.month ? { month: p.month } : {}), ...(p.no ? { noText: p.no2 ? `${p.no}~${p.no2}` : String(p.no) } : {}) };
    if (nx.grade !== mk.grade && (!level || /^high/.test(level))) setLevel(`high${nx.grade}`);
    setMk(nx);
  };
  const save = async () => {
    setBusy(true);
    try {
      // 제목을 그대로 두면 보내지 않아요 (AI가 지은 제목은 다시 만들 때 새로 지을 수 있게)
      await api(`/api/admin/lectures/${lec.id}`, { method: 'PUT', body: { source, shelf, mock: shelf === 'mock' ? mockOut(mk) : null, ...(title.trim() !== lec.title ? { title } : {}), ...(level ? { level } : {}) } });
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  // 이미 만든 판서 영상과 판서노트, 연습지 PDF 안의 제목은 영상을 다시 만들어야 바뀌어요
  const baked = lec.status === 'done' && lec.tool !== 'manual' && lec.has_video && (title.trim() !== lec.title || source.trim() !== (lec.source || ''));
  return html`<${Modal} title="제목, 출처, 학년, 자료실 바꾸기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    <div class="stack"><${Field} label="강의 제목"><input value=${title} onInput=${(e) => setTitle(e.target.value)} /></${Field}>
      <${Field} label="출처" hint="모의고사 몇 번, 교과서 몇 과처럼 적으면 학생 앱과 강의 목록에서 제목 위에 보여요"><input value=${source} onInput=${onSource} /></${Field}>
      ${baked && html`<div class="notice" style="font-size:13.5px"><${Icon} name="info" /><div>강의 목록, 학생 앱, 숙제, 학습지에는 저장하면 바로 바뀌어요. 이미 만든 판서 영상과 판서노트 PDF 안의 제목은 '대본 고쳐서 다시 만들기'로 영상을 다시 만들면 바뀌어요.</div></div>`}
      <div class="field"><label>학년</label><${Seg} full value=${level} onChange=${setLevel} options=${LEVELS} label="학년" />
        <div class="hint">강의 목록에서 학년별로 나눠 보여요. 앞으로 만드는 확인 문제와 숙제 문제도 이 학년에 맞춰요.</div></div>
      <div class="field"><label>자료실</label><${Seg} full value=${shelf} onChange=${setShelf} options=${SHELF_SHORT} label="자료실" />
        <div class="hint">강의 목록의 ${SHELF_NAME[shelf]} 자료실로 옮겨요.</div></div>
      ${shelf === 'mock' && html`<div class="field"><label>모의고사</label><${MockPicker} v=${mk} onChange=${setMock} />
        <div class="hint">강의 목록 모의고사 표의 ${examName(mockOut(mk))} 칸에 들어가요.${mockOf(lec) && mockOf(lec).year && examKey(mockOf(lec)) !== examKey(mockOut(mk)) ? ` 저장하면 ${examName(mockOf(lec))} 칸에서 옮겨 가요.` : ''}</div></div>`}</div></${Modal}>`;
}

// ================================================================ 검수
// 자료 검토 결과: 대본을 쓰기 전에 엔진이 자료를 훑어 소제목을 떼고, 지문이 아닌 줄·문장과 군더더기를 뺀 것
function MaterialNote({ m, style }) {
  const [open, setOpen] = useState(false);
  const removed = (m && m.removed) || [];
  const cuts = (m && m.cuts) || [];
  const heads = (m && m.headings) || 0;
  if (!removed.length && !cuts.length && !heads) return null;
  const bits = [];
  if (heads) bits.push(`소제목 ${heads}개를 문장 위로 따로 올렸어요`);
  if (removed.length) bits.push(`지문이 아닌 줄과 문장 ${removed.length}개를 뺐어요`);
  if (cuts.length) bits.push(`문장 속 군더더기 ${cuts.length}개(${cuts.slice(0, 3).join(', ')}${cuts.length > 3 ? ' …' : ''})를 지웠어요`);
  return html`<div class="notice" style=${style || ''}><${Icon} name="checkCircle" /><div style="min-width:0"><b>자료 검토</b> ${bits.join('. ')}.
    ${removed.length > 0 && html` <button class="btn link" onClick=${() => setOpen(!open)}>${open ? '접기' : '뺀 것 보기'}</button>`}
    ${open && html`<ul class="mat-list">${removed.map((r) => html`<li><span class="chip">${r.why}</span><span>${r.text}</span></li>`)}</ul>
      <div class="faint" style="font-size:12.5px;margin-top:6px">빠지면 안 되는 문장이 빠졌으면, 새 강의에서 'AI 자료 검토'를 끄고 다시 만들어 주세요.</div>`}</div></div>`;
}

function ReviewChunkFlags({ sentences, steps, onStep }) {
  const rows = Array.isArray(sentences) ? sentences : [];
  const counts = new Map();
  const numbered = rows.map((sent, i) => {
    const no = Number(sent?.n) || i + 1;
    if (sent && typeof sent === 'object') counts.set(no, (counts.get(no) || 0) + 1);
    return { sent, no, position: i + 1 };
  });
  const seen = new Set();
  // 학생 구문 복습(chunkSents)은 풀 수 있는 문장만 모은 뒤 같은 번호의 첫 문장만 써요.
  const flagged = numbered.flatMap(({ sent, no, position }) => {
    if (!Array.isArray(sent?.chunks)) return [];
    const parts = sent.chunks.filter((part) => part && typeof part === 'object' && String(part.en || '').trim())
      .map((part) => ({ ...part, ko: String(part.ko || '').trim() }));
    const fill = sent.chunks.some((part) => part && typeof part === 'object' && part.fill);
    const noKo = parts.some((part) => !part.ko);
    const playable = !fill && !noKo && parts.length >= 2;
    const duplicate = playable && seen.has(no);
    if (playable && !duplicate) {
      seen.add(no);
      return [];
    }
    const why = [
      fill && '엔진이 덩어리 밖 낱말을 채워 넣었어요',
      noKo && '뜻이 빈 덩어리가 있어요',
      parts.length === 0 && '읽을 수 있는 덩어리가 없어요',
      parts.length === 1 && '덩어리가 하나뿐이에요',
      duplicate && '앞에 같은 번호로 연습할 수 있는 문장이 있어요',
    ].filter(Boolean).join(', ');
    return [{ sent, no, position, chunks: parts, why }];
  });
  if (!flagged.length) return null;
  return html`<section class="notice amber" aria-label="구문 복습 검수" style="margin-bottom:16px">
    <${Icon} name="alert" />
    <details style="width:100%;min-width:0">
      <summary><b>구문 복습에서 빠진 문장 ${flagged.length}개</b></summary>
      <p>원문과 표시된 덩어리의 뜻을 확인해 주세요. 이 문장들은 학생의 구문 복습에서 빠져 있어요.</p>
      <ul>${flagged.map(({ sent, no, position, chunks, why }) => {
        const ambiguous = counts.get(no) > 1;
        // 번호가 같으면 어느 문장의 단계인지 구별할 수 없어요.
        const first = ambiguous ? -1 : steps.findIndex((st) => st.view === 'sentence' && Number(st.n) === no);
        return html`<li style="margin:10px 0;overflow-wrap:anywhere">
          <b>${ambiguous ? `대본의 ${position}번째 문장 (번호 ${no})` : `${no}번 문장`}</b>
          ${first >= 0 && html`<${Btn} size="sm" kind="ghost" onClick=${() => onStep(first)}>이 문장 대본 보기</${Btn}>`}
          <div style="font-size:12.5px">${why}</div>
          <div class="en">${sent.en}</div>
          <ul>${chunks.map((part) => html`<li><span class="en">${part.en}</span>${part.fill ? html` <span class="chip amber">채워 넣음</span>` : null}${part.ko ? html` <span>${part.ko}</span>` : html` <span>덩어리 뜻이 비어 있어요.</span>`}</li>`)}</ul>
        </li>`;
      })}</ul>
    </details>
  </section>`;
}

function Review({ id }) {
  const { data, loading } = useAsync(() => api(`/api/admin/lectures/${id}`), [id]);
  const [script, setScript] = useState(null);
  const [cur, setCur] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [raw, setRaw] = useState(false);
  const [rawText, setRawText] = useState('');
  const [problems, setProblems] = useState([]);
  const [settings, setSettings] = useState(null);
  const [big, setBig] = useState(false);
  const boardRef = useRef(null);
  const boardApi = useRef(null);
  const listRef = useRef(null);
  useEffect(() => {
    api('/api/admin/settings').then((r) => setSettings(r.settings)).catch(() => setSettings({}));
  }, []);
  useEffect(() => {
    if (data && data.lecture.script) setScript(JSON.parse(JSON.stringify(data.lecture.script)));
  }, [data]);
  // 문장·표시·단계 구성이 바뀔 때만 판서를 다시 그려요 (대본 글자를 고칠 때는 그대로)
  const shapeKey = script ? JSON.stringify([script.sentences, script.summary, script.memo, script.vocab, script.exam, (script.steps || []).map((x) => [x.view, x.n, x.show, x.focus])]) : '';
  useEffect(() => {
    if (!script || !boardRef.current || !settings || raw) return;
    const b = mountBoard(boardRef.current, script, {
      mode: 'preview',
      academy: settings.academy_name,
      header: settings.header_text || (data && data.lecture.source) || '',
      logo: settings.logo_url,
      style: settings.board_style,
    });
    boardApi.current = b;
    b.ready.then(() => {
      if (boardApi.current !== b) return;
      setProblems(b.problems);
      b.showStep(Math.min(cur, (script.steps || []).length - 1), script.steps[cur] && script.steps[cur].say);
    });
    return () => {
      b.destroy();
      if (boardApi.current === b) boardApi.current = null;
    };
  }, [shapeKey, settings, raw]);
  useEffect(() => {
    const b = boardApi.current;
    if (b && script) b.ready.then(() => boardApi.current === b && b.showStep(cur, script.steps[cur] && script.steps[cur].say));
    const item = !big && listRef.current && listRef.current.querySelector(`[data-i="${cur}"]`);
    if (item && item.scrollIntoView) item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [cur]);
  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
      if (!script || document.querySelector('.palette-bd, .backdrop')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') setCur((c) => Math.min(script.steps.length - 1, c + 1));
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') setCur((c) => Math.max(0, c - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [script]);
  if (loading && !data) return html`<div class="page wide"><${Skel} h=${30} w="40%" mb=${20} /><${Skel} h=${400} /></div>`;
  if (!data || !data.lecture.script) return html`<div class="page"><${Empty} title="검수할 대본이 없어요" action=${html`<${Btn} onClick=${() => go(`/lecture/${id}`)}>강의로 돌아가기</${Btn}>`} /></div>`;
  if (!script) return null;
  const lec = data.lecture;
  const steps = script.steps || [];
  const answerReview = Array.isArray(script.answer_review) ? script.answer_review : [];
  const setSay = (i, v) => {
    setScript({ ...script, steps: steps.map((st, j) => (j === i ? { ...st, say: v } : st)) });
    setDirty(true);
  };
  const setKo = (n, v) => {
    setScript({ ...script, sentences: script.sentences.map((x) => (x.n === n ? { ...x, ko: v } : x)) });
    setDirty(true);
  };
  const removeStep = async (i) => {
    if (!(await confirmBox({ title: `${i + 1}번 단계를 뺄까요?`, body: '이 단계의 설명과 판서 표시 순서가 빠져요. 표시 자체는 그 문장 차례에 함께 나타나요.', ok: '빼기', danger: true }))) return;
    setScript({ ...script, steps: steps.filter((_, j) => j !== i) });
    setDirty(true);
    setCur(Math.max(0, Math.min(i, steps.length - 2)));
  };
  const save = async (approve) => {
    setBusy(approve ? 'approve' : 'save');
    try {
      let body = script;
      if (raw) {
        try {
          body = JSON.parse(rawText);
        } catch {
          throw new Error('데이터 형식이 올바르지 않아요. 괄호나 쉼표를 확인해 주세요.');
        }
        setScript(body);
      }
      await api(`/api/admin/lectures/${id}`, { method: 'PUT', body: { script: body } });
      setDirty(false);
      if (approve) {
        await api(`/api/admin/lectures/${id}/${lec.status === 'review' ? 'approve' : 'rerender'}`, { method: 'POST', body: {} });
        toast('영상 만들기를 요청했어요');
        emit('ivy:changed');
        go(`/lecture/${id}`);
      } else toast('저장했어요');
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const chars = steps.reduce((a, x) => a + (x.say || '').length, 0);
  const estMin = Math.max(1, Math.round(chars / 330));
  const st = steps[cur];
  return html`<div class="page wide">
    <button class="crumb" onClick=${() => go(`/lecture/${id}`)}><${Icon} name="chevronLeft" size="sm" />${lec.title}</button>
    <div class="ph"><div><h1>검수</h1><div class="sub">단계 ${steps.length}개, 대본 ${chars.toLocaleString()}자, 약 ${estMin}분 분량</div></div>
      <div class="actions"><${Seg} value=${raw ? 'raw' : 'easy'} label="편집 방식" onChange=${(v) => { if (v === 'raw') setRawText(JSON.stringify(script, null, 2)); setRaw(v === 'raw'); }} options=${[['easy', '쉬운 편집'], ['raw', '전체 데이터']]} /></div></div>
    ${answerReview.length > 0 && html`<div class="notice amber" style="margin-bottom:16px"><${Icon} name="alert" /><div>
      <b>입력한 정답과 대본의 정답이 달라요.</b>
      <ul>${answerReview.map((r) => html`<li>${r.number}번 문제의 입력 정답은 ${r.supplied}번, 대본 정답은 ${r.generated}번이에요.</li>`)}</ul>
      <div>영상 만들기 전에 해당 문제의 설명과 읽을 말을 확인해 주세요.</div></div></div>`}
    ${!raw && script && html`<${MaterialNote} m=${script.material} style="margin-bottom:16px" />`}
    ${!raw && html`<${ReviewChunkFlags} sentences=${script.sentences} steps=${steps} onStep=${setCur} />`}
    ${problems.length > 0 && !raw && html`<div class="notice amber" style="margin-bottom:16px"><${Icon} name="alert" /><div><b>판서 표시 ${problems.length}개를 문장에서 찾지 못했어요.</b>
      <div style="font-size:13.5px">${problems.slice(0, 4).map((p) => `${p.n}번 문장 "${p.text || ''}"`).join(', ')}${problems.length > 4 ? ' …' : ''}. 전체 데이터에서 고치거나, 그대로 두면 그 표시만 빠져요.</div></div></div>`}
    ${raw ? html`<div class="panel pad"><p class="muted" style="margin-top:0;font-size:13.5px">판서 표시(박스, 밑줄, S, V 표시), 내용 정리, 메모, 핵심 단어까지 모두 고칠 수 있는 원본 데이터예요. 형식이 깨지지 않게 조심해 주세요.</p>
      <textarea class="input" style="height:62vh;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;padding:12px;line-height:1.5" value=${rawText} onInput=${(e) => { setRawText(e.target.value); setDirty(true); }}></textarea></div>`
    : html`<div class=${`review ${big ? 'big' : ''}`}>
      <div class="board-frame">
        <div ref=${boardRef}></div>
        <div class="board-nav">
          <button class="btn ghost icon sm" disabled=${cur <= 0} onClick=${() => setCur(cur - 1)} aria-label="이전 단계"><${Icon} name="chevronLeft" /></button>
          <div class="bn-t"><b class="num">${cur + 1}</b><span class="num"> / ${steps.length}</span><span class="bn-v">${st ? `${viewName(script, st)}${st.n ? ` ${st.n}` : ''}` : ''}</span></div>
          <button class="btn ghost icon sm" disabled=${cur >= steps.length - 1} onClick=${() => setCur(cur + 1)} aria-label="다음 단계"><${Icon} name="chevronRight" /></button>
          <button class="btn ghost sm hide-m" onClick=${() => setBig(!big)} title=${big ? '작게 보기' : '크게 보기'}><${Icon} name=${big ? 'minimize' : 'maximize'} size="sm" />${big ? '작게' : '크게'}</button>
        </div>
        <div class="bn-hint hide-m">판서 위에서 휠을 굴리면 위아래로 볼 수 있어요. 키보드 ↑↓로 단계를 옮겨요</div>
      </div>
      <div class="panel steps-card" ref=${listRef}>
        <div class="panel-h" style="padding-bottom:8px"><h2>대본</h2><span class="spacer"></span><span class="muted hide-m" style="font-size:13px">단계를 누르면 판서가 그 장면으로 바뀌어요</span></div>
        <div class="say-help">대본 속 <code>{호명}</code> 자리에서 보는 학생의 이름을 불러요 (하준아). 넣거나 빼도 돼요. <code>[excited]</code> 같은 영어 표시는 목소리에 감정을 넣는 표시예요.</div>
        <div>${(big ? [[steps[cur], cur]] : steps.map((x, i) => [x, i])).filter(([x]) => x).map(([x, i]) => {
          const sent = x.view === 'sentence' ? script.sentences.find((q) => q.n === Number(x.n)) : null;
          return html`<div class=${`step-item ${i === cur ? 'on' : ''}`} data-i=${i} onClick=${() => setCur(i)}>
            <div class="sh"><span class="num si">${i + 1}</span><span class=${`chip ${x.view === 'sentence' ? 'ivy' : x.view === 'summary' ? 'sky' : x.view === 'memo' ? 'rose' : x.view === 'vocab' ? 'amber' : x.view === 'exam' ? 'board' : x.view === 'question' ? 'sky' : ''}`}>${viewName(script, x)}${x.n ? ` ${x.n}` : ''}</span>
              ${x.show && x.show.length ? html`<span class="faint">판서 ${x.show.length}개</span>` : null}
              ${/\{\s*호명\s*\}/.test(x.say || '') ? html`<span class="chip board" title="이 자리에서 보는 학생의 이름을 불러요">이름 부르기</span>` : null}<span class="spacer"></span>
              <span class="faint num">${(x.say || '').length}자</span>
              ${i === cur && html`<button class="btn ghost icon sm" title="이 단계 빼기" onClick=${(e) => { e.stopPropagation(); removeStep(i); }}><${Icon} name="trash" size="sm" /></button>`}</div>
            <textarea rows=${i === cur ? 5 : 2} value=${x.say} onInput=${(e) => setSay(i, e.target.value)} onFocus=${() => i !== cur && setCur(i)}></textarea>
            ${i === cur && sent && html`<div class="field" style="margin-top:10px"><label style="font-size:12.5px">${sent.n}번 문장 해석 (판서에 들어가요)</label><input value=${sent.ko} onChange=${(e) => setKo(sent.n, e.target.value)} /></div>`}
          </div>`;
        })}</div>
      </div></div>`}
    <div class="bottom-bar">
      ${dirty && html`<span class="muted" style="align-self:center;font-size:13px;margin-right:auto">저장하지 않은 변경이 있어요</span>`}
      <${Btn} icon="save" busy=${busy === 'save'} onClick=${() => save(false)}>저장</${Btn}>
      <${Btn} kind="primary" icon="video" busy=${busy === 'approve'} onClick=${() => save(true)}>저장하고 영상 만들기</${Btn}>
    </div>
  </div>`;
}

// ================================================================ 반: 과제, 학생, 시청표를 한곳에
const COLORS = ['#2f7d5b', '#2f6690', '#b07a12', '#c4513a', '#6d58b0', '#1f8088', '#5b6670'];

function ClassHub({ sel0, tab0, qs, info, ltNew = 0 }) {
  const cls = useAsync(() => api('/api/admin/classes'), []);
  const tabsRef = useRef(null);
  const chipsRef = useRef(null);
  useScrollFade(tabsRef, `${sel0}|${tab0}|${cls.data ? 1 : 0}`);
  useScrollFade(chipsRef, `${sel0}|${cls.data ? cls.data.classes.length : 0}`);
  const [ver, setVer] = useState(0);
  const [clsModal, setClsModal] = useState(null);
  const [addModal, setAddModal] = useState(false);
  const [creds, setCreds] = useState(null);
  const query = new URLSearchParams(qs || '');
  useEffect(() => {
    if (query.get('add')) setAddModal(true);
    if (query.get('new')) setClsModal({});
  }, [qs]);
  const classes = cls.data ? cls.data.classes : [];
  // 반이 하나도 없으면 반 만들기부터 권해요 (반 없는 학생은 왼쪽 목록에서 볼 수 있어요)
  const isLt = sel0 === 'lt';
  const sel = sel0 || (classes[0] ? String(classes[0].id) : '');
  const current = classes.find((c) => String(c.id) === sel) || null;
  const tab = sel === 'none' ? 'students' : ['assign', 'students', 'watch', 'scores', 'progress', 'exams', 'voca', 'listen', 'grammar', 'focus', 'report'].includes(tab0) ? tab0 : 'assign';
  const refresh = () => {
    cls.reload(true);
    setVer((v) => v + 1);
    palCache = null;
  };
  const open = (id, t = tab) => go(`/classes/${id}${t && t !== 'assign' && id !== 'none' ? `/${t}` : ''}`);
  const delCls = async (c) => {
    if (!(await confirmBox({ title: `${c.name}을(를) 지울까요?`, body: '반에 있던 학생은 반 없음으로 옮겨지고, 이 반에 낸 숙제는 지워져요. 학생 계정과 시청 기록은 남아요.', ok: '반 지우기', danger: true }))) return false;
    try {
      await api(`/api/admin/classes/${c.id}`, { method: 'DELETE' });
      toast('반을 지웠어요');
      cls.reload(true);
      go('/classes');
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };
  if (cls.loading && !cls.data) return html`<div class="page"><div class="hub"><div><${Skel} h=${38} /><${Skel} h=${38} /><${Skel} h=${38} /></div><div><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${260} /></div></div></div>`;
  const total = classes.reduce((a, c) => a + (c.students || 0), 0);
  if (sel0 && sel0 !== 'none' && !isLt && !current) return html`<div class="page"><div class="panel"><${Empty} icon="users" title="반을 찾을 수 없어요" action=${html`<${Btn} onClick=${() => go('/classes')}>반 목록으로</${Btn}>`}>지워졌거나 주소가 바뀌었어요.</${Empty}></div></div>`;
  return html`<div class="page">
    <div class="hub">
      <nav class="cls-list" aria-label="반 목록">
        <div class="grp">반 ${classes.length}개, 학생 ${total}명</div>
        ${classes.map((c) => html`<button class=${`cls-item ${sel === String(c.id) ? 'on' : ''}`} aria-current=${sel === String(c.id) ? 'page' : undefined} onClick=${() => open(c.id)}>
          <span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span><span class="cn">${c.name}</span><span class="cc num">${c.students}</span></button>`)}
        <button class=${`cls-item ${sel === 'none' ? 'on' : ''}`} onClick=${() => open('none')}><span class="cls-dot" style="background:#c6cec8"></span><span class="cn">반 없는 학생</span></button>
        <${Btn} kind="ghost" size="sm" icon="plus" cls="add" onClick=${() => setClsModal({})}>반 만들기</${Btn}>
        <div class="grp">상담</div>
        <button class=${`cls-item ${isLt ? 'on' : ''}`} aria-current=${isLt ? 'page' : undefined} onClick=${() => go('/classes/lt')}><${Icon} name="clipboard" size="sm" /><span class="cn">레벨테스트</span>${ltNew > 0 && html`<span class="cc lt-cnt num" title=${`새 결과 ${ltNew}개`}>${ltNew}</span>`}</button>
      </nav>
      <div style="min-width:0">
        <div class="cls-chips" ref=${chipsRef}>${classes.map((c) => html`<button class=${`pick ${sel === String(c.id) ? 'on' : ''}`} onClick=${() => open(c.id)}><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span>${c.name}</button>`)}
          <button class=${`pick ${sel === 'none' ? 'on' : ''}`} onClick=${() => open('none')}>반 없음</button>
          <button class="pick" onClick=${() => setClsModal({})}><${Icon} name="plus" size="sm" />반 만들기</button>
          <button class=${`pick ${isLt ? 'on' : ''}`} onClick=${() => go('/classes/lt')}><${Icon} name="clipboard" size="sm" />레벨테스트${ltNew > 0 ? html`<small class="num">${ltNew}</small>` : null}</button></div>
        ${isLt ? html`<${LtPage} id=${/^\d+$/.test(tab0 || '') ? tab0 : null} info=${info} />`
          : !sel ? html`<div class="panel"><${Empty} icon="users" title="반이 아직 없어요" action=${html`<${Btn} kind="primary" icon="plus" onClick=${() => setClsModal({})}>반 만들기</${Btn}>`}>반을 만들고 학생을 넣으면, 숙제를 내고 누가 봤는지 볼 수 있어요.</${Empty}></div>`
          : html`
          <div class="hub-h">
            <div style="min-width:0"><h1><span class="cls-dot" style=${current && current.color ? `background:${current.color}` : current ? '' : 'background:#c6cec8'}></span>${current ? current.name : '반 없는 학생'}</h1>
              <div class="sub">${current ? [current.note, `학생 ${current.students}명`, `숙제 ${current.assignments}개`].filter(Boolean).join(', ') : '반을 정하지 않은 학생이에요. 학생 고치기에서 반을 정할 수 있어요.'}</div></div>
            <div class="actions">
              ${current && html`<${Btn} kind="ghost" size="sm" icon="pencil" onClick=${() => setClsModal(current)}>반 고치기</${Btn}>`}
              <${Btn} icon="userPlus" onClick=${() => setAddModal(true)}>학생 넣기</${Btn}>
              ${current && html`<${Btn} kind="primary" icon="send" onClick=${() => openAssign({ classId: current.id, onDone: refresh })}>숙제 내기</${Btn}>`}
            </div>
          </div>
          <div class="tabs" role="tablist" ref=${tabsRef}>
            ${current && html`<a role="tab" aria-selected=${tab === 'assign'} class=${tab === 'assign' ? 'on' : ''} href=${`#/classes/${sel}`}>숙제<span class="n num">${current.assignments}</span></a>`}
            <a role="tab" aria-selected=${tab === 'students'} class=${tab === 'students' ? 'on' : ''} href=${`#/classes/${sel}/students`}>학생${current && html`<span class="n num">${current.students}</span>`}</a>
            ${current && html`<a role="tab" aria-selected=${tab === 'watch'} class=${tab === 'watch' ? 'on' : ''} href=${`#/classes/${sel}/watch`}>시청표</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'scores'} class=${tab === 'scores' ? 'on' : ''} href=${`#/classes/${sel}/scores`}>성적</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'progress'} class=${tab === 'progress' ? 'on' : ''} href=${`#/classes/${sel}/progress`}>진도</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'exams'} class=${tab === 'exams' ? 'on' : ''} href=${`#/classes/${sel}/exams`}>내신</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'voca'} class=${tab === 'voca' ? 'on' : ''} href=${`#/classes/${sel}/voca`}>단어</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'listen'} class=${tab === 'listen' ? 'on' : ''} href=${`#/classes/${sel}/listen`}>듣기</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'grammar'} class=${tab === 'grammar' ? 'on' : ''} href=${`#/classes/${sel}/grammar`}>문법</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'focus'} class=${tab === 'focus' ? 'on' : ''} href=${`#/classes/${sel}/focus`}>딴 짓 경고</a>`}
            ${current && html`<a role="tab" aria-selected=${tab === 'report'} class=${tab === 'report' ? 'on' : ''} href=${`#/classes/${sel}/report`}>보고서</a>`}
          </div>
          ${tab === 'assign' && current && html`<${ClassAssign} cls=${current} ver=${ver} academy=${info.academy_name} onChanged=${refresh} key=${current.id} />`}
          ${tab === 'students' && html`<${ClassStudents} sel=${sel} ver=${ver} classes=${classes} info=${info} focusId=${query.get('s')} onAdd=${() => setAddModal(true)} onCreds=${setCreds} onChanged=${refresh} key=${sel} />`}
          ${tab === 'watch' && current && html`<${ClassWatch} cls=${current} ver=${ver} key=${current.id} />`}
          ${tab === 'scores' && current && html`<${ClassScores} cls=${current} ver=${ver} key=${current.id} />`}
          ${tab === 'progress' && current && html`<${ClassProgress} cls=${current} key=${`p${current.id}`} />`}
          ${tab === 'exams' && current && html`<${ClassSchoolExams} cls=${current} key=${`e${current.id}`} />`}
          ${tab === 'voca' && current && html`<${VocaAdmin} cls=${current} info=${info} openId=${query.get('test')} key=${`v${current.id}`} />`}
          ${tab === 'listen' && current && html`<${ListenAdmin} view="class" cls=${current} key=${`l${current.id}`} />`}
          ${tab === 'grammar' && current && html`<${GrammarClass} cls=${current} openId=${query.get('asg')} key=${`g${current.id}${query.get('asg') || ''}`} />`}
          ${tab === 'focus' && current && html`<${ClassFocus} cls=${current} key=${`f${current.id}`} />`}
          ${tab === 'report' && current && html`<${ClassReport} cls=${current} p0=${query.get('p')} key=${`r${current.id}`} />`}`}
      </div>
    </div>
    ${clsModal && html`<${ClassModal} cls=${clsModal} onClose=${() => setClsModal(null)} onDelete=${delCls} onDone=${(id) => { refresh(); if (id) open(id, 'students'); }} />`}
    ${addModal && html`<${AddStudents} classes=${classes} defaultClass=${current ? current.id : ''} onClose=${() => setAddModal(false)} onDone=${(c) => { setCreds(c); refresh(); }} />`}
    ${creds && html`<${CredsModal} creds=${creds} info=${info} onClose=${() => setCreds(null)} />`}
  </div>`;
}

// ---------------------------------------------------------------- 듣기 평가 (강의 → 듣기, 반 → 듣기). 화면 코드는 필요할 때만 불러요
let listenMod = null;
function ListenAdmin({ view, id, cls }) {
  const [M, setM] = useState(listenMod);
  useEffect(() => {
    if (!listenMod) {
      import('./listen/admin.js')
        .then((m) => {
          listenMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div class=${view === 'class' ? '' : 'page'}><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${260} /></div>`;
  if (view === 'class') return html`<${M.ClassListen} cls=${cls} />`;
  return view === 'detail' ? html`<${M.ListenDetail} id=${id} />` : html`<${M.ListenLibrary} />`;
}

// ---------------------------------------------------------------- 강의 → 문법 (아이비 그래머). 화면 코드는 필요할 때만 불러요
let grammarMod = null;
function GrammarAdmin({ parts }) {
  const [M, setM] = useState(grammarMod);
  useEffect(() => {
    if (!grammarMod) {
      import('./grammar/admin.js')
        .then((m) => {
          grammarMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div class="page wide"><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${420} /></div>`;
  return html`<${M.GrammarAdmin} parts=${parts} />`;
}
// 반 → 문법: 낸 문법 문제지, 결과, 종이 답 넣기, 개념별 정답률
function GrammarClass({ cls, openId }) {
  const [M, setM] = useState(grammarMod);
  useEffect(() => {
    if (!grammarMod) {
      import('./grammar/admin.js')
        .then((m) => {
          grammarMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${260} /></div>`;
  return html`<${M.ClassGrammar} cls=${cls} openId=${openId} />`;
}

// ---------------------------------------------------------------- 반 → 단어 (아이비 보카마스터). 화면 코드는 필요할 때만 불러요
let vocaMod = null;
function VocaAdmin({ cls, info, openId, bookCode, dayTag }) {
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
  if (!M) return html`<div><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${260} /></div>`;
  if (dayTag !== undefined) return html`<${M.VocaTeacherBookDay} code=${bookCode} tag=${dayTag} />`;
  return html`<${M.VocaTeacher} cls=${cls} info=${info} openId=${openId} />`;
}

// ---------------------------------------------------------------- 반 → 딴 짓 경고: 공부하다 다른 앱으로 나간 기록과 되돌리기
const FOCUS_AREA = { lecture: '강의', listen: '듣기', voca: '단어', grammar: '문법', exam: '시험' };
function ClassFocus({ cls }) {
  const [days, setDays] = useState(14);
  const { data, loading, reload } = useAsync(() => api(`/api/admin/focus?class_id=${cls.id}&days=${days}`), [cls.id, days]);
  const undo = async (e) => {
    const reset = e.kind === 'reset';
    const ok = await confirmBox({
      title: reset ? '처음부터 다시 하게 한 것을 되돌릴까요?' : '이 경고를 지울까요?',
      body: reset ? (e.area === 'lecture' ? '옮겨 둔 시청 기록을 지금 기록과 다시 합쳐요. 다음에 나가면 다시 첫 경고부터 세요.' : '기록만 지워요. 학생이 다시 푼 것은 그대로예요.') : '이 경고는 세지 않아요. 다음에 나가면 다시 첫 경고예요.',
      ok: reset ? '되돌리기' : '경고 지우기',
    });
    if (!ok) return;
    try {
      await api(`/api/admin/focus/${e.id}/undo`, { method: 'POST', body: {} });
      toast(reset ? '되돌렸어요' : '경고를 지웠어요');
      reload(true);
    } catch (err) {
      toastErr(err);
    }
  };
  const list = data ? data.events : [];
  const away = (sec) => (sec >= 60 ? `${Math.round(sec / 60)}분` : `${sec}초`);
  return html`<div>
    <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap"><span class="faint" style="font-size:14px;flex:1;min-width:240px">강의 보기, 듣기 평가, 단어 공부, 문법 문제지, 단어 시험, 시험 중에 다른 앱이나 창으로 나갔다 온 기록이에요. 첫 번째는 경고, 두 번째는 그 단원을 처음부터 다시 해요. 설정에서 끌 수 있어요.</span>
      <${Seg} value=${days} onChange=${setDays} label="기간" options=${[[7, '7일'], [14, '14일'], [30, '30일']]} /></div>
    ${loading && !data ? html`<${Skel} h=${200} />` : !list.length ? html`<div class="panel"><${Empty} icon="eye" title="딴 짓 경고가 없어요">이 기간에 다른 앱으로 나간 학생이 없어요.</${Empty}></div>`
      : html`<ul class="panel rows">${list.map((e) => html`<li class="row" style="gap:10px;flex-wrap:wrap;opacity:${e.undone ? 0.5 : 1}">
          <span class=${`chip ${e.kind === 'reset' ? 'rose' : 'amber'}`}>${e.kind === 'reset' ? '처음부터' : '경고'}</span>
          <div style="flex:1;min-width:200px"><b>${e.name}</b> <span class="faint">${FOCUS_AREA[e.area]}</span> ${e.what}
            <div class="faint" style="font-size:12.5px">${fmtDate(e.created_at, true)}, ${away(e.away)} 나갔어요${e.device ? `, ${e.device}` : ''}${e.how === 'blur' ? ', 다른 창' : ''}${e.undone ? ', 되돌렸어요' : ''}</div></div>
          ${!e.undone && e.can_undo && html`<${Btn} kind="ghost" size="sm" onClick=${() => undo(e)}>${e.kind === 'reset' ? '되돌리기' : '경고 지우기'}</${Btn}>`}
        </li>`)}</ul>`}
  </div>`;
}

// ---------------------------------------------------------------- 레벨테스트 (반 → 레벨테스트). 화면 코드는 필요할 때만 불러요
let ltMod = null;
function LtPage({ id, info }) {
  const [M, setM] = useState(ltMod);
  useEffect(() => {
    if (!ltMod) {
      import('./lt/admin.js')
        .then((m) => {
          ltMod = m;
          setM(m);
        })
        .catch(toastErr);
    }
  }, []);
  if (!M) return html`<div><${Skel} h=${34} w="40%" mb=${20} /><${Skel} h=${260} /></div>`;
  return id ? html`<${M.LtDetail} id=${id} key=${id} info=${info} />` : html`<${M.LtHub} info=${info} />`;
}

// ---------------------------------------------------------------- 반 → 과제를 학생별로 보기 (11/11)
// 과제마다 '아직 안 끝낸 학생'을 보던 것을 뒤집어서, 학생마다 남은 숙제(강의, 문법, 듣기, 단어, 시험)를 모아요.
// 마감이 지난 숙제가 많은 학생부터. 학생 한 명에게(또는 부모님께) 보낼 카톡 글도 만들어요
const asgTitle = (a) => (hwKind(a) ? a.title : lecMain(a));
const asgKindName = (a) => (a.eval ? EVAL_NAME[a.eval] || '평가' : a.gr ? '문법 숙제' : a.ls ? '듣기 숙제' : a.vc ? '단어 시험' : a.ex ? '시험' : '강의');
// 숙제 삭제 (12/7 원장님: "여기서 지울 수 있게 해줘 … 물어보고 그냥 삭제하게", "한꺼번에 체크해서 한꺼번에도 지울 수 있게").
// 반에 낸 그 숙제 자체를 지워요(반 학생 모두의 앱에서 사라짐). 종류마다 남는 기록이 달라서 물을 때 알려 드려요.
const HW_DEL_NOTE = {
  '': '강의 시청 기록과 점수는 남아요.',
  gr: '문법 숙제는 학생들이 낸 답과 점수를 지우지 않고 학습 보고서와 반 분석(숙달도)에 남겨 둬요.',
  ls: '듣기는 학생들이 푼 기록이 남아요.',
  ex: '시험은 이미 낸 답안과 점수가 남아요.',
  vc: '단어 시험은 응시 기록을 지우지 않고 따로 보관해요. 복습 기록과 오답 기록도 그대로예요.',
};
const delHwOne = (a) => {
  const k = hwKind(a);
  if (k === 'gr') return api(`/api/admin/gr/asg/${a.gr_id}`, { method: 'DELETE' });
  if (k === 'ls') return api('/api/admin/listen/unassign', { method: 'POST', body: { class_id: a.class_id, test_id: a.test_id } });
  if (k === 'ex') return api(`/api/admin/exams/${a.exam_id}/classes/${a.class_id}`, { method: 'DELETE' });
  if (k === 'vc') return api(`/api/voca/doc?path=${encodeURIComponent(a.path)}`, { method: 'DELETE' });
  return api(`/api/admin/assignments/${a.id}`, { method: 'DELETE' });
};
// 묻고 지워요. 지운 것이 하나라도 있으면 true
async function deleteHws(list, className) {
  if (!list.length) return false;
  const names = list.slice(0, 5).map((a) => `「${asgTitle(a)}」`).join(', ') + (list.length > 5 ? ` 외 ${list.length - 5}개` : '');
  const notes = [...new Set(list.map((a) => HW_DEL_NOTE[hwKind(a)]))].join(' ');
  if (!(await confirmBox({ title: list.length > 1 ? `숙제 ${list.length}개를 삭제하시겠습니까?` : '이 숙제를 삭제하시겠습니까?', body: `${className || list[0].class_name || '이 반'} 학생 모두의 앱에서 ${names}이(가) 사라져요. ${notes}`, ok: '삭제', danger: true }))) return false;
  let ok = 0;
  const bad = [];
  for (const a of list) {
    try {
      await delHwOne(a);
      ok += 1;
    } catch {
      bad.push(asgTitle(a));
    }
  }
  if (bad.length) toast(`${ok}개를 삭제했어요. 삭제하지 못한 숙제: ${bad.join(', ')}`);
  else toast(ok > 1 ? `숙제 ${ok}개를 삭제했어요` : '숙제를 삭제했어요');
  return ok > 0;
}
// 이 학생이 이 숙제에서 아직 할 것
function needOf(a, p, st) {
  const m = a.mastery;
  if (a.gr || a.ls || a.vc) {
    if (p.step === 'stuck') return '세 번 풀었지만 기준 아래예요';
    if (p.step === 'working' && m) return `기준 ${m.master}점 아래라 다시 풀어야 해요`;
    if (p.step === 'dictation') return '틀린 문항 받아쓰기가 남았어요';
    // 이전 서버 응답에 이름만 있으면 누구의 풀이 상태인지 단정하지 않아요.
    if (!p.step && [m?.stuck, m?.working, a.dleft].some((names) => names?.includes(p.name))) return '제출 상태를 확인해 주세요';
    return a.vc ? '시험을 안 봤어요' : '아직 안 풀었어요';
  }
  if (a.ex) return '시험을 안 봤어요';
  const left = [!p.watched ? (p.percent > 0 ? `강의를 ${p.percent}%까지 봤어요` : '강의를 안 봤어요') : '', st.hw != null && !p.hw ? (p.watched ? '숙제를 안 냈어요' : '숙제도 내야 해요') : ''].filter(Boolean);
  return left.join(', ') || '아직 안 끝냈어요';
}
function studentReminderText(s, academy) {
  const lines = [`[${academy}] ${s.name} 학생 숙제 안내`, `아직 끝내지 않은 숙제가 ${s.items.length}개 있어요.${s.late ? ` 그 가운데 ${s.late}개는 마감이 지났어요.` : ''}`];
  s.items.slice(0, 12).forEach((it, i) => lines.push(`${i + 1}. ${asgKindName(it.a)} 「${asgTitle(it.a)}」${it.a.due_at ? (it.late ? ` (마감 ${fmtDate(it.a.due_at)}, 지났어요)` : ` (${fmtDate(it.a.due_at)}까지)`) : ''}: ${it.need}`));
  if (s.items.length > 12) lines.push(`그 밖에 ${s.items.length - 12}개가 더 있어요.`);
  lines.push(`강의실: ${location.origin}`);
  return lines.join('\n');
}
// 반 단톡방에 올릴 공통 안내: 이름·개수 없이 (GPT PR606: 이름과 미완료 개수도 개인 학습 상태예요). 학생별 내용은 학생별 글에만
function classReminderText(academy) {
  return [`[${academy}] 숙제 안내`, '아직 끝내지 않은 숙제가 있으면 학생 앱에서 확인하고 마감 전에 끝내 주세요.', `강의실: ${location.origin}`].join('\n');
}
// 여러 학생에게 보내기 (IMPROVE 다음 할 일 6): 학생을 고르고 '차례로 보내기'를 누르면 한 명씩 공유 창(휴대폰) 또는 복사(컴퓨터)를 하고 다음 학생으로 넘어가요.
// 카톡은 채팅방마다 따로 보내야 해서, 여러 학생 글을 한 글로 이어 붙이지 않아요.
// 보내는 중에는 다른 단추를 막고, 끝난 응답은 지금 차례(작업 번호·학생)와 맞을 때만 반영해요 (GPT PR606: 그만·건너뛰기 뒤 늦은 응답이 차례를 되돌리던 것).
// 공유를 취소했거나 복사를 못 했으면 같은 학생에 머물러요.
function AsgByStudent({ live, cls, academy, onDeleted, incomplete = false }) {
  const stu = useAsync(() => api(`/api/admin/students?class_id=${cls.id}`).catch(() => ({ students: [] })), [cls.id]);
  const [more, setMore] = useState(() => new Set());
  // 고르기 (12/7 원장님: "맨 위의 네모를 누르면 그냥 다 골라지고 … 안내를 보낼껀지 지울껀지 이것만 메뉴로").
  // 학생 줄의 숙제마다 고르고(학생 번호|숙제 번호), 학생 이름 옆 네모는 그 학생 숙제를 모두, 맨 위 네모는 전부 골라요.
  // 메뉴 두 개: 안내 보내기(고른 숙제가 있는 학생에게 차례로) · 삭제(고른 숙제, 하나면 하나만)
  const [sel, setSel] = useState(() => new Set());
  const [queue, setQueue] = useState(null); // { ids, keys, i, job }
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const jobRef = useRef(0);
  const startQueue = (ids) => { jobRef.current += 1; setSending(false); setQueue(ids.length ? { ids, keys: new Set(picked), i: 0, job: jobRef.current } : null); };
  const stopQueue = () => { jobRef.current += 1; setSending(false); setQueue(null); };
  // 반을 바꾸면 고른 것과 보내던 차례를 지워요
  useEffect(() => { setSel(new Set()); stopQueue(); }, [cls.id]);
  const nowS = Date.now() / 1000;
  const by = new Map();
  // 마감한 문법 숙제는 이제 낼 수 없어서 빼요
  const active = live.filter((a) => !(a.gr && a.closed));
  const shortRoster = active.some(({ stats }) => stats && stats.total - stats.done > (stats.pending?.length || 0));
  const partial = incomplete || shortRoster;
  for (const a of active) {
    const st = a.stats || {};
    for (const p of st.pending || []) {
      if (!by.has(p.id)) by.set(p.id, { id: p.id, name: p.name, items: [] });
      by.get(p.id).items.push({ a, late: !!(a.due_at && a.due_at < nowS), need: needOf(a, p, st) });
    }
  }
  const rows = [...by.values()]
    .map((x) => ({ ...x, items: x.items.sort((i, j) => (i.a.due_at || 9e12) - (j.a.due_at || 9e12)), late: x.items.filter((i) => i.late).length }))
    .sort((x, y) => y.late - x.late || y.items.length - x.items.length || x.name.localeCompare(y.name, 'ko'));
  const all = (stu.data && stu.data.students) || [];
  const clear = partial ? [] : all.filter((x) => !by.has(x.id));
  const lateN = rows.filter((x) => x.late > 0).length;
  const open = (a) => go(hwKind(a) ? hwPath(a) : `/lecture/${a.lecture_id}`);
  const keyOf = (x, it) => `${x.id}|${it.a.id}`;
  const keysOf = (x) => x.items.map((it) => keyOf(x, it));
  const allKeys = rows.flatMap(keysOf);
  const lateKeys = rows.flatMap((x) => x.items.filter((i) => i.late).map((it) => keyOf(x, it)));
  // 지금 목록에 없는 것(끝냈거나 지운 숙제)은 세지 않아요
  const picked = allKeys.filter((k) => sel.has(k));
  const chosen = rows.filter((x) => keysOf(x).some((k) => sel.has(k))); // 안내를 보낼 학생 (목록 차례대로)
  const hwOf = new Map(rows.flatMap((x) => x.items.map((it) => [keyOf(x, it), it.a])));
  const selHws = [...new Map(picked.map((k) => [String(hwOf.get(k).id), hwOf.get(k)])).values()]; // 지울 숙제 (같은 숙제는 한 번)
  const setKeys = (keys, on) => setSel((m) => { const n = new Set(m); for (const k of keys) { if (on) n.add(k); else n.delete(k); } return n; });
  const flipKey = (k) => setKeys([k], !sel.has(k));
  const allOn = allKeys.length > 0 && picked.length === allKeys.length;
  const removeHws = async () => {
    if (deleting || !selHws.length) return;
    setDeleting(true);
    const done = await deleteHws(selHws, cls.name);
    setDeleting(false);
    if (done) {
      setSel(new Set());
      if (onDeleted) onDeleted();
    }
  };
  // 안내를 시작할 때 고른 숙제 중 지금도 남은 것만 적어요.
  const qStudent = queue && rows.find((x) => x.id === queue.ids[queue.i]);
  const qItems = qStudent?.items.filter((it) => queue.keys.has(keyOf(qStudent, it))) || [];
  const qRow = qItems.length > 0 ? { ...qStudent, items: qItems, late: qItems.filter((it) => it.late).length } : null;
  useEffect(() => { if (queue && !qRow && !sending) setQueue(queue.i + 1 < queue.ids.length ? { ...queue, i: queue.i + 1 } : null); }, [queue, !!qRow, sending]);
  const sendNext = async () => {
    if (!qRow || sending) return;
    const job = queue.job, at = queue.i, id = qRow.id, n = queue.ids.length;
    setSending(true);
    const r = await shareText(studentReminderText(qRow, academy));
    if (jobRef.current !== job) return; // 그만·새 차례·반 바꾸기 뒤의 늦은 응답은 버려요
    setSending(false);
    if (r === 'cancel' || r === 'failed') return; // 같은 학생에 머물러요 (다시 누를 수 있어요)
    setQueue((q) => (!q || q.job !== job || q.i !== at || q.ids[at] !== id ? q : at + 1 >= n ? null : { ...q, i: at + 1 }));
    if (at + 1 >= n) toast(`${n}명에게 보낼 글을 모두 넘겼어요`);
  };
  const skip = () => { if (!sending) setQueue((q) => (q && q.i + 1 < q.ids.length ? { ...q, i: q.i + 1 } : null)); };
  // 보내는 중에는 차례 안내만, 아니면 고르기와 메뉴 (GPT PR606: 한 명만 남아도 차례와 그만 단추는 보여요)
  const bar = (queue || rows.length > 0) && html`<div class="sh-bulk">
    ${queue && qRow ? html`<div class="notice"><${Icon} name="send" /><div style="flex:1;min-width:0"><b>${queue.i + 1}/${queue.ids.length} ${qRow.name}</b> 학생에게 보낼 차례예요.
        <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><${Btn} size="sm" kind="primary" icon="send" busy=${sending} onClick=${sendNext}>${qRow.name} 카톡으로 보내기</${Btn}>
        ${queue.i + 1 < queue.ids.length && html`<${Btn} size="sm" kind="ghost" disabled=${sending} onClick=${skip}>이 학생 건너뛰기</${Btn}>`}
        <${Btn} size="sm" kind="ghost" onClick=${stopQueue}>그만</${Btn}></div></div></div>`
      : html`<div class="row sh-menu" style="gap:6px 10px;flex-wrap:wrap;align-items:center">
        <label class="sh-all"><input type="checkbox" checked=${allOn} ref=${(el) => { if (el) el.indeterminate = picked.length > 0 && !allOn; }} onChange=${() => setKeys(allKeys, !allOn)} />${partial ? '불러온 목록 전체' : '전체'}</label>
        ${lateKeys.length > 0 && html`<button class="btn link" onClick=${() => setSel(new Set(lateKeys))}>마감 지난 것만</button>`}
        ${picked.length > 0 && html`<span class="muted num" style="font-size:13px">${chosen.length}명, 숙제 ${selHws.length}개 골랐어요</span>`}
        <span class="spacer"></span>
        <${Btn} size="sm" kind="soft" icon="send" disabled=${!chosen.length || deleting} onClick=${() => startQueue(chosen.map((x) => x.id))}>안내 보내기${chosen.length ? ` (${chosen.length}명)` : ''}</${Btn}>
        <${Btn} size="sm" kind="danger" icon="trash" busy=${deleting} disabled=${!selHws.length} onClick=${removeHws}>삭제${selHws.length ? ` (${selHws.length}개)` : ''}</${Btn}>
        <${Btn} size="sm" kind="ghost" icon="copy" title="이름과 숙제 수 없이 '학생 앱에서 확인해 주세요'만 담은 글이에요" onClick=${() => copyText(classReminderText(academy), '복사했어요. 반 단톡방에 붙여 넣어 주세요')}>단톡방 공통 안내 복사</${Btn}>
      </div>`}</div>`;
  return html`<div class="stack lg">
    <div class="notice"><${Icon} name="users" /><div style="flex:1;min-width:0"><b>${all.length ? `학생 ${all.length}명 가운데 ` : ''}${partial ? '불러온 목록에서 ' : ''}남은 숙제가 있는 학생 ${rows.length}명${lateN ? `, 마감이 지난 숙제가 있는 학생 ${lateN}명` : ''}</b>
      ${clear.length > 0 && html`<div class="muted" style="font-size:13px">모두 끝낸 학생: ${clear.map((x) => x.name).join(', ')}</div>`}</div></div>
    ${shortRoster && html`<div class="notice" role="status"><${Icon} name="info" /><div>일부 숙제의 미완료 학생 명단이 다 표시되지 않았어요. 전체 선택은 불러온 목록에만 적용돼요.</div></div>`}
    ${rows.length === 0 ? html`<div class="panel"><${Empty} icon=${partial ? 'info' : 'checkCircle'} title=${partial ? '불러온 숙제에는 남은 항목이 없어요' : '남은 숙제가 있는 학생이 없어요'}>${partial ? '아직 불러올 숙제가 있어요.' : '모두 끝냈어요.'}</${Empty}></div>`
      : html`${bar}<section class="panel"><ul class="rows">${rows.map((x) => {
        const shown = more.has(x.id) ? x.items : x.items.slice(0, 5);
        const ks = keysOf(x);
        const on = ks.filter((k) => sel.has(k)).length;
        return html`<li class=${`stu-hw${queue && queue.ids[queue.i] === x.id ? ' sh-now' : ''}`} key=${x.id}>
          <div class="sh-top"><input type="checkbox" class="sh-pick" aria-label=${`${x.name} 숙제 모두 고르기`} checked=${on === ks.length} ref=${(el) => { if (el) el.indeterminate = on > 0 && on < ks.length; }} onChange=${() => setKeys(ks, on !== ks.length)} /><a class="sh-name" href=${`#/classes/${cls.id}/students?s=${x.id}`}>${x.name}</a>
            ${x.late > 0 && html`<span class="chip rose">마감 지남 ${x.late}</span>`}<span class="muted num">남은 숙제 ${x.items.length}개</span></div>
          <ul class="sh-items">${shown.map((it) => {
            const d = dueLabel(it.a.due_at);
            const k = keyOf(x, it);
            return html`<li class=${it.late ? 'late' : ''}><input type="checkbox" class="sh-hwpick" aria-label=${`${x.name} ${asgTitle(it.a)} 고르기`} checked=${sel.has(k)} onChange=${() => flipKey(k)} />
              <button class="sh-open" onClick=${() => open(it.a)}>
              <span class="chip board">${hwKind(it.a) ? HW_KIND[hwKind(it.a)][0] : '강의'}</span>${it.a.eval ? html`<span class="chip amber">${EVAL_NAME[it.a.eval] || '평가'}</span>` : null}
              <b class="ellipsis">${asgTitle(it.a)}</b><span class="nd">${it.need}</span>
              ${d ? html`<span class=${`chip ${d.tone}`}>${d.text}</span>` : html`<span class="chip">마감 없음</span>`}</button></li>`;
          })}</ul>
          ${x.items.length > shown.length && html`<button class="btn link sh-more" onClick=${() => setMore((m) => new Set([...m, x.id]))}>남은 ${x.items.length - shown.length}개도 보기</button>`}
        </li>`;
      })}</ul></section>`}
  </div>`;
}

function ClassAssign({ cls, ver, academy, onChanged }) {
  const assignments = useAsync(() => api(`/api/admin/assignments?class_id=${cls.id}`), [cls.id, ver]);
  const { data, reload } = assignments;
  // 아이비 그래머 숙제(문법 문제지)도 같은 목록에 '문법'으로 보여요. 결과와 채점은 반 → 문법에서
  const grq = useAsync(() => api(`/api/admin/gr/asg?class_id=${cls.id}`), [cls.id, ver]);
  // 듣기 숙제와 단어 시험도 '듣기', '단어'로 (11/11). 결과는 반 → 듣기, 반 → 단어에서
  const hwq = useAsync(() => api(`/api/admin/homework?class_id=${cls.id}`), [cls.id, ver]);
  const [vocaPages, setVocaPages] = useState(null);
  const [readingVoca, setReadingVoca] = useState(false);
  const [editA, setEditA] = useState(null);
  const [editG, setEditG] = useState(null);
  const [editH, setEditH] = useState(null);
  const [bulkDue, setBulkDue] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  // 과제별로 보기, 학생별로 보기 (고른 것을 기억해요)
  const [view, setViewState] = useState(() => {
    try {
      return localStorage.getItem('ivy.asgview') === 'stu' ? 'stu' : 'asg';
    } catch {
      return 'asg';
    }
  });
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem('ivy.asgview', v);
    } catch {
      /* 기억하지 못해도 괜찮아요 */
    }
  };
  useEvent('ivy:assigned', () => {
    reload(true);
    grq.reload(true);
    hwq.reload(true);
  });
  // 목록에서 지우기(정리): 선생님 과제 목록과 오늘 화면에서만 빠지고, 학생 앱은 그대로예요
  const close = async (list, closed = true) => {
    setBusy(true);
    try {
      await api('/api/admin/assignments/close', { method: 'POST', body: { ids: list.map((a) => a.id), closed } });
      toast(!closed ? '다시 목록에 보여요' : list.length > 1 ? `숙제 ${list.length}개를 목록에서 지웠어요` : '목록에서 지웠어요. 학생 앱은 그대로예요');
      reload(true);
      onChanged();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  // 숙제를 지운 뒤 강의·문법·듣기·단어·시험 목록을 모두 다시 읽어요
  const refreshAll = () => {
    reload(true);
    grq.reload(true);
    hwq.reload(true);
    setVocaPages(null);
    onChanged();
  };
  const del = async (a) => {
    if (await deleteHws([a], cls.name)) refreshAll();
  };
  const homeworkSources = [[assignments, '강의'], [grq, '문법'], [hwq, '듣기, 단어, 시험']];
  if (homeworkSources.some(([query]) => query.loading && !query.data)) return html`<${Skel} h=${90} /><${Skel} h=${90} />`;
  const missing = homeworkSources.filter(([query]) => query.error);
  const loadNotice = missing.length > 0 && html`<div class="notice" role="status"><${Icon} name="info" />
    <div style="flex:1">불러오지 못한 숙제가 있어요. ${missing.map(([, name]) => name).join(', ')} 숙제를 다시 불러와 주세요.</div>
    <${Btn} size="sm" kind="ghost" onClick=${() => missing.forEach(([query]) => query.reload())}>다시 불러오기</${Btn}></div>`;
  const list = data ? data.assignments : [];
  const lecLive = list.filter((a) => !a.closed_at);
  const grs = ((grq.data && grq.data.list) || []).map((x) => ({ ...x, id: `g${x.id}`, gr_id: x.id, gr: true, class_id: cls.id, class_name: cls.name, class_color: cls.color, picked: x.only || x.schools ? 1 : 0, stats: { total: x.total, done: x.done, pending: x.pending } }));
  // 숙제를 새로 내거나 마감을 바꿔 첫 목록이 바뀌면, 그 목록의 다음 위치부터 다시 읽어요.
  const moreVoca = vocaPages?.source === hwq.data ? vocaPages : null;
  const vocaNext = moreVoca ? moreVoca.next : hwq.data?.voca_next;
  const incomplete = missing.length > 0 || Boolean(vocaNext);
  const hws = [...(hwq.data?.list || []), ...(moreVoca?.items || [])];
  const readMoreVoca = async () => {
    setReadingVoca(true);
    try {
      const r = await api(`/api/admin/homework?class_id=${cls.id}&before=${encodeURIComponent(JSON.stringify(vocaNext))}`);
      setVocaPages({ source: hwq.data, next: r.voca_next, items: [...(moreVoca?.items || []), ...r.list] });
    } catch (e) {
      toastErr(e);
    } finally {
      setReadingVoca(false);
    }
  };
  const vocaNotice = (vocaNext || moreVoca) && html`<div class="notice"><${Icon} name="info" /><div aria-live="polite">단어 시험 ${hws.filter((a) => a.vc).length}개를 보여요.</div>
    ${vocaNext && html`<${Btn} size="sm" kind="ghost" busy=${readingVoca} onClick=${readMoreVoca}>이전 단어 시험 더 보기</${Btn}>`}</div>`;
  const live = [...lecLive, ...grs, ...hws];
  const closed = list.filter((a) => a.closed_at).sort((a, b) => b.closed_at - a.closed_at);
  const nowS = Date.now() / 1000;
  const isFinished = (a) => a.stats && a.stats.total > 0 && a.stats.done === a.stats.total;
  const finished = lecLive.filter(isFinished);
  // 문법 숙제는 마감했으면(closed) 마감 지난 쪽에 둬요
  const isPast = (a) => (a.gr && a.closed) || (a.due_at && a.due_at < nowS);
  const open = live.filter((a) => !isPast(a)).sort((a, b) => (a.due_at || 9e12) - (b.due_at || 9e12));
  const past = live.filter(isPast).sort((a, b) => (b.due_at || 0) - (a.due_at || 0));
  const row = (a) => html`<${AsgRow} a=${a} academy=${academy} showClass=${false} onClick=${() => go(`/lecture/${a.lecture_id}`)}
    actions=${html`<span class="asg-acts">${isFinished(a) && html`<button class="btn soft sm" disabled=${busy} onClick=${(e) => { e.stopPropagation(); close([a]); }}><${Icon} name="check" size="sm" />목록에서 지우기</button>`}
      <button class="btn ghost icon sm" title="마감, 받을 학생 고치기" aria-label="숙제 고치기" onClick=${(e) => { e.stopPropagation(); setEditA(a); }}><${Icon} name="pencil" size="sm" /></button>
      ${!isFinished(a) && html`<button class="btn ghost icon sm" title="목록에서 지우기 (학생 앱은 그대로)" aria-label="목록에서 지우기" disabled=${busy} onClick=${(e) => { e.stopPropagation(); close([a]); }}><${Icon} name="x" size="sm" /></button>`}</span>`} />`;
  const grRow = (a) => html`<${AsgRow} a=${a} academy=${academy} showClass=${false} onClick=${() => go(grPath(a))}
    actions=${html`<span class="asg-acts"><button class="btn ghost icon sm" title="마감 고치기" aria-label="문법 숙제 마감 고치기" onClick=${(e) => { e.stopPropagation(); setEditG(a); }}><${Icon} name="pencil" size="sm" /></button></span>`} />`;
  const hwRow = (a) => html`<${AsgRow} a=${a} academy=${academy} showClass=${false} onClick=${() => go(hwPath(a))}
    actions=${html`<span class="asg-acts"><button class="btn ghost icon sm" title="마감 고치기" aria-label=${`${HW_KIND[hwKind(a)][0]} 숙제 마감 고치기`} onClick=${(e) => { e.stopPropagation(); setEditH(a); }}><${Icon} name="pencil" size="sm" /></button></span>`} />`;
  const anyRow = (a) => (a.gr ? grRow(a) : a.ls || a.vc || a.ex ? hwRow(a) : row(a));
  const closedBox = closed.length > 0 && html`<section class="panel asg-closed">
    <button class="panel-h asg-closed-h" aria-expanded=${showClosed} onClick=${() => setShowClosed(!showClosed)}><h2>목록에서 지운 숙제</h2><span class="count num">${closed.length}</span><span class="spacer"></span>
      <span class="faint" style="font-size:13px;font-weight:500">학생 앱에는 그대로 있어요</span><${Icon} name=${showClosed ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
    ${showClosed && html`<ul class="rows">${closed.map((a) => html`<li class="row asg-cl">
      <div style="flex:1;min-width:0"><b class="ellipsis" style="display:block">${a.title}</b><span class="faint num" style="font-size:12.5px">${a.due_at ? `마감 ${fmtDate(a.due_at)}, ` : ''}${fmtDate(a.closed_at)}에 지움</span></div>
      <button class="btn ghost sm" disabled=${busy} onClick=${() => close([a], false)}><${Icon} name="undo" size="sm" />다시 보이기</button>
      <button class="btn ghost icon sm" title="학생 앱에서도 지우기" aria-label="학생 앱에서도 지우기" onClick=${() => del(a)}><${Icon} name="trash" size="sm" /></button></li>`)}</ul>`}
  </section>`;
  if (!live.length) {
    return html`<div class="stack lg">${loadNotice}${vocaNotice}<div class="panel"><${Empty} icon="send" title=${incomplete ? '지금 불러온 숙제가 없어요' : closed.length ? '진행 중인 숙제가 없어요' : '이 반에 낸 숙제가 없어요'} action=${html`<${Btn} kind="soft" icon="send" onClick=${() => openAssign({ classId: cls.id, onDone: onChanged })}>숙제 내기</${Btn}>`}>${incomplete ? '불러오기를 마치면 전체를 확인할 수 있어요.' : '완성된 강의를 숙제로 내면 학생 앱에 바로 나타나요.'}</${Empty}></div>${closedBox}</div>`;
  }
  return html`<div class="stack lg">
    ${loadNotice}
    <div class="row asg-tools"><${Seg} value=${view} onChange=${setView} label="보기 방식" options=${[['asg', '숙제별'], ['stu', '학생별']]} /><span class="spacer"></span><${Btn} size="sm" kind="ghost" icon="clipboardCheck" title="그 기간에 숙제로 낸 단원에서 숙제와 다른 문제로 주간, 월간 평가를 만들어 내요" onClick=${() => openEval({ classId: cls.id, onDone: onChanged })}>주간, 월간 평가 내기</${Btn}>
      ${live.length > 1 && html`<${Btn} size="sm" kind="ghost" icon="calendar" onClick=${() => setBulkDue(true)}>마감 한꺼번에 바꾸기</${Btn}>`}</div>
    ${vocaNotice}
    ${view === 'stu' ? html`<${AsgByStudent} live=${live} cls=${cls} academy=${academy} onDeleted=${refreshAll} incomplete=${incomplete} />` : null}
    ${view === 'asg' && finished.length > 0 && html`<div class="notice asg-done-bar"><${Icon} name="checkCircle" /><div style="flex:1;min-width:0"><b>다 끝낸 숙제가 ${finished.length}개 있어요</b><div class="muted" style="font-size:13px">반 학생 모두 강의를 다 보고 숙제까지 냈어요. 목록에서 지워도 학생 앱에는 그대로 있어서 다시 볼 수 있어요.</div></div>
      <${Btn} size="sm" icon="check" busy=${busy} onClick=${() => close(finished)}>${finished.length > 1 ? '모두 목록에서 지우기' : '목록에서 지우기'}</${Btn}></div>`}
    ${view === 'asg' && open.length > 0 && html`<section class="panel"><div class="panel-h"><h2>진행 중</h2><span class="count num">${open.length}</span></div><ul class="rows">${open.map(anyRow)}</ul></section>`}
    ${view === 'asg' && past.length > 0 && html`<section class="panel"><div class="panel-h"><h2>마감 지난 숙제</h2><span class="count num">${past.length}</span></div><ul class="rows">${past.map(anyRow)}</ul></section>`}
    ${view === 'asg' ? closedBox : null}
    ${editA && html`<${DueModal} a=${editA} onClose=${() => setEditA(null)} onDone=${() => reload(true)} />`}
    ${editG && html`<${GrDueModal} a=${editG} onClose=${() => setEditG(null)} onDone=${() => grq.reload(true)} />`}
    ${editH && html`<${HwDueModal} a=${editH} onClose=${() => setEditH(null)} onDone=${() => hwq.reload(true)} />`}
    ${bulkDue && html`<${BulkDueModal} list=${live} onClose=${() => setBulkDue(false)} onDone=${() => { reload(true); grq.reload(true); hwq.reload(true); onChanged(); }} />`}
  </div>`;
}

// 과제 여러 개의 마감을 한꺼번에 바꾸기: 지금 마감이 같은 과제끼리 묶어 보여 줘요 (같은 날 낸 강의를 한 번에 고르기 쉽게)
function BulkDueModal({ list, onClose, onDone }) {
  const [sel, setSel] = useState(() => new Set());
  const [due, setDue] = useState(daysLater(7));
  const [noDue, setNoDue] = useState(false);
  const [busy, setBusy] = useState(false);
  const groups = [];
  for (const a of [...list].sort((x, y) => (x.due_at || 9e12) - (y.due_at || 9e12) || y.created_at - x.created_at)) {
    const k = a.due_at ? ymd(new Date(a.due_at * 1000)) : '';
    const g = groups.find((x) => x[0] === k);
    if (g) g[1].push(a);
    else groups.push([k, [a]]);
  }
  const flip = (id) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const setAll = (g, on) => {
    const n = new Set(sel);
    for (const a of g) on ? n.add(a.id) : n.delete(a.id);
    setSel(n);
  };
  const save = async () => {
    setBusy(true);
    try {
      await api('/api/admin/assignments/due', { method: 'POST', body: { ...hwDueBody(list.filter((a) => sel.has(a.id))), ids: [...sel].filter((x) => typeof x === 'number'), due_at: noDue || !due ? null : endOfDay(due) } });
      toast(`숙제 ${sel.size}개의 마감을 바꿨어요`);
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="마감 한꺼번에 바꾸기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} disabled=${!sel.size} onClick=${save}>${sel.size ? `${sel.size}개 마감 바꾸기` : '숙제를 골라 주세요'}</${Btn}>`}>
    <div class="stack">
      <div class="lec-pick"><div class="row" style="gap:10px"><span class="faint" style="font-size:13px">바꿀 숙제를 골라 주세요</span><span class="spacer"></span>
        ${sel.size > 0 ? html`<span class="lp-n num">${sel.size}개 고름</span><button type="button" class="btn link" onClick=${() => setSel(new Set())}>모두 빼기</button>`
          : html`<button type="button" class="btn link" onClick=${() => setAll(list, true)}>모두 고르기</button>`}</div>
        <div class="lp-list">${groups.map(([k, g]) => {
          const n = g.filter((a) => sel.has(a.id)).length;
          return html`<div class="lp-g set"><div class="lp-h"><span class="ellipsis">${k ? `지금 마감 ${fmtDate(endOfDay(k))}` : '지금 마감 없음'}</span><span class="faint num">${n ? `${n}/${g.length}` : g.length}</span><span class="spacer"></span>
              <button type="button" class="btn link" onClick=${() => setAll(g, n < g.length)}>${n < g.length ? '모두 고르기' : '모두 빼기'}</button></div>
            ${g.map((a) => html`<label class=${`lp-row ${sel.has(a.id) ? 'on' : ''}`}><input type="checkbox" checked=${sel.has(a.id)} onChange=${() => flip(a.id)} />
              <span class="lp-tx"><span class="lp-t">${hwChip(a, 'lp-chip')}${lecMain(a)}</span>${lecSub(a) && html`<span class="lp-src">${lecSub(a)}</span>`}</span>
              ${a.picked ? html`<span class="lp-m">${pickedText(a, (a.stats && a.stats.total) || 0)}</span>` : null}</label>`)}</div>`;
        })}</div></div>
      <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />
    </div></${Modal}>`;
}

// 반 → 보고서 (11/10): 주간, 월간 학습 보고서를 학생마다 A4 한 장으로 (부모님께 보낼 PDF). 보고서 화면은 /report (assets/report/page.js)
const RP_PAD = (n) => String(n).padStart(2, '0');
const rpYmd = (d) => `${d.getFullYear()}-${RP_PAD(d.getMonth() + 1)}-${RP_PAD(d.getDate())}`;
function reportPeriods(p) {
  const now = new Date();
  const out = [];
  if (p === 'm') {
    for (let i = 0; i < 6; i++) {
      const s = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push([rpYmd(s), i === 0 ? `이번 달 (${s.getMonth() + 1}월)` : i === 1 ? `지난달 (${s.getMonth() + 1}월)` : `${s.getFullYear()}년 ${s.getMonth() + 1}월`]);
    }
    return out;
  }
  const dow = (now.getDay() + 6) % 7;
  for (let i = 0; i < 8; i++) {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow - 7 * i);
    const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    const lbl = `${s.getMonth() + 1}/${s.getDate()}~${e.getMonth() + 1}/${e.getDate()}`;
    out.push([rpYmd(s), i === 0 ? `이번 주 (${lbl})` : i === 1 ? `지난주 (${lbl})` : `${s.getMonth() + 1}월 ${Math.ceil(s.getDate() / 7)}주 (${lbl})`]);
  }
  return out;
}
// 처음 고르는 기간: 주말이면 이번 주, 주중이면 지난주. 월간은 5일까지 지난달, 그 뒤로 이번 달
const reportDefault = (p) => {
  const t = new Date();
  return reportPeriods(p)[p === 'm' ? (t.getDate() <= 5 ? 1 : 0) : t.getDay() === 6 || t.getDay() === 0 ? 0 : 1][0];
};
function ClassReport({ cls, p0 }) {
  const [p, setP] = useState(p0 === 'm' ? 'm' : 'w');
  const [d, setD] = useState(() => reportDefault(p0 === 'm' ? 'm' : 'w'));
  const stu = useAsync(() => api(`/api/admin/students?class_id=${cls.id}`), [cls.id]);
  const list = (stu.data && stu.data.students) || [];
  const opts = reportPeriods(p);
  const setKind = (k) => {
    setP(k);
    setD(reportDefault(k));
  };
  const open = (u) => window.open(`/report#c=${cls.id}&p=${p}&d=${d}&u=${u}`, '_blank', 'noopener');
  return html`<div class="stack lg">
    <section class="panel">
      <div class="panel-h"><h2>학습 보고서</h2><span class="count">부모님께 보낼 PDF</span></div>
      <div class="panel-b stack">
        <p class="muted" style="margin:0;font-size:14px;line-height:1.6">학생마다 A4 한 장으로 공부한 날, 단어(앱 시험과 종이 시험), 강의 숙제, 듣기, 문법, 시험을 그래프와 색으로 보여 줘요. 기록이 없는 영역은 빠져요. 보고서 화면에서 선생님 한마디를 적고 'PDF로 저장'을 누르면 돼요.</p>
        <div class="row wrap" style="gap:12px;align-items:flex-end">
          <div class="field" style="margin:0"><label>보고서</label><${Seg} value=${p} onChange=${setKind} options=${[['w', '주간'], ['m', '월간']]} label="보고서 종류" /></div>
          <div class="field" style="margin:0;min-width:220px"><label>기간</label><select class="input" value=${d} onChange=${(e) => setD(e.target.value)}>${opts.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select></div>
          <${Btn} kind="primary" icon="printer" onClick=${() => open('all')} disabled=${!list.length}>학생 모두 보고서 열기</${Btn}>
        </div>
        <div class="hint">종이로 본 단어 시험은 반 → 단어 → 시험에서 틀린 번호나 개수를 넣으면 보고서에 들어가요.</div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-h"><h2>학생마다 따로</h2><span class="count num">${list.length}명</span></div>
      ${stu.loading && !stu.data ? html`<div class="panel-b"><${Skel} h=${60} /></div>` : list.length ? html`<ul class="rows">${list.map((s) => html`<li class="row" key=${s.id}>
          <div style="flex:1;min-width:0"><b>${s.name}</b>${s.school ? html`<span class="faint" style="margin-left:8px;font-size:13px">${s.school}</span>` : null}</div>
          <button class="btn ghost sm" onClick=${() => open(s.id)}><${Icon} name="fileText" size="sm" />보고서</button></li>`)}</ul>`
        : html`<div class="panel-b"><${Empty} icon="users" title="이 반에 학생이 없어요" /></div>`}
    </section>
  </div>`;
}

// 문법 숙제 마감 고치기 (결과와 채점, 정답 다시 담기는 반 → 문법에서)
function GrDueModal({ a, onClose, onDone }) {
  const [due, setDue] = useState(a.due_at ? ymd(new Date(a.due_at * 1000)) : daysLater(7));
  const [noDue, setNoDue] = useState(!a.due_at);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/gr/asg/${a.gr_id}`, { method: 'PUT', body: { due_at: noDue || !due ? 0 : endOfDay(due) } });
      toast('마감을 바꿨어요');
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="문법 숙제 마감 고치기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    <div class="stack"><div class="muted">「${a.title}」, ${a.class_name}</div>
      <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />
      <div class="hint">학생이 푼 결과와 채점은 반 → 문법에서 이 문제지를 눌러 봐요.</div></div></${Modal}>`;
}
// 앱 숙제 마감 바꾸기 요청: 문법(gr_ids), 듣기(ls [[듣기, 반]]), 단어 시험(vc [문서 경로])
const hwDueBody = (list) => ({
  gr_ids: list.filter((a) => a.gr).map((a) => a.gr_id),
  ls: list.filter((a) => a.ls).map((a) => [a.test_id, a.class_id]),
  vc: list.filter((a) => a.vc).map((a) => a.path),
  ex: list.filter((a) => a.ex).map((a) => [a.exam_id, a.class_id]),
});
// 듣기 숙제, 단어 시험 마감 고치기 (11/11)
function HwDueModal({ a, onClose, onDone }) {
  const [due, setDue] = useState(a.due_at ? ymd(new Date(a.due_at * 1000)) : daysLater(7));
  const [noDue, setNoDue] = useState(!a.due_at);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api('/api/admin/assignments/due', { method: 'POST', body: { ...hwDueBody([a]), due_at: noDue || !due ? null : endOfDay(due) } });
      toast('마감을 바꿨어요');
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title=${a.ls ? '듣기 숙제 마감 고치기' : a.ex ? '시험 마감 고치기' : '단어 시험 마감 고치기'} onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    <div class="stack"><div class="muted">「${a.title}」, ${a.class_name}</div>
      <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />
      <div class="hint">${a.ls ? '학생마다 점수와 받아쓰기, 녹음은 반 → 듣기에서 봐요.' : a.ex ? '학생마다 점수와 답안은 이 시험을 눌러 봐요. 정답과 해설을 학생에게 열어 주는 것도 거기서 해요.' : '학생마다 점수와 틀린 단어는 반 → 단어 → 시험에서 이 시험을 눌러 봐요.'}</div></div></${Modal}>`;
}

function ClassStudents({ sel, ver, classes, info, focusId, onAdd, onCreds, onChanged }) {
  const stu = useAsync(() => api(`/api/admin/students?class_id=${sel}`), [sel, ver]);
  const [q, setQ] = useState('');
  const [editStu, setEditStu] = useState(null);
  const [prog, setProg] = useState(null);
  // 레벨 (11/28 레벨 체계): 학생 창을 닫으면 다시 읽어요 (그 창에서 정했을 수 있어서)
  const [pv, setPv] = useState(0);
  const plans = useClassPlans(sel, `${ver}-${pv}`);
  useEffect(() => {
    if (focusId && stu.data) {
      const s = stu.data.students.find((x) => String(x.id) === String(focusId));
      if (s) setProg(s);
    }
  }, [focusId, stu.data]);
  const resetPw = async (s) => {
    if (!(await confirmBox({ title: `${s.name} 비밀번호를 새로 만들까요?`, body: '새 4자리 비밀번호가 만들어지고, 지금 로그인된 기기에서는 로그아웃돼요.', ok: '새로 만들기' }))) return;
    try {
      const r = await api(`/api/admin/students/${s.id}/password`, { method: 'POST', body: {} });
      onCreds([{ name: s.name, login_id: s.login_id, password: r.password }]);
    } catch (e) {
      toastErr(e);
    }
  };
  const delStu = async (s) => {
    if (!(await confirmBox({ title: `${s.name} 학생을 뺄까요?`, body: '학생이 더는 로그인할 수 없어요. 시청 기록은 남아 있어요.', ok: '빼기', danger: true }))) return;
    try {
      await api(`/api/admin/students/${s.id}`, { method: 'DELETE' });
      toast('뺐어요');
      onChanged();
    } catch (e) {
      toastErr(e);
    }
  };
  if (stu.loading && !stu.data) return html`<${Skel} h=${44} /><${Skel} h=${44} /><${Skel} h=${44} />`;
  const all = stu.data ? stu.data.students : [];
  const list = all.filter((s) => matches(s.name, q) || matches(s.login_id, q) || matches(s.school, q));
  if (!all.length) return html`<div class="panel"><${Empty} icon="userPlus" title="학생이 없어요" action=${html`<${Btn} kind="soft" icon="userPlus" onClick=${onAdd}>학생 넣기</${Btn}>`}>이름만 적으면 아이디와 비밀번호를 만들어 드려요.</${Empty}></div>`;
  return html`<div class="stack">
    ${all.length > 8 && html`<div class="search-in" style="max-width:320px"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="이름, 아이디로 찾기" aria-label="학생 찾기" /></div>`}
    <div class="panel"><div class="table-wrap"><table class="t stu-t">
      <thead><tr><th>이름</th><th>아이디</th><th class="hide-m">최근 접속</th><th>레벨</th><th>숙제 완료</th><th></th></tr></thead>
      <tbody>${list.map((s) => html`<tr class="click" onClick=${() => setProg(s)}>
        <td class="c-name"><div class="row" style="gap:10px"><div class="avatar" style="width:32px;height:32px;font-size:13px">${initial(s.name)}</div><div style="min-width:0"><div style="font-weight:700">${s.name}</div>
          <div class="faint" style="font-size:12px">${[s.school, s.grade].filter(Boolean).join(' ')}${s.school || s.grade ? ', ' : ''}부를 때 '${s.call_name || callPreview(s.name)}'</div></div></div></td>
        <td class="num c-id">${s.login_id}</td>
        <td class="hide-m muted">${s.last_login_at ? ago(s.last_login_at) : '접속 전'}</td>
        <td class="c-lv"><${LevelCell} d=${plans} sid=${s.id} /></td>
        <td class="c-done"><span class="num" style="font-weight:700">${s.completed}/${s.assigned}</span></td>
        <td class="c-act" style="text-align:right;white-space:nowrap" onClick=${(e) => e.stopPropagation()}>
          ${s.class_id && html`<button class="btn ghost icon sm" title="이 학생에게만 숙제 내기" aria-label="이 학생에게만 숙제 내기" onClick=${() => openAssign({ classId: s.class_id, studentIds: [s.id], onDone: onChanged })}><${Icon} name="send" size="sm" /></button>`}
          <button class="btn ghost icon sm" title="비밀번호 새로 만들기" aria-label="비밀번호 새로 만들기" onClick=${() => resetPw(s)}><${Icon} name="key" size="sm" /></button>
          <button class="btn ghost icon sm" title="고치기" aria-label="고치기" onClick=${() => setEditStu(s)}><${Icon} name="pencil" size="sm" /></button>
          <button class="btn ghost icon sm" title="빼기" aria-label="빼기" onClick=${() => delStu(s)}><${Icon} name="trash" size="sm" /></button></td></tr>`)}</tbody></table></div></div>
    ${editStu && html`<${EditStudent} s=${editStu} classes=${classes} onClose=${() => setEditStu(null)} onDone=${onChanged} />`}
    ${prog && html`<${StudentProgressModal} student=${prog} onClose=${() => { setProg(null); setPv((v) => v + 1); }} />`}
  </div>`;
}

function ClassWatch({ cls, ver }) {
  const { data: raw, loading, reload } = useAsync(() => api(`/api/admin/watch?class_id=${cls.id}`), [cls.id, ver]);
  const [cell, setCell] = useState(null);
  const [stu, setStu] = useState(null);
  const [thr, setThr] = useState(90);
  const [allCols, setAllCols] = useState(false);
  // 목록에서 지운(끝난) 과제는 시청표에서도 감춰요. 엑셀로 받기에는 모두 들어가요
  const closedN = raw ? raw.lectures.filter((l) => l.closed_at).length : 0;
  const data = raw && !allCols ? { ...raw, lectures: raw.lectures.filter((l) => !l.closed_at) } : raw;
  // 끝냄: 강의를 다 보고, 숙제가 있으면 숙제까지 냄
  const fin = (l, c) => !!(c && c.completed_at && (!l.hw_n || c.hw));
  // 받은 학생: 고른 학생에게만 낸 과제(l.only)면 그 학생만
  const gets = (l, s) => !l.only || l.only.includes(s.id);
  useEffect(() => {
    api('/api/admin/settings').then((r) => setThr(r.settings.complete_threshold)).catch(() => {});
    const t = setInterval(() => reload(true), 30000);
    return () => clearInterval(t);
  }, [cls.id]);
  if (loading && !data) return html`<${Skel} h=${300} />`;
  if (!data) return null;
  const showAll = closedN > 0 && html`<label class="wt-all"><input type="checkbox" checked=${allCols} onChange=${(e) => setAllCols(e.target.checked)} />목록에서 지운 숙제도 보기 (${closedN})</label>`;
  if (!data.lectures.length) return html`<div class="panel"><${Empty} icon="clipboard" title=${closedN ? '진행 중인 숙제가 없어요' : '이 반에 낸 숙제가 없어요'} action=${closedN ? showAll : html`<${Btn} kind="soft" icon="send" onClick=${() => openAssign({ classId: cls.id, onDone: () => reload(true) })}>숙제 내기</${Btn}>`}>완성된 강의를 숙제로 내면 시청 기록이 쌓여요.</${Empty}></div>`;
  if (!data.students.length) return html`<div class="panel"><${Empty} icon="userPlus" title="이 반에 학생이 없어요" /></div>`;
  return html`<div class="panel" style="overflow:hidden">
    <div class="row wrap" style="padding:14px 18px;border-bottom:1px solid var(--line-2)"><div class="legend">
      <span><i class="cell done"></i>${thr}% 이상 봄</span><span><i class="cell part"></i>보는 중</span><span><i class="cell none"></i>안 봄</span><span><i class="cell none late"></i>마감 지남</span></div>
      <span class="spacer"></span>${showAll}<span class="faint hide-m" style="font-size:12.5px">30초마다 새로 고쳐져요</span>
      <a class="btn secondary sm" href=${`/api/admin/watch.csv?class_id=${cls.id}`}><${Icon} name="download" size="sm" />엑셀로 받기</a></div>
    <div class="table-wrap" style="max-height:70vh"><table class="matrix">
      <thead><tr><th class="sticky">학생</th>${data.lectures.map((l) => {
        const to = data.students.filter((s) => gets(l, s));
        const done = to.filter((s) => fin(l, data.cells[s.id] && data.cells[s.id][l.id])).length;
        return html`<th class=${`lh ${l.closed_at ? 'closed' : ''}`}><div class="clamp2">${lecMain(l)}</div>${lecSub(l) && html`<div class="lh-sub ellipsis">${lecSub(l)}</div>`}<div class="due">${l.closed_at ? '목록에서 지움' : l.due_at ? `${fmtDate(l.due_at)}까지` : '마감 없음'}${l.only ? `, ${pickedText(l, to.length)}` : ''}</div><div class="sum num">${done}/${to.length} 끝냄</div></th>`;
      })}</tr></thead>
      <tbody>${data.students.map((s) => {
        const row = data.cells[s.id] || {};
        const mine = data.lectures.filter((l) => gets(l, s));
        const doneN = mine.filter((l) => fin(l, row[l.id])).length;
        return html`<tr><td class="sticky" style="cursor:pointer" onClick=${() => setStu(s)}><div style="font-weight:700">${s.name}</div>
          <div class="faint" style="font-size:12px">${doneN}/${mine.length} 끝냄, ${s.last_login_at ? `접속 ${ago(s.last_login_at)}` : '접속 전'}</div></td>
          ${data.lectures.map((l) => {
            if (!gets(l, s)) return html`<td class="c"><span class="cell na" title="이 학생에게 낸 숙제가 아니에요">숙제 아님</span></td>`;
            const c = row[l.id];
            const late = l.due_at && l.due_at * 1000 < Date.now() && !(c && c.completed_at);
            const k = !c || !c.percent ? 'none' : c.completed_at ? 'done' : 'part';
            return html`<td class="c"><span class=${`cell ${k} ${late ? 'late' : ''}`} onClick=${() => setCell({ s, l, c })}>
              ${k === 'done' ? html`<${Icon} name="check" size="sm" />` : null}${c && c.percent ? `${c.percent}%` : '–'}</span>
              ${l.quiz_n > 0 && html`<span class=${`qcell num ${c && c.quiz ? '' : 'none'}`} title="확인 문제">${c && c.quiz ? `${c.quiz.score}/${c.quiz.total}` : '문제 –'}</span>`}
              ${l.hw_n > 0 && html`<span class=${`qcell hcell num ${c && c.hw ? '' : 'none'}`} title="숙제">${c && c.hw ? `숙제 ${c.hw.score}/${c.hw.total}` : '숙제 –'}</span>`}</td>`;
          })}</tr>`;
      })}</tbody></table></div>
    ${cell && html`<${Modal} title=${cell.s.name} onClose=${() => setCell(null)}>
      <div class="stack" style="padding-bottom:14px"><div class="muted">${cell.l.title}</div>
        <div class="row" style="gap:18px"><${Ring} value=${cell.c ? cell.c.percent : 0} size=${84} stroke=${8} />
          <div class="stack" style="gap:4px"><div><b>${cell.c && cell.c.completed_at ? '다 봤어요' : cell.c && cell.c.percent ? '보는 중이에요' : '아직 안 봤어요'}</b></div>
            ${cell.c && html`<div class="muted" style="font-size:14px">본 시간 ${fmtDur(cell.c.watched)} / ${fmtDur(cell.l.duration)}</div>
              <div class="muted" style="font-size:14px">마지막 시청 ${fmtDate(cell.c.updated_at, true)}</div><div class="muted" style="font-size:14px">재생 ${cell.c.views || 1}번</div>`}
            ${cell.c && cell.c.completed_at && html`<div class="muted" style="font-size:14px">완료 ${fmtDate(cell.c.completed_at, true)}</div>`}
            ${cell.l.quiz_n > 0 && html`<div style="font-size:14px">${cell.c && cell.c.quiz ? html`확인 문제 <b class="num">${cell.c.quiz.score}/${cell.c.quiz.total}</b> <span class="muted">(${fmtDate(cell.c.quiz.created_at, true)})</span>` : html`<span class="muted">확인 문제는 아직 안 풀었어요</span>`}</div>`}
            ${cell.l.hw_n > 0 && html`<div style="font-size:14px">${cell.c && cell.c.hw ? html`숙제 <b class="num">${cell.c.hw.score}/${cell.c.hw.total}</b> <span class="muted">(${fmtDate(cell.c.hw.created_at, true)})</span>` : html`<span class="muted">숙제는 아직 안 냈어요</span>`}</div>`}
            <button class="btn link" style="font-size:13.5px;justify-content:flex-start" onClick=${() => go(`/lecture/${cell.l.id}`)}>강의 화면에서 답안 보기</button></div></div>
        ${cell.c && cell.c.percent > 0 && html`<${WatchDetail} uid=${cell.s.id} lid=${cell.l.id} />`}</div></${Modal}>`}
    ${stu && html`<${StudentProgressModal} student=${stu} onClose=${() => setStu(null)} />`}
  </div>`;
}

// 학생 한 명이 강의의 어디를 봤는지: 본 곳(형광펜)과 안 본 곳(목차 이름과 시간), 넘긴 횟수, 배속, 다른 화면, 끊김
function bitsOf(b64, n) {
  const out = new Uint8Array(Math.ceil(n / 8));
  try {
    const bin = atob(b64 || '');
    for (let i = 0; i < Math.min(bin.length, out.length); i++) out[i] = bin.charCodeAt(i);
  } catch {
    /* 기록이 없으면 비어 있어요 */
  }
  return out;
}
function WatchDetail({ uid, lid }) {
  const { data } = useAsync(() => api(`/api/admin/watch/detail?user_id=${uid}&lecture_id=${lid}`), [uid, lid]);
  if (!data) return html`<${Skel} h=${90} />`;
  const p = data.progress;
  const D = data.duration;
  if (!p || !D) return null;
  const bits = bitsOf(p.bits, D);
  const cut = new Uint8Array(D);
  for (const [a, b] of data.cuts || []) for (let i = Math.max(0, Math.ceil(a)); i < Math.min(D, Math.floor(b)); i++) cut[i] = 1;
  // 본 곳, 안 본 곳, 잘라낸 곳을 이어진 덩어리로
  const runs = [];
  let k0 = null;
  let a0 = 0;
  for (let i = 0; i <= D; i++) {
    const k = i === D ? null : cut[i] ? 'cut' : bits[i >> 3] & (1 << (i & 7)) ? 'on' : 'off';
    if (k !== k0) {
      if (k0) runs.push({ a: a0, b: i, k: k0 });
      k0 = k;
      a0 = i;
    }
  }
  // 안 본 곳: 2초 이하로 본 틈은 이어 붙이고, 5초 넘는 곳만 보여요
  const gaps = [];
  for (const r of runs) {
    if (r.k !== 'off') continue;
    const last = gaps[gaps.length - 1];
    if (last && r.a - last.b <= 2) last.b = r.b;
    else gaps.push({ a: r.a, b: r.b });
  }
  const big = gaps.filter((g) => g.b - g.a >= 5);
  const chapAt = (t) => {
    let c = null;
    for (const ch of data.chapters || []) if (ch.t <= t + 0.5) c = ch;
    return c;
  };
  const pct = (x) => `${((x / D) * 100).toFixed(3)}%`;
  // 길이는 '2분 30초'처럼 (시각 '3:10'과 헷갈리지 않게)
  const len = (sec) => {
    const s = Math.round(sec);
    const m = Math.floor(s / 60);
    return m ? `${m}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`;
  };
  const when = (g) => (g.b >= D - 1 ? `${fmtT(g.a)}부터 끝까지` : `${fmtT(g.a)}~${fmtT(g.b)}`);
  // 놓친 장면 비율: 인터넷은 괜찮은데 기기가 영상을 그리기 버거우면 올라가요
  const drop = p.frames > 0 ? Math.round((p.dropped / p.frames) * 100) : 0;
  return html`<div class="wd">
    <div class="label" style="margin-bottom:6px">어디를 봤는지</div>
    <div class="wd-bar" role="img" aria-label=${`본 곳 ${p.percent}%`}>
      ${runs.filter((r) => r.k !== 'off').map((r) => html`<i class=${r.k} style=${`left:${pct(r.a)};width:${pct(r.b - r.a)}`}></i>`)}
      ${(data.chapters || []).filter((c) => c.t > 0.5 && c.t < D).map((c) => html`<b style=${`left:${pct(c.t)}`} title=${c.title}></b>`)}
    </div>
    <div class="wd-ax num"><span>0:00</span><span>${fmtT(D)}</span></div>
    <div class="wd-key"><span><i class="on"></i>본 곳</span><span><i></i>안 본 곳</span>${(data.cuts || []).length ? html`<span><i class="cut"></i>잘라낸 곳</span>` : null}${(data.chapters || []).length > 1 ? html`<span><i class="ch"></i>목차</span>` : null}</div>
    ${big.length
      ? html`<div class="wd-gaps"><div class="wd-gl">안 본 곳 ${big.length}군데</div><ul>${big.slice(0, 6).map((g) => {
          const ch = chapAt(g.a);
          return html`<li><b class="num">${when(g)}</b><span>${len(g.b - g.a)}${ch && ch.title ? `, ${ch.title}` : ''}</span></li>`;
        })}</ul>${big.length > 6 ? html`<div class="faint" style="font-size:12.5px;margin-top:4px">그 밖에 ${big.length - 6}군데가 더 있어요</div>` : null}</div>`
      : html`<div class="wd-ok"><${Icon} name="check" size="sm" />${p.percent >= 98 ? '빠진 곳 없이 끝까지 봤어요' : '5초 넘게 빠진 곳은 없어요'}</div>`}
    <ul class="wd-facts">
      <li><span>앞으로 넘긴 횟수</span><b class=${`num ${p.skips ? 'warn' : ''}`}>${p.skips ? `${p.skips}번` : '없음'}</b></li>
      <li><span>가장 빠른 배속</span><b class="num">${p.max_rate > 1 ? `${p.max_rate}배` : '보통 속도'}</b></li>
      <li><span>다른 화면을 보며 틀어 둔 시간</span><b class=${`num ${p.away_sec >= 60 ? 'warn' : ''}`}>${p.away_sec ? len(p.away_sec) : '없음'}</b></li>
      <li><span>재생이 끊긴 횟수</span><b class="num">${p.stalls ? `${p.stalls}번, 모두 ${len(p.stall_sec)}` : '없음'}${p.play_errs ? `, 오류 ${p.play_errs}번` : ''}</b></li>
      ${p.frames > 300 && html`<li><span>화면이 뚝뚝 끊긴 정도</span><b class=${`num ${drop >= 5 ? 'warn' : ''}`}>${drop < 1 ? '거의 없음' : `장면 ${drop}% 놓침${drop >= 5 ? ', 기기가 버거워해요' : ''}`}</b></li>`}
      ${p.device && html`<li><span>본 기기</span><b>${p.device}</b></li>`}
    </ul>
    <div class="faint" style="font-size:12px;margin-top:8px">넘긴 횟수, 배속, 다른 화면, 끊김은 11월 3일 업데이트 뒤에 본 것부터 쌓여요.</div>
  </div>`;
}

function StudentProgressModal({ student, onClose }) {
  const { data } = useAsync(() => api(`/api/admin/students/${student.id}/progress`), [student.id]);
  return html`<${Modal} title=${student.name} onClose=${onClose} wide>
    ${!data ? html`<${Skel} h=${120} />` : html`<div class="stack" style="padding-bottom:16px">
      <div class="row wrap" style="gap:10px"><div class="muted" style="flex:1;min-width:0">${data.student.class_name || '반 없음'}, 아이디 ${data.student.login_id}, ${data.student.last_login_at ? `마지막 접속 ${ago(data.student.last_login_at)}` : '아직 접속 안 함'}</div>
        ${data.student.class_id && html`<${Btn} size="sm" icon="send" onClick=${() => { onClose(); openAssign({ classId: data.student.class_id, studentIds: [data.student.id] }); }}>이 학생에게만 숙제 내기</${Btn}>`}</div>
      <${PlanCard} sid=${data.student.id} lectures=${data.lectures} />
      ${data.lectures.length ? html`<ul class="list">${data.lectures.map((l) => {
        const d = dueLabel(l.due_at);
        // 숙제 줄을 누르면 그 강의로 가요 (11/27 원장님)
        const open = () => { onClose(); location.hash = `#/lecture/${l.id}`; };
        return html`<li class="click" style="cursor:pointer" onClick=${open}><div class="row" style="gap:12px"><div style="flex:1;min-width:0"><div class="ellipsis" style="font-weight:700"><a href=${`#/lecture/${l.id}`} style="color:inherit" onClick=${(e) => { e.stopPropagation(); onClose(); }} title="이 강의 열기">${lecMain(l)}</a></div>${lecSub(l) && html`<div class="faint ellipsis" style="font-size:12.5px">${lecSub(l)}</div>`}
          <div class="row" style="margin-top:6px;gap:10px"><div style="flex:1"><${Bar} value=${l.percent} tone=${l.completed_at ? '' : 'seen'} /></div><b class="num" style="font-size:13px">${l.percent}%</b></div>
          <div class="faint" style="font-size:12px;margin-top:3px">${l.updated_at ? `마지막 ${ago(l.updated_at)}` : '안 봄'}${l.due_at ? `, ${fmtDate(l.due_at)}까지` : ''}${l.quiz_n > 0 ? `, 확인 문제 ${l.quiz_score !== null ? `${l.quiz_score}/${l.quiz_total}` : '안 풂'}` : ''}${l.hw_n > 0 ? `, 숙제 ${l.hw_score !== null ? `${l.hw_score}/${l.hw_total}` : '안 냄'}` : ''}</div></div>
          ${l.completed_at ? html`<span class="chip ivy"><${Icon} name="check" size="sm" />완료</span>` : d && html`<span class=${`chip ${d.tone}`}>${d.text}</span>`}</div></li>`;
      })}</ul>` : html`<${Empty} title="받은 숙제가 없어요" />`}</div>`}
  </${Modal}>`;
}

function ClassModal({ cls, onClose, onDone, onDelete }) {
  const [name, setName] = useState(cls.name || '');
  const [note, setNote] = useState(cls.note || '');
  const [color, setColor] = useState(cls.color || COLORS[0]);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (cls.id) {
        await api(`/api/admin/classes/${cls.id}`, { method: 'PUT', body: { name, note, color } });
        onDone();
      } else {
        const r = await api('/api/admin/classes', { method: 'POST', body: { name, note, color } });
        onDone(r.id);
      }
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title=${cls.id ? '반 고치기' : '반 만들기'} onClose=${onClose} footer=${html`
    ${cls.id && html`<${Btn} kind="danger" icon="trash" cls="hide-m" onClick=${async () => { if (await onDelete(cls)) onClose(); }} style="margin-right:auto">반 지우기</${Btn}>`}
    <${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} disabled=${!name.trim()} onClick=${save}>${cls.id ? '저장' : '만들기'}</${Btn}>`}>
    <div class="stack"><${Field} label="반 이름"><input value=${name} onInput=${(e) => setName(e.target.value)} placeholder="예: 고1 A반" /></${Field}>
      <${Field} label="메모 (선택)"><input value=${note} onInput=${(e) => setNote(e.target.value)} placeholder="예: 월수금 7시" /></${Field}>
      <div class="field"><label>색</label><div class="row" style="gap:10px">${COLORS.map((c) => html`<button type="button" onClick=${() => setColor(c)} aria-label=${`색 ${c}`} aria-pressed=${color === c}
        style=${`width:30px;height:30px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 0 0 2px ${color === c ? c : 'transparent'};cursor:pointer`}></button>`)}</div></div>
      ${cls.id && html`<div class="hide-d"><${Btn} kind="danger" icon="trash" block onClick=${async () => { if (await onDelete(cls)) onClose(); }}>반 지우기</${Btn}></div>`}</div>
  </${Modal}>`;
}

// 지금 학생들이 쓰는 학교 이름 (학교 칸 제안). 같은 학교는 가장 많이 쓴 이름 하나로 보여서 학교별 과제가 잘 묶이게 해요
function useSchools() {
  const [list, setList] = useState([]);
  useEffect(() => {
    api('/api/admin/students')
      .then((r) => {
        const m = new Map();
        for (const st of r.students) {
          const raw = String(st.school || '').trim();
          const k = schoolKey(raw);
          if (!k) continue;
          if (!m.has(k)) m.set(k, new Map());
          m.get(k).set(raw, (m.get(k).get(raw) || 0) + 1);
        }
        setList([...m.values()].map((e) => [...e.entries()].sort((a, b) => b[1] - a[1])[0][0]));
      })
      .catch(() => {});
  }, []);
  return list;
}
const SchoolList = ({ list }) => html`<datalist id="ivy-schools">${list.map((x) => html`<option value=${x} />`)}</datalist>`;

function AddStudents({ classes, defaultClass, onClose, onDone }) {
  const [mode, setMode] = useState('one');
  const [cid, setCid] = useState(defaultClass || '');
  const [one, setOne] = useState({ name: '', call_name: '', login_id: '', password: '', school: '', grade: '' });
  const [bulk, setBulk] = useState('');
  const [bulkSchool, setBulkSchool] = useState('');
  const [oldHw, setOldHw] = useState(false);
  const [busy, setBusy] = useState(false);
  const schools = useSchools();
  const rows = bulk.split('\n').map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => r[0]).map(([name, login_id, password]) => ({ name, login_id, password, class_id: cid || null, school: bulkSchool.trim() }));
  const save = async () => {
    setBusy(true);
    try {
      const body = mode === 'one' ? { ...one, class_id: cid || null, old_hw: oldHw } : { students: rows, old_hw: oldHw };
      const r = await api('/api/admin/students', { method: 'POST', body });
      onDone(r.created);
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="학생 넣기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} disabled=${mode === 'one' ? !one.name.trim() : !rows.length} onClick=${save}>${mode === 'one' ? '넣기' : `${rows.length}명 넣기`}</${Btn}>`}>
    <div class="stack">
      <${Seg} full value=${mode} onChange=${setMode} options=${[['one', '한 명씩'], ['bulk', '여러 명 한꺼번에']]} />
      <${Field} label="반"><select value=${cid} onChange=${(e) => setCid(e.target.value)}><option value="">반 없음</option>${classes.map((c) => html`<option value=${c.id}>${c.name}</option>`)}</select></${Field}>
      ${mode === 'one' ? html`<div class="grid2"><${Field} label="이름"><input value=${one.name} onInput=${(e) => setOne({ ...one, name: e.target.value })} placeholder="예: 김하준" /></${Field}>
          <${Field} label="강의에서 부를 이름 (선택)" hint=${`비우면 '${callPreview(one.name)}'`}><input value=${one.call_name} onInput=${(e) => setOne({ ...one, call_name: e.target.value })} placeholder="예: 하준아" /></${Field}></div>
        <div class="grid2"><${Field} label="아이디 (선택)" hint="비우면 자동으로 만들어요"><input value=${one.login_id} onInput=${(e) => setOne({ ...one, login_id: e.target.value })} autocapitalize="off" /></${Field}>
          <${Field} label="비밀번호 (선택)" hint="비우면 4자리 숫자"><input value=${one.password} onInput=${(e) => setOne({ ...one, password: e.target.value })} /></${Field}></div>
        <div class="grid2"><${Field} label="학교 (선택)" hint="학교를 적으면 숙제를 학교별로 낼 수 있어요"><input list="ivy-schools" value=${one.school} onInput=${(e) => setOne({ ...one, school: e.target.value })} placeholder="예: 한빛고" /></${Field}>
          <${Field} label="학년 (선택)"><input value=${one.grade} onInput=${(e) => setOne({ ...one, grade: e.target.value })} placeholder="예: 1학년" /></${Field}></div>`
      : html`<${Field} label="학생 목록" hint="한 줄에 한 명: 이름, 아이디, 비밀번호 (아이디와 비밀번호는 비워도 돼요). 엑셀에서 복사해 붙여도 돼요.">
        <textarea rows="8" value=${bulk} onInput=${(e) => setBulk(e.target.value)} placeholder=${'김하준\n이서연, seoyeon\n박지호, jiho, 2580'}></textarea></${Field}>
        <${Field} label="학교 (선택)" hint="넣는 학생이 모두 같은 학교면 적어 주세요. 숙제를 학교별로 낼 수 있어요"><input list="ivy-schools" value=${bulkSchool} onInput=${(e) => setBulkSchool(e.target.value)} placeholder="예: 한빛고" /></${Field}>`}
      ${cid && html`<div class="field"><label class="wt-all"><input type="checkbox" checked=${oldHw} onChange=${(e) => setOldHw(e.target.checked)} />이 반에 이미 낸 숙제도 받아요</label>
        <div class="faint">끄면 지금부터 내는 숙제만 받아요. 선생님이 이 학생을 골라서 낸 숙제는 언제나 받아요.</div></div>`}
      <${SchoolList} list=${schools} />
    </div></${Modal}>`;
}

function EditStudent({ s, classes, onClose, onDone }) {
  const [f, setF] = useState({ name: s.name, call_name: s.call_name || '', login_id: s.login_id, class_id: s.class_id || '', school: s.school || '', grade: s.grade || '', memo: s.memo || '' });
  // 등록하기 전에 낸 숙제도 받는지 (끄면 등록한 때부터 낸 숙제만)
  const [oldHw, setOldHw] = useState(!s.hw_from);
  const [busy, setBusy] = useState(false);
  const schools = useSchools();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/students/${s.id}`, { method: 'PUT', body: { ...f, class_id: f.class_id || null, ...(oldHw !== !s.hw_from ? { old_hw: oldHw } : {}) } });
      onDone();
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="학생 고치기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    <div class="stack"><div class="grid2"><${Field} label="이름"><input value=${f.name} onInput=${set('name')} /></${Field}><${Field} label="아이디"><input value=${f.login_id} onInput=${set('login_id')} autocapitalize="off" /></${Field}></div>
      <${Field} label="강의에서 부를 이름" hint=${`비우면 '${callPreview(f.name)}'처럼 불러요. 별명이나 '하준 학생'처럼 적어도 돼요.`}><input value=${f.call_name} onInput=${set('call_name')} placeholder=${callPreview(f.name)} /></${Field}>
      <${Field} label="반"><select value=${f.class_id} onChange=${set('class_id')}><option value="">반 없음</option>${classes.map((c) => html`<option value=${c.id}>${c.name}</option>`)}</select></${Field}>
      <div class="grid2"><${Field} label="학교"><input list="ivy-schools" value=${f.school} onInput=${set('school')} /></${Field}><${Field} label="학년"><input value=${f.grade} onInput=${set('grade')} /></${Field}></div>
      <${Field} label="메모"><input value=${f.memo} onInput=${set('memo')} /></${Field}>
      <div class="field"><label class="wt-all"><input type="checkbox" checked=${oldHw} onChange=${(e) => setOldHw(e.target.checked)} />등록하기 전에 낸 숙제도 받아요</label>
        <div class="faint">끄면 등록한 날부터 낸 숙제만 받아요. 이미 풀기 시작한 숙제와 이 학생을 골라서 낸 숙제는 그대로 보여요.</div></div>
      <${SchoolList} list=${schools} /></div></${Modal}>`;
}

function CredsModal({ creds, info, onClose }) {
  const url = location.origin;
  const text = creds.map((c) => `[${info.academy_name}] ${c.name} 학생 온라인 강의실 안내\n주소: ${url}\n아이디: ${c.login_id}\n비밀번호: ${c.password}\n휴대폰에서 주소를 열고 '홈 화면에 추가'를 누르면 앱처럼 쓸 수 있어요.`).join('\n\n');
  return html`<${Modal} title="로그인 정보" onClose=${onClose} footer=${html`<${Btn} icon="copy" onClick=${() => copyText(text)}>안내문 복사</${Btn}><${Btn} kind="primary" onClick=${onClose}>확인</${Btn}>`}>
    <div class="stack" style="padding-bottom:6px"><div class="notice amber"><${Icon} name="key" /><div>비밀번호는 지금만 보여요. 학생에게 전해 주거나 안내문을 복사해 두세요.</div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>이름</th><th>아이디</th><th>비밀번호</th></tr></thead>
        <tbody>${creds.map((c) => html`<tr><td style="font-weight:700">${c.name}</td><td class="num">${c.login_id}</td><td class="num" style="font-weight:800;letter-spacing:1px">${c.password}</td></tr>`)}</tbody></table></div></div></${Modal}>`;
}

// ================================================================ 설정
// 네 번째 값이 true 인 칸은 원장님(처음 만든 계정)만 봐요. 원장님이 더한 선생님은 엔진 상태, 학생 화면 보기, 내 계정만 봐요
const SET_NAV = [['academy', 'school', '학원 정보', true], ['board', 'type', '판서 스타일', true], ['engine', 'cpu', '제작 엔진'], ['teachers', 'users', '선생님', true], ['backup', 'download', '기록 백업', true], ['preview', 'phone', '학생 화면 보기'], ['account', 'user', '내 계정']];

function SettingsPage({ section, rc, info, me, onInfo, onLogout }) {
  const nav = SET_NAV.filter((x) => !x[3] || me.owner);
  const sec = nav.some((x) => x[0] === section) ? section : nav[0][0];
  let body;
  if (sec === 'board') body = html`<${BoardStyle} />`;
  else if (sec === 'engine') body = html`<${SettingsEngine} owner=${me.owner} />`;
  else if (sec === 'teachers') body = html`<${SettingsTeachers} me=${me} info=${info} />`;
  else if (sec === 'preview') body = html`<${Preview} info=${info} />`;
  else if (sec === 'backup') body = html`<${SettingsBackup} />`;
  else if (sec === 'account') body = html`<${SettingsAccount} me=${me} info=${info} rc0=${!!rc} onLogout=${onLogout} />`;
  else body = html`<${SettingsAcademy} onInfo=${onInfo} />`;
  return html`<div class=${`page ${sec === 'board' ? 'wide' : ''}`}>
    <div class="set-layout">
      <nav class="set-nav" aria-label="설정 메뉴">${nav.map(([k, ic, label]) => html`<a href=${`#/settings${k === 'academy' ? '' : `/${k}`}`} class=${sec === k ? 'on' : ''} aria-current=${sec === k ? 'page' : undefined}><${Icon} name=${ic} size="sm" />${label}</a>`)}</nav>
      <div class="set-body">${body}</div>
    </div>
  </div>`;
}

// 휴대폰 홈 화면 미리보기: 앱 아이콘과 그 아래 이름, 옆에 흐린 다른 앱 셋
function HomePreview({ src, label }) {
  return html`<div class="hs-phone" role="img" aria-label=${`휴대폰 홈 화면 미리보기, ${label}`}>
    <div class="hs-app">${src ? html`<img src=${src} alt="" />` : html`<i></i>`}<span>${label}</span></div>
    ${[1, 2, 3].map(() => html`<div class="hs-app ghost" aria-hidden="true"><i></i><span></span></div>`)}
  </div>`;
}

function SettingsAcademy({ onInfo }) {
  const { data, reload } = useAsync(() => api('/api/admin/settings'), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (data) setF({ ...data.settings });
  }, [data]);
  // 앱 아이콘 미리보기: 학원 로고 아이콘이면 고른 바탕색으로 이 브라우저에서 바로 그려 보고, 아니면 기본 아이콘
  // solid: 바탕이 불투명한 로고(흰 바탕 그림 등)라 바탕색 대신 로고 바탕을 그대로 써요
  const [prev, setPrev] = useState({ url: '', solid: false });
  const logoSrc = data && data.settings.logo_url;
  const iconMode = f ? f.app_icon_mode : data && data.settings.app_icon_mode;
  const iconBg = f ? f.app_icon_bg : data && data.settings.app_icon_bg;
  useEffect(() => {
    if (!data) return;
    if (!logoSrc || iconMode === 'default') return setPrev({ url: '/icons/apple-touch-icon.png', solid: false });
    let on = true;
    previewIcon(logoSrc, iconBg)
      .then((r) => on && setPrev(r))
      .catch(() => on && setPrev({ url: '/icons/apple-touch-icon.png', solid: false }));
    return () => {
      on = false;
    };
  }, [logoSrc, iconMode, iconBg, !!data]);
  if (!f) return html`<${Skel} h=${30} w="40%" mb=${20} /><${Skel} h=${240} />`;
  const s = data.settings;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const dirty = ['academy_name', 'app_name', 'header_text', 'academy_phone', 'complete_threshold', 'prevent_skip', 'focus_guard', 'review_quiz', 'chunk_read', 'hw_warn', 'push_auto', 'push_hour', 'default_minutes', 'default_tone', 'app_label', 'app_icon_mode', 'app_icon_bg', 'cdn_host'].some((k) => String(f[k] ?? '') !== String(s[k] ?? ''));
  const save = async () => {
    setBusy('save');
    try {
      await api('/api/admin/settings', { method: 'PUT', body: f });
      toast('저장했어요');
      reload(true);
      if (onInfo) onInfo();
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const upLogo = async (file) => {
    if (!file) return;
    setBusy('logo');
    try {
      await api('/api/admin/logo', { method: 'PUT', body: file, raw: true, headers: { 'Content-Type': file.type } });
      toast(s.app_icon_mode === 'default' ? '로고를 바꿨어요' : '로고를 바꿨어요. 휴대폰 앱 아이콘도 이 로고로 바뀌어요');
      reload(true);
      if (onInfo) onInfo();
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  return html`<div class="ph"><div><h1>학원 정보</h1><div class="sub">학원 이름, 시청 규칙, 강의 기본값을 정해요.</div></div>
      <div class="actions"><${Btn} kind="primary" icon="save" busy=${busy === 'save'} disabled=${!dirty} onClick=${save}>저장</${Btn}></div></div>
    <div class="stack lg">
      <section class="panel"><div class="panel-h"><h2>학원</h2></div><div class="panel-b stack">
        <div class="row" style="gap:16px"><div class="logo-box chalkboard">${s.logo_url ? html`<img src=${s.logo_url} alt="학원 로고" />` : html`<${Icon} name="penLine" size="xl" />`}</div>
          <div class="stack" style="gap:6px"><div style="font-weight:700">로고</div><div class="row" style="gap:8px">
            <label class="btn secondary sm" style="cursor:pointer">${busy === 'logo' ? '올리는 중…' : '바꾸기'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" class="sr" onChange=${(e) => upLogo(e.target.files[0])} /></label>
            ${s.logo_url && html`<${Btn} kind="ghost" size="sm" onClick=${async () => { await api('/api/admin/logo', { method: 'DELETE' }); reload(true); if (onInfo) onInfo(); }}>지우기</${Btn}>`}</div>
            <div class="faint" style="font-size:12.5px">휴대폰 앱 아이콘과 판서 영상, PDF 워터마크에 써요. 바탕이 투명한 정사각형 그림이 가장 예뻐요.</div></div></div>
        <div class="grid2"><${Field} label="학원 이름"><input value=${f.academy_name} onInput=${set('academy_name')} /></${Field}>
          <${Field} label="앱 이름" hint="학생 앱 위쪽과 로그인 화면에 보여요"><input value=${f.app_name} onInput=${set('app_name')} /></${Field}></div>
        <div class="grid2"><${Field} label="판서 머리글 (선택)" hint="비우면 강의 출처가 들어가요"><input value=${f.header_text} onInput=${set('header_text')} placeholder="예: 고1 내신 대비반" /></${Field}>
          <${Field} label="학원 전화번호 (선택)" hint="출력용 숙제지 아래쪽에 들어가요"><input value=${f.academy_phone || ''} onInput=${set('academy_phone')} placeholder="예: 031-000-0000" inputmode="tel" /></${Field}></div>
        <div class="grid2"><${Field} label="서울 CDN 주소 (선택)" hint="저녁에 영상이 끊기면 Bunny CDN 에서 만든 주소를 넣어요. 강의 영상과 듣기 음원을 서울에서 보내요. 비우면 꺼져요"><input value=${f.cdn_host || ''} onInput=${set('cdn_host')} placeholder="예: myacademy.b-cdn.net" autocomplete="off" spellcheck="false" /></${Field}></div>
      </div></section>
      ${s.share_source ? html`<${ShareKeys} />` : html`<${ShareKeyIn} s=${s} onDone=${() => reload(true)} />`}
      <section class="panel"><div class="panel-h"><h2>휴대폰 앱 아이콘</h2></div><div class="panel-b">
        <div class="appicon-row">
          <${HomePreview} src=${prev.url} label=${(f.app_label || '').trim() || '아이비클래스'} />
          <div class="stack" style="flex:1;min-width:240px">
            <div class="stack sm"><div class="label">아이콘</div><${Seg} value=${f.app_icon_mode} onChange=${(v) => setF({ ...f, app_icon_mode: v })} options=${[['logo', '학원 로고'], ['default', '기본 아이콘']]} label="아이콘" />
              ${f.app_icon_mode !== 'default' && !s.logo_url && html`<div class="faint" style="font-size:12.5px">위에서 학원 로고를 올리면 그 로고로 아이콘을 만들어요.</div>`}</div>
            ${f.app_icon_mode !== 'default' && s.logo_url && html`<div class="stack sm"><div class="label">바탕색</div>
              <div class="icon-bgs" role="radiogroup" aria-label="아이콘 바탕색">${Object.entries(ICON_BGS).map(([k, b]) => html`<button type="button" role="radio" aria-checked=${f.app_icon_bg === k}
                class=${`ib ${f.app_icon_bg === k ? 'on' : ''}`} disabled=${prev.solid} onClick=${() => setF({ ...f, app_icon_bg: k })}>
                <span style=${`background:linear-gradient(${b.top}, ${b.bottom})`}></span>${b.name}</button>`)}</div>
              ${prev.solid && html`<div class="faint" style="font-size:12.5px">로고 그림에 바탕이 있어서 로고 바탕색 그대로 써요. 바탕이 투명한 PNG 로고를 올리면 바탕색을 고를 수 있어요.</div>`}</div>`}
            <${Field} label="아이콘 이름" hint="휴대폰 홈 화면에서 아이콘 아래에 보여요. 6글자 안쪽이 잘 보여요"><input value=${f.app_label} maxlength="12" onInput=${set('app_label')} /></${Field}>
            <div class="faint" style="font-size:12.5px;line-height:1.6">이미 홈 화면에 놓은 앱은 지우고 다시 추가하면 새 아이콘과 이름으로 바뀌어요. 안드로이드는 하루쯤 지나면 저절로 바뀌기도 해요.</div>
          </div>
        </div>
      </div></section>
      <section class="panel"><div class="panel-h"><h2>시청 규칙</h2></div><div class="panel-b stack">
        <div class="stack sm"><div class="label">완료로 칠 기준</div><${Seg} value=${Number(f.complete_threshold)} onChange=${(v) => setF({ ...f, complete_threshold: v })} options=${[[80, '80%'], [90, '90%'], [95, '95%'], [100, '100%']]} />
          <div class="faint" style="font-size:12.5px">학생이 실제로 재생한 구간만 세요. 빨리 넘긴 구간은 빠져요.</div></div>
        <${Switch} checked=${!!f.prevent_skip} onChange=${(v) => setF({ ...f, prevent_skip: v })} title="처음 볼 때 건너뛰기 막기" desc="아직 안 본 곳으로 넘기지 못하게 해요. 다 본 강의는 자유롭게 넘길 수 있어요." />
        <${Switch} checked=${!!f.focus_guard} onChange=${(v) => setF({ ...f, focus_guard: v })} title="딴 짓 경고" desc="강의 보기, 듣기 평가, 단어 공부, 문법 문제지, 단어 시험, 시험 중에 다른 앱이나 창으로 나갔다 오면 경고해요. 두 번째는 그 단원을 처음부터 다시 해요. 기록은 반 → 딴 짓 경고에서 보고 되돌릴 수 있어요." />
        <${Switch} checked=${!!f.review_quiz} onChange=${(v) => setF({ ...f, review_quiz: v })} title="복습 퀴즈" desc="강의를 다 본 지 이틀, 일주일, 3주 뒤에 그 강의의 확인 문제 가운데 틀렸던 것과 몇 문항을 학생 홈에서 다시 풀게 해요. 날을 두고 다시 풀면 오래 기억해요." />
        <${Switch} checked=${!!f.chunk_read} onChange=${(v) => setF({ ...f, chunk_read: v })} title="끊어 읽기 연습" desc="강의를 다 본 학생이 그 지문의 문장을 끊어 읽기 덩어리로 나눠 덩어리마다 뜻을 맞춰요. 강의 화면과 학생 홈의 복습 칸에 떠요. 숙제는 아니에요." />
      </div></section>
      <section class="panel"><div class="panel-h"><h2>숙제 알림</h2></div><div class="panel-b stack">
        <${Switch} checked=${!!f.hw_warn} onChange=${(v) => setF({ ...f, hw_warn: v })} title="학생 앱을 열면 경고 창 띄우기" desc="마감이 지났거나 곧 마감인 숙제(강의 보기, 숙제 내기)를 아직 안 끝낸 학생에게 보여요." />
        <${Switch} checked=${!!f.push_auto} onChange=${(v) => setF({ ...f, push_auto: v })} title="매일 휴대폰 앱 알림 보내기" desc="알림을 켠 학생 휴대폰에 곧 마감이거나 마감이 지난 숙제를 하루 한 번 알려요. 마감이 지나고 일주일까지 보내요." />
        ${f.push_auto && html`<div class="stack sm"><div class="label">보내기 시작하는 시각 (오후)</div><${Seg} value=${Number(f.push_hour)} onChange=${(v) => setF({ ...f, push_hour: v })} options=${[15, 16, 17, 18, 19, 20].map((h) => [h, `${h - 12}시`])} label="보내기 시작하는 시각" />
          <div class="faint" style="font-size:12.5px">이 시각부터 세 시간 안에 차례로 보내요.</div></div>`}
        <div class="notice" style="font-size:13.5px"><${Icon} name="bell" /><div>지금 알림을 켠 학생은 <b class="num">${s.push_students || 0}명</b>이에요. 학생이 학생 앱 홈이나 내 정보에서 '알림 받기'를 눌러야 받아요. 아이폰은 홈 화면에 추가한 앱에서만 켤 수 있어요. 숙제 화면의 '지금 앱 알림 보내기'로 바로 보낼 수도 있어요.</div></div>
      </div></section>
      <section class="panel"><div class="panel-h"><h2>새 강의 기본값</h2></div><div class="panel-b stack">
        <div class="stack sm"><div class="label">강의 길이</div><${Seg} value=${Number(f.default_minutes)} onChange=${(v) => setF({ ...f, default_minutes: v })} options=${[[10, '10분'], [15, '15분'], [20, '20분']]} /></div>
        <div class="stack sm"><div class="label">말투</div><${Seg} value=${f.default_tone} onChange=${(v) => setF({ ...f, default_tone: v })} options=${TONE_OPTS} /></div>
      </div></section>
      ${dirty && html`<div class="bottom-bar"><span class="muted" style="align-self:center;font-size:13px;margin-right:auto">저장하지 않은 변경이 있어요</span><${Btn} kind="primary" icon="save" busy=${busy === 'save'} onClick=${save}>저장</${Btn}></div>`}
    </div>`;
}

// ---------------------------------------------------------------- 원장님 학원 열쇠 (12/19, 서버 src/share.js)
// 형님 사이트: 학원마다 열쇠를 만들어 드리고, 끄면 그 학원은 10분 안에 교재 자료(단어 증보 교재, 어원, 보카 예문, 문법 문제)가 끊겨요.
// 열쇠 글자는 만들 때 한 번만 보여요 (사이트에는 열쇠를 알아볼 표시만 남아요)
function ShareKeys() {
  const { data, reload } = useAsync(() => api('/api/admin/share-keys'), []);
  const { data: ad, reload: reloadAsks } = useAsync(() => api('/api/admin/share-keys/asks'), []);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [made, setMade] = useState(null);
  const make = async (e) => {
    if (e) e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy('make');
    try {
      const r = await api('/api/admin/share-keys', { method: 'POST', body: { name: name.trim() } });
      setMade({ name: r.item.name, key: r.key });
      setName('');
      reload(true);
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const turn = async (k) => {
    if (k.on && !(await confirmBox({ title: `${k.name} 열쇠를 끌까요?`, body: '그 학원 사이트가 다음에 자료를 확인할 때(보통 10분 안) 단어 증보 교재, 어원, 보카 예문, 문법 문제가 비어요. 그 사이트가 형님 사이트에 닿지 못하는 동안에는 받아 둔 자료를 그대로 써요. 다시 켜면 10분쯤 안에 다시 나와요.', ok: '끄기' }))) return;
    setBusy(`t${k.id}`);
    try {
      await api(`/api/admin/share-keys/${k.id}`, { method: 'PATCH', body: { on: !k.on } });
      toast(k.on ? '껐어요' : '켰어요');
      reload(true);
      reloadAsks(true);
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const del = async (k) => {
    if (!(await confirmBox({ title: `${k.name} 열쇠를 지울까요?`, body: '지우면 되살릴 수 없어요. 그 학원 사이트가 다음에 자료를 확인할 때(보통 10분 안) 자료가 비고, 다시 드리려면 새 열쇠를 만들어야 해요.', ok: '지우기', danger: true }))) return;
    setBusy(`d${k.id}`);
    try {
      await api(`/api/admin/share-keys/${k.id}`, { method: 'DELETE' });
      toast('지웠어요');
      reload(true);
      reloadAsks(true);
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  // 자료 신청: 허락하면 그 학원 사이트가 10분 안에 열쇠를 받아 가요 (원장님은 붙여 넣지 않아요)
  const answer = async (a, yes) => {
    if (!yes && !(await confirmBox({ title: `${a.name} 신청을 허락하지 않을까요?`, body: a.status === 'done' ? '받아 간 열쇠를 꺼요. 그 학원은 10분쯤 안에 교재 자료가 비어요. 나중에 허락을 누르면 다시 나와요.' : '그 학원에는 교재 자료가 나오지 않아요. 나중에 허락을 누르면 10분 안에 나와요.', ok: '허락하지 않기' }))) return;
    setBusy(`a${a.id}`);
    try {
      await api(`/api/admin/share-keys/asks/${a.id}`, { method: 'POST', body: { ok: yes } });
      toast(yes ? '허락했어요. 그 학원 강의실에 10분 안에 자료가 들어가요' : '허락하지 않았어요');
      reloadAsks(true);
      reload(true);
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const dropAsk = async (a) => {
    if (!(await confirmBox({ title: `${a.name} 신청 줄을 지울까요?`, body: '신청 줄만 지워요. 받아 간 열쇠는 아래 열쇠 목록에서 따로 끄거나 지워요. 그 학원 사이트가 다시 신청하면 새 줄이 생겨요.', ok: '지우기', danger: true }))) return;
    setBusy(`x${a.id}`);
    try {
      await api(`/api/admin/share-keys/asks/${a.id}`, { method: 'DELETE' });
      reloadAsks(true);
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const asks = (ad && ad.asks) || [];
  const askText = (a) => (a.status === 'wait' ? '허락을 기다려요' : a.status === 'ok' ? '허락했어요. 그 학원 사이트가 열쇠를 받아 가기 전이에요' : a.status === 'no' ? '허락하지 않았어요' : a.key_on === false ? '받아 간 열쇠가 꺼져 있어요' : a.key_on === null ? '받아 간 열쇠를 지웠어요' : '열쇠를 받아 갔어요');
  const keys = (data && data.keys) || [];
  return html`<section class="panel"><div class="panel-h"><h2>원장님 학원 열쇠</h2></div><div class="panel-b stack">
      <p class="muted" style="margin:0;font-size:13.5px">공개판으로 강의실을 만든 원장님 사이트가 새 판을 받으면, 원장님이 강의실에 들어올 때 여기로 자료 신청이 저절로 와요. <b>허락</b>을 누르면 그 학원이 10분 안에 단어 증보 교재, 어원, 보카 예문, 문법 문제를 받아 가요. 원장님은 열쇠를 붙여 넣지 않아도 돼요. 형님이 사이트를 새로 올리거나 열쇠를 끄면, 그 학원에서 자료를 열 때 마지막 확인에서 10분이 지났으면 바뀐 대로 나와요(새 자료, 또는 빈 자료). 이미 열어 둔 화면은 새로 고쳐야 바뀔 수 있어요.</p>
      ${asks.length > 0 && html`<div class="stack sm"><div class="label">자료 신청</div><ul class="rows" style="margin:0">${asks.map((a) => html`<li class="row" key=${`a${a.id}`}>
          <div style="flex:1;min-width:0"><div class="row wrap" style="gap:6px 8px"><b>${a.name}</b><span class=${`chip ${a.status === 'wait' ? 'amber' : a.status === 'no' ? '' : 'ivy'}`}>${askText(a)}</span>${!a.checked && html`<span class="chip" title="신청할 때 그 사이트에 닿지 않아서 정말 그 사이트가 보낸 신청인지 아직 확인하지 못했어요. 그 사이트가 다시 신청하면(보통 10분 안) 확인되고 그때 허락할 수 있어요. 급하면 아래에서 열쇠를 직접 만들어 드려요">주소 확인 중</span>`}</div>
            <div class="faint num" style="font-size:12.5px;margin-top:2px;word-break:break-all"><a href=${a.site} target="_blank" rel="noopener noreferrer">${a.site.replace(/^https:\/\//, '')}</a>, 신청한 날 ${fmtDate(a.created_at)}</div></div>
          <div class="row" style="gap:4px;flex:none">
            ${a.checked && (a.status === 'wait' || a.status === 'no' || (a.status === 'done' && a.key_on !== true)) && html`<${Btn} size="sm" busy=${busy === `a${a.id}`} onClick=${() => answer(a, true)}>허락</${Btn}>`}
            ${(a.status === 'wait' || a.status === 'ok' || (a.status === 'done' && a.key_on === true)) && html`<${Btn} kind="ghost" size="sm" busy=${busy === `a${a.id}`} onClick=${() => answer(a, false)}>${a.status === 'wait' ? '허락 안 함' : '끊기'}</${Btn}>`}
            <button class="btn ghost icon sm" title="신청 줄 지우기" aria-label=${`${a.name} 신청 줄 지우기`} disabled=${busy === `x${a.id}`} onClick=${() => dropAsk(a)}><${Icon} name="trash" size="sm" /></button></div>
        </li>`)}</ul></div>`}
      <div class="label" style="margin-top:4px">열쇠를 직접 만들어 드리기</div>
      <form class="row wrap" style="gap:8px;align-items:flex-end" onSubmit=${make}>
        <div style="flex:1;min-width:200px"><${Field} label="학원 이름"><input value=${name} maxlength="60" onInput=${(e) => setName(e.target.value)} placeholder="예: 행복영어학원" autocomplete="off" /></${Field}></div>
        <${Btn} type="submit" icon="key" busy=${busy === 'make'} disabled=${!name.trim()}>만들기</${Btn}>
      </form>
      ${made && html`<div class="notice amber" role="status"><${Icon} name="key" /><div style="min-width:0;flex:1"><b>${made.name} 열쇠</b>
        <div class="code" style="margin:6px 0;word-break:break-all">${made.key}</div>
        <div class="row wrap" style="gap:8px;align-items:center"><${Btn} type="button" size="sm" icon="copy" onClick=${() => copyText(made.key, '복사했어요. 원장님께 전해 주세요')}>열쇠 복사</${Btn}>
          <span style="font-size:13px">이 열쇠는 지금 한 번만 보여요. 잃어버리면 새로 만들어 드려요.</span>
          <button type="button" class="btn ghost sm" onClick=${() => setMade(null)}>닫기</button></div></div></div>`}
    </div>
    ${!data ? html`<div class="panel-b" style="padding-top:0"><${Skel} h=${60} /></div>`
      : keys.length ? html`<ul class="rows">${keys.map((k) => html`<li class="row" key=${k.id}>
          <div style="flex:1;min-width:0"><div class="row wrap" style="gap:6px 8px"><b>${k.name}</b><span class=${`chip ${k.on ? 'ivy' : ''}`}>${k.on ? '켜짐' : '꺼짐'}</span></div>
            <div class="faint num" style="font-size:12.5px;margin-top:2px">만든 날 ${fmtDate(k.created_at)}, ${k.last_at ? `마지막으로 받아 간 때 ${ago(k.last_at)}, ${k.hits}번 받아 감` : '아직 받아 가지 않았어요'}</div></div>
          <div class="row" style="gap:4px;flex:none">
            <${Btn} kind="ghost" size="sm" busy=${busy === `t${k.id}`} onClick=${() => turn(k)}>${k.on ? '끄기' : '켜기'}</${Btn}>
            <button class="btn ghost icon sm" title="지우기" aria-label=${`${k.name} 열쇠 지우기`} disabled=${busy === `d${k.id}`} onClick=${() => del(k)}><${Icon} name="trash" size="sm" /></button></div>
        </li>`)}</ul>`
      : html`<div class="panel-b" style="padding-top:0"><p class="muted" style="margin:0;font-size:14px">아직 만든 열쇠가 없어요.</p></div>`}
  </section>`;
}
// 원장님 학원 사이트(공개판): 형님께 받은 열쇠 한 줄을 붙여 넣어요. 열쇠 글자는 다시 보여 주지 않고, 넣었는지만 보여요
function ShareKeyIn({ s, onDone }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const save = async (e) => {
    if (e) e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy('save');
    try {
      const r = await api('/api/admin/share-key', { method: 'PUT', body: { key: key.trim() } });
      toast(r.reached ? '저장했어요. 이제 자료가 나와요' : '저장했어요. 지금은 형님 사이트에 닿지 않아서, 닿으면 저절로 받아요');
      setKey('');
      onDone();
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const clear = async () => {
    if (!(await confirmBox({ title: '자료 열쇠를 지울까요?', body: '단어 증보 교재, 어원, 보카 예문, 문법 문제가 비어요. 다른 기능은 그대로예요.', ok: '지우기', danger: true }))) return;
    setBusy('del');
    try {
      await api('/api/admin/share-key', { method: 'DELETE' });
      toast('지웠어요');
      onDone();
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  // 형님께 자료 신청 (src/share.js shareLink): 지금 바로 다시 묻기
  const check = async () => {
    setBusy('link');
    try {
      const r = await api('/api/admin/share-key/link', { method: 'POST', body: { force: true } });
      toast(r.state === 'key' ? '열쇠를 받았어요. 이제 자료가 나와요' : r.state === 'wait' ? '형님께 신청해 두었어요. 형님이 허락하면 10분 안에 들어와요' : r.state === 'no' ? '형님이 아직 허락하지 않았어요' : '지금은 형님 사이트에 닿지 않아요. 잠시 뒤 저절로 다시 해요');
      onDone();
    } catch (er) {
      toastErr(er);
    }
    setBusy('');
  };
  const ask = s.share_ask_state || '';
  const off = s.share_key_set && s.share_key_state === 'off';
  const state = s.share_key_set && !off ? '열쇠를 넣었어요. 자료를 열 때 마지막 확인에서 10분이 지났으면 형님 사이트에 바뀐 것이 있는지 다시 확인해요.'
    : ask === 'wait' || ask === 'unchecked' ? '형님께 자료를 신청해 두었어요. 형님이 허락하면 10분 안에 저절로 들어와요. 따로 할 일은 없어요.'
    : ask === 'no' ? '형님이 아직 허락하지 않았어요. 형님께 여쭤 주세요.'
    : off ? '열쇠가 꺼져 있어요. 형님께 여쭤 주세요.'
    : ask === 'stopped' || ask === '' ? '아직 열쇠가 없어요. 열쇠가 없으면 그 자료만 비어 있고 다른 기능은 그대로예요. 지금 확인을 누르면 형님께 자료를 신청해요.'
    : '형님 사이트에 신청하지 못했어요. 잠시 뒤 저절로 다시 해요.';
  return html`<section class="panel"><div class="panel-h"><h2>형님 자료 열쇠</h2></div><div class="panel-b stack">
    <p class="muted" style="margin:0;font-size:13.5px">형님이 허락하면 열쇠가 저절로 들어와서 단어 증보 교재, 어원, 보카 예문, 문법 문제가 나와요. 형님 사이트에는 학원 이름과 이 강의실 주소만 보내요. 열쇠를 따로 받으셨다면 아래에 붙여 넣어도 돼요.</p>
    <div class=${`notice ${off || ask === 'no' ? 'amber' : ''}`} role="status"><${Icon} name="key" /><div style="flex:1">${state}</div>
      ${!(s.share_key_set && !off) && html`<${Btn} type="button" kind="ghost" size="sm" busy=${busy === 'link'} onClick=${check}>지금 확인</${Btn}>`}</div>
    <form class="row wrap" style="gap:8px;align-items:flex-end" onSubmit=${save}>
      <div style="flex:1;min-width:220px"><${Field} label=${s.share_key_set ? '새 열쇠로 바꾸기' : '열쇠'}><input value=${key} onInput=${(e) => setKey(e.target.value)} placeholder="ivk_ 로 시작하는 한 줄" autocomplete="off" autocapitalize="off" spellcheck="false" /></${Field}></div>
      <${Btn} type="submit" icon="save" busy=${busy === 'save'} disabled=${!key.trim()}>저장</${Btn}>
      ${s.share_key_set && html`<${Btn} type="button" kind="ghost" busy=${busy === 'del'} onClick=${clear}>지우기</${Btn}>`}
    </form>
  </div></section>`;
}

// 제작 엔진 설치 파일은 윈도우 전용이에요 (11/29: 맥북에서 받은 원장님 화면에 .bat 이 글자 편집기로 열렸어요).
// 맥, 아이패드, 휴대폰이면 받기 전에 윈도우 PC에서 하라고 알려요. 받으면 연결 코드가 바뀌어 이미 연결된 엔진이 끊기기도 해서요
function nonWindowsDevice() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if (/Windows/i.test(ua)) return '';
  if (/iPhone|Android/i.test(ua)) return '휴대폰';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return '아이패드';
  if (/Macintosh|Mac OS/i.test(ua)) return '맥';
  return '윈도우가 아닌 컴퓨터';
}
// '맥이에요', '아이패드예요' (받침이 있으면 이에요)
const isYo = (w) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? `${w}이에요` : `${w}예요`; };

function SettingsEngine({ owner }) {
  const { data, reload } = useAsync(() => api('/api/admin/settings'), []);
  const [busy, setBusy] = useState('');
  const [code, setCode] = useState('');
  const [anyway, setAnyway] = useState(false);
  const notWin = nonWindowsDevice();
  useEffect(() => {
    const t = setInterval(() => reload(true), 20000);
    return () => clearInterval(t);
  }, []);
  if (!data) return html`<${Skel} h=${30} w="40%" mb=${20} /><${Skel} h=${240} />`;
  const s = data.settings;
  const on = engineOnline(s.engine_last_seen);
  const makeCode = async () => {
    if (s.engine_connected && !(await confirmBox({ title: '연결 코드를 새로 만들까요?', body: '지금 연결된 제작 엔진은 새 코드를 넣기 전까지 작동하지 않아요.', ok: '새로 만들기' }))) return;
    try {
      const r = await api('/api/admin/engine-token', { method: 'POST', body: {} });
      setCode(r.code);
      reload(true);
    } catch (e) {
      toastErr(e);
    }
  };
  const getInstaller = async () => {
    if (s.engine_connected && !(await confirmBox({ title: '설치 파일을 새로 받을까요?', body: '새 설치 파일을 받으면 지금 연결된 엔진은 새 설치 파일로 다시 설치하기 전까지 작동하지 않아요.', ok: '받기' }))) return;
    setBusy('inst');
    try {
      const r = await fetch('/api/admin/engine-installer', { method: 'POST', headers: { 'X-Ivy': '1' }, credentials: 'same-origin' });
      if (!r.ok) throw new Error('설치 파일을 만들지 못했어요.');
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'IvyEngine-Setup.bat';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 2000);
      toast('설치 파일을 받았어요. 학원 PC에서 실행해 주세요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const info = s.engine_info || {};
  return html`<div class="ph"><div><h1>제작 엔진</h1><div class="sub">학원 PC의 제작 엔진이 대본, 목소리, 판서 영상, 자막을 만들어요.</div></div></div>
    <div class="stack lg">
      <div class="eng-card chalkboard">
        <div class="ei"><${Icon} name="cpu" size="lg" /></div>
        <div style="flex:1;min-width:0"><div class="et">${on ? '켜져 있어요' : s.engine_connected ? '꺼져 있어요' : '아직 연결 전이에요'}</div>
          <div class="ed">${on ? `${info.host || '학원 PC'}에서 ${info.status || '대기 중'}` : s.engine_connected ? `마지막 연결 ${ago(s.engine_last_seen)}. 학원 PC에서 제작 엔진을 켜 주세요.` : '아래 순서대로 학원 PC에 설치해 주세요.'}</div></div>
        <span class=${`eng-dot ${on && creditWait(info) ? 'wait' : on ? 'on' : s.engine_connected ? 'off' : ''}`}></span>
      </div>
      ${s.engine_info && html`<div class="eng-info"><span><i>PC</i>${info.host || '학원 PC'}</span><span><i>버전</i>${info.version || '-'}</span><span><i>마지막 연결</i>${ago(s.engine_last_seen)}</span></div>`}
      ${on && creditWait(info) && html`<div class="notice amber" role="status"><${Icon} name="alert" /><div><b>Claude API 크레딧이 없어서 대본과 문제 만들기를 멈춰 두었어요.</b>
        <div style="font-size:13.5px;margin-top:2px">${owner ? '충전하면 몇 분 안에 저절로 이어서 만들어요. Claude 앱 구독과는 따로, Claude Console의 결제 화면에서 충전해요.' : '원장님이 충전하면 몇 분 안에 저절로 이어서 만들어요.'} 영상, 자막, 학생 이름 목소리는 그동안에도 만들어요.</div>
        ${owner && html`<a class="btn secondary sm" style="margin-top:10px" href=${BILLING_URL} target="_blank" rel="noopener"><${Icon} name="external" size="sm" />크레딧 충전하기</a>`}</div></div>`}
      ${!owner && html`<p class="muted" style="margin:0;font-size:14px">엔진 설치와 연결은 원장님 계정에서 해요. 엔진이 꺼져 있으면 학원 PC에서 제작 엔진을 켜 주세요.</p>`}
      ${owner && html`<section class="panel"><div class="panel-h"><h2>${s.engine_connected ? '다른 PC에 설치하거나 다시 설치하기' : '설치하기'}</h2></div><div class="panel-b stack">
        <ol class="how">
          <li>학원 PC(윈도우)에서 이 사이트에 로그인해요.</li>
          <li><b>엔진 설치 파일 받기</b>를 눌러 받은 파일을 실행해요. 파란 경고 창이 뜨면 <b>추가 정보 → 실행</b>을 눌러요.</li>
          <li>설치가 끝나면 엔진 설정 화면이 열려요. Claude API 키와 선생님 목소리를 골라 저장해요.</li>
        </ol>
        <p class="muted" style="margin:0;font-size:13.5px">그다음부터는 엔진이 스스로 새 버전으로 바뀌어요.</p>
        <p class="muted" style="margin:0;font-size:13.5px">GitHub 공개판에서 받은 설치 파일(IvyEngine-Setup.bat)을 쓸 때는 먼저 <b>연결 코드만 만들기</b> → <b>코드 복사</b>를 누른 뒤 그 파일을 실행해요. 복사해 둔 코드를 저절로 찾아요.</p>
        ${notWin && !anyway
          ? html`<div class="notice amber" role="status"><${Icon} name="alert" /><div><b>지금 이 기기는 ${isYo(notWin)}. 제작 엔진은 윈도우 PC에만 설치돼요.</b>
              <div style="font-size:13.5px;margin-top:2px">학원 윈도우 PC에서 이 사이트에 로그인해 이 화면을 열고 <b>엔진 설치 파일 받기</b>를 눌러 주세요. 반, 학생, 숙제 관리는 ${notWin}에서도 그대로 돼요.</div>
              <button type="button" class="btn link" style="margin-top:6px;padding:0;font-size:13px" onClick=${() => setAnyway(true)}>그래도 여기서 받기 (윈도우 PC로 옮겨 실행할 때)</button></div></div>`
          : html`<div class="row wrap" style="gap:8px"><${Btn} kind="primary" icon="monitorDown" busy=${busy === 'inst'} onClick=${getInstaller}>엔진 설치 파일 받기</${Btn}>
          ${code ? null : html`<${Btn} kind="ghost" size="sm" icon="link" onClick=${makeCode}>연결 코드만 만들기</${Btn}>`}</div>`}
        ${s.engine_connected && html`<div class="faint" style="font-size:12.5px">설치 파일을 새로 받으면 예전 연결은 끊기고 새 연결로 바뀌어요. 설치 파일 안에 연결 정보가 있으니 다른 사람에게 보내지 마세요.</div>`}
        ${code && html`<div class="stack sm"><div class="code">${code}</div><div class="row" style="gap:8px"><${Btn} kind="primary" size="sm" icon="copy" onClick=${() => copyText(code)}>코드 복사</${Btn}><span class="faint" style="font-size:12.5px">이 코드는 지금만 보여요.</span></div></div>`}
      </div></section>`}
    </div>`;
}

// ---------------------------------------------------------------- 설정 → 기록 백업 (11/11 원장님 '학생 기록 백업은 주 1회 내려받게')
// 학원 PC 의 제작 엔진이 일주일에 한 번 스스로 내려받아요 (1.11.6 엔진부터). 여기서는 원장님이 직접 내려받을 수 있어요.
// 서버는 표마다 몇 줄씩 나눠서 줘요 (src/api_backup.js). 화면이 차례로 받아 파일 하나로 묶어요 (엔진이 만드는 파일과 같은 모양)
async function downloadBackup(onProgress) {
  const info = await api('/api/admin/backup');
  const tables = info.tables || [];
  const parts = [`${JSON.stringify({ ivyclass_backup: 1, at: Math.floor(Date.now() / 1000), origin: location.origin, by: 'web', tables: tables.map((t) => t.name) })}\n`];
  let rows = 0;
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    let after = 0;
    for (;;) {
      onProgress({ i: i + 1, n: tables.length, rows });
      const page = await api(`/api/admin/backup?table=${t.name}&after=${after}`);
      if (page.rows && page.rows.length) {
        parts.push(`${JSON.stringify({ table: t.name, rows: page.rows })}\n`);
        rows += page.rows.length;
      }
      if (!page.next || page.next === after) break;
      after = page.next;
    }
  }
  // 줄여서(gzip) 저장해요. 줄이기를 못 하는 브라우저는 그대로
  let blob = new Blob(parts, { type: 'application/json' });
  let ext = 'jsonl';
  if (typeof CompressionStream === 'function') {
    try {
      blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
      ext = 'jsonl.gz';
    } catch {
      /* 그대로 저장해요 */
    }
  }
  const d = new Date();
  const name = `ivyclass-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.${ext}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  await api('/api/admin/backup/done', { method: 'POST', body: { rows, bytes: blob.size } }).catch(() => {});
  return { name, rows, bytes: blob.size };
}
// 다른 학원에 자료 나눠 주기 (11/29 형님: 아이비 보카마스터 2.0 과 모의고사 자료를 원장님들께. 단어는 2.0 자료만)
// 받은 학원은 반 → 단어의 '자료 꾸러미 올리기'와 새 강의 → 기출 문제 은행의 '기출 자료 파일 넣기'로 그대로 넣어요. 학생 기록은 넣지 않아요
function saveFile(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const dayStamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
async function ccJson(name) {
  const r = await fetch(`/media/voca/cc/${name}`, { credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? '이 강의실에 단어 자료 꾸러미가 아직 없어요.' : '단어 자료를 받지 못했어요. 다시 해 주세요.');
  return r.json();
}
// 아이비 보카마스터 2.0 세트만: 세트 목록(index.json)과 카드 묶음(pNN.json)에서 2.0 세트만 남겨요. 자료 고침(fix/main)과 2.0 예문 세트 문서도 함께
async function vocaV2Pack(onStep) {
  const { isV2 } = await import('./voca/ivybook.js');
  onStep('세트 목록을 읽는 중');
  const idx = await ccJson('index.json');
  const sets = (idx.sets || []).filter((x) => isV2(x.id));
  if (!sets.length) throw new Error('아이비 보카마스터 2.0 세트를 찾지 못했어요.');
  const want = new Set(sets.map((x) => x.id));
  const ps = [...new Set(sets.map((x) => x.p))].sort((a, b) => a - b);
  const files = { 'index.json': { ...idx, sets } };
  let cards = 0;
  for (let i = 0; i < ps.length; i++) {
    onStep(`카드 묶음 읽는 중 (${i + 1}/${ps.length})`);
    const name = `p${String(ps[i]).padStart(2, '0')}.json`;
    const arr = (await ccJson(name)).filter((x) => want.has(x.id));
    files[name] = arr;
    cards += arr.length;
  }
  onStep('고친 뜻과 예문을 읽는 중');
  const { docs: all } = await api('/api/admin/share-pack/voca-docs');
  const docs = {};
  for (const [path, d] of Object.entries(all || {})) if (path === 'fix/main' || want.has(path.slice(5).replace(/~ex$/, ''))) docs[path] = d; // 예문 문서는 'sets/<세트>~ex' 예요
  onStep('파일로 묶는 중');
  let blob = new Blob([JSON.stringify({ ivy_voca_pack: 1, what: '아이비 보카마스터 2.0', at: Math.floor(Date.now() / 1000), files, docs })], { type: 'application/json' });
  blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const name = `ivy-voca-data-v2-${dayStamp()}.json.gz`;
  saveFile(blob, name);
  return `${name} (세트 ${sets.length}개, ${fmtBytes(blob.size)})`;
}
async function mockPack(onStep) {
  const items = [];
  let after = 0, total = 0;
  for (;;) {
    const r = await api(`/api/admin/share-pack/mock?after=${after}`);
    if (r.total != null) total = r.total;
    items.push(...(r.items || []));
    onStep(`기출 문항 읽는 중 ${items.length.toLocaleString()}/${total.toLocaleString()}`);
    if (!r.next) break;
    after = r.next;
  }
  if (!items.length) throw new Error('이 강의실에 기출 자료가 아직 없어요.');
  const blob = new Blob([JSON.stringify({ items, at: Math.floor(Date.now() / 1000) })], { type: 'application/json' });
  const name = `ivy_mock_bank_all_${dayStamp()}.json`;
  saveFile(blob, name);
  return `${name} (${items.length.toLocaleString()}문항, ${fmtBytes(blob.size)})`;
}
// 아이비 그래머 교재 글: 고친 개념 정리, 문제집, 개념 이름표. 교재 원문은 프로그램에 이미 들어 있어요
async function grBookPack() {
  const r = await api('/api/admin/share-pack/gr-book');
  const rows = r.rows || [];
  if (!rows.length) throw new Error('이 강의실에는 고친 교재 글이 아직 없어요. 문법 → 관리 → 교재 인쇄에서 글을 고치면 여기에 담겨요.');
  const blob = new Blob([JSON.stringify({ kind: 'ivy-gr-book', rows, at: Math.floor(Date.now() / 1000) })], { type: 'application/json' });
  const name = `ivy_grammar_book_${dayStamp()}.json`;
  saveFile(blob, name);
  const n = (k) => rows.filter((x) => x[0] === k).length;
  return `${name} (개념 정리 ${n('note')}개, 문제집 ${n('work')}강, 개념 이름 ${n('label')}개)`;
}
function SharePack() {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy('grin');
    setMsg('교재 글 파일을 읽고 있어요.');
    let n = 0;
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.kind !== 'ivy-gr-book' || !Array.isArray(d.rows)) throw new Error('아이비 그래머 교재 글 파일이 아니에요. ivy_grammar_book_날짜.json 파일을 골라 주세요.');
      if (!d.rows.length) throw new Error('파일에 넣을 교재 글이 없어요.');
      for (let i = 0; i < d.rows.length; i += 400) {
        const r = await api('/api/admin/gr/book-import', { method: 'POST', body: { rows: d.rows.slice(i, i + 400) } });
        n += r.n || 0;
        setMsg(`교재 글 넣는 중 ${Math.min(i + 400, d.rows.length)}/${d.rows.length}`);
      }
      setMsg(`교재 글 ${n}줄을 넣었어요. 문법의 교재 인쇄 화면에서 확인해 보세요.`);
    } catch (err) {
      const reason = err instanceof SyntaxError ? '파일 형식을 읽을 수 없어요. 아이비 그래머 교재 글 파일을 골라 주세요.' : err.message || '다시 시도해 주세요.';
      setMsg(`${n ? `교재 글 ${n}줄까지 저장을 확인했어요. ` : ''}가져오기를 마치지 못했어요. ${reason}`);
    }
    setBusy('');
  };
  const run = (k, fn) => async () => {
    setBusy(k);
    setMsg('자료 파일을 준비하고 있어요.');
    try {
      const out = await fn(setMsg);
      setMsg(`${out}을 내려받기 폴더에 저장했어요.`);
    } catch (e) {
      if (!staleReload(e)) setMsg(`자료 파일을 만들지 못했어요. ${e.message || '다시 시도해 주세요.'}`);
    }
    setBusy('');
  };
  return html`<section class="panel"><div class="panel-h"><h2>다른 학원에 자료 나눠 주기</h2></div><div class="panel-b stack">
    <p class="muted" style="margin:0;font-size:14px">아이비클래스를 쓰는 다른 원장님께 드릴 자료 파일을 만들어요. 학생, 반, 성적 기록은 들어가지 않아요.</p>
    <div class="row wrap" style="gap:8px"><${Btn} icon="download" busy=${busy === 'voca'} disabled=${!!busy} onClick=${run('voca', vocaV2Pack)}>아이비 보카마스터 2.0 꾸러미</${Btn}>
      <${Btn} icon="download" busy=${busy === 'mock'} disabled=${!!busy} onClick=${run('mock', mockPack)}>모의고사 기출 자료 파일</${Btn}>
      <${Btn} icon="download" busy=${busy === 'gr'} disabled=${!!busy} onClick=${run('gr', grBookPack)}>아이비 그래머 교재 글</${Btn}>
      <label class="btn secondary" style=${`cursor:pointer;${busy ? 'opacity:.42;pointer-events:none' : ''}`}><${Icon} name="upload" />받은 교재 글 넣기<input type="file" accept=".json,application/json" class="sr" disabled=${!!busy} onChange=${pick} /></label></div>
    <div role="status" class=${msg ? 'muted' : 'sr'} style="font-size:13.5px">${msg}</div>
    <ul class="bk-notes">
      <li><b>단어</b>받은 원장님은 반 → 단어에서 <b>자료 꾸러미 파일 고르기</b>로 이 파일을 넣어요. 2.0 세트와 고친 뜻, 예문만 들어 있어요.</li>
      <li><b>기출</b>받은 원장님은 새 강의 → 기출 문제 은행에서 <b>기출 자료 파일 넣기</b>로 이 파일을 넣어요. 해석 교정과 뽑아 둔 단어까지 들어 있어요.</li>
      <li><b>문법 교재</b>교재 3권의 원문은 프로그램에 이미 들어 있어요. 이 단추의 파일에는 원장님이 고친 개념 정리, 문제집, 개념 이름이 들어 있어요. 받은 원장님은 <b>받은 교재 글 넣기</b>로 넣으면 문법 → 교재 열기에서 개념책과 문제집을 인쇄하고 강의를 만들 수 있어요. 문제 자료실은 없어도 돼요.</li>
      <li><b>문법 문제 자료실</b>숙제로 낼 문제를 고르려면 학원 PC의 <b>영문법_자료실</b> 폴더를 압축해서 따로 드려요. 받은 원장님은 문법 화면에 그 폴더 위치를 넣고 <b>올리기 시작</b>을 눌러요.</li>
      <li><b>조심할 것</b>기출 지문은 교육청·평가원 문항이에요. GitHub 같은 공개된 곳에 올리지 말고 아는 원장님께만 따로 드려요.</li>
    </ul>
  </div></section>`;
}

function SettingsBackup() {
  const { data, reload } = useAsync(() => api('/api/admin/backup'), []);
  const [prog, setProg] = useState(null);
  const [done, setDone] = useState(null);
  const run = async () => {
    setDone(null);
    setProg({ i: 0, n: 1, rows: 0 });
    try {
      const r = await downloadBackup(setProg);
      setDone(r);
      toast('기록을 내려받았어요');
      reload(true);
      emit('ivy:changed');
    } catch (e) {
      toastErr(e);
    }
    setProg(null);
  };
  const last = data && data.last;
  const days = last ? Math.floor((Date.now() / 1000 - last.at) / 86400) : null;
  return html`<div class="ph"><div><h1>기록 백업</h1><div class="sub">학생 기록을 일주일에 한 번 학원 PC에 내려받아 둬요. 사이트에 문제가 생겨도 기록을 되살릴 수 있어요.</div></div></div>
    <div class="stack lg">
      <section class="panel"><div class="panel-h"><h2>마지막으로 내려받은 때</h2></div><div class="panel-b stack">
        ${!data ? html`<${Skel} h=${28} w="60%" mb=${0} />`
          : last ? html`<div class="row wrap" style="gap:10px;align-items:center"><span class=${`chip ${days > 9 ? 'rose' : 'ivy'}`}><span class="dot"></span>${days === 0 ? '오늘' : `${days}일 전`}</span>
              <span>${fmtDate(last.at, true)}, ${last.by === 'engine' ? `학원 PC 제작 엔진${last.who ? ` (${last.who})` : ''}이 스스로` : `${last.who || '원장님'}이 직접`} 받았어요. ${(last.rows || 0).toLocaleString()}줄, ${fmtBytes(last.bytes || 0)}</span></div>
            ${last.dir ? html`<div class="muted" style="font-size:13.5px">저장한 곳: ${last.dir}</div>` : null}`
          : html`<div class="notice amber"><${Icon} name="alert" /><div>아직 한 번도 내려받지 않았어요. 학원 PC의 제작 엔진을 켜 두면 스스로 받고, 아래 단추로 지금 받을 수도 있어요.</div></div>`}
        <div class="row wrap" style="gap:10px;align-items:center"><${Btn} kind="primary" icon="download" busy=${!!prog} onClick=${run}>지금 내려받기</${Btn}>
          ${prog ? html`<span class="muted num" style="font-size:13.5px">받는 중 ${prog.i}/${prog.n}, ${prog.rows.toLocaleString()}줄</span>` : done ? html`<span class="muted" style="font-size:13.5px">${done.name} (${done.rows.toLocaleString()}줄, ${fmtBytes(done.bytes)})을 내려받기 폴더에 저장했어요.</span>` : null}</div>
      </div></section>
      <${SharePack} />
      <section class="panel"><div class="panel-h"><h2>알아 두실 것</h2></div><div class="panel-b">
        <ul class="bk-notes">
          <li><b>스스로 받기</b>학원 PC의 제작 엔진이 켜져 있으면 일주일에 한 번 '문서' 폴더 안 '아이비클래스 백업' 폴더에 저장해요. 받고 나면 저장한 곳이 위에 나와요. 최근 8개만 두고 오래된 것은 지워요.</li>
          <li><b>들어 있는 것</b>반, 학생, 숙제, 시청 기록, 답안과 점수, 문법, 듣기, 단어, 보고서 한마디, 강의와 문제예요. 영상과 음원 파일은 들어 있지 않아요.</li>
          <li><b>안 들어 있는 것</b>비밀번호와 연결 코드는 넣지 않아요. 기록을 되살린 뒤에는 학생 비밀번호를 새로 만들어 줘야 해요.</li>
          <li><b>조심할 것</b>파일에 학생 이름과 성적이 들어 있어요. 다른 사람에게 보내지 마세요.</li>
          <li><b>되살리기</b>파일을 개발 도우미(Claude, ChatGPT)에게 주고 되살려 달라고 하면 돼요. 지난 7일 안의 일은 파일 없이도 되돌릴 수 있어요.</li>
        </ul>
      </div></section>
    </div>`;
}

function SettingsAccount({ me, info, rc0, onLogout }) {
  const [pw, setPw] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const { data: rc, reload } = useAsync(() => (me.owner ? api('/api/admin/recovery') : Promise.resolve(null)), []);
  const [rcOpen, setRcOpen] = useState(rc0);
  useEffect(() => {
    if (rc0) setRcOpen(true);
  }, [rc0]);
  const changePw = async () => {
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
  const closeRc = () => {
    setRcOpen(false);
    if (rc0) go('/settings/account');
  };
  const made = rc && rc.made_at ? fmtDate(rc.made_at).replace(/ \(.\)$/, '') : '';
  return html`<div class="ph"><div><h1>내 계정</h1><div class="sub">${me.name}, 아이디 ${me.login_id}</div></div>
      <div class="actions"><${Btn} icon="logout" onClick=${onLogout}>로그아웃</${Btn}></div></div>
    <div class="stack lg">
      <section class="panel"><div class="panel-h"><h2>비밀번호 바꾸기</h2></div><div class="panel-b stack">
        <div class="grid2"><${Field} label="지금 비밀번호"><input type="password" value=${pw.current} onInput=${(e) => setPw({ ...pw, current: e.target.value })} autocomplete="current-password" /></${Field}>
          <${Field} label="새 비밀번호" hint="8자 이상"><input type="password" value=${pw.next} onInput=${(e) => setPw({ ...pw, next: e.target.value })} autocomplete="new-password" /></${Field}></div>
        <div><${Btn} kind="primary" icon="lock" busy=${busy} disabled=${!pw.current || pw.next.length < 8} onClick=${changePw}>비밀번호 바꾸기</${Btn}></div>
      </div></section>
      ${!me.owner && html`<section class="panel"><div class="panel-h"><h2>비밀번호를 잊었을 때</h2></div><div class="panel-b"><p class="muted" style="margin:0;font-size:14px">원장님께 새 비밀번호를 부탁하세요. 원장님이 설정의 선생님 칸에서 다시 정해 드려요.</p></div></section>`}
      ${me.owner && html`<section class="panel"><div class="panel-h"><h2>비밀번호를 잊었을 때</h2></div><div class="panel-b" style="padding-top:0;padding-bottom:0">
        <ul class="rc-list">
          <li><div class="ri"><${Icon} name="key" /></div>
            <div class="rt"><b>복구 코드</b><p>로그인 화면에서 ‘아이디나 비밀번호를 잊었어요’를 누르고 이 코드를 넣으면, 아이디를 확인하고 새 비밀번호를 정할 수 있어요.</p></div>
            <div class="ra">${!rc ? html`<${Skel} h=${24} w="96px" mb=${0} />` : rc.ready ? html`<span class="chip ivy"><span class="dot"></span>${made}에 만듦</span>` : html`<span class="chip rose"><span class="dot"></span>아직 없어요</span>`}
              <${Btn} size="sm" kind=${rc && !rc.ready ? 'primary' : 'secondary'} icon="key" onClick=${() => setRcOpen(true)}>${rc && rc.ready ? '새로 만들기' : '만들기'}</${Btn}></div></li>
          <li><div class="ri"><${Icon} name="shield" /></div>
            <div class="rt"><b>Cloudflare 비상 코드</b><p>복구 코드까지 잃어버렸을 때 쓰는 마지막 열쇠예요. Cloudflare 의 ivyclass 설정에 SETUP_CODE 비밀값(8자 이상)을 넣으면 그 값으로도 되찾을 수 있어요. 필요할 때 그 자리에서 넣어도 돼요.</p></div>
            <div class="ra">${rc && (rc.master ? html`<span class="chip ivy"><span class="dot"></span>넣어 둠</span>` : html`<span class="chip">안 넣음</span>`)}</div></li>
          <li><div class="ri"><${Icon} name="lock" /></div>
            <div class="rt"><b>브라우저에 저장</b><p>로그인할 때 브라우저가 비밀번호를 저장할지 물으면 ‘저장’을 눌러 두세요. 다음부터 아이디와 비밀번호가 저절로 채워져요.</p></div></li>
        </ul>
      </div></section>`}
    </div>
    ${rcOpen && rc && html`<${RecoveryModal} me=${me} info=${info} had=${rc.ready} onClose=${closeRc} onDone=${() => reload(true)} />`}`;
}

// 복구 코드 만들기: 지금 비밀번호를 확인하고, 새 코드를 한 번만 보여 줘요
function RecoveryModal({ me, info, had, onClose, onDone }) {
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [replaced, setReplaced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [caps, onKey] = useCapsLock();
  const inp = useRef(null);
  useEffect(() => {
    if (inp.current) inp.current.focus();
  }, []);
  const make = async (e) => {
    if (e) e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api('/api/admin/recovery', { method: 'POST', body: { password: pw } });
      setReplaced(had);
      setCode(r.code);
      onDone();
    } catch (er) {
      setErr(er.message);
    }
    setBusy(false);
  };
  if (code) {
    return html`<${Modal} title="새 복구 코드" onClose=${onClose} footer=${html`<${Btn} kind="primary" onClick=${onClose}>보관했어요</${Btn}>`}>
      <div class="stack" style="padding-bottom:6px">
        <div class="notice amber"><${Icon} name="key" /><div>이 코드는 지금만 보여요. 휴대폰으로 사진을 찍거나 종이에 적어 집에 두세요.${replaced ? ' 예전 복구 코드는 이제 못 써요.' : ''}</div></div>
        <${RecoveryCard} code=${code} loginId=${me.login_id} academy=${info.academy_name} />
      </div></${Modal}>`;
  }
  return html`<${Modal} title=${had ? '복구 코드 새로 만들기' : '복구 코드 만들기'} onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" icon="key" busy=${busy} disabled=${!pw} onClick=${make}>만들기</${Btn}>`}>
    <form class="stack" style="padding-bottom:6px" onSubmit=${make}>
      ${had && html`<div class="notice amber"><${Icon} name="alert" /><div>새로 만들면 지금 가진 복구 코드는 바로 못 써요.</div></div>`}
      <${Field} label="지금 비밀번호" hint="본인인지 확인할게요" error=${err}><input ref=${inp} type="password" value=${pw} onInput=${(e) => setPw(e.target.value)} onKeyDown=${onKey} onKeyUp=${onKey} autocomplete="current-password" />
        <${KeyWarn} value=${pw} caps=${caps} /></${Field}>
    </form></${Modal}>`;
}

// 선생님 계정 (원장님만): 선생님을 더하고, 이름을 고치고, 비밀번호를 다시 정해 주고, 지워요
function SettingsTeachers({ me, info }) {
  const { data, reload } = useAsync(() => api('/api/admin/teachers'), []);
  const [add, setAdd] = useState(false);
  const [creds, setCreds] = useState(null);
  const [rename, setRename] = useState(null);
  const list = (data && data.teachers) || [];
  const reset = async (t) => {
    if (!(await confirmBox({ title: `${t.name} 선생님 비밀번호를 다시 정할까요?`, body: '숫자 8자리 새 비밀번호를 만들어 드려요. 그 선생님이 로그인해 둔 곳은 모두 로그아웃돼요.', ok: '다시 정하기' }))) return;
    try {
      const r = await api(`/api/admin/teachers/${t.id}/password`, { method: 'POST', body: {} });
      setCreds({ name: t.name, login_id: r.login_id, password: r.password, reset: true });
    } catch (e) {
      toastErr(e);
    }
  };
  const del = async (t) => {
    if (!(await confirmBox({ title: `${t.name} 선생님 계정을 지울까요?`, body: '그 선생님은 더 로그인할 수 없어요. 만든 강의와 반, 학생, 숙제는 그대로 남아요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/teachers/${t.id}`, { method: 'DELETE' });
      toast('지웠어요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<div class="ph"><div><h1>선생님</h1><div class="sub">선생님 계정을 더하면 그 선생님도 강의를 만들고, 반에 학생을 넣고, 숙제를 낼 수 있어요. 학원 정보, 판서 스타일, 제작 엔진은 원장님만 바꿔요.</div></div>
      <div class="actions"><${Btn} kind="primary" icon="userPlus" onClick=${() => setAdd(true)}>선생님 더하기</${Btn}></div></div>
    ${!data ? html`<${Skel} h=${160} />` : html`<section class="panel"><ul class="rows">${list.map((t) => html`<li class="row">
        <div class="avatar" style="width:36px;height:36px;font-size:14px;flex:none">${initial(t.name)}</div>
        <div style="flex:1;min-width:0"><div class="row wrap" style="gap:6px 8px"><b>${t.name}</b><span class=${`chip ${t.owner ? 'ivy' : ''}`}>${t.owner ? '원장님' : '선생님'}</span>${t.id === me.id && html`<span class="faint" style="font-size:12.5px">지금 로그인한 계정</span>`}</div>
          <div class="faint num" style="font-size:12.5px;margin-top:2px">아이디 ${t.login_id}, ${t.last_login_at ? `마지막 로그인 ${ago(t.last_login_at)}` : '아직 로그인하지 않았어요'}${t.lectures ? `, 만든 강의 ${t.lectures}개` : ''}</div></div>
        <div class="row" style="gap:2px;flex:none">
          <button class="btn ghost icon sm" title="이름 고치기" aria-label=${`${t.name} 이름 고치기`} onClick=${() => setRename(t)}><${Icon} name="pencil" size="sm" /></button>
          ${!t.owner && html`<button class="btn ghost icon sm" title="비밀번호 다시 정하기" aria-label=${`${t.name} 비밀번호 다시 정하기`} onClick=${() => reset(t)}><${Icon} name="key" size="sm" /></button>
            <button class="btn ghost icon sm" title="지우기" aria-label=${`${t.name} 지우기`} onClick=${() => del(t)}><${Icon} name="trash" size="sm" /></button>`}</div>
      </li>`)}</ul>
      ${list.length < 2 && html`<div class="panel-b" style="padding-top:0"><p class="muted" style="margin:0;font-size:14px">아직 원장님 계정만 있어요. 같이 가르치는 선생님을 더해 보세요.</p></div>`}</section>`}
    ${add && html`<${TeacherAdd} onClose=${() => setAdd(false)} onDone=${(r) => { setAdd(false); reload(true); setCreds(r); }} />`}
    ${creds && html`<${TeacherCreds} c=${creds} info=${info} onClose=${() => setCreds(null)} />`}
    ${rename && html`<${TeacherRename} t=${rename} onClose=${() => setRename(null)} onDone=${() => { setRename(null); reload(true); }} />`}`;
}

function TeacherAdd({ onClose, onDone }) {
  const [f, setF] = useState({ name: '', login_id: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const idOk = /^[A-Za-z0-9_.-]{3,40}$/.test(f.login_id.trim());
  const pwOk = !f.password || f.password.length >= 8;
  const save = async (e) => {
    if (e) e.preventDefault();
    if (!f.name.trim() || !idOk || !pwOk) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api('/api/admin/teachers', { method: 'POST', body: { ...f, login_id: f.login_id.trim() } });
      toast('선생님을 더했어요');
      onDone({ name: r.name, login_id: r.login_id, password: r.password });
    } catch (er) {
      setErr(er.message);
    }
    setBusy(false);
  };
  return html`<${Modal} title="선생님 더하기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" icon="userPlus" busy=${busy} disabled=${!f.name.trim() || !idOk || !pwOk} onClick=${save}>더하기</${Btn}>`}>
    <form class="stack" style="padding-bottom:6px" onSubmit=${save}>
      <${Field} label="이름"><input value=${f.name} onInput=${set('name')} placeholder="예: 김민지" autocomplete="off" /></${Field}>
      <div class="grid2"><${Field} label="아이디" hint="영문, 숫자 3자 이상"><input value=${f.login_id} onInput=${set('login_id')} autocapitalize="off" autocomplete="off" spellcheck="false" /></${Field}>
        <${Field} label="처음 비밀번호 (선택)" hint="비우면 숫자 8자리를 만들어 드려요" error=${pwOk ? '' : '8자 이상으로 정해 주세요'}><input value=${f.password} onInput=${set('password')} autocomplete="new-password" autocapitalize="off" spellcheck="false" /></${Field}></div>
      ${err && html`<div class="notice rose"><${Icon} name="alert" /><div>${err}</div></div>`}
      <p class="muted" style="margin:0;font-size:13.5px">더한 선생님은 강의 만들기, 반과 학생 관리, 숙제와 시험, 레벨테스트를 원장님과 같이 해요. 학원 정보, 판서 스타일, 제작 엔진, 선생님 계정은 원장님만 바꿔요.</p>
      <button type="submit" class="sr" tabindex="-1" aria-hidden="true"></button>
    </form></${Modal}>`;
}

function TeacherCreds({ c, info, onClose }) {
  const text = [`[${info.academy_name}] ${c.name} 선생님 온라인 강의실 계정`, `주소: ${location.origin}`, `아이디: ${c.login_id}`, c.password ? `비밀번호: ${c.password}` : null, '로그인한 다음 설정의 내 계정에서 비밀번호를 바꿔 주세요.'].filter(Boolean).join('\n');
  return html`<${Modal} title=${c.reset ? '새 비밀번호' : '선생님 로그인 정보'} onClose=${onClose} footer=${html`<${Btn} icon="copy" onClick=${() => copyText(text)}>안내문 복사</${Btn}><${Btn} kind="primary" onClick=${onClose}>확인</${Btn}>`}>
    <div class="stack" style="padding-bottom:6px">
      <div class="notice amber"><${Icon} name="key" /><div>${c.password ? '비밀번호는 지금만 보여요. 선생님께 전해 주거나 안내문을 복사해 두세요.' : '정해 주신 비밀번호를 선생님께 전해 주세요.'}</div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>이름</th><th>아이디</th>${c.password && html`<th>비밀번호</th>`}</tr></thead>
        <tbody><tr><td style="font-weight:700">${c.name}</td><td class="num">${c.login_id}</td>${c.password && html`<td class="num" style="font-weight:800;letter-spacing:1px">${c.password}</td>`}</tr></tbody></table></div></div></${Modal}>`;
}

function TeacherRename({ t, onClose, onDone }) {
  const [name, setName] = useState(t.name);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    if (e) e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api(`/api/admin/teachers/${t.id}`, { method: 'PUT', body: { name: name.trim() } });
      toast('이름을 고쳤어요');
      onDone();
    } catch (er) {
      toastErr(er);
    }
    setBusy(false);
  };
  return html`<${Modal} title="이름 고치기" onClose=${onClose} footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><${Btn} kind="primary" busy=${busy} disabled=${!name.trim() || name.trim() === t.name} onClick=${save}>저장</${Btn}>`}>
    <form class="stack" style="padding-bottom:6px" onSubmit=${save}><${Field} label="이름" hint="강의 화면의 만든 선생님과 메뉴에 보여요"><input value=${name} onInput=${(e) => setName(e.target.value)} autocomplete="off" /></${Field}></form></${Modal}>`;
}

function Preview({ info }) {
  const { data } = useAsync(() => api('/api/admin/preview/students'), []);
  const [uid, setUid] = useState('');
  useEffect(() => {
    if (data && data.students[0] && !uid) setUid(String(data.students[0].id));
  }, [data]);
  return html`<div class="ph"><div><h1>학생 화면 보기</h1><div class="sub">학생 앱에서 어떻게 보이는지 확인해요. 여기서 영상을 봐도 시청 기록은 남지 않아요.</div></div>
      <div class="actions">${data && data.students.length > 0 && html`<div class="field" style="width:240px"><select value=${uid} onChange=${(e) => setUid(e.target.value)} aria-label="학생 고르기">
        ${data.students.map((s) => html`<option value=${s.id}>${s.name}${s.class_name ? ` (${s.class_name})` : ''}</option>`)}</select></div>`}</div></div>
    ${data && !data.students.length ? html`<div class="panel"><${Empty} icon="users" title="학생이 없어요" action=${html`<${Btn} kind="soft" onClick=${() => go(`/classes?add=${Date.now()}`)}>학생 넣기</${Btn}>`} /></div>`
      : uid && html`<div style="display:flex;justify-content:center"><div class="phone"><div class="scr"><${StudentApp} info=${info} preview=${Number(uid)} key=${uid} /></div></div></div>`}`;
}

// 판서 스타일
const STYLE_COLORS = [
  ['subject', '주어, 목적어'],
  ['verb', '동사'],
  ['modifier', '수식어 박스, 괄호'],
  ['connector', '연결어 동그라미'],
  ['note', '위쪽 메모'],
  ['highlight', '형광펜'],
  ['accent', '번호, 제목 줄'],
];

function BoardStyle() {
  const { data } = useAsync(() => api('/api/admin/settings'), []);
  const [st, setSt] = useState(null);
  const [saved, setSaved] = useState('');
  const [solve, setSolve] = useState(''); // 모의고사 풀이 기준 (1.8.0)
  const [solveSaved, setSolveSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (data) {
      const v = normalizeStyle(data.settings.board_style);
      setSt(v);
      setSaved(JSON.stringify(v));
      const sv = data.settings.solve_rules || data.settings.solve_default || '';
      setSolve(sv);
      setSolveSaved(sv);
    }
  }, [data]);
  const drawKey = st ? JSON.stringify({ ...st, rules: '' }) : '';
  useEffect(() => {
    if (!st || !ref.current) return;
    let b = null;
    const t = setTimeout(() => {
      ref.current.innerHTML = '';
      b = mountBoard(ref.current, DEMO_SCRIPT, { mode: 'preview', academy: data.settings.academy_name, header: '판서 스타일 미리보기', style: st });
      b.ready.then(() => {
        b.resetTo(99);
        b.setScroll(0);
      });
    }, 120);
    return () => {
      clearTimeout(t);
      if (b) b.destroy();
    };
  }, [drawKey]);
  if (!st) return html`<${Skel} h=${30} w="40%" mb=${20} /><${Skel} h=${360} />`;
  const set = (patch) => setSt({ ...st, ...patch });
  const setColor = (k, v) => setSt({ ...st, colors: { ...st.colors, [k]: v } });
  const preset = (key) => {
    const p = STYLE_PRESETS[key].style;
    setSt(normalizeStyle({ ...DEFAULT_STYLE, ...p, colors: { ...DEFAULT_STYLE.colors, ...(p.colors || {}) }, rules: st.rules }));
  };
  const dirty = JSON.stringify(st) !== saved || solve !== solveSaved;
  const solveDefault = (data && data.settings.solve_default) || '';
  const save = async () => {
    setBusy(true);
    try {
      await api('/api/admin/settings', { method: 'PUT', body: { board_style: st, ...(solve !== solveSaved ? { solve_rules: solve } : {}) } });
      setSaved(JSON.stringify(st));
      setSolveSaved(solve);
      toast('판서 스타일을 저장했어요');
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<div class="ph"><div><h1>판서 스타일</h1><div class="sub">고르면 판서가 바로 바뀌어요. 저장하면 이제부터 만드는 영상과 판서노트에 들어가요.</div></div>
      <div class="actions"><${Btn} kind="primary" icon="save" busy=${busy} disabled=${!dirty} onClick=${save}>저장</${Btn}></div></div>
    <div class="style-grid">
      <div class="stack lg">
        <section class="panel pad stack">
          <div class="label">빠르게 고르기</div>
          <div class="row wrap" style="gap:8px">${Object.entries(STYLE_PRESETS).map(([k, p]) => html`<button class="btn secondary sm" onClick=${() => preset(k)}>${p.label}</button>`)}</div>
          <div class="stack sm"><div class="label">손글씨</div><${Seg} full value=${st.hand} onChange=${(v) => set({ hand: v })} options=${[['gaegu', '둥근 손글씨'], ['pen', '펜 손글씨'], ['print', '정자체']]} /></div>
          <div class="stack sm"><div class="label">영어 본문 글꼴</div><${Seg} full value=${st.en_font} onChange=${(v) => set({ en_font: v })} options=${[['serif', '명조 (교재 느낌)'], ['sans', '고딕']]} /></div>
          <div class="stack sm"><div class="label">동사</div><${Seg} full value=${st.verb_mark} onChange=${(v) => set({ verb_mark: v })} options=${[['circle', '동그라미'], ['under', '밑줄']]} /></div>
          <div class="stack sm"><div class="label">구, 절 묶기 (준동사구, 명사절, 문두 부사, 수식어)</div><${Seg} full value=${st.modifier} onChange=${(v) => set({ modifier: v })} options=${[['paren', '괄호 ( )'], ['paren2', '구 ( ), 절 [ ]'], ['box', '둥근 박스']]} /></div>
          <div class="stack sm"><div class="label">절과 절을 잇는 등위접속사</div><${Seg} full value=${st.conj_mark} onChange=${(v) => set({ conj_mark: v })} options=${[['triangle', '세모'], ['circle', '동그라미'], ['none', '표시 안 함']]} /></div>
          <div class="stack sm"><div class="label">성분 이름표</div><${Seg} full value=${st.labels} onChange=${(v) => set({ labels: v })} options=${[['en', 'S V O C'], ['ko', '주 동 목 보'], ['none', '쓰지 않기']]} /></div>
          <div class="stack sm"><div class="label">해석</div><${Seg} full value=${st.ko} onChange=${(v) => set({ ko: v })} options=${[['always', '처음부터 보이기'], ['step', '그 문장 설명할 때 나타나기']]} /></div>
          ${st.verb_mark === 'circle' && html`<${Switch} checked=${st.sc_circle} onChange=${(v) => set({ sc_circle: v })} title="2형식은 동사와 보어를 한 동그라미로" desc="'~다'로 해석하는 대로 묶어요. 보어가 3단어까지일 때만 묶어요" />`}
          <${Switch} checked=${st.long_paren} onChange=${(v) => set({ long_paren: v })} title=${st.sc_circle ? '3단어 이상 주어, 목적어는 괄호' : '3단어 이상 주어, 목적어, 보어는 괄호'}
            desc=${st.sc_circle ? '밑줄 대신 구로 보고 괄호로 묶어요. 2형식 보어는 3단어가 넘으면 괄호' : '밑줄 대신 구로 보고 괄호로 묶어요'} />
          ${st.modifier === 'box' && html`<${Switch} checked=${st.fill} onChange=${(v) => set({ fill: v })} title="박스 안 연하게 칠하기" desc="끄면 테두리만 그려요" />`}
        </section>
        <section class="panel pad">
          <div class="label" style="margin-bottom:10px">색</div>
          <div class="color-grid">${STYLE_COLORS.map(([k, label]) => html`<label class="color-item"><input type="color" value=${st.colors[k]} onInput=${(e) => setColor(k, e.target.value)} /><span>${label}</span>
            ${st.colors[k] !== DEFAULT_STYLE.colors[k] && html`<button class="btn ghost sm" style="margin-left:auto;height:28px;padding:0 8px" onClick=${(e) => { e.preventDefault(); setColor(k, DEFAULT_STYLE.colors[k]); }}>기본</button>`}</label>`)}</div>
        </section>
        <section class="panel pad stack">
          <div class="row"><div style="flex:1"><div style="font-weight:750">내 판서 규칙</div><div class="muted" style="font-size:13.5px;margin-top:2px">AI가 대본과 판서를 쓸 때 이 규칙을 따라요. 새로 만드는 강의부터 적용돼요.</div></div>
            ${st.rules !== DEFAULT_STYLE.rules && html`<${Btn} kind="ghost" size="sm" onClick=${() => set({ rules: DEFAULT_STYLE.rules })}>처음 규칙으로</${Btn}>`}</div>
          <textarea class="input" style="height:340px;padding:12px;line-height:1.6;font-size:14px" value=${st.rules} onInput=${(e) => set({ rules: e.target.value })}
            placeholder=${'예)\n- 관계사절은 꼭 박스로 묶고 선행사에 화살표\n- 연결어(However, Yet 등)는 빠짐없이 동그라미\n- 수일치가 나오면 동사 위에 "수일치" 메모\n- 끊어 읽기 슬래시는 문장마다 2~3개'}></textarea>
        </section>
        ${solveDefault && html`<section class="panel pad stack">
          <div class="row"><div style="flex:1"><div style="font-weight:750">모의고사 풀이 기준</div><div class="muted" style="font-size:13.5px;margin-top:2px">모의고사 풀이와 수능형 변형 강의에서 AI가 유형마다 이 순서로 풀어요. 끊어 읽기와 판서 표시는 위 판서 규칙을 따라요. 새로 만드는 강의부터 적용돼요.</div></div>
            ${solve.trim() !== solveDefault.trim() && html`<${Btn} kind="ghost" size="sm" onClick=${() => setSolve(solveDefault)}>처음 기준으로</${Btn}>`}</div>
          <textarea class="input" style="height:420px;padding:12px;line-height:1.6;font-size:14px" value=${solve} onInput=${(e) => setSolve(e.target.value)}
            placeholder="유형마다 푸는 순서를 적어 주세요. 예) [빈칸] 빈칸 문장 먼저 해석, 재진술 문장 찾기"></textarea>
        </section>`}
        <div class="notice"><${Icon} name="info" /><div style="font-size:13.5px">이미 만든 영상은 그대로예요. 바꾼 스타일로 다시 만들려면 강의 화면에서 <b>대본 고쳐서 다시 만들기 → 저장하고 영상 만들기</b>를 눌러 주세요.</div></div>
      </div>
      <div class="style-preview"><div class="board-frame"><div ref=${ref}></div><div class="bn-hint">판서 위에서 휠을 굴리면 아래 메모와 핵심 단어도 볼 수 있어요</div></div></div>
    </div>`;
}
export { AsgByStudent as _AsgByStudentForCheck }; // 검사(check 브라우저)용
