// 듣기 숙제와 단어 시험을 과제 목록에 (11/11 원장님 '문법도, 리스닝도, 보카도 숙제를 내줄 수 있어야 해'): 과제 내기 창에서 낸 것이 잘 보이게
// - 선생님: 오늘 화면 과제 판(대시보드)과 반 → 과제에 강의 과제, 문법 숙제와 같은 모양으로 들어가요 (ls: 듣기, vc: 단어 시험)
// - 학생: 홈에 아직 안 푼 듣기와 단어 시험, 숙달 기준 아래라 다시 할 것이 보여요 (/api/student/homework)
// - 단어 시험 문서(voca_docs c<반>/tests/<번호>)는 학생마다 문항이 들어 있어 커요. 풀어 보지 않고 데이터베이스가 필요한 칸만 꺼내요 (요청 한 번에 CPU 10ms)
import { HttpError, json, int, safeParse, schoolKey, schoolsOf, onlyOf, tooOld } from './util.js';
import { listenGets, LISTEN_TRIES, dictHwDone } from './api_listen.js';
import { grGets } from './api_grammar_class.js';
import { homeworkPages, possibleRecipient, recentAssigned } from './homework-pages.js';
import { SOON, dueText } from './alerts.js';

const DAY = 86400;
const KST = 9 * 3600;
// 단어 날 번호: 0 = 2025년 1월 1일 (한국 시간). 학생 앱(voca/app.js)과 같아요
const VOCA_DAY0 = Date.UTC(2025, 0, 1) / 86400000;
export const vocaDay = (t) => Math.floor((t + KST) / DAY) - VOCA_DAY0;
const VPATH = /^c\d+\/tests\/[A-Za-z0-9_.~-]{1,80}$/;

// 단어 시험 번호 't-<만든 때 36진수>-<반>' 에서 만든 때 (없으면 그날 정오)
function vocaMade(id, day) {
  const m = /^t-([0-9a-z]{6,12})/.exec(String(id || ''));
  const ms = m ? parseInt(m[1], 36) : 0;
  if (ms > 1.7e12 && ms < 4e12) return Math.floor(ms / 1000);
  return day != null ? (int(day, 0) + VOCA_DAY0) * DAY - KST + 12 * 3600 : 0;
}
// 단어 시험(낸 날 day)이 학생이 숙제를 받기 시작한 날(from, 0039 users.hw_from)보다 앞인지. 단어 앱(api_voca.js)과 같은 기준으로 날짜만 봐요
export const vocaOld = (from, day) => !!from && day != null && int(day, 0) < vocaDay(from);
const pct = (score, total) => (total ? (score / total) * 100 : 0);
// 지문 듣기(문제가 없는 듣기) 숙제는 받아쓰기를 80% 넘게 하면 끝낸 것으로 봐요
const passageDone = (d) => !!(d && d.total > 0 && d.done / d.total >= 0.8);
const byName = (a, b) => a.name.localeCompare(b.name, 'ko');

// 단어 시험 줄에서 쓰는 칸 (문서를 통째로 풀지 않아요)
const VCOLS = `d.path, d.cid, json_extract(d.data, '$.id') AS id, json_extract(d.data, '$.name') AS name, json_extract(d.data, '$.day') AS day,
  json_extract(d.data, '$.due') AS due, json_extract(d.data, '$.note') AS note, json_extract(d.data, '$.master') AS master, json_extract(d.data, '$.track') AS track, json_extract(d.data, '$.scope') AS scope, json_extract(d.data, '$.eval') AS eval`;
// 과제로 볼 단어 시험: 종이 시험 기록은 빼고, 마감이 있으면 마감이 since 뒤, 마감이 없으면 낸 날이 sinceDay 뒤
const VWHERE = `d.path LIKE 'c%/tests/%' AND json_valid(d.data) AND COALESCE(json_extract(d.data, '$.paper'), 0) = 0
  AND (json_extract(d.data, '$.due') > ? OR (json_extract(d.data, '$.due') IS NULL AND json_extract(d.data, '$.day') >= ?))`;
const VOCA_PAGE = 80;
const VDAY_KEY = "COALESCE(CAST(json_extract(d.data, '$.day') AS INTEGER), -9007199254740991)";
const VID_KEY = "COALESCE(CAST(json_extract(d.data, '$.id') AS TEXT), '')";
const VOCA_HOME_LIMIT = 60;
// 0053의 인덱스와 같은 식으로 마감 범위만 먼저 찾고, 학생별 정답 수를 읽어요.
const VHOME_DUE = "CASE WHEN json_valid(d.data) THEN CAST(json_extract(d.data, '$.due') AS INTEGER) END";

