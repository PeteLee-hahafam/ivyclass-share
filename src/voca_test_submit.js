import { HttpError, json, safeParse, str } from './util.js';
import { hash, recordReview } from '../public/assets/voca/core.js';

const TEST_ID = /^[A-Za-z0-9_.~-]{1,80}$/;
const SUBMISSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY = 60 * 1024;
const MAX_ITEMS = 100;

function respond(result, student) {
  if (!student) return json(result);
  // 큰 학생 문서는 현재 화면과 판이 다를 때만, 데이터베이스가 준 JSON 그대로 돌려줘요.
  return new Response(`${JSON.stringify(result).slice(0, -1)},"student":${student}}`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// 응답 유실은 같은 제출 ID로 다시 보내요. 매 요청의 stamp는 달라서 새로 접수된 경우에만 두 문서를 써요.
export async function submitVocaTest(request, env, user) {
  if (user.role !== 'student' || !user.class_id) throw new HttpError(403, '시험을 낼 수 없어요.');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, '저장할 내용이 너무 커요.');
  const body = safeParse(text, null);
  const { testId, submissionId, itemsHash, day, answers, correct, secs, knownStudentAt } = body || {};
  if (typeof testId !== 'string' || !TEST_ID.test(testId)
    || typeof submissionId !== 'string' || !SUBMISSION_ID.test(submissionId)
    || !Number.isSafeInteger(day) || !Number.isSafeInteger(itemsHash) || !Array.isArray(answers)
    || !Array.isArray(correct) || !correct.length || correct.length > MAX_ITEMS
    || answers.length !== correct.length || correct.some((ok) => typeof ok !== 'boolean')) {
    throw new HttpError(400, '낼 답이 올바르지 않아요.');
  }

  const sid = `u${user.id}`;
  const path = `c${user.class_id}/tests/${testId}`;
  const attemptSlot = `$.attempts.${sid}`;
  const itemSlot = `CASE WHEN json_type(data, '$.per') = 'object' THEN '$.per.${sid}' ELSE '$.items' END`;
  const src = str(request.headers.get('X-Voca-Client'), 40) || null;
  const key = [user.id, path, submissionId];
  const stamp = crypto.randomUUID();
  const receipt = 'SELECT 1 FROM voca_test_submissions WHERE user_id = ? AND test_path = ? AND submission_id = ?';
  const received = () => env.DB.prepare(receipt).bind(...key).first();
  const readTest = () => env.DB.prepare(
    `SELECT json_extract(data, ${itemSlot}) AS items, COALESCE(json_extract(data, '$.track'), 'w') AS track,
       json_extract(data, ?) AS attempt, updated_at
     FROM voca_docs WHERE path = ? AND cid = ? AND json_valid(data)`,
  ).bind(attemptSlot, path, user.class_id).first();

  for (let retry = 0; retry < 3; retry++) {
    const replay = await received();
    const test = await readTest();
    if (!test) throw new HttpError(404, '시험을 찾을 수 없어요. 선생님이 지웠을 수 있어요.');
    const items = safeParse(test.items, []);
    const hasItems = Array.isArray(items) && items.every((it) => typeof it?.k === 'string' && it.k);
    if (!replay && (!hasItems || items.length !== correct.length || hash(JSON.stringify(items)) !== itemsHash)) {
      throw new HttpError(409, '시험 문항이 바뀌었어요. 시험을 다시 열어 주세요.', 'voca_test_changed');
    }
    const field = test.track === 's' ? 'scards' : 'cards';
    const cardKeys = JSON.stringify(hasItems ? [...new Set(items.map((it) => it.k))] : []);
    const student = await env.DB.prepare(
      `SELECT updated_at, json_extract(data, '$.testSubmission') AS submission,
       CASE WHEN ? AND updated_at IS NOT ? THEN data END AS data, (
         SELECT json_group_object(key, json(value))
         FROM json_each(voca_docs.data, ?)
         WHERE type = 'object' AND key IN (SELECT value FROM json_each(?))
       ) AS cards FROM voca_docs WHERE path = ? AND json_valid(data)`,
    ).bind(replay ? 1 : 0, Number.isSafeInteger(knownStudentAt) ? knownStudentAt : null, `$.${field}`, cardKeys, sid).first();
    const oldCards = safeParse(student?.cards, {});
    if (replay) {
      return respond({
        ok: true, replay: true, attempt: safeParse(test.attempt, null), testAt: test.updated_at,
        field, cards: oldCards, studentAt: student?.updated_at || 0, testSubmission: student?.submission,
      }, student?.data);
    }

    const score = correct.filter(Boolean).length;
    const attempt = { day, score, total: items.length, answers, secs: Number.isSafeInteger(secs) && secs >= 0 ? secs : 0 };
    if (body.fl && typeof body.fl === 'object' && !Array.isArray(body.fl)) {
      attempt.fl = body.fl;
      attempt.solid = Number.isSafeInteger(body.solid) ? Math.min(score, Math.max(0, body.solid)) : score;
    }
    const previous = safeParse(test.attempt, null);
    const validScore = (value) => Number.isSafeInteger(value) && value >= 0 && value <= items.length;
    if (previous?.total === items.length && validScore(previous.score)) {
      attempt.tries = Math.max(1, Number.isSafeInteger(previous.tries) ? previous.tries : 1) + 1;
      attempt.first = validScore(previous.first) ? previous.first : previous.score;
      attempt.best = Math.max(score, validScore(previous.best) ? previous.best : previous.score);
    }

    const cards = new Map(Object.entries(oldCards));
    for (const [index, item] of items.entries()) {
      const next = recordReview(cards.get(item.k), { day, ok: correct[index], mode: 'test' });
      if (next) cards.set(item.k, next);
    }
    const changedCards = Object.fromEntries(cards);
    const at = Date.now();
    const studentAt = student?.updated_at || 0;
    const sameStudent = 'COALESCE((SELECT updated_at FROM voca_docs WHERE path = ?), 0) = ?';
    const won = `EXISTS (${receipt} AND stamp = ?)`;
    const guarded = [...key, stamp];
    const [saved, scoreWrite, studentWrite] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO voca_test_submissions (user_id, test_path, submission_id, stamp, at)
         SELECT ?, ?, ?, ?, ? WHERE ${sameStudent} AND EXISTS (
           SELECT 1 FROM voca_docs WHERE path = ? AND cid = ? AND json_valid(data)
             AND json_extract(data, ?) IS ? AND json_extract(data, ${itemSlot}) IS ?
             AND COALESCE(json_extract(data, '$.track'), 'w') = ?
         ) ON CONFLICT DO NOTHING`,
      ).bind(...guarded, at, sid, studentAt, path, user.class_id, attemptSlot, test.attempt, test.items, test.track),
      env.DB.prepare(
        `UPDATE voca_docs
         SET data = json_set(
           CASE WHEN json_type(data, '$.attempts') = 'object' THEN data ELSE json_set(data, '$.attempts', json('{}')) END,
           ?, json(?)), updated_at = MAX(updated_at + 1, ?), updated_by = ?, src = ?
         WHERE path = ? AND ${won} RETURNING updated_at`,
      ).bind(attemptSlot, JSON.stringify(attempt), at, user.id, src, path, ...guarded),
      env.DB.prepare(
        `INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src)
         SELECT ?, NULL, ?, ?, ?, ?, ? WHERE ${won}
         ON CONFLICT(path) DO UPDATE SET
           data = json_set(voca_docs.data, ?, json_patch(COALESCE(json_extract(voca_docs.data, ?), '{}'), json(?)),
             '$.testSubmission', ?),
           updated_at = MAX(voca_docs.updated_at + 1, excluded.updated_at), updated_by = excluded.updated_by, src = excluded.src
         RETURNING updated_at, CASE WHEN ? THEN data END AS data`,
      ).bind(sid, user.id, JSON.stringify({ sid, cards: {}, scards: {}, [field]: changedCards, testSubmission: submissionId }),
        at, user.id, src, ...guarded, `$.${field}`, `$.${field}`, JSON.stringify(changedCards), submissionId, knownStudentAt === studentAt ? 0 : 1),
    ]);
    if (saved.meta.changes) {
      return respond({
        ok: true, attempt, testAt: scoreWrite.results[0].updated_at,
        field, cards: changedCards, studentAt: studentWrite.results[0].updated_at, testSubmission: submissionId,
      }, studentWrite.results[0].data);
    }
  }
  throw new HttpError(409, '다른 화면에서 저장하고 있어요. 같은 답을 다시 내 주세요.', 'voca_test_save_conflict');
}
