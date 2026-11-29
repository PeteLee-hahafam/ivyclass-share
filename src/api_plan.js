// 학생 레벨과 교재 (11/28 원장님 '레벨테스트 결과가 교재 배정과 학생 진도로 이어지게', 레벨 체계)
// - 영역(어휘, 문법, 리딩, 듣기, 라이팅)마다 출발 레벨(학년 수준 0~12)과 교재 하나를 선생님이 정해요.
//   공통 단계 하나로 모든 영역을 묶지 않아요 (GPT 로드맵 검토 278: 읽기는 앞서고 쓰기는 기초인 학생이 각각 맞는 교재를 받게).
// - 레벨테스트 결과(lt_sessions, 선생님 확인이 끝난 done)는 '추천'이고, 정하는 것은 선생님이에요. 자동으로 바꾸거나 올리지 않아요.
//   채점 중이거나 확인 전인 결과는 추천에도 쓰지 않아요 (빈 영역을 낮은 레벨로 치지 않게).
// - 바꿀 때마다 student_plan_log 에 그때 내용과 까닭을 남겨요 (이력).
// - 교재 목록은 레벨테스트 설정의 교재(lt_books, 없으면 기본 목록)를 같이 써요. 목록에 없는 이름도 직접 적을 수 있어요.
import { HttpError, json, readJson, str, int, now, getSettings } from './util.js';
import { LT_BOOKS_DEFAULT, LT_MOD_ORDER, ltOverall, ltPickBook } from './lt/core.js';

const booksOf = (s) => (Array.isArray(s.lt_books) && s.lt_books.length ? s.lt_books : LT_BOOKS_DEFAULT);
const safeParse = (t, d) => {
  try {
    return JSON.parse(t);
  } catch {
    return d;
  }
};

// 받은 값 정리: { areas: { voc: { lv, book }, ... } }. lv 는 0~12 정수나 null(안 정함), book 은 60자까지
export function cleanPlan(b) {
  const src = (b && b.areas && typeof b.areas === 'object' && b.areas) || {};
  const areas = {};
  for (const k of LT_MOD_ORDER) {
    const a = src[k];
    if (!a || typeof a !== 'object') continue;
    const lv = a.lv === null || a.lv === '' || a.lv === undefined ? null : Math.round(Number(a.lv));
    const book = String(a.book || '').trim().slice(0, 60);
    if ((lv === null || Number.isNaN(lv)) && !book) continue;
    areas[k] = { lv: lv === null || Number.isNaN(lv) ? null : Math.max(0, Math.min(12, lv)), book };
  }
  const ov = ltOverall(Object.fromEntries(Object.entries(areas).filter(([, a]) => a.lv != null).map(([k, a]) => [k, { level: a.lv }])));
  return { areas, overall: ov ? ov.level : null };
}

// 레벨테스트 결과로 만든 추천 (선생님이 '이대로 정하기'를 누를 때 채워 줘요)
export function suggestFrom(summary, books) {
  if (!summary || !summary.mods) return null;
  const areas = {};
  for (const k of LT_MOD_ORDER) {
    const lv = summary.mods[k];
    if (lv == null) continue;
    const b = ltPickBook(books, k, lv);
    areas[k] = { lv, book: b ? b.name : '' };
  }
  return Object.keys(areas).length ? { areas, overall: summary.overall ? summary.overall.level : null } : null;
}

