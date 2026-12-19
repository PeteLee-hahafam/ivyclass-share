// 아이비 보카마스터: 단어 공부 저장소 (migrations/0015_voca.sql 의 문서들)
// - 학생 앱 단어 탭과 선생님 반 → 단어 화면(public/assets/voca/)이 문서를 통째로 읽고 써요
// - 큰 문서(반 설정은 단어장이 수천 개면 200KB쯤)를 풀어 보지 않고 그대로 이어 붙여 보내요 (요청 한 번에 CPU 10ms)
// - 학생은 자기 문서(u<번호>)만 쓰고, 시험 문서는 자기 기록(attempts.u<번호>)만 고쳐요
// - 클래스카드 자료(세트 목록, 카드 묶음, 견본 자료)는 보관함 R2 voca/cc/ 에 있어요. 선생님이 반 → 단어에서 한 번 올려요
// - Claude 가 필요한 일(예문 해석 만들기, PDF 단어 뽑기, 뜻 채우기)은 학원 PC 엔진에게 맡겨요 (tasks.kind = claude_json)
import { HttpError, json, str, int, now, safeParse, getSettings, hmacHex, safeEqual } from './util.js';
import { serveObject } from './media.js';
import { vocaDay } from './homework.js';
import { submitVocaTest } from './voca_test_submit.js';
import { finishVocaQuiz } from './voca_quiz_finish.js';
import { answerVocaQuiz } from './voca_quiz_answer.js';

