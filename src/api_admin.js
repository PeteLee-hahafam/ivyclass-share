import { HttpError, json, readJson, str, int, now, hashPassword, randomDigits, randomToken, getSettings, setSettings, sha256Hex, safeParse, logoUrl, logoVer, APP_ICONS, ICON_BG_KEYS, appIconKey, cleanStyle, LECTURE_LEVELS, LECTURE_SHELVES, LECTURE_KINDS, SOLVE_DEFAULT, asgFor, asgOnly, onlyOf, schoolKey, cleanSchools, schoolsOf, cleanMock, quietOf, PUSH_HOURS } from './util.js';
import { deleteLectureFiles, lectureLinks } from './media.js';
import { studentLectures } from './api_student.js';
import { cleanSummary, TASK_KINDS } from './api_engine.js';
import { readQuiz, reviewQuiz, autoGrade, isOk, attemptOut, setCell } from './quiz.js';
import { deleteLectureBank } from './api_bank.js';
import { ltNewCount, ltCleanup } from './api_lt.js';
import { requireOwner, isOwner } from './auth.js';
import { assignmentPush, pushStudents } from './push.js';
import { grSummaries } from './api_grammar_class.js';
import { homeworkItems, homeworkDueStmts, HOMEWORK_COUNT_SQL, homeworkCountBinds, vocaDay } from './homework.js';
import { FLAGS_COUNT_SQL } from './api_flags.js';
import { backupAt } from './api_backup.js';
import { chunkCount, chunkLecture } from './api_chunks.js';
import { shareStatus, shareAskCount } from './share.js';

const round2 = (x) => Math.round(Number(x) * 100) / 100;

function lectureOut(l) {
  if (!l) return null;
  const slots = safeParse(l.name_slots, []) || [];
  return {
    id: l.id,
    title: l.title,
    source: l.source,
    tool: l.tool,
    status: l.status,
    progress: l.progress,
    progress_msg: l.progress_msg,
    error: l.error,
    duration: l.duration,
    video_bytes: l.video_bytes,
    has_video: !!l.video_key,
    has_note: !!l.note_key,
    has_practice: !!l.practice_key,
    has_thumb: !!l.thumb_key,
    has_script: !!l.script,
    has_subtitle: !!l.subtitle_key,
    has_transcript: !!l.transcript,
    has_summary: !!l.summary,
    has_quiz: !!l.quiz,
    has_homework: !!l.homework,
    // 강의를 만든 선생님 이름 (목록과 오늘 화면은 creator_name 을 같이 읽어요)
    creator: l.creator_name || null,
    name_slots: Array.isArray(slots) ? slots.length : 0,
    created_at: l.created_at,
    updated_at: l.updated_at,
    done_at: l.done_at,
    // 만드는 중인 강의: 제작 엔진 소식이 끊긴 지 몇 초인지 (10분이 넘으면 화면에 '다시 시작' 단추)
    quiet: quietOf(l.status, l.engine_claimed_at || l.updated_at),
    options: safeParse(l.options, {}),
  };
}

// 편집 내용: 잘라낼 구간, 목차, 영상 위에 그린 그림
function cleanEdit(b, duration) {
  const D = Number(duration) > 0 ? Number(duration) : 6 * 3600;
  const cuts = (Array.isArray(b.cuts) ? b.cuts : [])
    .slice(0, 120)
    .map((c) => [round2(c && c[0]), round2(c && c[1])])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && s >= 0 && e > s + 0.2 && s < D)
    .map(([s, e]) => [s, Math.min(e, D)])
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const c of cuts) {
    const last = merged[merged.length - 1];
    if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
    else merged.push([...c]);
  }
  const chapters = (Array.isArray(b.chapters) ? b.chapters : [])
    .slice(0, 60)
    .map((c) => ({ t: Math.max(0, round2(c && c.t)), title: str(c && c.title, 60) }))
    .filter((c) => Number.isFinite(c.t) && c.title && c.t < D)
    .sort((a, b) => a.t - b.t);
  let budget = 60000;
  const strokes = [];
  for (const s of (Array.isArray(b.strokes) ? b.strokes : []).slice(0, 600)) {
    if (!s || !Array.isArray(s.p)) continue;
    const p = s.p.slice(0, 4000).map((v) => Math.max(0, Math.min(1000, Math.round(Number(v) || 0))));
    if (p.length < 4 || p.length % 2) continue;
    if ((budget -= p.length) < 0) break;
    const t = round2(s.t);
    if (!Number.isFinite(t) || t < 0 || t > D) continue;
    strokes.push({
      t,
      d: Math.max(0, Math.min(3600, round2(s.d) || 0)),
      c: /^#[0-9a-fA-F]{6}$/.test(String(s.c || '')) ? s.c : '#e5372b',
      w: Math.max(1, Math.min(40, int(s.w, 6))),
      k: s.k === 'hl' ? 'hl' : 'pen',
      p,
    });
  }
  strokes.sort((a, b) => a.t - b.t);
  return { cuts: merged, chapters, strokes };
}

// 학원 PC에서 한 번 실행하면 제작 엔진을 받아 설치하는 파일 (영문만 써요: 윈도우 명령 창이 한글을 잘못 읽을 수 있어요)
function installerBat(origin, code) {
  const ps = [
    '[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12',
    "$ProgressPreference='SilentlyContinue'",
    "$t=($env:IVY_CODE -split '\\.',3)[2]",
    "$f=Join-Path $env:TEMP 'ivy_engine_install.ps1'",
    "Invoke-WebRequest -UseBasicParsing -Headers @{Authorization=('Bearer '+$t)} -Uri ($env:IVY_ORIGIN+'/_engine/install.ps1') -OutFile $f",
    '& $f -Origin $env:IVY_ORIGIN -Code $env:IVY_CODE',
  ].join('; ');
  return [
    '@echo off',
    'setlocal',
    'title IvyEngine Setup',
    'echo.',
    'echo   Installing the lecture engine. Please wait...',
    'echo.',
    `set "IVY_ORIGIN=${origin}"`,
    `set "IVY_CODE=${code}"`,
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`,
    'if errorlevel 1 pause',
    'endlocal',
    '',
  ].join('\r\n');
}

function connectionCode(origin, token) {
  const b64 = btoa(origin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `ivy1.${b64}.${token}`;
}

// withPending: 아직 다 보지 않은 학생 이름도 함께 (알림 문구 복사에 써요)
// 과제 하나의 반 학생 현황: 강의를 다 봤는지, 확인 문제를 풀었는지, 숙제를 냈는지
// 완료는 강의를 다 보고 숙제까지 낸 것이에요 (숙제가 없는 강의는 다 보면 완료). 확인 문제는 점수 참고로만 보여요
// 고른 학생(list, 번호)과 고른 학교(schools, 맞춘 학교 이름) 학생 가운데 그 반의 지금 학생만 남겨요 (다른 반 학생이나 빠진 학생은 빼요)
async function classStudentIds(env, classId, list, schools = null) {
  const ids = new Set((Array.isArray(list) ? list : []).map((x) => int(x)).filter(Boolean).slice(0, 300));
  if (!ids.size && !schools) return [];
  const { results } = await env.DB.prepare("SELECT id, school FROM users WHERE role = 'student' AND active = 1 AND class_id = ?").bind(classId).all();
  return results.filter((r) => ids.has(r.id) || (schools && schools.includes(schoolKey(r.school)))).map((r) => r.id);
}

// 학교별로 낸 과제(assignments.schools)에 그 반의 같은 학교 학생을 더해요. 학생을 새로 넣거나 반, 학교를 고칠 때 불러요
// 새로 등록한 학생(0039 users.hw_from)은 등록한 뒤에 낸 과제만 받아요 (11/16 원장님: 같은 학교라도 기존 숙제가 바로 이어지지 않게)
// rows: [{ id, class_id, school }]. 무료 요금제 쿼리 수 한도 때문에 30명씩 한 문장으로 묶어요
async function joinSchoolAsg(env, rows) {
  const xs = rows.filter((r) => r.id && r.class_id && schoolKey(r.school));
  if (!xs.length) return;
  const qs = [];
  for (let i = 0; i < xs.length; i += 30) {
    const part = xs.slice(i, i + 30);
    qs.push(
      env.DB.prepare(
        `WITH v(uid, cid, sk) AS (VALUES ${part.map(() => '(?, ?, ?)').join(', ')})
         INSERT OR IGNORE INTO assignment_students (assignment_id, user_id)
         SELECT a.id, v.uid FROM v JOIN assignments a ON a.class_id = v.cid
          WHERE a.picked = 1 AND a.schools IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(a.schools) j WHERE j.value = v.sk)
            AND a.created_at >= COALESCE((SELECT nu.hw_from FROM users nu WHERE nu.id = v.uid), 0)`,
      ).bind(...part.flatMap((r) => [r.id, r.class_id, schoolKey(r.school)])),
    );
  }
  await env.DB.batch(qs);
}

async function classStats(env, lectureId, classId, withPending = false) {
  const v = await env.DB.prepare("SELECT json_extract(quiz, '$.ver') AS qv, json_extract(homework, '$.ver') AS hv FROM lectures WHERE id = ?").bind(lectureId).first();
  const qv = v && v.qv != null ? v.qv : null;
  const hv = v && v.hv != null ? v.hv : null;
  const binds = [];
  if (qv != null) binds.push(lectureId, qv);
  if (hv != null) binds.push(lectureId, hv);
  binds.push(lectureId, lectureId, classId, lectureId);
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.name, COALESCE(p.percent, 0) AS percent, p.completed_at IS NOT NULL AS watched,
            ${qv != null ? 'EXISTS (SELECT 1 FROM quiz_attempts q WHERE q.user_id = u.id AND q.lecture_id = ? AND q.quiz_ver = ?)' : '0'} AS quiz,
            ${hv != null ? 'EXISTS (SELECT 1 FROM hw_attempts h WHERE h.user_id = u.id AND h.lecture_id = ? AND h.hw_ver = ?)' : '0'} AS hw,
            EXISTS (SELECT 1 FROM push_subs ps WHERE ps.user_id = u.id) AS push, ha.seen_at, ha.push_at
       FROM users u LEFT JOIN progress p ON p.user_id = u.id AND p.lecture_id = ?
       LEFT JOIN hw_alerts ha ON ha.user_id = u.id AND ha.lecture_id = ?
      WHERE u.role = 'student' AND u.active = 1 AND u.class_id = ?
        AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.lecture_id = ? AND a.class_id = u.class_id AND NOT ${asgFor('a', 'u.id')})
      ORDER BY COALESCE(p.percent, 0), u.name`,
  )
    .bind(...binds)
    .all();
  // push: 앱 알림을 켠 학생, seen_at: 학생 앱에서 이 강의 경고 창을 본 때, push_at: 이 강의 알림을 받은 때
  const rows = results.map((r) => ({ id: r.id, name: r.name, percent: r.percent, watched: !!r.watched, quiz: !!r.quiz, hw: !!r.hw, push: !!r.push, seen_at: r.seen_at || null, push_at: r.push_at || null }));
  const isDone = (r) => r.watched && (hv == null || r.hw);
  const out = {
    total: rows.length,
    watched: rows.filter((r) => r.watched).length,
    quiz: qv != null ? rows.filter((r) => r.quiz).length : null,
    hw: hv != null ? rows.filter((r) => r.hw).length : null,
    done: rows.filter(isDone).length,
    partial: rows.filter((r) => r.percent > 0 && !r.watched).length,
    avg: rows.length ? Math.round(rows.reduce((a, r) => a + r.percent, 0) / rows.length) : 0,
    // 안 끝낸 학생 가운데 앱 알림을 켠 학생, 경고 창을 본 학생
    push: rows.filter((r) => !isDone(r) && r.push).length,
    seen: rows.filter((r) => !isDone(r) && r.seen_at).length,
  };
  if (withPending) out.pending = rows.filter((r) => !isDone(r)).slice(0, 60);
  return out;
}

