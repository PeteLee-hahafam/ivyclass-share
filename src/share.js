// 원장님 학원 열쇠 (12/19 형님: 교재 자료는 공개판에 넣지 않고, 학원마다 열쇠를 주고 언제든 끌 수 있게)
//
// 형님 사이트 (자료가 들어 있는 사이트, HAS_LOCAL_DATA)
// - 설정 → 학원 정보 → '원장님 학원 열쇠'에서 학원마다 열쇠를 만들고 켜고 끄고 지워요 (/api/admin/share-keys)
// - 열쇠 글자는 만들 때 한 번만 보여 주고, 데이터베이스에는 SHA-256 만 둬요 (share_keys 표)
// - 원장님 사이트가 GET /api/share/up/<이름> 에 'Authorization: Bearer <열쇠>' 로 자료를 받아 가요. 꺼진 열쇠는 401
//
// 원장님 사이트 (공개판으로 만든 사이트, 자료가 비어 있어요)
// - 설정 → 학원 정보 → '형님 자료 열쇠'에 받은 열쇠를 붙여 넣어요 (설정 share_secret, 화면에는 넣었는지만 알려요)
// - 받은 자료는 R2 share-cache/<이름> 에 받은 시각, 판 표시(ETag)와 함께 두고, 10분마다 바뀌었는지 물어요 (안 바뀌면 304)
// - 형님이 열쇠를 끄면 다시 물을 때 401 이 와서 담아 둔 자료를 지워요. 그래서 그 사이트가 형님 사이트에 닿고 자료를 부르면 10분 안에 끊겨요
//   (형님 사이트에 닿지 못하는 동안에는 담아 둔 자료를 그대로 써요. 시한은 연결이 될 때 기준이에요, GPT 7870763637)
// - 형님 사이트에 닿지 않으면(인터넷, 형님 사이트 문제) 담아 둔 자료를 그대로 써요
// - 열쇠가 없거나 꺼지면 그 자료만 비어 있고 다른 기능은 그대로예요 (단어 증보 교재, 어원, 보카 예문, 문법 문제)
import { HttpError, json, readJson, str, int, now, randomToken, sha256Hex } from './util.js';
import { requireRole } from './auth.js';
import { TOPIC_BOOKS, ETY_BOOKS, HAS_LOCAL_DATA } from './sharedata.js';

export const SHARE_UPSTREAM = 'https://ivyclass.tokimemo.workers.dev';
export const BOOK_CODES = ['a1', 'a2', 'b1', 'b2', 's1', 's2', 'v2'];
const JS = 'text/javascript; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
// 화면 파일(public)로 들어 있는 형님 교재 자료 (12/20 형님 "로그인으로 막아"): 주소 → { 이름, 누가, 종류 }
// - 로그인한 사람에게만 줘요. role 'admin' 은 선생님만 (강의 원고, 개념 정리, 문제집, 초등 듣기)
// - 원장님 학원 사이트는 공개판에 든 빈 파일 대신 학원 열쇠로 받은 자료를 같은 주소로 줘요 (serveProtected)
// - 로그인 화면이 미리 읽는 파일(app.js 에서 정적 import 로 닿는 파일)에는 넣으면 안 돼요 (scripts/check-share-key.mjs 가 확인해요)
export const PROTECT = {
  '/assets/grammar/kc_bank.js': { name: 'grammar-kc', role: '', type: JS },
  '/assets/grammar/lv_bank.js': { name: 'grammar-lv', role: '', type: JS },
  '/assets/grammar/own_bank.js': { name: 'grammar-own', role: '', type: JS },
  '/assets/grammar/lessons.js': { name: 'grammar-lessons', role: 'admin', type: JS },
  '/assets/grammar/lessons_extra.js': { name: 'grammar-lessons-extra', role: 'admin', type: JS },
  '/assets/grammar/notes.js': { name: 'grammar-notes', role: 'admin', type: JS },
  '/assets/grammar/workbook.js': { name: 'grammar-workbook', role: 'admin', type: JS },
  '/assets/voca/bookfix.js': { name: 'voca-bookfix', role: '', type: JS },
  ...Object.fromEntries(BOOK_CODES.map((c) => [`/assets/voca/book/${c}.json`, { name: `voca-book-${c}`, role: '', type: JSON_TYPE }])),
  '/assets/listen/elem.json': { name: 'listen-elem', role: 'admin', type: JSON_TYPE },
};
// 이름 → [파일 주소, 종류]
export const SHARE_ASSETS = Object.fromEntries(Object.entries(PROTECT).map(([p, e]) => [e.name, [p, e.type]]));
export const SHARE_NAMES = ['topic', 'ety', ...Object.keys(SHARE_ASSETS)];
const typeOf = (name) => (SHARE_ASSETS[name] ? SHARE_ASSETS[name][1] : JSON_TYPE);
// 보카 책 예문처럼 묶음 안의 새 파일도 막아요 (주소 모양으로)
const PROTECT_DIRS = ['/assets/voca/book/'];

