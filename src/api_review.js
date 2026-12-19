// 복습 퀴즈 (0030, 11/11): 강의를 다 본 뒤 날을 두고 그 강의의 확인 문제 몇 개를 다시 풀어요.
// - 왜: 한 번 풀고 끝내면 금방 잊어요. 며칠 간격으로 세 번쯤 다시 꺼내 보면 오래 남아요 (successive relearning, docs/IMPROVE.md)
// - 언제: 강의를 다 본 지 이틀, 일주일, 3주 뒤 (복습과 복습 사이는 이틀 넘게). 다 본 지 45일이 넘은 강의는 새로 시작하지 않아요
// - 무엇을: 강의마다 네 문항. 처음 확인 문제나 지난 복습에서 틀린 문항을 먼저, 나머지는 학생과 번째마다 다르게 고른 문항
// - 한 번에 강의 세 개까지 (열두 문항). 숙제는 아니에요: 학생 홈의 복습 칸에 뜨고, 남은 숙제 수에는 넣지 않아요
// - 원장님이 설정에서 끌 수 있어요 (review_quiz)
import { HttpError, json, readJson, int, now, safeParse, getSettings } from './util.js';
import { readQuiz, publicQuiz, gradeAll, reviewQuiz, isOk, attachPassages } from './quiz.js';
import { studentLectures } from './api_student.js';

const DAY = 86400;
export const REVIEW_GAPS = [2, 7, 21];
const MIN_GAP = 2 * DAY;
const FRESH = 45 * DAY;
const PER_LECTURE = 4;
const MAX_LECTURES = 3;

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

// 지금 복습할 강의들 (급한 차례). lectures: studentLectures 의 결과, reviews: 이 학생의 lec_reviews [{lecture_id, stage, created_at}]
export function dueReviews(lectures, reviews, t) {
  const by = new Map();
  for (const r of reviews || []) {
    const x = by.get(r.lecture_id) || { stage: 0, last: 0 };
    x.stage = Math.max(x.stage, r.stage);
    x.last = Math.max(x.last, r.created_at);
    by.set(r.lecture_id, x);
  }
  const out = [];
  for (const l of lectures || []) {
    if (!l.completed_at || !(l.quiz_n > 0)) continue;
    const done = by.get(l.id) || { stage: 0, last: 0 };
    const stage = done.stage + 1;
    if (stage > REVIEW_GAPS.length) continue;
    if (stage === 1 && t - l.completed_at > FRESH) continue;
    const due = Math.max(l.completed_at + REVIEW_GAPS[stage - 1] * DAY, done.last ? done.last + MIN_GAP : 0);
    if (due <= t) out.push({ lecture_id: l.id, stage, due_at: due, title: l.title, source: l.source || '' });
  }
  return out.sort((a, b) => a.due_at - b.due_at || a.lecture_id - b.lecture_id);
}

// 학생 홈에 보여 줄 복습할 강의 수 (원장님이 껐으면 0)
export async function reviewCount(env, me, lectures, t, on = true) {
  if (!on || !me || !me.id || !lectures.some((l) => l.completed_at && l.quiz_n > 0)) return 0;
  const { results } = await env.DB.prepare('SELECT lecture_id, stage, created_at FROM lec_reviews WHERE user_id = ?').bind(me.id).all();
  return dueReviews(lectures, results, t).length;
}

// 물을 문항 고르기: 틀렸던 문항 먼저, 나머지는 학생과 번째마다 다른 차례. 늘 같은 답이 나와요 (낼 때 서버가 다시 골라 맞춰 봐요)
function pickItems(quiz, wrong, uid, d) {
  const n = quiz.items.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  const key = (i) => hash(`${uid}:${d.lecture_id}:${d.stage}:${i}`);
  idx.sort((a, b) => (wrong.has(b) ? 1 : 0) - (wrong.has(a) ? 1 : 0) || key(a) - key(b));
  return idx.slice(0, Math.min(PER_LECTURE, n)).sort((a, b) => a - b);
}

