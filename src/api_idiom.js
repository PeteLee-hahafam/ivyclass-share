// 숙어와 구동사 사이트 단어책 (설계 PR599 v2, 11/24): 600표현 학생용 자료와 교사용 정답·채점 기준 자료.
// - 학생에게 보일지는 원장님이 정하실 때까지 정하지 않았어요. 그래서 두 파일 모두 /api/admin/ 아래에서만 읽어요
//   (선생님만. 학생·로그인 안 한 사람은 worker.js 에서 막혀요). 공개 /assets 에 두지 않아요.
// - 올리기·바꾸기: 원장님만 (requireOwner). GET 이 아닌 요청은 worker.js 의 X-Ivy 검사를 거쳐요.
// - 자리: R2 voca/idiom/student.json, voca/idiom/teacher.json 두 개로만. f 는 student, teacher 둘 중 하나만 받아요.
// - 올리기 전에 모양을 검사해요. 학생 파일은 열쇠 허용 목록(교사용 단서·정답·채점 기준이 섞이지 않게), 60단원 × 10표현,
//   영구 ID(idm-g/a/x + 세 자리) 중복 없음, 빈칸 가능(blank:true)인 표현은 form 이 있어야 해요.
// - 바꾸기는 R2 put 한 번이라, 검사에서 걸리거나 올리다 실패하면 예전 판이 그대로 남아요. sha256 을 붙여 두고 돌려줘요.
import { HttpError, json, int, toHex } from './util.js';
import { requireOwner } from './auth.js';

const PREFIX = 'voca/idiom/';
const MAX = 4 * 1024 * 1024;
const FILES = ['student', 'teacher'];
export const IDM_ID = /^idm-[gax]\d{3}$/;
export const STUDENT_KEYS = new Set(['ver', 'units', 'u', 'topic', 'items', 'id', 'en', 'ko', 'sen', 'tr', 'form', 'blank', 'cue', 'src']);

const fileOf = (v) => {
  const f = String(v || '');
  if (!FILES.includes(f)) throw new HttpError(400, '파일은 student, teacher 둘 중 하나예요.', 'bad_file');
  return f;
};
const bad = (msg) => { throw new HttpError(400, msg, 'bad_data'); };
const isStr = (v) => typeof v === 'string';