const STUDY_CLIENT = /^[a-z0-9]{8,40}$/i;
const STUDY_WINDOW_MS = 24 * 60 * 60 * 1000;
const STUDY_CLOCK_GRACE_MS = 60 * 1000;
const MAX_DOC = 1800 * 1024;
const MAX_CC = 24 * 1024 * 1024;
const PATH = /^(c\d+\/lab|c\d+\/tests\/[A-Za-z0-9_.~-]{1,80}|u\d+|sets\/[A-Za-z0-9_.~-]{1,160}|fix\/main)$/;
const inList = (n) => Array.from({ length: n }, () => '?').join(',');
const cidOf = (path) => (/^c(\d+)\//.test(path) ? int(path.slice(1)) : null);
const uidOf = (path) => (/^u\d+$/.test(path) ? int(path.slice(1)) : null);

// 새로 등록한 학생(0039 users.hw_from)은 등록한 날보다 먼저 반 전체에 낸 시험을 받지 않아요. 학생마다 낸 시험에 들어 있거나 이미 본 시험은 그대로예요.
// 시험 문서를 고르는 SQL 조건 (숫자만 넣어요). 문서는 풀지 않고 데이터베이스가 필요한 칸만 봐요
const testSkip = (w) =>
  w.from && w.me
    ? ` AND NOT (json_valid(data) AND COALESCE(json_extract(data, '$.day'), 99999999) < ${int(vocaDay(w.from))} AND json_type(data, '$.per.u${int(w.me)}') IS NULL AND json_type(data, '$.attempts.u${int(w.me)}') IS NULL)`
    : '';

// 학생이 보는 반 (선생님 미리보기는 고른 학생으로)
async function whoFor(env, user, url) {
  if (user.role !== 'admin') return { cid: user.class_id || null, me: user.id, preview: false, admin: false, from: user.hw_from || 0 };
  const as = int(url.searchParams.get('as'));
  if (as) {
    const u = await env.DB.prepare("SELECT id, class_id, hw_from FROM users WHERE id = ? AND role = 'student'").bind(as).first();
    if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
    return { cid: u.class_id || null, me: u.id, preview: true, admin: true, from: u.hw_from || 0 };
  }
  const cid = int(url.searchParams.get('class_id'));
  if (!cid) throw new HttpError(400, '반을 골라 주세요.');
  return { cid, me: null, preview: false, admin: true };
}

// 강의 단어: 다 본 강의를 최근 것부터 이만큼까지
const LEC_MAX = 40;
const LEC_SENT_MAX = 8;
const LEC_SENT_WORDS = 35;
// 강의 대본의 끊어 읽기 덩어리 (11/25, IMPROVE 다음 할 일): 이때 뒤에 처음 다 본 강의부터 문장의 덩어리와 뜻을 강의에서 배운 대로 넘겨요.
// 그 전에 다 본 강의는 예전처럼 아이비 보카가 어림해 끊어요 (autoChunks). 이미 낸 문장 시험의 조각 차례가 바뀌지 않게요.
const LEC_CHUNK_FROM = 1795618800; // 2026-11-26 00:00 KST (올리는 날 밤, 그 전에 낸 시험과 겹치지 않게)
// 대본 덩어리 [[영어, 뜻], ...]: 둘 이상이고, 모두 뜻이 있고, 이어 붙이면 문장과 같을 때만 (아니면 빈 배열)
const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();
function lecChunks(raw, en) {
  // 대본의 chunks 가 배열이 아니면 (숫자, 글자, 객체) 덩어리 없음으로 (GPT PR616: chunks:1 이면 강의 단어 전체가 실패했어요)
  const v = Array.isArray(raw) ? raw : typeof raw === 'string' ? safeParse(raw, null) : null;
  const list = (Array.isArray(v) ? v : []).filter((c) => c && typeof c === 'object');
  // 엔진이 낱말을 채워 넣은 덩어리(fill)가 있으면 뜻 맞추기에 쓰지 않고 어림 덩어리로 (GPT 제안 #762)
  if (list.some((c) => c.fill)) return [];
  const out = list.map((c) => [str(c.en, 200), str(c.ko, 200)]);
  if (out.length < 2 || out.some(([e, k]) => !e || !k) || !same(out.map(([e]) => e).join(' '), en)) return [];
  return out;
}
// 강의 대본의 단어(words, 1.6.0 엔진)와 핵심 단어(vocab)로 단어장 하나, 그 단어가 나온 문장으로 문장 하나를 만들어요.
// 단어 모양은 견본 강의 단어(library.json)와 같아요: { en, pos, ko, kl, f, sen, tr, form, src, syn, ant }
function lectureSets(l) {
  const useChunks = int(l.first_done, 0) >= LEC_CHUNK_FROM;
  const S = (safeParse(l.sents, []) || []).filter((x) => Array.isArray(x) && x[1]);
  const byN = new Map(S.map((x) => [int(x[0], 0), x]));
  const name = str(l.source || l.title, 80) || `강의 ${l.id}`;
  const list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');
  const strs = (v) => (Array.isArray(v) ? v.map((x) => str(x, 40)).filter(Boolean).slice(0, 3) : []);
  const words = [];
  const used = [];
  const seen = new Set();
  for (const x of [...list(safeParse(l.words, [])), ...list(safeParse(l.vocab, []))]) {
    const en = str(x.en, 60);
    const ko = str(x.ko, 80);
    const k = en.toLowerCase();
    if (!en || !ko || !/[A-Za-z]/.test(en) || seen.has(k)) continue;
    seen.add(k);
    // 단어가 나온 문장: 대본이 적은 번호, 없으면 그 말이 든 첫 문장
    let s = byN.get(int(x.n, 0));
    if (!s || !String(s[1]).toLowerCase().includes(k.split(' ')[0])) s = S.find((r) => String(r[1]).toLowerCase().includes(k)) || null;
    if (s && !used.includes(s)) used.push(s);
    words.push({ en, pos: '', ko, kl: ko, f: 0, sen: s ? str(s[1], 600) : '', tr: s ? str(s[2], 600) : '', form: en, src: name, syn: strs(x.syn), ant: strs(x.ant) });
    if (words.length >= 40) break;
  }
  const out = [];
  if (words.length) out.push({ id: `lec${l.id}`, kind: 'lecture', name, note: '강의 단어', words });
  const sents = used
    .filter((s) => s[2] && String(s[1]).split(/\s+/).length <= LEC_SENT_WORDS)
    .sort((a, b) => int(a[0], 0) - int(b[0], 0))
    .slice(0, LEC_SENT_MAX)
    .map((s) => {
      const en = str(s[1], 600);
      const chunks = useChunks ? lecChunks(s[3], en) : [];
      return { en, ko: str(s[2], 600), src: name, ...(chunks.length ? { chunks } : {}) };
    });
  if (sents.length) out.push({ id: `lec${l.id}s`, kind: 'lecture', track: 's', name: `${name} 문장`, note: '강의 문장', sents });
  return out;
}

// 문서 줄들을 JSON 글자 그대로 이어 붙여요: {"<이름>": <data>, ...}
const obj = (rows, keyOf) => `{${rows.map((r) => `${JSON.stringify(keyOf(r))}:${r.data}`).join(',')}}`;

// 로그인 세션으로 이 저장소의 발행 시각만 서명해요. 브라우저나 서버에서 재시도할 때 발행 시각을 바꾸지 않아요.
function studyWindowSignature(user, client, issuedAt) {
  return hmacHex(user.token, `ivy-voca-study-v1/${user.id}/${client}/${issuedAt}`);
}

async function studyWindowIssuedAt(value, user, client) {
  const parts = /^(\d{13})\.([a-f0-9]{64})$/.exec(value);
  if (!parts || !user.token || !safeEqual(parts[2], await studyWindowSignature(user, client, parts[1]))) {
    throw new HttpError(410, '이 화면의 저장 기한을 확인할 수 없어요. 단어 화면을 새로 열어 주세요.', 'voca_study_window_expired');
  }
  return Number(parts[1]);
}

async function issueStudyWindow(user, client) {
  const issuedAt = Date.now();
  return `${issuedAt}.${await studyWindowSignature(user, client, issuedAt)}`;
}

export async function handleVoca(request, env, path, user) {
  if (!path.startsWith('/api/voca/') && !path.startsWith('/api/admin/voca/')) return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  if (path === '/api/voca/study-window' && m === 'GET') {
    const client = url.searchParams.get('client') || '';
    if (user.role !== 'student' || !user.token) throw new HttpError(403, '이 화면은 학생만 사용할 수 있어요.');
    if (!STUDY_CLIENT.test(client)) throw new HttpError(400, '단어 화면을 다시 열어 주세요.');
    return json({ studyWindow: await issueStudyWindow(user, client) });
  }

  // ---------------------------------------------------------------- 처음 열 때 한 번에: 반 설정, 자료 고침, 단어장, 시험, 학생 기록, 명단
  if (path === '/api/voca/state' && m === 'GET') {
    const w = await whoFor(env, user, url);
    if (!w.cid) return json({ cid: null, me: w.me ? `u${w.me}` : null });
    const reportDay = (key) => {
      const value = url.searchParams.get(key);
      return /^-?\d{1,8}$/.test(value || '') ? Number(value) : null;
    };
    const reportFrom = reportDay('report_from');
    const reportTo = reportDay('report_to');
    const report = w.admin && !w.preview && reportFrom != null && reportTo != null && reportTo >= reportFrom && reportTo - reportFrom < 40;
    const roster = (await env.DB.prepare("SELECT id, name FROM users WHERE role = 'student' AND active = 1 AND class_id = ? ORDER BY name").bind(w.cid).all()).results;
    const stuPaths = w.admin && !w.preview ? roster.map((r) => `u${r.id}`) : [`u${w.me}`];
    const qs = [
      env.DB.prepare('SELECT path, data, updated_at FROM voca_docs WHERE path IN (?, ?)').bind(`c${w.cid}/lab`, 'fix/main'),
      env.DB.prepare("SELECT path, data, updated_at FROM voca_docs WHERE path LIKE 'sets/%'"),
      env.DB.prepare(`SELECT path, data, updated_at FROM voca_docs WHERE cid = ? AND path LIKE ?${testSkip(w)}`).bind(w.cid, `c${w.cid}/tests/%`),
    ];
    for (let i = 0; i < stuPaths.length; i += 90) {
      const c = stuPaths.slice(i, i + 90);
      qs.push(env.DB.prepare(`SELECT path, data, updated_at FROM voca_docs WHERE path IN (${inList(c.length)})`).bind(...c));
    }
    // 학습 보고서를 열 때만 해당 기간에 낸 보관 시험을 함께 읽어요.
    if (report) {
      qs.push(env.DB.prepare(`SELECT data FROM voca_docs d WHERE cid = ? AND path LIKE ? AND EXISTS (
        SELECT 1 FROM json_each(CASE WHEN json_valid(d.data) THEN d.data ELSE '{}' END, '$.attempts') a
        WHERE CASE WHEN a.type = 'object' THEN CAST(COALESCE(json_extract(a.value, '$.day'), json_extract(d.data, '$.day')) AS INTEGER) END BETWEEN ? AND ?
      )`).bind(w.cid, `c${w.cid}/tests-hidden/%`, reportFrom, reportTo));
    }
    const [base, sets, tests, ...stu] = await env.DB.batch(qs);
    const archivedTests = report ? stu.pop().results : [];
    const lab = base.results.find((r) => r.path === `c${w.cid}/lab`);
    const fix = base.results.find((r) => r.path === 'fix/main');
    const stus = stu.flatMap((r) => r.results);
    const at = Math.max(0, ...[...base.results, ...sets.results, ...tests.results, ...stus].map((r) => r.updated_at));
    const st = await getSettings(env);
    const studyClient = url.searchParams.get('studyClient') || '';
    const studyWindow = !w.admin && user.token && STUDY_CLIENT.test(studyClient) ? await issueStudyWindow(user, studyClient) : null;
    const body = `{"cid":${w.cid},"me":${w.me ? `"u${w.me}"` : 'null'},"preview":${w.preview},"focus":${!!st.focus_guard && !w.admin},"at":${at || Date.now()},`
      + `"roster":${JSON.stringify(roster.map((r) => ({ sid: `u${r.id}`, name: r.name })))},`
      + (studyWindow ? `"studyWindow":${JSON.stringify(studyWindow)},` : '')
      + `"lab":${lab ? lab.data : 'null'},"fix":${fix ? fix.data : 'null'},`
      + `"studentVersions":${JSON.stringify(Object.fromEntries(stus.map((r) => [r.path, r.updated_at])))},`
      + `"sets":${obj(sets.results, (r) => r.path.slice(5))},"tests":${obj(tests.results, (r) => r.path.split('/').pop())},`
      + (report ? `"archivedTests":[${archivedTests.map((r) => r.data).join(',')}],` : '')
      + `"students":${obj(stus, (r) => r.path)}}`;
    return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  // ---------------------------------------------------------------- 강의 단어 (11/10): 반에 낸 강의를 다 본 학생에게 다음 날 그 강의의 단어와 문장이 들어가요
  // 학생 앱이 날짜를 보고 걸러요(다 본 날보다 뒤). 여기서는 다 본 강의의 단어장, 문장과 다 본 때만 줘요.
  // 큰 대본을 통째로 풀지 않게 데이터베이스가 단어, 핵심 단어, 문장(번호, 영어, 해석)만 꺼내요 (요청 한 번에 CPU 10ms)
  if (path === '/api/voca/lec' && m === 'GET') {
    const w = await whoFor(env, user, url);
    if (!w.cid) return json({ sets: [], done: {} });
    const rows = (
      await env.DB.prepare(
        `SELECT p.user_id, p.lecture_id, p.completed_at FROM progress p
          JOIN assignments a ON a.lecture_id = p.lecture_id AND a.class_id = ?
          JOIN users u ON u.id = p.user_id
          WHERE p.completed_at IS NOT NULL AND ${w.me ? 'p.user_id = ?' : "u.class_id = ? AND u.role = 'student' AND u.active = 1"}
          ORDER BY p.completed_at DESC LIMIT 2000`,
      )
        .bind(w.cid, w.me || w.cid)
        .all()
    ).results;
    const done = {};
    const order = [];
    for (const r of rows) {
      (done[`u${r.user_id}`] ||= {})[r.lecture_id] = r.completed_at;
      if (!order.includes(r.lecture_id)) order.push(r.lecture_id);
    }
    const ids = order.slice(0, LEC_MAX);
    if (!ids.length) return json({ sets: [], done });
    const lecs = (
      await env.DB.prepare(
        `SELECT l.id, l.title, l.source, json_extract(l.script, '$.words') AS words, json_extract(l.script, '$.vocab') AS vocab,
            (SELECT json_group_array(json_array(json_extract(s.value, '$.n'), json_extract(s.value, '$.en'), json_extract(s.value, '$.ko'), json_extract(s.value, '$.chunks')))
               FROM json_each(l.script, '$.sentences') s) AS sents,
            (SELECT MIN(p.completed_at) FROM progress p WHERE p.lecture_id = l.id AND p.completed_at IS NOT NULL) AS first_done
          FROM lectures l WHERE l.id IN (${inList(ids.length)}) AND l.script IS NOT NULL AND json_valid(l.script)`,
      )
        .bind(...ids)
        .all()
    ).results;
    const sets = [];
    for (const l of lecs) sets.push(...lectureSets(l));
    return json({ sets, done });
  }

  // ---------------------------------------------------------------- 그 뒤로 바뀐 것만 (다른 기기, 다른 선생님, 학생들)
  if (path === '/api/voca/changes' && m === 'GET') {
    const w = await whoFor(env, user, url);
    const since = int(url.searchParams.get('since'), 0);
    if (!w.cid) return json({ at: Date.now(), docs: {}, alive: [] });
    const mine = w.admin && !w.preview ? null : `u${w.me}`;
    const [rows, alive] = await env.DB.batch([
      env.DB.prepare(
        `SELECT path, data, updated_at, src FROM voca_docs WHERE updated_at >= ? AND (path IN (?, ?) OR path LIKE 'sets/%' OR (cid = ? AND path LIKE ?${testSkip(w)}) OR ${
          mine ? 'path = ?' : `path IN (SELECT 'u' || id FROM users WHERE role = 'student' AND class_id = ?)`
        }) LIMIT 400`,
      ).bind(since, `c${w.cid}/lab`, 'fix/main', w.cid, `c${w.cid}/tests/%`, mine || w.cid),
      // 지운 단어장과 시험을 알아보려고 지금 있는 이름만
      env.DB.prepare(`SELECT path FROM voca_docs WHERE path LIKE 'sets/%' OR (cid = ? AND path LIKE ?${testSkip(w)})`).bind(w.cid, `c${w.cid}/tests/%`),
    ]);
    const at = Math.max(since, ...rows.results.map((r) => r.updated_at));
    const docs = `{${rows.results.map((r) => `${JSON.stringify(r.path)}:{"src":${JSON.stringify(r.src || '')},"at":${r.updated_at},"data":${r.data}}`).join(',')}}`;
    const body = `{"at":${at},"docs":${docs},"alive":${JSON.stringify(alive.results.map((r) => r.path))}}`;
    return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  if (path === '/api/voca/submit' && m === 'POST') return submitVocaTest(request, env, user);
  if (path === '/api/voca/quiz-answer' && m === 'POST') return answerVocaQuiz(request, env, user);
  if (path === '/api/voca/quiz-finish' && m === 'POST') return finishVocaQuiz(request, env, user);

  // ---------------------------------------------------------------- 문서 쓰기
  if (path === '/api/voca/doc' && m === 'PUT') {
    const len = int(request.headers.get('Content-Length'), 0);
    if (len > MAX_DOC + 400) throw new HttpError(413, '저장할 내용이 너무 커요.');
    const text = await request.text();
    if (text.length > MAX_DOC + 400) throw new HttpError(413, '저장할 내용이 너무 커요.');
    const b = safeParse(text, null);
    const p = b && typeof b.path === 'string' && PATH.test(b.path) ? b.path : null;
    if (!p || !b.data || typeof b.data !== 'object') throw new HttpError(400, '저장할 내용이 올바르지 않아요.');
    const ts = Date.now();
    const src = str(request.headers.get('X-Voca-Client'), 40) || null;
    if (user.role !== 'admin') {
      if (p === `u${user.id}`) {
        const ownsQuizHistory = request.headers.get('X-Voca-Qlog') === '1';
        const quizId = b.data.qses?.runId;
        const quizStart = typeof quizId === 'string' && b.quizStart === quizId;
        const quizBase = typeof b.quizBase === 'string' ? b.quizBase : null;
        const student = { ownsQuizHistory, quizStart, quizBase };
        if (ownsQuizHistory && request.headers.get('X-Voca-Study-Rebase') === '1'
          && src && STUDY_CLIENT.test(src) && Number.isSafeInteger(b.studySeq) && b.studySeq > 0) {
          const baseAt = Number.isSafeInteger(b.studyAt) && b.studyAt >= 0 ? b.studyAt : null;
          const studyWindow = request.headers.get('X-Voca-Study-Window');
          const issuedAt = studyWindow === null ? null : await studyWindowIssuedAt(studyWindow, user, src);
          return saveStudentStudy(env, { path: p, uid: user.id, data: b.data, at: ts, src, seq: b.studySeq, student, baseAt, issuedAt });
        }
        const saved = await put(env, p, null, user.id, JSON.stringify(b.data), ts, user.id, src, student);
        if (!saved.meta.changes) {
          const error = '다른 화면에서 학습 기록이 바뀌었어요. 화면을 새로 열고 이어서 공부해 주세요.';
          const code = 'voca_study_before_test';
          throw new HttpError(409, error, code);
        }
        return json({ ok: true, at: saved.results[0].updated_at });
      }
      // 시험: 자기 기록만 더해요. 데이터베이스가 문서 안에서 자기 칸만 바꿔요 (11/11: 예전에는 문서를 읽고 고쳐서 통째로 다시 썼는데,
      // 반 전체가 같이 시험을 보면 읽고 쓰는 사이에 낸 다른 학생의 기록이 지워질 수 있었어요)
      const tid = user.class_id && p.startsWith(`c${user.class_id}/tests/`) ? p : null;
      if (!tid) throw new HttpError(403, '고칠 수 없는 자료예요.');
      const a = b.data.attempts && b.data.attempts[`u${user.id}`];
      if (!a || typeof a !== 'object') throw new HttpError(400, '낼 답이 없어요.');
      const mine = JSON.stringify(a);
      if (mine.length > 60000) throw new HttpError(413, '저장할 내용이 너무 커요.');
      // 두 창에서 같은 시험을 다시 보면, 늦게 온 답이 이미 저장된 첫 점수와 최고점을 낮추지 않아요.
      const saved = await env.DB.prepare(
        `WITH attempts AS (
           SELECT json_extract(data, ?1) AS previous, json(?2) AS incoming
           FROM voca_docs WHERE path = ?6 AND json_valid(data)
         ), scores AS (
           SELECT incoming, json_extract(previous, '$.total') AS old_total,
             json_extract(incoming, '$.total') AS total,
             COALESCE(json_extract(previous, '$.first'), json_extract(previous, '$.score')) AS first,
             COALESCE(json_extract(previous, '$.best'), json_extract(previous, '$.score')) AS best,
             json_extract(incoming, '$.score') AS score,
             json_extract(incoming, '$.best') AS claimed_best
           FROM attempts
         )
         UPDATE voca_docs
         SET data = json_set(
           CASE WHEN json_type(data, '$.attempts') = 'object' THEN data ELSE json_set(data, '$.attempts', json('{}')) END,
           ?1, json((SELECT CASE
             WHEN typeof(old_total) = 'integer' AND typeof(total) = 'integer' AND old_total = total AND total > 0
               AND typeof(first) = 'integer' AND first BETWEEN 0 AND total
               AND typeof(best) = 'integer' AND best BETWEEN 0 AND total
               AND typeof(score) = 'integer' AND score BETWEEN 0 AND total
             THEN json_set(incoming, '$.first', first, '$.best', MAX(best, score,
               CASE WHEN typeof(claimed_best) = 'integer' AND claimed_best BETWEEN 0 AND total THEN claimed_best ELSE 0 END))
             ELSE incoming END FROM scores))),
           updated_at = MAX(updated_at + 1, ?3), updated_by = ?4, src = ?5
         WHERE path = ?6 AND json_valid(data) AND NOT EXISTS (
           SELECT 1 FROM voca_docs AS student WHERE student.path = ?7
             AND json_valid(student.data) AND json_type(student.data, '$.testSubmission') = 'text'
         )
         RETURNING json_extract(data, ?1 || '.first') AS first, json_extract(data, ?1 || '.best') AS best`,
      )
        .bind(`$.attempts.u${user.id}`, mine, ts, user.id, src, p, `u${user.id}`)
        .first();
      if (!saved) {
        const migrated = await env.DB.prepare(
          `SELECT 1 FROM voca_docs WHERE path = ? AND json_valid(data) AND json_type(data, '$.testSubmission') = 'text'`,
        ).bind(`u${user.id}`).first();
        if (migrated) throw new HttpError(409, '이 창은 이전 시험 저장 방식을 사용해요. 화면을 새로 열고 시험을 내 주세요.', 'voca_test_reload');
        throw new HttpError(404, '시험을 찾을 수 없어요. 선생님이 지웠을 수 있어요.');
      }
      return json({ ok: true, at: ts, attemptSummary: saved });
    }
    const cid = cidOf(p);
    const uid = uidOf(p);
    if (cid) {
      const c = await env.DB.prepare('SELECT 1 FROM classes WHERE id = ?').bind(cid).first();
      if (!c) throw new HttpError(404, '반을 찾을 수 없어요.');
    }
    if (uid) {
      const u = await env.DB.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
      if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
    }
    await put(env, p, cid, uid, JSON.stringify(b.data), ts, user.id, src);
    return json({ ok: true, at: ts });
  }
  // 학원 공통 고침의 한 칸만 바꾸기 (11/22 GPT 검토 PR505): 세트 제목(setNames)과 지운 세트(hidden)는 그 세트 칸만 데이터베이스가 바꿔요.
  // 예전에는 문서를 통째로 다시 써서, 두 창에서 서로 다른 세트를 고치면 먼저 저장한 것이 사라질 수 있었어요. value 가 null 이면 그 칸을 빼요
  if (path === '/api/voca/fix' && m === 'POST') {
    if (user.role !== 'admin') throw new HttpError(403, '선생님만 고칠 수 있어요.');
    const text = await request.text();
    if (text.length > 4000) throw new HttpError(413, '고칠 내용이 너무 길어요.');
    const b = safeParse(text, null) || {};
    const field = ['setNames', 'hidden'].includes(b.field) ? b.field : null;
    const key = typeof b.key === 'string' && /^[A-Za-z0-9_.~:-]{1,160}$/.test(b.key) ? b.key : null;
    if (!field || !key) throw new HttpError(400, '고칠 내용이 올바르지 않아요.');
    const value = b.value == null ? null : field === 'setNames' ? str(b.value, 120) : { name: str(b.value && b.value.name, 200), at: str(b.value && b.value.at, 20) };
    if (field === 'setNames' && b.value != null && !value) throw new HttpError(400, '이름이 비었어요.');
    const log = b.log && typeof b.log === 'object' ? JSON.stringify({ at: str(b.log.at, 20), what: str(b.log.what, 300) }) : null;
    const ts = Date.now();
    const src = str(request.headers.get('X-Voca-Client'), 40) || null;
    const kp = `$.${field}."${key}"`;
    // 한 번에 (D1 batch 는 한 덩어리로 실행돼요): 문서가 없으면 만들고, 칸 그릇을 갖추고, 그 칸만 바꾸고, 기록을 한 줄 더하고, 기록은 300줄까지만
    const W = "path = 'fix/main'";
    const box = (f, empty) => env.DB.prepare(`UPDATE voca_docs SET data = json_set(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.${f}', json('${empty}')) WHERE ${W} AND (NOT json_valid(data) OR json_type(data, '$.${f}') IS NOT '${empty === '[]' ? 'array' : 'object'}')`);
    const steps = [
      env.DB.prepare(`INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src) VALUES ('fix/main', NULL, NULL, '{}', ?, ?, ?) ON CONFLICT(path) DO NOTHING`).bind(ts, user.id, src),
      box(field, '{}'),
      value == null
        ? env.DB.prepare(`UPDATE voca_docs SET data = json_remove(data, ?), updated_at = MAX(updated_at + 1, ?), updated_by = ?, src = ? WHERE ${W}`).bind(kp, ts, user.id, src)
        : env.DB.prepare(`UPDATE voca_docs SET data = json_set(data, ?, json(?)), updated_at = MAX(updated_at + 1, ?), updated_by = ?, src = ? WHERE ${W}`).bind(kp, JSON.stringify(value), ts, user.id, src),
    ];
    if (log) {
      steps.push(box('log', '[]'));
      steps.push(env.DB.prepare(`UPDATE voca_docs SET data = json_insert(data, '$.log[#]', json(?)) WHERE ${W}`).bind(log));
      steps.push(env.DB.prepare(`UPDATE voca_docs SET data = json_remove(data, '$.log[0]') WHERE ${W} AND json_array_length(data, '$.log') > 300`));
    }
    await env.DB.batch(steps);
    const row = await env.DB.prepare("SELECT data, updated_at FROM voca_docs WHERE path = 'fix/main'").first();
    return new Response(`{"ok":true,"at":${row.updated_at},"data":${row.data}}`, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (path === '/api/voca/doc' && m === 'DELETE') {
    if (user.role !== 'admin') throw new HttpError(403, '선생님만 지울 수 있어요.');
    const p = String(url.searchParams.get('path') || '');
    if (!PATH.test(p) || !/^(sets\/|c\d+\/tests\/)/.test(p)) throw new HttpError(400, '지울 수 없는 자료예요.');
    // 12/8: 응시 기록이 있는 단어 시험은 지우지 않고 c<반>/tests-hidden/ 아래로 옮겨 보관해요. 학생 앱·시험 목록에서는 사라지고(경로 목록에서 빠짐)
    // 옮기기와 빈 시험 지우기를 한 작업으로 묶어, 두 처리 사이에 새로 낸 답이 지워지지 않게 해요.
    const hasAttempts = "json_valid(data) AND json_type(data, '$.attempts') = 'object' AND EXISTS (SELECT 1 FROM json_each(data, '$.attempts'))";
    const remove = env.DB.prepare('DELETE FROM voca_docs WHERE path = ?').bind(p);
    if (/^c\d+\/tests\//.test(p)) {
      const kept = p.replace('/tests/', '/tests-hidden/') + `~${now()}`;
      const move = env.DB.prepare(`UPDATE voca_docs SET path = ?, updated_at = ? WHERE path = ? AND ${hasAttempts}`).bind(kept, Date.now(), p);
      const [moved] = await env.DB.batch([move, remove]);
      return json(moved.meta.changes ? { ok: true, kept: true } : { ok: true });
    }
    await remove.run();
    return json({ ok: true });
  }

  // 교재 QR은 반 명단과 학생 기록을 읽을 필요가 없어요. 학원 공통 교정만 내려요.
  if (path === '/api/admin/voca/book-fix' && m === 'GET') {
    const row = await env.DB.prepare("SELECT data FROM voca_docs WHERE path = 'fix/main'").first();
    return new Response(row?.data || 'null', { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  // ---------------------------------------------------------------- 클래스카드 자료 올리기 (선생님, 처음 한 번)
  if (path === '/api/admin/voca/cc' && m === 'GET') {
    const list = await env.BUCKET.list({ prefix: 'voca/cc/', limit: 200 });
    const head = list.objects.find((o) => o.key === 'voca/cc/index.json');
    return json({ files: list.objects.map((o) => ({ name: o.key.slice(8), size: o.size, at: Math.floor(o.uploaded.getTime() / 1000) })), ready: !!head, ver: head ? head.etag.slice(0, 10) : null });
  }
  if ((mm = path.match(/^\/api\/admin\/voca\/cc\/([a-z0-9_-]{1,40}\.json)$/)) && m === 'PUT') {
    const len = int(request.headers.get('Content-Length'), 0);
    if (!len || len > MAX_CC) throw new HttpError(413, '파일 크기가 올바르지 않아요.');
    const obj2 = await env.BUCKET.put(`voca/cc/${mm[1]}`, request.body, { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
    return json({ ok: true, size: obj2.size });
  }

  // ---------------------------------------------------------------- Claude 에게 묻기 (학원 PC 엔진이 대신 물어요)
  if (path === '/api/admin/voca/ask' && m === 'POST') {
    const text = await request.text();
    if (text.length > 400 * 1024) throw new HttpError(413, '부탁이 너무 길어요. 나눠서 보내 주세요.');
    const b = safeParse(text, {}) || {};
    const prompt = str(b.prompt, 300000);
    if (!prompt) throw new HttpError(400, '부탁할 내용이 없어요.');
    const tier = ['quick', 'default', 'complex'].includes(b.tier) ? b.tier : 'default';
    const r = await env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, payload, created_at, updated_at) VALUES ('claude_json', NULL, 'queued', ?, ?, ?) RETURNING id")
      .bind(JSON.stringify({ prompt, tier }), now(), now())
      .first();
    return json({ id: r.id });
  }
  if ((mm = path.match(/^\/api\/admin\/voca\/ask\/(\d+)$/)) && (m === 'GET' || m === 'DELETE')) {
    const id = int(mm[1]);
    if (m === 'DELETE') {
      await env.DB.prepare("DELETE FROM tasks WHERE id = ? AND kind = 'claude_json' AND status IN ('queued','done','failed')").bind(id).run();
      return json({ ok: true });
    }
    const t = await env.DB.prepare("SELECT status, progress_msg, error, result FROM tasks WHERE id = ? AND kind = 'claude_json'").bind(id).first();
    if (!t) throw new HttpError(404, '부탁을 찾을 수 없어요.');
    return json({ status: t.status, msg: t.progress_msg, error: t.error, result: t.status === 'done' ? safeParse(t.result, null) : null });
  }
  return null;
}

async function saveStudentStudy(env, { path, uid, data, at, src, seq, student, baseAt, issuedAt }) {
  const key = [uid, src];
  const stamp = crypto.randomUUID();
  const serialized = JSON.stringify(data);
  for (let attempt = 0; attempt < 3; attempt++) {
    const [clock, entry] = await env.DB.batch([
      env.DB.prepare('SELECT seq FROM voca_study_clocks WHERE user_id = ? AND client = ?').bind(...key),
      env.DB.prepare('SELECT data, updated_at FROM voca_docs WHERE path = ?').bind(path),
    ]);
    const row = entry.results[0];
    const current = safeParse(row?.data, null);
    const study = { data: current, at: row?.updated_at || 0 };
    if ((clock.results[0]?.seq || 0) >= seq) return json({ ok: true, replay: true, at: study.at, study });
    if (issuedAt !== null && (at - issuedAt >= STUDY_WINDOW_MS || issuedAt - at > STUDY_CLOCK_GRACE_MS)) {
      throw new HttpError(410, '이 화면의 저장 기한이 지났어요. 단어 화면을 새로 열어 주세요.', 'voca_study_window_expired');
    }
    if ((baseAt !== null && baseAt !== study.at) || (current?.quizReview ?? null) !== (data.quizReview ?? null)
      || (current?.testSubmission != null && current.testSubmission !== data.testSubmission)) {
      return json({ error: '다른 화면에서 학습 기록이 바뀌었어요.', code: 'voca_study_before_test', study }, 409);
    }
    const clockWrite = env.DB.prepare(`INSERT INTO voca_study_clocks (user_id, client, seq, stamp, at)
      SELECT ?, ?, ?, ?, ? WHERE COALESCE((SELECT updated_at FROM voca_docs WHERE path = ?), 0) = ?
      ON CONFLICT(user_id, client) DO UPDATE SET seq = excluded.seq, stamp = excluded.stamp, at = excluded.at
      WHERE excluded.seq > voca_study_clocks.seq`).bind(...key, seq, stamp, issuedAt === null ? 0 : at, path, study.at);
    const write = putStatement(env, path, null, uid, serialized, at, uid, src, student, [...key, seq, stamp]);
    const [accepted, saved] = await env.DB.batch([clockWrite, write]);
    if (accepted.meta.changes) return json({ ok: true, at: saved.results[0].updated_at });
  }
  throw new HttpError(503, '다른 화면이 저장 중이에요. 잠시 뒤 다시 저장할게요.', 'voca_study_busy');
}

function putStatement(env, path, cid, uid, data, ts, by, src, student, clock = null) {
  if (data.length > MAX_DOC) throw new HttpError(413, '저장할 내용이 너무 커요.');
  const quizHistory = `json_type(voca_docs.data, '$.quizHistory') = 'true'`;
  const keepReview = `CASE WHEN json_type(voca_docs.data, '$.quizReview') = 'text'
    THEN json_set(excluded.data, '$.quizReview', json_extract(voca_docs.data, '$.quizReview')) ELSE excluded.data END`;
  const alreadyFinished = `EXISTS (SELECT 1 FROM voca_quiz_finishes
    WHERE user_id = voca_docs.uid AND quiz_id = json_extract(excluded.data, '$.qses.runId'))`;
  const activeQuiz = `json_extract(voca_docs.data, '$.qses.runId')`;
  const keepActive = `(${activeQuiz} IS NOT NULL AND json_type(voca_docs.data, '$.qses.fin') IS NOT 'true'
    AND ${activeQuiz} IS NOT json_extract(excluded.data, '$.qses.runId') AND NOT ? AND ${activeQuiz} IS NOT ?)`;
  const nextStudy = `CASE WHEN ${alreadyFinished} OR ${keepActive}
    THEN json_set(CASE WHEN ${quizHistory} THEN json_set(${keepReview}, '$.qlog', json_extract(voca_docs.data, '$.qlog'), '$.quizHistory', json('true'))
      ELSE ${keepReview} END, '$.qses', json_extract(voca_docs.data, '$.qses'))
    WHEN ${quizHistory} THEN json_set(${keepReview}, '$.qlog', json_extract(voca_docs.data, '$.qlog'), '$.quizHistory', json('true'))
    ELSE ${keepReview} END`;
  return env.DB.prepare(
    `INSERT INTO voca_docs (path, cid, uid, data, updated_at, updated_by, src)
     SELECT ?, ?, ?, ${student ? "json_remove(?, '$.quizHistory', '$.quizReview')" : '?'}, ?, ?, ?
     ${clock ? `WHERE EXISTS (SELECT 1 FROM voca_study_clocks WHERE user_id = ? AND client = ? AND seq = ? AND stamp = ?)` : 'WHERE true'}
     ON CONFLICT(path) DO UPDATE SET data = ${student ? nextStudy : 'excluded.data'},
       updated_at = MAX(voca_docs.updated_at + 1, excluded.updated_at), updated_by = excluded.updated_by, src = excluded.src
     ${student ? `WHERE json_extract(voca_docs.data, '$.quizReview') IS json_extract(?, '$.quizReview')
       AND (json_extract(voca_docs.data, '$.testSubmission') IS NULL
       OR json_extract(voca_docs.data, '$.testSubmission') IS json_extract(excluded.data, '$.testSubmission'))
       ${student.ownsQuizHistory ? '' : `AND (json_type(voca_docs.data, '$.quizHistory') IS NOT 'true'
          OR json_extract(voca_docs.data, '$.qlog') IS json_extract(excluded.data, '$.qlog'))`}
       RETURNING updated_at` : ''}`,
  ).bind(path, cid, uid, data, ts, by, src, ...(clock || []), ...(student ? [Number(student.quizStart), student.quizBase, data] : []));
}

async function put(env, path, cid, uid, data, ts, by, src, student = null) {
  const stmt = putStatement(env, path, cid, uid, data, ts, by, src, student);
  return student ? stmt.all() : stmt.run();
}

// 클래스카드 자료 파일: 로그인한 사람만 (선생님, 학생)
export async function serveVocaFile(request, env, path) {
  const name = path.slice('/media/voca/cc/'.length);
  if (!/^[a-z0-9_-]{1,40}\.json$/.test(name)) throw new HttpError(404, '없는 파일이에요.');
  return serveObject(request, env, `voca/cc/${name}`, { type: 'application/json; charset=utf-8', cache: 'private, max-age=86400' });
}

// 엔진 작업: Claude 에게 물을 글. 다 하면 결과(JSON)를 작업 결과로 남겨요
export function askTaskPayload(t) {
  const p = safeParse(t.payload, {}) || {};
  return { id: t.id, kind: 'claude_json', lecture_id: null, title: '단어 자료 Claude에게 묻기', prompt: p.prompt || '', tier: p.tier || 'default' };
}
export async function askTaskDone(env, t, b) {
  const result = b && b.result !== undefined ? JSON.stringify(b.result) : 'null';
  if (result.length > 900 * 1024) throw new HttpError(413, '결과가 너무 커요.');
  await env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, result = ?, updated_at = ? WHERE id = ?").bind(result, now(), t.id).run();
}