// 과제 여러 개의 classStats 를 쿼리 한두 번으로 (오늘 화면과 과제 목록: 과제가 많아도 쿼리가 늘지 않게, 11/10).
// 고른 학생에게만 낸 과제(picked)는 받은 학생 이름도 같이 (to, 30명까지)
async function classStatsMany(env, asgs, withPending = false) {
  const out = new Map();
  const ids = asgs.map((a) => a.id);
  const rows = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT a.id AS aid, json_extract(l.quiz, '$.ver') AS qv, json_extract(l.homework, '$.ver') AS hv,
              u.id, u.name, COALESCE(p.percent, 0) AS percent, p.completed_at IS NOT NULL AS watched,
              EXISTS (SELECT 1 FROM quiz_attempts q WHERE q.user_id = u.id AND q.lecture_id = a.lecture_id AND q.quiz_ver = json_extract(l.quiz, '$.ver')) AS quiz,
              EXISTS (SELECT 1 FROM hw_attempts h WHERE h.user_id = u.id AND h.lecture_id = a.lecture_id AND h.hw_ver = json_extract(l.homework, '$.ver')) AS hw,
              EXISTS (SELECT 1 FROM push_subs ps WHERE ps.user_id = u.id) AS push, ha.seen_at, ha.push_at
         FROM assignments a JOIN lectures l ON l.id = a.lecture_id
         JOIN users u ON u.class_id = a.class_id AND u.role = 'student' AND u.active = 1 AND ${asgFor('a', 'u.id')}
         LEFT JOIN progress p ON p.user_id = u.id AND p.lecture_id = a.lecture_id
         LEFT JOIN hw_alerts ha ON ha.user_id = u.id AND ha.lecture_id = a.lecture_id
        WHERE a.id IN (${part.map(() => '?').join(',')})
        ORDER BY a.id, COALESCE(p.percent, 0), u.name`,
    )
      .bind(...part)
      .all();
    rows.push(...results);
  }
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.aid)) by.set(r.aid, []);
    by.get(r.aid).push(r);
  }
  for (const a of asgs) {
    const rs = by.get(a.id) || [];
    const qv = rs.length ? rs[0].qv : null;
    const hv = rs.length ? rs[0].hv : null;
    const list = rs.map((r) => ({ id: r.id, name: r.name, percent: r.percent, watched: !!r.watched, quiz: qv != null && !!r.quiz, hw: hv != null && !!r.hw, push: !!r.push, seen_at: r.seen_at || null, push_at: r.push_at || null }));
    const isDone = (r) => r.watched && (hv == null || r.hw);
    const st = {
      total: list.length,
      watched: list.filter((r) => r.watched).length,
      quiz: qv != null ? list.filter((r) => r.quiz).length : null,
      hw: hv != null ? list.filter((r) => r.hw).length : null,
      done: list.filter(isDone).length,
      partial: list.filter((r) => r.percent > 0 && !r.watched).length,
      avg: list.length ? Math.round(list.reduce((t, r) => t + r.percent, 0) / list.length) : 0,
      push: list.filter((r) => !isDone(r) && r.push).length,
      seen: list.filter((r) => !isDone(r) && r.seen_at).length,
    };
    if (withPending) st.pending = list.filter((r) => !isDone(r)).slice(0, 60);
    if (a.picked) st.to = list.map((r) => r.name).sort((x, y) => x.localeCompare(y, 'ko')).slice(0, 30);
    out.set(a.id, st);
  }
  return out;
}

// 오늘 화면 과제 차례: 마감 전 과제는 마감이 가까운 것부터, 마감 없는 과제, 마감 지난 과제는 최근에 지난 것부터
const asgOrder = (t) => (a, b) => {
  const late = (x) => (x.due_at && x.due_at < t ? 1 : 0);
  return late(a) - late(b) || (late(a) ? b.due_at - a.due_at : (a.due_at || 9999999999) - (b.due_at || 9999999999)) || b.created_at - a.created_at;
};

export async function handleAdmin(request, env, path, user) {
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  // ---------------------------------------------------------------- 대시보드
  if (path === '/api/admin/dashboard' && m === 'GET') {
    const s = await getSettings(env);
    const engine = { last_seen: s.engine_last_seen, info: s.engine_info, connected: !!s.engine_token_hash };
    const counts = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users WHERE role = 'student' AND active = 1) AS students,
              (SELECT COUNT(*) FROM classes WHERE archived = 0) AS classes,
              (SELECT COUNT(*) FROM lectures WHERE status = 'done') AS lectures,
              (SELECT COUNT(*) FROM lectures WHERE status IN ('queued','scripting','render_queued','rendering')) AS working,
              (SELECT COUNT(*) FROM lectures WHERE status = 'review') AS review,
              ${FLAGS_COUNT_SQL} AS flags`,
    ).first();
    counts.lt_new = await ltNewCount(env);
    // 원장님 학원이 보낸 자료 신청 (형님 사이트, 원장님만 허락해요)
    counts.share_asks = isOwner(user) ? await shareAskCount(env) : 0;
    // 위쪽 메뉴의 숫자와 엔진 표시만 필요할 때 (화면을 옮길 때마다 불러요)
    if (url.searchParams.get('lite')) return json({ counts, engine });
    await ltCleanup(env);
    const jobs = await env.DB.prepare(
      `SELECT l.*, (SELECT u.name FROM users u WHERE u.id = l.created_by) AS creator_name
         FROM lectures l WHERE l.status IN ('queued','scripting','review','render_queued','rendering','failed') ORDER BY l.updated_at DESC LIMIT 12`,
    ).all();
    // 과제: 마감 전 과제와 마감 없는 과제는 모두, 마감 지난 과제는 지난 7일 것만 (11/10: 예전에는 마감이 이른 8개까지만 보내서
    // 마감 지난 과제가 자리를 차지하고 새로 낸 과제가 안 보였어요). 쿼리는 과제 수와 상관없이 한두 번이에요 (classStatsMany)
    const t0 = now();
    const asg = await env.DB.prepare(
      `SELECT a.*, ${asgOnly()} AS only_ids, l.title, l.source, l.duration, json_extract(l.options, '$.shelf') AS shelf, json_extract(l.options, '$.mock') AS mock, json_extract(l.options, '$.kind') AS kind,
              c.name AS class_name, c.color AS class_color FROM assignments a
         JOIN lectures l ON l.id = a.lecture_id JOIN classes c ON c.id = a.class_id
        WHERE c.archived = 0 AND a.closed_at IS NULL AND l.status = 'done' AND (a.due_at IS NULL OR a.due_at > ?)
        ORDER BY (a.due_at IS NOT NULL AND a.due_at < ?), COALESCE(a.due_at, 9999999999), a.created_at DESC LIMIT 120`,
    )
      .bind(t0 - 7 * 86400, t0)
      .all();
    const stats = await classStatsMany(env, asg.results, true);
    const assignments = asg.results.map(({ only_ids, mock, shelf, ...a }) => ({
      ...a,
      only: onlyOf(only_ids),
      schools: schoolsOf(a.schools),
      // 묶어 보기(같은 시험, 같은 과)에 쓰는 강의 자료실과 모의고사 정보 (화면 shelf.js mockOf 가 읽어요)
      options: { shelf: shelf || undefined, mock: safeParse(mock, null) || undefined },
      stats: stats.get(a.id),
    }));
    // 아이비 그래머 숙제(앱에서 푸는 문제지)도 같은 과제 목록에 (gr: true, id 는 'g번호'). 문법 표가 없거나 오류면 강의 과제만
    try {
      const gq = await env.DB.prepare(
        `SELECT a.id, a.set_id, a.class_id, a.title, a.qids, a.mode, a.due_at, a.created_at, a.closed_at, a.only_ids, a.schools, a.per_q, a.master, a.parent_id, a.eval, c.name AS class_name, c.color AS class_color
           FROM gr_asg a JOIN classes c ON c.id = a.class_id
          WHERE c.archived = 0 AND a.closed_at IS NULL AND a.hidden_at IS NULL AND a.mode = 'app' AND a.parent_id IS NULL AND (a.due_at IS NULL OR a.due_at > ?)
          ORDER BY (a.due_at IS NOT NULL AND a.due_at < ?), COALESCE(a.due_at, 9999999999), a.created_at DESC LIMIT 60`,
      )
        .bind(t0 - 7 * 86400, t0)
        .all();
      const sums = await grSummaries(env, gq.results);
      sums.forEach((x, i) => assignments.push({ ...x, id: `g${x.id}`, gr_id: x.id, gr: true, picked: x.only || x.schools ? 1 : 0, class_name: gq.results[i].class_name, class_color: gq.results[i].class_color, stats: { total: x.total, done: x.done, pending: x.pending, ...(x.to ? { to: x.to } : {}) } }));
    } catch (e) {
      console.log('dashboard grammar', String(e));
    }
    // 듣기 숙제와 단어 시험 (11/11): 듣기는 강의 과제처럼, 단어 시험은 마감이 있으면 마감 지나고 7일까지, 마감이 없으면 낸 지 14일까지
    let vocaMore = false;
    try {
      const hw = await homeworkItems(env, { since: t0 - 7 * 86400, vSince: t0 - 7 * 86400, vDay: vocaDay(t0) - 14 });
      assignments.push(...hw.list);
      vocaMore = !!hw.voca_next;
    } catch (e) {
      console.log('dashboard homework', String(e));
    }
    assignments.sort(asgOrder(t0));
    const recent = await env.DB.prepare(
      `SELECT p.percent, p.updated_at, p.completed_at, u.name AS student, u.id AS user_id, u.class_id, l.title, l.source, l.id AS lecture_id, json_extract(l.options, '$.shelf') AS shelf, json_extract(l.options, '$.kind') AS kind, c.name AS class_name
         FROM progress p JOIN users u ON u.id = p.user_id JOIN lectures l ON l.id = p.lecture_id LEFT JOIN classes c ON c.id = u.class_id
        ORDER BY p.updated_at DESC LIMIT 10`,
    ).all();
    return json({
      counts,
      jobs: jobs.results.map(lectureOut),
      assignments,
      voca_more: vocaMore,
      recent: recent.results,
      engine,
      academy_name: s.academy_name,
      // 복구 코드는 원장님만 만들어요 (더한 선생님 화면에는 알림을 띄우지 않아요)
      recovery_ready: isOwner(user) ? s.recovery_at > 0 : null,
      // 기록을 마지막으로 내려받은 때 (원장님만, 0 이면 아직 없어요). 오래되면 오늘 화면이 알려 줘요 (api_backup.js)
      backup_at: isOwner(user) ? await backupAt(env) : null,
    });
  }

  // ---------------------------------------------------------------- 반
  if (path === '/api/admin/classes' && m === 'GET') {
    // 과제 수: 강의 과제(목록에서 지운 것 빼고), 문법 숙제(다시 풀기 회차는 빼고), 듣기 숙제와 단어 시험(반 → 과제에 보이는 것)
    const { results } = await env.DB.prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.class_id = c.id AND u.role = 'student' AND u.active = 1) AS students,
              (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.closed_at IS NULL)
                + (SELECT COUNT(*) FROM gr_asg g WHERE g.class_id = c.id AND g.parent_id IS NULL AND g.hidden_at IS NULL)
                + ${HOMEWORK_COUNT_SQL} AS assignments
         FROM classes c WHERE c.archived = 0 ORDER BY c.name`,
    )
      .bind(...homeworkCountBinds(now()))
      .all();
    return json({ classes: results });
  }
  if (path === '/api/admin/classes' && m === 'POST') {
    const b = await readJson(request);
    const name = str(b.name, 40);
    if (!name) throw new HttpError(400, '반 이름을 적어 주세요.');
    const r = await env.DB.prepare('INSERT INTO classes (name, note, color, created_at) VALUES (?, ?, ?, ?)').bind(name, str(b.note, 200), str(b.color, 20), now()).run();
    return json({ id: r.meta.last_row_id });
  }
  if ((mm = path.match(/^\/api\/admin\/classes\/(\d+)$/))) {
    const id = int(mm[1]);
    if (m === 'PUT') {
      const b = await readJson(request);
      const name = str(b.name, 40);
      if (!name) throw new HttpError(400, '반 이름을 적어 주세요.');
      await env.DB.prepare('UPDATE classes SET name = ?, note = ?, color = ? WHERE id = ?').bind(name, str(b.note, 200), str(b.color, 20), id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('UPDATE classes SET archived = 1 WHERE id = ?').bind(id),
        env.DB.prepare('UPDATE users SET class_id = NULL WHERE class_id = ?').bind(id),
        env.DB.prepare('DELETE FROM assignment_students WHERE assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)').bind(id),
        env.DB.prepare('DELETE FROM assignments WHERE class_id = ?').bind(id),
        env.DB.prepare('DELETE FROM exam_classes WHERE class_id = ?').bind(id),
      ]);
      return json({ ok: true });
    }
  }

  // ---------------------------------------------------------------- 학생
  if (path === '/api/admin/students' && m === 'GET') {
    const cid = url.searchParams.get('class_id');
    const where = ["u.role = 'student'", 'u.active = 1'];
    const binds = [];
    if (cid === 'none') where.push('u.class_id IS NULL');
    else if (cid) {
      where.push('u.class_id = ?');
      binds.push(int(cid));
    }
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.login_id, u.name, u.call_name, u.class_id, u.school, u.grade, u.memo, u.created_at, u.last_login_at, u.hw_from, c.name AS class_name,
              (SELECT COUNT(*) FROM assignments a JOIN lectures l ON l.id = a.lecture_id WHERE a.class_id = u.class_id AND l.status = 'done' AND ${asgFor('a', 'u.id')}) AS assigned,
              (SELECT COUNT(*) FROM progress p JOIN assignments a ON a.lecture_id = p.lecture_id AND a.class_id = u.class_id
                 WHERE p.user_id = u.id AND p.completed_at IS NOT NULL AND ${asgFor('a', 'u.id')}) AS completed,
              (SELECT MAX(p.updated_at) FROM progress p WHERE p.user_id = u.id) AS last_watch_at
         FROM users u LEFT JOIN classes c ON c.id = u.class_id
        WHERE ${where.join(' AND ')} ORDER BY c.name, u.name`,
    )
      .bind(...binds)
      .all();
    return json({ students: results });
  }
  if (path === '/api/admin/students' && m === 'POST') {
    const b = await readJson(request);
    const rows = Array.isArray(b.students) ? b.students : [b];
    // old_hw: 이 반에 이미 낸 숙제도 받아요 (끄면 지금부터 낸 숙제만, 0039)
    const oldHw = b.old_hw === true;
    const t0 = now();
    const created = [];
    for (const r of rows.slice(0, 200)) {
      const name = str(r.name, 40);
      if (!name) continue;
      let login_id = str(r.login_id, 40);
      if (login_id && !/^[A-Za-z0-9_.-]{2,40}$/.test(login_id)) throw new HttpError(400, `${name}: 아이디는 영문, 숫자로 정해 주세요.`);
      if (!login_id) {
        for (let i = 0; i < 20; i++) {
          const cand = `s${randomDigits(5)}`;
          const ex = await env.DB.prepare('SELECT 1 FROM users WHERE login_id = ?').bind(cand).first();
          if (!ex) {
            login_id = cand;
            break;
          }
        }
      } else {
        const ex = await env.DB.prepare('SELECT 1 FROM users WHERE login_id = ?').bind(login_id).first();
        if (ex) throw new HttpError(409, `아이디 ${login_id}는 이미 쓰고 있어요.`);
      }
      const password = str(r.password, 40) || randomDigits(4);
      const { hash, salt } = await hashPassword(password);
      const res = await env.DB.prepare(
        "INSERT INTO users (role, login_id, name, call_name, pw_hash, pw_salt, class_id, school, grade, memo, created_at, hw_from) VALUES ('student', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(login_id, name, str(r.call_name, 20) || null, hash, salt, int(r.class_id), str(r.school, 40), str(r.grade, 20), str(r.memo, 300), t0, oldHw ? null : t0)
        .run();
      created.push({ id: res.meta.last_row_id, name, login_id, password, class_id: int(r.class_id), school: str(r.school, 40) });
    }
    // 이미 낸 숙제도 받게 넣은 학생만 학교별로 낸 예전 과제를 받아요 (나머지는 joinSchoolAsg 가 걸러요)
    await joinSchoolAsg(env, created);
    return json({ created: created.map(({ id, name, login_id, password }) => ({ id, name, login_id, password })) });
  }
  if ((mm = path.match(/^\/api\/admin\/students\/(\d+)$/))) {
    const id = int(mm[1]);
    if (m === 'PUT') {
      const b = await readJson(request);
      const name = str(b.name, 40);
      if (!name) throw new HttpError(400, '이름을 적어 주세요.');
      const login_id = str(b.login_id, 40);
      if (!/^[A-Za-z0-9_.-]{2,40}$/.test(login_id)) throw new HttpError(400, '아이디는 영문, 숫자로 정해 주세요.');
      const ex = await env.DB.prepare('SELECT id FROM users WHERE login_id = ? AND id != ?').bind(login_id, id).first();
      if (ex) throw new HttpError(409, `아이디 ${login_id}는 이미 쓰고 있어요.`);
      await env.DB.prepare("UPDATE users SET name = ?, call_name = ?, login_id = ?, class_id = ?, school = ?, grade = ?, memo = ? WHERE id = ? AND role = 'student'")
        .bind(name, str(b.call_name, 20) || null, login_id, int(b.class_id), str(b.school, 40), str(b.grade, 20), str(b.memo, 300), id)
        .run();
      // 등록하기 전에 낸 숙제도 받을지 (0039). 끄면 등록한 때부터 낸 숙제만 받아요. 이미 풀기 시작한 숙제는 그대로 보여요
      if (typeof b.old_hw === 'boolean') {
        await env.DB.prepare("UPDATE users SET hw_from = CASE WHEN ? = 1 THEN NULL ELSE COALESCE(hw_from, created_at) END WHERE id = ? AND role = 'student'").bind(b.old_hw ? 1 : 0, id).run();
      }
      // 반이나 학교를 고치면 그 반에 학교별로 낸 과제도 받아요
      await joinSchoolAsg(env, [{ id, class_id: int(b.class_id), school: str(b.school, 40) }]);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET active = 0, login_id = login_id || '#' || id WHERE id = ? AND role = 'student'").bind(id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
        env.DB.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(id),
      ]);
      return json({ ok: true });
    }
  }
  if ((mm = path.match(/^\/api\/admin\/students\/(\d+)\/password$/)) && m === 'POST') {
    const id = int(mm[1]);
    const b = await readJson(request);
    const password = str(b.password, 40) || randomDigits(4);
    const { hash, salt } = await hashPassword(password);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ? AND role = 'student'").bind(hash, salt, id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    ]);
    return json({ password });
  }
  if ((mm = path.match(/^\/api\/admin\/students\/(\d+)\/progress$/)) && m === 'GET') {
    const id = int(mm[1]);
    const u = await env.DB.prepare("SELECT u.*, c.name AS class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.id = ? AND u.role = 'student'").bind(id).first();
    if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
    const lectures = await studentLectures(env, u);
    return json({ student: { id: u.id, name: u.name, login_id: u.login_id, class_id: u.class_id, class_name: u.class_name, last_login_at: u.last_login_at }, lectures });
  }

  // ---------------------------------------------------------------- 강의
  if (path === '/api/admin/lectures' && m === 'GET') {
    const st = url.searchParams.get('status');
    const q = str(url.searchParams.get('q'), 80);
    const where = [];
    const binds = [];
    const WORKING = ['queued', 'scripting', 'render_queued', 'rendering'];
    if (st === 'working') where.push(`status IN (${WORKING.map(() => '?').join(',')})`), binds.push(...WORKING);
    else if (st) where.push('status = ?'), binds.push(st);
    if (q) where.push('(title LIKE ? OR source LIKE ?)'), binds.push(`%${q}%`, `%${q}%`);
    const { results } = await env.DB.prepare(
      `SELECT l.*, (SELECT COUNT(*) FROM assignments a WHERE a.lecture_id = l.id) AS assigned_classes, (SELECT u.name FROM users u WHERE u.id = l.created_by) AS creator_name
         FROM lectures l ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.updated_at DESC LIMIT 300`,
    )
      .bind(...binds)
      .all();
    return json({ lectures: results.map((l) => ({ ...lectureOut(l), assigned_classes: l.assigned_classes })) });
  }
  // 이미 만든 강의 찾기 (11/23 원장님 '기존에 만든 걸 모르고 다시 만들 때가 있다'): 새 강의를 만들기 전에 같은 지문이나 같은 제목·출처의 강의가 있는지 알려 줘요
  // - 같은 지문이라도 강의 종류가 다르면(모의고사 풀이와 내신 대비) 다른 강의라 알리지 않아요 (11/23 원장님 '둘 접근법이 다르니 따로')
  // - 지문은 글자와 숫자만 남겨 비교해요. 똑같으면(20자 넘게) 같은 지문, 60자 넘는 글은 한쪽이 다른 쪽을 거의 다 품거나 다섯 낱말 묶음이 70% 넘게 겹쳐도 같은 지문
  // - 한 번에 12개까지 봐요. 더 많으면 화면이 12개씩 나눠 모두 물어요 (돌아온 수가 보낸 수와 같은지 화면이 확인해요)
  if (path === '/api/admin/lectures/similar' && m === 'POST') {
    const b = await readJson(request);
    const raw = Array.isArray(b.items) ? b.items : [b];
    if (raw.length > 12) throw new HttpError(400, '한 번에 12개까지 확인해요.');
    const items = raw.map((x) => ({ title: str(x && x.title, 120).trim(), source: str(x && x.source, 120).trim(), passage: str(x && x.passage, 12000), kind: LECTURE_KINDS.includes(x && x.kind) ? x.kind : '' }));
    const norm = (t) => String(t || '').toLowerCase().replace(/[^0-9a-z\uac00-\ud7a3]+/g, ' ').trim();
    const grams = (t) => { const w = norm(t).split(' ').filter(Boolean); const g = new Set(); for (let i = 0; i + 5 <= w.length; i++) g.add(w.slice(i, i + 5).join(' ')); return g; };
    const { results } = await env.DB.prepare("SELECT id, title, source, passage, status, created_at, json_extract(options, '$.kind') AS kind FROM lectures WHERE status != 'failed' ORDER BY id DESC LIMIT 3000").all();
    const flat = results.map((l) => ({ l, np: norm(l.passage).replace(/ /g, ''), nt: norm(l.title), ns: norm(l.source) }));
    const cache = new Map();
    const out = items.map((it) => {
      const np = norm(it.passage).replace(/ /g, '');
      const gp = np.length >= 60 ? grams(it.passage) : null;
      const nt = norm(it.title), ns = norm(it.source);
      const hits = [];
      for (const { l, np: lp, nt: lt, ns: ls } of flat) {
        if (it.kind && l.kind && it.kind !== l.kind) continue;
        let why = '';
        if (np.length >= 20 && np === lp) why = '같은 지문';
        else if (np.length >= 60 && lp.length >= 60) {
          const short = Math.min(np.length, lp.length) / Math.max(np.length, lp.length);
          if (short >= 0.8 && (np.includes(lp) || lp.includes(np))) why = '거의 같은 지문';
          else if (gp && gp.size >= 4) {
            if (!cache.has(l.id)) cache.set(l.id, grams(l.passage));
            const gl = cache.get(l.id);
            let n = 0;
            for (const g of gp) if (gl.has(g)) n++;
            if (n / Math.min(gp.size, gl.size || 1) >= 0.7) why = '대부분 같은 지문';
          }
        }
        if (!why && nt && ns && lt === nt && ls === ns) why = '같은 제목과 출처';
        if (why) hits.push({ id: l.id, title: l.title, source: l.source || '', status: l.status, created_at: l.created_at, kind: l.kind || '', why });
        if (hits.length >= 5) break;
      }
      return hits;
    });
    return json({ items: out, n: out.length });
  }
  if (path === '/api/admin/lectures' && m === 'POST') {
    const b = await readJson(request);
    const manual = !!b.manual;
    let title = str(b.title, 120);
    const autoTitle = !title && !manual;
    // 강의 종류 (문법, 대화문은 지문이 아니라 자료를 받아요)
    const kindIn = LECTURE_KINDS.includes(b.options?.kind) ? b.options.kind : '';
    const freeKind = /^gr_/.test(kindIn) || kindIn === 'ms_dialogue';
    if (autoTitle) title = /^gr_/.test(kindIn) ? '새 문법 강의' : kindIn === 'ms_dialogue' ? '새 대화문 강의' : '새 지문 강의';
    if (!title) throw new HttpError(400, '강의 제목을 적어 주세요.');
    const passage = str(b.passage, 12000);
    if (!manual && passage.length < 40) throw new HttpError(400, freeKind ? '자료를 조금 더 넣어 주세요.' : '지문을 붙여 넣어 주세요.');
    // 내 설명 영상이나 녹음 (1.8.0): 먼저 올린 파일(materials.purpose = explain)을 엔진이 받아 적어 그 설명대로 대본을 써요
    const explainId = manual ? 0 : int(b.options?.explain);
    if (explainId && !(await env.DB.prepare("SELECT 1 FROM materials WHERE id = ? AND purpose = 'explain' AND key IS NOT NULL").bind(explainId).first())) {
      throw new HttpError(400, '내 설명 파일을 찾을 수 없어요. 다시 올려 주세요.');
    }
    const options = {
      minutes: Math.min(30, Math.max(5, int(b.options?.minutes, 15))),
      tone: ['jondaet', 'banjon'].includes(b.options?.tone) ? b.options.tone : 'banmal',
      focus: ['balanced', 'grammar', 'reading', 'vocab'].includes(b.options?.focus) ? b.options.focus : 'balanced',
      captions: b.options?.captions !== false,
      practice: b.options?.practice !== false,
      auto_approve: !!b.options?.auto_approve,
      level: LECTURE_LEVELS.includes(b.options?.level) ? b.options.level : 'high1',
      // 자료실을 고르지 않으면 비워 둬요 (화면이 출처 글자로 나눠요)
      ...(LECTURE_SHELVES.includes(b.options?.shelf) ? { shelf: b.options.shelf } : {}),
      ...(b.options?.shelf === 'mock' && cleanMock(b.options?.mock) ? { mock: cleanMock(b.options.mock) } : {}),
      // 기출 문제 은행에서 만든 강의 (11/23): 어느 문항으로 만들었는지
      ...(int(b.options?.bank) > 0 ? { bank: int(b.options.bank) } : {}),
      memo: str(b.options?.memo, 500),
      call_names: b.options?.call_names !== false,
      review: b.options?.review !== false,
      auto_title: autoTitle,
      // 강의 종류와 문제·정답 (모의고사 풀이는 발문과 선택지, 문제 풀이는 정답 글)
      ...(kindIn ? { kind: kindIn } : {}),
      ...(str(b.options?.question, 4000) ? { question: str(b.options.question, 4000) } : {}),
      ...(str(b.options?.answer, 1000) ? { answer: str(b.options.answer, 1000) } : {}),
      // 참고 풀이 (1.8.0): 선생님이 준 해설. 풀이 순서와 근거만 따르고 끊어 읽기와 판서는 판서 규칙대로
      ...(!manual && str(b.options?.ref, 8000) ? { ref: str(b.options.ref, 8000) } : {}),
      ...(explainId ? { explain: explainId } : {}),
      // 문법 개념 강의가 어느 개념 것인지 (11/11): 개념 화면에서 강의, 개념 정리, 문제를 한 줄로 이어요
      ...(kindIn === 'gr_concept' && /^[A-Za-z0-9_.:-]{1,80}$/.test(String(b.options?.gr_cid || '')) ? { gr_cid: String(b.options.gr_cid) } : {}),
    };
    if (manual) {
      options.auto_subtitle = b.options?.auto_subtitle === true;
      options.auto_summary = b.options?.auto_summary === true;
    }
    const r = await env.DB.prepare(
      'INSERT INTO lectures (title, source, tool, passage, translation, options, status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(title, str(b.source, 120), manual ? 'manual' : str(b.tool, 30) || 'passage', passage, str(b.translation, 12000), JSON.stringify(options), manual ? 'manual' : 'queued', user.id, now(), now())
      .run();
    return json({ id: r.meta.last_row_id });
  }
  if ((mm = path.match(/^\/api\/admin\/lectures\/(\d+)$/))) {
    const id = int(mm[1]);
    const l = await env.DB.prepare('SELECT * FROM lectures WHERE id = ?').bind(id).first();
    if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
    if (m === 'GET') {
      const asg = await env.DB.prepare(
        `SELECT a.*, ${asgOnly()} AS only_ids, c.name AS class_name, c.color AS class_color FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.lecture_id = ? AND c.archived = 0 ORDER BY c.name`,
      )
        .bind(id)
        .all();
      const assignments = [];
      for (const { only_ids, ...a } of asg.results) assignments.push({ ...a, only: onlyOf(only_ids), schools: schoolsOf(a.schools), stats: await classStats(env, id, a.class_id, true) });
      const tasks = await env.DB.prepare('SELECT * FROM tasks WHERE lecture_id = ? ORDER BY id DESC LIMIT 10').bind(id).all();
      // 만든 선생님 ('김태희 선생님 제작'). 선생님 계정이 생기기 전에 만든 강의는 비어 있어요
      const by = l.created_by ? await env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(l.created_by).first() : null;
      // 대본은 한 번만 읽어요 (끊어 읽기 연습 칸도 같은 것을 써요)
      const script = safeParse(l.script, null);
      return json({
        lecture: {
          ...lectureOut(l),
          creator: by ? by.name : null,
          passage: l.passage,
          translation: l.translation,
          script,
          edit: { cuts: [], chapters: [], strokes: [], ...(safeParse(l.edit, null) || {}) },
          summary: safeParse(l.summary, null),
          transcript: safeParse(l.transcript, null),
          slots: safeParse(l.name_slots, []) || [],
        },
        assignments,
        tasks: tasks.results.map((t) => ({ ...t, quiet: quietOf(t.status, t.claimed_at || t.updated_at) })),
        files: await lectureLinks(env, l, ['video', 'note', 'practice', 'subtitle']),
        // 끊어 읽기 연습 (0031): 한 학생들과 문장마다 처음에 못 맞힌 학생 수. 연습할 문장이 없거나 꺼져 있으면 null
        chunks: script && l.chunk_n !== 0 && (await getSettings(env)).chunk_read ? await chunkLecture(env, id, script).catch(() => null) : null,
      });
    }
    if (m === 'PUT') {
      const b = await readJson(request);
      const sets = ['updated_at = ?'];
      const vals = [now()];
      const opts = { ...(safeParse(l.options, {}) || {}) };
      let optsChanged = false;
      // 대본에도 새 제목과 출처를 넣어요 (판서 맨 위 제목, 영상과 판서노트를 다시 만들 때 새 것으로)
      const scriptSet = [];
      if (b.title !== undefined) {
        const title = str(b.title, 120) || l.title;
        sets.push('title = ?');
        vals.push(title);
        opts.auto_title = false;
        optsChanged = true;
        scriptSet.push(['$.title', title]);
      }
      // 학년 바꾸기 (강의 목록 구분, 다음에 만드는 문제 수준)
      if (b.level !== undefined && LECTURE_LEVELS.includes(b.level)) {
        opts.level = b.level;
        optsChanged = true;
      }
      // 자료실 옮기기 (모의고사 강의, 문법 강의, 구문 강의, 그 밖의 강의)와 모의고사 정보 (null 이면 지워요)
      if (b.shelf !== undefined && LECTURE_SHELVES.includes(b.shelf)) {
        opts.shelf = b.shelf;
        optsChanged = true;
      }
      if (b.mock !== undefined) {
        const mk = cleanMock(b.mock);
        if (mk) opts.mock = mk;
        else delete opts.mock;
        optsChanged = true;
      }
      if (optsChanged) sets.push('options = ?'), vals.push(JSON.stringify(opts));
      if (b.source !== undefined) {
        sets.push('source = ?');
        vals.push(str(b.source, 120));
        scriptSet.push(['$.source', str(b.source, 120)]);
      }
      if (b.script !== undefined) {
        if (!['review', 'done', 'failed', 'manual'].includes(l.status)) throw new HttpError(409, '지금은 대본을 고칠 수 없어요.');
        sets.push('script = ?');
        vals.push(typeof b.script === 'string' ? b.script : JSON.stringify(b.script));
        // 끊어 읽기 연습에 쓸 문장 수를 다시 세요 (0031)
        sets.push('chunk_n = ?');
        vals.push(chunkCount(b.script));
      } else if (scriptSet.length && l.script) {
        sets.push(`script = CASE WHEN json_valid(script) THEN json_set(script, ${scriptSet.map(() => '?, ?').join(', ')}) ELSE script END`);
        vals.push(...scriptSet.flat());
      }
      await env.DB.prepare(`UPDATE lectures SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await deleteLectureFiles(env, l);
      const bank = await deleteLectureBank(env, id);
      await env.DB.batch([
        ...bank,
        env.DB.prepare('DELETE FROM assignment_students WHERE assignment_id IN (SELECT id FROM assignments WHERE lecture_id = ?)').bind(id),
        env.DB.prepare('DELETE FROM assignments WHERE lecture_id = ?').bind(id),
        env.DB.prepare('DELETE FROM progress WHERE lecture_id = ?').bind(id),
        env.DB.prepare('DELETE FROM quiz_attempts WHERE lecture_id = ?').bind(id),
        env.DB.prepare('DELETE FROM tasks WHERE lecture_id = ?').bind(id),
        env.DB.prepare('DELETE FROM hw_alerts WHERE lecture_id = ?').bind(id),
        env.DB.prepare('DELETE FROM lectures WHERE id = ?').bind(id),
      ]);
      return json({ ok: true });
    }
  }

  // ---------------------------------------------------------------- 강의 편집 (자르기·목차·덧그리기·자막·요약)
  if ((mm = path.match(/^\/api\/admin\/lectures\/(\d+)\/(edit|summary|subtitle|tasks)$/))) {
    const id = int(mm[1]);
    const what = mm[2];
    const l = await env.DB.prepare('SELECT * FROM lectures WHERE id = ?').bind(id).first();
    if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
    if (what === 'edit' && m === 'PUT') {
      const edit = cleanEdit(await readJson(request), l.duration);
      await env.DB.prepare('UPDATE lectures SET edit = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(edit), now(), id).run();
      return json({ ok: true, edit });
    }
    if (what === 'summary' && m === 'PUT') {
      const b = await readJson(request);
      const sm = b.summary ? cleanSummary(b.summary) : null;
      await env.DB.prepare('UPDATE lectures SET summary = ?, updated_at = ? WHERE id = ?').bind(sm ? JSON.stringify(sm) : null, now(), id).run();
      return json({ ok: true, summary: sm });
    }
    if (what === 'subtitle' && m === 'PUT') {
      const text = (await request.text()).replace(/^﻿/, '');
      if (text.length > 1_000_000) throw new HttpError(400, '자막이 너무 길어요.');
      if (!text.trim()) {
        if (l.subtitle_key) await env.BUCKET.delete(l.subtitle_key);
        await env.DB.prepare('UPDATE lectures SET subtitle_key = NULL, updated_at = ? WHERE id = ?').bind(now(), id).run();
        return json({ ok: true, has_subtitle: false });
      }
      if (!/^WEBVTT/.test(text.trimStart())) throw new HttpError(400, '자막 형식(WebVTT)이 올바르지 않아요.');
      const key = `lectures/${id}/subtitle-${Date.now()}.vtt`;
      await env.BUCKET.put(key, text, { httpMetadata: { contentType: 'text/vtt; charset=utf-8' } });
      await env.DB.prepare('UPDATE lectures SET subtitle_key = ?, updated_at = ? WHERE id = ?').bind(key, now(), id).run();
      if (l.subtitle_key && l.subtitle_key !== key) await env.BUCKET.delete(l.subtitle_key);
      return json({ ok: true, has_subtitle: true });
    }
    if (what === 'tasks' && m === 'POST') {
      const b = await readJson(request);
      const kind = String(b.kind || '');
      if (!TASK_KINDS.includes(kind) || kind === 'read' || kind === 'ltwrite') throw new HttpError(400, '작업 종류가 올바르지 않아요.');
      if (kind === 'transcribe' && !l.video_key) throw new HttpError(400, '영상을 먼저 올려 주세요.');
      if (kind === 'summarize' && !l.transcript && !l.script && !l.passage) throw new HttpError(400, '자막을 먼저 만들어 주세요. 요약은 자막 내용으로 만들어요.');
      if (kind === 'quiz' && !l.transcript && !l.script) throw new HttpError(400, '확인 문제는 강의 대본이나 자막으로 만들어요. 자막을 먼저 만들어 주세요.');
      const busy = await env.DB.prepare("SELECT id FROM tasks WHERE lecture_id = ? AND kind = ? AND status IN ('queued','running')").bind(id, kind).first();
      if (busy) return json({ ok: true, id: busy.id, already: true });
      const r = await env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?)").bind(kind, id, now(), now()).run();
      return json({ ok: true, id: r.meta.last_row_id });
    }
  }
  // ---------------------------------------------------------------- 확인 문제 (문제, 학생 점수, 많이 틀린 문항)
  if ((mm = path.match(/^\/api\/admin\/lectures\/(\d+)\/quiz$/))) {
    const id = int(mm[1]);
    const l = await env.DB.prepare('SELECT id, quiz FROM lectures WHERE id = ?').bind(id).first();
    if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
    if (m === 'DELETE') {
      await env.DB.prepare('UPDATE lectures SET quiz = NULL, updated_at = ? WHERE id = ?').bind(now(), id).run();
      return json({ ok: true });
    }
    if (m === 'GET') {
      const quiz = readQuiz(l.quiz);
      const row = await env.DB.prepare("SELECT id, status, progress, progress_msg, error, claimed_at, updated_at FROM tasks WHERE lecture_id = ? AND kind = 'quiz' ORDER BY id DESC LIMIT 1").bind(id).first();
      const task = row && { id: row.id, status: row.status, progress: row.progress, progress_msg: row.progress_msg, error: row.error, quiet: quietOf(row.status, row.claimed_at || row.updated_at) };
      if (!quiz) return json({ quiz: null, task });
      const rows = (
        await env.DB.prepare(
          `SELECT qa.*, u.name, u.login_id, c.name AS class_name FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id LEFT JOIN classes c ON c.id = u.class_id
            WHERE qa.lecture_id = ? AND qa.quiz_ver = ? ORDER BY c.name, u.name`,
        )
          .bind(id, quiz.ver)
          .all()
      ).results;
      const attempts = rows.map((r) => ({ ...attemptOut(r), user_id: r.user_id, name: r.name, login_id: r.login_id, class_name: r.class_name }));
      // 과제로 받은 반 학생 중 아직 안 푼 학생
      const pending = (
        await env.DB.prepare(
          `SELECT u.id, u.name, c.name AS class_name FROM assignments a JOIN users u ON u.class_id = a.class_id AND u.role = 'student' AND u.active = 1
             JOIN classes c ON c.id = a.class_id
            WHERE a.lecture_id = ? AND c.archived = 0 AND ${asgFor('a', 'u.id')} AND NOT EXISTS (SELECT 1 FROM quiz_attempts qa WHERE qa.user_id = u.id AND qa.lecture_id = a.lecture_id AND qa.quiz_ver = ?)
            ORDER BY c.name, u.name`,
        )
          .bind(id, quiz.ver)
          .all()
      ).results;
      const right = quiz.items.map((_, i) => attempts.filter((a) => isOk(a.results[i])).length);
      return json({ quiz: reviewQuiz(quiz), made_by: quiz.made_by || '', task, attempts, pending, right });
    }
  }
  if ((mm = path.match(/^\/api\/admin\/quiz-attempts\/(\d+)$/))) {
    const aid = int(mm[1]);
    const r = await env.DB.prepare(
      `SELECT qa.*, l.quiz, u.name, c.name AS class_name FROM quiz_attempts qa JOIN lectures l ON l.id = qa.lecture_id
         JOIN users u ON u.id = qa.user_id LEFT JOIN classes c ON c.id = u.class_id WHERE qa.id = ?`,
    )
      .bind(aid)
      .first();
    if (!r) throw new HttpError(404, '푼 기록을 찾을 수 없어요.');
    if (m === 'GET') {
      // 반 성적표에서 한 학생 답안을 열 때
      const quiz = readQuiz(r.quiz);
      if (!quiz || quiz.ver !== r.quiz_ver) throw new HttpError(409, '확인 문제가 새로 바뀌어서 이 답안은 볼 수 없어요.');
      return json({ quiz: reviewQuiz(quiz), attempt: { ...attemptOut(r), name: r.name, class_name: r.class_name } });
    }
    if (m === 'DELETE') {
      // 다시 풀게 하기
      await env.DB.prepare('DELETE FROM quiz_attempts WHERE id = ?').bind(aid).run();
      return json({ ok: true });
    }
    if (m === 'PUT') {
      // 서술형처럼 자동 채점이 놓친 답을 선생님이 맞음·틀림으로 바꿔요 (ok 가 null 이면 자동 채점으로 되돌려요)
      const quiz = readQuiz(r.quiz);
      if (!quiz || quiz.ver !== r.quiz_ver) throw new HttpError(409, '문제가 바뀌어서 이 기록은 고칠 수 없어요.');
      const b = await readJson(request);
      const i = int(b.i, -1);
      if (i < 0 || i >= quiz.items.length) throw new HttpError(400, '문항 번호가 올바르지 않아요.');
      const answers = safeParse(r.answers, []) || [];
      const val = b.ok === true ? 2 : b.ok === false ? 3 : autoGrade(quiz.items[i], answers[i] ?? null);
      // 그 칸 하나만 바꿔요 (다른 칸을 동시에 바꿔도 덮지 않게, 그사이 정답이 고쳐졌으면 409)
      const out = await setCell(env, { table: 'quiz_attempts', col: 'quiz', ver: 'quiz_ver' }, aid, quiz.ver, i, val, quiz.items[i]);
      if (!out) throw new HttpError(409, '그사이 문제가 바뀌었어요. 창을 다시 열어 주세요.');
      return json({ ok: true, ...out });
    }
  }
  // 멈춘 것 같은 작업 다시 시작: 제작 엔진이 꺼졌거나 멈춰서 소식이 끊긴 작업을 처음부터 다시 줄 세워요.
  // 엔진이 사실 아직 일하고 있었다면 그 결과가 그대로 들어와요 (끝냄 처리는 상태를 따지지 않아요)
  if ((mm = path.match(/^\/api\/admin\/tasks\/(\d+)\/restart$/)) && m === 'POST') {
    const r = await env.DB.prepare("UPDATE tasks SET status = 'queued', progress = 0, progress_msg = NULL, error = NULL, tries = 0, claimed_at = NULL, updated_at = ? WHERE id = ? AND status = 'running'")
      .bind(now(), int(mm[1]))
      .run();
    return json({ ok: true, restarted: !!(r.meta && r.meta.changes) });
  }
  if ((mm = path.match(/^\/api\/admin\/tasks\/(\d+)$/)) && m === 'DELETE') {
    await env.DB.prepare("DELETE FROM tasks WHERE id = ? AND status != 'running'").bind(int(mm[1])).run();
    await env.DB.prepare("UPDATE tasks SET status = 'failed', error = '선생님이 취소했어요.', updated_at = ? WHERE id = ? AND status = 'running'").bind(now(), int(mm[1])).run();
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/api\/admin\/lectures\/(\d+)\/(approve|rerender|retry|rescript|finish|restart)$/)) && m === 'POST') {
    const id = int(mm[1]);
    const action = mm[2];
    const l = await env.DB.prepare('SELECT * FROM lectures WHERE id = ?').bind(id).first();
    if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
    let next = null;
    if (action === 'approve' && l.status === 'review') next = 'render_queued';
    if (action === 'rerender' && l.script && ['done', 'failed', 'review'].includes(l.status)) next = 'render_queued';
    if (action === 'retry' && l.status === 'failed') next = l.script ? 'render_queued' : 'queued';
    if (action === 'rescript' && ['review', 'failed', 'done'].includes(l.status) && l.passage) next = 'queued';
    // 만드는 중에 멈춘 것 같은 강의: 그 단계(대본 또는 영상)를 처음부터 다시 줄 세워요
    if (action === 'restart' && ['scripting', 'rendering'].includes(l.status)) next = l.status === 'scripting' ? 'queued' : 'render_queued';
    if (action === 'finish' && l.status === 'manual') {
      if (!l.video_key) throw new HttpError(400, '영상을 먼저 올려 주세요.');
      const b = await readJson(request);
      await env.DB.prepare("UPDATE lectures SET status = 'done', duration = COALESCE(?, duration), done_at = ?, updated_at = ? WHERE id = ?")
        .bind(b.duration ? Number(b.duration) : null, now(), now(), id)
        .run();
      // 올린 강의: 자동 자막(그다음 AI 요약)을 바로 줄 세워요
      const opts = safeParse(l.options, {}) || {};
      if (opts.auto_subtitle) {
        const busy = await env.DB.prepare("SELECT id FROM tasks WHERE lecture_id = ? AND kind = 'transcribe' AND status IN ('queued','running')").bind(id).first();
        if (!busy) await env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, created_at, updated_at) VALUES ('transcribe', ?, 'queued', ?, ?)").bind(id, now(), now()).run();
      }
      return json({ ok: true });
    }
    if (!next) throw new HttpError(409, '지금 상태에서는 할 수 없는 작업이에요.');
    await env.DB.prepare(
      `UPDATE lectures SET status = ?, progress = 0, progress_msg = NULL, error = NULL, engine_tries = 0, updated_at = ?${action === 'rescript' ? ', script = NULL, chunk_n = NULL' : ''} WHERE id = ?`,
    )
      .bind(next, now(), id)
      .run();
    return json({ ok: true, status: next });
  }

  // ---------------------------------------------------------------- 과제
  if (path === '/api/admin/assignments' && m === 'GET') {
    // class_id 를 주면 그 반 과제만, 아직 안 본 학생 이름까지 보내요
    const cid = int(url.searchParams.get('class_id'));
    const { results } = await env.DB.prepare(
      `SELECT a.*, ${asgOnly()} AS only_ids, l.title, l.source, l.status, l.duration, json_extract(l.options, '$.shelf') AS shelf, json_extract(l.options, '$.kind') AS kind, l.thumb_key IS NOT NULL AS has_thumb, c.name AS class_name, c.color AS class_color FROM assignments a
         JOIN lectures l ON l.id = a.lecture_id JOIN classes c ON c.id = a.class_id
        WHERE c.archived = 0${cid ? ' AND a.class_id = ?' : ''} ORDER BY COALESCE(a.due_at, 9999999999) DESC, a.created_at DESC LIMIT 300`,
    )
      .bind(...(cid ? [cid] : []))
      .all();
    // 과제마다 쿼리를 두 번씩 하지 않고 한꺼번에 셈해요 (classStatsMany, 11/10)
    const stats = await classStatsMany(env, results.filter((a) => !a.closed_at), !!cid);
    const out = results.map(({ only_ids, ...a }) => ({ ...a, only: onlyOf(only_ids), schools: schoolsOf(a.schools), has_thumb: !!a.has_thumb, stats: a.closed_at ? null : stats.get(a.id) || null }));
    return json({ assignments: out });
  }
  if (path === '/api/admin/assignments' && m === 'POST') {
    const b = await readJson(request);
    // 강의 여러 개를 한 번에 낼 수 있어요 (lecture_ids, 화면에 보인 차례대로). 예전 화면은 lecture_id 하나
    const lectureIds = [...new Set((Array.isArray(b.lecture_ids) ? b.lecture_ids : [b.lecture_id]).map((x) => int(x)).filter(Boolean))].slice(0, 20);
    const classIds = [...new Set((Array.isArray(b.class_ids) ? b.class_ids : [b.class_id]).map((x) => int(x)).filter(Boolean))].slice(0, 20);
    if (!lectureIds.length || !classIds.length) throw new HttpError(400, '강의와 반을 골라 주세요.');
    const inL = lectureIds.map(() => '?').join(',');
    const found = (await env.DB.prepare(`SELECT id FROM lectures WHERE id IN (${inL})`).bind(...lectureIds).all()).results;
    if (found.length !== lectureIds.length) throw new HttpError(404, '강의를 찾을 수 없어요.');
    const due = b.due_at ? int(b.due_at) : null;
    // 강의마다 마감 (dues: {강의 번호: 마감 또는 null}). 없는 강의는 위 마감(due_at)을 따라요
    const dues = b.dues && typeof b.dues === 'object' && !Array.isArray(b.dues) ? b.dues : null;
    const dueOf = (lid) => (dues && Object.prototype.hasOwnProperty.call(dues, String(lid)) ? (dues[lid] ? int(dues[lid]) || null : null) : due);
    const note = str(b.note, 300);
    // 반마다 받을 학생 (only: {반 번호: [학생 번호]}): null 이면 반 전체, 배열이면 고른 학생만. 한 명도 안 고른 반은 건너뛰어요
    // 학교별 (schools: {반 번호: [학교 이름]}): 그 반의 그 학교 학생 모두. 나중에 들어온 같은 학교 학생은 들어온 뒤에 낸 과제부터 받아요 (joinSchoolAsg, 0039)
    const only = b.only && typeof b.only === 'object' ? b.only : null;
    const bySchool = b.schools && typeof b.schools === 'object' ? b.schools : null;
    const want = new Map();
    const wantSch = new Map();
    for (const cid of classIds) {
      const keys = bySchool ? cleanSchools(bySchool[cid]) : null;
      const ids = only || keys ? await classStudentIds(env, cid, only ? only[cid] : null, keys) : null;
      if (!ids || ids.length) want.set(cid, ids);
      if (ids && ids.length && keys) wantSch.set(cid, JSON.stringify(keys));
    }
    if (!want.size) throw new HttpError(400, '숙제를 받을 학생을 골라 주세요.');
    const cids = [...want.keys()];
    const inC = cids.map(() => '?').join(',');
    // 강의마다 반마다 한 줄. 무료 요금제의 요청 한 번 쿼리 수 한도 때문에 여러 줄을 한 문장으로 묶어요 (값 100개 아래)
    // 같은 마감이면 학생 앱은 낸 때가 늦은 것부터 보여서, 화면 차례대로 보이게 낸 때를 1초씩 앞당겨요
    // 강의가 많아 화면이 나눠 보내면 첫 요청의 때(base)와 앞에서 보낸 수(seq)를 받아 차례를 이어요
    // picked: 반 전체로 내면 반 전체(0)로, 고른 학생으로 내면 원래 값을 지켜요 (이미 반 전체면 반 전체로 둬요)
    // schools: 반 전체면 비우고, 학교별로 더 내면 원래 학교에 더해요
    const base = int(b.base, 0);
    const t = base && Math.abs(base - now()) < 3600 ? base : now();
    const seq = Math.min(Math.max(int(b.seq, 0), 0), 2000);
    const rows = [];
    lectureIds.forEach((lid, i) => {
      for (const cid of cids) rows.push([lid, cid, dueOf(lid), note, t - seq - i, want.get(cid) ? 1 : 0, wantSch.get(cid) || null]);
    });
    const ups = [];
    for (let i = 0; i < rows.length; i += 14) {
      const part = rows.slice(i, i + 14);
      ups.push(
        env.DB.prepare(
          `INSERT INTO assignments (lecture_id, class_id, due_at, note, created_at, picked, schools) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}
           ON CONFLICT(lecture_id, class_id) DO UPDATE SET due_at = excluded.due_at, note = excluded.note, closed_at = NULL,
             picked = CASE WHEN excluded.picked = 0 THEN 0 ELSE assignments.picked END,
             schools = CASE WHEN excluded.picked = 0 OR assignments.picked = 0 THEN NULL
               ELSE NULLIF((SELECT json_group_array(value) FROM (SELECT value FROM json_each(COALESCE(assignments.schools, '[]')) UNION SELECT value FROM json_each(COALESCE(excluded.schools, '[]')))), '[]') END`,
        ).bind(...part.flat()),
      );
    }
    await env.DB.batch(ups);
    const made = (await env.DB.prepare(`SELECT id, lecture_id, class_id, picked FROM assignments WHERE lecture_id IN (${inL}) AND class_id IN (${inC})`).bind(...lectureIds, ...cids).all()).results;
    const keptAll = new Set(); // 이미 반 전체에 낸 과제라 반 전체로 둔 반
    const clear = [];
    const add = [];
    for (const a of made) {
      const ids = want.get(a.class_id);
      if (!ids) clear.push(a.id); // 반 전체: 고른 학생 목록을 지워요
      else if (!a.picked) {
        // 반 전체를 몇 명으로 줄이면 다른 학생 앱에서 사라져서 반 전체로 둬요.
        // 다만 과제를 낸 뒤에 등록한 학생(0039 hw_from)은 반 전체 과제를 받지 않으니, 고른 학생은 따로 더해요 (11/23 원장님 '나중에 두 명에게 추가로 주려니 안 들어가')
        keptAll.add(a.class_id);
        for (const uid of ids) add.push([a.id, uid]);
      }
      else for (const uid of ids) add.push([a.id, uid]); // 고른 학생 과제에 학생을 더해요 (이미 받은 학생은 그대로)
    }
    const more = [];
    for (let i = 0; i < clear.length; i += 90) {
      const part = clear.slice(i, i + 90);
      more.push(env.DB.prepare(`DELETE FROM assignment_students WHERE assignment_id IN (${part.map(() => '?').join(',')})`).bind(...part));
    }
    for (let i = 0; i < add.length; i += 45) {
      const part = add.slice(i, i + 45);
      more.push(env.DB.prepare(`INSERT OR IGNORE INTO assignment_students (assignment_id, user_id) VALUES ${part.map(() => '(?, ?)').join(', ')}`).bind(...part.flat()));
    }
    if (more.length) await env.DB.batch(more);
    return json({ ok: true, n: made.length, lectures: lectureIds.length, kept_all: [...keptAll], base: t });
  }
  // 과제 여러 개의 마감을 한꺼번에 바꿔요 (due_at: 새 마감, null 이면 마감 없음)
  if (path === '/api/admin/assignments/due' && m === 'POST') {
    const b = await readJson(request);
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 300);
    // 아이비 그래머 숙제(gr_asg)도 같이 (gr_ids)
    const grIds = [...new Set((Array.isArray(b.gr_ids) ? b.gr_ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 300);
    const due = b.due_at ? int(b.due_at) || null : null;
    // 듣기 숙제(ls: [[듣기, 반]])와 단어 시험(vc: [문서 경로])도 같이 (11/11)
    const hw = homeworkDueStmts(env, b, due);
    if (!ids.length && !grIds.length && !hw.n) throw new HttpError(400, '마감을 바꿀 숙제를 골라 주세요.');
    const ups = [...hw.ups];
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      ups.push(env.DB.prepare(`UPDATE assignments SET due_at = ? WHERE id IN (${part.map(() => '?').join(',')})`).bind(due, ...part));
    }
    for (let i = 0; i < grIds.length; i += 90) {
      const part = grIds.slice(i, i + 90);
      ups.push(env.DB.prepare(`UPDATE gr_asg SET due_at = ?, updated_at = ? WHERE id IN (${part.map(() => '?').join(',')})`).bind(due, now(), ...part));
    }
    for (let i = 0; i < ups.length; i += 50) await env.DB.batch(ups.slice(i, i + 50));
    return json({ ok: true, n: ids.length + grIds.length + hw.n });
  }
  // 끝난 과제를 선생님 목록에서 한꺼번에 지우거나(정리) 되돌려요. 학생 앱은 그대로예요
  if (path === '/api/admin/assignments/close' && m === 'POST') {
    const b = await readJson(request);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map((x) => int(x)).filter(Boolean).slice(0, 200);
    if (!ids.length) throw new HttpError(400, '정리할 숙제를 골라 주세요.');
    await env.DB.prepare(`UPDATE assignments SET closed_at = ? WHERE id IN (${ids.map(() => '?').join(',')})`).bind(b.closed === false ? null : now(), ...ids).run();
    return json({ ok: true, n: ids.length });
  }
  // 아직 안 끝낸 학생 가운데 앱 알림을 켠 학생에게 지금 알림 보내기. 한 번에 몇 명씩 보내고, 남았으면 화면이 next 로 이어서 불러요
  if ((mm = path.match(/^\/api\/admin\/assignments\/(\d+)\/push$/)) && m === 'POST') {
    const b = await readJson(request);
    const a = await env.DB.prepare('SELECT * FROM assignments WHERE id = ?').bind(int(mm[1])).first();
    if (!a) throw new HttpError(404, '숙제를 찾을 수 없어요.');
    const lec = await env.DB.prepare('SELECT id, title FROM lectures WHERE id = ?').bind(a.lecture_id).first();
    if (!lec) throw new HttpError(404, '강의를 찾을 수 없어요.');
    const stats = await classStats(env, a.lecture_id, a.class_id, true);
    return json(await assignmentPush(env, a, lec, stats, int(b.after, 0)));
  }
  if ((mm = path.match(/^\/api\/admin\/assignments\/(\d+)$/))) {
    const id = int(mm[1]);
    if (m === 'PUT') {
      const b = await readJson(request);
      const sets = [];
      const vals = [];
      if ('due_at' in b) {
        sets.push('due_at = ?');
        vals.push(b.due_at ? int(b.due_at) : null);
      }
      if ('note' in b) {
        sets.push('note = ?');
        vals.push(str(b.note, 300));
      }
      if ('closed' in b) {
        sets.push('closed_at = ?');
        vals.push(b.closed ? now() : null);
      }
      let pick = null;
      if ('students' in b) {
        // students: null 이면 반 전체, 배열이면 고른 학생만. schools 를 같이 주면 그 학교 학생 모두 (나중에 들어온 학생은 그 뒤에 낸 과제부터, 0039)
        const a = await env.DB.prepare('SELECT class_id FROM assignments WHERE id = ?').bind(id).first();
        if (!a) throw new HttpError(404, '숙제를 찾을 수 없어요.');
        const keys = b.students === null ? null : cleanSchools(b.schools);
        pick = b.students === null ? [] : await classStudentIds(env, a.class_id, b.students, keys);
        if (b.students !== null && !pick.length) throw new HttpError(400, '숙제를 받을 학생을 한 명 이상 골라 주세요.');
        sets.push('picked = ?', 'schools = ?');
        vals.push(b.students === null ? 0 : 1, keys ? JSON.stringify(keys) : null);
      }
      if (!sets.length) throw new HttpError(400, '바꿀 내용이 없어요.');
      const adds = [];
      for (let i = 0; pick && i < pick.length; i += 45) {
        const part = pick.slice(i, i + 45);
        adds.push(env.DB.prepare(`INSERT OR IGNORE INTO assignment_students (assignment_id, user_id) VALUES ${part.map(() => '(?, ?)').join(', ')}`).bind(...part.flatMap((uid) => [id, uid])));
      }
      await env.DB.batch([
        env.DB.prepare(`UPDATE assignments SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id),
        ...(pick ? [env.DB.prepare('DELETE FROM assignment_students WHERE assignment_id = ?').bind(id), ...adds] : []),
      ]);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM assignment_students WHERE assignment_id = ?').bind(id), env.DB.prepare('DELETE FROM assignments WHERE id = ?').bind(id)]);
      return json({ ok: true });
    }
  }

  // ---------------------------------------------------------------- 학생 한 명이 강의의 어디를 봤는지 (본 곳 1초 단위, 목차, 잘라낸 곳, 넘긴 횟수, 배속, 다른 화면, 끊김)
  if (path === '/api/admin/watch/detail' && m === 'GET') {
    const uid = int(url.searchParams.get('user_id'));
    const lid = int(url.searchParams.get('lecture_id'));
    const l = await env.DB.prepare('SELECT id, title, duration, edit FROM lectures WHERE id = ?').bind(lid).first();
    if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
    const p = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND lecture_id = ?').bind(uid, lid).first();
    const edit = safeParse(l.edit, null) || {};
    return json({
      duration: Math.ceil(l.duration || (p && p.duration) || 0),
      cuts: Array.isArray(edit.cuts) ? edit.cuts : [],
      chapters: (Array.isArray(edit.chapters) ? edit.chapters : []).map((c) => ({ t: Number(c.t) || 0, title: String(c.title || '') })),
      progress: p
        ? {
            bits: p.bits, percent: p.percent, watched: p.watched, views: p.views, started_at: p.started_at, updated_at: p.updated_at, completed_at: p.completed_at,
            skips: p.skips || 0, max_rate: p.max_rate || 1, away_sec: p.away_sec || 0, stalls: p.stalls || 0, stall_sec: p.stall_sec || 0, play_errs: p.play_errs || 0, device: p.device || '',
            frames: p.frames || 0, dropped: p.dropped || 0,
          }
        : null,
    });
  }

  // ---------------------------------------------------------------- 시청 현황
  if ((path === '/api/admin/watch' || path === '/api/admin/watch.csv') && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const classes = (await env.DB.prepare('SELECT id, name FROM classes WHERE archived = 0 ORDER BY name').all()).results;
    const classId = cid || (classes[0] && classes[0].id);
    if (!classId) return json({ classes, students: [], lectures: [], cells: {} });
    const lectures = (
      await env.DB.prepare(
        `SELECT l.id, l.title, l.source, json_extract(l.options, '$.shelf') AS shelf, json_extract(l.options, '$.kind') AS kind, l.duration, a.due_at, a.id AS assignment_id, a.closed_at, a.schools, ${asgOnly()} AS only_ids,
                json_array_length(l.quiz, '$.items') AS quiz_n, json_array_length(l.homework, '$.items') AS hw_n FROM assignments a JOIN lectures l ON l.id = a.lecture_id
          WHERE a.class_id = ? AND l.status = 'done' ORDER BY COALESCE(a.due_at, a.created_at) DESC, a.created_at DESC`,
      )
        .bind(classId)
        .all()
    ).results.map(({ only_ids, ...l }) => ({ ...l, only: onlyOf(only_ids), schools: schoolsOf(l.schools) }));
    const students = (
      await env.DB.prepare("SELECT id, name, login_id, last_login_at FROM users WHERE role = 'student' AND active = 1 AND class_id = ? ORDER BY name")
        .bind(classId)
        .all()
    ).results;
    const prog = (
      await env.DB.prepare(
        `SELECT p.user_id, p.lecture_id, p.percent, p.completed_at, p.updated_at, p.views, p.watched FROM progress p
           JOIN users u ON u.id = p.user_id WHERE u.class_id = ?`,
      )
        .bind(classId)
        .all()
    ).results;
    const cells = {};
    for (const p of prog) {
      cells[p.user_id] = cells[p.user_id] || {};
      cells[p.user_id][p.lecture_id] = { percent: p.percent, completed_at: p.completed_at, updated_at: p.updated_at, views: p.views, watched: p.watched };
    }
    const quizRows = (
      await env.DB.prepare(
        `SELECT qa.id, qa.user_id, qa.lecture_id, qa.score, qa.total, qa.created_at FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id JOIN lectures l ON l.id = qa.lecture_id
          WHERE u.class_id = ? AND qa.quiz_ver = json_extract(l.quiz, '$.ver')`,
      )
        .bind(classId)
        .all()
    ).results;
    for (const r of quizRows) {
      cells[r.user_id] = cells[r.user_id] || {};
      const c = (cells[r.user_id][r.lecture_id] = cells[r.user_id][r.lecture_id] || { percent: 0 });
      c.quiz = { id: r.id, score: r.score, total: r.total, created_at: r.created_at };
    }
    // 사이트 숙제 (지금 숙제 묶음으로 낸 것만)
    const hwRows = (
      await env.DB.prepare(
        `SELECT ha.id, ha.user_id, ha.lecture_id, ha.score, ha.total, ha.created_at FROM hw_attempts ha JOIN users u ON u.id = ha.user_id JOIN lectures l ON l.id = ha.lecture_id
          WHERE u.class_id = ? AND ha.hw_ver = json_extract(l.homework, '$.ver')`,
      )
        .bind(classId)
        .all()
    ).results;
    for (const r of hwRows) {
      cells[r.user_id] = cells[r.user_id] || {};
      const c = (cells[r.user_id][r.lecture_id] = cells[r.user_id][r.lecture_id] || { percent: 0 });
      c.hw = { id: r.id, score: r.score, total: r.total, created_at: r.created_at };
    }
    if (path.endsWith('.csv')) {
      const cname = (classes.find((c) => c.id === classId) || {}).name || '';
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const nameOf = (l) => (l.source ? `${l.source} ${l.title}` : l.title);
      const head = ['이름', '아이디', ...lectures.flatMap((l) => [nameOf(l), ...(l.quiz_n ? [`${nameOf(l)} (확인 문제)`] : []), ...(l.hw_n ? [`${nameOf(l)} (숙제)`] : [])])];
      const lines = [head.map(esc).join(',')];
      for (const s of students) {
        const row = cells[s.id] || {};
        lines.push(
          [s.name, s.login_id, ...lectures.flatMap((l) => {
            const c = row[l.id];
            // 이 학생에게 낸 과제가 아니면 비워요
            if (l.only && !l.only.includes(s.id)) return ['-', ...(l.quiz_n ? [''] : []), ...(l.hw_n ? [''] : [])];
            const out = [`${c?.percent ?? 0}%`];
            if (l.quiz_n) out.push(c && c.quiz ? `${c.quiz.score}/${c.quiz.total}` : '');
            if (l.hw_n) out.push(c && c.hw ? `${c.hw.score}/${c.hw.total}` : '');
            return out;
          })]
            .map(esc)
            .join(','),
        );
      }
      return new Response('﻿' + lines.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`시청현황_${cname}.csv`)}`,
        },
      });
    }
    return json({ classes, class_id: classId, students, lectures, cells });
  }

  // ---------------------------------------------------------------- 학생 화면 미리보기
  if (path === '/api/admin/preview/students' && m === 'GET') {
    const { results } = await env.DB.prepare(
      "SELECT u.id, u.name, u.class_id, c.name AS class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.role = 'student' AND u.active = 1 ORDER BY c.name, u.name",
    ).all();
    return json({ students: results });
  }

  // ---------------------------------------------------------------- 설정
  if (path === '/api/admin/settings' && m === 'GET') {
    const s = await getSettings(env);
    const { engine_token_hash, ...rest } = s;
    // 학원 열쇠 (share.js): 이 사이트가 자료를 나눠 주는 형님 사이트인지, 원장님 사이트면 받은 열쇠를 넣었는지 (열쇠 글자는 보내지 않아요)
    return json({ settings: { ...rest, engine_connected: !!engine_token_hash, logo_url: logoUrl(s), logo_ver: logoVer(s), push_students: await pushStudents(env), solve_default: SOLVE_DEFAULT, ...(await shareStatus(env)) } });
  }
  if (path === '/api/admin/settings' && m === 'PUT') {
    requireOwner(user);
    const b = await readJson(request);
    const patch = {};
    if (b.academy_name !== undefined) patch.academy_name = str(b.academy_name, 60) || '우리 학원';
    if (b.app_name !== undefined) patch.app_name = str(b.app_name, 60) || '온라인 강의실';
    if (b.header_text !== undefined) patch.header_text = str(b.header_text, 80);
    if (b.academy_phone !== undefined) patch.academy_phone = str(b.academy_phone, 30);
    if (b.complete_threshold !== undefined) patch.complete_threshold = Math.min(100, Math.max(50, int(b.complete_threshold, 90)));
    if (b.prevent_skip !== undefined) patch.prevent_skip = b.prevent_skip ? '1' : '0';
    // 안 끝낸 숙제 알리기: 학생 앱 경고 창, 매일 앱 알림과 보내기 시작하는 시각
    if (b.hw_warn !== undefined) patch.hw_warn = b.hw_warn ? '1' : '0';
    if (b.push_auto !== undefined) patch.push_auto = b.push_auto ? '1' : '0';
    // 딴 짓 경고, 녹음 통과 점수
    if (b.focus_guard !== undefined) patch.focus_guard = b.focus_guard ? '1' : '0';
    if (b.review_quiz !== undefined) patch.review_quiz = b.review_quiz ? '1' : '0';
    if (b.chunk_read !== undefined) patch.chunk_read = b.chunk_read ? '1' : '0';
    if (b.rec_pass_follow !== undefined) patch.rec_pass_follow = String(Math.max(30, Math.min(100, int(b.rec_pass_follow, 70))));
    if (b.rec_pass_shadow !== undefined) patch.rec_pass_shadow = String(Math.max(30, Math.min(100, int(b.rec_pass_shadow, 60))));
    if (b.push_hour !== undefined && PUSH_HOURS.includes(int(b.push_hour, 0))) patch.push_hour = String(int(b.push_hour, 18));
    if (b.default_minutes !== undefined) patch.default_minutes = Math.min(30, Math.max(5, int(b.default_minutes, 15)));
    if (b.default_tone !== undefined) patch.default_tone = ['jondaet', 'banjon'].includes(b.default_tone) ? b.default_tone : 'banmal';
    if (b.board_style !== undefined) patch.board_style = JSON.stringify(cleanStyle(b.board_style));
    // 모의고사 풀이 기준: 기본 기준과 같거나 비우면 빈 값으로 둬서, 기본 기준이 나아지면 그대로 따라가요
    if (b.solve_rules !== undefined) {
      const t = str(b.solve_rules, 6000);
      patch.solve_rules = t === SOLVE_DEFAULT.trim() ? '' : t;
    }
    // 휴대폰 홈 화면 아이콘 아래 이름 (짧을수록 잘 보여요), 학원 로고 아이콘과 기본 아이콘
    if (b.app_label !== undefined) patch.app_label = str(b.app_label, 12) || '아이비클래스';
    if (b.app_icon_mode !== undefined) patch.app_icon_mode = b.app_icon_mode === 'default' ? 'default' : 'logo';
    if (b.app_icon_bg !== undefined && ICON_BG_KEYS.includes(b.app_icon_bg)) patch.app_icon_bg = b.app_icon_bg;
    // 서울 CDN 주소 (cdn.js): 호스트 이름만 받아요. 비우면 꺼요
    if (b.cdn_host !== undefined) {
      const h = String(b.cdn_host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      patch.cdn_host = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : '';
    }
    await setSettings(env, patch);
    return json({ ok: true });
  }
  if (path === '/api/admin/engine-token' && m === 'POST') {
    requireOwner(user);
    const token = randomToken(30);
    await setSettings(env, { engine_token_hash: await sha256Hex(token), engine_last_seen: 0 });
    return json({ code: connectionCode(new URL(request.url).origin, token) });
  }
  if (path === '/api/admin/engine-installer' && m === 'POST') {
    // 새 연결 코드를 넣은 설치 파일을 만들어요 (예전 연결 코드는 더 이상 안 돼요)
    requireOwner(user);
    const token = randomToken(30);
    await setSettings(env, { engine_token_hash: await sha256Hex(token), engine_last_seen: 0 });
    const origin = new URL(request.url).origin;
    return new Response(installerBat(origin, connectionCode(origin, token)), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="IvyEngine-Setup.bat"',
        'Cache-Control': 'no-store',
      },
    });
  }
  if (path === '/api/admin/logo' && m === 'PUT') {
    requireOwner(user);
    const ct = (request.headers.get('Content-Type') || '').split(';')[0];
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' }[ct];
    if (!ext) throw new HttpError(400, 'PNG, JPG, WEBP, SVG 그림만 올릴 수 있어요.');
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 2 * 1024 * 1024) throw new HttpError(400, '로고 파일은 2MB 이하로 올려 주세요.');
    const s = await getSettings(env);
    const key = `brand/logo-${Date.now()}.${ext}`;
    await env.BUCKET.put(key, buf, { httpMetadata: { contentType: ct } });
    if (s.logo_key) await env.BUCKET.delete(s.logo_key);
    await setSettings(env, { logo_key: key });
    return json({ ok: true });
  }
  if (path === '/api/admin/logo' && m === 'DELETE') {
    requireOwner(user);
    const s = await getSettings(env);
    if (s.logo_key) await env.BUCKET.delete(s.logo_key);
    // 로고로 만든 앱 아이콘도 지워서 기본 아이콘으로 돌아가요
    if (s.app_icon) await env.BUCKET.delete(Object.keys(APP_ICONS).map((n) => appIconKey(s.app_icon, n)));
    await setSettings(env, { logo_key: '', app_icon: '', app_icon_from: '' });
    return json({ ok: true });
  }
  // ---------------------------------------------------------------- 휴대폰 앱 아이콘 (원장님 브라우저가 학원 로고로 만들어 올려요, public/assets/appicon.js)
  if (path === '/api/admin/app-icon' && m === 'POST') {
    requireOwner(user);
    const b = await readJson(request);
    const icons = b.icons && typeof b.icons === 'object' ? b.icons : {};
    const files = [];
    for (const [name, size] of Object.entries(APP_ICONS)) {
      const m64 = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(icons[name] || ''));
      if (!m64) throw new HttpError(400, '앱 아이콘 그림이 모자라요.');
      const bin = atob(m64[1]);
      if (bin.length > 1536 * 1024) throw new HttpError(400, '앱 아이콘 그림이 너무 커요.');
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      // PNG 이고 크기가 맞는지 (머리의 IHDR 너비와 높이)
      const sig = [137, 80, 78, 71, 13, 10, 26, 10];
      const dim = (o) => ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0;
      if (buf.length < 24 || sig.some((v, i) => buf[i] !== v) || dim(16) !== size || dim(20) !== size) throw new HttpError(400, '앱 아이콘 그림이 올바르지 않아요.');
      files.push([name, buf]);
    }
    const s = await getSettings(env);
    // 지금 로고로 만든 아이콘만 받아요 (만드는 사이에 로고가 바뀌었으면 다음에 새 로고로 다시 만들어요)
    if (!s.logo_key) throw new HttpError(400, '학원 로고를 먼저 올려 주세요.', 'no_logo');
    // from 은 만든 로고 버전과 바탕색 ('1793362489644:navy')
    if (str(b.from, 40).split(':')[0] !== logoVer(s)) throw new HttpError(409, '로고가 바뀌었어요. 새 로고로 다시 만들어요.', 'logo_changed');
    const ver = Date.now().toString(36);
    for (const [name, buf] of files) await env.BUCKET.put(appIconKey(ver, name), buf, { httpMetadata: { contentType: 'image/png' } });
    if (s.app_icon) await env.BUCKET.delete(Object.keys(APP_ICONS).map((n) => appIconKey(s.app_icon, n)));
    await setSettings(env, { app_icon: ver, app_icon_from: str(b.from, 40) });
    return json({ ok: true, app_icon: ver });
  }
  if (path === '/api/admin/app-icon' && m === 'DELETE') {
    requireOwner(user);
    const s = await getSettings(env);
    if (s.app_icon) await env.BUCKET.delete(Object.keys(APP_ICONS).map((n) => appIconKey(s.app_icon, n)));
    await setSettings(env, { app_icon: '', app_icon_from: '' });
    return json({ ok: true });
  }
  return null;
}
