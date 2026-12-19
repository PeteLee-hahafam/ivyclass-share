// 아이비 그래머 반에 내기와 학생 풀기 (0019): 만든 문제지를 반에 내고, 학생 앱에서 풀거나 종이로 푼 답을 넣어 채점해요.
// - 낼 때 선생님 화면이 문항마다 필요한 것(그림, 개념, 소문항 모양, 정답)을 담아 보내요(snap). 사이트는 큰 자료 파일을 풀어 볼 수 없어요(무료 요금제 CPU 10ms)
// - 자동 채점은 믿을 만한 정답(선생님 확인·고침, 원본 해설에서, AI 두 번 같음, AI 셋 중 둘)만 써요. 나머지는 선생님 확인(-1)으로 둬요
// - 학생은 내기 전에는 정답을 받지 않아요. 낸 뒤에만 정답과 근거를 받아요
import { HttpError, json, readJson, str, int, now, safeParse, schoolKey, cleanSchools, getSettings, tooOld } from './util.js';
import { conceptLabels, GRAMMAR_ALTERNATES_MAX, GRAMMAR_EXPLANATION_MAX } from './api_grammar.js';
import { homeworkPages, possibleRecipient, recentAssigned } from './homework-pages.js';
import { normalizeGrammarAnswer as norm } from '../public/assets/grammar/answer.js';

const QID = /^[A-Za-z0-9_.:-]{1,80}$/;
const HEX = /^[0-9a-f]{64}$/;
const GRADABLE = ['ok', 'edit', 'own', 'src', 'ai2', 'ai3', 'ai4', 'ai5'];
const KINDS = ['choice', 'ox', 'word', 'sentence', 'count', 'other'];
const TAGS = ['ok', 'edit', 'own', 'src', 'ai2', 'ai3', 'ai4', 'ai5', 'ai1', 'check', 'fail'];

// ---------------------------------------------------------------- 채점 (엔진 grammar_keys.same 과 같은 규칙)
export { norm };

// 문항 하나: 소문항마다 1(맞음) 0(틀림) -1(선생님 확인). 선생님이 매긴 점수(t)가 있으면 그것으로
export function gradeQ(sq, given, teacher) {
  const key = sq && sq.key;
  const parts = (key && key[1]) || [];
  const n = Math.max(1, parts.length || (sq && sq.parts ? sq.parts.length : 1));
  if (teacher === 1 || teacher === 0) return Array(n).fill(teacher);
  if (!key || !GRADABLE.includes(key[0]) || !parts.length) return Array(n).fill(-1);
  return parts.map((p, i) => {
    const g = Array.isArray(given) ? given[i] : undefined;
    if (g === undefined || g === null || String(g).trim() === '') return 0;
    const ok = new Set([norm(p[1], p[2]), ...(p[3] || []).map((a) => norm(p[1], a))]);
    return ok.has(norm(p[1], g)) ? 1 : 0;
  });
}

// 문항마다 o(다 맞음) x(틀림) ?(선생님 확인). 점수 = o 의 수, 총점 = o + x
export function tally(qids, marks) {
  let score = 0;
  let total = 0;
  for (const q of qids) {
    const m = marks[q] || [-1];
    if (m.includes(-1)) continue;
    total++;
    if (m.every((x) => x === 1)) score++;
  }
  return { score, total };
}

// qids: 이 학생이 푸는 문항 (학생마다 다른 문항이면 그 학생 것만, 0025)
function gradeAll(asg, ans, qids = asg.qidList) {
  const snap = asg.snapObj;
  const a = (ans && ans.a) || {};
  const t = (ans && ans.t) || {};
  const marks = {};
  for (const q of qids) marks[q] = gradeQ(snap[q], a[q], t[q]);
  return { marks, ...tally(qids, marks) };
}

// ---------------------------------------------------------------- 찍기 구분 (0028, 11/11 원장님 '찍어서 맞히는 건지 구분할 방법')
// 학생이 스스로 말하지 않아도 드러나는 것만 봐요:
//  - 빨리 고른 답(r): 고르기만 하는 문항(O/X, 번호 고르기)을 읽을 수 없을 만큼 빨리 답한 것. 문항에 쓴 시간(tm, 초)은 학생 화면이 답을 넣은 사이사이를 재서 보내요.
//    기준은 소문항 하나에 O/X 2초, 번호 고르기 3초예요 (평가 연구에서 쓰는 '그 문항 평균 시간의 10%' 기준과 비슷한 값)
//  - 찍기 의심(s): 빨리 골라서 맞힌 문항, 한 번호로 민 답안에서 그 번호로 맞힌 문항. 숙달에서는 맞힌 것으로 치지 않아요 (solid = 점수 - 의심)
//  - 한 번호로 밀기(same): 정답이 하나인 번호 고르기 6개 이상에서 한 번호가 70% 이상이고, 그 번호가 오답인 것도 두 개 이상
//  - 객관식 점수 참고(z): 직접 고른 답이 있고 우연히 맞힐 확률을 셀 수 있는 문항만 비교해요
//  - 고르기와 쓰기의 차이(gap): 고르는 문항은 맞히는데 쓰는 문항은 틀려요 (쓰는 문항은 찍을 수 없어요)
const PICK = ['choice', 'ox', 'count'];
const RAPID = { ox: 2, choice: 3, count: 3 };

function singleChoice(value, count) {
  const no = norm('choice', value);
  return /^[1-5]$/.test(no) && Number(no) <= count ? no : '';
}