function vocaHomeworkPage(db, me, dueRange) {
  const sid = `u${me.id}`;
  const args = [`$.per.${sid}`, `$.attempts.${sid}.score`, `$.attempts.${sid}.best`,
    `$.attempts.${sid}.total`, me.class_id, `c${me.class_id}/tests/%`];
  if (dueRange) args.push(...dueRange);
  // 개인 배정이거나 응시한 시험은 등록 전 시험이어도 기존과 같이 포함해요.
  const near = dueRange ? `AND d.path GLOB 'c[0-9]*/tests/*' AND (${VHOME_DUE}) > ? AND (${VHOME_DUE}) <= ?` : '';
  // 최신순으로 자르기 전에 미응시·숙달 기준 미달인 임박 시험을 먼저 찾아요.
  const pending = dueRange ? `(CASE
    WHEN tests.a_total IS NULL THEN 1
    WHEN CAST(tests.master AS INTEGER) BETWEEN 50 AND 100
      THEN COALESCE((1.0 * COALESCE(tests.a_best, tests.a_score)) / NULLIF(tests.a_total, 0) * 100, 0) < CAST(tests.master AS INTEGER)
    ELSE 0 END) AND` : '';
  return db.prepare(
    `WITH tests AS (
       SELECT ${VCOLS}, d.updated_at, json_type(d.data, '$.per') AS pt,
              json_array_length(d.data, CASE WHEN json_type(d.data, '$.per') = 'object' THEN ? ELSE '$.items' END) AS n,
              json_extract(d.data, ?) AS a_score, json_extract(d.data, ?) AS a_best, json_extract(d.data, ?) AS a_total
              ${dueRange ? `, (${VHOME_DUE}) AS due_key` : ''}
         FROM voca_docs d
        WHERE d.cid = ? AND d.path LIKE ? AND json_valid(d.data) AND COALESCE(json_extract(d.data, '$.paper'), 0) = 0 ${near}
     )
     SELECT tests.* FROM tests LEFT JOIN users u ON u.id = ?
      WHERE ${pending} tests.n > 0 AND (tests.pt = 'object' OR tests.a_total IS NOT NULL OR COALESCE(u.hw_from, 0) = 0 OR tests.day IS NULL
            OR CAST(tests.day AS INTEGER) >= (u.hw_from + ${KST}) / ${DAY} - ${VOCA_DAY0})
      ORDER BY ${dueRange ? 'tests.due_key, tests.path' : 'tests.updated_at DESC'} LIMIT ${VOCA_HOME_LIMIT}`,
  ).bind(...args, me.id);
}

