// 끊어 읽기 연습 (0031, 11/11): 강의를 다 본 뒤 그 지문의 문장을 끊어 읽기 덩어리로 나눠 덩어리마다 뜻을 맞춰요.
// - 왜: 끊어 읽기(직독직해)는 강의에서 보여 주기만 하고 학생이 직접 해 보는 곳은 종이 해석 시험지뿐이었어요.
//   덩어리와 뜻은 강의 대본(script.sentences[].chunks)에 이미 있어서 따로 만들 것이 없어요 (엔진 1.6.0부터)
// - 어떻게: 문장마다 영어 덩어리 옆에 우리말 뜻 조각을 골라 놓아요. 채점은 화면이 하고(바로 알려 주려고), 끝나면 문장마다 잘못 놓은 횟수만 보내요
// - 기록 chunk_read: 학생과 강의마다 한 줄. rows = {문장 번호: [처음 풀 때 잘못 놓은 횟수, 가장 적게 잘못 놓은 횟수, 푼 횟수]}
//   first_clean(처음 풀 때 한 번에 맞힌 문장 수)은 찍어서 올릴 수 없는 수예요. clean 은 연습해서 익힌 것까지 센 수
// - 숙제는 아니에요: 강의 화면의 '끊어 읽기 연습' 칸과 학생 홈의 복습 칸에 떠요. 원장님이 설정에서 끌 수 있어요 (chunk_read)
import { HttpError, json, readJson, int, now, safeParse, getSettings } from './util.js';

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const MAX_MISS = 99;
const MAX_MS = 30 * 60 * 1000;

// 연습에 쓸 문장은 같은 번호의 첫 유효 문장만 남겨요.
function* eligibleChunkSentences(script) {
  const decoded = typeof script === 'string' ? safeParse(script, null) : script;
  const list = decoded && Array.isArray(decoded.sentences) ? decoded.sentences : [];
  const seen = new Set();
  for (const [i, sentence] of list.entries()) {
    if (!sentence || typeof sentence !== 'object' || !Array.isArray(sentence.chunks)) continue;
    const parts = [];
    let blocked = false;
    for (const part of sentence.chunks) {
      if (!part || typeof part !== 'object') continue;
      if (part.fill) { blocked = true; break; }
      if (!String(part.en || '').trim()) continue;
      if (!String(part.ko || '').trim()) { blocked = true; break; }
      parts.push(part);
    }
    if (blocked || parts.length < 2) continue;
    const n = Number(sentence.n) || i + 1;
    if (seen.has(n)) continue;
    seen.add(n);
    yield { n, sentence, parts };
  }
}

export function chunkSents(script) {
  return Array.from(eligibleChunkSentences(script), ({ n, sentence, parts }) => ({
    n,
    en: clean(sentence.en),
    ko: clean(sentence.ko),
    chunks: parts.map((part) => ({ en: clean(part.en), ko: clean(part.ko) })),
  }));
}

// 문장 수만 채울 때는 학생에게 보낼 영어·뜻 문장과 덩어리 배열을 따로 만들지 않아요.
export function chunkCount(script) {
  try {
    let count = 0;
    for (const sentence of eligibleChunkSentences(script)) count++;
    return count;
  } catch {
    return 0;
  }
}

// 대본의 판서·자막은 가져오지 않고 문장 번호와 덩어리만 읽어요. 실제 연습과 같은 JS로 세요.
const CHUNK_SENTENCES_SQL = `CASE WHEN json_valid(script) THEN CASE WHEN json_type(script, '$.sentences') = 'array' THEN (
  SELECT json_group_array(json(CASE WHEN s.type = 'object' THEN
    json_object('n', s.value -> '$.n', 'chunks', s.value -> '$.chunks')
    ELSE 'null' END))
  FROM json_each(script, '$.sentences') s
) END END`;