export function guessCheck(asg, qids, ans, marks, score) {
  const snap = asg.snapObj;
  const a = (ans && ans.a) || {};
  const tm = (ans && ans.tm) || {};
  const byTeacher = (ans && ans.t) || {}; // 선생님이 맞음으로 매긴 문항은 의심하지 않아요
  const rapid = [];
  const sus = new Set();
  const picks = [];
  let selN = 0;
  let selK = 0;
  let comparedN = 0;
  let comparedK = 0;
  let exp = 0;
  let vr = 0;
  let prodN = 0;
  let prodK = 0;
  let secs = 0;
  for (const q of qids) {
    const t = Number(tm[q]) || 0;
    if (t > 0) secs += t;
    const m = marks[q];
    const parts = (snap[q] && snap[q].parts) || [];
    if (!m || m.includes(-1) || !parts.length) continue;
    const ok = m.every((x) => x === 1);
    if (!parts.every((p) => PICK.includes(p[1]))) {
      prodN++;
      if (ok) prodK++;
      continue;
    }
    selN++;
    if (ok) selK++;
    if (byTeacher[q] === 0 || byTeacher[q] === 1) continue;
    const given = Array.isArray(a[q]) ? a[q] : [];
    if (t > 0 && t < parts.reduce((x, pp) => x + RAPID[pp[1]], 0) && given.some((v) => String(v || '').trim())) {
      rapid.push(q);
      if (ok) sus.add(q);
    }
    const count = availableChoiceCount(snap[q]) ?? 5;
    const keys = snap[q].key?.[1] || [];
    let probability = 1;
    for (const [i, [, kind]] of parts.entries()) {
      if (kind === 'ox' && /^[ox]$/.test(norm(kind, given[i]))) {
        probability /= 2;
        continue;
      }
      const key = keys[i];
      const picked = kind === 'choice' ? singleChoice(given[i], count) : '';
      const correct = picked && singleChoice(key?.[2], count);
      if (correct && (key[3] || []).every((value) => singleChoice(value, count) === correct)) {
        probability /= count;
        picks.push({ q, picked, correct, ok });
      } else {
        // 빈 답, 여러 번호를 고르는 답, 개수 쓰기는 비교 기준에서 빼요.
        probability = 0;
      }
    }
    if (probability > 0) {
      comparedN++;
      if (ok) comparedK++;
      exp += probability;
      vr += probability * (1 - probability);
    }
  }
  const flags = {};
  if (picks.length >= 6) {
    const cnt = new Map();
    for (const { picked } of picks) cnt.set(picked, (cnt.get(picked) || 0) + 1);
    const [top, n] = [...cnt.entries()].sort((x, y) => y[1] - x[1])[0];
    const repeated = picks.filter(({ picked }) => picked === top);
    const wrong = repeated.filter(({ correct }) => correct !== top).length;
    if (n / picks.length >= 0.7 && wrong >= 2) {
      flags.same = [top, Math.round((n / picks.length) * 100)];
      for (const { q, ok } of repeated) if (ok) sus.add(q);
    }
  }
  if (rapid.length) flags.r = rapid.slice(0, 120);
  if (sus.size) flags.s = [...sus].slice(0, 120);
  if (comparedN >= 6 && vr > 0) flags.z = Math.round(((comparedK - exp) / Math.sqrt(vr)) * 10) / 10;
  if (selN >= 3 && prodN >= 3 && selK / selN - prodK / prodN >= 0.4) flags.gap = [selK, selN, prodK, prodN];
  return { solid: Math.max(0, score - sus.size), secs: Math.round(secs), flags: Object.keys(flags).length ? flags : null };
}
// 채점과 찍기 구분을 한 번에 (학생이 낼 때, 종이 답, 선생님이 매길 때, 정답을 새로 담아 다시 채점할 때)
function gradeFull(asg, ans, qids) {
  const g = gradeAll(asg, ans, qids);
  return { ...g, ...guessCheck(asg, qids, ans, g.marks, g.score) };
}
const flagsText = (g) => (g.flags ? JSON.stringify(g.flags) : null);
// 문항마다 푼 시간 (학생 화면이 보낸 것): 0.1초에서 한 시간까지, 이 학생 문항만
function cleanTm(raw, qids) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const q of qids) {
    const t = Number(raw[q]);
    if (t > 0) out[q] = Math.min(3600, Math.round(t * 10) / 10);
  }
  return out;
}

// ---------------------------------------------------------------- 낼 때 담는 것 고르기
function cleanKey(k) {
  if (!Array.isArray(k) || !TAGS.includes(k[0]) || !Array.isArray(k[1])) return null;
  const parts = k[1]
    .slice(0, 30)
    .map((p) => (Array.isArray(p) ? [str(p[0], 20), KINDS.includes(p[1]) ? p[1] : 'other', str(p[2], 600), Array.isArray(p[3]) ? p[3].map((x) => str(x, 300)).filter(Boolean).slice(0, GRAMMAR_ALTERNATES_MAX) : [], str(p[4], 300)] : null))
    .filter((p) => p && p[2]);
  return parts.length ? [k[0], parts, str(k[2], GRAMMAR_EXPLANATION_MAX)] : null;
}
function printedChoiceCount(txt) {
  const lines = txt.trimEnd().split(/\r?\n/);
  const start = lines.findLastIndex((line) => /^\s*①[ \t]*\S/.test(line));
  if (start < 0) return undefined;
  // 본문 마지막에 ①부터 이어지는 보기 줄만 써요. 문장이나 번호가 섞이면 기존 단추를 유지해요.
  const block = lines.slice(start).join('\n').trim();
  const labels = (block.match(/[①-⑩]/gu) || []).join('');
  if (!['①②', '①②③', '①②③④'].includes(labels)) return undefined;
  const choices = block.split(/[①-⑩]/u).slice(1).map((choice) => choice.trim());
  if (choices.some((choice) => !choice)) return undefined;
  // 줄이 나뉜 보기는 모두 같은 꼴일 때만 읽어요. 한 곳에만 딸린 글은 보기인지 확실하지 않아요.
  const wrapped = choices.filter((choice) => choice.includes('\n')).length;
  if (wrapped && wrapped !== choices.length) return undefined;
  return labels.length;
}
// 정답을 다시 담을 때도 읽은 보기 수를 넘는 답이 있으면 기존 단추를 다 보여 줘요.
function availableChoiceCount(question) {
  const count = question.choice_n;
  if (!count) return undefined;
  const answers = question.key?.[1] || [];
  const outside = answers.some((part) => [part[2], ...(part[3] || [])].some((value) =>
    norm('choice', value).split(',').some((no) => Number(no) > count)));
  return outside ? undefined : count;
}
function cleanSnap(raw, qids, previous) {
  const out = {};
  for (const q of qids) {
    const x = raw && raw[q];
    if (!x || typeof x !== 'object') throw new HttpError(400, `문항 정보가 빠졌어요 (${q}).`);
    const key = cleanKey(x.key);
    const parts = key ? key[1].map((p) => [p[0], p[1]]) : (Array.isArray(x.parts) ? x.parts : []).slice(0, 30).map((p) => [str(p && p[0], 20), KINDS.includes(p && p[1]) ? p[1] : 'other']);
    const sourceText = x.txt ? String(x.txt) : '';
    const txt = sourceText.slice(0, 3000);
    let choiceN;
    if (txt && !x.img && parts.length === 1 && parts[0][1] === 'choice') {
      if (!previous && txt.length === sourceText.length) choiceN = printedChoiceCount(txt);
      else if (previous?.[q]?.txt === txt) choiceN = previous[q].choice_n;
    }
    out[q] = {
      img: HEX.test(x.img || '') ? x.img : '',
      w: Math.max(0, int(x.w, 0)),
      h: Math.max(0, int(x.h, 0)),
      cs: (Array.isArray(x.cs) ? x.cs : []).map((c) => str(c, 60)).filter(Boolean).slice(0, 12),
      parts: parts.length ? parts : [['', 'other']],
      key,
      inst: str(x.inst, 200),
      ...(txt ? { txt } : {}),
      ...(choiceN ? { choice_n: choiceN } : {}),
    };
  }
  return out;
}
function encodeSnap(snap) {
  const text = JSON.stringify(snap);
  if (text.length > 900000) throw new HttpError(413, '문항이 너무 많아요. 나눠서 내 주세요.');
  return text;
}
// 학생마다 다른 문항 (0025 per_q {학생 번호: [문항]}, 틀린 문제 다시 내기). 없으면 모두 같은 문항
const perOf = (v) => {
  const x = v ? safeParse(v, null) : null;
  return x && typeof x === 'object' && !Array.isArray(x) ? x : null;
};
function readAsg(row) {
  if (!row) throw new HttpError(404, '낸 문법 문제지를 찾을 수 없어요.');
  return { ...row, qidList: safeParse(row.qids, []) || [], snapObj: safeParse(row.snap, {}) || {}, perObj: perOf(row.per_q) };
}
// 이 학생이 푸는 문항 (문제지 차례 그대로)
function qidsFor(asg, uid) {
  const per = asg.perObj;
  if (!per) return asg.qidList;
  const mine = per[String(uid)];
  if (!Array.isArray(mine)) return [];
  const want = new Set(mine.map(String));
  return asg.qidList.filter((q) => want.has(q));
}
// n 은 문항 수 (학생 목록에서는 그 학생의 문항 수), per 는 학생마다 다른 문항인지
const asgOut = (a, n) => ({ id: a.id, set_id: a.set_id, class_id: a.class_id, title: a.title, mode: a.mode, due_at: a.due_at, created_at: a.created_at, closed: !!a.closed_at, n: n ?? a.qidList.length, per: !!a.per_q, master: a.master || null, round: a.round || null, parent: a.parent_id || null, eval: a.eval || null });

