// 반 수업 진도 (12/19 원장님 '교재 내용을 넣으면 그에 따른 진도 배정이 되도록, 진도는 선생님이 그 수업 시간에 나갈 양이라 선생님이 입력하면'): 표는 migrations/0062
// - 교재: 차례를 한 줄에 단원 하나씩 붙여 넣어요. 단원마다 바뀌지 않는 번호 k 가 붙고, 진도 기록은 이 k 로 단원을 가리켜요.
//   진도 기록이 없는 교재는 차례를 통째로 다시 붙여 넣을 수 있어요. 기록이 하나라도 있으면 단원 순서를 바꾸거나 기록에 쓰인 단원을 지울 수 없고,
//   단원마다 이름과 쪽을 따로 고치거나(units), 맨 뒤에 새 단원을 더하거나(append), 기록에 안 쓰인 단원만 뺄 수 있어요 (GPT #1210 검토 1).
// - 반: 쓰는 교재를 골라 두고, 수업마다 선생님이 '이번 시간에 나간 단원(어디부터 어디까지)'을 넣어요. 다음 수업 예정 진도도 따로 넣을 수 있어요.
//   진도를 저절로 정하지 않아요. 선생님이 넣은 것만 진도예요. 다음 칸에는 지금까지 간 가장 뒤 단원의 다음 단원을 채워 두기만 해요(화면).
//   나간 진도는 오늘(한국 날짜)까지만 넣어요. 앞으로의 날짜는 '다음 예정'으로만 넣어요 (검토 4).
// - 요약은 기록 전체로 계산해요(목록만 200개로 끊어요, 검토 3): 다룬 단원 수(covered, 중간을 건너뛴 단원은 안 셈)와 가장 뒤 위치(far_k)를 따로 보여요.
// - 고치기는 기록 id 로 해요. 날짜를 바꿔 다른 기록과 겹치면 막아요. 새로 넣는데 그날 기록이 이미 있으면 바꿀지 먼저 물어요(replace) (검토 2).
// - 학생 앱: 자기 반 교재마다 다룬 단원, 최근 진도, 다음 예정 진도를 봐요. 선생님 메모도 학생에게 보여요. 넣은 사람은 보내지 않아요.
import { HttpError, json, readJson, str, int, now, safeParse } from './util.js';

const MAX_UNITS = 400;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// 2027-02-30 같은 없는 날을 막아요 (Date 가 3/2 로 넘겨 버려서 되돌려 비교해요)
const validDay = (d) => DAY_RE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 한 줄 → { t, p }. '제목 | 10-23' 이나 '제목 p.10-23', '제목 10~23쪽' 처럼 끝에 쪽을 적을 수 있어요
function parseLine(raw) {
  let line = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!line) return null;
  let p = '';
  const bar = line.lastIndexOf('|');
  if (bar >= 0) {
    p = line.slice(bar + 1).trim();
    line = line.slice(0, bar).trim();
  } else {
    const m = /\s*(?:p\.?\s*|pp\.?\s*)?(\d{1,4})\s*[-~–]\s*(\d{1,4})\s*(?:쪽|p)?$/i.exec(line);
    if (m && m.index > 0) {
      p = `${m[1]}-${m[2]}`;
      line = line.slice(0, m.index).trim();
    }
  }
  if (!line) return null;
  return { t: line.slice(0, 120), p: p.replace(/\s+/g, '').slice(0, 20) };
}
// 차례 글 → 단원 목록 (k 는 start 부터)
export function parseUnits(text, start = 1) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const u = parseLine(raw);
    if (!u) continue;
    out.push({ k: start + out.length, ...u });
    if (out.length > MAX_UNITS) throw new HttpError(400, `단원은 ${MAX_UNITS}개까지 넣을 수 있어요.`, 'too_many');
  }
  return out;
}

