import { HttpError, json, safeParse, str } from './util.js';

export const QUIZ_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCES = new Set(['today', 'learning', 'miss', 'all', 'again']);
const MAX_ITEMS = 100;
const MAX_RECENT = 40;

function summarizeAnswers(summary, answers) {
  const miss = new Set();
  const wrongItems = [];
  let first = 0;
  let best = 0;
  let consecutive = 0;
  let previous = -1;
  for (const row of answers) {
    if (row.correct) {
      first++;
      consecutive = row.item_no === previous + 1 ? consecutive + 1 : 1;
      best = Math.max(best, consecutive);
    } else {
      miss.add(row.card_key);
      wrongItems.push(row.item_no);
      consecutive = 0;
    }
    previous = row.item_no;
  }
  return { ...summary, first, best, miss: [...miss], wrongItems };
}

// 진행 중에 저장한 카드는 다시 채점하지 않아요. 완료 내역과 접수만 한 번에 반영해요.
export async function finishVocaQuiz(request, env, user) {
  if (user.role !== 'student') throw new HttpError(403, '퀴즈를 저장할 수 없어요.');
  const text = await request.text();
  if (text.length > 60000) throw new HttpError(413, '저장할 내용이 너무 커요.');
  const { quizId, result, fromAnswers } = safeParse(text, null) || {};
  const { day, track, src, n, first, best, miss } = result || {};
  if (typeof quizId !== 'string' || !QUIZ_ID.test(quizId) || !Number.isSafeInteger(day)
    || !['w', 's'].includes(track) || !SOURCES.has(src)
    || !Number.isInteger(n) || n < 1 || n > MAX_ITEMS
    || (fromAnswers !== true && (!Number.isInteger(first) || first < 0 || first > n
      || !Number.isInteger(best) || best < 0 || best > n
      || !Array.isArray(miss) || miss.length > n || miss.some((key) => typeof key !== 'string' || !key || key.length > 1000)))) {
    throw new HttpError(400, '퀴즈 결과가 올바르지 않아요.');
  }

  const sid = `u${user.id}`;
  const stamp = crypto.randomUUID();
  const at = Date.now();
  const device = str(request.headers.get('X-Voca-Client'), 40) || null;
  const summary = { day, track, src, n };
  const answerKey = [user.id, quizId];
  const receipt = 'SELECT 1 FROM voca_quiz_finishes WHERE user_id = ? AND quiz_id = ?';
  const won = `EXISTS (${receipt} AND stamp = ?)`;
  // 지금 진행 중인 퀴즈에만 완료 표시. 다른 기기에서 시작한 새 퀴즈는 그대로 둬요.
  const sameQuiz = `json_extract(voca_docs.data, '$.qses.runId') = ?`;
  const finished = `json_set(voca_docs.data, '$.qses.fin', json('true'),
    '$.qses.pos', json_array_length(voca_docs.data, '$.qses.q'), '$.qses.fb', NULL, '$.qses.picked', -1)`;
  const recent = `(
    SELECT json_group_array(json(value)) FROM (
      SELECT key, value FROM (
        SELECT key, value FROM json_each(voca_docs.data, '$.qlog')
        WHERE type = 'object' ORDER BY CAST(key AS INTEGER) DESC LIMIT ${MAX_RECENT - 1}
      ) ORDER BY CAST(key AS INTEGER)
    )
  )`;
  for (let retry = 0; retry < 3; retry++) {
    const received = await env.DB.prepare(receipt).bind(...answerKey).first();
    if (received) {
      const row = await env.DB.prepare(
        `SELECT updated_at, json_extract(data, '$.qlog') AS qlog FROM voca_docs WHERE path = ?`,
      ).bind(sid).first();
      const stored = safeParse(row?.qlog, []);
      const qlog = Array.isArray(stored) ? stored : [];
      return json({ ok: true, replay: true, result: qlog.find((item) => item.runId === quizId) || null, qlog, at: row?.updated_at || at });
    }
    const answers = (await env.DB.prepare(`SELECT item_no, track, card_key, correct FROM voca_quiz_answers
      WHERE user_id = ? AND quiz_id = ? ORDER BY item_no`).bind(...answerKey).all()).results;
    if (answers.some((answer) => answer.track !== track || answer.item_no >= n)) {
      throw new HttpError(409, '저장된 답과 퀴즈 문항이 달라요. 화면을 새로 열어 주세요.', 'voca_quiz_question_changed');
    }
    const results = fromAnswers === true || answers.length
      ? summarizeAnswers(summary, answers)
      : { ...summary, first, best, miss };
    const entry = { ...results, runId: quizId };
    const [accepted, updated] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO voca_quiz_finishes (user_id, quiz_id, stamp, at)
         SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM voca_quiz_answers WHERE user_id = ? AND quiz_id = ?) = ?
         ON CONFLICT DO NOTHING`,
      ).bind(...answerKey, stamp, at, ...answerKey, answers.length),
      env.DB.prepare(
        `INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src)
         SELECT ?, NULL, ?, ?, ?, ?, ? WHERE ${won}
         ON CONFLICT(path) DO UPDATE SET
           data = json_set(CASE WHEN ${sameQuiz} THEN ${finished} ELSE voca_docs.data END,
             '$.qlog', json_insert(${recent}, '$[#]', json(?)), '$.quizHistory', json('true')),
           updated_at = MAX(voca_docs.updated_at + 1, excluded.updated_at), updated_by = excluded.updated_by, src = excluded.src
         RETURNING updated_at, json_extract(data, '$.qlog') AS qlog`,
      ).bind(sid, user.id, JSON.stringify({ sid, cards: {}, scards: {}, qlog: [entry], quizHistory: true }),
        at, user.id, device, ...answerKey, stamp, quizId, JSON.stringify(entry)),
      env.DB.prepare(`DELETE FROM voca_quiz_answers WHERE user_id = ? AND quiz_id = ? AND ${won}`)
        .bind(...answerKey, ...answerKey, stamp),
    ]);
    if (accepted.meta.changes) {
      const row = updated.results[0];
      return json({ ok: true, replay: false, result: entry, qlog: safeParse(row.qlog, []), at: row.updated_at });
    }
  }
  throw new HttpError(409, '다른 화면에서 답을 저장 중이에요. 잠시 뒤 다시 눌러 주세요.', 'voca_quiz_finish_conflict');
}
