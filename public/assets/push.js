// 학생 앱 알림 (웹 푸시): 학생이 '알림 받기'를 누르면 이 휴대폰(브라우저)에서 알림을 받을 주소를 만들어 서버에 알려요.
// 서버(src/push.js)가 안 끝낸 숙제를 그 주소로 보내면 서비스 워커(sw.js)가 휴대폰에 띄워요.
// 아이폰은 iOS 16.4 이상에서 홈 화면에 추가한 앱으로 열었을 때만 알림을 켤 수 있어요 (사파리 탭에서는 안 돼요)
import { api, emit } from './ui.js';

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 이 브라우저가 알림을 받을 수 있는지
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
// 아이폰 사파리 탭: 홈 화면에 추가해야 알림을 켤 수 있어요
export const pushNeedsInstall = () => isIOS() && !isStandalone();

function keyBytes(b64u) {
  const t = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '==='.slice((t.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const sameKey = (sub, key) => {
  const a = sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  return !a || (a.length === key.length && a.every((x, i) => x === key[i]));
};

async function registration() {
  const reg = (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  return reg;
}

// 지금 상태: 'on'(받는 중), 'off'(아직 안 켬), 'denied'(휴대폰 설정에서 막힘), 'install'(아이폰은 홈 화면 앱에서), 'unsupported'
export async function pushState() {
  if (!pushSupported()) return pushNeedsInstall() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

// '알림 받기' (꼭 단추를 누른 때 불러요: 아이폰과 크롬은 그때만 허락 창을 띄워요)
export async function pushOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error(perm === 'denied' ? '알림이 막혀 있어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요.' : '알림을 허용해야 받을 수 있어요.');
  }
  const reg = await registration();
  const { key } = await api('/api/student/push');
  const kb = keyBytes(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, kb)) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kb });
  await api('/api/student/push', { method: 'POST', body: sub.toJSON() });
  emit('ivy:push'); // 홈 칸, 경고 창, 내 정보가 같이 바뀌게
}

export async function pushOff() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return;
  await api('/api/student/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
  emit('ivy:push');
}

// 하루에 한 번(학생마다): 이 휴대폰에 알림 주소가 있으면 서버에도 있게 맞춰요 (다른 학생이 같은 휴대폰으로 로그인했을 때도 그 학생 것으로)
export async function syncPush(uid) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const mark = `${new Date().toDateString()}|${uid}`;
  try {
    if (localStorage.getItem('ivy.pushsync') === mark) return;
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return;
  await api('/api/student/push', { method: 'POST', body: sub.toJSON() });
  try {
    localStorage.setItem('ivy.pushsync', mark);
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
}

// 로그아웃할 때: 이 휴대폰으로 그 학생 알림이 더 오지 않게 서버에서만 지워요 (다음 학생이 로그인하면 그 학생 것으로 다시 맞춰요)
export async function pushForget() {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) await api('/api/student/push', { method: 'DELETE', body: { endpoint: sub.endpoint } });
  try {
    localStorage.removeItem('ivy.pushsync');
  } catch {
    /* 기억하지 못해도 괜찮아요 */
  }
}