// 긴 대본이 여럿 있으면 강의 개수만 제한해도 한 요청에서 읽을 문장이 많아요.
// 첫 강의는 크기와 관계없이 세고, 다음 강의는 이번에 읽은 번호·덩어리의 길이 안에서 세어요.
const CHUNK_RECOUNT_CHARACTERS = 60_000;

// 만료된 캐시는 한 요청에 몇 건씩만 세어, 강의 대본을 바꿀 때까지 재사용해요.
export async function fillChunkCounts(env, lectures, limit = 3) {
  const todo = lectures.filter((l) => l.chunk_n == null && l.has_script).slice(0, limit);
  if (!todo.length) return;
  const marks = todo.map(() => '?').join(',');
  const ids = todo.map((l) => l.id);
  const pending = await env.DB.prepare(
    `SELECT id, ${CHUNK_SENTENCES_SQL} AS sentences FROM lectures
     WHERE id IN (${marks}) AND chunk_n IS NULL AND script IS NOT NULL`,
  ).bind(...ids).all();
  // 대본 저장은 새 문장 수를 같이 기록해요. 읽는 중 새 대본을 저장했다면 그 수를 덮지 않아요.
  const pendingById = new Map(pending.results.map((l) => [l.id, l]));
  const writes = [];
  let characters = 0;
  for (const id of ids) {
    const l = pendingById.get(id);
    if (!l) continue;
    const length = l.sentences?.length || 0;
    if (characters && characters + length > CHUNK_RECOUNT_CHARACTERS) break;
    characters += length;
    const count = chunkCount({ sentences: safeParse(l.sentences, null) });
    writes.push(env.DB.prepare(
      'UPDATE lectures SET chunk_n = ? WHERE id = ? AND chunk_n IS NULL AND script IS NOT NULL',
    ).bind(count, id));
  }
  const results = await env.DB.batch([
    ...writes,
    env.DB.prepare(`SELECT id, chunk_n FROM lectures WHERE id IN (${marks})`).bind(...ids),
  ]);
  const counts = new Map(results.at(-1).results.map((r) => [r.id, r.chunk_n]));
  for (const l of todo) l.chunk_n = counts.get(l.id) ?? null;
}

const readRows = (v) => {
  const o = safeParse(v, {});
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
};

// 지금 대본의 문장으로 다시 센 기록 (대본을 새로 만들어 문장 번호가 바뀌었으면 없는 번호는 빼요)
export function chunkStat(row, sents) {
  if (!row) return null;
  const rows = readRows(row.rows);
  const mine = sents.filter((s) => Array.isArray(rows[s.n]));
  return {
    runs: row.runs || 0,
    total: mine.length,
    first_clean: mine.filter((s) => rows[s.n][0] === 0).length,
    clean: mine.filter((s) => rows[s.n][1] === 0).length,
    // 한 번에 맞혀 본 문장 번호 (나머지가 '못 맞힌 문장만 다시'에 나와요)
    done: mine.filter((s) => rows[s.n][1] === 0).map((s) => s.n),
    at: row.updated_at,
  };
}

export const chunkRecentlyCompleted = (at, t) => !!at && t - at < 30 * 86400;

// 끊어 읽기 연습을 아직 안 한 강의 (다 본 지 30일 안, 문장이 3개 이상인 강의). 최근에 다 본 것부터
// lectures: [{id, title, source, chunk_n, completed_at}], done: 이미 연습한 강의 번호 Set
export function chunkWaiting(lectures, done, t) {
  return lectures
    .filter((l) => l.chunk_n >= 3 && chunkRecentlyCompleted(l.completed_at, t) && !done.has(l.id))
    .sort((a, b) => b.completed_at - a.completed_at)
    .map((l) => ({ id: l.id, title: l.title, source: l.source || '', n: l.chunk_n }));
}

// 학생 홈: 끊어 읽기 연습을 아직 안 한 강의
export async function chunkTodo(env, me, lectures, t, on = true) {
  if (!on || !me || !me.id || !chunkWaiting(lectures, new Set(), t).length) return [];
  const { results } = await env.DB.prepare('SELECT lecture_id FROM chunk_read WHERE user_id = ? AND runs > 0').bind(me.id).all();
  return chunkWaiting(lectures, new Set(results.map((r) => r.lecture_id)), t);
}

