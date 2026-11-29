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

// 연습에 쓸 문장: 덩어리가 둘 이상이고 덩어리마다 뜻이 있는 문장 [{n, en, ko, chunks: [{en, ko}]}]
export function chunkSents(script) {
  const sc = typeof script === 'string' ? safeParse(script, null) : script;
  const list = sc && Array.isArray(sc.sentences) ? sc.sentences : [];
  const out = [];
  const seen = new Set();
  list.forEach((x, i) => {
    if (!x || typeof x !== 'object' || !Array.isArray(x.chunks)) return;
    const chunks = x.chunks.filter((c) => c && typeof c === 'object' && clean(c.en)).map((c) => ({ en: clean(c.en), ko: clean(c.ko) }));
    if (chunks.length < 2 || chunks.some((c) => !c.ko)) return;
    const n = Number(x.n) || i + 1;
    if (seen.has(n)) return;
    seen.add(n);
    out.push({ n, en: clean(x.en), ko: clean(x.ko), chunks });
  });
  return out;
}

// 대본을 저장할 때 lectures.chunk_n 에 넣을 수 (대본을 읽지 못하면 0)
export const chunkCount = (script) => {
  try {
    return chunkSents(script).length;
  } catch {
    return 0;
  }
};

// 연습할 수 있는 문장 수를 데이터베이스 안에서 세는 식 (덩어리가 둘 이상인 문장). 대본을 사이트로 가져와 읽지 않아요:
// 무료 요금제는 요청 하나에 계산 시간이 10ms 라서, 큰 대본 여러 개를 사이트가 읽으면 학생 홈이 멈출 수 있어요.
// CASE 로 문장이 객체일 때만 덩어리를 봐요 (객체가 아닌 것에 json 함수를 쓰면 오류가 나요)
const COUNT_SQL = `(SELECT COUNT(*) FROM json_each(lectures.script, '$.sentences') je WHERE CASE WHEN je.type = 'object' THEN json_array_length(je.value, '$.chunks') ELSE 0 END >= 2)`;