// ---------------------------------------------------------------- 선생님: 과제 판에 넣을 듣기 숙제와 단어 시험
// cid: 한 반만 (반 → 과제), 없으면 모든 반 (오늘 화면). since: 마감이 이보다 앞이면 빼요. vSince, vDay: 단어 시험은 따로 (마감, 마감 없는 시험은 낸 날)
// 돌려주는 줄은 강의 과제와 같은 모양이에요: stats { total, done, pending [{id, name}], to }, picked, due_at, created_at, mastery
export async function homeworkItems(env, { cid = null, since = 0, vSince = 0, vDay = 0, before = null } = {}) {
  const one = cid ? 'AND c.id = ?' : '';
  const b1 = cid ? [cid] : [];
  const reads = [
    env.DB.prepare(
      `SELECT lc.test_id, lc.class_id, lc.due_at, lc.created_at, lc.only_ids, lc.schools, lc.note, lc.master, lc.dict,
              t.title, t.kind, json_array_length(t.data, '$.qs') AS n, c.name AS class_name, c.color AS class_color
         FROM listen_classes lc JOIN classes c ON c.id = lc.class_id JOIN listen_tests t ON t.id = lc.test_id
        WHERE c.archived = 0 ${one} AND lc.closed_at IS NULL AND t.status = 'ready' AND (lc.due_at IS NULL OR lc.due_at > ?)
        ORDER BY lc.created_at DESC LIMIT 80`,
    ).bind(...b1, since),
    env.DB.prepare(
      // 같은 날에는 만든 시각이 든 시험 번호순으로 봐요. 학생이 제출한 시각 때문에 순서가 바뀌지 않아요.
      // 81번째 경로는 다음 목록이 있는지 확인하는 데만 써요. 풀이 기록은 화면에 담을 80개만 읽어요.
      `WITH newest_voca AS MATERIALIZED (
         SELECT d.path, ${VDAY_KEY} AS order_day, ${VID_KEY} AS order_id
           FROM classes c JOIN voca_docs d ON d.cid = c.id
          WHERE c.archived = 0 ${one} AND ${VWHERE}
            ${before ? `AND (${VDAY_KEY}, ${VID_KEY}, d.path) < (?, ?, ?)` : ''}
          ORDER BY order_day DESC, order_id DESC, d.path DESC
          LIMIT ${VOCA_PAGE + 1}
       ), page_voca AS MATERIALIZED (
         SELECT * FROM newest_voca ORDER BY order_day DESC, order_id DESC, path DESC LIMIT ${VOCA_PAGE}
       )
       SELECT ${VCOLS}, v.order_day, v.order_id, (SELECT COUNT(*) > ${VOCA_PAGE} FROM newest_voca) AS more,
              json_array_length(d.data, '$.items') AS n,
              CASE WHEN json_type(d.data, '$.per') = 'object' THEN (SELECT json_group_object(key, json_array_length(value)) FROM json_each(d.data, '$.per')) END AS per,
              (SELECT json_group_object(key, json_array(json_extract(value, '$.score'), json_extract(value, '$.best'), json_extract(value, '$.total'), json_extract(value, '$.first')))
                 FROM json_each(d.data, '$.attempts')) AS att,
              c.name AS class_name, c.color AS class_color
         FROM page_voca v JOIN voca_docs d ON d.path = v.path JOIN classes c ON c.id = d.cid
        ORDER BY v.order_day DESC, v.order_id DESC, v.path DESC`,
    ).bind(...b1, vSince, vDay, ...(before || [])),
    env.DB.prepare(
      `SELECT u.id, u.name, u.class_id, u.school, u.hw_from FROM users u JOIN classes c ON c.id = u.class_id
        WHERE u.role = 'student' AND u.active = 1 AND c.archived = 0 ${one} ORDER BY u.name`,
    ).bind(...b1),
    // 반 학생이 이 반에 낸 듣기를 푼 기록 (가장 높은 점수, 처음 점수)
    env.DB.prepare(
      `SELECT a.test_id, a.user_id, MAX(CASE WHEN a.try_no <= ${LISTEN_TRIES} THEN a.score END) AS best, MAX(a.total) AS total, COUNT(*) AS tries,
              (SELECT a2.score FROM listen_attempts a2 WHERE a2.test_id = a.test_id AND a2.user_id = a.user_id ORDER BY a2.try_no LIMIT 1) AS first
         FROM listen_attempts a JOIN users u ON u.id = a.user_id JOIN classes c ON c.id = u.class_id
        WHERE u.role = 'student' AND c.archived = 0 ${one}
          AND a.test_id IN (SELECT lc.test_id FROM listen_classes lc WHERE lc.class_id = u.class_id AND lc.closed_at IS NULL AND (lc.due_at IS NULL OR lc.due_at > ?))
        GROUP BY a.test_id, a.user_id`,
    ).bind(...b1, since),
    // 반에 낸 시험 (확인 문제와 문제 은행으로 만든 시험, 주간과 월간 평가의 강의 문제). 한 번만 풀어요
    env.DB.prepare(
      `SELECT ec.exam_id, ec.class_id, ec.due_at, ec.created_at, e.title, json_array_length(e.items, '$.items') AS n, c.name AS class_name, c.color AS class_color
         FROM exam_classes ec JOIN classes c ON c.id = ec.class_id JOIN exams e ON e.id = ec.exam_id
        WHERE c.archived = 0 ${one} AND ec.closed_at IS NULL AND (ec.due_at IS NULL OR ec.due_at > ?)
        ORDER BY ec.created_at DESC LIMIT 60`,
    ).bind(...b1, since),
    env.DB.prepare(
      `SELECT a.exam_id, a.user_id, a.score, a.total FROM exam_attempts a JOIN users u ON u.id = a.user_id JOIN classes c ON c.id = u.class_id
        WHERE u.role = 'student' AND c.archived = 0 ${one}
          AND a.exam_id IN (SELECT ec.exam_id FROM exam_classes ec WHERE ec.class_id = u.class_id AND ec.closed_at IS NULL AND (ec.due_at IS NULL OR ec.due_at > ?))`,
    ).bind(...b1, since),
    // 지문 듣기 숙제의 받아쓰기, 틀린 문항 받아쓰기 숙제(0038)의 받아쓰기
    env.DB.prepare(
      `SELECT d.test_id, d.user_id, d.done, d.total, d.wdone, d.wtotal, d.wpass FROM listen_dict d JOIN users u ON u.id = d.user_id JOIN classes c ON c.id = u.class_id
        WHERE u.role = 'student' AND c.archived = 0 ${one}
          AND d.test_id IN (SELECT lc.test_id FROM listen_classes lc JOIN listen_tests t ON t.id = lc.test_id WHERE lc.class_id = u.class_id AND lc.closed_at IS NULL AND (t.kind = 'passage' OR lc.dict = 1))`,
    ).bind(...b1),
  ];
  const results = await env.DB.batch(before ? reads.slice(1, 3) : reads);
  const empty = { results: [] };
  const [ls, vc, stu, att, ex, exAtt, dct] = before ? [empty, ...results, empty, empty, empty, empty] : results;
  const byClass = new Map();
  for (const s of stu.results) {
    if (!byClass.has(s.class_id)) byClass.set(s.class_id, []);
    byClass.get(s.class_id).push(s);
  }
  const lAtt = new Map(att.results.map((r) => [`${r.test_id}:${r.user_id}`, r]));
  const lDict = new Map(dct.results.map((r) => [`${r.test_id}:${r.user_id}`, r]));
  const out = [];
  // 받은 학생, 끝낸 학생(숙달 기준이 있으면 기준을 넘은 학생), 아직인 학생, 다시 하는 학생, 처음 점수 평균.
  // maxTries: 이만큼 풀고도 기준 아래면 '막힌 학생'(stuck, 듣기는 세 번. 단어 시험은 몇 번이든 다시 봐요)
  const summarize = (who, picked, master, rec, maxTries = 0) => {
    const done = [];
    const pending = [];
    const working = [];
    const stuck = [];
    const dleft = []; // 문제는 풀었지만 틀린 문항 받아쓰기가 남은 학생 (0038)
    let fsum = 0;
    let fn = 0;
    for (const s of who) {
      const r = rec(s);
      if (r && r.total) {
        fsum += pct(r.first ?? r.score ?? r.best, r.total);
        fn++;
      }
      const ok = !!(r && r.total != null) && (!master || pct(r.best ?? r.score, r.total) >= master);
      if (ok && !r.dleft) {
        done.push(s);
        continue;
      }
      let step = 'todo';
      if (ok) {
        step = 'dictation';
        dleft.push(s.name);
      } else if (r?.total != null) {
        step = maxTries && r.tries >= maxTries ? 'stuck' : 'working';
        (step === 'stuck' ? stuck : working).push(s.name);
      }
      pending.push({ id: s.id, name: s.name, step });
    }
    return {
      stats: { total: who.length, done: done.length, pending: pending.slice(0, 60), ...(picked ? { to: who.map((s) => s.name).slice(0, 30) } : {}) },
      avg: fn ? Math.round(fsum / fn) : null,
      mastery: master ? { master, mastered: done.length, working, stuck } : null,
      dleft,
    };
  };
  for (const r of ls.results) {
    const cls = byClass.get(r.class_id) || [];
    // 새로 등록한 학생은 등록하기 전에 낸 숙제를 받지 않아요 (0039, 기록이 있으면 받은 학생으로 봐요)
    const who = cls.filter((s) => listenGets(r, s.id, schoolKey(s.school), lAtt.has(`${r.test_id}:${s.id}`) || lDict.has(`${r.test_id}:${s.id}`) ? 0 : s.hw_from));
    const picked = !!(r.only_ids || r.schools);
    // 지문 듣기는 받아쓰기를 80% 넘게 한 학생이 끝낸 학생 (평균은 받아쓰기 한 비율)
    const sum = r.kind === 'passage'
      ? summarize(who, picked, null, (s) => { const d = lDict.get(`${r.test_id}:${s.id}`); return passageDone(d) ? { total: d.total, best: d.done, first: d.done } : null; })
      : summarize(who, picked, r.master || null, (s) => {
          const a = lAtt.get(`${r.test_id}:${s.id}`);
          // 틀린 문항 받아쓰기 숙제: 처음에 틀린 문항이 있었으면 받아쓰기까지 해야 끝낸 학생이에요
          if (!a || !r.dict || !a.total || a.first === null || a.first >= a.total) return a;
          const d = lDict.get(`${r.test_id}:${s.id}`);
          return d && dictHwDone(d.wdone, d.wtotal, d.wpass) ? a : { ...a, dleft: 1 };
        }, LISTEN_TRIES);
    out.push({
      id: `l${r.test_id}c${r.class_id}`,
      ls: true,
      test_id: r.test_id,
      class_id: r.class_id,
      class_name: r.class_name,
      class_color: r.class_color,
      title: r.title,
      kind: r.kind,
      n: r.n || 0,
      due_at: r.due_at || null,
      created_at: r.created_at,
      note: r.note || '',
      master: r.master || null,
      dict: r.dict ? 1 : 0,
      dleft: r.dict ? sum.dleft : [],
      picked: picked ? 1 : 0,
      only: onlyOf(r.only_ids),
      schools: schoolsOf(r.schools),
      ...sum,
    });
  }
  const eAtt = new Map(exAtt.results.map((r) => [`${r.exam_id}:${r.user_id}`, r]));
  for (const r of ex.results) {
    const all = byClass.get(r.class_id) || [];
    const cls = all.filter((s) => !tooOld(s.hw_from, r.created_at) || eAtt.has(`${r.exam_id}:${s.id}`));
    out.push({
      id: `e${r.exam_id}c${r.class_id}`,
      ex: true,
      exam_id: r.exam_id,
      class_id: r.class_id,
      class_name: r.class_name,
      class_color: r.class_color,
      title: r.title,
      n: r.n || 0,
      due_at: r.due_at || null,
      created_at: r.created_at,
      picked: 0,
      ...summarize(cls, false, null, (s) => eAtt.get(`${r.exam_id}:${s.id}`)),
    });
  }
  for (const r of vc.results) {
    const cls = byClass.get(r.cid) || [];
    const per = r.per ? safeParse(r.per, null) : null;
    const at = safeParse(r.att, {}) || {};
    const who = per ? cls.filter((s) => int(per[`u${s.id}`], 0) > 0) : r.n > 0 ? cls.filter((s) => !vocaOld(s.hw_from, r.day) || at[`u${s.id}`]) : [];
    if (!who.length) continue; // 지금 이 반에 받은 학생이 없어요 (문항이 없는 시험, 받은 학생이 모두 반을 옮김)
    const rec = (s) => {
      const a = at[`u${s.id}`];
      return Array.isArray(a) ? { score: a[0], best: a[1], total: a[2], first: a[3] } : null;
    };
    const picked = !!per && who.length < cls.length;
    const sizes = per ? who.map((s) => int(per[`u${s.id}`], 0)) : [];
    const master = int(r.master, 0) >= 50 && int(r.master, 0) <= 100 ? int(r.master, 0) : null;
    out.push({
      id: `v${r.cid}:${r.id}`,
      vc: true,
      test_id: r.id,
      path: r.path,
      class_id: r.cid,
      class_name: r.class_name,
      class_color: r.class_color,
      title: r.name || '단어 시험',
      track: r.track === 's' ? 's' : 'w',
      eval: r.eval === 'week' || r.eval === 'month' ? r.eval : null,
      // 학생마다 틀린 것으로 만든 시험 (고른 학생에게만 단어장으로 낸 시험은 scope 'sets')
      per: !!per && r.scope !== 'sets',
      n: per ? (sizes.length ? Math.round(sizes.reduce((x, y) => x + y, 0) / sizes.length) : 0) : r.n || 0,
      due_at: int(r.due, 0) || null,
      created_at: vocaMade(r.id, r.day),
      note: r.note || '',
      master,
      picked: picked ? 1 : 0,
      ...summarize(who, picked, master, rec),
    });
  }
  const last = vc.results.at(-1);
  return { list: out, voca_next: last?.more ? [last.order_day, last.order_id, last.path] : null };
}

