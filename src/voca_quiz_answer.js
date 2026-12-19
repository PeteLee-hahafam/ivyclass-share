import { KIND_LABEL, dueOf, recordReview, recordSessionAnswer } from '../public/assets/voca/core.js';
import { HttpError, json, safeParse, str } from './util.js';
import { QUIZ_ID } from './voca_quiz_finish.js';

export async function answerVocaQuiz(request, env, user) {
  if (user.role !== 'student') throw new HttpError(403, '답을 저장할 수 없어요.');
  const text = await request.text();
  if (text.length > 60000) throw new HttpError(413, '저장할 내용이 너무 커요.');
  const { quizId, itemNo, track, key, day, kind, ok, feedback, picked, retryCard, knownStudentAt } = safeParse(text, null) || {};
  if (typeof quizId !== 'string' || !QUIZ_ID.test(quizId) || !Number.isInteger(itemNo) || itemNo < 0 || itemNo >= 100
    || !['w', 's'].includes(track) || typeof key !== 'string' || !key || key.length > 1000
    || !Number.isSafeInteger(day) || typeof kind !== 'string' || !Object.hasOwn(KIND_LABEL, kind) || typeof ok !== 'boolean'
    || (feedback && (feedback.ok !== ok || !Number.isInteger(picked)
      || (!ok && (!retryCard?.retry || retryCard.k !== key || retryCard.itemNo != null))))) {
    throw new HttpError(400, '저장할 답이 올바르지 않아요.');
  }

  const sid = `u${user.id}`;
  const field = track === 's' ? 'scards' : 'cards';
  const slot = `$.${field}`;
  const identity = [user.id, quizId, itemNo];
  const stamp = crypto.randomUUID();
  const client = str(request.headers.get('X-Voca-Client'), 40) || null;
  const matched = 'SELECT 1 FROM voca_quiz_answers WHERE user_id = ? AND quiz_id = ? AND item_no = ? AND stamp = ?';
  for (let retry = 0; retry < 3; retry++) {
    const [saved, finished, student] = await env.DB.batch([
      env.DB.prepare('SELECT correct, card_key, track FROM voca_quiz_answers WHERE user_id = ? AND quiz_id = ? AND item_no = ?').bind(...identity),
      env.DB.prepare('SELECT 1 FROM voca_quiz_finishes WHERE user_id = ? AND quiz_id = ?').bind(user.id, quizId),
      env.DB.prepare(`SELECT updated_at, json_extract(data, '$.quizReview') AS version, json_extract(data, '$.qses') AS quiz,
        CASE WHEN updated_at IS NOT ? THEN data END AS data,
        (SELECT value FROM json_each(voca_docs.data, ?) WHERE key = ? AND type = 'object') AS card
        FROM voca_docs WHERE path = ?`).bind(knownStudentAt ?? null, slot, key, sid),
    ]);
    const current = student.results[0];
    const previous = safeParse(current?.card, null);
    const received = saved.results[0];
    const currentQuiz = safeParse(current?.quiz, null);
    if (received && (received.card_key !== key || received.track !== track)) {
      throw new HttpError(409, '이 화면에 나온 문항과 저장된 문항이 달라요. 화면을 새로 열어 주세요.', 'voca_quiz_question_changed');
    }
    if (received || finished.results[0]) {
      return json({ ok: true, replay: true, finished: !!finished.results[0], correct: received ? received.correct === 1 : null,
        card: previous, version: current?.version ?? null, at: current?.updated_at || 0,
        quiz: currentQuiz?.runId === quizId ? currentQuiz : null, student: safeParse(current?.data, null) });
    }

    const card = recordReview(previous, { day, ok, kind, mode: 'quiz' });
    let quiz = null;
    const item = currentQuiz?.q?.[currentQuiz.pos];
    if (feedback && currentQuiz?.runId === quizId && !currentQuiz.fin && !currentQuiz.fb
      && item?.itemNo === itemNo && item.k === key) {
      quiz = recordSessionAnswer(currentQuiz, { ...feedback, due: dueOf(card) }, picked, ok ? null : retryCard);
      delete quiz.rc;
    }
    const at = Date.now();
    const [answer, document] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO voca_quiz_answers (user_id, quiz_id, item_no, track, card_key, correct, stamp, at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM voca_quiz_finishes WHERE user_id = ? AND quiz_id = ?)
        AND COALESCE((SELECT updated_at FROM voca_docs WHERE path = ?), 0) = ? ON CONFLICT DO NOTHING`)
        .bind(...identity, track, key, Number(ok), stamp, at, user.id, quizId, sid, current?.updated_at || 0),
      env.DB.prepare(`INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src)
        SELECT ?, NULL, ?, ?, ?, ?, ? WHERE EXISTS (${matched}) ON CONFLICT(path) DO UPDATE SET
          data = json_set(CASE WHEN ? THEN json_set(voca_docs.data, '$.qses', json(?)) ELSE voca_docs.data END,
            ?, json_patch(json_patch(COALESCE(json_extract(voca_docs.data, ?), '{}'), json(?)), json(?)), '$.quizReview', ?),
          updated_at = MAX(voca_docs.updated_at + 1, excluded.updated_at), updated_by = excluded.updated_by, src = excluded.src
          RETURNING updated_at, CASE WHEN ? THEN data END AS data`)
        .bind(sid, user.id, JSON.stringify({ sid, cards: {}, scards: {}, [field]: { [key]: card }, quizReview: stamp }), at, user.id, client,
          ...identity, stamp, Number(!!quiz), JSON.stringify(quiz), slot, slot, JSON.stringify({ [key]: null }), JSON.stringify({ [key]: card }),
          stamp, Number((current?.updated_at || 0) !== knownStudentAt)),
    ]);
    if (answer.meta.changes) return json({ ok: true, replay: false, finished: false, correct: ok,
      card, quiz, version: stamp, at: document.results[0].updated_at, student: safeParse(document.results[0].data, null) });
  }
  throw new HttpError(409, '다른 화면에서 저장하고 있어요. 같은 답을 다시 눌러 주세요.', 'voca_quiz_answer_conflict');
}
