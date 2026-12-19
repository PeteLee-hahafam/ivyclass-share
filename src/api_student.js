import { HttpError, json, readJson, str, int, now, getSettings, bitsDecode, bitsEncode, safeParse, callText, logoUrl, asgFor } from './util.js';
import { lectureLinks } from './media.js';
import { cdnUrl } from './cdn.js';
import { voiceOf } from './api_engine.js';
import { readQuiz, quizInfo, publicQuiz, reviewQuiz, gradeAll, attemptOut, saveAttempt, attachPassages } from './quiz.js';
import { studentExtras } from './api_bank.js';
import { studentExams } from './api_exam.js';
import { alertsOf } from './alerts.js';
import { otherAlerts } from './homework.js';
import { reviewCount, handleReviewStudent } from './api_review.js';
import { chunkInfo, chunkRecentlyCompleted, chunkTodo, fillChunkCounts, handleChunksStudent } from './api_chunks.js';
import { ltAssigned } from './api_lt.js';

// 잘라낸 구간은 빼고 셉니다: [본 초, 봐야 할 초] (딴 짓 경고를 되돌릴 때도 써요, focus.js)
export function watchedSeconds(bits, duration, cuts) {
  const skip = new Uint8Array(duration);
  for (const c of cuts || []) {
    const a = Math.max(0, Math.ceil(Number(c[0]) || 0));
    const b = Math.min(duration, Math.floor(Number(c[1]) || 0));
    for (let i = a; i < b; i++) skip[i] = 1;
  }
  let seen = 0;
  let need = 0;
  for (let i = 0; i < duration; i++) {
    if (skip[i]) continue;
    need++;
    if (bits[i >> 3] & (1 << (i & 7))) seen++;
  }
  return [seen, Math.max(1, need)];
}