// 기록이 있는 교재 고치기: units 는 [{k, t, p}] 를 지금 순서 그대로(빼는 것만 허용), append 는 뒤에 더할 줄들
export function editUsedUnits(cur, sent, appendText, usedKs) {
  const byK = new Map(cur.map((u, i) => [u.k, { ...u, i }]));
  if (!Array.isArray(sent)) throw new HttpError(400, '단원 목록이 올바르지 않아요.');
  const kept = [];
  let lastI = -1;
  for (const s of sent) {
    const k = int(s && s.k);
    const old = byK.get(k);
    if (!old) throw new HttpError(400, '없는 단원이 들어 있어요. 화면을 다시 열어 주세요.', 'bad_unit');
    if (old.i <= lastI) throw new HttpError(409, '진도를 넣은 교재는 단원 순서를 바꿀 수 없어요.', 'reorder');
    lastI = old.i;
    const t = str(s.t, 120).replace(/\s+/g, ' ').trim();
    if (!t) throw new HttpError(400, '단원 이름을 비울 수 없어요.');
    kept.push({ k, t, p: str(s.p, 20).replace(/\s+/g, '') });
  }
  const keptKs = new Set(kept.map((u) => u.k));
  const lost = [...usedKs].filter((k) => !keptKs.has(k));
  if (lost.length) throw new HttpError(409, '진도 기록에 쓰인 단원은 뺄 수 없어요. 이름과 쪽만 고칠 수 있어요.', 'in_use');
  const maxK = cur.reduce((m, u) => Math.max(m, u.k), 0);
  const added = parseUnits(appendText, maxK + 1);
  const units = [...kept, ...added];
  if (!units.length) throw new HttpError(400, '단원이 하나는 있어야 해요.');
  if (units.length > MAX_UNITS) throw new HttpError(400, `단원은 ${MAX_UNITS}개까지 넣을 수 있어요.`, 'too_many');
  return units;
}

const bookRow = (r) => ({ id: r.id, name: r.name, units: safeParse(r.units, []), updated_at: r.updated_at });
const logRow = (r) => ({ id: r.id, book_id: r.book_id, day: r.day, from_k: r.from_k, to_k: r.to_k, pages: r.pages || '', memo: r.memo || '', plan: !!r.plan, by_name: r.by_name || '', at: r.at });
const newer = (a, c) => (a.day === c.day ? c.at - a.at : a.day < c.day ? 1 : -1);

// 교재마다 요약 (기록 전체로): covered 다룬 단원 수, far_k 가장 뒤로 간 단원, last 최근 진도(오늘까지), next 오늘 이후 첫 예정, recent 최근 5개
export function summarize(books, logs, today) {
  return Object.fromEntries(books.map((b) => {
    const pos = new Map(b.units.map((u, i) => [u.k, i]));
    const mine = logs.filter((l) => l.book_id === b.id && pos.has(l.from_k) && pos.has(l.to_k));
    const done = mine.filter((l) => !l.plan && l.day <= today).sort(newer);
    const covered = new Set();
    let far = -1;
    for (const l of done) {
      const a = pos.get(l.from_k);
      const z = pos.get(l.to_k);
      for (let i = a; i <= z; i++) covered.add(i);
      far = Math.max(far, z);
    }
    const next = mine.filter((l) => l.plan && l.day >= today).sort((a, c) => (a.day < c.day ? -1 : a.day > c.day ? 1 : 0))[0] || null;
    return [b.id, { covered: covered.size, far_k: far >= 0 ? b.units[far].k : 0, next_k: far + 1 < b.units.length ? b.units[far + 1].k : 0, last: done[0] || null, next, recent: done.slice(0, 5) }];
  }));
}

async function classBooks(env, cid) {
  const r = await env.DB.prepare('SELECT b.id, b.name, b.units, b.updated_at FROM pg_class_books c JOIN pg_books b ON b.id = c.book_id WHERE c.class_id = ? ORDER BY c.pos, c.added_at').bind(cid).all();
  return r.results.map(bookRow);
}
// 반의 기록 전체 (요약용, 이름 없이)
async function allLogs(env, cid) {
  const r = await env.DB.prepare('SELECT id, book_id, day, from_k, to_k, pages, memo, plan, at FROM pg_logs WHERE class_id = ?').bind(cid).all();
  return r.results.map(logRow).map(({ by_name, ...x }) => x);
}
async function usedKs(env, bookId) {
  const r = await env.DB.prepare('SELECT DISTINCT from_k, to_k FROM pg_logs WHERE book_id = ?').bind(bookId).all();
  return r.results;
}

