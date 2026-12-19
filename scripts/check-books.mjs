// 교재 PDF (api_books.js): 메모리 R2 로 목록·보기·Range·올리기·바꾸기·지우기 권한과 실패 때 예전 판 보존을 확인해요.
import assert from 'node:assert/strict';
import { handleBooks } from '../src/api_books.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
class Obj { constructor(key, bytes, opts = {}) { this.key = key; this.bytes = bytes; this.size = bytes.byteLength; this.httpMetadata = opts.httpMetadata || {}; this.customMetadata = opts.customMetadata || {}; this.uploaded = new Date(1795400000000); this.httpEtag = '"e' + bytes.byteLength + '"'; } }
function bucket() {
  const m = new Map(); let puts = 0;
  return {
    m, get puts() { return puts; },
    async put(k, v, o) { puts++; const b = new Uint8Array(v instanceof ArrayBuffer ? v : v.buffer); m.set(k, new Obj(k, b, o)); },
    async head(k) { return m.get(k) || null; },
    async get(k, o) { const x = m.get(k); if (!x) return null; let b = x.bytes; if (o && o.range) { const { offset = 0, length } = o.range; b = b.slice(offset, length != null ? offset + length : undefined); } return Object.assign(Object.create(x), { body: b, size: x.size, range: o && o.range }); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.values()].filter((o) => o.key.startsWith(prefix)), truncated: false }; },
  };
}
const owner = { id: 1, role: 'admin', name: '원장', staff: 0 };
const staff = { id: 2, role: 'admin', name: '선생', staff: 1 };
const req = (method, path, { body, headers = {} } = {}) => new Request('https://x' + path, { method, body, headers });
const pdf = (n = 100) => { const b = new Uint8Array(n); b.set(new TextEncoder().encode('%PDF-1.7\n')); return b; };
const call = async (env, r, user) => { try { return await handleBooks(r, env, new URL(r.url).pathname, user); } catch (e) { return { err: e.status, code: e.code }; } };

