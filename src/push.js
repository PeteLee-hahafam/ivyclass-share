// 학생 앱 알림 (웹 푸시): 서버가 알림 서비스(구글, 애플, 모질라, 마이크로소프트)에 암호화한 글을 보내면
// 학생 휴대폰에 카톡처럼 떠요. 학생이 앱에서 '알림 받기'를 눌러야 받고, 아이폰은 홈 화면에 추가한 앱에서만 돼요.
// - 열쇠(VAPID, RFC 8292): 처음 쓸 때 만들어 settings 의 push_vapid 에 둬요. 바뀌면 모든 학생이 알림을 다시 켜야 해서 한 번만 만들어요
// - 받을 주소(구독): 학생 휴대폰마다 push_subs 에 둬요. 알림 서비스가 404, 410 을 주면 지우고, 열 번 넘게 실패해도 지워요
// - 암호화(RFC 8291, aes128gcm): 알림 서비스는 글을 읽을 수 없고 학생 휴대폰만 풀 수 있어요
// - 무료 요금제는 요청 한 번에 CPU 10ms 라서, 한 번에 몇 개씩만 보내요 (매일 알림은 10분마다 이어서, 선생님 단추는 화면이 이어서 불러요)
import { HttpError, json, readJson, now, safeParse, getSettings } from './util.js';
import { studentLectures } from './api_student.js';
import { alertsOf, pushable, pushMessage, teacherMessage, vocaMessage } from './alerts.js';
import { otherAlerts } from './homework.js';
import { studentExams } from './api_exam.js';

const te = new TextEncoder();
export const PUSH_BATCH = 8;
// 매일 알림은 정한 시각부터 세 시간 안에 보내요 (늦은 밤에는 보내지 않아요)
const WINDOW_H = 3;
const KST_MS = 9 * 3600 * 1000;

export function b64u(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const t = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '==='.slice((t.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// 알림 서비스 주소만 받아요 (아무 주소나 받으면 학생 계정으로 서버가 남의 사이트에 요청을 보내게 할 수 있어요)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export function pushEndpointOk(env, endpoint) {
  let u;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  // 로컬 시험용 가짜 알림 서비스 (.dev.vars 의 PUSH_TEST_ORIGIN, 실제 사이트에는 없어요)
  if (env.PUSH_TEST_ORIGIN && u.origin === env.PUSH_TEST_ORIGIN) return true;
  return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
}

// VAPID 열쇠 (공개 열쇠는 학생 브라우저가 구독할 때 써요). origin 은 처음 만들 때 사이트 주소로 연락처(sub)에 넣어요
export async function vapid(env, origin) {
  const read = async () => {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'push_vapid'").first();
    const v = r && safeParse(r.value, null);
    return v && v.pub && v.jwk ? v : null;
  };
  const v = await read();
  if (v) return v;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const fresh = {
    pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)),
    jwk: await crypto.subtle.exportKey('jwk', kp.privateKey),
    sub: origin && origin.startsWith('https://') ? origin : 'mailto:admin@localhost',
  };
  // 두 요청이 함께 만들어도 먼저 넣은 열쇠 하나만 남아요
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('push_vapid', ?) ON CONFLICT(key) DO NOTHING").bind(JSON.stringify(fresh)).run();
  return (await read()) || fresh;
}

