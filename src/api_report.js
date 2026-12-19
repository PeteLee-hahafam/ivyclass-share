import { isOwner } from './auth.js';
import { weeklyKeys } from './weekly_keys.js';
// 학습 보고서 (11/10): 주간, 월간으로 학생마다 A4 한 장. 선생님이 PDF 로 저장해 부모님께 보내요 (public/report.html)
// - 강의(리딩, 구문, 문법 강의와 확인 문제, 숙제, 모의고사 풀이), 듣기, 문법 문제지, 시험은 여기서 모아 보내요
// - 단어(아이비 보카마스터)는 학생 기록이 큰 문서라서 화면이 voca 문서로 계산해요 (voca/report.js)
// - 영역이 늘면 여기와 화면(report/page.js)에 칸을 하나씩 더하면 돼요
// - 선생님 한마디는 report_notes (학생, 기간마다 하나, 0022)
import { HttpError, json, readJson, int, now, getSettings, asgFor, safeParse, managerSecret } from './util.js';
import { REPORT_NOTE_LIMIT } from '../public/assets/report/draft.js';
import { dictHwReport } from './api_listen.js';

const PERIOD = /^(w\d{4}-\d{2}-\d{2}|m\d{4}-\d{2})$/;
const atKoreanMidnight = (t) => (t + 9 * 3600) % 86400 === 0;

