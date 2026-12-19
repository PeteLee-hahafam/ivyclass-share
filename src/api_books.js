// 교재 PDF (11/24 형님 "책으로도 만들어" → 책 + 사이트): 확정된 책 PDF 를 선생님 화면에서 보고 내려받아요.
// - 보기·목록·내려받기: /api/admin/ 아래라 선생님(admin, staff 포함)만. 학생·로그인 안 한 사람은 worker.js 에서 막혀요.
// - 올리기·바꾸기·지우기: 원장님만 (requireOwner). GET 이 아닌 요청은 worker.js 의 X-Ivy 검사를 거쳐요.
// - 파일 자리: R2 books/teacher/<id>.pdf 하나로만. id 는 영문 소문자·숫자·- 만 받아서 다른 R2 파일을 읽을 수 없어요.
// - 목록은 파일마다 붙인 정보(customMetadata)로 만들어요. 따로 목록 파일을 고쳐 쓰지 않으니 동시에 올려도 항목이 사라지지 않아요.
// - 바꾸기는 R2 put 한 번이라, 올리다 실패하면 예전 판이 그대로 남아요. PDF 머리(%PDF-)와 크기를 먼저 확인해요.
import { HttpError, json, str, int } from './util.js';
import { requireOwner } from './auth.js';
import { serveObject } from './media.js';

const PREFIX = 'books/teacher/';
const MAX = 40 * 1024 * 1024;
const KINDS = ['본책', '교사용 정답', '워크북', '기타'];
const idOf = (v) => {
  const id = String(v || '');
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)) throw new HttpError(400, '책 이름(영문 소문자, 숫자, -)이 올바르지 않아요.', 'bad_id');
  return id;
};

export async function handleBooks(request, env, path, user) {
  if (!path.startsWith('/api/admin/books')) return null;
  const m = request.method;
  const url = new URL(request.url);
  if (path === '/api/admin/books' && m === 'GET') {
    const out = [];
    let cursor;
    do {
      const r = await env.BUCKET.list({ prefix: PREFIX, include: ['customMetadata', 'httpMetadata'], cursor });
      for (const o of r.objects) {
        const md = o.customMetadata || {};
        if (md.ready !== '1' || !o.key.endsWith('.pdf')) continue;
        out.push({ id: o.key.slice(PREFIX.length, -4), title: md.title || '', kind: md.kind || '', ver: md.ver || '', pages: int(md.pages) || null, size: o.size, uploaded_at: int(md.uploaded_at) || Math.floor(o.uploaded.getTime() / 1000) });
      }
      cursor = r.truncated ? r.cursor : undefined;
    } while (cursor);
    out.sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
    return json({ books: out, owner: !!user && !user.staff });
  }
  if (path === '/api/admin/books/file' && (m === 'GET' || m === 'HEAD')) {
    const id = idOf(url.searchParams.get('id'));
    const key = PREFIX + id + '.pdf';
    const h = await env.BUCKET.head(key);
    if (!h || (h.customMetadata || {}).ready !== '1') throw new HttpError(404, '책을 찾을 수 없어요.');
    const title = (h.customMetadata || {}).title || id;
    return serveObject(request, env, key, { type: 'application/pdf', filename: `${title}.pdf`, cache: 'private, no-store', download: url.searchParams.get('dl') === '1' });
  }
  if (path === '/api/admin/books' && m === 'PUT') {
    requireOwner(user);
    const id = idOf(url.searchParams.get('id'));
    const title = str(url.searchParams.get('title'), 120).trim();
    const kind = str(url.searchParams.get('kind'), 20).trim();
    const ver = str(url.searchParams.get('ver') || '', 20).trim();
    const pages = int(url.searchParams.get('pages')) || 0;
    if (!title) throw new HttpError(400, '책 제목을 적어 주세요.');
    if (!KINDS.includes(kind)) throw new HttpError(400, '종류는 본책, 교사용 정답, 워크북, 기타 중 하나예요.');
    const len = int(request.headers.get('Content-Length'));
    if (len && len > MAX) throw new HttpError(413, 'PDF 가 40MB 보다 커요.', 'too_big');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) throw new HttpError(400, '파일이 비어 있어요.');
    if (buf.byteLength > MAX) throw new HttpError(413, 'PDF 가 40MB 보다 커요.', 'too_big');
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(5, buf.byteLength)));
    if (head !== '%PDF-') throw new HttpError(400, 'PDF 파일만 올릴 수 있어요.', 'not_pdf');
    const t = Math.floor(Date.now() / 1000);
    await env.BUCKET.put(PREFIX + id + '.pdf', buf, {
      httpMetadata: { contentType: 'application/pdf' },
      customMetadata: { ready: '1', title, kind, ver, pages: String(pages || ''), uploaded_at: String(t), by: str(user.name || '', 40) },
    });
    return json({ ok: true, book: { id, title, kind, ver, pages: pages || null, size: buf.byteLength, uploaded_at: t } });
  }
  if (path === '/api/admin/books' && m === 'DELETE') {
    requireOwner(user);
    const id = idOf(url.searchParams.get('id'));
    await env.BUCKET.delete(PREFIX + id + '.pdf');
    return json({ ok: true });
  }
  return null;
}