export async function handleProgressAdmin(request, env, path, user) {
  if (!path.startsWith('/api/admin/progress')) return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  // 교재 목록 (모든 반이 같이 써요). used.n 은 진도 기록 수
  if (path === '/api/admin/progress/books' && m === 'GET') {
    const [bs, used] = await env.DB.batch([
      env.DB.prepare('SELECT id, name, units, updated_at FROM pg_books ORDER BY name'),
      env.DB.prepare('SELECT book_id, COUNT(*) AS n FROM pg_logs GROUP BY book_id'),
    ]);
    const u = Object.fromEntries(used.results.map((r) => [r.book_id, { n: r.n }]));
    return json({ books: bs.results.map((r) => ({ ...bookRow(r), used: u[r.id] || { n: 0 } })) });
  }
  // 교재 넣기: { name, text }
  if (path === '/api/admin/progress/books' && m === 'POST') {
    const b = await readJson(request);
    const name = str(b.name, 80).trim();
    if (!name) throw new HttpError(400, '교재 이름을 적어 주세요.');
    const units = parseUnits(b.text);
    if (!units.length) throw new HttpError(400, '차례를 한 줄에 단원 하나씩 넣어 주세요.');
    const dup = await env.DB.prepare('SELECT id FROM pg_books WHERE name = ?').bind(name).first();
    if (dup) throw new HttpError(409, '같은 이름의 교재가 이미 있어요.', 'dup');
    const t = now();
    const r = await env.DB.prepare('INSERT INTO pg_books (name, units, by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(name, JSON.stringify(units), user.id, t, t).run();
    return json({ ok: true, id: r.meta.last_row_id, units: units.length });
  }
  // 교재 고치기: 기록이 없으면 { name, text } 로 통째로, 있으면 { name, units, append } 로 (위 설명)
  if ((mm = path.match(/^\/api\/admin\/progress\/books\/(\d+)$/)) && m === 'PUT') {
    const id = int(mm[1]);
    const cur = await env.DB.prepare('SELECT id, units FROM pg_books WHERE id = ?').bind(id).first();
    if (!cur) throw new HttpError(404, '교재를 찾을 수 없어요.');
    const b = await readJson(request);
    const name = str(b.name, 80).trim();
    if (!name) throw new HttpError(400, '교재 이름을 적어 주세요.');
    const used = await usedKs(env, id);
    let units;
    if (!used.length) {
      units = b.units ? editUsedUnits(safeParse(cur.units, []), b.units, b.append, new Set()) : parseUnits(b.text);
      if (!units.length) throw new HttpError(400, '차례를 한 줄에 단원 하나씩 넣어 주세요.');
    } else {
      if (!b.units) throw new HttpError(409, '진도를 넣은 교재는 단원마다 이름과 쪽을 고치거나 뒤에 단원을 더해 주세요.', 'in_use');
      const old = safeParse(cur.units, []);
      const pos = new Map(old.map((u, i) => [u.k, i]));
      const ks = new Set();
      // 기록의 범위 안에 든 단원 모두 (처음과 끝만이 아니라 사이 단원도)
      for (const r of used) for (let i = pos.get(r.from_k) ?? 0; i <= (pos.get(r.to_k) ?? -1); i++) ks.add(old[i].k);
      units = editUsedUnits(old, b.units, b.append, ks);
    }
    const dup = await env.DB.prepare('SELECT id FROM pg_books WHERE name = ? AND id <> ?').bind(name, id).first();
    if (dup) throw new HttpError(409, '같은 이름의 교재가 이미 있어요.', 'dup');
    await env.DB.prepare('UPDATE pg_books SET name = ?, units = ?, updated_at = ? WHERE id = ?').bind(name, JSON.stringify(units), now(), id).run();
    return json({ ok: true, units: units.length });
  }
  // 교재 지우기: 진도 기록이 있으면 지우지 않아요 (반에서 빼기만)
  if ((mm = path.match(/^\/api\/admin\/progress\/books\/(\d+)$/)) && m === 'DELETE') {
    const id = int(mm[1]);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM pg_logs WHERE book_id = ?').bind(id).first();
    if (n && n.n) throw new HttpError(409, `이 교재로 넣은 진도가 ${n.n}개 있어서 지우지 않아요. 반에서 빼기만 해 주세요.`, 'in_use');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM pg_class_books WHERE book_id = ?').bind(id),
      env.DB.prepare('DELETE FROM pg_books WHERE id = ?').bind(id),
    ]);
    return json({ ok: true });
  }

  // 반 진도: 쓰는 교재, 기록 목록(최근 200개), 교재마다 요약(기록 전체)
  if ((mm = path.match(/^\/api\/admin\/progress\/class\/(\d+)$/)) && m === 'GET') {
    const cid = int(mm[1]);
    const cls = await env.DB.prepare('SELECT id, name FROM classes WHERE id = ?').bind(cid).first();
    if (!cls) throw new HttpError(404, '반을 찾을 수 없어요.');
    const books = await classBooks(env, cid);
    const [lr, all] = await Promise.all([
      env.DB.prepare('SELECT l.*, u.name AS by_name FROM pg_logs l LEFT JOIN users u ON u.id = l.by_id WHERE l.class_id = ? ORDER BY l.day DESC, l.plan ASC, l.at DESC LIMIT 200').bind(cid).all(),
      allLogs(env, cid),
    ]);
    const today = validDay(url.searchParams.get('today') || '') ? url.searchParams.get('today') : todayKst();
    return json({ books, logs: lr.results.map(logRow), total: all.length, sum: summarize(books, all, today), today });
  }
  // 반에 교재 더하기, 빼기: { book_id }
  if ((mm = path.match(/^\/api\/admin\/progress\/class\/(\d+)\/books$/)) && (m === 'POST' || m === 'DELETE')) {
    const cid = int(mm[1]);
    const b = await readJson(request);
    const bid = int(b.book_id);
    const [cls, bk] = await env.DB.batch([
      env.DB.prepare('SELECT id FROM classes WHERE id = ?').bind(cid),
      env.DB.prepare('SELECT id FROM pg_books WHERE id = ?').bind(bid),
    ]);
    if (!cls.results[0]) throw new HttpError(404, '반을 찾을 수 없어요.');
    if (!bk.results[0]) throw new HttpError(404, '교재를 찾을 수 없어요.');
    if (m === 'DELETE') {
      // 기록은 지우지 않아요. 다시 더하면 그대로 보여요
      await env.DB.prepare('DELETE FROM pg_class_books WHERE class_id = ? AND book_id = ?').bind(cid, bid).run();
      return json({ ok: true });
    }
    const pos = await env.DB.prepare('SELECT COALESCE(MAX(pos), 0) + 1 AS p FROM pg_class_books WHERE class_id = ?').bind(cid).first();
    await env.DB.prepare('INSERT OR IGNORE INTO pg_class_books (class_id, book_id, pos, added_at) VALUES (?, ?, ?, ?)').bind(cid, bid, pos ? pos.p : 1, now()).run();
    return json({ ok: true });
  }
  // 진도 넣기, 고치기: { id?, book_id, day, from_k, to_k, pages, memo, plan, replace? }
  // - id 가 있으면 그 기록을 고쳐요. 바꾼 날짜·종류에 다른 기록이 있으면 막아요(409 taken).
  // - id 가 없는데 같은 반·교재·날짜·종류 기록이 있으면 replace 일 때만 바꿔요(409 exists).
  // - 나간 진도는 오늘까지만. 나간 진도를 넣으면 그날의 예정은 지워요 (예정이 실제가 됐으니).
  if ((mm = path.match(/^\/api\/admin\/progress\/class\/(\d+)\/log$/)) && m === 'PUT') {
    const cid = int(mm[1]);
    const b = await readJson(request);
    const bid = int(b.book_id);
    const day = String(b.day || '');
    if (!validDay(day)) throw new HttpError(400, '날짜가 올바르지 않아요.');
    const plan = b.plan ? 1 : 0;
    if (!plan && day > todayKst()) throw new HttpError(400, '앞으로의 날짜는 \'다음 예정\'으로 넣어 주세요. 나간 진도는 오늘까지만 넣어요.', 'future');
    const link = await env.DB.prepare('SELECT b.units FROM pg_class_books c JOIN pg_books b ON b.id = c.book_id WHERE c.class_id = ? AND c.book_id = ?').bind(cid, bid).first();
    if (!link) throw new HttpError(400, '이 반에서 쓰는 교재가 아니에요. 먼저 반에 교재를 더해 주세요.', 'not_linked');
    const units = safeParse(link.units, []);
    const pos = new Map(units.map((u, i) => [u.k, i]));
    const from = int(b.from_k);
    const to = int(b.to_k);
    if (!pos.has(from) || !pos.has(to) || pos.get(to) < pos.get(from)) throw new HttpError(400, '단원을 차례에서 골라 주세요. 시작이 끝보다 앞서야 해요.', 'bad_range');
    const pages = str(b.pages, 40);
    const memo = str(b.memo, 300);
    const t = now();
    const id = int(b.id);
    const same = await env.DB.prepare('SELECT id FROM pg_logs WHERE class_id = ? AND book_id = ? AND day = ? AND plan = ?').bind(cid, bid, day, plan).first();
    const stmts = [];
    if (id) {
      const own = await env.DB.prepare('SELECT id FROM pg_logs WHERE id = ? AND class_id = ?').bind(id, cid).first();
      if (!own) throw new HttpError(404, '고칠 기록을 찾을 수 없어요. 화면을 다시 열어 주세요.');
      if (same && same.id !== id) throw new HttpError(409, '그 날짜에 같은 교재 기록이 이미 있어요. 그 기록을 고치거나 지운 뒤 바꿔 주세요.', 'taken');
      stmts.push(env.DB.prepare('UPDATE pg_logs SET book_id = ?, day = ?, from_k = ?, to_k = ?, pages = ?, memo = ?, plan = ?, by_id = ?, at = ? WHERE id = ? AND class_id = ?').bind(bid, day, from, to, pages, memo, plan, user.id, t, id, cid));
    } else {
      if (same && !b.replace) throw new HttpError(409, '그 날짜에 이 교재 기록이 이미 있어요. 바꿀까요?', 'exists');
      if (same) stmts.push(env.DB.prepare('UPDATE pg_logs SET from_k = ?, to_k = ?, pages = ?, memo = ?, by_id = ?, at = ? WHERE id = ?').bind(from, to, pages, memo, user.id, t, same.id));
      else stmts.push(env.DB.prepare('INSERT INTO pg_logs (class_id, book_id, day, from_k, to_k, pages, memo, plan, by_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(cid, bid, day, from, to, pages, memo, plan, user.id, t));
    }
    if (!plan) stmts.push(env.DB.prepare('DELETE FROM pg_logs WHERE class_id = ? AND book_id = ? AND day = ? AND plan = 1').bind(cid, bid, day));
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/api\/admin\/progress\/class\/(\d+)\/log\/(\d+)$/)) && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM pg_logs WHERE id = ? AND class_id = ?').bind(int(mm[2]), int(mm[1])).run();
    return json({ ok: true });
  }
  return null;
}

// 학생 앱: 자기 반 교재마다 다룬 단원, 최근 진도 5개, 다음 예정 (기록 전체로 계산)
export async function handleProgressStudent(request, env, path, user) {
  if (path !== '/api/student/progress' || request.method !== 'GET') return null;
  const me = await env.DB.prepare('SELECT class_id FROM users WHERE id = ?').bind(user.id).first();
  const cid = me && me.class_id;
  if (!cid) return json({ books: [] });
  const books = await classBooks(env, cid);
  if (!books.length) return json({ books: [] });
  const today = todayKst();
  const sum = summarize(books, await allLogs(env, cid), today);
  return json({ today, books: books.map((b) => ({ id: b.id, name: b.name, units: b.units, ...sum[b.id] })) });
}
