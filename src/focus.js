// 딴 짓 경고: 강의 보기, 듣기 평가, 단어 공부, 문법 문제지 풀기, 단어 시험, 시험 중에 다른 앱이나 창으로 나갔다 오면 학생 앱이 알려 와요
// - 첫 번째는 경고, 두 번째는 그 단원을 처음부터 (강의는 시청 기록을 비우고, 나머지는 학생 앱이 쓰던 답을 비우고 처음부터 다시 시작해요)
// - 문법(grammar, ref '숙제 번호:몇 번째'), 단어 시험(voca, ref 't:시험 번호:몇 번째'), 시험(exam, ref 시험 번호)은 11/11 에 더했어요
// - 강의 시청 기록은 지우지 않고 focus_events.undo 에 옮겨 둬요. 선생님이 되돌리면 다시 합쳐요
// - 이미 다 본 강의는 다시 보는 중이라 벌칙을 주지 않아요
import { HttpError, json, readJson, str, int, now, safeParse, getSettings, bitsDecode, bitsEncode } from './util.js';
import { canSeeLecture, watchedSeconds } from './api_student.js';

const AREAS = ['lecture', 'listen', 'voca', 'grammar', 'exam'];

async function lectureReset(env, user, lid) {
  const p = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND lecture_id = ?').bind(user.id, lid).first();
  const undo = p ? { bits: p.bits, watched: p.watched, percent: p.percent, last_pos: p.last_pos, max_pos: p.max_pos } : null;
  const t = now();
  if (p) await env.DB.prepare('UPDATE progress SET bits = NULL, watched = 0, percent = 0, last_pos = 0, max_pos = 0, reset_at = ?, updated_at = ? WHERE user_id = ? AND lecture_id = ?').bind(t, t, user.id, lid).run();
  return { undo, reset_at: t };
}

