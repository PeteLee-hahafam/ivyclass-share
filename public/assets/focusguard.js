// 딴 짓 경고: 공부하는 화면(강의 보기, 듣기 평가, 단어 공부, 문법 문제지, 단어 시험, 시험)에서 다른 앱이나 창으로 나갔다 오면
// 서버에 알리고(POST /api/student/focus) 경고 창을 띄워요. 첫 번째는 경고, 두 번째는 그 단원을 처음부터 (src/focus.js)
// - 휴대폰: 화면이 가려지면(다른 앱, 홈 화면, 화면 끄기) 나간 것으로 봐요
// - 컴퓨터: 창이 가려지거나, 다른 창을 3초 넘게 쓰면 나간 것으로 봐요
// - 앱이 스스로 연 창(파일 고르기, 인쇄, PDF 새 창, 마이크 허락)은 allowLeave() 로 잠깐 봐줘요
// - 공부하는 동안 화면이 저절로 꺼지지 않게 해요(화면 켜 두기)
import { html, useState, useEffect, useRef, Modal, Btn, Icon } from './ui.js';

const GRACE_MS = 3000;
// 이름 뒤 '을/를': 받침이 있으면 '을'(오늘의 문장을), 없으면 '를'(이 듣기를, 이 강의를)
const eul = (w) => {
  const c = String(w || '').trim().slice(-1).charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? '을' : '를';
};
let excuseUntil = 0;
export function allowLeave(ms = 15000) {
  excuseUntil = Math.max(excuseUntil, Date.now() + ms);
}
const fine = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
export function deviceName() {
  const ua = navigator.userAgent || '';
  if (/iPhone/.test(ua)) return '아이폰';
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return '아이패드';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? '안드로이드 휴대폰' : '안드로이드 태블릿';
  if (/Windows/.test(ua)) return '윈도우 컴퓨터';
  if (/Mac/.test(ua)) return '맥 컴퓨터';
  return '';
}

async function report(body) {
  const r = await fetch('/api/student/focus', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', 'X-Ivy': '1' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('focus');
  return r.json();
}

// on: 지금 지킬지, area/ref: 어느 단원인지, label: 화면에 쓸 이름('이 강의'), onLeave: 나갔을 때(영상, 음원 멈추기),
// onReset: 두 번째 경고 뒤 처음부터 다시 할 때, getUndo: 리셋 전 기록(선생님이 볼 수 있게 함께 보내요)
export function useFocusGuard({ on, area, ref, label = '이 단원', onLeave, onReset, onWarn, getUndo }) {
  const [box, setBox] = useState(null);
  const st = useRef({ leftAt: 0, how: '', blurTimer: 0, sending: false, wake: null });
  const cb = useRef({});
  cb.current = { onLeave, onReset, onWarn, getUndo, area, ref, label };

  useEffect(() => {
    if (!on || !ref) return undefined;
    const s = st.current;
    const leave = (how, at) => {
      if (s.leftAt) return;
      s.leftAt = at || Date.now();
      s.how = how;
      try {
        if (cb.current.onLeave) cb.current.onLeave();
      } catch {
        /* 화면 쪽 멈추기 실패는 넘어가요 */
      }
    };
    const back = async () => {
      if (!s.leftAt || s.sending) return;
      const at = s.leftAt;
      const away = Date.now() - at;
      const how = s.how;
      s.leftAt = 0;
      if (away < GRACE_MS || Date.now() <= excuseUntil) return;
      s.sending = true;
      try {
        const c = cb.current;
        const r = await report({ area: c.area, ref: c.ref, away: Math.round(away / 1000), how, device: deviceName(), undo: c.getUndo ? c.getUndo() : undefined });
        if (r.action === 'warn') {
          setBox({ kind: 'warn', away: Math.round(away / 1000) });
          if (c.onWarn) c.onWarn(r);
        } else if (r.action === 'reset') {
          setBox({ kind: 'reset', away: Math.round(away / 1000) });
          if (c.onReset) c.onReset(r);
        }
      } catch {
        /* 인터넷이 끊겼으면 이번은 넘어가요 */
      }
      s.sending = false;
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(s.blurTimer);
        leave('hidden');
      } else {
        back();
        wakeOn();
      }
    };
    // 컴퓨터: 다른 창을 3초 넘게 쓰면 (창이 보여도) 나간 것으로 봐요
    const onBlur = () => {
      if (!fine()) return;
      const at = Date.now();
      clearTimeout(s.blurTimer);
      s.blurTimer = setTimeout(() => {
        if (!document.hasFocus() && document.visibilityState === 'visible') leave('blur', at);
      }, GRACE_MS);
    };
    const onFocus = () => {
      clearTimeout(s.blurTimer);
      if (document.visibilityState === 'visible') back();
    };
    // 화면 켜 두기: 듣기를 풀거나 단어를 외우는 동안 화면이 저절로 꺼져서 경고받지 않게 해요
    const wakeOn = async () => {
      try {
        if (navigator.wakeLock && document.visibilityState === 'visible' && !s.wake) {
          s.wake = await navigator.wakeLock.request('screen');
          s.wake.addEventListener('release', () => {
            s.wake = null;
          });
        }
      } catch {
        s.wake = null;
      }
    };
    wakeOn();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(s.blurTimer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      s.leftAt = 0;
      if (s.wake) s.wake.release().catch(() => {});
      s.wake = null;
    };
  }, [on, area, ref]);

  const close = () => setBox(null);
  const lbl = cb.current.label;
  const modal = box
    ? html`<${Modal} title=${box.kind === 'warn' ? '딴 짓 경고 1번' : '처음부터 다시 해요'} onClose=${close}
        footer=${html`<${Btn} kind="primary" block onClick=${close}>${box.kind === 'warn' ? '다시 집중할게요' : '처음부터 시작할게요'}</${Btn}>`}>
        <div class=${`fg-box ${box.kind}`}>
          <span class="fg-ic"><${Icon} name=${box.kind === 'warn' ? 'alert' : 'rotate'} size="lg" /></span>
          ${box.kind === 'warn'
            ? html`<p><b>공부하는 동안 다른 앱이나 창으로 ${box.away >= 60 ? `${Math.round(box.away / 60)}분` : `${box.away}초`} 나갔다 왔어요.</b></p>
                <p>한 번 더 나가면 ${lbl}${eul(lbl)} 처음부터 다시 해야 해요. 선생님도 이 기록을 볼 수 있어요.</p>`
            : html`<p><b>두 번째로 다른 앱이나 창으로 나가서 ${lbl}${eul(lbl)} 처음부터 다시 해요.</b></p>
                <p>이번에는 끝까지 이 화면에서 집중해 주세요. 선생님도 이 기록을 볼 수 있어요.</p>`}
        </div>
      </${Modal}>`
    : null;
  return { modal, on: !!(on && ref) };
}

// 공부 화면 위쪽에 보이는 작은 알림: 이 화면은 딴 짓 경고가 켜져 있어요
export function FocusNote({ text = '다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 해요.' }) {
  return html`<div class="fg-note"><${Icon} name="eye" size="sm" /><span>${text}</span></div>`;
}
