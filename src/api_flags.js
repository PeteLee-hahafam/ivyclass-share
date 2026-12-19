// '문제나 정답이 이상해요' (0029, 11/11): 학생이 낸 뒤 정답과 해설을 보다가 이상한 문항을 선생님께 알려요.
// 문법 정답(엔진이 Claude 로 만든 것)과 강의 확인 문제, 숙제는 AI 가 만들어서 틀린 곳이 있을 수 있어요. 학생 눈으로 찾아서 선생님이 확인해요.
// - 학생: 낸 숙제에서만 알릴 수 있어요 (정답을 보기 전에는 못 알려요). 한 문항에 한 번, 다시 알리면 적은 말만 바뀌어요
// - 선생님: 오늘 화면의 챙길 일과 문법 → 정답 확인에서 봐요. 문법 정답을 '맞아요'나 '고치기'로 정하면 그 문항의 알림은 저절로 닫혀요 (api_grammar.js)
import { HttpError, json, readJson, str, int, now, safeParse } from './util.js';
import { readQuiz, autoGrade, isOk, MARKS } from './quiz.js';

export const FLAG_KINDS = ['gr', 'quiz', 'hw', 'exam', 'listen'];
const QID = /^[A-Za-z0-9_.:-]{1,80}$/;
const OPEN_MAX = 40;

// 이 학생이 이 숙제를 냈는지 (낸 뒤에만 정답이 보여요)
async function submitted(env, kind, ref, qid, uid) {
  const t = now();
  if (kind === 'gr') {
    // 평가는 끝난 뒤에만 정답이 보여요. 문항이 그 문제지에 있어야 해요
    return env.DB.prepare(
      `SELECT 1 FROM gr_ans g JOIN gr_asg a ON a.id = g.asg_id
        WHERE g.asg_id = ? AND g.user_id = ? AND g.submitted_at IS NOT NULL AND json_valid(a.snap) AND json_type(a.snap, ?) IS NOT NULL
          AND (a.eval IS NULL OR a.closed_at IS NOT NULL OR (a.due_at IS NOT NULL AND a.due_at < ?))`,
    )
      .bind(ref, uid, `$."${qid}"`, t)
      .first();
  }
  if (!/^\d{1,3}$/.test(qid)) return null;
  // 확인 문제와 숙제: 지금 남아 있는 마지막 답안 (그 번호와 문제 번호를 알림에 적어요)
  if (kind === 'quiz') return env.DB.prepare('SELECT id AS att, quiz_ver AS ver FROM quiz_attempts WHERE lecture_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1').bind(ref, uid).first();
  if (kind === 'hw') return env.DB.prepare('SELECT id AS att, hw_ver AS ver FROM hw_attempts WHERE lecture_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1').bind(ref, uid).first();
  if (kind === 'exam') return env.DB.prepare('SELECT 1 FROM exam_attempts WHERE exam_id = ? AND user_id = ?').bind(ref, uid).first();
  if (kind === 'listen') return env.DB.prepare('SELECT 1 FROM listen_attempts WHERE test_id = ? AND user_id = ?').bind(ref, uid).first();
  return null;
}

export async function handleFlagsStudent(request, env, path, user) {
  if (path !== '/api/student/flags') return null;
  const m = request.method;
  const url = new URL(request.url);
  if (m === 'GET') {
    const kind = String(url.searchParams.get('kind') || '');
    const ref = int(url.searchParams.get('ref'));
    // 선생님의 학생 화면 보기에서는 비어 있어요
    if (user.role !== 'student' || !FLAG_KINDS.includes(kind) || !ref) return json({ flags: {} });
    const { results } = await env.DB.prepare('SELECT qid, done_at, result FROM q_flags WHERE kind = ? AND ref = ? AND user_id = ?').bind(kind, ref, user.id).all();
    return json({ flags: Object.fromEntries(results.map((r) => [r.qid, { done: !!r.done_at, result: r.result || null }])) });
  }
  if (m === 'POST') {
    if (user.role !== 'student') throw new HttpError(403, '학생 계정에서만 알릴 수 있어요.');
    const b = await readJson(request);
    const kind = String(b.kind || '');
    const ref = int(b.ref);
    const qid = String(b.qid ?? '');
    if (!FLAG_KINDS.includes(kind) || !ref || !QID.test(qid)) throw new HttpError(400, '어느 문항인지 알 수 없어요.');
    const sub = await submitted(env, kind, ref, qid, user.id);
    if (!sub) throw new HttpError(403, '답안을 낸 뒤에 알릴 수 있어요.');
    const open = await env.DB.prepare('SELECT COUNT(*) AS n FROM q_flags WHERE user_id = ? AND done_at IS NULL').bind(user.id).first();
    const mine = await env.DB.prepare('SELECT id FROM q_flags WHERE kind = ? AND ref = ? AND qid = ? AND user_id = ?').bind(kind, ref, qid, user.id).first();
    if (!mine && open && open.n >= OPEN_MAX) throw new HttpError(429, '알린 문항이 많아요. 선생님이 살펴본 뒤에 다시 알려 주세요.');
    const no = int(b.no) || null;
    await env.DB.prepare(
      `INSERT INTO q_flags (kind, ref, qid, no, user_id, note, given, created_at, att, ver) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(kind, ref, qid, user_id) DO UPDATE SET note = excluded.note, given = excluded.given, no = excluded.no, created_at = excluded.created_at, att = excluded.att, ver = excluded.ver, done_at = NULL, done_by = NULL, result = NULL`,
    )
      .bind(kind, ref, qid, no, user.id, str(b.note, 300) || null, str(b.given, 200) || null, now(), sub.att ?? null, sub.ver ?? null)
      .run();
    return json({ ok: true });
  }
  return null;
}