export async function handleFocusStudent(request, env, path, user) {
  if (path !== '/api/student/focus' || request.method !== 'POST') return null;
  const b = await readJson(request);
  const area = AREAS.includes(b.area) ? b.area : null;
  const ref = str(b.ref, 80).trim();
  if (!area || !ref) throw new HttpError(400, '어느 공부인지 알 수 없어요.');
  if (user.role === 'admin') return json({ action: 'none', preview: true });
  const s = await getSettings(env);
  if (!s.focus_guard) return json({ action: 'none', off: true });
  const away = Math.max(0, Math.min(36000, int(b.away, 0)));
  const how = ['hidden', 'blur'].includes(b.how) ? b.how : 'hidden';
  const device = str(b.device, 40) || null;
  let lid = 0;
  if (area === 'lecture') {
    lid = int(ref);
    if (!lid || !(await canSeeLecture(env, user, lid))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    const p = await env.DB.prepare('SELECT completed_at FROM progress WHERE user_id = ? AND lecture_id = ?').bind(user.id, lid).first();
    if (p && p.completed_at) return json({ action: 'none', completed: true });
  }
  // 첫 경고 뒤(마지막 리셋 뒤)에 받은 경고 수. 같은 일로 두 번 알려 오면(2초 안) 한 번으로 봐요
  const [cnt, last] = await env.DB.batch([
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM focus_events WHERE user_id = ? AND area = ? AND ref = ? AND kind = 'warn' AND undone_at IS NULL
         AND id > COALESCE((SELECT MAX(id) FROM focus_events WHERE user_id = ? AND area = ? AND ref = ? AND kind = 'reset' AND undone_at IS NULL), 0)`,
    ).bind(user.id, area, ref, user.id, area, ref),
    env.DB.prepare('SELECT kind, created_at FROM focus_events WHERE user_id = ? AND area = ? AND ref = ? AND undone_at IS NULL ORDER BY id DESC LIMIT 1').bind(user.id, area, ref),
  ]);
  const n = cnt.results[0] ? cnt.results[0].n : 0;
  const prev = last.results[0];
  const t = now();
  if (prev && t - prev.created_at <= 2) return json({ action: prev.kind === 'reset' ? 'reset' : 'warn', n: Math.max(1, n), dup: true });
  if (n < 1) {
    await env.DB.prepare('INSERT INTO focus_events (user_id, area, ref, kind, away_sec, how, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(user.id, area, ref, 'warn', away, how, device, t).run();
    return json({ action: 'warn', n: 1 });
  }
  let undo = b.undo && typeof b.undo === 'object' ? JSON.stringify(b.undo).slice(0, 20000) : null;
  let resetAt = null;
  if (area === 'lecture') {
    const r = await lectureReset(env, user, lid);
    undo = r.undo ? JSON.stringify(r.undo) : null;
    resetAt = r.reset_at;
  }
  await env.DB.prepare('INSERT INTO focus_events (user_id, area, ref, kind, away_sec, how, device, undo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(user.id, area, ref, 'reset', away, how, device, undo, t).run();
  return json({ action: 'reset', n: n + 1, reset_at: resetAt });
}

// ==================================================================== 선생님: 반이나 학생의 경고 기록, 되돌리기
const labelRefs = async (env, rows) => {
  const lids = [...new Set(rows.filter((r) => r.area === 'lecture').map((r) => int(r.ref)).filter(Boolean))];
  const tids = [...new Set(rows.filter((r) => r.area === 'listen').map((r) => int(String(r.ref).split(':')[0])).filter(Boolean))];
  const names = new Map();
  for (let i = 0; i < lids.length; i += 90) {
    const c = lids.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT id, title, source FROM lectures WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c).all();
    for (const l of results) names.set(`lecture:${l.id}`, l.source || l.title);
  }
  for (let i = 0; i < tids.length; i += 90) {
    const c = tids.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT id, title FROM listen_tests WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c).all();
    for (const l of results) names.set(`listen:${l.id}`, l.title);
  }
  // 문법 문제지, 시험, 단어 시험 이름
  const gids = [...new Set(rows.filter((r) => r.area === 'grammar').map((r) => int(String(r.ref).split(':')[0])).filter(Boolean))].slice(0, 90);
  const eids = [...new Set(rows.filter((r) => r.area === 'exam').map((r) => int(r.ref)).filter(Boolean))].slice(0, 90);
  const vids = [...new Set(rows.filter((r) => r.area === 'voca' && String(r.ref).startsWith('t:')).map((r) => String(r.ref).split(':')[1]).filter(Boolean))].slice(0, 90);
  if (gids.length) {
    const { results } = await env.DB.prepare(`SELECT id, title FROM gr_asg WHERE id IN (${gids.map(() => '?').join(',')})`).bind(...gids).all();
    for (const l of results) names.set(`grammar:${l.id}`, l.title);
  }
  if (eids.length) {
    const { results } = await env.DB.prepare(`SELECT id, title FROM exams WHERE id IN (${eids.map(() => '?').join(',')})`).bind(...eids).all();
    for (const l of results) names.set(`exam:${l.id}`, l.title);
  }
  if (vids.length) {
    const { results } = await env.DB.prepare(
      `SELECT json_extract(data, '$.id') AS id, json_extract(data, '$.name') AS name FROM voca_docs WHERE path LIKE 'c%/tests/%' AND json_valid(data) AND json_extract(data, '$.id') IN (${vids.map(() => '?').join(',')})`,
    ).bind(...vids).all();
    for (const l of results) names.set(`vtest:${l.id}`, l.name);
  }
  return (r) => {
    if (r.area === 'lecture') return names.get(`lecture:${int(r.ref)}`) || '지운 강의';
    if (r.area === 'listen') return names.get(`listen:${int(String(r.ref).split(':')[0])}`) || '지운 듣기';
    if (r.area === 'grammar') return names.get(`grammar:${int(String(r.ref).split(':')[0])}`) || '지운 문법 문제지';
    if (r.area === 'exam') return names.get(`exam:${int(r.ref)}`) || '지운 시험';
    if (String(r.ref).startsWith('t:')) return `단어 시험 ${names.get(`vtest:${String(r.ref).split(':')[1]}`) || '(지운 시험)'}`;
    const [day, what] = String(r.ref).split(':');
    return `${day ? `${day} ` : ''}${what === 'sses' ? '오늘의 문장' : what === 'qses' ? '단어 퀴즈' : '오늘의 단어'}`;
  };
};

export async function handleFocusAdmin(request, env, path) {
  if (!path.startsWith('/api/admin/focus')) return null;
  const m = request.method;
  const url = new URL(request.url);
  if (path === '/api/admin/focus' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const uid = int(url.searchParams.get('user_id'));
    const days = Math.max(1, Math.min(120, int(url.searchParams.get('days'), 30)));
    const where = ['f.created_at > ?'];
    const vals = [now() - days * 86400];
    if (cid) {
      where.push('u.class_id = ?');
      vals.push(cid);
    }
    if (uid) {
      where.push('f.user_id = ?');
      vals.push(uid);
    }
    const { results } = await env.DB.prepare(
      `SELECT f.id, f.user_id, f.area, f.ref, f.kind, f.away_sec, f.how, f.device, f.undone_at, f.created_at, (f.undo IS NOT NULL) AS can_undo, u.name
         FROM focus_events f JOIN users u ON u.id = f.user_id WHERE ${where.join(' AND ')} ORDER BY f.id DESC LIMIT 300`,
    )
      .bind(...vals)
      .all();
    const label = await labelRefs(env, results);
    return json({
      events: results.map((r) => ({
        id: r.id,
        user_id: r.user_id,
        name: r.name,
        area: r.area,
        ref: r.ref,
        what: label(r),
        kind: r.kind,
        away: r.away_sec,
        how: r.how,
        device: r.device,
        undone: !!r.undone_at,
        can_undo: !!r.can_undo || r.kind === 'warn',
        created_at: r.created_at,
      })),
    });
  }
  const mm = path.match(/^\/api\/admin\/focus\/(\d+)\/undo$/);
  if (mm && m === 'POST') {
    const e = await env.DB.prepare('SELECT * FROM focus_events WHERE id = ?').bind(int(mm[1])).first();
    if (!e) throw new HttpError(404, '경고 기록을 찾을 수 없어요.');
    if (e.undone_at) return json({ ok: true, already: true });
    const t = now();
    if (e.kind === 'reset' && e.area === 'lecture' && e.undo) {
      // 옮겨 둔 시청 구간을 지금 기록과 합쳐요 (리셋 뒤에 다시 본 곳도 그대로 둬요)
      const u = safeParse(e.undo, {}) || {};
      const lid = int(e.ref);
      const l = await env.DB.prepare('SELECT duration, edit FROM lectures WHERE id = ?').bind(lid).first();
      const p = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND lecture_id = ?').bind(e.user_id, lid).first();
      if (l && p) {
        const duration = Math.max(1, Math.ceil(l.duration || p.duration || 1));
        const mine = bitsDecode(p.bits, duration);
        const old = bitsDecode(u.bits, duration);
        for (let i = 0; i < mine.length; i++) mine[i] |= old[i];
        const edit = safeParse(l.edit, null) || {};
        const [watched, need] = watchedSeconds(mine, duration, edit.cuts);
        const percent = Math.min(100, Math.round((watched / need) * 100));
        const s = await getSettings(env);
        await env.DB.prepare(
          'UPDATE progress SET bits = ?, watched = ?, percent = ?, last_pos = MAX(last_pos, ?), max_pos = MAX(max_pos, ?), completed_at = COALESCE(completed_at, ?), updated_at = ? WHERE user_id = ? AND lecture_id = ?',
        )
          .bind(bitsEncode(mine), watched, percent, Number(u.last_pos) || 0, Number(u.max_pos) || 0, percent >= s.complete_threshold ? t : null, t, e.user_id, lid)
          .run();
      }
    }
    await env.DB.prepare('UPDATE focus_events SET undone_at = ? WHERE id = ?').bind(t, e.id).run();
    return json({ ok: true });
  }
  return null;
}