// 이 학생이 지금 풀 복습 묶음: [{d(강의, 번째), quiz(그 강의 확인 문제), picks(문항 차례)}]
async function buildSets(env, me, t) {
  const lectures = await studentLectures(env, me);
  const mine = await env.DB.prepare('SELECT lecture_id, stage, quiz_ver, items, results, created_at FROM lec_reviews WHERE user_id = ?').bind(me.id).all();
  const due = dueReviews(lectures, mine.results, t).slice(0, MAX_LECTURES);
  if (!due.length) return [];
  const ids = due.map((d) => d.lecture_id);
  const marks = ids.map(() => '?').join(',');
  const [lec, att] = await env.DB.batch([
    env.DB.prepare(`SELECT id, quiz FROM lectures WHERE id IN (${marks})`).bind(...ids),
    env.DB.prepare(`SELECT lecture_id, quiz_ver, results FROM quiz_attempts WHERE user_id = ? AND lecture_id IN (${marks})`).bind(me.id, ...ids),
  ]);
  const quizOf = new Map(lec.results.map((r) => [r.id, readQuiz(r.quiz)]));
  const out = [];
  for (const d of due) {
    const quiz = quizOf.get(d.lecture_id);
    if (!quiz || !quiz.items || !quiz.items.length) continue;
    // 틀렸던 문항: 처음 확인 문제, 지난 복습 (문제가 새로 만들어져 판이 다르면 보지 않아요)
    const wrong = new Set();
    for (const a of att.results) {
      if (a.lecture_id !== d.lecture_id || a.quiz_ver !== quiz.ver) continue;
      (safeParse(a.results, []) || []).forEach((r, i) => !isOk(r) && wrong.add(i));
    }
    for (const r of mine.results) {
      if (r.lecture_id !== d.lecture_id || r.quiz_ver !== quiz.ver) continue;
      const its = safeParse(r.items, []) || [];
      (safeParse(r.results, []) || []).forEach((x, k) => (isOk(x) ? wrong.delete(its[k]) : wrong.add(its[k])));
    }
    out.push({ d, quiz, picks: pickItems(quiz, wrong, me.id, d) });
  }
  return out;
}

export async function handleReviewStudent(request, env, path, user, target) {
  if (path !== '/api/student/review') return null;
  const m = request.method;
  const me = target || user;
  const preview = user.role === 'admin';
  const s = await getSettings(env);
  if (!s.review_quiz || !me || !me.id || !me.class_id) return json({ sets: [], off: !s.review_quiz });
  const t = now();
  const sets = await buildSets(env, me, t);
  if (m === 'GET') {
    return json({
      sets: await Promise.all(sets.map(async ({ d, quiz, picks }) => {
        const own = picks.map((i) => quiz.items[i]);
        const items = await attachPassages(env, publicQuiz({ ver: quiz.ver, items: own }).items, own, () => d.lecture_id);
        return { lecture_id: d.lecture_id, stage: d.stage, title: d.title, source: d.source, ver: quiz.ver, items };
      })),
      gaps: REVIEW_GAPS,
    });
  }
  if (m === 'POST') {
    const b = await readJson(request);
    const posted = Array.isArray(b.sets) ? b.sets : [];
    const out = [];
    const stmts = [];
    for (const { d, quiz, picks } of sets) {
      const p = posted.find((x) => int(x.lecture_id) === d.lecture_id && int(x.stage) === d.stage);
      // 그 사이에 문제가 새로 만들어졌으면 그 강의는 다음에 다시 물어요
      if (!p || int(p.ver) !== quiz.ver) continue;
      const sub = { ver: quiz.ver, items: picks.map((i) => quiz.items[i]) };
      const g = gradeAll(sub, Array.isArray(p.answers) ? p.answers : []);
      out.push({ lecture_id: d.lecture_id, stage: d.stage, title: d.title, source: d.source, score: g.score, total: g.total, answers: g.answers, results: g.results, items: reviewQuiz(sub).items });
      if (!preview) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO lec_reviews (user_id, lecture_id, stage, quiz_ver, items, answers, results, score, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, lecture_id, stage) DO NOTHING`,
          ).bind(me.id, d.lecture_id, d.stage, quiz.ver, JSON.stringify(picks), JSON.stringify(g.answers), JSON.stringify(g.results), g.score, g.total, t),
        );
      }
    }
    if (!out.length) throw new HttpError(409, '복습할 문제가 바뀌었어요. 다시 열어 주세요.', 'review_changed');
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, preview, sets: out, score: out.reduce((a, x) => a + x.score, 0), total: out.reduce((a, x) => a + x.total, 0), stages: REVIEW_GAPS.length });
  }
  return null;
}