// 받는 학생 (0021): only_ids(학생 번호)와 schools(학교 이름) 가 둘 다 비면 반 전체예요.
// 새로 등록한 학생(stu.hw_from, 0039)은 등록한 뒤에 낸 숙제만 받아요. 선생님이 그 학생을 골라서 낸 숙제는 낸 때와 상관없이 받아요
const idsOf = (v) => {
  const x = v ? safeParse(v, null) : null;
  return Array.isArray(x) ? x.map((n) => int(n)).filter(Boolean) : null;
};
const keysOf = (v) => {
  const x = v ? safeParse(v, null) : null;
  return Array.isArray(x) && x.length ? x.map(String) : null;
};
export function grGets(a, stu) {
  const only = idsOf(a.only_ids);
  if (only && only.includes(stu.id)) return true;
  if (tooOld(stu.hw_from, a.created_at)) return false;
  const sch = keysOf(a.schools);
  if (!only && !sch) return true;
  return !!(sch && sch.includes(schoolKey(stu.school)));
}
const whoOut = (a) => ({ only: idsOf(a.only_ids), schools: keysOf(a.schools) });

// 찍기 의심이 뚜렷한 답안인지 (선생님 목록과 오늘 화면의 표시)
const guessy = (r) => {
  const f = r && r.flags ? safeParse(r.flags, null) : null;
  return !!f && ((f.s && f.s.length >= 2) || !!f.same);
};
// 낸 문법 숙제마다 받는 학생 수, 낸 학생 수, 평균, 아직 안 낸 학생 (선생님 과제 목록과 오늘 화면). 쿼리 두 번으로 반 여러 개를 한꺼번에
export async function grSummaries(env, rows) {
  if (!rows.length) return [];
  const cids = [...new Set(rows.map((r) => r.class_id))];
  const ids = rows.map((r) => r.id);
  // 숙달될 때까지 다시(0027): 처음 숙제마다 다시 풀기 문제지(회차)와 그 답도 같이 읽어요
  const roots = rows.filter((r) => r.master && !r.parent_id).map((r) => r.id);
  const [stu, ans, kidRows] = await env.DB.batch([
    env.DB.prepare(`SELECT id, name, school, class_id, hw_from FROM users WHERE role = 'student' AND active = 1 AND class_id IN (${cids.map(() => '?').join(',')}) ORDER BY name`).bind(...cids),
    env.DB.prepare(
      `SELECT asg_id, user_id, score, total, solid, flags FROM gr_ans WHERE submitted_at IS NOT NULL AND (asg_id IN (${ids.map(() => '?').join(',')})${roots.length ? ` OR asg_id IN (SELECT id FROM gr_asg WHERE parent_id IN (${roots.map(() => '?').join(',')}))` : ''})`,
    ).bind(...ids, ...roots),
    env.DB.prepare(roots.length ? `SELECT id, parent_id, for_uid, round FROM gr_asg WHERE parent_id IN (${roots.map(() => '?').join(',')})` : 'SELECT 1 WHERE 0').bind(...roots),
  ]);
  const byAsg = new Map();
  for (const r of ans.results) {
    if (!byAsg.has(r.asg_id)) byAsg.set(r.asg_id, new Map());
    byAsg.get(r.asg_id).set(r.user_id, r);
  }
  const kidsOf = new Map(); // 처음 숙제 → 학생 → [회차 문제지]
  for (const k of kidRows.results || []) {
    if (!kidsOf.has(k.parent_id)) kidsOf.set(k.parent_id, new Map());
    const m = kidsOf.get(k.parent_id);
    if (!m.has(k.for_uid)) m.set(k.for_uid, []);
    m.get(k.for_uid).push(k);
  }
  // 학생 한 명의 숙달 상황: mastered 기준을 넘음, working 다시 풀기를 푸는 중, stuck 3회차까지 했지만 아직, todo 처음 숙제를 아직
  const masteryOf = (a, s) => {
    const first = (byAsg.get(a.id) || new Map()).get(s.id);
    const ks = ((kidsOf.get(a.id) || new Map()).get(s.id) || []).slice().sort((x, y) => (x.round || 0) - (y.round || 0));
    const done = [first, ...ks.map((k) => (byAsg.get(k.id) || new Map()).get(s.id))].filter(Boolean);
    // 찍기 의심 문항은 맞힌 것으로 치지 않아요 (solid, 0028)
    if (done.some((r) => !r.total || ((r.solid ?? r.score) / r.total) * 100 >= a.master)) return 'mastered';
    if (!first) return 'todo';
    if (ks.some((k) => !(byAsg.get(k.id) || new Map()).get(s.id))) return 'working';
    return 'stuck';
  };
  return rows.map((a) => {
    const who = stu.results.filter((s) => s.class_id === a.class_id && grGets(a, s));
    const got = byAsg.get(a.id) || new Map();
    const sub = who.filter((s) => got.has(s.id));
    let sc = 0;
    let tt = 0;
    for (const s of sub) {
      sc += got.get(s.id).score || 0;
      tt += got.get(s.id).total || 0;
    }
    const w = whoOut(a);
    // 숙달 숙제는 '다 한 학생'을 기준을 넘은 학생으로 셈해요 (다시 푸는 중인 학생은 아직)
    const ms = a.master && !a.parent_id ? who.map((s) => [s, masteryOf(a, s)]) : null;
    const mastery = ms ? { master: a.master, mastered: ms.filter(([, x]) => x === 'mastered').length, working: ms.filter(([, x]) => x === 'working').map(([s]) => s.name), stuck: ms.filter(([, x]) => x === 'stuck').map(([s]) => s.name), todo: ms.filter(([, x]) => x === 'todo').length } : null;
    const pending = ms
      ? ms.filter(([, step]) => step !== 'mastered')
      : who.filter((s) => !got.has(s.id)).map((s) => [s, 'todo']);
    return {
      ...asgOut({ ...a, qidList: safeParse(a.qids, []) || [] }),
      ...w,
      total: who.length,
      done: ms ? mastery.mastered : sub.length,
      avg: tt ? Math.round((sc / tt) * 100) : null,
      // 찍기 의심이 있는 학생 (빨리 골라 맞힌 문항이 여러 개 있거나, 오답인데도 한 번호를 반복한 경우)
      guess: sub.filter((s) => guessy(got.get(s.id))).map((s) => s.name).slice(0, 30),
      pending: pending.slice(0, 60).map(([s, step]) => ({ id: s.id, name: s.name, step })),
      ...(mastery ? { mastery } : {}),
      // 고른 학생이나 학교에만 낸 문제지는 받은 학생 이름 (오늘 화면에 보여요, 11/10)
      ...(w.only || w.schools ? { to: who.map((s) => s.name).slice(0, 30) } : {}),
    };
  });
}

