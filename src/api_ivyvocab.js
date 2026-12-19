// 아이비매니저 단어 일정 ↔ 아이비클래스 단어 시험 (12/19 원장님 13:49·15:53, 형식 #62 ivy-vocab-plan-v1, 설계 #1118 GPT 17:15 대조)
// - 일정 가져오기는 원장님 브라우저(public/assets/voca/ivyplan.js)가 날짜마다 시험 문서 c<반>/tests/t-ivy-YYYYMMDD-<반> 를 만들고,
//   여기 POST /api/admin/ivy-vocab/tests 로 씁니다. 원장님만, 이미 있는 문서는 읽은 판(updated_at)이 같을 때만 바꿔요.
//   푼 학생의 기록(attempts), 문항(per), 일정 연결(ivy.refs)은 서버가 원래 것을 그대로 옮겨 둬요 (지워지거나 바뀌지 않게).
//   푼 학생이 있는 문서는 지우지 않아요.
// - 결과 내보내기(kind=vocab)는 같은 시험 문서의 학생 기록마다 한 행. rev 는 표 ivy_vocab_rows (0064) 에 학생·시험마다 둬요.
import { HttpError, json, readJson, int, safeParse, managerSecret } from './util.js';
import { weeklyKeys } from './weekly_keys.js';
import { isOwner } from './auth.js';

export const IVY_TEST = /^t-ivy-(\d{8})-(\d+)$/;
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

function checkDoc(d, id, cid) {
  const m = IVY_TEST.exec(id);
  if (!m || int(m[2]) !== cid) throw new HttpError(400, '시험 번호를 확인해 주세요.', 'bad_id');
  const v = d && d.ivy;
  if (!d || typeof d !== 'object' || !v || typeof v !== 'object' || !d.per || typeof d.per !== 'object' || Array.isArray(d.per)) throw new HttpError(400, '시험 내용을 확인해 주세요.', 'bad_doc');
  if (!/^\d{4}-\d{2}$/.test(String(v.month)) || typeof v.cl !== 'string' || !Number.isSafeInteger(v.revision) || v.revision < 1 || !v.refs || typeof v.refs !== 'object') throw new HttpError(400, '일정 연결을 확인해 주세요.', 'bad_ivy');
  if (String(d.open).replace(/-/g, '') !== m[1]) throw new HttpError(400, '시험 날짜를 확인해 주세요.', 'bad_open');
  for (const sid of Object.keys(d.per)) if (!/^u\d+$/.test(sid) || !v.refs[sid]) throw new HttpError(400, '학생 연결을 확인해 주세요.', 'bad_refs');
}

// 이 시험에 이어진 종이 기록: 채점된 학생(marked), 판 최댓값과 개수 (일정을 바꾸거나 지울 때 종이로 본 학생도 '응시'로 지켜요, GPT #1214)
const paperSql = "FROM voca_docs WHERE path LIKE ? AND json_valid(data) AND json_type(data, '$.ivy') = 'object' AND json_extract(data, '$.ivy.test') = ?";
async function paperInfo(env, cid, id) {
  const r = await env.DB.prepare(`SELECT data, updated_at ${paperSql}`).bind(`c${cid}/tests/p-%`, id).all();
  const marked = new Set();
  let max = 0;
  for (const x of r.results) {
    max = Math.max(max, x.updated_at);
    const t = safeParse(x.data, null);
    for (const sid of Object.keys((t && t.marks) || {})) marked.add(sid);
  }
  return { marked, max, count: r.results.length };
}