export async function handlePlanAdmin(request, env, path, user) {
  if (path !== '/api/admin/plans' && !path.startsWith('/api/admin/plans/')) return null;
  const m = request.method;
  const url = new URL(request.url);

  // 반 학생 모두의 레벨과 교재, 레벨테스트 상태 (반 → 학생 표): ?class_id=
  // 학생 한 명이면 ?user_id= : 추천, 최근 결과, 이력, 교재 목록까지
  if (path === '/api/admin/plans' && m === 'GET') {
    const s = await getSettings(env);
    const books = booksOf(s);
    const uid = int(url.searchParams.get('user_id'));
    const cid = int(url.searchParams.get('class_id'));
    if (uid) {
      const st = await env.DB.prepare("SELECT id, name, grade, class_id FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
      if (!st) throw new HttpError(404, '학생을 찾을 수 없어요.');
      const [plan, lts, log, seen] = await env.DB.batch([
        env.DB.prepare('SELECT p.data, p.lt_id, p.updated_at, u.name AS by_name FROM student_plans p LEFT JOIN users u ON u.id = p.by_id WHERE p.user_id = ?').bind(uid),
        env.DB.prepare('SELECT id, status, summary, finished_at, created_at FROM lt_sessions WHERE user_id = ? ORDER BY COALESCE(finished_at, created_at) DESC LIMIT 5').bind(uid),
        env.DB.prepare('SELECT l.data, l.why, l.at, u.name AS by_name FROM student_plan_log l LEFT JOIN users u ON u.id = l.by_id WHERE l.user_id = ? ORDER BY l.at DESC LIMIT 10').bind(uid),
        // 다 본 아이비 그래머 강의: 숙제로 받지 않고 책 QR 로 본 것, 반을 옮기기 전에 본 것도 '지금 할 강'에 셈해요 (GPT PR664)
        env.DB.prepare("SELECT l.id, l.title, l.source, l.options, p.completed_at FROM progress p JOIN lectures l ON l.id = p.lecture_id WHERE p.user_id = ? AND p.completed_at IS NOT NULL AND l.source LIKE '%그래머%' LIMIT 400").bind(uid),
      ]);
      const p = plan.results[0];
      const done = lts.results.find((r) => r.status === 'done' && r.finished_at);
      const pending = lts.results.find((r) => r.status === 'scoring' || r.status === 'review' || r.status === 'running');
      const sm = done ? safeParse(done.summary, null) : null;
      return json({
        student: st,
        plan: p ? { ...safeParse(p.data, {}), lt_id: p.lt_id, updated_at: p.updated_at, by_name: p.by_name || '' } : null,
        lt: done ? { id: done.id, at: done.finished_at, summary: sm, suggest: suggestFrom(sm, books) } : null,
        // 더 새 응시가 아직 채점 중이거나 확인 전이면 알려요 (그 결과로는 아직 정하지 않아요)
        pending: pending && (!done || (pending.finished_at || pending.created_at) > done.finished_at) ? { id: pending.id, status: pending.status } : null,
        log: log.results.map((r) => ({ ...safeParse(r.data, {}), why: r.why || '', at: r.at, by_name: r.by_name || '' })),
        books: books.map((b) => ({ skill: b.skill, name: b.name, from: b.from, to: b.to })),
        done: seen.results.map((r) => ({ id: r.id, title: r.title, source: r.source, options: safeParse(r.options, {}), completed_at: r.completed_at })),
      });
    }
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const [plans, lts] = await env.DB.batch([
      env.DB.prepare("SELECT p.user_id, p.data, p.updated_at FROM student_plans p JOIN users u ON u.id = p.user_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1").bind(cid),
      env.DB.prepare("SELECT l.user_id, l.status, l.finished_at, l.created_at FROM lt_sessions l JOIN users u ON u.id = l.user_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1 ORDER BY COALESCE(l.finished_at, l.created_at) DESC").bind(cid),
    ]);
    const lt = {};
    for (const r of lts.results) if (!lt[r.user_id]) lt[r.user_id] = { status: r.status, at: r.finished_at || r.created_at };
    return json({
      plans: Object.fromEntries(plans.results.map((r) => [r.user_id, { ...safeParse(r.data, {}), updated_at: r.updated_at }])),
      lt,
    });
  }

  // 정하기, 바꾸기: { areas, why, lt_id }. areas 가 비면 지워요
  let mm;
  if ((mm = path.match(/^\/api\/admin\/plans\/(\d+)$/)) && m === 'PUT') {
    const uid = int(mm[1]);
    const st = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
    if (!st) throw new HttpError(404, '학생을 찾을 수 없어요.');
    const b = await readJson(request);
    const plan = cleanPlan(b);
    const why = str(b.why, 200);
    let ltId = int(b.lt_id) || null;
    if (ltId) {
      const ok = await env.DB.prepare("SELECT 1 FROM lt_sessions WHERE id = ? AND user_id = ? AND status = 'done'").bind(ltId, uid).first();
      if (!ok) ltId = null;
    }
    const t = now();
    const data = JSON.stringify(plan);
    if (!Object.keys(plan.areas).length) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM student_plans WHERE user_id = ?').bind(uid),
        env.DB.prepare('INSERT INTO student_plan_log (user_id, data, why, by_id, at) VALUES (?, ?, ?, ?, ?)').bind(uid, data, why || '지움', user.id, t),
      ]);
      return json({ ok: true, plan: null });
    }
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO student_plans (user_id, data, lt_id, by_id, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, lt_id = excluded.lt_id, by_id = excluded.by_id, updated_at = excluded.updated_at',
      ).bind(uid, data, ltId, user.id, t),
      env.DB.prepare('INSERT INTO student_plan_log (user_id, data, why, by_id, at) VALUES (?, ?, ?, ?, ?)').bind(uid, data, why, user.id, t),
    ]);
    return json({ ok: true, plan: { ...plan, lt_id: ltId, updated_at: t } });
  }
  return null;
}
