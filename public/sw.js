// 강의실 서비스 워커
// 화면 파일은 인터넷이 될 때 늘 새로 받고, 안 될 때만 저장해 둔 것을 써요. 강의 영상과 기록(/api, /media)은 저장하지 않아요.
// 숙제 앱 알림(웹 푸시)도 여기서 받아 휴대폰에 띄워요 (서버 src/push.js)
const CACHE = 'ivy-shell-v11';
const SHELL = ['/', '/assets/styles.css', '/assets/pretendard.css', '/assets/app.js', '/assets/ui.js', '/assets/icons.js', '/assets/student.js', '/assets/shelf.js', '/assets/quizview.js', '/assets/push.js', '/assets/vendor/standalone.mjs'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

let lastVer = '';
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/') || url.pathname.startsWith('/_engine/') || url.pathname === '/board.html' || url.pathname === '/board' || /^\/(print|note|lt|lt-report|lprint|report)(\.html)?$/.test(url.pathname)) return;
  // /v/<판>/assets/ 는 판 번호가 붙은 화면 파일 (worker.js). 새 판 파일을 담으면 옛 판 파일은 지워요
  const ver = /^\/v\/([A-Za-z0-9]+)\//.exec(url.pathname);
  const keep = req.mode === 'navigate' || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || !!ver;
  e.respondWith(
    fetch(req)
      .then((res) => {
        // 로그인한 사람에게만 주는 교재 자료(private)는 담아 두지 않아요 (서버 src/share.js PROTECT)
        const priv = /private|no-store/i.test(res.headers.get('Cache-Control') || '');
        if (res.ok && keep && !priv && !url.pathname.startsWith('/assets/fonts/board')) {
          const copy = res.clone();
          caches.open(CACHE).then(async (c) => {
            await c.put(req.mode === 'navigate' ? '/' : req, copy);
            if (ver && ver[1] !== lastVer) {
              lastVer = ver[1];
              for (const k of await c.keys()) { const m = /\/v\/([A-Za-z0-9]+)\//.exec(new URL(k.url).pathname); if (m && m[1] !== ver[1]) c.delete(k); }
            }
          });
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? '/' : req).then((m) => m || Response.error())),
  );
});

// ---------------------------------------------------------------- 숙제 앱 알림
// 서버가 보낸 글({ title, body, url, tag })을 그대로 띄워요. 같은 tag 는 새 알림이 예전 알림을 바꿔요
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || '숙제 알림', {
      body: d.body || '',
      icon: '/media/app-icon/icon-192.png',
      badge: '/icons/badge-72.png',
      tag: d.tag || 'hw',
      renotify: true,
      data: { url: d.url || '/' },
    }),
  );
});

// 알림을 누르면 강의실을 열어요 (열려 있으면 그 창에서 그 화면으로)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const win = list.find((c) => c.url.startsWith(self.location.origin));
      if (win) {
        try {
          await win.focus();
          if (win.url !== url && 'navigate' in win) await win.navigate(url);
          return;
        } catch {
          /* 그 창으로 못 가면 새 창으로 열어요 */
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// 브라우저가 알림 주소를 새로 만들면(드물어요) 서버에 다시 알려요
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil(
    (async () => {
      try {
        const k = await fetch('/api/student/push', { credentials: 'same-origin' }).then((r) => r.json());
        const t = k.key.replace(/-/g, '+').replace(/_/g, '/');
        const bin = atob(t + '==='.slice((t.length + 3) % 4));
        const key = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await fetch('/api/student/push', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Ivy': '1' }, body: JSON.stringify(sub.toJSON()) });
      } catch {
        /* 다음에 앱을 열면 다시 맞춰요 (assets/push.js syncPush) */
      }
    })(),
  );
});