export async function handleIvyVocabAdmin(request, env, path, user) {
  if (path !== '/api/admin/ivy-vocab/tests') return null;
  if (!isOwner(user)) throw new HttpError(403, '원장님만 가져올 수 있어요.', 'owner_only');
  // 이 반의 일정 시험과 읽은 판(at): 원장님 브라우저가 새 일정과 비교해요
  if (request.method === 'GET') {
    const cid = int(new URL(request.url).searchParams.get('class_id'));
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const r = await env.DB.prepare('SELECT path, data, updated_at FROM voca_docs WHERE cid = ? AND path LIKE ? AND json_valid(data)').bind(cid, `c${cid}/tests/t-ivy-%`).all();
    const tests = {};
    for (const x of r.results) {
      const id = x.path.split('/').pop();
      tests[id] = { at: x.updated_at, data: safeParse(x.data, null), marked: [...(await paperInfo(env, cid, id)).marked] };
    }
    return json({ tests });
  }
  if (request.method !== 'POST') return null;
  const b = await readJson(request);
  const cid = int(b.class_id);
  const writes = Array.isArray(b.writes) ? b.writes : [];
  const deletes = Array.isArray(b.deletes) ? b.deletes : [];
  if (!cid || writes.length + deletes.length > 62 || !writes.length && !deletes.length) throw new HttpError(400, '쓸 시험을 확인해 주세요.');
  if (!(await env.DB.prepare('SELECT 1 FROM classes WHERE id = ?').bind(cid).first())) throw new HttpError(404, '반을 찾을 수 없어요.');
  const out = [];
  for (const w of writes) {
    const id = String(w && w.id);
    const p = `c${cid}/tests/${id}`;
    const data = w && w.data;
    checkDoc(data, id, cid);
    const cur = await env.DB.prepare('SELECT data, updated_at FROM voca_docs WHERE path = ?').bind(p).first();
    const ts = Date.now();
    if (!cur) {
      if (w.base != null) { out.push({ id, st: 'conflict' }); continue; }
      const text = JSON.stringify({ ...data, attempts: {} });
      if (text.length > 1800 * 1024) throw new HttpError(413, '시험이 너무 커요.');
      const r = await env.DB.prepare('INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src) VALUES (?, ?, NULL, ?, ?, ?, ?) ON CONFLICT(path) DO NOTHING')
        .bind(p, cid, text, ts, user.id, 'ivy-plan').run();
      out.push({ id, st: r.meta.changes ? 'new' : 'conflict' });
      continue;
    }
    if (cur.updated_at !== w.base) { out.push({ id, st: 'conflict' }); continue; }
    const old = safeParse(cur.data, null);
    if (!old || !old.ivy) { out.push({ id, st: 'not_ivy' }); continue; }
    // 다른 반 이름·다른 달의 일정, 더 낮은 판으로는 바꾸지 않아요 (GPT #1213)
    if (old.ivy.cl !== data.ivy.cl || old.ivy.month !== data.ivy.month) { out.push({ id, st: 'other_plan' }); continue; }
    if (!(data.ivy.revision >= old.ivy.revision)) { out.push({ id, st: 'older' }); continue; }
    // 푼 학생(앱 기록이나 채점한 종이 기록이 있는 학생)은 원래 문항·기록·연결 그대로
    const attempts = old.attempts && typeof old.attempts === 'object' ? old.attempts : {};
    const pi = await paperInfo(env, cid, id);
    const per = { ...data.per };
    const refs = { ...data.ivy.refs };
    for (const sid of new Set([...Object.keys(attempts), ...pi.marked])) {
      if (old.per && old.per[sid]) per[sid] = old.per[sid];
      if (old.ivy.refs && old.ivy.refs[sid]) refs[sid] = old.ivy.refs[sid];
    }
    const text = JSON.stringify({ ...data, per, attempts, ivy: { ...data.ivy, refs } });
    if (text.length > 1800 * 1024) throw new HttpError(413, '시험이 너무 커요.');
    // 그사이 종이 기록이 새로 생기거나 바뀌었으면 쓰지 않아요
    // 같은 판 시각에 첫 채점이 들어와도 막히게, 지금 종이 기록에 채점된 학생이 모두 보호한 학생(protected) 안에 있을 때만 (GPT #1214 재검)
    const protectedSids = JSON.stringify([...new Set([...Object.keys(attempts), ...pi.marked])]);
    const r = await env.DB.prepare(`UPDATE voca_docs SET data = ?, updated_at = MAX(updated_at + 1, ?), updated_by = ?, src = ? WHERE path = ? AND updated_at = ?
      AND (SELECT COUNT(*) ${paperSql}) = ? AND COALESCE((SELECT MAX(updated_at) ${paperSql}), 0) = ?
      AND NOT EXISTS (SELECT 1 FROM voca_docs p, json_each(p.data, '$.marks') m WHERE p.path LIKE ? AND json_valid(p.data) AND json_type(p.data, '$.ivy') = 'object'
        AND json_extract(p.data, '$.ivy.test') = ? AND json_type(p.data, '$.marks') = 'object' AND m.key NOT IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (SELECT 1 FROM json_each(voca_docs.data, '$.attempts') a WHERE a.key NOT IN (SELECT value FROM json_each(?)))`)
      .bind(text, ts, user.id, 'ivy-plan', p, cur.updated_at, `c${cid}/tests/p-%`, id, pi.count, `c${cid}/tests/p-%`, id, pi.max,
        `c${cid}/tests/p-%`, id, protectedSids, protectedSids).run();
    out.push({ id, st: r.meta.changes ? 'updated' : 'conflict', kept: new Set([...Object.keys(attempts), ...pi.marked]).size });
  }
  for (const d of deletes) {
    const id = String(d && d.id);
    const m = IVY_TEST.exec(id);
    if (!m || int(m[2]) !== cid) throw new HttpError(400, '시험 번호를 확인해 주세요.', 'bad_id');
    const p = `c${cid}/tests/${id}`;
    // 아무도 안 푼(앱 기록도, 채점한 종이 기록도 없는) 일정 시험만, 읽은 판 그대로일 때만 지워요
    const r = await env.DB.prepare(`DELETE FROM voca_docs WHERE path = ? AND updated_at = ? AND json_valid(data)
      AND json_type(data, '$.ivy') = 'object' AND COALESCE((SELECT COUNT(*) FROM json_each(data, '$.attempts')), 0) = 0
      AND NOT EXISTS (SELECT 1 FROM voca_docs p WHERE p.path LIKE ? AND json_valid(p.data) AND json_type(p.data, '$.ivy') = 'object' AND json_extract(p.data, '$.ivy.test') = ?
        AND json_type(p.data, '$.marks') = 'object' AND EXISTS (SELECT 1 FROM json_each(p.data, '$.marks')))`).bind(p, d.base, `c${cid}/tests/p-%`, id).run();
    out.push({ id, st: r.meta.changes ? 'deleted' : 'kept' });
  }
  return json({ ok: true, results: out });
}