// 마감 바꾸기 (과제 여러 개의 마감을 한꺼번에, 반 → 과제의 연필): ls [[듣기, 반]], vc [단어 시험 문서 경로]. 문장(statement) 목록을 돌려줘요
export function homeworkDueStmts(env, b, due) {
  const ups = [];
  const ls = (Array.isArray(b.ls) ? b.ls : [])
    .map((x) => (Array.isArray(x) ? [int(x[0]), int(x[1])] : [null, null]))
    .filter(([t, c]) => t && c)
    .slice(0, 200);
  for (const [t, c] of ls) ups.push(env.DB.prepare('UPDATE listen_classes SET due_at = ? WHERE test_id = ? AND class_id = ?').bind(due, t, c));
  // 시험: ex [[시험, 반]]
  const ex = (Array.isArray(b.ex) ? b.ex : [])
    .map((x) => (Array.isArray(x) ? [int(x[0]), int(x[1])] : [null, null]))
    .filter(([e, c]) => e && c)
    .slice(0, 200);
  for (const [e, c] of ex) ups.push(env.DB.prepare('UPDATE exam_classes SET due_at = ? WHERE exam_id = ? AND class_id = ?').bind(due, e, c));
  // 단어 시험은 문서 안의 due 만 고쳐요. 화면들이 바뀐 문서를 다시 받게 고친 때(밀리초)를 올리고 고친 화면 이름은 비워요
  const vc = [...new Set((Array.isArray(b.vc) ? b.vc : []).filter((p) => typeof p === 'string' && VPATH.test(p)))].slice(0, 200);
  const ms = Date.now();
  for (const p of vc) {
    ups.push(
      env.DB.prepare(
        `UPDATE voca_docs SET data = CASE WHEN ? IS NULL THEN json_remove(data, '$.due') ELSE json_set(data, '$.due', ?) END,
                updated_at = MAX(updated_at + 1, ?), src = NULL WHERE path = ? AND json_valid(data)`,
      ).bind(due, due, ms, p),
    );
  }
  return { ups, n: ls.length + vc.length + ex.length };
}