// ---------------------------------------------------------------- 선생님
// 같은 번호로 나간 문제라도 낼 때의 개념과 답 모양을 써요.
function savedConceptQuery(scope) {
  return `WITH recent_assignments AS MATERIALIZED (
      SELECT id, qids, snap FROM gr_asg
       WHERE id IN (${scope}) AND json_valid(qids) AND json_type(qids) = 'array'
         AND json_valid(snap) AND json_type(snap) = 'object'
    ), assigned AS MATERIALIZED (
      SELECT a.id AS asg_id, q.value AS qid
        FROM recent_assignments a, json_each(a.qids) q WHERE q.type = 'text'
    ), question_metadata AS MATERIALIZED (
      SELECT a.id AS asg_id, j.key AS qid,
             CASE WHEN json_type(j.value, '$.cs') = 'array' THEN json_extract(j.value, '$.cs') END AS cs,
             CASE WHEN json_array_length(j.value, '$.parts') > 0
                  THEN NOT EXISTS (SELECT 1 FROM json_each(j.value, '$.parts') p
                                   WHERE json_extract(p.value, '$[1]') NOT IN ('choice', 'ox', 'count')) END AS pick
        FROM recent_assignments a
        CROSS JOIN json_each(a.snap) j
        CROSS JOIN assigned q ON q.asg_id = a.id AND q.qid = j.key
       WHERE j.type = 'object'
    ), concept_versions AS (
      SELECT qid, cs, pick, MIN(asg_id) AS first_asg, json_group_array(asg_id) AS assignments
        FROM question_metadata GROUP BY qid, cs, pick
    )
    SELECT qid, cs, pick, variants FROM (
      SELECT qid, cs, pick, MIN(first_asg),
             CASE WHEN COUNT(*) > 1 THEN json_group_array(
               json_object('cs', json(cs), 'pick', pick, 'assignments', json(assignments))
             ) END AS variants
        FROM concept_versions GROUP BY qid LIMIT 8000
    )`;
}

async function savedConceptData(env, rows) {
  const ids = new Set();
  const qs = rows.map(({ qid, cs, pick, variants }) => {
    const byVersion = safeParse(variants, null);
    const tags = byVersion ? byVersion.flatMap((v) => v.cs || []) : safeParse(cs, []) || [];
    for (const id of tags) ids.add(id);
    return byVersion ? { qid, cs, pick, variants: byVersion } : { qid, cs, pick };
  });
  return { qs, cl: await conceptLabels(env, [...ids]) };
}