// 아직 세지 않은 강의(chunk_n 이 NULL)를 세어 채워요. lectures: 학생 홈의 강의 목록 (세면 그 자리에서 chunk_n 을 고쳐 놓아요)
// 표를 바꿀 때 한꺼번에 세지 않고 이렇게 나눠 세요 (migrations/0031 의 설명)
export async function fillChunkCounts(env, lectures, limit = 20) {
  const todo = lectures.filter((l) => l.chunk_n === null && l.has_script).slice(0, limit);
  if (!todo.length) return;
  const marks = todo.map(() => '?').join(',');
  const ids = todo.map((l) => l.id);
  const [, got] = await env.DB.batch([
    env.DB.prepare(`UPDATE lectures SET chunk_n = ${COUNT_SQL} WHERE id IN (${marks}) AND chunk_n IS NULL AND script IS NOT NULL AND json_valid(script)`).bind(...ids),
    env.DB.prepare(`SELECT id, chunk_n FROM lectures WHERE id IN (${marks})`).bind(...ids),
  ]);
  const n = new Map(got.results.map((r) => [r.id, r.chunk_n]));
  for (const l of todo) l.chunk_n = n.get(l.id) ?? null;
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

// 끊어 읽기 연습을 아직 안 한 강의 (다 본 지 30일 안, 문장이 셋 넘는 강의). 최근에 다 본 것부터
// lectures: [{id, title, source, chunk_n, completed_at}], done: 이미 연습한 강의 번호 Set
export function chunkWaiting(lectures, done, t) {
  return lectures
    .filter((l) => l.chunk_n >= 3 && l.completed_at && t - l.completed_at < 30 * 86400 && !done.has(l.id))
    .sort((a, b) => b.completed_at - a.completed_at)
    .map((l) => ({ id: l.id, title: l.title, source: l.source || '', n: l.chunk_n }));
}

// 학생 홈: 끊어 읽기 연습을 아직 안 한 강의
export async function chunkTodo(env, me, lectures, t, on = true) {
  if (!on || !me || !me.id || !chunkWaiting(lectures, new Set(), t).length) return [];
  const { results } = await env.DB.prepare('SELECT lecture_id FROM chunk_read WHERE user_id = ? AND runs > 0').bind(me.id).all();
  return chunkWaiting(lectures, new Set(results.map((r) => r.lecture_id)), t);
}

// 강의 화면의 '끊어 읽기 연습' 칸: {n, stat} (연습이 없거나 꺼져 있으면 null). l: {id, chunk_n}
// 대본을 읽지 않아요 (위 COUNT_SQL 의 설명). stat 은 마지막으로 연습했을 때 적어 둔 수를 그대로 써요
export async function chunkInfo(env, l, uid, on = true) {
  if (!on || l.chunk_n === 0) return null;
  let n = l.chunk_n;
  if (n === null || n === undefined) {
    // 아직 세지 않은 강의: 지금 세어 둬요
    const [, got] = await env.DB.batch([
      env.DB.prepare(`UPDATE lectures SET chunk_n = ${COUNT_SQL} WHERE id = ? AND chunk_n IS NULL AND script IS NOT NULL AND json_valid(script)`).bind(l.id),
      env.DB.prepare('SELECT chunk_n FROM lectures WHERE id = ?').bind(l.id),
    ]);
    n = got.results[0] ? got.results[0].chunk_n : null;
  }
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

// 학생: GET 연습할 문장, POST {rows: [{n, miss, ms}]} 이번에 푼 문장들의 결과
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
  const row = await env.DB.prepare('SELECT * FROM chunk_read WHERE user_id = ? AND lecture_id = ?').bind(me.id, id).first();
  if (m === 'GET') {
    return json({ lecture: { id: l.id, title: l.title, source: l.source || '' }, sents, stat: chunkStat(row, sents), cz: chunkStat(czOf(row), sents), ord: chunkStat(czOf(row, 'ord'), sents), preview });
  }
  if (m === 'POST') {
    const b = await readJson(request);
    // mode 'cz': 빈칸 쓰기 (0033), 'ord': 영작 배열 (0034). 없으면 뜻 맞추기
    const cz = b.mode === 'cz' || b.mode === 'ord';
    const px = b.mode === 'ord' ? 'ord' : 'cz';
    const known = new Set(sents.map((x) => x.n));
    const got = new Map();
    for (const r of Array.isArray(b.rows) ? b.rows.slice(0, 200) : []) {
      const n = int(r && r.n);
      if (!known.has(n) || got.has(n)) continue;
      got.set(n, { miss: Math.min(MAX_MISS, Math.max(0, int(r.miss, 0))), ms: Math.min(MAX_MS, Math.max(0, int(r.ms, 0))) });
    }
    if (!got.size) throw new HttpError(400, '푼 문장이 없어요.');
    const rows = readRows(row && (cz ? row[`${px}_rows`] : row.rows));
    for (const [n, r] of got) {
      const old = Array.isArray(rows[n]) ? rows[n] : null;
      rows[n] = old ? [old[0], Math.min(old[1], r.miss), (old[2] || 1) + 1] : [r.miss, r.miss, 1];
    }
    // 지금 대본에 없는 문장 번호는 버려요
    for (const k of Object.keys(rows)) if (!known.has(Number(k))) delete rows[k];
    const t = now();
    const next = { runs: ((row && (cz ? row[`${px}_runs`] : row.runs)) || 0) + 1, rows: JSON.stringify(rows), updated_at: t };
    const stat = chunkStat(next, sents);
    const ms = Math.min(2e9, ((row && row.ms) || 0) + [...got.values()].reduce((a, r) => a + r.ms, 0));
    if (!preview && cz) {
      await env.DB.prepare(
        // px 는 위에서 'cz' 나 'ord' 로만 정해져요 (학생이 보낸 글자가 SQL 에 들어가지 않아요)
        `INSERT INTO chunk_read (user_id, lecture_id, ${px}_runs, ${px}_total, ${px}_first, ${px}_clean, ms, ${px}_rows, created_at, updated_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, lecture_id) DO UPDATE SET ${px}_runs = ${px}_runs + 1, ${px}_total = excluded.${px}_total, ${px}_first = excluded.${px}_first, ${px}_clean = excluded.${px}_clean, ms = excluded.ms, ${px}_rows = excluded.${px}_rows, updated_at = excluded.updated_at`,
      )
        .bind(me.id, id, stat.total, stat.first_clean, stat.clean, ms, next.rows, t, t)
        .run();
    } else if (!preview) {
      await env.DB.prepare(
        `INSERT INTO chunk_read (user_id, lecture_id, runs, total, first_clean, clean, ms, rows, created_at, updated_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, lecture_id) DO UPDATE SET runs = runs + 1, total = excluded.total, first_clean = excluded.first_clean, clean = excluded.clean, ms = excluded.ms, rows = excluded.rows, updated_at = excluded.updated_at`,
      )
        .bind(me.id, id, stat.total, stat.first_clean, stat.clean, ms, next.rows, t, t)
        .run();
    }
    return json({ ok: true, preview, stat, now: { total: got.size, clean: [...got.values()].filter((r) => r.miss === 0).length } });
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