// ---------------------------------------------------------------- 학생 (미리보기는 선생님이 고른 학생으로)
async function studentOf(env, user, url) {
  if (user.role !== 'admin') return { id: user.id, class_id: user.class_id || null };
  const uid = int(url.searchParams.get('as'));
  if (!uid) return { id: 0, class_id: null };
  const u = await env.DB.prepare("SELECT id, class_id FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
  if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
  return u;
}

export async function handleHomework(request, env, path, user) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);

  // 선생님 반 → 과제: 이 반에 낸 듣기(목록에서 지우지 않은 것 모두)와 단어 시험(지난 30일)
  if (path === '/api/admin/homework') {
    const cid = int(url.searchParams.get('class_id'));
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const t = Math.floor(Date.now() / 1000);
    const cursor = url.searchParams.get('before');
    const before = cursor ? safeParse(cursor, null) : null;
    if (cursor && (!Array.isArray(before) || before.length !== 3 || !Number.isSafeInteger(before[0]) ||
      typeof before[1] !== 'string' || before[1].length > 300 || typeof before[2] !== 'string' ||
      before[2].length > 300 || !before[2].startsWith(`c${cid}/tests/`))) throw new HttpError(400, '단어 시험 목록을 다시 열어 주세요.');
    return json(await homeworkItems(env, { cid, since: 0, vSince: t - 30 * DAY, vDay: vocaDay(t) - 30, before }));
  }

  // 학생 홈: 받은 문법 문제지, 듣기, 단어 시험과 나의 점수 (todo: 아직 안 풀었거나 숙달 기준 아래)
  if (path === '/api/student/homework') {
    const me = await studentOf(env, user, url);
    return json(await studentHomework(env, me, Math.floor(Date.now() / 1000)));
  }
  return null;
}

