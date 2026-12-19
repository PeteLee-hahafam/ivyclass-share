// 아이비 보카마스터 2.0 증보 편 (혼동어, 동의어와 반의어, 다의어, 파생어)과 MASTER 단원 세트 자료 (12/2, 설계 docs/review/voca-topic-site-design.md)
// - 형님 기준: 책에 들어가는 내용은 단어책까지 모두 아이비클래스에 (11/24 '아이비 보카 2.0 기본 탑재').
// - 자료는 교재 저장소 voca/topic/site/*.json 을 서버 코드에 묶었어요 (공개 /assets 에 두지 않아요, src/sharedata.js). 숙어와 구동사는 R2 (api_idiom.js) 그대로.
// - 원장님 학원 사이트(공개판)에는 자료가 비어 있어서 학원 열쇠로 형님 사이트에서 받아요 (src/share.js). 열쇠가 없으면 '자료가 없어요'(404 no_data)
// - 읽기: 선생님은 언제나. 학생은 자기 반 단어장(lab.sets)에 그 권의 단원 세트(tp-{권}-uNN)가 하나라도 켜져 있을 때만.
// - 판 표시: 자료 문자열의 sha256 (X-Topic-Sha, ETag). 판이 같으면 304.
import { HttpError, int, toHex } from './util.js';
import { TOPIC_BOOKS } from './sharedata.js';
import { isShareSource, sharedJson } from './share.js';

// 책 이름 목록은 늘 TOPIC_BOOKS 의 이름이에요 (공개판에도 빈 자료로 이름은 남아요)
export { TOPIC_BOOKS };
export const TOPIC_SET = /^tp-(conf|master|syn2|syn3|syn4|syn5|syn|poly|fam)-u(\d{2})$/;
// 권 자료마다 한 번만 글로 바꾸고 판(sha)을 재요. 원장님 사이트는 받은 자료가 바뀌면 새 자료로 다시 재요
const bodies = new WeakMap();
async function body(data) {
  if (!bodies.has(data)) {
    const s = JSON.stringify(data);
    bodies.set(data, { s, sha: await sha256(s) });
  }
  return bodies.get(data);
}
// 이 사이트의 자료 (형님 사이트) 또는 학원 열쇠로 받은 자료 (원장님 사이트). 없으면 null
async function bookOf(request, env, b) {
  if (isShareSource()) return TOPIC_BOOKS[b];
  const all = await sharedJson(env, 'topic', new URL(request.url).origin);
  const d = all && all[b];
  return d && Array.isArray(d.units) && d.units.length ? d : null;
}
const noData = () => new HttpError(404, '자료가 없어요.', 'no_data');
// 반 설정에서 이 권의 켜진 단원 번호들 (서버 DB 의 반 설정만 봐요)
export function labTopicUnits(lab, b) {
  const out = new Set();
  if (!lab || !Array.isArray(lab.sets)) return out;
  for (const x of lab.sets) {
    const m = x && x.on === true && typeof x.id === 'string' && TOPIC_SET.exec(x.id);
    if (m && m[1] === b) out.add(Number(m[2]));
  }
  return out;
}
export function labHasTopic(lab, b) {
  return labTopicUnits(lab, b).size > 0;
}
const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export async function handleTopic(request, env, path, user) {
  if (path !== '/api/voca/topic') return null;
  if (request.method !== 'GET') throw new HttpError(405, '읽기만 할 수 있어요.');
  if (!user) throw new HttpError(401, '로그인이 필요해요.', 'login_required');
  const b = new URL(request.url).searchParams.get('b') || '';
  if (!Object.hasOwn(TOPIC_BOOKS, b)) throw new HttpError(400, '없는 책이에요.', 'bad_book');
  if (user.role === 'student') {
    const cid = int(user.class_id);
    if (!cid) throw new HttpError(403, '반이 정해지지 않았어요.', 'no_class');
    const row = await env.DB.prepare('SELECT data FROM voca_docs WHERE path = ?').bind(`c${cid}/lab`).first();
    let lab = null;
    try { lab = row && row.data ? JSON.parse(row.data) : null; } catch { lab = null; }
    const units = labTopicUnits(lab, b);
    if (!units.size) throw new HttpError(403, '우리 반에 이 책의 단원이 켜져 있지 않아요.', 'not_assigned');
    // 학생은 반에 켜진 단원만 받아요 (GPT VM-1202-03). ETag 는 이 학생이 받은 글의 판, X-Topic-Sha 는 책 전체의 판(시험에 남기는 판)
    const data = await bookOf(request, env, b);
    if (!data) throw noData();
    const { sha } = await body(data);
    const s = JSON.stringify({ ...data, units: data.units.filter((u) => units.has(Number(u.u))) });
    return reply(request, s, sha, await sha256(s));
  } else if (user.role !== 'admin') throw new HttpError(403, '읽을 수 없어요.', 'forbidden');
  const data = await bookOf(request, env, b);
  if (!data) throw noData();
  const { s, sha } = await body(data);
  return reply(request, s, sha, sha);
}
function reply(request, s, sha, tag) {
  const head = { 'Cache-Control': 'private, no-store', 'X-Topic-Sha': sha, ETag: `"${tag}"` };
  if (request.headers.get('If-None-Match') === `"${tag}"`) return new Response(null, { status: 304, headers: head });
  return new Response(s, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...head } });
}