export async function handleGrammarClassAdmin(request, env, path, user) {
  if (!path.startsWith('/api/admin/gr/asg')) return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  // 반에 내기: 반 여러 개에 한 번에
  if (path === '/api/admin/gr/asg' && m === 'POST') {
    const b = await readJson(request);
    const qids = (Array.isArray(b.qids) ? b.qids : []).map(String).filter((q) => QID.test(q)).slice(0, 300);
    if (!qids.length) throw new HttpError(400, '문항이 없어요.');
    const classIds = [...new Set((Array.isArray(b.class_ids) ? b.class_ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 30);
    if (!classIds.length) throw new HttpError(400, '낼 반을 골라 주세요.');
    // 숙달될 때까지 다시 (0027): 기준 점수와 다시 풀 때 쓸 새 문제 모음 {개념: [문항]}. 모음 문항도 snap 에 담아 와요
    // 주간, 월간 평가(0028): 한 번만 풀고 정답은 평가가 끝난 뒤에. 숙달 다시 풀기는 없어요
    const evalKind = ['week', 'month'].includes(b.eval) ? b.eval : null;
    const master = !evalKind && int(b.master, 0) >= 50 && int(b.master, 0) <= 100 ? int(b.master, 0) : null;
    const inQ = new Set(qids);
    let pool = null;
    if (master && b.pool && typeof b.pool === 'object' && !Array.isArray(b.pool)) {
      pool = {};
      let n = 0;
      for (const [c, v] of Object.entries(b.pool).slice(0, 60)) {
        const list = [...new Set((Array.isArray(v) ? v : []).map(String).filter((q) => QID.test(q) && !inQ.has(q)))].slice(0, 12);
        if (list.length && n + list.length <= 240) {
          pool[str(c, 60)] = list;
          n += list.length;
        }
      }
      if (!Object.keys(pool).length) pool = null;
    }
    const poolIds = pool ? [...new Set(Object.values(pool).flat())] : [];
    const snap = encodeSnap(cleanSnap(b.snap, [...qids, ...poolIds]));
    const mode = b.mode === 'paper' ? 'paper' : 'app';
    const due = int(b.due_at, 0) || null;
    const title = str(b.title, 80) || '문법 문제';
    const t = now();
    // 받을 학생 (과제 내기 창과 같은 모양): only {반 번호: [학생 번호]} 이면 고른 학생만, schools {반 번호: [학교 이름]} 이면 그 학교 학생 모두.
    // 둘 다 없으면 반 전체. 한 명도 안 고른 반은 건너뛰어요
    // 학생마다 다른 문항 (틀린 문제 다시 내기): per {학생 번호: [문항]}. 받는 학생은 per 의 학생이에요 (only, schools 는 보지 않아요)
    let per = null;
    if (b.per && typeof b.per === 'object' && !Array.isArray(b.per)) {
      const inSet = new Set(qids);
      per = {};
      for (const [k, v] of Object.entries(b.per).slice(0, 200)) {
        const uid = int(k);
        const list = [...new Set((Array.isArray(v) ? v : []).map(String).filter((q) => inSet.has(q)))];
        if (uid && list.length) per[uid] = list;
      }
      if (!Object.keys(per).length) throw new HttpError(400, '학생마다 낼 문항이 없어요.');
    }
    const only = per ? Object.fromEntries(classIds.map((cid) => [cid, Object.keys(per).map(Number)])) : b.only && typeof b.only === 'object' ? b.only : null;
    const bySchool = per ? null : b.schools && typeof b.schools === 'object' ? b.schools : null;
    let roster = [];
    if (only || bySchool) {
      roster = (await env.DB.prepare(`SELECT id, school, class_id FROM users WHERE role = 'student' AND active = 1 AND class_id IN (${classIds.map(() => '?').join(',')})`).bind(...classIds).all()).results;
    }
    const rows = [];
    for (const cid of classIds) {
      if (!only && !bySchool) {
        rows.push([cid, null, null, null]);
        continue;
      }
      const keys = bySchool ? cleanSchools(bySchool[cid]) : null;
      const want = new Set((only && Array.isArray(only[cid]) ? only[cid] : []).map((x) => int(x)).filter(Boolean));
      const ids = roster.filter((s) => s.class_id === cid && (want.has(s.id) || (keys && keys.includes(schoolKey(s.school))))).map((s) => s.id);
      if (ids.length) rows.push([cid, JSON.stringify(ids), keys ? JSON.stringify(keys) : null, per ? JSON.stringify(Object.fromEntries(ids.map((id) => [id, per[id]]))) : null]);
    }
    if (!rows.length) throw new HttpError(400, '숙제를 받을 학생을 골라 주세요.');
    const stmts = rows.map(([cid, ids, keys, pq]) =>
      env.DB.prepare('INSERT INTO gr_asg (set_id, class_id, title, qids, snap, mode, due_at, created_by, created_at, updated_at, only_ids, schools, per_q, master, pool, eval) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
        int(b.set_id, 0) || null, cid, title, JSON.stringify(qids), snap, mode, due, user.id, t, t, ids, keys, pq, mode === 'app' ? master : null, mode === 'app' && pool ? JSON.stringify(pool) : null, evalKind,
      ),
    );
    const made = await env.DB.batch(stmts);
    return json({ ok: true, n: rows.length, ids: made.map((r) => r.meta && r.meta.last_row_id).filter(Boolean) });
  }

  // 반의 낸 문제지 목록 (낸 학생 수, 평균)
  if (path === '/api/admin/gr/asg' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const [list, stu] = await env.DB.batch([
      env.DB.prepare('SELECT id, set_id, class_id, title, qids, mode, due_at, created_at, closed_at, only_ids, schools, per_q, master, parent_id, eval FROM gr_asg WHERE class_id = ? AND parent_id IS NULL AND hidden_at IS NULL ORDER BY created_at DESC LIMIT 100').bind(cid),
      env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND active = 1 AND class_id = ?").bind(cid),
    ]);
    // 문제지마다 받는 학생 수(total), 낸 학생(done), 평균, 아직 안 낸 학생(pending). students 는 반 학생 수 (예전 화면)
    return json({ students: (stu.results[0] || {}).n || 0, list: await grSummaries(env, list.results) });
  }

  // 반 분석(개념별 숙달도): 낸 문제지마다 문항 차례와 학생마다 점수표. 사이트는 풀지 않고 글 그대로 넘겨요 (화면이 개념과 맞춰요).
  // 최근 문제지 120개(다시 풀기 회차도 한 개씩)와 그 답안만 보내요 (예전에는 답안을 모두 보내서 반이 오래될수록 무거워졌어요)
  // cs=1: 문항마다 개념(cs)과 고르기만 하는 문항인지(pick), 개념 이름(cl)도 같이. 학습 보고서처럼 문법 자료를 받지 않는 화면이 써요
  if (path === '/api/admin/gr/asg/marks' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    if (!cid) throw new HttpError(400, '반을 골라 주세요.');
    const recent = 'SELECT id FROM gr_asg WHERE class_id = ? ORDER BY created_at DESC LIMIT 120';
    const stmts = [
      env.DB.prepare('SELECT id, title, qids, created_at, eval, parent_id FROM gr_asg WHERE class_id = ? ORDER BY created_at DESC LIMIT 120').bind(cid),
      // flags: 찍기 의심 문항(0028), submitted_at: 낸 날 (다른 날에도 맞혔는지 봐요)
      env.DB.prepare(`SELECT g.asg_id, g.user_id, g.marks, g.flags, g.submitted_at FROM gr_ans g WHERE g.asg_id IN (${recent}) AND g.submitted_at IS NOT NULL`).bind(cid),
    ];
    const withCs = url.searchParams.get('cs') === '1';
    if (withCs) {
      stmts.push(env.DB.prepare(savedConceptQuery(recent)).bind(cid));
    }
    const [list, ans, qs] = await env.DB.batch(stmts);
    const out = { list: list.results, marks: ans.results };
    return json(withCs ? { ...out, ...await savedConceptData(env, qs.results) } : out);
  }

  if (!(mm = path.match(/^\/api\/admin\/gr\/asg\/(\d+)(?:\/(paper|mark))?$/))) return null;
  const id = int(mm[1]);
  const act = mm[2] || '';
  const asg = readAsg(await env.DB.prepare('SELECT * FROM gr_asg WHERE id = ?').bind(id).first());

  if (!act && m === 'GET') {
    const [stu, ans] = await env.DB.batch([
      env.DB.prepare("SELECT id, name, login_id, school, hw_from FROM users WHERE role = 'student' AND active = 1 AND class_id = ? ORDER BY name").bind(asg.class_id),
      env.DB.prepare('SELECT user_id, answers, marks, score, total, first_score, src, tries, submitted_at, updated_at, solid, secs, flags FROM gr_ans WHERE asg_id = ?').bind(id),
    ]);
    return json({
      asg: { ...asgOut(asg), ...whoOut(asg), qids: asg.qidList, snap: asg.snapObj, perq: asg.perObj },
      students: stu.results.filter((s) => grGets(asg, s) || ans.results.some((r) => r.user_id === s.id)).map(({ hw_from, ...s }) => s), // eslint-disable-line no-unused-vars
      answers: ans.results.map((r) => ({ ...r, answers: safeParse(r.answers, {}), marks: safeParse(r.marks, {}), flags: r.flags ? safeParse(r.flags, null) : null })),
    });
  }
  if (!act && m === 'PUT') {
    const b = await readJson(request);
    const set = [];
    const vals = [];
    let regrade = false;
    if (b.snap) {
      set.push('snap = ?');
      // 숙달 숙제의 다시 풀기 새 문제(pool)는 문제지 문항이 아니라서 화면이 보내지 않아요. 담아 둔 것을 그대로 둬요
      const inSet = new Set(asg.qidList);
      const keep = Object.fromEntries(Object.entries(asg.snapObj).filter(([q]) => !inSet.has(q)));
      vals.push(encodeSnap({ ...keep, ...cleanSnap(b.snap, asg.qidList, asg.snapObj) }));
      regrade = true;
    }
    if (b.due_at !== undefined) {
      set.push('due_at = ?');
      vals.push(int(b.due_at, 0) || null);
    }
    if (b.closed !== undefined) {
      set.push('closed_at = ?');
      vals.push(b.closed ? now() : null);
    }
    if (b.title !== undefined) {
      set.push('title = ?');
      vals.push(str(b.title, 80) || asg.title);
    }
    if (!set.length) return json({ ok: true });
    await env.DB.prepare(`UPDATE gr_asg SET ${set.join(', ')}, updated_at = ? WHERE id = ?`).bind(...vals, now(), id).run();
    // 정답을 새로 담았으면 낸 답을 모두 다시 채점해요 (반 학생 수만큼)
    if (regrade) {
      const fresh = readAsg(await env.DB.prepare('SELECT * FROM gr_asg WHERE id = ?').bind(id).first());
      const { results } = await env.DB.prepare('SELECT user_id, answers FROM gr_ans WHERE asg_id = ?').bind(id).all();
      const stmts = results.map((r) => {
        const g = gradeFull(fresh, safeParse(r.answers, {}), qidsFor(fresh, r.user_id));
        return env.DB.prepare('UPDATE gr_ans SET marks = ?, score = ?, total = ?, solid = ?, flags = ?, updated_at = ? WHERE asg_id = ? AND user_id = ?').bind(JSON.stringify(g.marks), g.score, g.total, g.solid, flagsText(g), now(), id, r.user_id);
      });
      for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40));
    }
    return json({ ok: true, regraded: regrade });
  }
  if (!act && m === 'DELETE') {
    // 12/8: 학생이 낸 답과 점수가 하나라도 있으면 지우지 않고 원 문제지와 다시 풀기 회차를 목록에서만 빼요(hidden_at).
    // 답이 하나도 없으면 예전처럼 지워요. 확인과 처리는 각각 한 문장이라 그사이 들어온 제출도 지워지지 않아요.
    const t = now();
    const hasAns = 'EXISTS (SELECT 1 FROM gr_ans WHERE asg_id = ?1 OR asg_id IN (SELECT id FROM gr_asg WHERE parent_id = ?1))';
    const [hid, gone] = await env.DB.batch([
      env.DB.prepare(`UPDATE gr_asg SET hidden_at = COALESCE(hidden_at, ?2), updated_at = ?2 WHERE (id = ?1 OR parent_id = ?1) AND ${hasAns}`).bind(id, t),
      env.DB.prepare(`DELETE FROM gr_asg WHERE (id = ?1 OR parent_id = ?1) AND NOT ${hasAns}`).bind(id),
    ]);
    return json({ ok: true, hidden: !!hid.meta.changes, deleted: !!gone.meta.changes });
  }

  // 종이로 푼 답: 틀린 번호(문제지 차례 번호) 또는 문항마다 답
  if (act === 'paper' && m === 'POST') {
    const b = await readJson(request);
    const uid = int(b.user_id);
    const stu = await env.DB.prepare("SELECT id, school FROM users WHERE id = ? AND role = 'student' AND class_id = ?").bind(uid, asg.class_id).first();
    if (!stu) throw new HttpError(404, '이 반 학생이 아니에요.');
    if (!grGets(asg, stu)) throw new HttpError(404, '이 숙제를 받은 학생이 아니에요.');
    const old = await env.DB.prepare('SELECT answers, first_score, tries FROM gr_ans WHERE asg_id = ? AND user_id = ?').bind(id, uid).first();
    const ans = safeParse(old && old.answers, {}) || {};
    const mineQ = qidsFor(asg, uid); // 학생마다 다른 문항이면 틀린 번호는 그 학생 문제지의 차례 번호
    ans.a = ans.a || {};
    ans.t = {};
    if (Array.isArray(b.wrong)) {
      const wrong = new Set(b.wrong.map((x) => int(x)).filter(Boolean));
      mineQ.forEach((q, i) => {
        ans.t[q] = wrong.has(i + 1) ? 0 : 1;
      });
    } else if (b.answers && typeof b.answers === 'object') {
      for (const q of mineQ) if (Array.isArray(b.answers[q])) ans.a[q] = b.answers[q].slice(0, 30).map((x) => str(x, 600));
    } else throw new HttpError(400, '틀린 번호나 답을 넣어 주세요.');
    const g = gradeFull(asg, ans, mineQ);
    // 종이 채점이 들어오는 사이 문제지가 지워졌으면 답을 남기지 않아요 (GPT #939)
    const written = await env.DB.prepare(
      `INSERT INTO gr_ans (asg_id, user_id, answers, marks, score, total, first_score, src, tries, submitted_at, updated_at, solid, secs, flags)
        SELECT ?, ?, ?, ?, ?, ?, ?, 'paper', 1, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM gr_asg WHERE id = ?)
        ON CONFLICT(asg_id, user_id) DO UPDATE SET answers = excluded.answers, marks = excluded.marks, score = excluded.score, total = excluded.total,
          first_score = COALESCE(gr_ans.first_score, excluded.first_score), src = 'paper', submitted_at = excluded.submitted_at, updated_at = excluded.updated_at,
          solid = excluded.solid, secs = excluded.secs, flags = excluded.flags`,
    )
      .bind(id, uid, JSON.stringify(ans), JSON.stringify(g.marks), g.score, g.total, g.score, now(), now(), g.solid, g.secs || null, flagsText(g), id)
      .run();
    if (!written.meta.changes) throw new HttpError(404, '문제지를 찾을 수 없어요.');
    return json({ ok: true, ...g });
  }
  // 선생님이 문항 하나를 맞음, 틀림으로 매기거나(v 1, 0) 지워요(null: 자동 채점으로)
  if (act === 'mark' && m === 'POST') {
    const b = await readJson(request);
    const uid = int(b.user_id);
    const q = String(b.qid || '');
    const mineQ = qidsFor(asg, uid);
    if (!mineQ.includes(q)) throw new HttpError(400, '이 학생 문제지의 문항이 아니에요.');
    const old = await env.DB.prepare('SELECT answers FROM gr_ans WHERE asg_id = ? AND user_id = ?').bind(id, uid).first();
    if (!old) throw new HttpError(404, '이 학생은 아직 내지 않았어요.');
    const ans = safeParse(old.answers, {}) || {};
    ans.t = ans.t || {};
    if (b.v === 1 || b.v === 0) ans.t[q] = b.v;
    else delete ans.t[q];
    const g = gradeFull(asg, ans, mineQ);
    await env.DB.prepare('UPDATE gr_ans SET answers = ?, marks = ?, score = ?, total = ?, solid = ?, flags = ?, updated_at = ? WHERE asg_id = ? AND user_id = ?')
      .bind(JSON.stringify(ans), JSON.stringify(g.marks), g.score, g.total, g.solid, flagsText(g), now(), id, uid)
      .run();
    return json({ ok: true, ...g });
  }
  return null;
}