// 강의 화면의 '끊어 읽기 연습' 칸. 지금 강의 하나의 문장 수와 최근 연습 기록을 읽어요.
export async function chunkInfo(env, l, uid, on = true) {
  if (!on) return null;
  await fillChunkCounts(env, [l]);
  const n = l.chunk_n;
  if (!n) return null;
  const row = await env.DB.prepare('SELECT runs, total, first_clean, clean, cz_runs, cz_total, cz_first, cz_clean, ord_runs, ord_total, ord_first, ord_clean, updated_at FROM chunk_read WHERE user_id = ? AND lecture_id = ?').bind(uid, l.id).first();
  return {
    n,
    stat: row && row.runs ? { runs: row.runs, total: row.total, first_clean: row.first_clean, clean: row.clean, at: row.updated_at } : null,
    // 빈칸 쓰기 (0033)
    cz: row && row.cz_runs ? { runs: row.cz_runs, total: row.cz_total, first_clean: row.cz_first, clean: row.cz_clean } : null,
    // 영작 배열 (0034)
    ord: row && row.ord_runs ? { runs: row.ord_runs, total: row.ord_total, first_clean: row.ord_first, clean: row.ord_clean } : null,
  };
}

// 빈칸 쓰기 기록을 뜻 맞추기 기록과 같은 모양으로 (chunkStat 에 그대로 넣으려고)
const czOf = (row, p = 'cz') => (row && row[`${p}_runs`] ? { runs: row[`${p}_runs`], rows: row[`${p}_rows`], updated_at: row.updated_at } : null);