// ---------------------------------------------------------------- 학생 한 명이 받은 앱 숙제 (문법 문제지, 듣기, 단어 시험)
// 학생 홈의 숙제 카드, 마감 경고 창과 앱 알림(otherAlerts)이 같이 써요. 한 번에 읽어요 (요청 한 번의 쿼리 수를 아껴요)
// todo: 아직 안 했거나 숙달 기준 아래. 한 달 넘게 지난 것(마감 또는 낸 날)은 할 일에서 빼요
export async function studentHomework(env, me, t) {
  if (!me || !me.class_id || !me.id) return { grammar: [], listen: [], voca: [] };
  const old = t - 30 * DAY;
  const listenLimit = 60;
  const grammarLimit = 80;
  const listenPage = homeworkPages(env.DB,
    `SELECT lc.test_id AS id, lc.due_at, lc.created_at, lc.only_ids, lc.schools, lc.note, lc.master, lc.dict, t.title, t.kind, json_array_length(t.data, '$.qs') AS n
       FROM listen_classes lc JOIN listen_tests t ON t.id = lc.test_id
      WHERE lc.class_id = ? AND t.status = 'ready' AND ${possibleRecipient('lc')}`,
    [me.class_id, me.id]);
  // 앱에서 푸는 문법 문제지. 학생마다 다른 문항이면 이 학생 문항 수를 읽어요.
  const grammarPage = homeworkPages(env.DB,
    `SELECT a.id, a.title, a.due_at, a.created_at, a.only_ids, a.schools, a.eval, a.master, a.round, a.closed_at,
            CASE WHEN a.per_q IS NULL THEN json_array_length(a.qids) ELSE COALESCE(json_array_length(a.per_q, ?), 0) END AS n,
            g.score, g.total, g.submitted_at
       FROM gr_asg a LEFT JOIN gr_ans g ON g.asg_id = a.id AND g.user_id = ?
      WHERE a.class_id = ? AND a.mode = 'app' AND a.hidden_at IS NULL AND (g.submitted_at OR ${possibleRecipient('a')})`,
    [`$."${me.id}"`, me.id, me.class_id, me.id]);
  const [ls, nearVoca, recentVoca, my, la, gr, ld] = await env.DB.batch([
    listenPage(listenLimit),
    vocaHomeworkPage(env.DB, me, [old, t + SOON]),
    vocaHomeworkPage(env.DB, me),
    env.DB.prepare('SELECT school, hw_from FROM users WHERE id = ?').bind(me.id),
    env.DB.prepare(
      `SELECT test_id, MAX(CASE WHEN try_no <= ${LISTEN_TRIES} THEN score END) AS best, MAX(total) AS total, COUNT(*) AS tries, MIN(CASE WHEN try_no = 1 THEN score END) AS first FROM listen_attempts
        WHERE user_id = ? AND test_id IN (SELECT test_id FROM listen_classes WHERE class_id = ?) GROUP BY test_id`,
    ).bind(me.id, me.class_id),
    grammarPage(grammarLimit),
    // 지문 듣기(문제가 없는 듣기)는 받아쓰기로 끝냈는지 봐요
    env.DB.prepare('SELECT test_id, done, total, wdone, wtotal, wpass FROM listen_dict WHERE user_id = ?').bind(me.id),
  ]);
  const school = ((my.results || [])[0] || {}).school;
  // 새로 등록한 학생은 등록하기 전에 낸 숙제를 받지 않아요 (0039). 이미 풀기 시작한 숙제는 그대로 보여요
  const from = ((my.results || [])[0] || {}).hw_from || 0;
  const sch = schoolKey(school);
  const fresh = (due, made) => (due ? due > old : (made || 0) > old);
  const best = new Map(la.results.map((r) => [r.test_id, r]));
  const dict = new Map(ld.results.map((r) => [r.test_id, r]));
  const stu = { id: me.id, school, hw_from: from };
  const [assignedListen, assignedGrammar] = await Promise.all([
    recentAssigned(ls, listenLimit, (g) => listenGets(g, me.id, sch, best.has(g.id) || dict.has(g.id) ? 0 : from), listenPage),
    recentAssigned(gr, grammarLimit, (a) => a.n > 0 && (grGets(a, stu) || !!a.submitted_at), grammarPage),
  ]);
  const listen = assignedListen
    .map((g) => {
      if (g.kind === 'passage') {
        // 지문 듣기: 받아쓰기를 80% 넘게 하면 끝
        const d = dict.get(g.id);
        const ok = passageDone(d);
        return { id: g.id, title: g.title, n: 0, passage: true, due_at: g.due_at || null, given_at: g.created_at, note: g.note || '', master: null, tried: !!(d && d.done), best: d ? d.done : null, total: d ? d.total : null, left: 0, stuck: false, todo: !ok && fresh(g.due_at, g.created_at) };
      }
      const r = best.get(g.id);
      const master = g.master || null;
      const tried = !!(r && r.total);
      const ok = tried && (!master || pct(r.best, r.total) >= master);
      // 세 번 풀고도 기준 아래면 할 일에서는 빼요 (정답과 대본이 열리고, 선생님 화면에 따로 보여요)
      const stuck = tried && !ok && r.tries >= LISTEN_TRIES;
      // 틀린 문항 받아쓰기 숙제 (0038): 처음에 틀린 문항이 있었으면, 문제를 다 풀고(숙달했거나 세 번 풀고) 받아쓰기까지 해야 끝나요
      const dd = dict.get(g.id);
      const dneed = !!g.dict && tried && r.first !== null && r.first < r.total;
      const dwait = dneed && (ok || stuck) && !(dd && dictHwDone(dd.wdone, dd.wtotal, dd.wpass));
      return { id: g.id, title: g.title, n: g.n || 0, due_at: g.due_at || null, given_at: g.created_at, note: g.note || '', master, tried, best: tried ? r.best : null, total: tried ? r.total : null, left: tried ? Math.max(0, LISTEN_TRIES - r.tries) : LISTEN_TRIES, stuck,
        dict: g.dict ? 1 : 0, dwait, ddone: dneed && dd ? dd.wdone || 0 : 0, dtotal: dneed && dd && dd.wtotal !== null ? dd.wtotal : null,
        todo: ((!ok && !stuck) || dwait) && fresh(g.due_at, g.created_at) };
    });
  const voca = [];
  const seenVoca = new Set();
  for (const r of [...nearVoca.results, ...recentVoca.results]) {
    if (seenVoca.has(r.path)) continue;
    seenVoca.add(r.path);
    const master = int(r.master, 0) >= 50 && int(r.master, 0) <= 100 ? int(r.master, 0) : null;
    const tried = r.a_total != null;
    const ok = tried && (!master || pct(r.a_best ?? r.a_score, r.a_total) >= master);
    const due = int(r.due, 0) || null;
    voca.push({ id: r.id, title: r.name || '단어 시험', eval: r.eval === 'week' || r.eval === 'month' ? r.eval : null, n: r.n, mine: r.pt === 'object' && r.scope !== 'sets', due_at: due, day: r.day, note: r.note || '', master, tried, best: tried ? r.a_best ?? r.a_score : null, total: tried ? r.a_total : null, todo: !ok && fresh(due, vocaMade(r.id, r.day)) });
    if (voca.length === VOCA_HOME_LIMIT) break;
  }
  const grammar = assignedGrammar
    .map((a) => {
      const done = !!a.submitted_at;
      return { id: a.id, title: a.title, n: a.n, due_at: a.due_at || null, given_at: a.created_at, eval: a.eval || null, master: a.master || null, round: a.round || null, closed: !!a.closed_at, done, score: done ? a.score : null, total: done ? a.total : null, todo: !done && !a.closed_at && fresh(a.due_at, a.created_at) };
    });
  return { grammar, listen, voca };
}