// 아직 안 살펴본 알림 (문항 수). 오늘 화면의 숫자에 써요
export const FLAGS_COUNT_SQL = "(SELECT COUNT(DISTINCT kind || ':' || ref || ':' || qid) FROM q_flags WHERE done_at IS NULL)";

export async function handleFlagsAdmin(request, env, path, user) {
  if (!['/api/admin/flags', '/api/admin/flags/done', '/api/admin/flags/accept', '/api/admin/flags/fix'].includes(path)) return null;
  const m = request.method;
  if (path === '/api/admin/flags' && m === 'GET') {
    const url = new URL(request.url);
    const kind = String(url.searchParams.get('kind') || '');
    const { results } = await env.DB.prepare(
      `SELECT f.id, f.kind, f.ref, f.qid, f.no, f.note, f.given, f.created_at, u.name, c.name AS class_name,
              CASE f.kind WHEN 'gr' THEN (SELECT title FROM gr_asg WHERE id = f.ref)
                          WHEN 'exam' THEN (SELECT title FROM exams WHERE id = f.ref)
                          WHEN 'listen' THEN (SELECT title FROM listen_tests WHERE id = f.ref)
                          ELSE (SELECT CASE WHEN source IS NOT NULL AND source <> '' THEN source ELSE title END FROM lectures WHERE id = f.ref) END AS title,
              CASE WHEN f.kind = 'gr' THEN (SELECT class_id FROM gr_asg WHERE id = f.ref) END AS class_id,
              CASE f.kind WHEN 'quiz' THEN (SELECT json_extract(quiz, '$.items[' || (CAST(f.qid AS INTEGER) - 1) || ']') FROM lectures WHERE id = f.ref)
                          WHEN 'hw' THEN (SELECT json_extract(homework, '$.items[' || (CAST(f.qid AS INTEGER) - 1) || ']') FROM lectures WHERE id = f.ref)
                          WHEN 'exam' THEN (SELECT json_extract(items, '$.items[' || (CAST(f.qid AS INTEGER) - 1) || ']') FROM exams WHERE id = f.ref) END AS item,
              -- 확인 문제와 숙제: 그 학생의 지금 채점 (1 맞음, 2 선생님이 맞음으로, 3 선생님이 틀림으로, 0 틀림). 창에서 '맞은 것으로'를 보여 줄지 정해요
              -- 알린 때 본 답안이 지금 문제의 답안이 아니면 null (창에서 바로 처리하지 않고 강의 화면으로 보내요)
              CASE f.kind WHEN 'quiz' THEN (SELECT json_extract(qa.results, '$[' || (CAST(f.qid AS INTEGER) - 1) || ']') FROM quiz_attempts qa JOIN lectures l ON l.id = qa.lecture_id
                                             WHERE qa.lecture_id = f.ref AND qa.user_id = f.user_id AND qa.quiz_ver = json_extract(l.quiz, '$.ver')
                                               AND (qa.id = f.att OR (f.att IS NULL AND qa.created_at <= f.created_at)))
                          WHEN 'hw' THEN (SELECT json_extract(ha.results, '$[' || (CAST(f.qid AS INTEGER) - 1) || ']') FROM hw_attempts ha JOIN lectures l ON l.id = ha.lecture_id
                                             WHERE ha.lecture_id = f.ref AND ha.user_id = f.user_id AND ha.hw_ver = json_extract(l.homework, '$.ver')
                                               AND (ha.id = f.att OR (f.att IS NULL AND ha.created_at <= f.created_at))) END AS res,
              f.ver AS fver, f.att AS fatt,
              CASE f.kind WHEN 'quiz' THEN (SELECT json_extract(quiz, '$.ver') FROM lectures WHERE id = f.ref)
                          WHEN 'hw' THEN (SELECT json_extract(homework, '$.ver') FROM lectures WHERE id = f.ref) END AS qver
         FROM q_flags f JOIN users u ON u.id = f.user_id LEFT JOIN classes c ON c.id = u.class_id
        WHERE f.done_at IS NULL ${FLAG_KINDS.includes(kind) ? 'AND f.kind = ?' : ''} ORDER BY f.created_at DESC LIMIT 300`,
    )
      .bind(...(FLAG_KINDS.includes(kind) ? [kind] : []))
      .all();
    // item: 강의 확인 문제, 숙제, 시험은 그 문항(문제, 보기, 정답, 해설)을 같이 보내요 (선생님이 창에서 바로 봐요)
    return json({ flags: results.map((r) => ({ ...r, item: r.item ? safeParse(r.item, null) : null })) });
  }
  // 살펴봤어요: 알림 번호들(ids)이나 문항(kind, qid 또는 kind, ref, qid)으로 닫아요
  if (path === '/api/admin/flags/done' && m === 'POST') {
    const b = await readJson(request);
    const result = ['ok', 'fixed', 'seen'].includes(b.result) ? b.result : 'seen';
    const ids = (Array.isArray(b.ids) ? b.ids : []).map((x) => int(x)).filter(Boolean).slice(0, 300);
    if (!ids.length) throw new HttpError(400, '닫을 알림을 골라 주세요.');
    await env.DB.prepare(`UPDATE q_flags SET done_at = ?, done_by = ?, result = ? WHERE done_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`)
      .bind(now(), user.id, result, ...ids)
      .run();
    return json({ ok: true });
  }
  // 알린 문항 창에서 바로 처리 (11/25, IMPROVE 다음 할 일): 확인 문제(quiz)와 숙제(hw)만
  // accept: 알린 학생 한 명의 답을 맞은 것으로 (반 성적표의 답안 창과 같은 '선생님이 맞음으로', 2) 바꾸고 그 알림을 닫아요
  if (path === '/api/admin/flags/accept' && m === 'POST') {
    const b = await readJson(request);
    const f = await env.DB.prepare('SELECT id, kind, ref, qid, user_id, att, ver, created_at, done_at FROM q_flags WHERE id = ?').bind(int(b.id)).first();
    if (!f || !QFIX[f.kind]) throw new HttpError(404, '확인 문제나 숙제 알림을 찾을 수 없어요.');
    if (f.done_at) throw new HttpError(409, '이미 처리한 알림이에요. 창을 다시 열어 주세요.');
    const T = QFIX[f.kind];
    const l = await env.DB.prepare(`SELECT ${T.col} AS q FROM lectures WHERE id = ?`).bind(f.ref).first();
    const q = l && readQuiz(l.q);
    const i = int(f.qid) - 1;
    if (!q || i < 0 || i >= q.items.length) throw new HttpError(409, '문제가 바뀌어서 이 알림은 강의 화면에서 봐 주세요.');
    // 창에서 본 문제 번호와 지금 문제 번호가 같아야 해요 (그사이 문제가 바뀌었으면 다른 답안을 고치지 않아요)
    if (int(b.ver) !== q.ver || (f.ver !== null && f.ver !== q.ver)) throw new HttpError(409, '그사이 문제가 바뀌었어요. 창을 닫고 다시 열어 주세요.');
    // 창에서 본 알림의 답안(att)과 지금 알림의 답안이 같아야 해요 (그사이 학생이 다시 풀어 다시 알렸으면 409)
    const seenAtt = b.att === null || b.att === undefined ? null : int(b.att);
    if (seenAtt !== f.att) throw new HttpError(409, '그사이 학생이 다시 알렸어요. 창을 닫고 다시 열어 주세요.');
    // 알린 때 본 답안 (예전 알림은 알린 때보다 먼저 낸 지금 문제의 답안)
    const a = await env.DB.prepare(
      `SELECT id FROM ${T.table} WHERE lecture_id = ? AND user_id = ? AND ${T.ver} = ? AND (id = ? OR (? IS NULL AND created_at <= ?))`,
    ).bind(f.ref, f.user_id, q.ver, f.att, f.att, f.created_at).first();
    if (!a) throw new HttpError(409, '학생이 알린 뒤에 답안이 바뀌었어요. 강의 화면에서 봐 주세요.');
    const t = now();
    const path_ = `$[${i}]`;
    // 한 문장으로 그 칸만 바꾸고 점수는 원래 칸이 맞음이 아니었을 때만 1 올려요 (다른 문항을 동시에 바꿔도 서로 덮지 않아요).
    // 문제 번호가 그대로일 때만 바꾸고, 알림은 그 칸이 실제로 맞음이 된 뒤에만 닫아요 (한 묶음, 순서대로)
    const [up] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE ${T.table} SET results = json_set(results, ?, 2), score = score + (CASE WHEN json_extract(results, ?) IN (1, 2) THEN 0 ELSE 1 END), updated_at = ?
          WHERE id = ? AND ${T.ver} = ? AND (SELECT json_extract(${T.col}, '$.ver') FROM lectures WHERE id = ?) = ?
            AND EXISTS (SELECT 1 FROM q_flags WHERE id = ? AND done_at IS NULL AND att IS ? AND created_at = ?)`,
      ).bind(path_, path_, t, a.id, q.ver, f.ref, q.ver, f.id, f.att, f.created_at),
      env.DB.prepare(
        `UPDATE q_flags SET done_at = ?, done_by = ?, result = 'ok' WHERE id = ? AND done_at IS NULL AND att IS ? AND created_at = ?
           AND (SELECT json_extract(results, ?) FROM ${T.table} WHERE id = ? AND ${T.ver} = ?) = 2`,
      ).bind(t, user.id, f.id, f.att, f.created_at, path_, a.id, q.ver),
    ]);
    if (!changesOf(up)) throw new HttpError(409, '그사이 문제가 바뀌었어요. 창을 닫고 다시 열어 주세요.');
    const now_ = await env.DB.prepare(`SELECT score, total FROM ${T.table} WHERE id = ?`).bind(a.id).first();
    return json({ ok: true, score: now_.score, total: now_.total });
  }
  // fix: 이 문항의 정답(과 함께 맞는 답)을 고치고, 지금 문제로 푼 답안을 모두 다시 채점해요.
  //   문제 번호(ver)는 그대로 둬서 학생 기록이 그대로 이어져요. 선생님이 맞음·틀림으로 정한 칸(2, 3)은 그대로 둬요.
  //   그 문항의 알림은 모두 '고쳤어요'로 닫아요
  // 동시에 고쳐도 서로 덮지 않게 (GPT PR614): 창에서 본 문항(item)이 지금 문항과 같을 때만 그 문항 하나만 바꾸고(json_set),
  //   답안은 읽은 때와 그 칸이 같을 때만 그 칸과 점수를 고쳐요. 문항을 바꾸지 못했으면 아무것도 바꾸지 않고 409
  if (path === '/api/admin/flags/fix' && m === 'POST') {
    const b = await readJson(request);
    const T = QFIX[String(b.kind || '')];
    const ref = int(b.ref);
    const i = int(b.qid) - 1;
    if (!T || !ref) throw new HttpError(400, '확인 문제나 숙제 문항만 여기서 고칠 수 있어요.');
    const l = await env.DB.prepare(`SELECT ${T.col} AS q FROM lectures WHERE id = ?`).bind(ref).first();
    const q = l && readQuiz(l.q);
    if (!q || i < 0 || i >= q.items.length) throw new HttpError(404, '문항을 찾을 수 없어요.');
    if (int(b.ver) !== q.ver) throw new HttpError(409, '그사이 문제가 새로 바뀌었어요. 창을 닫고 다시 열어 주세요.');
    const cur = q.items[i];
    if (b.item && JSON.stringify(b.item) !== JSON.stringify(cur)) throw new HttpError(409, '그사이 이 문항이 고쳐졌어요. 창을 닫고 다시 열어 주세요.');
    const { rev: _oldRev, ...base } = cur;
    const it = { ...base };
    if (it.type === 'mc') {
      const n = int(b.answer, -1);
      if (n < 0 || n >= it.choices.length) throw new HttpError(400, '정답 보기를 골라 주세요.');
      it.answer = n;
    } else {
      const ans = str(b.answer, 120);
      if (!ans) throw new HttpError(400, '정답을 적어 주세요.');
      it.answer = ans;
      it.accept = (Array.isArray(b.accept) ? b.accept : []).slice(0, 8).map((x) => str(x, 120)).filter((x) => x && x !== ans);
      if (it.kind === 'fix') {
        if (!MARKS.includes(b.mark)) throw new HttpError(400, '고칠 곳 기호를 골라 주세요.');
        it.mark = b.mark;
      }
    }
    // 이번 고치기만의 표 (rev)를 그 문항 안에 적어요 (GPT PR614 3차: 문제 전체에 적으면 다른 문항 고치기가 표를 덮어 늦은 답안 다시 채점을 막았어요).
    //   뒤의 답안·알림 고치기는 '그 문항이 이번에 쓴 내용(rev 포함) 그대로이고 문제 번호도 그대로'일 때만 걸려요. 첫 문장이 실패(409)면 아무것도 바뀌지 않아요
    it.rev = `${now()}-${crypto.randomUUID()}`;
    const curJ = JSON.stringify(cur);
    const newJ = JSON.stringify(it);
    const ip = `$.items[${i}]`;
    const rp = `$[${i}]`;
    const mine = () => `EXISTS (SELECT 1 FROM lectures WHERE id = ? AND json_extract(${T.col}, '$.ver') = ${int(q.ver)} AND json_extract(${T.col}, '${ip}') = json(?))`;
    // 다시 채점할 답안들: 그 칸이 읽은 때와 같고, 답이 같고, 문항이 이번에 고친 그대로일 때만
    const regrade = (rows) => {
      const ups = [];
      for (const r of rows) {
        const results = safeParse(r.results, []) || [];
        const old = results[i] ?? null;
        if (old === 2 || old === 3) continue;
        const answers = safeParse(r.answers, []) || [];
        const g = autoGrade(it, answers[i] ?? null);
        if (g === old) continue;
        ups.push(env.DB.prepare(
          `UPDATE ${T.table} SET results = json_set(results, ?, ?), score = score + ? - (CASE WHEN json_extract(results, ?) IN (1, 2) THEN 1 ELSE 0 END), updated_at = ?
            WHERE id = ? AND ${T.ver} = ? AND json_extract(results, ?) IS ? AND answers = ? AND ${mine()}`,
        ).bind(rp, g, isOk(g) ? 1 : 0, rp, now(), r.id, q.ver, rp, old, r.answers, ref, newJ));
      }
      return ups;
    };
    const readRows = async () => (await env.DB.prepare(`SELECT id, answers, results FROM ${T.table} WHERE lecture_id = ? AND ${T.ver} = ?`).bind(ref, q.ver).all()).results;
    const rows = await readRows();
    const ups = regrade(rows);
    const t = now();
    const out = await env.DB.batch([
      env.DB.prepare(
        `UPDATE lectures SET ${T.col} = json_set(${T.col}, ?, json(?)), updated_at = ?
          WHERE id = ? AND json_extract(${T.col}, '$.ver') = ? AND json_extract(${T.col}, ?) = json(?)`,
      ).bind(ip, newJ, t, ref, q.ver, ip, curJ),
      ...ups,
      env.DB.prepare(
        `UPDATE q_flags SET done_at = ?, done_by = ?, result = 'fixed' WHERE kind = ? AND ref = ? AND qid = ? AND done_at IS NULL AND ${mine()}`,
      ).bind(t, user.id, b.kind, ref, String(i + 1), ref, newJ),
    ]);
    if (!changesOf(out[0])) throw new HttpError(409, '그사이 이 문항이나 문제가 바뀌었어요. 창을 닫고 다시 열어 주세요.');
    let regraded = out.slice(1, 1 + ups.length).filter((x) => changesOf(x)).length;
    // 읽은 뒤 문항을 바꾸기 전에 들어온 답안(옛 정답으로 채점된 것)도 다시 채점해요. 문항을 바꾼 뒤에 내는 답안은 학생 쪽에서 새 문항으로 채점해요 (saveAttempt)
    const late = regrade(await readRows());
    if (late.length) regraded += (await env.DB.batch(late)).filter((x) => changesOf(x)).length;
    return json({ ok: true, regraded, attempts: rows.length });
  }
  return null;
}
const changesOf = (r) => (r && r.meta ? r.meta.changes : r && r.changes) || 0;
// 확인 문제와 숙제의 저장 칸 (바깥 글자가 SQL 에 들어가지 않게 이 표에서만 골라요)
const QFIX = {
  quiz: { col: 'quiz', table: 'quiz_attempts', ver: 'quiz_ver' },
  hw: { col: 'homework', table: 'hw_attempts', ver: 'hw_ver' },
};

// 문법 정답을 선생님이 정했어요 (맞아요, 고치기): 그 문항의 알림을 닫아요
export const closeGrammarFlags = (env, qid, fixed, by) =>
  env.DB.prepare("UPDATE q_flags SET done_at = ?, done_by = ?, result = ? WHERE kind = 'gr' AND qid = ? AND done_at IS NULL").bind(now(), by, fixed ? 'fixed' : 'ok', qid);