// 학생: GET 연습할 문장, POST {rows: [{n, miss, ms}], submission?} 이번에 푼 문장들의 결과
// (호출하는 쪽에서 이 학생이 볼 수 있는 강의인지 확인해요. target: 선생님의 학생 화면 보기면 그 학생)
export async function handleChunksStudent(request, env, id, user, target) {
  const m = request.method;
  const me = target || user;
  const preview = user.role === 'admin';
  const s = await getSettings(env);
  if (!s.chunk_read) throw new HttpError(404, '끊어 읽기 연습을 쓰지 않는 학원이에요.', 'off');
  const l = await env.DB.prepare('SELECT id, title, source, script FROM lectures WHERE id = ?').bind(id).first();
  const sents = chunkSents(l && l.script);
  if (!sents.length) throw new HttpError(404, '이 강의에는 끊어 읽기 연습이 없어요.', 'no_chunks');
  if (!preview) {
    const p = await env.DB.prepare('SELECT completed_at FROM progress WHERE user_id = ? AND lecture_id = ?').bind(me.id, id).first();
    if (!p || !p.completed_at) throw new HttpError(403, '강의를 다 본 뒤에 할 수 있어요.', 'not_done');
  }
  const read = () => env.DB.prepare('SELECT * FROM chunk_read WHERE user_id = ? AND lecture_id = ?').bind(me.id, id).first();
  let row = await read();
  if (m === 'GET') {
    return json({ lecture: { id: l.id, title: l.title, source: l.source || '' }, sents, stat: chunkStat(row, sents), cz: chunkStat(czOf(row), sents), ord: chunkStat(czOf(row, 'ord'), sents), preview });
  }
  if (m === 'POST') {
    const b = await readJson(request);
    // mode 'cz': 빈칸 쓰기 (0033), 'ord': 영작 배열 (0034). 없으면 뜻 맞추기
    const prefix = b.mode === 'ord' ? 'ord_' : b.mode === 'cz' ? 'cz_' : '';
    const runsColumn = `${prefix}runs`;
    const rowsColumn = `${prefix}rows`;
    const firstColumn = prefix ? `${prefix}first` : 'first_clean';
    const submission = b.submission;
    if (submission !== undefined && (typeof submission !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(submission))) {
      throw new HttpError(400, '이번 연습의 저장 번호를 확인할 수 없어요.');
    }
    const receiptKey = [me.id, id, prefix, submission];
    const known = new Set(sents.map((x) => x.n));
    const got = new Map();
    for (const r of Array.isArray(b.rows) ? b.rows.slice(0, 200) : []) {
      const n = int(r && r.n);
      if (!known.has(n) || got.has(n)) continue;
      got.set(n, { miss: Math.min(MAX_MISS, Math.max(0, int(r.miss, 0))), ms: Math.min(MAX_MS, Math.max(0, int(r.ms, 0))) });
    }
    if (!got.size) throw new HttpError(400, '푼 문장이 없어요.');
    const results = [...got.values()];
    const ms = results.reduce((sum, r) => sum + r.ms, 0);
    const current = { total: got.size, clean: results.filter((r) => r.miss === 0).length };
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) row = await read();
      if (submission && !preview) {
        const receipt = await env.DB.prepare('SELECT 1 FROM chunk_receipts WHERE user_id = ? AND lecture_id = ? AND mode = ? AND submission = ?')
          .bind(...receiptKey).first();
        if (receipt) {
          const savedRow = await read();
          return json({ ok: true, preview, stat: chunkStat(prefix ? czOf(savedRow, prefix.slice(0, -1)) : savedRow, sents), now: current });
        }
      }
      const runs = row?.[runsColumn] ?? 0;
      const rows = readRows(row?.[rowsColumn]);
      for (const [n, r] of got) {
        const old = Array.isArray(rows[n]) ? rows[n] : null;
        rows[n] = old ? [old[0], Math.min(old[1], r.miss), (old[2] || 1) + 1] : [r.miss, r.miss, 1];
      }
      // 지금 대본에 없는 문장 번호는 버려요.
      for (const k of Object.keys(rows)) if (!known.has(Number(k))) delete rows[k];
      const next = { runs: runs + 1, rows: JSON.stringify(rows), updated_at: now() };
      const stat = chunkStat(next, sents);
      if (preview) return json({ ok: true, preview, stat, now: current });
      // 같은 종류를 다른 화면에서 먼저 내면 최신 기록을 읽어 다시 합쳐요.
      // 시간은 종류 사이에 공유하므로 저장할 때 이번에 쓴 시간만 더해요.
      // 칸 이름은 위에 정한 접두어로만 만들어요.
      // 그날 기록 (0048, GPT #764·#773)과 접수 확인 (0049, GPT #775): 연습 저장 → 접수 → 그날 기록을 한 배치(한 트랜잭션)로 넣어요.
      // 접수와 그날 기록은 바로 앞 SQL이 한 줄을 바꾼 경우(changes() = 1)에만 써요. 셋이 함께 들어가거나 함께 안 들어가요
      const fresh = [...got.keys()].filter((n) => !Array.isArray(readRows(row?.[rowsColumn])[n]));
      const first = fresh.filter((n) => got.get(n).miss === 0).length;
      const t = next.updated_at;
      const receiptGuard = submission ? 'WHERE NOT EXISTS (SELECT 1 FROM chunk_receipts WHERE user_id = ? AND lecture_id = ? AND mode = ? AND submission = ?)' : 'WHERE 1';
      const values = [me.id, id, stat.total, stat.first_clean, stat.clean, ms, next.rows, next.updated_at, next.updated_at];
      if (submission) values.push(...receiptKey);
      const practice = env.DB.prepare(
        `INSERT INTO chunk_read (user_id, lecture_id, ${runsColumn}, ${prefix}total, ${firstColumn}, ${prefix}clean, ms, ${rowsColumn}, created_at, updated_at)
         SELECT ?, ?, 1, ?, ?, ?, ?, ?, ?, ? ${receiptGuard}
         ON CONFLICT(user_id, lecture_id) DO UPDATE SET ${runsColumn} = chunk_read.${runsColumn} + 1,
         ${prefix}total = excluded.${prefix}total, ${firstColumn} = excluded.${firstColumn}, ${prefix}clean = excluded.${prefix}clean,
         ms = MIN(2000000000, chunk_read.ms + excluded.ms), ${rowsColumn} = excluded.${rowsColumn}, updated_at = excluded.updated_at
         WHERE chunk_read.${runsColumn} = ?`,
      ).bind(...values, runs);
      const days = env.DB.prepare(
        `INSERT INTO chunk_days (user_id, lecture_id, day, kind, n, fresh, first, at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1
         ON CONFLICT(user_id, lecture_id, day, kind) DO UPDATE SET n = chunk_days.n + excluded.n, fresh = chunk_days.fresh + excluded.fresh,
         first = chunk_days.first + excluded.first, at = MAX(chunk_days.at, excluded.at)`,
      ).bind(me.id, id, Math.floor((t + 9 * 3600) / 86400), prefix.replace('_', ''), got.size, fresh.length, first, t);
      const [saved] = await env.DB.batch(submission
        ? [practice, env.DB.prepare('INSERT INTO chunk_receipts (user_id, lecture_id, mode, submission, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1').bind(...receiptKey, next.updated_at), days]
        : [practice, days]);
      if (saved.meta.changes) return json({ ok: true, preview, stat, now: current });
    }
    throw new HttpError(409, '다른 화면에서 이 연습을 저장하고 있어요. 잠시 뒤 다시 저장해 주세요.', 'chunk_save_conflict');
  }
  return null;
}