export async function studentLectures(env, u) {
  if (!u.class_id) return [];
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.title, l.source, l.duration, l.thumb_key, l.note_key, l.practice_key, json_extract(l.options, '$.shelf') AS shelf, json_extract(l.options, '$.gr_cid') AS gr_cid, json_extract(l.options, '$.kind') AS kind, (l.script IS NOT NULL) AS has_script, l.chunk_n,
            a.due_at, a.note, a.created_at AS assigned_at, a.closed_at,
            p.percent, p.completed_at, p.updated_at, p.last_pos, p.views,
            json_array_length(l.quiz, '$.items') AS quiz_n, qa.score AS quiz_score, qa.total AS quiz_total,
            json_array_length(l.homework, '$.items') AS hw_n, ha.score AS hw_score, ha.total AS hw_total
       FROM assignments a JOIN lectures l ON l.id = a.lecture_id
       LEFT JOIN progress p ON p.lecture_id = l.id AND p.user_id = ?
       LEFT JOIN quiz_attempts qa ON qa.lecture_id = l.id AND qa.user_id = ? AND qa.quiz_ver = json_extract(l.quiz, '$.ver')
       LEFT JOIN hw_attempts ha ON ha.lecture_id = l.id AND ha.user_id = ? AND ha.hw_ver = json_extract(l.homework, '$.ver')
      WHERE a.class_id = ? AND l.status = 'done' AND ${asgFor('a', String(int(u.id)))}
      ORDER BY (p.completed_at IS NOT NULL), (a.due_at IS NULL), a.due_at, a.created_at DESC`,
  )
    .bind(u.id, u.id, u.id, u.class_id)
    .all();
  return results.map((r) => ({
    id: r.id,
    title: r.title,
    source: r.source,
    duration: r.duration,
    has_thumb: !!r.thumb_key,
    has_note: !!r.note_key,
    has_practice: !!r.practice_key,
    has_script: !!r.has_script,
    // 끊어 읽기 연습에 쓸 문장 수 (0031). null 이면 아직 세지 않은 강의
    chunk_n: r.chunk_n ?? null,
    // 자료실 (비어 있으면 화면이 출처 글자로 나눠요)
    shelf: r.shelf || null,
    // 강의 종류 (11/30): 모의고사·부교재 강의 이름 앞에 [풀이]·[내신] 꼬리표를 붙일 때 써요 (shelf.js lecKindTag)
    kind: r.kind || null,
    due_at: r.due_at,
    note: r.note,
    assigned_at: r.assigned_at,
    // 선생님이 목록에서 지운(정리한) 과제: 학생 앱에는 그대로 있고, 안 끝냈어도 경고하지 않아요
    closed: !!r.closed_at,
    percent: r.percent || 0,
    completed_at: r.completed_at,
    updated_at: r.updated_at,
    last_pos: r.last_pos || 0,
    views: r.views || 0,
    quiz_n: r.quiz_n || 0,
    quiz_score: r.quiz_score ?? null,
    quiz_total: r.quiz_total ?? null,
    hw_n: r.hw_n || 0,
    hw_score: r.hw_score ?? null,
    hw_total: r.hw_total ?? null,
  }));
}

export async function canSeeLecture(env, user, lectureId) {
  if (user.role === 'admin') return true;
  const r = await env.DB.prepare(
    `SELECT 1 FROM assignments a JOIN lectures l ON l.id = a.lecture_id WHERE a.lecture_id = ? AND a.class_id = ? AND l.status = 'done' AND ${asgFor('a', String(int(user.id) || -1))}`,
  )
    .bind(lectureId, user.class_id || -1)
    .first();
  if (r) return true;
  // 문법 교재 강의 (11/14): 교재의 QR 로 여는 문법 개념 강의는 과제로 내지 않아도 학원 학생이면 볼 수 있어요
  const g = await env.DB.prepare("SELECT 1 FROM lectures WHERE id = ? AND status = 'done' AND json_extract(options, '$.kind') = 'gr_concept' AND json_extract(options, '$.gr_cid') IS NOT NULL").bind(lectureId).first();
  return !!g;
}

async function previewTarget(env, user, url) {
  // 선생님이 학생 화면을 볼 때는 고른 학생의 기록을 읽기만 해요
  if (user.role !== 'admin') return user;
  const uid = int(url.searchParams.get('as'));
  if (!uid) throw new HttpError(400, '미리 볼 학생을 골라 주세요.');
  const u = await env.DB.prepare("SELECT id, name, call_name, class_id, role, hw_from FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
  if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
  return u;
}

// 강의 중 이름을 부를 자리와 그 학생의 이름 목소리
async function nameInfo(env, l, target, preview) {
  const slots = safeParse(l.name_slots, []) || [];
  const opts = safeParse(l.options, {}) || {};
  if (!Array.isArray(slots) || !slots.length) return null;
  const voice = voiceOf(l.voice);
  const u = target.call_name !== undefined ? target : await env.DB.prepare('SELECT id, name, call_name FROM users WHERE id = ?').bind(target.id).first();
  const text = callText(u || target, (voice && voice.tone) || opts.tone);
  if (!text) return null;
  let clip = null;
  if (voice) {
    const c = await env.DB.prepare('SELECT text, created_at FROM name_clips WHERE user_id = ? AND voice = ?').bind(target.id, voice.k).first();
    if (c && c.text === text) clip = `/media/name/${l.id}?v=${c.created_at}${preview ? `&as=${target.id}` : ''}`;
  }
  return { slots, text, clip };
}

export async function handleStudent(request, env, path, user) {
  const url = new URL(request.url);
  let mm;
  // 복습 퀴즈 (api_review.js): 선생님의 학생 화면 보기에서는 풀어 볼 수만 있고 기록은 남지 않아요
  if (path === '/api/student/review') return handleReviewStudent(request, env, path, user, await previewTarget(env, user, url));
  // 교재 QR (11/14): 문법 교재 한 강의 대표 개념 번호로 가장 최근에 만든 강의를 찾아요
  if (path === '/api/student/gr/lec' && request.method === 'GET') {
    const cid = String(url.searchParams.get('cid') || '');
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(cid)) throw new HttpError(400, '강의를 찾을 수 없어요.');
    const l = await env.DB.prepare("SELECT id, title FROM lectures WHERE status = 'done' AND json_extract(options, '$.kind') = 'gr_concept' AND json_extract(options, '$.gr_cid') = ? ORDER BY id DESC LIMIT 1").bind(cid).first();
    return json({ id: l ? l.id : null, title: l ? l.title : '' });
  }
  if (path === '/api/student/lectures' && request.method === 'GET') {
    const target = await previewTarget(env, user, url);
    const s = await getSettings(env);
    const cls = target.class_id ? await env.DB.prepare('SELECT name FROM classes WHERE id = ?').bind(target.class_id).first() : null;
    // 홈 인사에 부를 이름 ('안녕, 하준아!'): 선생님이 정한 부를 이름이 있으면 그것으로
    const who = target.call_name !== undefined ? target : await env.DB.prepare('SELECT name, call_name FROM users WHERE id = ?').bind(target.id).first();
    const lectures = await studentLectures(env, target);
    const exams = await studentExams(env, target);
    const t = now();
    // 문법 문제지, 듣기, 단어 시험, 시험의 마감 경고와 남은 수 (11/11). 문제가 생겨도 강의 목록은 보여요
    const other = await otherAlerts(env, target, t, exams).catch(() => ({ alerts: [], hw: { grammar: [], listen: [], voca: [] } }));
    // 끊어 읽기 연습 (0031): 아직 세지 않은 예전 강의를 몇 개씩 세어 두고, 다 봤는데 연습을 안 한 강의를 홈 복습 칸에 알려 줘요
    if (s.chunk_read) {
      const recent = lectures.filter((l) => chunkRecentlyCompleted(l.completed_at, t))
        .sort((a, b) => b.completed_at - a.completed_at);
      await fillChunkCounts(env, recent).catch(() => {});
    }
    return json({
      lectures,
      exams,
      chunks: await chunkTodo(env, target, lectures, t, s.chunk_read).catch(() => []),
      // 받은 문법 문제지, 듣기, 단어 시험 (홈이 '남은 숙제'와 숙제 카드를 한 번에 그려요)
      hw: other.hw,
      // 복습 퀴즈: 지금 복습할 강의 수 (강의를 다 본 지 이틀, 일주일, 3주 뒤. api_review.js)
      review: { n: await reviewCount(env, target, lectures, t, s.review_quiz).catch(() => 0) },
      // 선생님이 지정한 레벨테스트 (아직 안 끝난 것): 홈에 카드로 떠요
      lt: target.id ? await ltAssigned(env, target.id).catch(() => null) : null,
      student: { name: target.name, class_name: cls ? cls.name : null, call: callText(who || target) },
      complete_threshold: s.complete_threshold,
      // 안 끝낸 숙제 경고 (마감 지남, 곧 마감). 원장님이 설정에서 끄면 비어 있어요
      alerts: s.hw_warn ? [...alertsOf(lectures, t), ...other.alerts].sort((a, b) => a.due_at - b.due_at) : [],
    });
  }
  // 학생이 앱에서 경고 창을 봤어요: 강의마다 본 횟수와 때를 적어 둬요 (선생님 과제 화면에 '경고를 본 학생'으로 보여요)
  if (path === '/api/student/alerts/seen' && request.method === 'POST') {
    if (user.role !== 'student') return json({ ok: true });
    const b = await readJson(request);
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 20);
    if (!ids.length || !user.class_id) return json({ ok: true });
    const { results } = await env.DB.prepare(`SELECT a.lecture_id FROM assignments a WHERE a.class_id = ? AND a.lecture_id IN (${ids.map(() => '?').join(',')}) AND ${asgFor('a', String(int(user.id)))}`).bind(user.class_id, ...ids).all();
    const t = now();
    if (results.length) {
      await env.DB.batch(
        results.map((r) =>
          env.DB.prepare(
            `INSERT INTO hw_alerts (user_id, lecture_id, seen_n, seen_at) VALUES (?, ?, 1, ?)
             ON CONFLICT(user_id, lecture_id) DO UPDATE SET seen_n = seen_n + 1, seen_at = excluded.seen_at`,
          ).bind(user.id, r.lecture_id, t),
        ),
      );
    }
    return json({ ok: true, n: results.length });
  }
  if ((mm = path.match(/^\/api\/student\/lectures\/(\d+)$/)) && request.method === 'GET') {
    const id = int(mm[1]);
    const target = await previewTarget(env, user, url);
    if (!(await canSeeLecture(env, target, id))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    const l = await env.DB.prepare(
      'SELECT id, title, source, duration, video_key, note_key, practice_key, thumb_key, subtitle_key, edit, summary, name_slots, voice, options, quiz, (script IS NOT NULL) AS has_script, chunk_n FROM lectures WHERE id = ?',
    )
      .bind(id)
      .first();
    const a = await env.DB.prepare('SELECT due_at, note FROM assignments WHERE lecture_id = ? AND class_id = ?').bind(id, target.class_id || -1).first();
    const p = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND lecture_id = ?').bind(target.id, id).first();
    const s = await getSettings(env);
    const edit = safeParse(l.edit, null) || {};
    const quiz = readQuiz(l.quiz);
    const qa = quiz ? await env.DB.prepare('SELECT * FROM quiz_attempts WHERE user_id = ? AND lecture_id = ? AND quiz_ver = ?').bind(target.id, id, quiz.ver).first() : null;
    return json({
      quiz: quizInfo(quiz),
      quiz_result: qa ? { score: qa.score, total: qa.total, created_at: qa.created_at } : null,
      ...(await studentExtras(env, id, target.id)),
      // 끊어 읽기 연습 (0031): {n 문장 수, stat 지금까지 한 것}. 대본에 덩어리가 없는 강의나 꺼 둔 학원은 null
      chunk: l.has_script ? await chunkInfo(env, l, target.id, s.chunk_read).catch(() => null) : null,
      lecture: {
        id: l.id,
        title: l.title,
        source: l.source,
        duration: l.duration,
        has_note: !!l.note_key,
        has_practice: !!l.practice_key,
        has_thumb: !!l.thumb_key,
        has_script: !!l.has_script,
        due_at: a ? a.due_at : null,
        note: a ? a.note : null,
        cuts: Array.isArray(edit.cuts) ? edit.cuts : [],
        chapters: Array.isArray(edit.chapters) ? edit.chapters : [],
        strokes: Array.isArray(edit.strokes) ? edit.strokes : [],
        summary: safeParse(l.summary, null),
        // 자료실, 강의 종류, 문법 개념 (11/30): 강의 이름을 목록과 같게 ([풀이]·[내신] 꼬리표, 아이비 그래머 강 이름)
        ...(() => { const o = safeParse(l.options, {}) || {}; return { shelf: o.shelf || null, kind: o.kind || null, gr_cid: o.gr_cid || null }; })(),
      },
      name: await nameInfo(env, l, target, user.role === 'admin'),
      progress: p
        ? { bits: p.bits, percent: p.percent, last_pos: p.last_pos, max_pos: p.max_pos, completed_at: p.completed_at, views: p.views, reset_at: p.reset_at || 0 }
        : { bits: null, percent: 0, last_pos: 0, max_pos: 0, completed_at: null, views: 0, reset_at: 0 },
      // video: 서울 CDN 을 켜 두었으면 CDN 주소 (없으면 학생 화면이 지금처럼 /media/lecture/ID/video 를 써요, cdn.js)
      files: { ...(await lectureLinks(env, l, ['note', 'practice', 'subtitle'])), video: await cdnUrl(env, s, l.video_key) },
      rules: { prevent_skip: s.prevent_skip, complete_threshold: s.complete_threshold },
      // 딴 짓 경고 (설정에서 끌 수 있어요). 미리보기에서는 쓰지 않아요
      focus: s.focus_guard && user.role !== 'admin',
      preview: user.role === 'admin',
    });
  }
  // ---------------------------------------------------------------- 끊어 읽기 연습 (api_chunks.js): 선생님의 학생 화면 보기에서는 해 볼 수만 있고 기록은 남지 않아요
  if ((mm = path.match(/^\/api\/student\/lectures\/(\d+)\/chunks$/)) && (request.method === 'GET' || request.method === 'POST')) {
    const id = int(mm[1]);
    const target = await previewTarget(env, user, url);
    if (!(await canSeeLecture(env, target, id))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    return handleChunksStudent(request, env, id, user, target);
  }
  // ---------------------------------------------------------------- 필기용 강의노트 (note.html#강의/board): 영어 문장과 핵심 단어만 (해석과 판서는 학생이 적어요)
  if ((mm = path.match(/^\/api\/student\/lectures\/(\d+)\/note$/)) && request.method === 'GET') {
    const id = int(mm[1]);
    if (user.role !== 'student' || !(await canSeeLecture(env, user, id))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    const l = await env.DB.prepare('SELECT id, title, source, script FROM lectures WHERE id = ?').bind(id).first();
    const sc = safeParse(l && l.script, null);
    if (!sc || !Array.isArray(sc.sentences) || !sc.sentences.length) throw new HttpError(404, '이 강의는 강의노트를 만들 수 없어요.', 'no_script');
    const s = await getSettings(env);
    const cls = user.class_id ? await env.DB.prepare('SELECT name FROM classes WHERE id = ?').bind(user.class_id).first() : null;
    const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
    return json({
      lecture: { id: l.id, title: l.title, source: l.source || '' },
      // 칸의 이름(내용 정리의 제목, 주제, 요지, 글의 흐름 단계, 변형 포인트 유형)만 보내고 내용은 학생이 강의를 보며 채워요
      script: {
        title: sc.title || l.title,
        sentences: list(sc.sentences).map((x) => ({ n: x.n, en: x.en, ...(x.heading ? { heading: x.heading } : {}) })),
        vocab: list(sc.vocab).filter((v) => v.en).map((v) => ({ en: v.en })),
        summary: list(sc.summary).map((x) => ({ k: x.k || '' })),
        flow: list(sc.flow).map((x) => ({ k: x.k || '', hot: !!x.hot })),
        exam: list(sc.exam).map((x) => ({ k: x.k || '' })),
      },
      academy: { name: s.academy_name, phone: s.academy_phone, logo: logoUrl(s) },
      // 강의노트 머리의 반과 이름 칸을 채워 둬요
      student: { name: user.name, class_name: cls ? cls.name : '' },
    });
  }
  // ---------------------------------------------------------------- 확인 문제
  if ((mm = path.match(/^\/api\/student\/lectures\/(\d+)\/quiz$/)) && (request.method === 'GET' || request.method === 'POST')) {
    const id = int(mm[1]);
    const target = await previewTarget(env, user, url);
    if (!(await canSeeLecture(env, target, id))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    const l = await env.DB.prepare('SELECT id, title, quiz FROM lectures WHERE id = ?').bind(id).first();
    const quiz = readQuiz(l && l.quiz);
    if (!quiz) throw new HttpError(404, '이 강의에는 아직 확인 문제가 없어요.');
    const getAttempt = () => env.DB.prepare('SELECT * FROM quiz_attempts WHERE user_id = ? AND lecture_id = ? AND quiz_ver = ?').bind(target.id, id, quiz.ver).first();
    if (request.method === 'GET') {
      const a = await getAttempt();
      if (a) return json({ title: l.title, quiz: reviewQuiz(quiz), attempt: attemptOut(a) });
      const pub = publicQuiz(quiz);
      await attachPassages(env, pub.items, quiz.items, () => id);
      return json({ title: l.title, quiz: pub, attempt: null });
    }
    const b = await readJson(request);
    if (Number(b.ver) !== quiz.ver) throw new HttpError(409, '선생님이 문제를 새로 바꿨어요. 화면을 새로 고쳐서 다시 풀어 주세요.', 'quiz_changed');
    const g = gradeAll(quiz, b.answers);
    // 선생님 미리보기는 채점만 하고 남기지 않아요
    if (user.role === 'admin') return json({ quiz: reviewQuiz(quiz), attempt: { id: 0, score: g.score, total: g.total, created_at: now(), answers: g.answers, results: g.results }, preview: true });
    const old = await getAttempt();
    if (old) return json({ quiz: reviewQuiz(quiz), attempt: attemptOut(old), already: true });
    // 채점에 쓴 문제가 저장할 때도 그대로일 때만 넣어요 (그사이 선생님이 정답을 고쳤으면 새 정답으로 다시 채점)
    const used = await saveAttempt(env, { table: 'quiz_attempts', col: 'quiz', ver: 'quiz_ver' }, user.id, id, l.quiz, b.answers);
    return json({ quiz: reviewQuiz(used), attempt: attemptOut(await getAttempt()) });
  }
  if (path === '/api/student/progress' && request.method === 'POST') {
    const b = await readJson(request);
    const id = int(b.lecture_id);
    if (user.role === 'admin') return json({ ok: true, preview: true });
    if (!(await canSeeLecture(env, user, id))) throw new HttpError(404, '이 강의는 볼 수 없어요.');
    const l = await env.DB.prepare('SELECT duration, edit FROM lectures WHERE id = ?').bind(id).first();
    const duration = Math.max(1, Math.ceil(l.duration || Number(b.duration) || 0));
    if (!duration || duration > 6 * 3600) throw new HttpError(400, '영상 길이를 알 수 없어요.');
    const s = await getSettings(env);
    const cur = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND lecture_id = ?').bind(user.id, id).first();
    const mine = bitsDecode(cur ? cur.bits : null, duration);
    // 딴 짓 두 번째 경고로 처음부터 다시 보게 됐는데, 그 전에 연 화면이 예전 구간을 보내면 받지 않아요 (focus.js)
    const stale = !!(cur && cur.reset_at && (int(b.epoch) || 0) < cur.reset_at);
    const inc = bitsDecode(stale ? null : b.bits, duration);
    for (let i = 0; i < mine.length; i++) mine[i] |= inc[i];
    const edit = safeParse(l.edit, null) || {};
    const [watched, need] = watchedSeconds(mine, duration, edit.cuts);
    const percent = Math.min(100, Math.round((watched / need) * 100));
    const pos = Math.max(0, Math.min(duration, Number(b.pos) || 0));
    const t = now();
    const completed = cur && cur.completed_at ? cur.completed_at : percent >= s.complete_threshold ? t : null;
    const views = (cur ? cur.views : 0) + (b.started ? 1 : 0);
    // 시청 모습 (지난번 보낸 뒤로 늘어난 만큼): 넘긴 횟수, 다른 화면 보며 튼 초, 배속, 끊김
    const ev = b.ev && typeof b.ev === 'object' ? b.ev : {};
    const cnt = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
    const rate = Math.max(1, Math.min(4, Number(ev.rate) || 1));
    const device = str(b.device, 40) || null;
    await env.DB.prepare(
      `INSERT INTO progress (user_id, lecture_id, bits, watched, duration, percent, last_pos, max_pos, views, started_at, updated_at, completed_at,
                             skips, max_rate, away_sec, stalls, stall_sec, play_errs, device, frames, dropped)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, lecture_id) DO UPDATE SET bits = excluded.bits, watched = excluded.watched, duration = excluded.duration,
         percent = excluded.percent, last_pos = excluded.last_pos, max_pos = MAX(progress.max_pos, excluded.max_pos),
         views = excluded.views, updated_at = excluded.updated_at, completed_at = excluded.completed_at,
         skips = progress.skips + excluded.skips, max_rate = MAX(progress.max_rate, excluded.max_rate), away_sec = progress.away_sec + excluded.away_sec,
         stalls = progress.stalls + excluded.stalls, stall_sec = progress.stall_sec + excluded.stall_sec, play_errs = progress.play_errs + excluded.play_errs,
         device = COALESCE(excluded.device, progress.device), frames = progress.frames + excluded.frames, dropped = progress.dropped + excluded.dropped`,
    )
      .bind(
        user.id, id, bitsEncode(mine), watched, duration, percent, pos, pos, views, cur ? cur.started_at : t, t, completed,
        cnt(ev.skips, 50), rate, cnt(ev.away, 3600), cnt(ev.stalls, 100), cnt((Number(ev.stall_ms) || 0) / 1000, 3600), cnt(ev.errs, 100), device,
        cnt(ev.frames, 200000), cnt(ev.dropped, 200000),
      )
      .run();
    return json({ ok: true, percent, completed: !!completed, bits: bitsEncode(mine), ...(stale ? { reset: true, reset_at: cur.reset_at } : {}) });
  }
  return null;
}