const env = { BUCKET: bucket() };
// 다른 경로는 건드리지 않아요
eq(await call(env, req('GET', '/api/admin/lectures'), owner), null, '다른 경로 null');
// 빈 목록
let r = await call(env, req('GET', '/api/admin/books'), staff); let d = await r.json(); eq(d.books, []); eq(d.owner, false, 'staff 는 owner 아님');
r = await call(env, req('GET', '/api/admin/books'), owner); d = await r.json(); eq(d.owner, true);
// 올리기: staff 거절
const q = '/api/admin/books?id=idiom-teacher&title=숙어 교사용&kind=교사용 정답&ver=v6&pages=70';
r = await call(env, req('PUT', q, { body: pdf() }), staff); eq(r.err, 403, 'staff 올리기 거절');
// 잘못된 id (경로 넘기기)
for (const bad of ['../x', 'A', 'a/b', '', 'a_b', 'x'.repeat(61)]) { r = await call(env, req('PUT', `/api/admin/books?id=${encodeURIComponent(bad)}&title=t&kind=본책`, { body: pdf() }), owner); eq(r.err, 400, 'bad id ' + bad); }
for (const bad of ['../lectures/1/video', 'books/teacher/x']) { r = await call(env, req('GET', `/api/admin/books/file?id=${encodeURIComponent(bad)}`), staff); eq(r.err, 400, 'bad file id ' + bad); }
// PDF 아님, 빈 파일, 제목 없음, 종류 틀림, 너무 큼
r = await call(env, req('PUT', q, { body: new TextEncoder().encode('hello world') }), owner); eq(r.code, 'not_pdf');
r = await call(env, req('PUT', q, { body: new Uint8Array(0) }), owner); eq(r.err, 400);
r = await call(env, req('PUT', '/api/admin/books?id=a&kind=본책', { body: pdf() }), owner); eq(r.err, 400, '제목 없음');
r = await call(env, req('PUT', '/api/admin/books?id=a&title=t&kind=책', { body: pdf() }), owner); eq(r.err, 400, '종류');
r = await call(env, req('PUT', q, { body: pdf(), headers: { 'Content-Length': String(41 * 1024 * 1024) } }), owner); eq(r.code, 'too_big');
eq(env.BUCKET.puts, 0, '실패한 올리기는 R2 에 쓰지 않음');
// 정상 올리기
r = await call(env, req('PUT', q, { body: pdf(300) }), owner); d = await r.json(); eq(d.book.size, 300); eq(env.BUCKET.puts, 1);
const key = 'books/teacher/idiom-teacher.pdf';
eq(env.BUCKET.m.get(key).customMetadata.ready, '1');
// ready 가 아닌 파일·다른 접두어는 목록에 안 나옴
await env.BUCKET.put('books/teacher/half.pdf', pdf(10), { customMetadata: {} });
await env.BUCKET.put('lectures/1/video.mp4', pdf(10), { customMetadata: { ready: '1' } });
r = await call(env, req('GET', '/api/admin/books'), staff); d = await r.json(); eq(d.books.map((b) => b.id), ['idiom-teacher']); eq(d.books[0].pages, 70); eq(d.books[0].kind, '교사용 정답');
// 보기 (staff), HEAD, Range, 내려받기 머리
r = await call(env, req('GET', '/api/admin/books/file?id=idiom-teacher'), staff); eq(r.status, 200); eq(r.headers.get('Content-Type'), 'application/pdf'); eq(r.headers.get('Cache-Control'), 'private, no-store'); ok(r.headers.get('Content-Disposition').startsWith('inline'));
eq((await r.arrayBuffer()).byteLength, 300);
r = await call(env, req('GET', '/api/admin/books/file?id=idiom-teacher&dl=1'), staff); ok(r.headers.get('Content-Disposition').startsWith('attachment'));
r = await call(env, req('HEAD', '/api/admin/books/file?id=idiom-teacher'), staff); eq(r.status, 200); eq(r.headers.get('Content-Length'), '300');
r = await call(env, req('GET', '/api/admin/books/file?id=idiom-teacher', { headers: { Range: 'bytes=0-4' } }), staff); eq(r.status, 206);
r = await call(env, req('GET', '/api/admin/books/file?id=half'), staff); eq(r.err, 404, 'ready 아닌 파일 못 읽음');
r = await call(env, req('GET', '/api/admin/books/file?id=none'), staff); eq(r.err, 404);
// 바꾸기 실패 → 예전 판 그대로
const before = env.BUCKET.m.get(key);
r = await call(env, req('PUT', q, { body: new TextEncoder().encode('not a pdf at all') }), owner); eq(r.code, 'not_pdf');
eq(env.BUCKET.m.get(key), before, '실패한 바꾸기 뒤에도 예전 판');
// 바꾸기 성공
r = await call(env, req('PUT', q.replace('v6', 'v7'), { body: pdf(500) }), owner); eq(env.BUCKET.m.get(key).size, 500); eq(env.BUCKET.m.get(key).customMetadata.ver, 'v7');
// 지우기: staff 거절, owner 가능
r = await call(env, req('DELETE', '/api/admin/books?id=idiom-teacher'), staff); eq(r.err, 403); ok(env.BUCKET.m.has(key));
r = await call(env, req('DELETE', '/api/admin/books?id=idiom-teacher'), owner); ok(!env.BUCKET.m.has(key));
console.log(`교재 PDF 확인 끝: ${checks}개 이상 없음`);

// 화면: 목록 실패 → '다시 불러오기' → 성공 (books.js 의 panelView 를 그대로 읽어 useAsync 와 같은 상태 흐름으로)
{
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../public/assets/books.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const i = src.indexOf('export function panelView'), j = src.indexOf('\n}\n', i);
  const panelView = new Function(src.slice(i, j + 2).replace('export ', '') + 'return panelView;')();
  // useAsync 흉내: 처음 loading, 실패하면 error, reload() 는 loading 뒤 결과
  let st = { loading: true, data: null, error: null };
  eq(panelView(st), 'loading', '처음 불러오는 중');
  st = { loading: false, data: null, error: new Error('network') };
  eq(panelView(st), 'error', '실패하면 안내와 다시 불러오기 (칸이 사라지지 않음)');
  st = { ...st, loading: true };
  eq(panelView(st), 'loading', '다시 불러오는 중');
  st = { loading: false, data: { books: [{ id: 'a' }], owner: false }, error: null };
  eq(panelView(st), 'list', '다시 불러오기 성공');
  eq(panelView({ loading: false, data: { books: [], owner: false }, error: null }), 'hidden', '선생님 + 빈 목록은 숨김');
  eq(panelView({ loading: false, data: { books: [], owner: true }, error: null }), 'list', '원장님 + 빈 목록은 올리기 칸');
  eq(panelView({ loading: true, data: { books: [{ id: 'a' }], owner: true }, error: null }), 'list', '조용히 다시 불러오는 동안 목록 유지');
  console.log(`화면 상태 확인 끝: 7개`);
}
