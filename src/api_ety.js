// VETERAN 1 (어원편) 어원 분해 자료 (12/2, PR #779). 책의 어원, 설명, 보탤 뜻·표현을 단어 카드에 얹어요.
// - 자료는 서버 코드에 묶었어요 (공개 /assets 에 두지 않아요, GPT VM-1202-04). 세트 번호(클래스카드 cc-…) → 낱말 열쇠 → {e, n, a, g}.
// - 읽기: 선생님은 언제나 전체. 학생은 자기 반 단어장(lab.sets)에 켜진 VETERAN 1 세트만.
// - 판 표시: 응답 글의 sha256 (ETag). 같으면 304.
import { HttpError, int, toHex } from './util.js';
import { ETY_BOOKS } from './sharedata.js';
import { isShareSource, sharedJson } from './share.js';

// 원장님 학원 사이트(공개판)에는 자료가 비어 있어서 학원 열쇠로 형님 사이트에서 받아요 (src/share.js). 없으면 404 no_data
export { ETY_BOOKS };
const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const whole = new WeakMap();
// 반 설정에서 이 책의 켜진 세트 번호들 (서버 DB 의 반 설정만 봐요)
export function labEtySets(lab, b, data = ETY_BOOKS[b] || {}) {
  const out = new Set();
  if (!lab || !Array.isArray(lab.sets)) return out;
  for (const x of lab.sets) if (x && x.on === true && typeof x.id === 'string' && Object.hasOwn(data, x.id)) out.add(x.id);
  return out;
}
export async function handleEty(request, env, path, user) {
  if (path !== '/api/voca/ety') return null;
  if (request.method !== 'GET') throw new HttpError(405, '읽기만 할 수 있어요.');
  if (!user) throw new HttpError(401, '로그인이 필요해요.', 'login_required');
  const b = new URL(request.url).searchParams.get('b') || '';
  if (!Object.hasOwn(ETY_BOOKS, b)) throw new HttpError(400, '없는 책이에요.', 'bad_book');
  let book = ETY_BOOKS[b];
  if (!isShareSource()) {
    const all = await sharedJson(env, 'ety', new URL(request.url).origin);
    book = all && all[b] && typeof all[b] === 'object' && Object.keys(all[b]).length ? all[b] : null;
    if (!book) throw new HttpError(404, '자료가 없어요.', 'no_data');
  }
  let s;
  if (user.role === 'student') {
    const cid = int(user.class_id);
    if (!cid) throw new HttpError(403, '반이 정해지지 않았어요.', 'no_class');
    const row = await env.DB.prepare('SELECT data FROM voca_docs WHERE path = ?').bind(`c${cid}/lab`).first();
    let lab = null;
    try { lab = row && row.data ? JSON.parse(row.data) : null; } catch { lab = null; }
    const ids = labEtySets(lab, b, book);
    if (!ids.size) throw new HttpError(403, '우리 반에 이 책의 세트가 켜져 있지 않아요.', 'not_assigned');
    s = JSON.stringify(Object.fromEntries([...ids].sort().map((id) => [id, book[id]])));
  } else if (user.role === 'admin') {
    if (!whole.has(book)) whole.set(book, JSON.stringify(book));
    s = whole.get(book);
  } else throw new HttpError(403, '읽을 수 없어요.', 'forbidden');
  const tag = `"${await sha256(s)}"`;
  const head = { 'Cache-Control': 'private, no-store', ETag: tag };
  if (request.headers.get('If-None-Match') === tag) return new Response(null, { status: 304, headers: head });
  return new Response(s, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...head } });
}