// ---------------------------------------------------------------- 학생 (선생님은 ?as=학생번호 로 미리 봐요. 미리보기는 남기지 않아요)
async function target(env, user, url) {
  if (user.role !== 'admin') return user;
  const uid = int(url.searchParams.get('as'));
  if (!uid) return { id: 0, class_id: null, preview: true };
  const u = await env.DB.prepare("SELECT id, name, class_id, school, hw_from FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
  if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
  return { ...u, preview: true };
}
const keysOut = (asg, qids = asg.qidList) =>
  Object.fromEntries(qids.map((q) => {
    const k = asg.snapObj[q] && asg.snapObj[q].key;
    return [q, k ? { parts: k[1].map((p) => [p[0], p[1], p[2], p[3], p[4]]), work: k[2], sure: GRADABLE.includes(k[0]) } : null];
  }));

// ---------------------------------------------------------------- 숙달될 때까지 다시 (0027)
// 학생이 낸 점수가 기준(master %) 아래면 다음 회차 문제지를 그 학생에게 내요: 틀린 문제(10개까지) + 틀린 개념마다 새 문제 3개
// (처음 숙제의 pool 에서, 이 학생이 아직 안 받은 것). 문항은 처음 숙제 snap 에서 꺼내 담아요. 3회차까지만, 마감은 사흘 뒤 밤
export const MASTER_ROUNDS = 3;
const wrongOf = (marks) => Object.entries(marks || {}).filter(([, m]) => Array.isArray(m) && !m.includes(-1) && !m.every((x) => x === 1)).map(([q]) => q);
async function masteryNext(env, asg, uid, g) {
  const root = asg.parent_id ? readAsg(await env.DB.prepare('SELECT * FROM gr_asg WHERE id = ?').bind(asg.parent_id).first()) : asg;
  if (!root.master) return null;
  // 찍기 의심 문항(읽을 수 없을 만큼 빨리 골라 맞힌 것, 한 번호로 밀어 맞힌 것)은 맞힌 것으로 치지 않아요 (0028)
  const susQ = (g.flags && g.flags.s) || [];
  const pct = g.total ? Math.round(((g.solid ?? g.score) / g.total) * 100) : 100;
  const round = asg.round || 1;
  if (pct >= root.master) return { mastered: true, pct, round, master: root.master };
  if (round >= MASTER_ROUNDS) return { mastered: false, pct, round, master: root.master, last: true, sus: susQ.length };
  const kids = (await env.DB.prepare('SELECT id, round, qids FROM gr_asg WHERE parent_id = ? AND for_uid = ?').bind(root.id, uid).all()).results;
  const ahead = kids.find((k) => (k.round || 0) > round);
  if (ahead) return { mastered: false, pct, round, master: root.master, next: ahead.id, next_round: ahead.round, sus: susQ.length };
  const wrong = wrongOf(g.marks);
  const given = new Set([...root.qidList, ...kids.flatMap((k) => safeParse(k.qids, []) || [])]);
  const pool = safeParse(root.pool, null) || {};
  const snap = root.snapObj;
  // 틀린 문제의 개념 (위 개념보다 자세한 개념이 먼저 오도록 문항 개념 차례 그대로)
  // 약한 개념: 틀린 문항과 찍기 의심 문항의 개념 (의심 문항은 정답을 이미 봤으니 같은 문항 대신 그 개념의 새 문제로 확인해요)
  const weak = [...new Set([...wrong, ...susQ].flatMap((q) => ((snap[q] && snap[q].cs) || []).filter((c) => pool[c])))];
  const fresh = [];
  for (const c of weak) {
    let n = 0;
    for (const q of pool[c] || []) {
      if (n >= 3 || fresh.length >= 15) break;
      if (given.has(q) || fresh.includes(q) || !snap[q]) continue;
      fresh.push(q);
      n++;
    }
  }
  const next = [...wrong.slice(0, 10), ...fresh].slice(0, 20);
  if (!next.length) return { mastered: false, pct, round, master: root.master, sus: susQ.length };
  const t = now();
  const due = Math.max(t + 3 * 86400, root.due_at || 0);
  const day = new Date((due + 9 * 3600) * 1000); // 한국 시각으로 그날 밤 11시 59분
  const dueAt = Math.floor(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 14, 59) / 1000);
  const sub = Object.fromEntries(next.map((q) => [q, snap[q]]));
  const nextRound = round + 1;
  const r = await env.DB.prepare(
    // 원숙제가 같은 순간에 지워졌으면 회차를 만들지 않아요 (12/2 GPT #786: 제출과 삭제가 겹치면 부모 없는 회차가 남던 것)
    `INSERT INTO gr_asg (set_id, class_id, title, qids, snap, mode, due_at, created_by, created_at, updated_at, only_ids, master, parent_id, round, for_uid)
     SELECT ?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE EXISTS (SELECT 1 FROM gr_asg WHERE id = ? AND hidden_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM gr_asg WHERE parent_id = ? AND round = ? AND for_uid = ?) RETURNING id, qids`,
  )
    .bind(root.set_id || null, root.class_id, `${root.title} 다시 풀기 (${nextRound}회차)`, JSON.stringify(next), JSON.stringify(sub), dueAt, root.created_by || null, t, t, JSON.stringify([uid]), root.master, root.id, nextRound, uid, root.id, root.id, nextRound, uid)
    .first();
  const saved = r || await env.DB.prepare('SELECT id, qids FROM gr_asg WHERE parent_id = ? AND round = ? AND for_uid = ? ORDER BY id LIMIT 1').bind(root.id, nextRound, uid).first();
  if (!saved) return { mastered: false, pct, round, master: root.master, sus: susQ.length };
  return { mastered: false, pct, round, master: root.master, next: saved.id, next_round: nextRound, n: (safeParse(saved.qids, []) || []).length, weak: weak.length, sus: susQ.length };
}

