// 학교 내신 시험 (12/19 원장님 14:00 '학생들도 자기 성적 입력, 중간고사 기말고사, 틀린 문제까지', 14:03 '초등학생들은 중간기말시험이 없으니 제외',
// 15:46 '학생은 아이비클래스 앱에서 성적을 넣고 그 값을 아이비매니저로 넘기는 방식'): 표는 migrations/0063
// - 학생 앱 '내 정보 → 학교 시험': 학년도, 학기, 중간·기말, 과목, 점수, 만점, 문항 수, 틀린 문항 번호를 넣어요. 넣으면 '선생님 확인 전'이에요.
//   선생님이 확인한 기록을 학생이 고치면 다시 '확인 전'이 돼요. 확인된 기록은 학생이 지울 수 없어요.
// - 선생님 반 → 내신: 반 학생의 기록을 보고 확인, 돌려보내기, 고치기, 대신 넣기를 해요.
// - 초등 학생은 받지 않아요 (학년 칸 '초N', 초등학교 'N학년', 반 이름 '초N').
// - 아이비매니저로 보내기 (#1118 형식 ivy-manager-v1, kind=exams): 원장님 로그인에서만. 비밀값은 util managerSecret (Cloudflare 값이 없으면 DB 에 저절로 만들어요).
//   학생은 주간 연결표와 같은 키(link)로만 가리키고 이름·번호는 보내지 않아요. 행 id 도 비밀값으로 만든 불투명 값이에요.
import { HttpError, json, readJson, str, int, managerSecret } from './util.js';
import { isOwner } from './auth.js';
import { weeklyKeys } from './weekly_keys.js';
import { exportVocab } from './api_ivyvocab.js';

export const SUBJECTS = ['영어', '국어', '수학', '과학', '사회'];
const KINDS = ['중간', '기말'];
const STATES = ['none', 'listed', 'not_entered'];
const kstNow = () => new Date(Date.now() + 9 * 3600 * 1000);
// 학년도는 3월에 바뀌어요 (1·2월은 지난 학년도)
export const schoolYear = (d = kstNow()) => (d.getUTCMonth() + 1 >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);

export function isElementary(u) {
  const g = String((u && u.grade) || '').replace(/\s/g, '');
  const sc = String((u && u.school) || '').replace(/\s/g, '');
  const cn = String((u && u.class_name) || '');
  if (/^(예비)?초[1-6]?(학년)?$/.test(g) || /^초등/.test(g)) return true;
  if (/^[1-6]학년$/.test(g) && /초(등학교)?[1-6]?$/.test(sc)) return true;
  if (!g && /초(등학교)?[1-6]?$/.test(sc)) return true;
  if (!g && !sc && /(^|[^가-힣])초[1-6](?!\d)/.test(cn)) return true;
  return false;
}