function* keysOf(o) {
  if (Array.isArray(o)) { for (const v of o) yield* keysOf(v); }
  else if (o && typeof o === 'object') { for (const [k, v] of Object.entries(o)) { yield k; yield* keysOf(v); } }
}
const nonEmpty = (v) => isStr(v) && !!v.trim();
// 사이트 cloud/public/assets/voca/core.js findAt 과 같은 규칙 (앞뒤가 영문이 아닐 때만, 대소문자 무시). 같은지는 check-idiom.mjs 가 확인해요.
export function findAt(sen, form) {
  if (!sen || !form) return -1;
  const esc = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(^|[^A-Za-z])(' + esc + ')(?![A-Za-z])', 'i').exec(sen);
  return m ? m.index + m[1].length : -1;
}
function units60(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || !nonEmpty(d.ver)) bad('ver(판 이름)이 없어요.');
  if (!Array.isArray(d.units) || d.units.length !== 60) bad('단원이 60개가 아니에요.');
  d.units.forEach((u, i) => { if (!u || typeof u !== 'object' || u.u !== i + 1) bad('단원 번호가 1부터 60까지 차례대로가 아니에요.'); });
}
const idOk = (v) => isStr(v) && IDM_ID.test(v);
// 학생 파일 검사. 통과하면 표현 수와 빈칸 가능 수를 돌려줘요.
export function checkStudent(d) {
  units60(d);
  const extra = [...new Set([...keysOf(d)].filter((k) => !STUDENT_KEYS.has(k)))];
  if (extra.length) bad('학생 파일에 넣을 수 없는 칸이 있어요: ' + extra.slice(0, 5).join(', '));
  const ids = new Set();
  let blank = 0;
  for (const u of d.units) {
    if (u.topic !== undefined && !isStr(u.topic)) bad(`${u.u}단원 topic 이 글이 아니에요.`);
    if (!Array.isArray(u.items) || u.items.length !== 10) bad(`${u.u}단원 표현이 10개가 아니에요.`);
    for (const it of u.items) {
      if (!it || typeof it !== 'object' || !idOk(it.id)) bad(`${u.u}단원에 영구 ID 가 올바르지 않은 표현이 있어요.`);
      if (ids.has(it.id)) bad('영구 ID 가 겹쳐요: ' + it.id);
      ids.add(it.id);
      for (const f of ['en', 'ko', 'sen', 'tr']) if (!nonEmpty(it[f])) bad(`${it.id} 의 ${f} 가 비어 있어요.`);
      for (const f of ['form', 'cue', 'src']) if (it[f] !== undefined && !isStr(it[f])) bad(`${it.id} 의 ${f} 가 글이 아니에요.`);
      if (typeof it.blank !== 'boolean') bad(`${it.id} 의 blank 는 true/false 여야 해요.`);
      if (it.blank) {
        if (!nonEmpty(it.form)) bad(`${it.id} 는 빈칸 가능인데 form 이 없어요.`);
        if (findAt(it.sen, it.form) < 0) bad(`${it.id} 는 빈칸 가능인데 form 이 예문 안에 없어요.`);
        blank++;
      }
    }
  }
  return { items: ids.size, blank };
}
// 교사용 파일 검사 (지금 idiom-teacher.json 모양): 단원마다 회상 정답 10, 연습 6, 쓰기 기준, 기출 문맥 목록
export function checkTeacher(d) {
  units60(d);
  if (!isStr(d.student_sha) || !/^[0-9a-f]{64}$/.test(d.student_sha)) bad('student_sha(짝 학생 파일의 sha256)가 없어요. 생성기 v3 로 만든 교사용 파일을 올려 주세요.');
  if (!nonEmpty(d.guide)) bad('guide(공통 채점 안내)가 없어요.');
  let practice = 0;
  for (const u of d.units) {
    const at = `${u.u}단원`;
    if (!Array.isArray(u.recall) || u.recall.length !== 10 || !u.recall.every(nonEmpty)) bad(`${at} 뜻 쓰기 정답이 비어 있지 않은 글 10개가 아니에요.`);
    if (!Array.isArray(u.practice) || u.practice.length !== 6) bad(`${at} 연습이 6문항이 아니에요.`);
    u.practice.forEach((p, i) => {
      if (!p || p.n !== i + 1 || !idOk(p.id)) bad(`${at} 연습 ${i + 1}번의 번호나 ID 가 올바르지 않아요.`);
      for (const f of ['sen', 'ko', 'a', 'clue']) if (!nonEmpty(p[f])) bad(`${at} 연습 ${i + 1}번 ${f} 가 비어 있어요.`);
      if (!p.sen.includes('[' + p.a + ']')) bad(`${at} 연습 ${i + 1}번 문장의 대괄호 속 답이 정답과 달라요.`);
      practice++;
    });
    const w = u.writing;
    if (!w || typeof w !== 'object' || Array.isArray(w)) bad(`${at} 쓰기 기준이 없어요.`);
    for (const f of ['task', 'check', 'target', 'example', 'criteria', 'scope']) if (!nonEmpty(w[f])) bad(`${at} 쓰기 ${f} 가 비어 있어요.`);
    if (!Array.isArray(u.exam)) bad(`${at} 기출 문맥 목록이 없어요.`);
    for (const e of u.exam) {
      if (!e || !idOk(e.id)) bad(`${at} 기출 문맥 ID 가 올바르지 않아요.`);
      for (const f of ['en', 'src', 'clue']) if (!nonEmpty(e[f])) bad(`${at} 기출 문맥 ${e.id} 의 ${f} 가 비어 있어요.`);
    }
  }
  return { units: 60, practice };
}

