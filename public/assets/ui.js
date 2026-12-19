import { html, render, useState, useEffect, useRef, useCallback } from './vendor/standalone.mjs';
import { ICONS } from './icons.js';

export { html, render, useState, useEffect, useRef, useCallback };

// ------------------------------------------------------------ API
export class ApiError extends Error {
  constructor(msg, status, code, details) {
    super(msg);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api(path, { method = 'GET', body, raw, headers = {} } = {}) {
  const opts = { method, headers: { 'X-Ivy': '1', ...headers }, credentials: 'same-origin' };
  if (body !== undefined) {
    if (raw) opts.body = body;
    else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiError('인터넷 연결을 확인해 주세요.', 0, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.code === 'login_required') window.dispatchEvent(new CustomEvent('ivy:logout'));
    throw new ApiError(data.error || '문제가 생겼어요.', res.status, data.code, data.details);
  }
  return data;
}

// ------------------------------------------------------------ 아이콘
export function Icon({ name, size = '', cls = '' }) {
  return html`<svg class=${`ico ${size} ${cls}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[name] || '' }}></svg>`;
}

// ------------------------------------------------------------ 토스트
let toastId = 0;
const toastSubs = new Set();
let toasts = [];
export function toast(msg, kind = 'ok') {
  const id = ++toastId;
  toasts = [...toasts, { id, msg, kind }];
  toastSubs.forEach((f) => f(toasts));
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    toastSubs.forEach((f) => f(toasts));
  }, kind === 'err' ? 4200 : 2600);
}
// 새로 올린 뒤에도 열어 둔 창 (11/24 형님 화면 'The requested module ./idiom.js does not provide an export named idiomWhy'):
// 브라우저는 이미 읽은 화면 파일(옛 idiom.js)을 창이 닫힐 때까지 그대로 쓰고, 나중에 처음 여는 화면 파일(새 voca/student.js)만 새로 받아요.
// 옛 파일과 새 파일이 섞여 import 가 실패하면, 오류를 띄우는 대신 한 번만 새로 고쳐요 (1분 안에 다시 실패하면 그때는 오류를 보여요).
const STALE_MODULE = /does not provide an export named|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
export function staleReload(e) {
  if (!STALE_MODULE.test(String((e && e.message) || e || ''))) return false;
  try {
    const last = Number(sessionStorage.getItem('ivy-stale-reload') || 0);
    if (Date.now() - last < 60000) return false;
    sessionStorage.setItem('ivy-stale-reload', String(Date.now()));
  } catch {
    return false;
  }
  toast('사이트가 새로 바뀌어서 화면을 다시 불러올게요');
  setTimeout(() => location.reload(), 700);
  return true;
}
if (typeof window !== 'undefined') window.addEventListener('unhandledrejection', (ev) => { if (staleReload(ev.reason)) ev.preventDefault(); });
export const toastErr = (e) => { if (!staleReload(e)) toast(e && e.message ? e.message : String(e), 'err'); };
export function Toasts() {
  const [list, setList] = useState(toasts);
  useEffect(() => {
    toastSubs.add(setList);
    return () => toastSubs.delete(setList);
  }, []);
  return html`<div class="toasts" role="status">${list.map(
    (t) => html`<div class="toast ${t.kind === 'err' ? 'err' : ''}" key=${t.id}><${Icon} name=${t.kind === 'err' ? 'alert' : 'checkCircle'} />${t.msg}</div>`,
  )}</div>`;
}

// ------------------------------------------------------------ 모달
// 창 위에 창이 떠 있을 때 (과제 내기 창 위의 자료 넣기, 11/22): Esc 는 맨 위 창만 닫고, 아래 창이 남아 있으면 바탕 화면은 계속 멈춰 둬요
const modalStack = [];
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const me = {};
    modalStack.push(me);
    const onKey = (e) => e.key === 'Escape' && modalStack[modalStack.length - 1] === me && onClose && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      modalStack.splice(modalStack.indexOf(me), 1);
      document.body.style.overflow = modalStack.length ? 'hidden' : '';
    };
  }, []);
  return html`<div class="backdrop" onClick=${(e) => e.target === e.currentTarget && onClose && onClose()}>
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-h"><h3>${title}</h3>${onClose && html`<button class="btn ghost icon sm" onClick=${onClose} aria-label="닫기"><${Icon} name="x" /></button>`}</div>
      <div class="modal-b">${children}</div>
      ${footer && html`<div class="modal-f">${footer}</div>`}
    </div>
  </div>`;
}

let confirmSetter = null;
export function confirmBox({ title, body, ok = '확인', danger = false }) {
  return new Promise((resolve) => confirmSetter && confirmSetter({ title, body, ok, danger, resolve }));
}
export function ConfirmHost() {
  const [c, setC] = useState(null);
  useEffect(() => {
    confirmSetter = setC;
  }, []);
  if (!c) return null;
  const close = (v) => {
    c.resolve(v);
    setC(null);
  };
  return html`<${Modal} title=${c.title} onClose=${() => close(false)} footer=${html`
      <button class="btn secondary" onClick=${() => close(false)}>취소</button>
      <button class="btn ${c.danger ? 'danger' : 'primary'}" onClick=${() => close(true)}>${c.ok}</button>`}>
    <p style="margin:4px 0 8px;color:var(--ink-2);white-space:pre-line">${c.body}</p>
  </${Modal}>`;
}

// ------------------------------------------------------------ 분필 밑줄 (지금 있는 곳 표시)
export function ChalkLine() {
  return html`<svg class="chalk-line" viewBox="0 0 120 10" preserveAspectRatio="none" aria-hidden="true"><path d="M3 6.6C21 4.4 40 7.6 62 5.7S100 4.2 117 5.3" /></svg>`;
}

// ------------------------------------------------------------ 찾기 (초성으로도: ㄱㅎㅈ → 김하준)
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export function chosung(s) {
  let out = '';
  for (const ch of String(s || '')) {
    const c = ch.charCodeAt(0) - 0xac00;
    out += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }
  return out;
}
// 0: 안 맞음, 1: 가운데가 맞음, 2: 앞부분이 맞음 (앞이 맞는 것을 먼저 보여 줘요)
export function matchScore(text, q) {
  const qq = String(q || '').toLowerCase().replace(/\s+/g, '');
  if (!qq) return 1;
  const t = String(text || '').toLowerCase().replace(/\s+/g, '');
  const hay = /^[ㄱ-ㅎ]+$/.test(qq) ? chosung(t) : t;
  const i = hay.indexOf(qq);
  return i < 0 ? 0 : i === 0 ? 2 : 1;
}
export function matches(text, q) {
  return matchScore(text, q) > 0;
}

// 화면끼리 알리기: 과제를 내면 과제 목록이 저절로 새로 고쳐져요
export function useEvent(name, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = (e) => ref.current(e);
    window.addEventListener(name, h);
    return () => window.removeEventListener(name, h);
  }, [name]);
}
export const emit = (name) => window.dispatchEvent(new Event(name));
export const MOD_KEY = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? '⌘' : 'Ctrl';

// ------------------------------------------------------------ 작은 부품
export function Btn({ kind = 'secondary', size = '', icon, children, busy, block, cls = '', ...rest }) {
  return html`<button class=${`btn ${kind} ${size} ${block ? 'block' : ''} ${cls}`} disabled=${busy || rest.disabled} ...${rest}>
    ${busy ? html`<${Icon} name="refresh" cls="spin" />` : icon ? html`<${Icon} name=${icon} />` : null}${children}
  </button>`;
}

// 제작 엔진 소식이 10분 넘게 끊긴 작업 (엔진이 꺼졌거나, 잠들었거나, 인터넷이 끊겼을 때): 알리고 '다시 시작' 단추를 보여 줘요.
// quiet 은 서버가 잰 초예요 (1.6.2 엔진부터 일하는 동안 1분마다 소식을 보내서, 정말 멈췄을 때만 10분을 넘어요)
export const STUCK_AFTER = 600;
export function StuckNote({ quiet, onRestart, board }) {
  const [busy, setBusy] = useState(false);
  if (!(quiet >= STUCK_AFTER)) return null;
  const min = Math.floor(quiet / 60);
  const long = min >= 60 ? `${Math.floor(min / 60)}시간` : `${min}분`;
  const go = async () => {
    setBusy(true);
    try {
      await onRestart();
    } finally {
      setBusy(false);
    }
  };
  return html`<div class=${`stuck ${board ? 'board' : ''}`} role="status"><span><b>${long} 넘게 소식이 없어요.</b> 학원 PC의 제작 엔진이 꺼졌거나 멈춘 것 같아요. 엔진을 켠 다음 다시 시작해 주세요.</span>
    <${Btn} size="sm" kind=${board ? 'chalk' : 'secondary'} icon="refresh" busy=${busy} onClick=${go}>다시 시작</${Btn}></div>`;
}
// Claude API 크레딧이 없을 때 (1.6.4 엔진부터): 엔진은 Claude 일(대본, 요약, 문제, 사진 읽기, 라이팅 채점)을 실패로 두지 않고
// 다시 줄 세운 뒤, 충전하면 저절로 이어서 만들어요. 엔진 정보(engine_info)의 wait 가 'credit' 이고,
// 줄에 선 일의 progress_msg 는 서버(api_engine.js CREDIT_WAIT_MSG)와 같은 이 글이에요
export const CREDIT_WAIT_MSG = 'Claude API 크레딧 충전을 기다리는 중';
export const BILLING_URL = 'https://platform.claude.com/settings/billing';
export const creditWait = (info) => !!info && info.wait === 'credit';
// 줄에 선 일의 한 줄 안내: 크레딧을 기다리면 그 까닭, 아니면 fallback
export const queuedText = (t, fallback) => (t && t.status === 'queued' && t.progress_msg === CREDIT_WAIT_MSG ? CREDIT_WAIT_MSG : fallback);

// 멈춘 엔진 작업(확인 문제, 자막, 요약, 문제 은행, 사진 읽기)을 처음부터 다시 줄 세워요
export async function restartTask(id, reload) {
  try {
    const r = await api(`/api/admin/tasks/${id}/restart`, { method: 'POST', body: {} });
    toast(r.restarted ? '다시 시작했어요. 엔진이 켜져 있으면 곧 처음부터 만들어요' : '작업이 이미 다시 움직이고 있어요');
    if (reload) reload(true);
  } catch (e) {
    toastErr(e);
  }
}

export function Field({ label, hint, error, children }) {
  return html`<div class="field ${error ? 'err' : ''}">
    ${label && html`<label>${label}</label>`}${children}${hint && html`<div class="hint">${hint}</div>`}${error && html`<div class="error">${error}</div>`}
  </div>`;
}

export function Seg({ value, options, onChange, full, label }) {
  return html`<div class="seg ${full ? 'full' : ''} ${full && options.length >= 5 ? 'many' : ''}" role="group" aria-label=${label}>
    ${options.map(([v, text, title]) => html`<button type="button" class=${value === v ? 'on' : ''} aria-pressed=${value === v} title=${title} aria-label=${title} onClick=${() => onChange(v)}>${text}</button>`)}
  </div>`;
}

export function Switch({ checked, onChange, title, desc }) {
  return html`<label class="switch"><div><div class="t">${title}</div>${desc && html`<div class="d">${desc}</div>`}</div>
    <input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.target.checked)} /></label>`;
}

export function Bar({ value = 0, tone, thin, as = 'div' }) {
  return html`<${as} class="bar ${tone || ''} ${thin ? 'thin' : ''}"><i style=${`width:${Math.max(0, Math.min(100, value))}%`}></i></${as}>`;
}

export function Ring({ value = 0, size = 64, stroke = 7, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return html`<div class="ring" style=${`width:${size}px;height:${size}px`}>
    <svg width=${size} height=${size}><circle cx=${size / 2} cy=${size / 2} r=${r} stroke-width=${stroke} fill="none" />
      <circle cx=${size / 2} cy=${size / 2} r=${r} stroke-width=${stroke} fill="none" stroke-linecap="round"
        stroke-dasharray=${c} stroke-dashoffset=${c * (1 - v / 100)} style=${`transition:stroke-dashoffset .6s ease${v >= 100 ? ';stroke:var(--green)' : ''}`} /></svg>
    <div class="rv num">${label !== undefined ? label : `${Math.round(v)}%`}</div>
  </div>`;
}

export function Empty({ icon = 'penLine', title, children, action }) {
  return html`<div class="empty"><div class="ei"><${Icon} name=${icon} size="lg" /></div><div class="et">${title}</div>
    <div style="font-size:14px">${children}</div>${action && html`<div style="margin-top:16px">${action}</div>`}</div>`;
}

export function Skel({ h = 18, w = '100%', mb = 10 }) {
  return html`<div class="skel" style=${`height:${h}px;width:${w};margin-bottom:${mb}px`}></div>`;
}

export const STATUS = {
  queued: ['대본 대기', 'sky', true],
  scripting: ['대본 쓰는 중', 'sky', true],
  review: ['검수 대기', 'amber', false],
  render_queued: ['영상 대기', 'sky', true],
  rendering: ['영상 만드는 중', 'sky', true],
  done: ['완성', 'ivy', false],
  failed: ['실패', 'rose', false],
  manual: ['올리는 중', 'amber', false],
};
export function StatusChip({ status }) {
  const [label, tone, live] = STATUS[status] || [status, '', false];
  return html`<span class="chip ${tone}"><span class="dot ${live ? 'pulse' : ''}"></span>${label}</span>`;
}

// ------------------------------------------------------------ 형식
export function fmtDur(sec) {
  if (!sec && sec !== 0) return '';
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
export function fmtMin(sec) {
  if (!sec) return '';
  return `${Math.round(sec / 60)}분`;
}
export function fmtDate(ts, withTime) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  let s = `${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
  if (withTime) s += ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return s;
}
export function ago(ts) {
  if (!ts) return '기록 없음';
  const d = Math.floor(Date.now() / 1000) - ts;
  if (d < 60) return '방금';
  if (d < 3600) return `${Math.floor(d / 60)}분 전`;
  if (d < 86400) return `${Math.floor(d / 3600)}시간 전`;
  if (d < 86400 * 7) return `${Math.floor(d / 86400)}일 전`;
  return fmtDate(ts);
}
export function dueLabel(ts) {
  if (!ts) return null;
  const now = new Date();
  const due = new Date(ts * 1000);
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const b = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diff = Math.round((b - a) / 86400000);
  if (ts * 1000 < Date.now()) return { text: '마감 지남', tone: 'rose' };
  if (diff === 0) return { text: '오늘 마감', tone: 'amber' };
  if (diff === 1) return { text: '내일 마감', tone: 'amber' };
  return { text: `D-${diff}`, tone: diff <= 3 ? 'amber' : '' };
}
export function fmtBytes(n) {
  if (!n) return '';
  if (n > 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(1)}GB`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
}
export function initial(name) {
  return ((name || '?').trim() || '?').slice(0, 1);
}

// ------------------------------------------------------------ 라우터
// 앱 안에서 옮겨 온 화면인지 기억해요 (뒤로 가기 버튼: 앱 안 이전 화면이 있으면 그리로, 없으면 위 화면으로).
// 처음 연 화면은 0, 그 뒤로 새로 들어간 화면마다 1, 2, 3 ... 을 history.state 에 적어요. 휴대폰 홈 화면 앱(PWA)에는 브라우저 뒤로 가기 버튼이 없어서예요
const SEQ_KEY = 'ivy-nav-seq';
function markEntry(first) {
  try {
    const st = history.state || {};
    if (typeof st.ivySeq === 'number') return;
    let seq = 0;
    if (!first) {
      seq = (Number(sessionStorage.getItem(SEQ_KEY)) || 0) + 1;
      sessionStorage.setItem(SEQ_KEY, String(seq));
    }
    history.replaceState({ ...st, ivySeq: seq }, '');
  } catch {
    /* 저장이 막힌 기기는 늘 위 화면으로 가요 */
  }
}
export const canGoBack = () => {
  try {
    return Number((history.state || {}).ivySeq) > 0;
  } catch {
    return false;
  }
};
// 앱 안 이전 화면이 없으면 지금 칸을 위 화면으로 바꿔요(새 칸을 쌓지 않아요). 그래야 한 번 더 누르면 그 위 화면으로 이어져요 (GPT #842)
export const goBack = (fallback = '/') => {
  flushY();
  if (canGoBack()) return history.back();
  try {
    history.replaceState({ ivySeq: 0 }, '', '#' + fallback);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } catch {
    go(fallback);
  }
};
// 이 화면 칸에 작은 값을 적어 둬요 (뒤로 돌아왔을 때 검색어 같은 것을 되살려요)
export const entryGet = (k, d = null) => {
  try {
    const v = (history.state || {})[k];
    return v === undefined ? d : v;
  } catch {
    return d;
  }
};
export const entrySet = (k, v) => {
  try {
    history.replaceState({ ...(history.state || {}), [k]: v }, '');
  } catch {
    /* 못 적어도 화면은 그대로 */
  }
};
// 보던 위치: 화면 칸(history.state.ivyY)에 적어 두고, 뒤로 돌아오면 그 위치로 (GPT #842).
// 앱에 하나만 걸어요(화면마다 useRoute 가 여러 번 불려도). 고르려고 누르는 순간 바로 적고, 맞춰 보는 중에는 적지 않아요
let navOn = false;
let writeT = 0;
let restoring = 0; // 지금 맞춰 보는 이동 번호 (0 이면 맞추는 중 아님)
let moveNo = 0;
// 지금 칸에 지금 위치를 적어요. 맞춰 보는 중에는 적지 않아요(덜 그려진 화면의 0 이 덮어쓰지 않게)
const flushY = () => {
  clearTimeout(writeT);
  if (!restoring) entrySet('ivyY', Math.round(window.scrollY));
};
// 사람이 직접 움직이면 맞추기를 멈추고 그다음부터는 사람이 둔 위치를 적어요
const userTakes = () => {
  restoring = 0;
};
function installNav() {
  if (navOn) return;
  navOn = true;
  markEntry(true);
  try {
    history.scrollRestoration = 'manual';
  } catch {
    /* 옛 브라우저 */
  }
  window.addEventListener('scroll', () => {
    if (restoring) return;
    clearTimeout(writeT);
    writeT = setTimeout(flushY, 150);
  }, { passive: true });
  window.addEventListener('wheel', userTakes, { passive: true, capture: true });
  window.addEventListener('touchstart', userTakes, { passive: true, capture: true });
  // 링크나 버튼을 누르는 순간(다른 화면으로 가기 전) 지금 위치를 바로 적어요. 맞추는 중이었다면 적어 둔 값을 그대로 둬요
  window.addEventListener('pointerdown', () => (restoring ? userTakes() : flushY()), true);
  window.addEventListener('keydown', (e) => {
    if (restoring) return void userTakes();
    if (e.key === 'Enter' || e.key === ' ') flushY();
  }, true);
  window.addEventListener('hashchange', () => {
    clearTimeout(writeT); // 앞 화면에서 적으려던 위치가 새 화면 칸에 들어가지 않게
    markEntry(false);
    const no = ++moveNo;
    const hash = location.hash;
    const y = Number(entryGet('ivyY', 0)) || 0;
    if (!y) {
      restoring = 0;
      window.scrollTo(0, 0);
      return;
    }
    // 목록이 늦게 그려지거나 잠깐 줄었다 다시 늘어도 따라가도록, 그 위치에 0.5초 머물 때까지(최대 2초) 맞춰요
    restoring = no;
    const until = Date.now() + 2000;
    let okSince = 0;
    const tryY = () => {
      if (moveNo !== no || location.hash !== hash || restoring !== no) return; // 다른 화면으로 옮겼거나 사람이 움직였으면 그만
      const now = Date.now();
      if (Math.abs(window.scrollY - y) > 2) {
        okSince = 0;
        window.scrollTo(0, y);
      } else if (!okSince) okSince = now;
      if (now >= until || (okSince && now - okSince >= 500)) {
        restoring = 0;
        return;
      }
      setTimeout(tryY, 100);
    };
    requestAnimationFrame(tryY);
  });
}
export function useRoute() {
  const get = () => (location.hash || '#/').slice(1) || '/';
  const [route, setRoute] = useState(get());
  useEffect(() => {
    installNav();
    const on = () => setRoute(get());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
export const go = (path) => {
  flushY();
  location.hash = '#' + path;
};

// 가로로 넘치는 줄(칸 이름 줄 같은 것): 더 있는 쪽 끝을 흐리게 하고, 고른 칸이 보이게 옮겨요 (휴대폰)
export function useScrollFade(ref, dep) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const mark = () => {
      const more = el.scrollWidth - el.clientWidth > 4;
      el.classList.toggle('more-l', more && el.scrollLeft > 4);
      el.classList.toggle('more-r', more && el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    const on = el.querySelector('.on');
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2);
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    window.addEventListener('resize', mark);
    return () => {
      el.removeEventListener('scroll', mark);
      window.removeEventListener('resize', mark);
    };
  }, [dep]);
}

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(async (silent) => {
    if (!silent) setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fn();
      setState({ loading: false, data, error: null });
    } catch (e) {
      setState({ loading: false, data: null, error: e });
    }
  }, deps);
  useEffect(() => {
    reload();
  }, deps);
  return { ...state, reload };
}

// 큰 파일 나눠 올리기
export async function uploadFile(file, lectureId, kind, onProgress, extra = {}) {
  const st = await api('/api/up/start', { method: 'POST', body: { lecture_id: lectureId, kind } });
  const PART = 8 * 1024 * 1024;
  const parts = [];
  const n = Math.max(1, Math.ceil(file.size / PART));
  for (let i = 0; i < n; i++) {
    const chunk = file.slice(i * PART, Math.min(file.size, (i + 1) * PART));
    let tries = 0;
    for (;;) {
      try {
        const r = await api(`/api/up/part?key=${encodeURIComponent(st.key)}&uploadId=${encodeURIComponent(st.uploadId)}&n=${i + 1}`, {
          method: 'PUT',
          body: chunk,
          raw: true,
          headers: { 'Content-Type': 'application/octet-stream' },
        });
        parts.push(r);
        break;
      } catch (e) {
        if (++tries >= 3) {
          await api('/api/up/abort', { method: 'POST', body: { key: st.key, uploadId: st.uploadId } }).catch(() => {});
          throw e;
        }
      }
    }
    onProgress && onProgress(Math.round(((i + 1) / n) * 100));
  }
  return api('/api/up/complete', { method: 'POST', body: { key: st.key, uploadId: st.uploadId, parts, kind, ...extra } });
}

// 올린 영상에서 썸네일 한 장을 떠요 (앞쪽 10% 지점, 최대 5초). 못 뜨면 null.
export function videoThumb(file, width = 960) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (blob) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(blob || null);
    };
    const timer = setTimeout(() => finish(null), 15000);
    v.muted = true;
    v.preload = 'auto';
    v.playsInline = true;
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(5, (v.duration || 10) * 0.1);
    };
    v.onseeked = () => {
      try {
        const w = width;
        const h = Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        c.toBlob((b) => {
          clearTimeout(timer);
          finish(b);
        }, 'image/jpeg', 0.85);
      } catch (e) {
        clearTimeout(timer);
        finish(null);
      }
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    v.src = url;
  });
}

export function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      resolve(v.duration);
      URL.revokeObjectURL(v.src);
    };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}

export async function copyText(t, msg = '복사했어요') {
  try {
    await navigator.clipboard.writeText(t);
    toast(msg);
    return true;
  } catch {
    toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요.', 'err');
    return false;
  }
}

// 카톡으로 보내기: 휴대폰에서는 공유 창을 열어 카카오톡과 채팅방을 고르고, 컴퓨터에서는 글을 복사해서 카톡에 붙여 넣어요
export const canShare = () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
export async function shareText(text) {
  if (canShare()) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancel';
    }
  }
  // 결과: 'shared' | 'cancel' | 'copied' | 'failed' (복사도 못 했을 때. 차례로 보내기가 다음 학생으로 넘어가지 않게 해요)
  return (await copyText(text, '복사했어요. 카톡 채팅방에 붙여 넣어 주세요')) ? 'copied' : 'failed';
}

// ------------------------------------------------------------ 한/영 키가 한글일 때 친 글자 (두벌식) → 영문 자판 글자
// 아이디는 영문·숫자만 써서 한글이 섞이면 늘 한/영 키 실수예요. 비밀번호도 한 번 더 해 볼 때 써요.
const HAN_KEY = {
  ㄱ: 'r', ㄲ: 'R', ㄴ: 's', ㄷ: 'e', ㄸ: 'E', ㄹ: 'f', ㅁ: 'a', ㅂ: 'q', ㅃ: 'Q', ㅅ: 't', ㅆ: 'T', ㅇ: 'd', ㅈ: 'w', ㅉ: 'W', ㅊ: 'c', ㅋ: 'z', ㅌ: 'x', ㅍ: 'v', ㅎ: 'g',
  ㅏ: 'k', ㅐ: 'o', ㅑ: 'i', ㅒ: 'O', ㅓ: 'j', ㅔ: 'p', ㅕ: 'u', ㅖ: 'P', ㅗ: 'h', ㅘ: 'hk', ㅙ: 'ho', ㅚ: 'hl', ㅛ: 'y', ㅜ: 'n', ㅝ: 'nj', ㅞ: 'np', ㅟ: 'nl', ㅠ: 'b', ㅡ: 'm', ㅢ: 'ml', ㅣ: 'l',
  ㄳ: 'rt', ㄵ: 'sw', ㄶ: 'sg', ㄺ: 'fr', ㄻ: 'fa', ㄼ: 'fq', ㄽ: 'ft', ㄾ: 'fx', ㄿ: 'fv', ㅀ: 'fg', ㅄ: 'qt',
};
const H_CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const H_JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const H_JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
export const hasHangul = (s) => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(String(s || ''));
export function hanToEng(s) {
  let out = '';
  for (const ch of String(s || '')) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) out += HAN_KEY[H_CHO[(c / 588) | 0]] + HAN_KEY[H_JUNG[((c % 588) / 28) | 0]] + (c % 28 ? HAN_KEY[H_JONG[c % 28]] : '');
    else out += HAN_KEY[ch] || ch;
  }
  return out;
}

// Caps Lock 이 켜졌는지 (비밀번호 칸에서 키를 누를 때 알아내요)
export function useCapsLock() {
  const [caps, setCaps] = useState(false);
  const onKey = (e) => {
    if (e.getModifierState) setCaps(e.getModifierState('CapsLock'));
  };
  return [caps, onKey];
}

// 비밀번호 칸 아래 작은 안내: 한글 입력, Caps Lock
export function KeyWarn({ value, caps }) {
  const msg = hasHangul(value) ? '한글로 입력되고 있어요. 한/영 키를 눌러 주세요.' : caps ? 'Caps Lock이 켜져 있어요.' : '';
  return msg ? html`<div class="key-warn" role="status"><${Icon} name="alert" size="sm" />${msg}</div>` : null;
}

// ------------------------------------------------------------ 복구 코드 카드 (사진 찍거나 인쇄해 두는 카드)
export function RecoveryCard({ code, loginId, academy }) {
  const site = location.origin;
  const text = [`[${academy}] 강의실 선생님 계정 되찾기`, `주소: ${site}`, `아이디: ${loginId}`, `복구 코드: ${code}`, "비밀번호를 잊으면 로그인 화면의 '아이디나 비밀번호를 잊었어요'에서 이 코드를 넣어요."].join('\n');
  const card = useRef(null);
  // 카드만 인쇄해요: 카드를 body 바로 아래에 복사해 두고, 인쇄할 때는 그것만 보여요
  const print = () => {
    const box = document.createElement('div');
    box.id = 'rc-print';
    box.appendChild(card.current.cloneNode(true));
    document.body.appendChild(box);
    document.body.classList.add('print-rc');
    let gone = false;
    const done = () => {
      if (gone) return;
      gone = true;
      document.body.classList.remove('print-rc');
      box.remove();
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 60000);
  };
  return html`<div class="rc">
    <div class="rc-card" ref=${card}>
      <div class="rc-h">${academy} 강의실 선생님 계정</div>
      <dl class="rc-dl">
        <dt>주소</dt><dd>${site.replace(/^https?:\/\//, '')}</dd>
        <dt>아이디</dt><dd>${loginId}</dd>
      </dl>
      <div class="rc-cl">복구 코드</div>
      <div class="rc-code num">${code}</div>
      <div class="rc-foot">비밀번호를 잊으면 로그인 화면의 ‘아이디나 비밀번호를 잊었어요’에서 이 코드를 넣어요.</div>
    </div>
    <div class="row wrap" style="gap:8px"><${Btn} size="sm" icon="copy" type="button" onClick=${() => copyText(text)}>복사</${Btn}><${Btn} size="sm" icon="printer" type="button" onClick=${print}>인쇄</${Btn}></div>
  </div>`;
}