const num2 = (v) => Number.isFinite(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

// 받은 값 정리와 검사 (#1118 v1 규칙). 고칠 때는 old 를 바탕으로 덮어써요
export function cleanExam(b, old = null) {
  const src = { ...(old || {}), ...(b || {}) };
  const year = int(src.year);
  // 아이비매니저 가져오기(#62)는 2024~2030 학년도만 받아요. 여기서는 지금 학년도와 앞의 두 해만 받아요
  if (year > schoolYear()) throw new HttpError(400, '아직 오지 않은 학년도예요.', 'future');
  if (!year || year < Math.max(2024, schoolYear() - 2)) throw new HttpError(400, '학년도를 골라 주세요. 지금과 앞의 두 학년도만 넣을 수 있어요.', 'bad_year');
  const term = int(src.term);
  if (term !== 1 && term !== 2) throw new HttpError(400, '1학기나 2학기를 골라 주세요.', 'bad_term');
  const kind = String(src.kind || '');
  if (!KINDS.includes(kind)) throw new HttpError(400, '중간고사나 기말고사를 골라 주세요.', 'bad_kind');
  let subject = String(src.subject || '').trim();
  if (subject.startsWith('기타:')) {
    // 과목 이름만 받아요. 이름·연락처가 들어가지 않게 한글, 영문, 숫자 두 자리까지, 띄어쓰기, 가운뎃점, 로마 숫자만 받아요 (GPT #1211 검토)
    const n = subject.slice(3).replace(/\s+/g, ' ').trim();
    if (!n) throw new HttpError(400, '과목 이름을 적어 주세요.', 'bad_subject');
    if (n.length > 20 || !/^[가-힣A-Za-z0-9ⅠⅡⅢ· ]+$/.test(n) || /\d{3,}/.test(n)) throw new HttpError(400, '과목 이름만 20자 안으로 적어 주세요. 이름이나 연락처는 적지 않아요.', 'bad_subject');
    subject = `기타:${n}`;
  } else if (!SUBJECTS.includes(subject)) throw new HttpError(400, '과목을 골라 주세요.', 'bad_subject');
  // 지필 만점은 100점으로 고정해요 (아이비매니저 가져오기 #62 가 max 100 만 받아요)
  const max = src.max === null || src.max === undefined || src.max === '' ? 100 : Number(src.max);
  if (max !== 100) throw new HttpError(400, '만점은 100점으로 넣어 주세요. 100점 만점으로 바꾼 점수를 적어요.', 'bad_max');
  let score = src.score === null || src.score === undefined || src.score === '' ? null : Number(src.score);
  if (score !== null && !(score >= 0 && score <= max && num2(score))) throw new HttpError(400, `점수는 0부터 ${max} 사이로, 소수 둘째 자리까지 적어 주세요.`, 'bad_score');
  const tq = src.total_q === null || src.total_q === undefined || src.total_q === '' ? null : int(src.total_q);
  if (tq !== null && !(tq >= 1 && tq <= 200)) throw new HttpError(400, '문항 수를 확인해 주세요.', 'bad_total');
  const state = String(src.wrong_state || 'not_entered');
  if (!STATES.includes(state)) throw new HttpError(400, '틀린 문항 입력 상태를 확인해 주세요.', 'bad_state');
  let wrong = src.wrong;
  if (typeof wrong === 'string') {
    try {
      wrong = JSON.parse(wrong);
    } catch {
      wrong = null;
    }
  }
  if (state === 'not_entered') wrong = null;
  else if (state === 'none') {
    if (Array.isArray(wrong) && wrong.length) throw new HttpError(400, "'다 맞음'이면 틀린 번호를 비워 주세요.", 'bad_wrong');
    wrong = [];
  } else {
    if (!Array.isArray(wrong) || !wrong.length) throw new HttpError(400, '틀린 문항 번호를 적어 주세요.', 'bad_wrong');
    const ns = wrong.map((x) => Number(x));
    if (ns.some((x) => !Number.isInteger(x) || x < 1 || x > 200)) throw new HttpError(400, '틀린 문항 번호는 1부터 차례 번호로 적어 주세요.', 'bad_wrong');
    if (new Set(ns).size !== ns.length) throw new HttpError(400, '같은 번호가 두 번 들어 있어요.', 'bad_wrong');
    if (tq !== null && ns.some((x) => x > tq)) throw new HttpError(400, `틀린 번호가 문항 수(${tq})보다 커요.`, 'bad_wrong');
    wrong = ns.sort((a, c) => a - c);
  }
  return { year, term, kind, subject, score, max, total_q: tq, wrong_state: state, wrong, note: str(src.note, 200) };
}

const rowOut = (r) => ({
  id: r.id, user_id: r.user_id, year: r.year, term: r.term, kind: r.kind, subject: r.subject, score: r.score, max: r.max,
  total_q: r.total_q, wrong_state: r.wrong_state, wrong: r.wrong === null || r.wrong === undefined ? null : JSON.parse(r.wrong),
  status: r.status, by_kind: r.by_kind, note: r.note || '', rev: r.rev, updated_at: r.updated_at, name: r.name,
});

async function userInfo(env, uid) {
  return env.DB.prepare("SELECT u.id, u.name, u.grade, u.school, u.class_id, c.name AS class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.id = ? AND u.role = 'student'").bind(uid).first();
}

// 같은 학생·학년도·학기·종류·과목은 한 줄. 있으면 고치고(rev+1), 없으면 새로
async function upsert(env, uid, f, status, by) {
  const t = Date.now();
  const cur = await env.DB.prepare('SELECT * FROM school_exams WHERE user_id = ? AND year = ? AND term = ? AND kind = ? AND subject = ? AND deleted_at IS NULL')
    .bind(uid, f.year, f.term, f.kind, f.subject).first();
  const wrong = f.wrong === null ? null : JSON.stringify(f.wrong);
  if (cur) {
    await env.DB.prepare('UPDATE school_exams SET score = ?, max = ?, total_q = ?, wrong = ?, wrong_state = ?, note = ?, status = ?, by_kind = ?, rev = rev + 1, updated_at = ? WHERE id = ?')
      .bind(f.score, f.max, f.total_q, wrong, f.wrong_state, f.note, status, by, t, cur.id).run();
    return cur.id;
  }
  const r = await env.DB.prepare('INSERT INTO school_exams (user_id, year, term, kind, subject, score, max, total_q, wrong, wrong_state, note, status, by_kind, rev, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
    .bind(uid, f.year, f.term, f.kind, f.subject, f.score, f.max, f.total_q, wrong, f.wrong_state, f.note, status, by, t, t).run();
  return r.meta.last_row_id;
}

export async function handleSchoolExamStudent(request, env, path, user) {
  if (path !== '/api/student/school-exams' && !path.startsWith('/api/student/school-exams/')) return null;
  const m = request.method;
  const me = await userInfo(env, user.id);
  if (!me) throw new HttpError(403, '학생만 쓸 수 있어요.');
  const elementary = isElementary(me);
  if (path === '/api/student/school-exams' && m === 'GET') {
    const r = await env.DB.prepare('SELECT * FROM school_exams WHERE user_id = ? AND deleted_at IS NULL ORDER BY year DESC, term DESC, kind DESC, subject').bind(user.id).all();
    return json({ elementary, year_now: schoolYear(), subjects: SUBJECTS, rows: r.results.map(rowOut).map(({ name, ...x }) => x) });
  }
  if (elementary) throw new HttpError(403, '초등학생은 학교 시험 성적을 넣지 않아요. 학원 주간평가, 월말평가로 봐요.', 'elementary');
  if (path === '/api/student/school-exams' && m === 'PUT') {
    const f = cleanExam(await readJson(request));
    const id = await upsert(env, user.id, f, 'student', 'student');
    return json({ ok: true, id });
  }
  let mm;
  if ((mm = path.match(/^\/api\/student\/school-exams\/(\d+)$/)) && m === 'DELETE') {
    const r = await env.DB.prepare('SELECT status FROM school_exams WHERE id = ? AND user_id = ? AND deleted_at IS NULL').bind(int(mm[1]), user.id).first();
    if (!r) throw new HttpError(404, '기록을 찾을 수 없어요.');
    if (r.status === 'confirmed') throw new HttpError(409, '선생님이 확인한 기록은 지울 수 없어요. 고쳐서 다시 확인받아 주세요.', 'confirmed');
    await env.DB.prepare('UPDATE school_exams SET deleted_at = ?, rev = rev + 1, updated_at = ? WHERE id = ?').bind(Date.now(), Date.now(), int(mm[1])).run();
    return json({ ok: true });
  }
  return null;
}

// 불투명 id: HMAC(비밀값, 'mgr-v1:exams:'+id) 앞 16바이트
async function opaque(secret, label) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(label)));
  return 'x' + Array.from(b.slice(0, 16), (v) => v.toString(16).padStart(2, '0')).join('');
}