export async function handleIdiom(request, env, path, user) {
  if (path !== '/api/admin/idiom') return null;
  const m = request.method;
  const url = new URL(request.url);
  if (m === 'GET' && url.searchParams.get('info') === '1') {
    const out = {};
    for (const f of FILES) {
      const h = await env.BUCKET.head(PREFIX + f + '.json');
      const md = (h && h.customMetadata) || {};
      out[f] = h && md.ready === '1' ? { size: h.size, sha: md.sha || '', ver: md.ver || '', pair: md.pair || '', uploaded_at: int(md.uploaded_at) || null } : null;
    }
    return json({ files: out, owner: !!user && !user.staff });
  }
  if (m === 'GET') {
    const f = fileOf(url.searchParams.get('f'));
    const o = await env.BUCKET.get(PREFIX + f + '.json');
    if (!o || (o.customMetadata || {}).ready !== '1') throw new HttpError(404, '아직 올린 자료가 없어요.', 'not_found');
    return new Response(o.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Idiom-Sha': (o.customMetadata || {}).sha || '' } });
  }
  if (m === 'PUT') {
    requireOwner(user);
    const f = fileOf(url.searchParams.get('f'));
    const len = int(request.headers.get('Content-Length'));
    if (len && len > MAX) throw new HttpError(413, '자료 파일이 4MB 보다 커요.', 'too_big');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) throw new HttpError(400, '파일이 비어 있어요.');
    if (buf.byteLength > MAX) throw new HttpError(413, '자료 파일이 4MB 보다 커요.', 'too_big');
    let d;
    try { d = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { throw new HttpError(400, 'JSON 파일이 아니에요.', 'not_json'); }
    const info = f === 'student' ? checkStudent(d) : checkTeacher(d);
    const sha = toHex(await crypto.subtle.digest('SHA-256', buf));
    const t = Math.floor(Date.now() / 1000);
    await env.BUCKET.put(PREFIX + f + '.json', buf, {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
      customMetadata: { ready: '1', sha, ver: String(d.ver).slice(0, 80), pair: f === 'teacher' ? d.student_sha : '', uploaded_at: String(t) },
    });
    return json({ ok: true, file: f, sha, size: buf.byteLength, ...info });
  }
  return null;
}

// ---------------------------------------------------------------- 학생 읽기 (설계 stage3 6-3, C-1)
// 원장님이 학생 공개를 정하시기 전에는 닫아 둬요. 열 때는 이 값 하나만 true 로 바꾸는 PR 을 따로 내요.
export const IDIOM_STUDENT_OPEN = false;
export const IDM_SET = /^idm-u(0[1-9]|[1-5][0-9]|60)$/;
// 반 설정(lab)에 숙어 단원 세트가 하나라도 켜져 있는지. 서버 DB 의 실제 반 설정만 봐요 (클라이언트가 보낸 반 번호는 쓰지 않아요)
export function labHasIdiom(lab) {
  return !!lab && Array.isArray(lab.sets) && lab.sets.some((x) => x && x.on === true && typeof x.id === 'string' && IDM_SET.test(x.id));
}
export async function handleIdiomStudent(request, env, path, user, open = IDIOM_STUDENT_OPEN) {
  if (path !== '/api/voca/idiom') return null;
  if (request.method !== 'GET') throw new HttpError(405, '읽기만 할 수 있어요.');
  if (!open) throw new HttpError(404, '아직 열리지 않았어요.', 'not_open');
  if (!user) throw new HttpError(401, '로그인이 필요해요.', 'login_required');
  if (user.role !== 'student') throw new HttpError(403, '학생 계정에서만 읽어요. 선생님은 /api/admin/idiom 을 써요.', 'forbidden');
  const cid = int(user.class_id);
  if (!cid) throw new HttpError(403, '반이 정해지지 않았어요.', 'no_class');
  const row = await env.DB.prepare('SELECT data FROM voca_docs WHERE path = ?').bind(`c${cid}/lab`).first();
  let lab = null;
  try { lab = row && row.data ? JSON.parse(row.data) : null; } catch { lab = null; }
  if (!labHasIdiom(lab)) throw new HttpError(403, '우리 반에 숙어 단어책이 켜져 있지 않아요.', 'not_assigned');
  // 판이 같으면 304 (화면이 들어올 때마다 권한과 판을 다시 확인하되 600표현을 매번 받지 않게)
  const h = await env.BUCKET.head(PREFIX + 'student.json');
  if (!h || (h.customMetadata || {}).ready !== '1') throw new HttpError(404, '아직 올린 자료가 없어요.', 'not_found');
  const sha = (h.customMetadata || {}).sha || '';
  const head = { 'Cache-Control': 'private, no-store', 'X-Idiom-Sha': sha, ETag: `"${sha}"` };
  if (sha && request.headers.get('If-None-Match') === `"${sha}"`) return new Response(null, { status: 304, headers: head });
  const o = await env.BUCKET.get(PREFIX + 'student.json');
  if (!o) throw new HttpError(404, '아직 올린 자료가 없어요.', 'not_found');
  return new Response(o.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...head } });
}