// 결과 내보내기 행 (#62 칸 그대로). since·at 은 api_schoolexam 이 잡아서 넘겨요
// rev (GPT #1213): 학생·시험마다 표 ivy_vocab_rows 에 rev, 기록 모양(sig), 그 기록을 읽은 시험 문서 판(src_at)을 둬요.
// 바꿀 때는 '앞서 읽은 rev 그대로이고, 표의 문서 판이 지금 읽은 판보다 새롭지 않을 때'만 +1 해요. 늦게 끝난 옛 요청이 새 기록을 옛 기록으로 덮지 못해요.
// 지움(gone)은 쓰는 그 순간에도 그 학생 기록이 문서에 없을 때만. 읽지 못한 행(연결 빠짐, 점수 모양 이상, 문서 깨짐)은 건드리지 않아요.
export async function exportVocab(env, user, lo, at, opaque) {
  const secret = await managerSecret(env);
  for (let round = 0; round < 3; round++) {
    const docs = await env.DB.prepare(`SELECT path, cid, data, updated_at FROM voca_docs WHERE path LIKE 'c%/tests/t-ivy-%'
      OR (path LIKE 'c%/tests/p-%' AND json_valid(data) AND json_type(data, '$.ivy') = 'object')`).all();
    const seen = new Map(); // path|uid → { path, uid, row, src, raw, papers }
    const unsure = new Set(); // 읽지 못한 path|uid 와 path|*
    // 종이 기록(teacher.js 시험 창 '틀린 단어 종이 재시험', '안 푼 학생 종이 시험'): ivy.test 시험마다 모아요. 같은 종류는 나중에 만든 것(id 의 시각)이 우선
    const papers = new Map(); // t-ivy 경로 → [{ path, at, kind, marks, made }]
    for (const d of docs.results) {
      const id = d.path.split('/').pop();
      if (!id.startsWith('p-')) continue;
      const t = safeParse(d.data, null);
      const tp = t && t.ivy && typeof t.ivy.test === 'string' && IVY_TEST.test(t.ivy.test) ? `${d.path.split('/tests/')[0]}/tests/${t.ivy.test}` : null;
      if (!tp) continue;
      if (!papers.has(tp)) papers.set(tp, []);
      papers.get(tp).push({ path: d.path, at: d.updated_at, kind: t.ivy.kind, refs: t.ivy.refs && typeof t.ivy.refs === 'object' ? t.ivy.refs : {}, marks: t.marks && typeof t.marks === 'object' ? t.marks : {}, made: parseInt(id.slice(2), 36) || 0 });
    }
    const markOk = (m) => m && Number.isSafeInteger(m.total) && m.total >= 1 && Number.isSafeInteger(m.n) && m.n >= 0 && m.n <= m.total;
    for (const d of docs.results) {
      const id = d.path.split('/').pop();
      if (!IVY_TEST.test(id)) continue;
      const t = safeParse(d.data, null);
      if (!t || typeof t !== 'object') { unsure.add(`${d.path}|*`); continue; }
      if (!t.ivy || !t.ivy.refs || typeof t.ivy.refs !== 'object') continue;
      const ps = (papers.get(d.path) || []).slice().sort((x, y) => x.made - y.made || (x.path < y.path ? -1 : 1));
      const attempts = t.attempts && typeof t.attempts === 'object' ? t.attempts : {};
      const sids = new Set([...Object.keys(attempts), ...ps.flatMap((p) => Object.keys(p.marks))]);
      for (const sid of sids) {
        const uid = int(sid.slice(1));
        if (!uid || !/^u\d+$/.test(sid)) continue;
        const ref = t.ivy.refs[sid];
        const a = attempts[sid];
        // 종이 기록은 뽑을 때 고정한 그 학생의 범위(ivy.refs)가 지금 시험의 범위와 같을 때만 합쳐요. 다르면 그 행은 보류 (GPT #1214)
        const sameRef = (x) => !!x && !!ref && x.key === ref.key && x.book === ref.book && x.first === ref.first && x.last === ref.last;
        const marked = ps.filter((p) => p.marks[sid]);
        if (marked.some((p) => !sameRef(p.refs[sid]))) { unsure.add(`${d.path}|${uid}`); continue; }
        const lastOf = (kind) => marked.filter((p) => p.kind === kind).pop() || null;
        const pf = lastOf('first');
        const pr = lastOf('retry');
        if (!a && !pf) continue; // 첫 시험 기록이 없으면 보내지 않아요 (종이 재시험만 있는 것도)
        const okRef = ref && typeof ref.key === 'string' && typeof ref.book === 'string' && Number.isSafeInteger(ref.first) && Number.isSafeInteger(ref.last);
        const okA = !a || (Number.isSafeInteger(a.total) && a.total >= 1 && Number.isSafeInteger(a.score) && a.score >= 0 && a.score <= a.total);
        // 앱과 종이 첫 시험이 둘 다 있으면 선생님이 하나를 정할 때까지 보내지 않아요 (GPT #1118 17:58)
        if (!okRef || !okA || (a && pf) || (pf && !markOk(pf.marks[sid])) || (pr && !markOk(pr.marks[sid])) || typeof t.open !== 'string' || typeof t.ivy.cl !== 'string') { unsure.add(`${d.path}|${uid}`); continue; }
        let total, right, mode, retest = false, retry = null, retryTotal = null;
        if (a) {
          const tries = Number.isSafeInteger(a.tries) && a.tries > 1 ? a.tries : 1;
          const first = Number.isSafeInteger(a.first) && a.first >= 0 && a.first <= a.total ? a.first : a.score;
          total = a.total;
          right = tries > 1 ? first : a.score;
          mode = 'app';
          if (tries > 1) { retest = true; retry = a.score; retryTotal = a.total; }
        } else {
          const m = pf.marks[sid];
          total = m.total;
          right = m.total - m.n;
          mode = 'paper';
        }
        // 종이 재시험(틀린 단어)이 있으면 그것이 재시험 기록이고, 마지막 응시 방식은 종이예요
        if (pr) {
          const m = pr.marks[sid];
          if (m.total > total) { unsure.add(`${d.path}|${uid}`); continue; }
          retest = true; retry = m.total - m.n; retryTotal = m.total; mode = 'paper';
        }
        // 매니저는 total = last − first + 1 을 봐요. 종이 첫 시험이 범위와 다르면 보내지 않아요
        if (total !== ref.last - ref.first + 1) { unsure.add(`${d.path}|${uid}`); continue; }
        const row = {
          date: t.open, cl: t.ivy.cl, plan_ref: ref.key, book: ref.book, first: ref.first, last: ref.last, mode,
          total, right, absent: false, retest, retry, retry_total: retryTotal, wrong_n: total - right,
        };
        const raw = a ? [a.score, a.total, Number.isSafeInteger(a.tries) ? a.tries : null, Number.isSafeInteger(a.first) ? a.first : null, ref.key] : [null, null, null, null, ref.key];
        const used = [pf, pr].filter(Boolean).map((p) => [p.path, p.marks[sid].n, p.marks[sid].total, p.refs[sid].key]);
        seen.set(`${d.path}|${uid}`, { path: d.path, uid, row, src: d.updated_at, raw, papers: ps.map((p) => [p.path, p.at]), used });
      }
    }
    const prev = await env.DB.prepare('SELECT path, uid, rev, sig, gone, src_at FROM ivy_vocab_rows').all();
    const old = new Map(prev.results.map((r) => [`${r.path}|${r.uid}`, r]));
    const stmts = [];
    // 쓰는 순간에도 시험 문서가 그 자리에 읽은 판(updated_at) 그대로이고 그 학생 기록·연결이 읽은 값과 같을 때만 (GPT #1213 재검: 숨김·같은 판 경합)
    const same = (v) => {
      const b = `$.attempts.u${v.uid}`;
      // 이 시험에 이어진 종이 기록도 읽은 판 그대로, 개수도 그대로일 때만
      const tid = v.path.split('/').pop();
      const like = `${v.path.split('/tests/')[0]}/tests/p-%`;
      const pc = [...v.papers.map(() => 'EXISTS (SELECT 1 FROM voca_docs WHERE path = ? AND updated_at = ?)'),
        // 합친 종이 기록은 그 학생의 틀린 개수·문항 수·고정한 연결까지 읽은 값 그대로일 때만
        ...v.used.map(() => `EXISTS (SELECT 1 FROM voca_docs WHERE path = ? AND json_valid(data) AND json_extract(data, '$.marks.u${v.uid}.n') IS ? AND json_extract(data, '$.marks.u${v.uid}.total') IS ? AND json_extract(data, '$.ivy.refs.u${v.uid}.key') IS ?)`)].join(' AND ');
      return [`EXISTS (SELECT 1 FROM voca_docs WHERE path = ? AND updated_at = ? AND json_valid(data)
        AND json_extract(data, ?) IS ? AND json_extract(data, ?) IS ? AND json_extract(data, ?) IS ? AND json_extract(data, ?) IS ? AND json_extract(data, ?) IS ?)
        AND (SELECT COUNT(*) FROM voca_docs WHERE path LIKE ? AND json_valid(data) AND json_extract(data, '$.ivy.test') = ?) = ?${pc ? ` AND ${pc}` : ''}`,
      [v.path, v.src, `${b}.score`, v.raw[0], `${b}.total`, v.raw[1], `${b}.tries`, v.raw[2], `${b}.first`, v.raw[3], `$.ivy.refs.u${v.uid}.key`, v.raw[4],
        like, tid, v.papers.length, ...v.papers.flat(), ...v.used.flat()]];
    };
    for (const [k, v] of seen) {
      const sig = JSON.stringify(v.row);
      const o = old.get(k);
      const [cond, args] = same(v);
      if (!o) stmts.push(env.DB.prepare(`INSERT INTO ivy_vocab_rows (path, uid, rev, sig, gone, at, src_at) SELECT ?, ?, 1, ?, 0, ?, ? WHERE ${cond} ON CONFLICT(path, uid) DO NOTHING`).bind(v.path, v.uid, sig, at, v.src, ...args));
      else if ((o.sig !== sig || o.gone) && o.src_at <= v.src) {
        stmts.push(env.DB.prepare(`UPDATE ivy_vocab_rows SET rev = rev + 1, sig = ?, gone = 0, at = ?, src_at = ? WHERE path = ? AND uid = ? AND rev = ? AND src_at <= ? AND ${cond}`)
          .bind(sig, at, v.src, v.path, v.uid, o.rev, v.src, ...args));
      }
    }
    for (const [k, o] of old) {
      if (seen.has(k) || o.gone || unsure.has(k) || unsure.has(`${o.path}|*`)) continue;
      // 시험은 없어졌는데 그 시험에 이어진 채점한 종이 첫 시험이 남아 있으면 지우지 않고 보류해요 (다른 학생 결과는 그대로 받게)
      if ((papers.get(o.path) || []).some((p) => p.kind === 'first' && p.marks[`u${o.uid}`])) continue;
      // 지움: 쓰는 순간에도 앱 기록이 없고, 그 시험에 이어진 종이 첫 시험 기록도 없을 때만
      stmts.push(env.DB.prepare(`UPDATE ivy_vocab_rows SET rev = rev + 1, gone = 1, at = ? WHERE path = ? AND uid = ? AND rev = ? AND gone = 0
        AND NOT EXISTS (SELECT 1 FROM voca_docs WHERE path = ? AND json_valid(data) AND json_type(data, ?) = 'object')
        AND NOT EXISTS (SELECT 1 FROM voca_docs WHERE path LIKE ? AND json_valid(data) AND json_extract(data, '$.ivy.test') = ? AND json_extract(data, '$.ivy.kind') = 'first' AND json_type(data, ?) = 'object')`)
        .bind(at, o.path, o.uid, o.rev, o.path, `$.attempts.u${o.uid}`, `${o.path.split('/tests/')[0]}/tests/p-%`, o.path.split('/').pop(), `$.marks.u${o.uid}`));
    }
    let missed = 0;
    for (let i = 0; i < stmts.length; i += 50) {
      const rs = await env.DB.batch(stmts.slice(i, i + 50));
      missed += rs.filter((r) => !r.meta || !r.meta.changes).length;
    }
    // 그사이 다른 요청이나 학생이 먼저 바꿨으면 다시 읽어서 맞춰요. 세 번 해도 안 맞으면 파일을 주지 않아요
    if (!missed) break;
    if (round === 2) throw new HttpError(409, '단어 기록이 바뀌는 중이에요. 잠시 뒤 다시 받아 주세요.', 'busy');
  }
  const now = await env.DB.prepare('SELECT path, uid, rev, sig, gone, at FROM ivy_vocab_rows WHERE at >= ? AND at <= ? ORDER BY at, path, uid').bind(lo, at).all();
  const uids = [...new Set(now.results.map((r) => r.uid))].map((id) => ({ id }));
  const keys = uids.length ? await weeklyKeys(user, secret, uids, `w${kstToday()}`) : { ids: {} };
  if (!keys) throw new HttpError(409, '연결 키를 만들지 못했어요.', 'no_keys');
  const rows = [];
  const deleted = [];
  for (const r of now.results) {
    const id = await opaque(secret, `mgr-v1:vocab:${r.path}:${r.uid}`);
    if (r.gone) {
      deleted.push({ id, rev: r.rev });
      continue;
    }
    if (!keys.ids[r.uid]) continue;
    rows.push({ id, rev: r.rev, link: keys.ids[r.uid], updated_at: r.at, ...JSON.parse(r.sig) });
  }
  return { rows, deleted };
}