// 요청 주소가 막는 파일이면 { 파일 주소, 항목 }, 아니면 null.
// /v/<판>/assets/… 도 같은 파일이에요. %6B 같은 글자 바꿈, 대소문자, 겹친 / 로 돌아가지 못하게 풀어서 봐요.
// 풀 수 없는 주소(잘못된 %)이고 /assets/ 아래이면 막는 쪽으로 봐요
// 주소를 풀어서 한 모양으로 (%6B → k, \ → /, 겹친 /, ., ..). 풀 수 없으면 null
export function normPath(pathname) {
  let p = String(pathname || '');
  try {
    p = decodeURIComponent(p);
  } catch {
    return null;
  }
  p = p.replace(/\\/g, '/');
  const out = [];
  for (const seg of p.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return '/' + out.join('/');
}
export function protectedAsset(pathname) {
  let p = normPath(pathname);
  if (p === null) return /\/assets\//i.test(String(pathname || '')) ? { path: String(pathname), entry: null, bad: true } : null;
  const v = /^\/v\/[^/]+(\/assets\/.*)$/i.exec(p);
  if (v) p = v[1];
  p = p.replace(/\/+$/, '');
  const low = p.toLowerCase();
  for (const [k, e] of Object.entries(PROTECT)) if (low === k.toLowerCase()) return { path: k, entry: e };
  for (const d of PROTECT_DIRS) if (low.startsWith(d)) return { path: p, entry: null, bad: true };
  return null;
}

// 12/20 형님 "6시간 너무 길고 내가 업데이트하면 바로 반영될 수는 없냐?": 10분마다 형님 사이트에 바뀌었는지 물어요.
// 형님 사이트는 판 표시(ETag, 올린 판 번호 + 자료 이름)를 주고, 안 바뀌었으면 304 로 짧게 답해요. 바뀌면 그때 새로 받아요.
// 그래서 형님이 새 판을 올리면 원장님 사이트에 10분 안에 나오고, 끈 열쇠도 10분 안에 끊겨요 (형님 사이트에 닿을 때)
const FRESH_MS = 10 * 60 * 1000;
const MEMO_MS = 60 * 1000; // 서버 칸 안에서 읽어 둔 JSON 을 다시 확인하지 않고 쓰는 시간
const TIMEOUT_MS = 15000;
const OFF_RETRY_MS = 10 * 60 * 1000; // 꺼진 열쇠는 10분에 한 번만 다시 물어봐요 (다시 켜면 10분 안에 나와요)
const FAIL_RETRY_MS = 5 * 60 * 1000; // 형님 사이트에 닿지 않으면 5분 동안은 다시 묻지 않아요 (화면이 오래 기다리지 않게)
const failed = new Map(); // 이름 → 닿지 않은 때 (서버 칸 안에서만)
const checked = new Map(); // 이름 → 형님 사이트가 '그대로(304)'라고 답한 때 (서버 칸 안에서만)
const KEY_RE = /^ivk_[A-Za-z0-9_-]{43}$/;
const cacheKey = (name) => `share-cache/${name}`;

// 시험(scripts/check-share-key.mjs)에서 원장님 사이트처럼 돌려 보려고 바꿀 수 있어요
let sourceOverride = null;
export function setShareSourceForTest(v) {
  sourceOverride = v === null || v === undefined ? null : !!v;
  memo.clear();
}
export const isShareSource = () => (sourceOverride === null ? HAS_LOCAL_DATA : sourceOverride);
export const upstreamOf = (env) => String((env && env.SHARE_UPSTREAM) || SHARE_UPSTREAM).replace(/\/+$/, '');

// ---------------------------------------------------------------- 형님 사이트: 이 사이트에 든 자료
let topicText = null;
let etyText = null;
async function localBody(env, name, origin) {
  if (name === 'topic') return { body: (topicText ??= JSON.stringify(TOPIC_BOOKS)), type: JSON_TYPE, at: 0 };
  if (name === 'ety') return { body: (etyText ??= JSON.stringify(ETY_BOOKS)), type: JSON_TYPE, at: 0 };
  const a = SHARE_ASSETS[name];
  if (!a || !env.ASSETS) return null;
  const res = await env.ASSETS.fetch(new Request(new URL(a[0], origin || 'https://local.invalid').toString()));
  // 화면 파일이 없으면 첫 화면(index.html)이 200 으로 와요 (single-page-application). 그건 자료가 아니에요
  if (!res.ok || /text\/html/i.test(res.headers.get('Content-Type') || '')) {
    if (res.body) await res.body.cancel().catch(() => {});
    return null;
  }
  return { body: res.body, type: a[1], at: 0 };
}

// ---------------------------------------------------------------- 원장님 사이트: 학원 열쇠로 받은 자료
async function keyState(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('share_secret', 'share_state')").all();
  const m = Object.fromEntries((results || []).map((r) => [r.key, r.value]));
  return { key: KEY_RE.test(String(m.share_secret || '')) ? m.share_secret : '', state: m.share_state || '' };
}
const isOff = (state) => String(state || '').startsWith('off');
async function setState(env, state, cur) {
  if (cur === state) return;
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('share_state', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(state).run();
}
// 받은 자료를 모두 지워요 (열쇠를 바꾸거나 지울 때, 형님이 열쇠를 껐을 때)
export async function clearShareCache(env) {
  memo.clear();
  failed.clear();
  checked.clear();
  let cursor;
  do {
    const r = await env.BUCKET.list({ prefix: 'share-cache/', cursor });
    const keys = (r.objects || []).map((o) => o.key);
    if (keys.length) await env.BUCKET.delete(keys);
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
}
// 형님 사이트에서 한 가지 자료를 받아 담아 둬요. { ok, status, body, at }
async function pull(env, name, key, etag = '') {
  const type = typeOf(name);
  let res;
  const headers = { Authorization: `Bearer ${key}` };
  if (etag) headers['If-None-Match'] = etag;
  try {
    res = await fetch(`${upstreamOf(env)}/api/share/up/${name}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { ok: false, status: 0 };
  }
  // 안 바뀌었어요: 담아 둔 자료를 그대로 써요
  if (res.status === 304 && etag) {
    if (res.body) await res.body.cancel().catch(() => {});
    return { ok: false, status: 304 };
  }
  if (!res.ok) {
    if (res.body) await res.body.cancel().catch(() => {});
    return { ok: false, status: res.status };
  }
  // 자료가 아닌 것(첫 화면 같은 HTML)이 오면 받지 않아요
  const ct = res.headers.get('Content-Type') || '';
  if (!(type === JS ? /javascript/i : /json/i).test(ct)) {
    if (res.body) await res.body.cancel().catch(() => {});
    return { ok: false, status: 502 };
  }
  // 받는 도중 끊기면 닿지 않은 것과 같이 봐요 (담아 둔 자료로 돌아가요, GPT 7870763637)
  let buf;
  try {
    buf = await res.arrayBuffer();
  } catch {
    return { ok: false, status: 0 };
  }
  const at = Date.now();
  const tag = String(res.headers.get('ETag') || '').slice(0, 200);
  await env.BUCKET.put(cacheKey(name), buf, { httpMetadata: { contentType: type }, customMetadata: { fetched_at: String(at), etag: tag } });
  return { ok: true, status: 200, body: buf, at, etag: tag };
}

// 자료 한 가지: { body(글, ArrayBuffer, 스트림 가운데 하나), type, at } 또는 null (없음)
export async function shareBody(env, name, origin) {
  if (!SHARE_NAMES.includes(name)) return null;
  if (isShareSource()) return localBody(env, name, origin);
  const { key, state } = await keyState(env);
  if (!key) return null;
  const type = typeOf(name);
  const obj = await env.BUCKET.get(cacheKey(name));
  const meta = obj ? obj.customMetadata || {} : {};
  const at = obj ? Number(meta.fetched_at) || 0 : 0;
  // 받은 때나 '그대로'라고 들은 때에서 10분이 안 지났으면 묻지 않아요
  if (obj && Date.now() - Math.max(at, checked.get(name) || 0) < FRESH_MS) return { body: obj.body, type, at };
  // 꺼진 열쇠라고 들은 지 10분이 안 됐거나, 방금 형님 사이트에 닿지 않았으면 다시 묻지 않아요
  const offAt = isOff(state) ? Number(String(state).slice(4)) || 0 : 0;
  if (!obj && offAt && Date.now() - offAt < OFF_RETRY_MS) return null;
  if (Date.now() - (failed.get(name) || 0) < FAIL_RETRY_MS) return obj ? { body: obj.body, type, at, stale: true } : null;
  const r = await pull(env, name, key, obj ? meta.etag || '' : '');
  if (r.status === 304) {
    failed.delete(name);
    checked.set(name, Date.now());
    await setState(env, 'ok', state);
    return { body: obj.body, type, at };
  }
  if (r.ok) {
    checked.delete(name);
    if (obj && obj.body) await obj.body.cancel().catch(() => {});
    failed.delete(name);
    await setState(env, 'ok', state);
    return { body: r.body, type, at: r.at };
  }
  // 형님이 열쇠를 껐거나 지웠어요: 담아 둔 자료를 지우고 없다고 해요
  if (r.status === 401 || r.status === 403) {
    if (obj && obj.body) await obj.body.cancel().catch(() => {});
    await env.BUCKET.delete(cacheKey(name));
    memo.delete(name);
    checked.delete(name);
    await setState(env, `off:${Date.now()}`, state);
    return null;
  }
  // 형님 사이트에 닿지 않아요: 담아 둔 자료가 있으면 그대로 써요
  failed.set(name, Date.now());
  return obj ? { body: obj.body, type, at, stale: true } : null;
}
// 자료 한 가지를 글로 (없으면 null)
export async function sharePack(env, name, origin) {
  const p = await shareBody(env, name, origin);
  return p ? new Response(p.body).text() : null;
}
// JSON 자료(topic, ety)를 읽어서 서버 칸 안에 잠깐 둬요 (요청마다 큰 글을 다시 읽지 않게). 없으면 null
const memo = new Map(); // 이름 → { at, checked, data }
export async function sharedJson(env, name, origin) {
  const m = memo.get(name);
  if (m && Date.now() - m.checked < MEMO_MS) return m.data;
  const p = await shareBody(env, name, origin);
  if (!p) {
    memo.delete(name);
    return null;
  }
  if (m && m.at && m.at === p.at) {
    if (p.body && typeof p.body.cancel === 'function') await p.body.cancel().catch(() => {});
    m.checked = Date.now();
    return m.data;
  }
  let data = null;
  try {
    data = JSON.parse(await new Response(p.body).text());
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  memo.set(name, { at: p.at, checked: Date.now(), data });
  return data;
}

// 설정 화면에 보일 것 (열쇠 글자는 보내지 않아요)
export async function shareStatus(env) {
  if (isShareSource()) return { share_source: true, share_key_set: false, share_key_state: '' };
  const { key, state } = await keyState(env);
  return { share_source: false, share_key_set: !!key, share_key_state: key ? (isOff(state) ? 'off' : state) : '' };
}

// ---------------------------------------------------------------- 형님 사이트: 원장님 사이트가 자료를 받아 가는 곳
export async function handleShareUp(request, env, path) {
  const name = path.slice('/api/share/up/'.length);
  // 원장님 사이트는 자료가 없어서 다른 학원에 다시 나눠 줄 수 없어요
  if (!isShareSource()) throw new HttpError(404, '없는 주소예요.');
  if (request.method !== 'GET') throw new HttpError(405, '받기만 할 수 있어요.');
  const auth = request.headers.get('Authorization') || '';
  const key = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const row = KEY_RE.test(key) ? await env.DB.prepare('SELECT id, on_flag FROM share_keys WHERE key_hash = ?').bind(await sha256Hex(key)).first() : null;
  if (!row || !row.on_flag) throw new HttpError(401, '학원 열쇠가 맞지 않거나 꺼져 있어요.', 'share_key');
  if (!SHARE_NAMES.includes(name)) throw new HttpError(404, '없는 자료예요.');
  await env.DB.prepare('UPDATE share_keys SET last_at = ?, hits = hits + 1 WHERE id = ?').bind(now(), row.id).run();
  // 판 표시: 형님 자료는 모두 사이트를 올릴 때만 바뀌어요 (화면 파일, src/data). 올린 판 번호 + 자료 이름이면 충분해요
  const ver = String((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  const etag = ver ? `"${ver}-${name}"` : '';
  if (etag && (request.headers.get('If-None-Match') || '') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-store' } });
  const p = await localBody(env, name, new URL(request.url).origin);
  if (!p) throw new HttpError(404, '없는 자료예요.');
  return new Response(p.body, { headers: { 'Content-Type': p.type, 'Cache-Control': 'no-store', ...(etag ? { ETag: etag } : {}) } });
}

// ---------------------------------------------------------------- 로그인한 사람이 받는 화면 파일 (worker.js 가 /assets/, /v/ 에서 불러요)
// 막는 파일: 로그인 전이면 401, 선생님 자료를 학생이 부르면 403. 원장님 학원 사이트는 열쇠로 받은 자료를, 없으면 공개판의 빈 파일을 줘요
export async function serveProtected(request, env, hit, user, versioned) {
  const m = request.method;
  if (m !== 'GET' && m !== 'HEAD') throw new HttpError(405, '받기만 할 수 있어요.');
  requireRole(user, (hit.entry && hit.entry.role) || undefined);
  if (!hit.entry) throw new HttpError(404, '없는 파일이에요.');
  const origin = new URL(request.url).origin;
  const e = hit.entry;
  const source = isShareSource();
  let p = source ? null : await shareBody(env, e.name, origin);
  if (!p) p = await localBody(env, e.name, origin);
  if (!p) throw new HttpError(404, '자료가 없어요.', 'no_data');
  const cancel = async () => {
    if (p.body && typeof p.body.cancel === 'function') await p.body.cancel().catch(() => {});
  };
  const headers = { 'Content-Type': e.type, Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' };
  if (source) {
    // 형님 사이트: 자료는 사이트를 올릴 때만 바뀌어요. 로그인한 사람의 브라우저에만 담아 둬요 (판 번호가 붙은 주소는 바뀌지 않아요)
    headers['Cache-Control'] = versioned ? 'private, max-age=86400' : 'private, max-age=300';
  } else {
    // 원장님 사이트: 형님이 자료를 고치면 이 사이트의 판 번호는 그대로라서, 브라우저가 오래 담아 두면 옛 자료를 써요 (GPT 7871658832).
    // 매번 사이트에 물어보게(no-cache) 하고, 받은 때로 만든 판 표시가 같으면 304 로 짧게 답해요
    const ver = String((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
    const etag = `W/"${e.name}-${p.at ? `k${p.at}` : `s${ver}`}"`;
    headers['Cache-Control'] = 'private, no-cache';
    headers.ETag = etag;
    if ((request.headers.get('If-None-Match') || '') === etag) {
      await cancel();
      return new Response(null, { status: 304, headers });
    }
  }
  if (m === 'HEAD') {
    await cancel();
    return new Response(null, { headers });
  }
  return new Response(p.body, { headers });
}

// ---------------------------------------------------------------- 설정 (원장님만, worker.js 에서 requireOwner)
const keyRow = (r) => ({ id: r.id, name: r.name, on: !!r.on_flag, created_at: r.created_at, last_at: r.last_at || 0, hits: r.hits || 0 });
export async function handleShareAdmin(request, env, path) {
  const m = request.method;
  // 형님 사이트: 학원 열쇠 목록, 만들기, 켜고 끄기, 지우기
  if (path === '/api/admin/share-keys' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, name, on_flag, created_at, last_at, hits FROM share_keys ORDER BY id DESC').all();
    return json({ keys: (results || []).map(keyRow), source: isShareSource() });
  }
  if (path === '/api/admin/share-keys' && m === 'POST') {
    if (!isShareSource()) throw new HttpError(400, '이 사이트에는 나눠 줄 자료가 없어요.', 'no_data');
    const b = await readJson(request);
    const name = str(b.name, 60);
    if (!name) throw new HttpError(400, '학원 이름을 넣어 주세요.', 'no_name');
    const key = `ivk_${randomToken(32)}`;
    const t = now();
    const r = await env.DB.prepare('INSERT INTO share_keys (name, key_hash, on_flag, created_at, hits) VALUES (?, ?, 1, ?, 0)').bind(name, await sha256Hex(key), t).run();
    const id = (r && r.meta && r.meta.last_row_id) || (await env.DB.prepare('SELECT id FROM share_keys WHERE key_hash = ?').bind(await sha256Hex(key)).first()).id;
    // 열쇠 글자는 지금 한 번만 보내요 (데이터베이스에는 없어요)
    return json({ key, item: { id, name, on: true, created_at: t, last_at: 0, hits: 0 } });
  }
  let mm;
  if ((mm = path.match(/^\/api\/admin\/share-keys\/(\d+)$/))) {
    const id = int(mm[1]);
    const row = await env.DB.prepare('SELECT id FROM share_keys WHERE id = ?').bind(id).first();
    if (!row) throw new HttpError(404, '없는 열쇠예요.');
    if (m === 'PATCH') {
      const b = await readJson(request);
      await env.DB.prepare('UPDATE share_keys SET on_flag = ? WHERE id = ?').bind(b.on ? 1 : 0, id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM share_keys WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }
  // 원장님 사이트: 받은 열쇠 넣기, 지우기
  if (path === '/api/admin/share-key' && m === 'PUT') {
    const b = await readJson(request);
    const key = str(b.key, 200).replace(/\s+/g, '');
    if (!KEY_RE.test(key)) throw new HttpError(400, '열쇠 모양이 맞지 않아요. ivk_ 로 시작하는 한 줄을 그대로 붙여 넣어 주세요.', 'bad_key');
    // 먼저 열쇠가 맞는지 형님 사이트에 물어봐요 (작은 자료로). 틀린 열쇠면 지금 쓰던 열쇠와 자료는 그대로 둬요
    const r = await pull(env, 'ety', key);
    if (r.status === 401 || r.status === 403) throw new HttpError(400, '열쇠가 맞지 않거나 꺼져 있어요. 열쇠를 다시 받아 주세요.', 'key_off');
    // 예전 열쇠로 받은 자료는 지우고, 방금 받은 자료만 다시 담아 둬요
    await clearShareCache(env);
    if (r.ok) await env.BUCKET.put(cacheKey('ety'), r.body, { httpMetadata: { contentType: JSON_TYPE }, customMetadata: { fetched_at: String(r.at) } });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO settings (key, value) VALUES ('share_secret', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key),
      env.DB.prepare("INSERT INTO settings (key, value) VALUES ('share_state', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(r.ok ? 'ok' : ''),
    ]);
    return json({ ok: true, reached: r.ok });
  }
  if (path === '/api/admin/share-key' && m === 'DELETE') {
    await env.DB.prepare("DELETE FROM settings WHERE key IN ('share_secret', 'share_state')").run();
    await clearShareCache(env);
    return json({ ok: true });
  }
  return null;
}