async function vapidHeader(v, endpoint, cache) {
  const aud = new URL(endpoint).origin;
  if (cache[aud]) return cache[aud];
  if (!cache.key) cache.key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(te.encode(JSON.stringify({ aud, exp: now() + 12 * 3600, sub: v.sub || 'mailto:admin@localhost' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cache.key, te.encode(`${head}.${claims}`));
  cache[aud] = `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.pub}`;
  return cache[aud];
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

// RFC 8291: 학생 브라우저 열쇠(p256dh)와 비밀(auth)로 글을 감싸요. 보낼 때마다 새 열쇠 쌍과 소금(salt)을 써요
export async function encryptPush(p256dh, authSecret, text) {
  const uaPub = unb64u(p256dh);
  const auth = unb64u(authSecret);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, concat(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 글 끝에 2(마지막 조각 표시)를 붙여 한 조각으로 보내요
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(te.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(16 + 4 + 1 + asPub.length);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPub.length;
  head.set(asPub, 21);
  return concat(head, ct);
}

// 구독 하나에 보내요: ok, gone(지워진 구독), fail
async function pushOne(v, sub, msg, cache) {
  let res;
  try {
    const body = await encryptPush(sub.p256dh, sub.auth, JSON.stringify(msg));
    res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(v, sub.endpoint, cache),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(24 * 3600),
        Urgency: 'normal',
        // 휴대폰이 꺼져 있는 동안 쌓인 숙제 알림은 마지막 것만 받아요
        Topic: String(msg.tag || 'hw').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'hw',
      },
      body,
    });
  } catch {
    return 'fail';
  }
  if (res.status === 404 || res.status === 410) return 'gone';
  return res.ok ? 'ok' : 'fail';
}

// 보낼 것들({ sub, msg, uid, ids })을 한꺼번에 보내고, 결과와 받은 기록은 한 번에 적어요
// (무료 요금제는 요청 한 번에 데이터베이스와 바깥 요청을 합쳐 50번까지라서 하나씩 적지 않아요)
async function sendAll(env, jobs, t) {
  if (!jobs.length) return [];
  const v = await vapid(env);
  const cache = {};
  const rs = await Promise.all(jobs.map((j) => pushOne(v, j.sub, j.msg, cache)));
  const stmts = [];
  jobs.forEach((j, i) => {
    const r = rs[i];
    if (r === 'ok') stmts.push(env.DB.prepare('UPDATE push_subs SET ok_at = ?, fails = 0 WHERE id = ?').bind(t, j.sub.id));
    else if (r === 'gone') stmts.push(env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(j.sub.id));
    else {
      // 열 번 넘게 계속 실패한 주소는 지워요
      stmts.push(env.DB.prepare('UPDATE push_subs SET fails = fails + 1 WHERE id = ?').bind(j.sub.id));
      stmts.push(env.DB.prepare('DELETE FROM push_subs WHERE id = ? AND fails >= 10').bind(j.sub.id));
    }
  });
  // 받은 기록은 알림 서비스가 받아 준 것만
  const seen = new Set();
  for (const j of jobs.filter((_, i) => rs[i] === 'ok')) {
    for (const id of j.ids) {
      const k = `${j.uid}:${id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO hw_alerts (user_id, lecture_id, push_n, push_at) VALUES (?, ?, 1, ?)
           ON CONFLICT(user_id, lecture_id) DO UPDATE SET push_n = push_n + 1, push_at = excluded.push_at`,
        ).bind(j.uid, id, t),
      );
    }
  }
  await env.DB.batch(stmts);
  return rs;
}

// ---------------------------------------------------------------- 오늘의 단어를 아직 안 했는지 (아이비 보카마스터, 11/10)
// 반에 켠 단어장이 있거나 어제까지 다 본 강의(대본 있음)가 있는 학생만. 큰 문서는 데이터베이스가 필요한 칸만 봐요.
// 단어 날 번호는 학생 앱(voca/app.js)과 같아요: 0 = 2025년 1월 1일 (한국 시간)
const VOCA_DAY0 = Date.UTC(2025, 0, 1) / 86400000;
export async function vocaTodo(env, uid, cid, t) {
  if (!cid) return false;
  const kday = Math.floor((t * 1000 + KST_MS) / 86400000);
  const day = kday - VOCA_DAY0;
  const start = kday * 86400 - KST_MS / 1000; // 오늘 0시 (한국 시간)
  const r = await env.DB.prepare(
    `SELECT (SELECT json_extract(data, '$.lastDone') FROM voca_docs WHERE path = ?) AS last,
       EXISTS (SELECT 1 FROM voca_docs d, json_each(d.data, '$.sets') j WHERE d.path = ? AND json_valid(d.data) AND json_extract(j.value, '$.on')) AS sets_on,
       EXISTS (SELECT 1 FROM progress p JOIN assignments a ON a.lecture_id = p.lecture_id AND a.class_id = ? JOIN lectures l ON l.id = p.lecture_id
                WHERE p.user_id = ? AND p.completed_at IS NOT NULL AND p.completed_at < ? AND l.script IS NOT NULL) AS lec_on`,
  )
    .bind(`u${uid}`, `c${cid}/lab`, cid, uid, start)
    .first();
  if (!r || (!r.sets_on && !r.lec_on)) return false;
  return Number(r.last) !== day;
}

// ---------------------------------------------------------------- 매일 알림 (Cron, 10분마다)
// 정한 시각(한국 시간, 처음에는 오후 6시)부터 세 시간 안에, 오늘 아직 살펴보지 않은 학생 휴대폰을 몇 개씩 살펴봐요.
// 안 끝낸 숙제(곧 마감, 마감 지나고 일주일 안)가 있으면 보내고, 없으면 보내지 않고 오늘 살펴본 것으로 적어요.
// 보내기 전에 오늘 살펴본 것으로 먼저 적어서, 중간에 멈춰도 같은 학생에게 두 번 가지 않아요
// 학생 한 명에 데이터베이스를 네 번 읽어요 (강의, 문법과 듣기와 단어 시험, 시험, 오늘의 단어). 요청 한 번에 데이터베이스와 알림 보내기를 합쳐 50번까지라서
// 일곱 명씩 봐요 (7 x 4 = 28번, 알림 보내기 10번 안팎, 그 밖에 6번). 10분마다 세 시간이면 하루에 126명까지 살펴봐요
const LOOK_USERS = 7;
export async function dailyPush(env, ms = Date.now()) {
  const s = await getSettings(env);
  if (!s.push_auto) return { skip: 'off' };
  const k = new Date(ms + KST_MS);
  const hour = k.getUTCHours();
  if (hour < s.push_hour || hour >= s.push_hour + WINDOW_H) return { skip: 'hour' };
  const day = k.toISOString().slice(0, 10);
  const t = Math.floor(ms / 1000);
  const { results } = await env.DB.prepare(
    `SELECT p.*, u.class_id FROM push_subs p JOIN users u ON u.id = p.user_id
      WHERE u.role = 'student' AND u.active = 1 AND (p.day IS NULL OR p.day <> ?)
      ORDER BY p.user_id, p.id LIMIT 60`,
  )
    .bind(day)
    .all();
  if (!results.length) return { sent: 0, left: 0 };
  const byUser = new Map();
  for (const r of results) {
    if (!byUser.has(r.user_id)) byUser.set(r.user_id, []);
    byUser.get(r.user_id).push(r);
  }
  const jobs = [];
  const looked = [];
  let users = 0;
  for (const [uid, subs] of byUser) {
    if (jobs.length >= PUSH_BATCH || users >= LOOK_USERS) break;
    users++;
    const me = { id: uid, class_id: subs[0].class_id };
    // 강의 과제에 문법 문제지, 듣기, 단어 시험, 시험의 마감도 같이 알려요 (11/11). 그쪽에서 문제가 생겨도 강의 알림은 보내요
    const other = await otherAlerts(env, me, t, await studentExams(env, me)).catch(() => ({ alerts: [] }));
    const list = pushable([...alertsOf(await studentLectures(env, me), t), ...other.alerts].sort((a, b) => a.due_at - b.due_at), t);
    const voc = await vocaTodo(env, uid, subs[0].class_id, t).catch(() => false);
    if (list.length || voc) {
      const msg = list.length ? pushMessage(list, voc) : vocaMessage();
      // 받은 기록(hw_alerts)은 강의 과제만 적어요 (선생님 과제 화면의 '앱 알림을 받은 학생')
      for (const sub of subs) jobs.push({ sub, msg, uid, ids: list.filter((a) => typeof a.id === 'number').map((a) => a.id) });
    }
    looked.push(...subs.map((x) => x.id));
  }
  if (looked.length) await env.DB.prepare(`UPDATE push_subs SET day = ? WHERE id IN (${looked.map(() => '?').join(',')})`).bind(day, ...looked).run();
  await sendAll(env, jobs, t);
  return { sent: jobs.length, left: results.length - looked.length };
}

// ---------------------------------------------------------------- 선생님이 과제 화면에서 보내기
// stats: 그 반의 과제 현황 (classStats, pending 에 push 표시). after 보다 번호가 큰 학생부터 몇 명씩 보내고, 남았으면 next 를 돌려줘요
export async function assignmentPush(env, a, lec, stats, after) {
  const t = now();
  const hasHw = stats.hw != null;
  const targets = (stats.pending || []).filter((p) => p.push && p.id > after).sort((x, y) => x.id - y.id);
  const jobs = [];
  let last = after;
  for (const p of targets) {
    if (jobs.length >= PUSH_BATCH) break;
    const subs = (await env.DB.prepare('SELECT * FROM push_subs WHERE user_id = ?').bind(p.id).all()).results;
    const msg = teacherMessage(lec, a.due_at, p, hasHw, t);
    for (const sub of subs) jobs.push({ sub, msg, uid: p.id, ids: [lec.id] });
    last = p.id;
  }
  const rs = await sendAll(env, jobs, t);
  const okUsers = new Set(jobs.filter((j, i) => rs[i] === 'ok').map((j) => j.uid));
  return { sent: okUsers.size, next: targets.some((p) => p.id > last) ? last : null, total: targets.length };
}

// ---------------------------------------------------------------- 학생: 알림 켜기, 끄기
export async function handlePushStudent(request, env, path, user) {
  if (path !== '/api/student/push') return null;
  const m = request.method;
  if (m === 'GET') {
    const v = await vapid(env, new URL(request.url).origin);
    return json({ key: v.pub });
  }
  if (user.role !== 'student') throw new HttpError(403, '학생 계정에서만 알림을 켤 수 있어요.');
  const b = await readJson(request);
  const endpoint = String((b && b.endpoint) || '').slice(0, 1500);
  if (m === 'DELETE') {
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(endpoint, user.id).run();
    return json({ ok: true });
  }
  if (m !== 'POST') return null;
  if (!pushEndpointOk(env, endpoint)) throw new HttpError(400, '알림을 받을 주소가 올바르지 않아요.');
  const keys = (b && b.keys) || {};
  let ok = false;
  try {
    const p = unb64u(keys.p256dh || '');
    ok = p.length === 65 && p[0] === 4 && unb64u(keys.auth || '').length === 16;
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(400, '알림 열쇠가 올바르지 않아요.');
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO push_subs (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, fails = 0`,
    ).bind(user.id, endpoint, String(keys.p256dh), String(keys.auth), now()),
    // 한 학생은 휴대폰(브라우저) 다섯 개까지
    env.DB.prepare('DELETE FROM push_subs WHERE user_id = ? AND id NOT IN (SELECT id FROM push_subs WHERE user_id = ? ORDER BY id DESC LIMIT 5)').bind(user.id, user.id),
  ]);
  return json({ ok: true });
}

// 알림을 켠 학생 수 (설정 화면)
export async function pushStudents(env) {
  const r = await env.DB.prepare("SELECT COUNT(DISTINCT p.user_id) AS n FROM push_subs p JOIN users u ON u.id = p.user_id WHERE u.role = 'student' AND u.active = 1").first();
  return r ? r.n : 0;
}