// 선생님: 이 강의의 끊어 읽기 연습을 한 학생들과, 문장마다 처음에 한 번에 못 맞힌 학생 수 (어느 문장이 어려운지)
// script: 이미 읽어 둔 대본(객체)을 주면 다시 읽지 않아요
export async function chunkLecture(env, id, script) {
  const sents = chunkSents(script);
  if (!sents.length) return null;
  const { results } = await env.DB.prepare(
    `SELECT cr.user_id, cr.runs, cr.rows, cr.cz_runs, cr.cz_rows, cr.ord_runs, cr.ord_rows, cr.ms, cr.updated_at, u.name, c.name AS class_name FROM chunk_read cr JOIN users u ON u.id = cr.user_id
       LEFT JOIN classes c ON c.id = u.class_id WHERE cr.lecture_id = ? AND u.role = 'student' AND u.active = 1 ORDER BY c.name, u.name`,
  )
    .bind(id)
    .all();
  const hard = new Map(sents.map((s) => [s.n, { n: s.n, en: s.en, tried: 0, missed: 0 }]));
  const students = [];
  for (const r of results) {
    const st = chunkStat(r, sents);
    const cz = chunkStat(czOf(r), sents);
    const od = chunkStat(czOf(r, 'ord'), sents);
    if ((!st || !st.total) && (!cz || !cz.total) && (!od || !od.total)) continue;
    const rows = readRows(r.rows);
    for (const s of sents) {
      if (!Array.isArray(rows[s.n])) continue;
      const h = hard.get(s.n);
      h.tried++;
      if (rows[s.n][0] > 0) h.missed++;
    }
    students.push({ id: r.user_id, name: r.name, class_name: r.class_name || '', runs: st.runs, total: st.total, first_clean: st.first_clean, clean: st.clean, ms: r.ms || 0, at: r.updated_at,
      // 빈칸 쓰기 (0033): 처음에 다 맞힌 문장 수와 지금까지
      ...(cz && cz.total ? { cz: { runs: cz.runs, total: cz.total, first_clean: cz.first_clean, clean: cz.clean } } : {}),
      ...(od && od.total ? { ord: { runs: od.runs, total: od.total, first_clean: od.first_clean, clean: od.clean } } : {}) });
  }
  return { n: sents.length, students, sents: [...hard.values()] };
}