// 강의 과제 말고 다른 숙제의 마감 경고 (11/11: 예전에는 경고 창과 앱 알림이 강의 과제만 봤어요). alerts.js 의 강의 경고와 같은 모양이에요:
// { id, title, source, due_at, late, due_text, need_text, path(학생 앱에서 열 화면), url(알림을 눌렀을 때) }
// exams: 학생 홈이 이미 읽은 시험 목록 (api_exam.js studentExams). 마감이 없는 숙제와 마감이 한 달 넘게 지난 숙제는 빼요
export async function otherAlerts(env, me, t, exams = []) {
  const hw = await studentHomework(env, me, t);
  const out = [];
  const add = (id, title, source, due, need, path) => {
    if (!due || due - t > SOON) return;
    out.push({ id, title, source, due_at: due, late: due < t, due_text: dueText(due, t), need_text: need, path, url: `/#${path}` });
  };
  for (const a of hw.grammar) if (a.todo) add(`g${a.id}`, a.title, a.eval ? (a.eval === 'month' ? '월간 평가' : '주간 평가') : '문법 문제', a.due_at, a.eval ? '평가를 아직 안 봤어요' : '문법 문제를 아직 안 풀었어요', `/grammar/${a.id}`);
  for (const a of hw.listen) if (a.todo) add(`l${a.id}`, a.title, '듣기 숙제', a.due_at, a.passage ? (a.tried ? `받아쓰기를 ${a.best}/${a.total}줄 했어요` : '지문을 듣고 받아쓰기를 해야 해요') : a.dwait ? '틀린 문항을 다시 듣고 받아쓰기를 해야 해요' : a.tried ? `기준 ${a.master}점을 넘을 때까지 다시 풀어야 해요` : '듣기를 아직 안 풀었어요', `/listen/${a.id}`);
  for (const a of hw.voca) if (a.todo) add(`v${a.id}`, a.title, a.eval ? (a.eval === 'month' ? '월간 평가' : '주간 평가') : '단어 시험', a.due_at, a.tried ? `기준 ${a.master}점을 넘을 때까지 다시 봐야 해요` : '단어 시험을 아직 안 봤어요', `/voca?test=${encodeURIComponent(a.id)}`);
  for (const e of exams || []) if (e.score === null && !e.closed && (!e.due_at || e.due_at > t - 30 * DAY)) add(`e${e.id}`, e.title, '시험', e.due_at, '시험을 아직 안 봤어요', `/exam/${e.id}`);
  return { alerts: out, hw };
}

// 반 목록의 과제 수에 더할 듣기 숙제와 단어 시험 (반 → 과제에 보이는 것과 같은 범위)
export const HOMEWORK_COUNT_SQL = `(SELECT COUNT(*) FROM listen_classes lc JOIN listen_tests t ON t.id = lc.test_id WHERE lc.class_id = c.id AND lc.closed_at IS NULL AND t.status = 'ready')
  + (SELECT COUNT(*) FROM exam_classes ec WHERE ec.class_id = c.id AND ec.closed_at IS NULL)
  + (SELECT COUNT(*) FROM voca_docs d WHERE d.cid = c.id AND ${VWHERE})`;
export const homeworkCountBinds = (t) => [t - 30 * DAY, vocaDay(t) - 30];