export async function handleSchoolExamAdmin(request, env, path, user) {
  if (!path.startsWith('/api/admin/school-exams') && !path.startsWith('/api/admin/manager-export') && path !== '/api/admin/manager-links') return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;
  // 반 학생 기록: ?class_id=
  if (path === '/api/admin/school-exams' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const [st, rows] = await env.DB.batch([
      env.DB.prepare("SELECT u.id, u.name, u.grade, u.school, c.name AS class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1 ORDER BY u.name").bind(cid),
      env.DB.prepare("SELECT e.*, u.name FROM school_exams e JOIN users u ON u.id = e.user_id WHERE u.class_id = ? AND u.role = 'student' AND e.deleted_at IS NULL ORDER BY e.year DESC, e.term DESC, e.kind DESC, u.name, e.subject").bind(cid),
    ]);
    return json({
      owner: isOwner(user),
      year_now: schoolYear(),
      subjects: SUBJECTS,
      students: st.results.map((s) => ({ id: s.id, name: s.name, grade: s.grade || '', elementary: isElementary(s) })),
      rows: rows.results.map(rowOut),
    });
  }
  // 선생님이 대신 넣기: { user_id, ...fields, status? } (기본 확인됨)
  if (path === '/api/admin/school-exams' && m === 'POST') {
    const b = await readJson(request);
    const st = await userInfo(env, int(b.user_id));
    if (!st) throw new HttpError(404, '학생을 찾을 수 없어요.');
    if (isElementary(st)) throw new HttpError(400, '초등 학생은 학교 시험을 넣지 않아요.', 'elementary');
    const f = cleanExam(b);
    const ex = await env.DB.prepare('SELECT id FROM school_exams WHERE user_id = ? AND year = ? AND term = ? AND kind = ? AND subject = ? AND deleted_at IS NULL').bind(st.id, f.year, f.term, f.kind, f.subject).first();
    if (ex) throw new HttpError(409, '같은 시험 기록이 이미 있어요. 목록에서 고쳐 주세요.', 'exists');
    const status = b.status === 'student' ? 'student' : 'confirmed';
    const id = await upsert(env, st.id, f, status, 'teacher');
    return json({ ok: true, id });
  }
  // 확인, 돌려보내기, 고치기: { status?, ...fields }. 학년도·학기·종류·과목은 바꾸지 않아요 (바꾸려면 지우고 새로)
  if ((mm = path.match(/^\/api\/admin\/school-exams\/(\d+)$/)) && m === 'PUT') {
    const id = int(mm[1]);
    const cur = await env.DB.prepare('SELECT * FROM school_exams WHERE id = ? AND deleted_at IS NULL').bind(id).first();
    if (!cur) throw new HttpError(404, '기록을 찾을 수 없어요.');
    const b = await readJson(request);
    // 화면이 본 rev 를 보내요. 그사이 학생이 고쳤으면 409 (GPT #1211 검토: 본 적 없는 수정본을 확인하지 않게)
    const seen = int(b.rev);
    if (!seen) throw new HttpError(400, '기록 버전이 없어요. 새로 고쳐 다시 해 주세요.', 'no_rev');
    if (seen !== cur.rev) throw new HttpError(409, '그사이 기록이 바뀌었어요. 다시 읽은 뒤 확인해 주세요.', 'stale');
    const status = ['student', 'confirmed', 'rejected'].includes(b.status) ? b.status : cur.status;
    const keys = ['score', 'max', 'total_q', 'wrong', 'wrong_state', 'note'];
    const fieldsSent = keys.some((k) => k in b);
    const base = { year: cur.year, term: cur.term, kind: cur.kind, subject: cur.subject, score: cur.score, max: cur.max, total_q: cur.total_q, wrong: cur.wrong, wrong_state: cur.wrong_state, note: cur.note || '' };
    const f = cleanExam(Object.fromEntries(keys.filter((k) => k in b).map((k) => [k, b[k]])), base);
    const r = await env.DB.prepare('UPDATE school_exams SET score = ?, max = ?, total_q = ?, wrong = ?, wrong_state = ?, note = ?, status = ?, by_kind = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ? AND deleted_at IS NULL')
      .bind(f.score, f.max, f.total_q, f.wrong === null ? null : JSON.stringify(f.wrong), f.wrong_state, f.note, status, fieldsSent ? 'teacher' : cur.by_kind, Date.now(), id, seen).run();
    if (!r.meta.changes) throw new HttpError(409, '그사이 기록이 바뀌었어요. 다시 읽은 뒤 확인해 주세요.', 'stale');
    return json({ ok: true, rev: seen + 1 });
  }
  if ((mm = path.match(/^\/api\/admin\/school-exams\/(\d+)$/)) && m === 'DELETE') {
    const t = Date.now();
    await env.DB.prepare('UPDATE school_exams SET deleted_at = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND deleted_at IS NULL').bind(t, t, int(mm[1])).run();
    return json({ ok: true });
  }
  // 아이비매니저 일정 가져오기에서 학생 잇기 (원장님만): { class_id, links: ['w…'] } → { map: { link: 학생 번호 } }. 이 반 학생만 봐요
  if (path === '/api/admin/manager-links' && m === 'POST') {
    if (!isOwner(user)) throw new HttpError(403, '원장님만 가져올 수 있어요.', 'owner_only');
    const b = await readJson(request);
    const cid = int(b.class_id);
    const links = Array.isArray(b.links) ? b.links.filter((x) => typeof x === 'string' && /^w[0-9a-f]{32}$/.test(x)) : [];
    if (!cid || links.length > 500) throw new HttpError(400, '반과 학생 연결을 확인해 주세요.');
    const st = await env.DB.prepare("SELECT id FROM users WHERE class_id = ? AND role = 'student' AND active = 1").bind(cid).all();
    const today = kstNow().toISOString().slice(0, 10);
    const keys = st.results.length ? await weeklyKeys(user, await managerSecret(env), st.results, `w${today}`) : { ids: {} };
    if (!keys) throw new HttpError(409, '연결 키를 만들지 못했어요.', 'no_keys');
    const want = new Set(links);
    const map = {};
    for (const [id, link] of Object.entries(keys.ids)) if (want.has(link)) map[link] = Number(id);
    return json({ map });
  }
  // 아이비매니저로 보내기 (원장님만): ?kind=exams|vocab&since=<ms> (vocab 은 api_ivyvocab.js)
  if (path === '/api/admin/manager-export' && m === 'GET') {
    if (!isOwner(user)) throw new HttpError(403, '원장님만 내려받을 수 있어요.', 'owner_only');
    const secret = await managerSecret(env);
    const kind = url.searchParams.get('kind');
    if (kind !== 'exams' && kind !== 'vocab') throw new HttpError(400, '보낼 종류를 확인해 주세요.', 'bad_kind');
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    // 기준 시각을 조회 전에 잡고 그 시각까지 넣어요 (방금 확인한 것도 바로 나와요). 그 뒤 바뀐 행은 다음 파일에 와요 (GPT #1211 재검)
    // 늦게 쓰인 행을 놓치지 않게 증분 요청은 하한을 5초 겹쳐요. 파일의 since 는 실제 하한이고, 받는 쪽은 id·rev 로 중복을 빼요
    const at = Date.now();
    if (since > at) throw new HttpError(400, '기준 시각을 확인해 주세요.', 'bad_since');
    const lo = since > 0 ? Math.max(0, since - 5000) : 0;
    if (kind === 'vocab') {
      const v = await exportVocab(env, user, lo, at, opaque);
      return json({ format: 'ivy-manager-v1', kind, generated_at: at, since: lo, rows: v.rows, deleted: v.deleted });
    }
    const r = await env.DB.prepare('SELECT * FROM school_exams WHERE updated_at >= ? AND updated_at <= ? ORDER BY updated_at, id').bind(lo, at).all();
    const uids = [...new Set(r.results.map((x) => x.user_id))].map((id) => ({ id }));
    const today = kstNow().toISOString().slice(0, 10);
    const keys = await weeklyKeys(user, secret, uids, `w${today}`);
    if (!keys) throw new HttpError(409, '연결 키를 만들지 못했어요.', 'no_keys');
    const rows = [];
    const deleted = [];
    for (const x of r.results) {
      const id = await opaque(secret, `mgr-v1:exams:${x.id}`);
      if (x.deleted_at) {
        deleted.push({ id, rev: x.rev });
        continue;
      }
      rows.push({
        id, rev: x.rev, link: keys.ids[x.user_id], year: x.year, term: x.term, kind: x.kind, subject: x.subject,
        score: x.score, max: x.max, total_q: x.total_q, wrong: x.wrong === null ? null : JSON.parse(x.wrong), wrong_state: x.wrong_state,
        status: x.status, by: x.by_kind, updated_at: x.updated_at,
      });
    }
    return json({ format: 'ivy-manager-v1', kind, generated_at: at, since: lo, rows, deleted });
  }
  return null;
}