export async function handleReportAdmin(request, env, path, user) {
  if (path !== '/api/admin/report' && !path.startsWith('/api/admin/report/')) return null;
  const m = request.method;
  const url = new URL(request.url);

  if (path === '/api/admin/report' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const from = int(url.searchParams.get('from'));
    const to = int(url.searchParams.get('to'));
    const period = String(url.searchParams.get('period') || '');
    const only = (url.searchParams.get('u') || '').split(',').map((x) => int(x)).filter(Boolean).slice(0, 80);
    if (!cid || !from || !to || to <= from || to - from > 40 * 86400) throw new HttpError(400, '반과 기간을 골라 주세요.');
    const cls = await env.DB.prepare('SELECT id, name FROM classes WHERE id = ?').bind(cid).first();
    if (!cls) throw new HttpError(404, '반을 찾을 수 없어요.');
    const inU = only.length ? ` AND u.id IN (${only.map(() => '?').join(',')})` : '';
    const U = (sql, ...b) => env.DB.prepare(sql).bind(...b, ...only);
    // 진행 중이면 과제판처럼 현재 숙제 판을 보고, 끝난 기간에는 끝나기 전에 낸 답을 써요.
    const t = now();
    const periodEnded = to <= t;
    const hwCriteria = periodEnded ? 'AND h.created_at < ?' : from <= t ? "AND h.hw_ver = json_extract(l.homework, '$.ver')" : '';
    const shelf = "json_extract(l.options, '$.shelf')";
    const kind = "json_extract(l.options, '$.kind')";   // 강의 종류 (11/30, lkind): 모의고사·부교재 강의 이름 앞 [풀이]·[내신] 꼬리표. 화면의 kind(리딩, 문법, 구문)와 다른 것
    // 날짜별 요약은 한국 시각 자정 경계인 주간·월간 보고서에서 사용해요.
    const useDictDays = atKoreanMidnight(from) && atKoreanMidnight(to);
    const [stu, watch, asg, quiz, hw, mock, listen, dict, dictDays, gram, exam, focus, notes, review, chunk, lt, plans, chunkDays] = await env.DB.batch([
      U(`SELECT u.id, u.name, u.school, u.grade FROM users u WHERE u.role = 'student' AND u.active = 1 AND u.class_id = ?${inU} ORDER BY u.name`, cid),
      // 이 기간에 본 강의 (마지막으로 본 때가 기간 안)
      U(`SELECT p.user_id, p.lecture_id, p.percent, p.watched, p.completed_at, p.updated_at, l.title, l.source, ${shelf} AS shelf, ${kind} AS lkind
           FROM progress p JOIN users u ON u.id = p.user_id JOIN lectures l ON l.id = p.lecture_id
          WHERE u.class_id = ? AND p.updated_at >= ? AND p.updated_at < ?${inU} ORDER BY p.updated_at`, cid, from, to),
      // 이 기간이 마감인 과제 (마감이 없으면 이 기간에 낸 과제). 받은 학생만
      U(`SELECT u.id AS user_id, a.lecture_id, a.due_at, a.created_at, l.title, l.source, ${shelf} AS shelf, ${kind} AS lkind, p.percent, p.completed_at, p.updated_at AS progress_at,
                json_extract(l.homework, '$.ver') AS hv,
                EXISTS (SELECT 1 FROM hw_attempts h WHERE h.user_id = u.id AND h.lecture_id = a.lecture_id ${hwCriteria}) AS hw
           FROM assignments a JOIN users u ON u.class_id = a.class_id AND u.role = 'student' AND u.active = 1
           JOIN lectures l ON l.id = a.lecture_id LEFT JOIN progress p ON p.user_id = u.id AND p.lecture_id = a.lecture_id
          WHERE a.class_id = ? AND ((a.due_at >= ? AND a.due_at < ?) OR (a.due_at IS NULL AND a.created_at >= ? AND a.created_at < ?)) AND ${asgFor('a', 'u.id')}${inU}
          ORDER BY COALESCE(a.due_at, a.created_at)`, ...(periodEnded ? [to] : []), cid, from, to, from, to),
      U(`SELECT q.user_id, q.lecture_id, q.score, q.total, q.updated_at AS at, l.title, l.source, ${shelf} AS shelf, ${kind} AS lkind
           FROM quiz_attempts q JOIN users u ON u.id = q.user_id JOIN lectures l ON l.id = q.lecture_id
          WHERE u.class_id = ? AND q.updated_at >= ? AND q.updated_at < ?${inU}`, cid, from, to),
      U(`SELECT h.user_id, h.lecture_id, h.score, h.total, h.updated_at AS at, l.title, l.source, ${shelf} AS shelf, ${kind} AS lkind
           FROM hw_attempts h JOIN users u ON u.id = h.user_id JOIN lectures l ON l.id = h.lecture_id
          WHERE u.class_id = ? AND h.updated_at >= ? AND h.updated_at < ?${inU}`, cid, from, to),
      U(`SELECT mo.user_id, mo.lecture_id, mo.score, mo.total, mo.submitted_at AS at, l.title, l.source, ${shelf} AS shelf, ${kind} AS lkind
           FROM mock_attempts mo JOIN users u ON u.id = mo.user_id JOIN lectures l ON l.id = mo.lecture_id
          WHERE u.class_id = ? AND mo.submitted_at >= ? AND mo.submitted_at < ?${inU}`, cid, from, to),
      U(`SELECT a.user_id, a.test_id, a.try_no, a.score, a.total, a.created_at AS at, t.title, t.kind, t.level
           FROM listen_attempts a JOIN users u ON u.id = a.user_id JOIN listen_tests t ON t.id = a.test_id
          WHERE u.class_id = ? AND a.created_at >= ? AND a.created_at < ?${inU} ORDER BY a.created_at`, cid, from, to),
      // hwu·dl·dp: 받아쓰기 숙제(#843) 단위와 기록. 아래에서 문항마다 줄여 hwq 로 보내고 원문 기록은 빼요
      U(`SELECT d.user_id, d.test_id, d.done, d.total, d.updated_at AS at, t.title, t.year, t.month, t.grade, t.level, t.kind,
                CASE WHEN json_valid(d.data) THEN json_extract(d.data, '$.hw') END AS hwu,
                CASE WHEN json_valid(d.data) THEN json_extract(d.data, '$.lines') END AS dl, CASE WHEN json_valid(d.data) THEN json_extract(d.data, '$.picks') END AS dp
           FROM listen_dict d JOIN users u ON u.id = d.user_id JOIN listen_tests t ON t.id = d.test_id
          WHERE u.class_id = ? AND d.updated_at >= ? AND d.updated_at < ?
            ${useDictDays ? 'AND NOT EXISTS (SELECT 1 FROM listen_dict_days sd WHERE sd.test_id = d.test_id AND sd.user_id = d.user_id)' : ''}${inU}`, cid, from, to),
      // 기간 안에 실제로 받아쓴 날을 모으고, 그 기간의 마지막 진행만 가져와요.
      U(`WITH work AS (
           SELECT sd.user_id, sd.test_id, MAX(sd.day) AS last_day, MAX(sd.checked_at) AS at,
                  GROUP_CONCAT(CASE WHEN sd.checked_at > 0 THEN sd.day END) AS days
             FROM users u JOIN listen_dict_days sd ON sd.user_id = u.id
            WHERE ? AND u.class_id = ? AND sd.day >= ? AND sd.day < ?${inU}
            GROUP BY sd.user_id, sd.test_id HAVING MAX(sd.checked_at) > 0
         )
         SELECT w.user_id, w.test_id, w.at, w.days, sd.done, sd.total, sd.summary, sd.legacy, t.title, t.year, t.month, t.grade, t.level, t.kind
           FROM work w JOIN listen_dict_days sd ON sd.test_id = w.test_id AND sd.user_id = w.user_id AND sd.day = w.last_day
           JOIN listen_tests t ON t.id = w.test_id ORDER BY w.at`, useDictDays ? 1 : 0, cid, from, to),
      U(`SELECT g.user_id, g.asg_id, g.score, g.total, g.first_score, g.tries, g.submitted_at AS at, s.title, s.mode, s.eval
           FROM gr_ans g JOIN users u ON u.id = g.user_id JOIN gr_asg s ON s.id = g.asg_id
          WHERE u.class_id = ? AND g.submitted_at >= ? AND g.submitted_at < ?${inU} ORDER BY g.submitted_at`, cid, from, to),
      U(`SELECT e.user_id, e.exam_id, e.score, e.total, e.created_at AS at, x.title
           FROM exam_attempts e JOIN users u ON u.id = e.user_id JOIN exams x ON x.id = e.exam_id
          WHERE u.class_id = ? AND e.created_at >= ? AND e.created_at < ?${inU} ORDER BY e.created_at`, cid, from, to),
      U(`SELECT f.user_id, COUNT(*) AS n FROM focus_events f JOIN users u ON u.id = f.user_id
          WHERE u.class_id = ? AND f.created_at >= ? AND f.created_at < ? AND f.undo IS NULL${inU} GROUP BY f.user_id`, cid, from, to),
      U(`SELECT r.user_id, r.note, r.updated_at FROM report_notes r JOIN users u ON u.id = r.user_id
          WHERE u.class_id = ? AND r.period = ?${inU}`, cid, PERIOD.test(period) ? period : ''),
      // 복습 퀴즈 (0030): 강의를 다 본 뒤 날을 두고 다시 푼 것
      U(`SELECT r.user_id, r.lecture_id, r.stage, r.score, r.total, r.created_at AS at FROM lec_reviews r JOIN users u ON u.id = r.user_id
          WHERE u.class_id = ? AND r.created_at >= ? AND r.created_at < ?${inU}`, cid, from, to),
      // 끊어 읽기 연습 (0031): 이 기간에 연습한 강의. 학생과 강의마다 한 줄이라 마지막으로 연습한 때로 봐요
      U(`SELECT c.user_id, c.lecture_id, c.runs, c.total, c.first_clean, c.clean, c.cz_total, c.cz_first, c.ord_total, c.ord_first, c.updated_at AS at FROM chunk_read c JOIN users u ON u.id = c.user_id
          WHERE u.class_id = ? AND c.updated_at >= ? AND c.updated_at < ?${inU}`, cid, from, to),
      // 영어 레벨 (11/28 원장님 '보고서에 레벨'): 이 기간 끝 전에 마친 레벨테스트. 채점이 끝났고(done) 선생님이 결과를 연 것(seen_at)만 넣어요.
      // done 은 자동 채점이 끝났다는 뜻이라 선생님 확인과 달라요 (GPT PR663 검수). 채점 중이거나 선생님이 아직 안 본 결과는 학부모 보고서에 넣지 않아요
      U(`SELECT l.user_id, l.summary, l.finished_at FROM lt_sessions l JOIN users u ON u.id = l.user_id
          WHERE u.class_id = ? AND l.status = 'done' AND l.seen_at IS NOT NULL AND l.finished_at IS NOT NULL AND l.finished_at < ?${inU} ORDER BY l.finished_at DESC`, cid, to),
      // 선생님이 정한 레벨과 교재 (0045, api_plan.js): 지금 것 (기간과 상관없이)
      U(`SELECT p.user_id, p.data FROM student_plans p JOIN users u ON u.id = p.user_id WHERE u.class_id = ?${inU}`, cid),
      // 구문 복습을 한 날 (0048, GPT #764): 그날·그 종류마다 한 줄이라 지난 기간을 다시 열어도 그 기간의 기록이 남아요
      U(`SELECT d.user_id, d.lecture_id, d.day, d.kind, d.n, d.fresh, d.first, d.at FROM chunk_days d JOIN users u ON u.id = d.user_id
          WHERE u.class_id = ? AND d.at >= ? AND d.at < ?${inU}`, cid, from, to),
    ]);
    const by = (rows) => {
      const out = {};
      for (const r of rows.results) {
        const { user_id: uid, ...rest } = r;
        (out[uid] = out[uid] || []).push(rest);
      }
      return out;
    };
    // 학생마다 가장 최근 결과와 그 앞 결과 하나 (레벨이 어떻게 바뀌었는지)
    const ltBy = {};
    for (const r of lt.results) {
      let sm = null;
      try {
        sm = JSON.parse(r.summary || 'null');
      } catch {
        sm = null;
      }
      if (!sm || !sm.overall) continue;
      const list = (ltBy[r.user_id] = ltBy[r.user_id] || []);
      if (list.length < 2) list.push({ at: r.finished_at, overall: sm.overall.level, cefr: sm.overall.cefr || '', mods: sm.mods || {} });
    }
    const asgRows = asg.results.map(({ progress_at, ...r }) => {
      const completed_at = periodEnded && r.completed_at >= to ? null : r.completed_at;
      const progress_unknown = periodEnded && !completed_at && progress_at >= to;
      const hw = !!r.hw;
      return { ...r, completed_at, percent: progress_unknown ? null : r.percent, progress_unknown, hw, done: !!completed_at && (r.hv == null || hw) };
    });
    const dictRows = dict.results.map(({ hwu, dl, dp, ...r }) => ({ ...r, hwq: hwu ? dictHwReport(hwu, dl, dp) : null }));
    for (const { days, summary, legacy, ...r } of dictDays.results) {
      dictRows.push({ ...r, days: days.split(',').map(Number), periodProgress: !legacy, hwq: safeParse(summary, null) });
    }
    return json({
      weekKeys: isOwner(user) && !only.length ? await weeklyKeys(user, await managerSecret(env), stu.results, period) : null,
      class: cls,
      ...(PERIOD.test(period) && period.startsWith('m') ? { academyPhone: (await getSettings(env)).academy_phone } : {}),
      from,
      to,
      students: stu.results,
      watch: by(watch),
      asg: by({ results: asgRows }),
      quiz: by(quiz),
      hw: by(hw),
      mock: by(mock),
      listen: by(listen),
      dict: by({ results: dictRows.sort((a, b) => a.at - b.at) }),
      grammar: by(gram),
      exam: by(exam),
      review: by(review),
      chunk: by(chunk),
      chunkDays: by(chunkDays),
      focus: Object.fromEntries(focus.results.map((r) => [r.user_id, r.n])),
      notes: Object.fromEntries(notes.results.map((r) => [r.user_id, r.note])),
      lt: ltBy,
      plans: Object.fromEntries(plans.results.map((r) => { try { return [r.user_id, JSON.parse(r.data)]; } catch { return [r.user_id, null]; } }).filter(([, v]) => v)),
    });
  }

  // 선생님 한마디 (학생, 기간마다 하나). 비우면 지워요
  if (path === '/api/admin/report/note' && m === 'PUT') {
    const b = await readJson(request);
    const uid = int(b.user_id);
    const period = String(b.period || '');
    if (!uid || !PERIOD.test(period)) throw new HttpError(400, '학생과 기간이 올바르지 않아요.');
    const note = String(b.note ?? '').trim();
    if (note.length > REPORT_NOTE_LIMIT) throw new HttpError(400, `선생님 한마디를 ${REPORT_NOTE_LIMIT.toLocaleString('ko-KR')}자로 줄여 주세요.`);
    const s = await env.DB.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
    if (!s) throw new HttpError(404, '학생을 찾을 수 없어요.');
    if (!note) await env.DB.prepare('DELETE FROM report_notes WHERE user_id = ? AND period = ?').bind(uid, period).run();
    else {
      await env.DB.prepare(
        'INSERT INTO report_notes (user_id, period, note, by_id, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, period) DO UPDATE SET note = excluded.note, by_id = excluded.by_id, updated_at = excluded.updated_at',
      )
        .bind(uid, period, note, user.id, now())
        .run();
    }
    return json({ ok: true });
  }
  return null;
}