export async function handleGrammarStudent(request, env, path, user) {
  if (!path.startsWith('/api/student/gr')) return null;
  const m = request.method;
  const url = new URL(request.url);
  const me = await target(env, user, url);
  let mm;
  // 내 문법 숙달도 (11/11 '매쓰홀릭처럼 숙달된 건 잘됐는지'): 내가 낸 문제지의 채점과 문항마다 개념, 개념 이름. 화면이 선생님 화면과 같은 기준(grammar/levels.js)으로 단계를 매겨요.
  // 아직 안 끝난 평가는 빼요 (정답을 가려 둔 동안). 찍기 표시는 '찍기 의심 문항'(s)만 보내요 (맞힌 것으로 치지 않는 문항)
  if (path === '/api/student/gr/levels' && m === 'GET') {
    if (!me.class_id || !me.id) return json({ marks: [], qs: [], cl: {} });
    const mine = `SELECT g.asg_id FROM gr_ans g JOIN gr_asg a ON a.id = g.asg_id
                   WHERE g.user_id = ? AND g.submitted_at IS NOT NULL AND (a.eval IS NULL OR a.closed_at IS NOT NULL OR (a.due_at IS NOT NULL AND a.due_at < ?))
                   ORDER BY g.submitted_at DESC LIMIT 120`;
    const t = now();
    const [ans, qs] = await env.DB.batch([
      env.DB.prepare(
        `SELECT g.asg_id, g.user_id, g.marks, g.submitted_at,
                CASE WHEN g.flags IS NOT NULL AND json_valid(g.flags) THEN json_object('s', json(json_extract(g.flags, '$.s'))) END AS flags
           FROM gr_ans g WHERE g.user_id = ? AND g.asg_id IN (${mine})`,
      ).bind(me.id, me.id, t),
      env.DB.prepare(savedConceptQuery(mine)).bind(me.id, t),
    ]);
    return json({ marks: ans.results, ...await savedConceptData(env, qs.results) });
  }
  if (path === '/api/student/gr' && m === 'GET') {
    if (!me.class_id) return json({ list: [] });
    const limit = 60;
    const page = homeworkPages(env.DB, `SELECT id, set_id, class_id, title, qids, mode, due_at, created_at, closed_at,
      only_ids, schools, per_q, master, parent_id, round, eval FROM gr_asg a WHERE class_id = ? AND a.hidden_at IS NULL AND (
        (mode = 'app' AND ${possibleRecipient('a')}) OR EXISTS (SELECT 1 FROM gr_ans g WHERE g.asg_id = a.id AND g.user_id = ?)
      )`, [me.class_id, me.id || 0, me.id || 0]);
    const [first, mine, who] = await env.DB.batch([
      page(limit),
      env.DB.prepare('SELECT g.asg_id, g.score, g.total, g.first_score, g.tries, g.submitted_at, g.src FROM gr_ans g JOIN gr_asg a ON a.id = g.asg_id WHERE a.class_id = ? AND g.user_id = ?').bind(me.class_id, me.id || 0),
      env.DB.prepare('SELECT id, school, hw_from FROM users WHERE id = ?').bind(me.id || 0),
    ]);
    const by = new Map(mine.results.map((r) => [r.asg_id, r]));
    const stu = who.results[0] || { id: me.id || 0, school: '' };
    // 내가 받은 앱 문제지와 내 채점 기록이 있는 문제지에서 최근 60개를 골라요.
    const list = await recentAssigned(first, limit, (r) => by.has(r.id) || (r.mode === 'app' && grGets(r, stu)), page);
    return json({
      list: list.map((r) => {
        const a = { ...r, qidList: safeParse(r.qids, []) || [], perObj: perOf(r.per_q) };
        return { ...asgOut(a, me.id ? qidsFor(a, me.id).length : a.qidList.length), me: by.get(r.id) || null };
      }),
    });
  }
  if (!(mm = path.match(/^\/api\/student\/gr\/(\d+)$/))) return null;
  const id = int(mm[1]);
  const asg = readAsg(await env.DB.prepare('SELECT * FROM gr_asg WHERE id = ?').bind(id).first());
  if (me.class_id !== asg.class_id && !(user.role === 'admin' && !me.id)) throw new HttpError(404, '우리 반에 낸 문제지가 아니에요.');
  if (asg.hidden_at && !(user.role === 'admin' && !me.id)) throw new HttpError(404, '선생님이 숙제 목록에서 뺀 문제지예요.');
  const loadAnswer = () => env.DB.prepare('SELECT answers, marks, score, total, first_score, tries, submitted_at, src, solid, flags FROM gr_ans WHERE asg_id = ? AND user_id = ?').bind(id, me.id).first();
  let mine = me.id ? await loadAnswer() : null;
  if (me.id && !mine && (asg.only_ids || asg.schools)) {
    const s = (await env.DB.prepare('SELECT id, school FROM users WHERE id = ?').bind(me.id).first()) || { id: me.id, school: '' };
    if (!grGets(asg, s)) throw new HttpError(404, '나에게 낸 문제지가 아니에요.');
  }
  // 학생마다 다른 문항이면 이 학생 것만 (선생님이 학생 없이 미리 보면 모두)
  const mineQ = me.id ? qidsFor(asg, me.id) : asg.qidList;
  const qs = mineQ.map((q) => {
    const x = asg.snapObj[q] || {};
    const choiceN = availableChoiceCount(x);
    return { qid: q, img: x.img || '', w: x.w || 0, h: x.h || 0, parts: x.parts || [['', 'other']], inst: x.inst || '', txt: x.txt || '', cs: Array.isArray(x.cs) ? x.cs.slice(0, 6) : [], ...(choiceN ? { choice_n: choiceN } : {}) };
  });
  // 평가(0028): 정답과 근거는 평가가 끝난 뒤(선생님이 마감했거나 마감일이 지난 뒤)에 보여요. 한 번만 풀어요
  const evalOpen = !!asg.eval && !(asg.closed_at || (asg.due_at && asg.due_at < now()));
  if (m === 'GET') {
    const done = !!(mine && mine.submitted_at);
    return json({
      asg: asgOut(asg, mineQ.length),
      hide: evalOpen,
      qs,
      // 개념 이름 (오답 노트를 개념별로 묶어요). 선생님 화면이 이름표를 올리기 전이면 비어 있어요
      cl: await conceptLabels(env, qs.flatMap((x) => x.cs)),
      // 평가가 끝나기 전에는 문항마다 맞았는지도 보내지 않아요 (점수만)
      me: mine ? { answers: (safeParse(mine.answers, {}) || {}).a || {}, marks: evalOpen && user.role !== 'admin' ? {} : safeParse(mine.marks, {}), score: mine.score, total: mine.total, first_score: mine.first_score, tries: mine.tries, submitted_at: mine.submitted_at, src: mine.src } : null,
      keys: (done && !evalOpen) || user.role === 'admin' ? keysOut(asg, mineQ) : null,
      // 딴 짓 경고(11/11): 앱에서 푸는 문제지를 푸는 동안 (선생님 미리보기는 빼요)
      focus: asg.mode === 'app' && !asg.closed_at && user.role !== 'admin' ? !!(await getSettings(env)).focus_guard : false,
    });
  }
  if (m === 'POST') {
    if (asg.mode !== 'app') throw new HttpError(400, '이 문제지는 종이로 풀어요. 선생님이 채점해 주세요.');
    if (asg.closed_at && user.role !== 'admin') throw new HttpError(400, '선생님이 마감한 문제지예요.');
    if (asg.eval && mine && mine.submitted_at && user.role !== 'admin') throw new HttpError(409, '평가는 한 번만 풀 수 있어요.', 'once');
    const b = await readJson(request);
    const a = {};
    for (const q of mineQ) if (b.answers && Array.isArray(b.answers[q])) a[q] = b.answers[q].slice(0, 30).map((x) => str(x, 600));
    const ans = { a, t: {}, tm: cleanTm(b.tm, mineQ) }; // 다시 내면 선생님이 매긴 점수는 지워요 (새 답이니까요). tm: 문항마다 푼 시간(초)
    const g = gradeFull(asg, ans, mineQ);
    // 숙달 숙제(0027)는 처음 낸 점수로만 숙달을 봐요. 낸 뒤에는 정답과 근거가 보여서, 같은 문제지를 다시 푼 것은 연습이에요 (11/11:
    // 예전에는 다시 푼 점수가 기록을 덮어써서, 정답을 보고 다시 풀면 숙달로 찍혔어요). 연습은 채점만 해 주고 푼 횟수만 올려요
    const preserveFirst = !!(asg.master || asg.eval);
    let practice = !!(asg.master && mine && mine.submitted_at);
    if (me.id && !me.preview && !practice) {
      const written = await env.DB.prepare(
        `INSERT INTO gr_ans (asg_id, user_id, answers, marks, score, total, first_score, src, tries, submitted_at, updated_at, solid, secs, flags)
          SELECT ?, ?, ?, ?, ?, ?, ?, 'app', 1, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM gr_asg WHERE id = ? AND hidden_at IS NULL)
          ON CONFLICT(asg_id, user_id) DO UPDATE SET answers = excluded.answers, marks = excluded.marks, score = excluded.score, total = excluded.total,
            first_score = COALESCE(gr_ans.first_score, excluded.first_score), src = 'app', tries = gr_ans.tries + 1, submitted_at = excluded.submitted_at, updated_at = excluded.updated_at,
            solid = excluded.solid, secs = excluded.secs, flags = excluded.flags
          WHERE NOT ? OR gr_ans.submitted_at IS NULL`,
      )
        .bind(id, me.id, JSON.stringify(ans), JSON.stringify(g.marks), g.score, g.total, g.score, now(), now(), g.solid, g.secs || null, flagsText(g), id, preserveFirst ? 1 : 0)
        .run();
      if (!written.meta.changes) {
        mine = preserveFirst ? await loadAnswer() : null;
        if (!mine?.submitted_at) throw new HttpError(404, '문제지를 찾을 수 없어요.');
        // 이미 낸 평가의 답안 보호는 동시 제출에도 적용해요.
        if (asg.eval) throw new HttpError(409, '평가는 한 번만 풀 수 있어요.', 'once');
        practice = true;
      }
    }
    if (me.id && !me.preview && practice) {
      const written = await env.DB.prepare('UPDATE gr_ans SET tries = tries + 1, updated_at = ? WHERE asg_id = ? AND user_id = ?').bind(now(), id, me.id).run();
      if (!written.meta.changes) throw new HttpError(404, '문제지를 찾을 수 없어요.');
    }
    // 숙달될 때까지 다시: 기준 아래면 다음 회차 문제지를 이 학생에게 저절로 (미리 보기는 만들지 않아요)
    const mastery = me.id && !me.preview ? await masteryNext(env, asg, me.id, practice ? { score: mine.score, total: mine.total, solid: mine.solid, flags: mine.flags ? safeParse(mine.flags, null) : null, marks: safeParse(mine.marks, {}) } : g) : null;
    // 학생에게는 찍기 구분 내용을 보내지 않아요 (점수와 채점만). 평가는 끝날 때까지 정답도 보내지 않아요
    return json({ ok: true, marks: evalOpen && !me.preview ? {} : g.marks, score: g.score, total: g.total, keys: evalOpen && !me.preview ? null : keysOut(asg, mineQ), hide: evalOpen && !me.preview, preview: !!me.preview, practice, mastery });
  }
  return null;
}
