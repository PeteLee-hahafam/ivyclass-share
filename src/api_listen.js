// 아이비 리스닝: 듣기 평가 (고등 모의고사 듣기, 중등 시도 듣기평가, 초등 듣기, 지문 듣기)
// - 선생님: 듣기 자료실(만들기, 음원과 문제지 올리기, 정답 고치기, 엔진에게 문항 나누기 맡기기), 반에 내기, 반 결과, 녹음 확인 결과
// - 학생: 듣기 탭(낸 듣기와 자료실), 바로 풀고 바로 채점, 대본, 받아쓰기, 따라읽기와 쉐도잉 녹음
// - 엔진: listen_build(음원 받아 적어 문항과 대본 시간 맞추기, 문제지에서 정답과 발문 읽기, 문제지 그림 만들기),
//         listen_tts(새로 만든 듣기와 지문 듣기 음원 만들기), listen_check(학생 녹음 듣고 제대로 읽었는지 확인)
//         listen_fetch(EBS 음원 주소를 엔진이 받아 올리기, 1.11.1 엔진부터. 다 올리면 listen_build 를 줄 세워요)
// 파일은 서명 주소(/media/lf/...)로만 내보내요. 로그인 확인 없이 열리지만 12시간 뒤 막혀요
import { HttpError, json, readJson, str, int, now, safeParse, getSettings, logoUrl, sha256Hex, hmacHex, linkSecret, safeEqual, schoolKey, cleanSchools, tooOld } from './util.js';
import { serveObject } from './media.js';
import { cdnUrl } from './cdn.js';
import { normText, sentsOf, hwCount, pickedOf, snapLine, keyText, keyOk, hwReport } from '../public/assets/listen/common.js';

export const LEVELS = ['elem', 'mid', 'high'];
export const KINDS = ['hak', 'mo', 'csat', 'sido', 'made', 'passage', 'ebs'];
const MAX_QS = 40;
const MAX_LINES = 120; // 문항 하나의 대본 줄 (지문 듣기는 문장마다 한 줄)
const MAX_FILE = 95 * 1024 * 1024;
const MAX_REC = 6 * 1024 * 1024;
const REC_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/aac'];
const inList = (n) => Array.from({ length: n }, () => '?').join(',');
const num = (x, d = 0) => (Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : d);

// ---------------------------------------------------------------- 서명 주소 (음원, 문제지, 그림)
export async function signFile(env, key, ttl = 12 * 3600) {
  if (!key) return null;
  const e = now() + ttl;
  const s = (await hmacHex(await linkSecret(env), `lf:${key}:${e}`)).slice(0, 40);
  return `/media/lf/${key.split('/').map(encodeURIComponent).join('/')}?e=${e}&s=${s}`;
}

export async function serveListenFile(request, env, path, url) {
  const key = decodeURIComponent(path.slice('/media/lf/'.length));
  if (!/^listen\/\d+\/[a-z0-9._-]+$/i.test(key)) throw new HttpError(404, '없는 파일이에요.');
  const e = int(url.searchParams.get('e'));
  const s = url.searchParams.get('s') || '';
  if (!e || e < now()) throw new HttpError(403, '주소가 오래됐어요. 화면을 새로 고쳐 주세요.', 'expired');
  const want = (await hmacHex(await linkSecret(env), `lf:${key}:${e}`)).slice(0, 40);
  if (!safeEqual(s, want)) throw new HttpError(403, '열 수 없는 주소예요.');
  const name = url.searchParams.get('n');
  return serveObject(request, env, key, { cache: 'private, max-age=3600', filename: name || undefined, download: url.searchParams.get('dl') === '1' });
}

// ---------------------------------------------------------------- 문항 자료 정리
const cleanAns = (a) => {
  if (Array.isArray(a)) {
    const xs = a.map((x) => int(x)).filter((x) => x >= 1 && x <= 6);
    return xs.length ? [...new Set(xs)] : null;
  }
  if (typeof a === 'number' || /^\d$/.test(String(a || ''))) {
    const n = int(a);
    return n >= 1 && n <= 6 ? n : null;
  }
  const s = str(a, 200).trim();
  return s || null;
};
const cleanLine = (l) => {
  if (!l || typeof l !== 'object') return null;
  const en = str(l.en, 1200).trim();
  if (!en) return null;
  const o = { en };
  const sp = str(l.sp, 20).trim();
  if (sp) o.sp = sp;
  const ko = str(l.ko, 1200).trim();
  if (ko) o.ko = ko;
  if (Array.isArray(l.t) && l.t.length === 2 && Number.isFinite(Number(l.t[0])) && Number(l.t[1]) > Number(l.t[0])) o.t = [num(l.t[0]), num(l.t[1])];
  const ss = cleanSents(l.s, en);
  if (ss) o.s = ss;
  return o;
};
// 문장 (#843 데이터 계약): [{a, b, t, v}] 글자 범위가 앞에서부터 겹치지 않고 en 안에 있어야 해요. 하나라도 어긋나면 그 줄의 문장을 통째로 버려요
// (브라우저가 따로 나누면 약어·인용부호에서 번호가 어긋나서, 엔진이 나눈 범위만 써요). v: 1 은 검증된 시간이라 숙제에 쓸 수 있어요
const isInt = (x) => Number.isInteger(Number(x)) && x !== null && x !== '' && typeof x !== 'boolean';
function cleanSents(s, en) {
  if (!Array.isArray(s) || !s.length || s.length > 40) return null;
  const out = [];
  let end = 0;
  for (const x of s) {
    if (!x || typeof x !== 'object' || !isInt(x.a) || !isInt(x.b)) return null;
    const a = Number(x.a);
    const b = Number(x.b);
    if (a < end || b <= a || b > en.length || !en.slice(a, b).trim()) return null;
    const o = { a, b };
    if (Array.isArray(x.t) && x.t.length === 2 && Number.isFinite(Number(x.t[0])) && Number(x.t[0]) >= 0 && Number(x.t[1]) > Number(x.t[0])) {
      o.t = [num(x.t[0]), num(x.t[1])];
      if (x.v === 1 || x.v === true) o.v = 1;
    }
    out.push(o);
    end = b;
  }
  // 문장 밖에 남은 글은 효과음 표시([Bell rings])·문장부호·공백만이어야 해요. 낱말이 빠지면 화면이 문장만 그려서 그 글을 못 받아써요
  let rest = '';
  let at = 0;
  for (const o of out) {
    rest += en.slice(at, o.a);
    at = o.b;
  }
  rest += en.slice(at);
  if (/[\p{L}\p{N}]/u.test(rest.replace(/\[[^\]]*\]/g, ''))) return null;
  return out;
}
const SENT_ID = /^(\d{1,3})\.(\d{1,2})$/;
function cleanQ(q, i) {
  const o = { no: int(q && q.no, i + 1) || i + 1 };
  if (!q || typeof q !== 'object') return o;
  if (Array.isArray(q.seg) && q.seg.length === 2 && Number(q.seg[1]) > Number(q.seg[0])) o.seg = [num(q.seg[0]), num(q.seg[1])];
  const ask = str(q.ask, 800).trim();
  if (ask) o.ask = ask;
  if (Array.isArray(q.choices) && q.choices.some((c) => str(c, 10).trim())) o.choices = q.choices.slice(0, 6).map((c) => str(c, 500).trim());
  // 그림 보기: 글 대신 그림(이모지나 올린 그림 파일 이름). 'pic' 은 문항 위 그림 한 장
  if (Array.isArray(q.pics) && q.pics.some(Boolean)) o.pics = q.pics.slice(0, 6).map((c) => str(c, 120).trim());
  const pic = str(q.pic, 120).trim();
  if (pic) o.pic = pic;
  const ans = cleanAns(q.ans);
  if (ans !== null) o.ans = ans;
  const pts = int(q.pts);
  if (pts && pts > 0 && pts <= 10) o.pts = pts;
  if (Array.isArray(q.script)) {
    const lines = q.script.map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    if (lines.length) o.script = lines;
  }
  const page = int(q.page);
  if (page && page > 0 && page < 40) o.page = page;
  if (Array.isArray(q.box) && q.box.length === 4) o.box = q.box.map((x) => Math.max(0, Math.min(1, num(x))));
  // 정답 근거 문장 (#843): 문항마다 '줄.문장' 목록. kc 는 선생님이 확인했다는 표시. from: 대본을 나눠 쓰는 문항(16·17번)이 대본을 가진 문항 번호
  if (Array.isArray(q.k)) {
    const k = [...new Set(q.k.map(String).filter((x) => SENT_ID.test(x)))].slice(0, 12);
    if (k.length) o.k = k;
  }
  if (o.k && (q.kc === 1 || q.kc === true)) o.kc = 1;
  const from = int(q.from);
  if (from && from > 0 && from < 1000) o.from = from;
  if (Array.isArray(q.lock)) o.lock = q.lock.filter((x) => ['seg', 'ask', 'choices', 'ans', 'script', 'pics', 'k', 'kc'].includes(x));
  return o;
}
// 대본을 가진 문항 (자기 대본, 없으면 from 으로 이어진 문항). 없으면 -1
export function ownerOf(d, i) {
  const q = d.qs[i];
  if (!q) return -1;
  if (q.script && q.script.length) return i;
  if (!q.from) return -1;
  const o = d.qs.findIndex((x) => x.no === q.from);
  return o >= 0 && o !== i && d.qs[o].script && d.qs[o].script.length ? o : -1;
}
// 이어진 문항과 근거 문장이 실제 대본을 가리키는지 확인해요 (없는 문장을 가리키면 빼요)
function linkQs(d) {
  d.qs.forEach((q, i) => {
    if (q.from !== undefined && (q.script || ownerOf(d, i) < 0)) delete q.from;
    if (!q.k) return;
    const o = ownerOf(d, i);
    const sc = o >= 0 ? d.qs[o].script : null;
    q.k = q.k.filter((id) => {
      const m = SENT_ID.exec(id);
      const l = sc && sc[+m[1]];
      return !!(l && l.s && l.s[+m[2]]);
    });
    if (!q.k.length) {
      delete q.k;
      delete q.kc;
    }
  });
  return d;
}
export function cleanData(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const qs = (Array.isArray(d.qs) ? d.qs : []).slice(0, MAX_QS).map(cleanQ);
  const out = linkQs({ v: 1, qs });
  if (Array.isArray(d.pages)) out.pages = d.pages.filter((p) => /^[a-z0-9._-]+$/i.test(String(p))).slice(0, 30);
  if (d.files && typeof d.files === 'object') {
    out.files = {};
    for (const [k, v] of Object.entries(d.files).slice(0, 60)) if (/^[a-z0-9._-]+$/i.test(k) && /^listen\/\d+\/[a-z0-9._-]+$/i.test(String(v))) out.files[k] = String(v);
  }
  const note = str(d.note, 1000).trim();
  if (note) out.note = note;
  // 지문 듣기: 어느 강의에서 왔는지 (같은 강의로 두 번 만들지 않게)
  if (int(d.lecture_id)) out.lecture_id = int(d.lecture_id);
  if (d.build && typeof d.build === 'object') out.build = { at: int(d.build.at, 0), msg: str(d.build.msg, 300), model: str(d.build.model, 60) };
  if (d.voices && typeof d.voices === 'object') out.voices = Object.fromEntries(Object.entries(d.voices).slice(0, 8).map(([k, v]) => [str(k, 20), str(v, 80)]));
  // EBS 음원 주소 (엔진이 받아 올려요, listen_fetch)
  if (d.src && typeof d.src.audio === 'string' && /^https:\/\/([a-z0-9-]+\.)*ebsi?\.co\.kr\/\S+\.mp3$/i.test(d.src.audio)) out.src = { audio: str(d.src.audio, 400) };
  return out;
}
const readData = (t) => cleanData(safeParse(t && t.data, {}) || {});
const dataRevision = async (raw) => (await sha256Hex(raw)).slice(0, 16);
const staleEdit = async (t) => json({
  error: '다른 화면에서 듣기 자료를 바꿨어요. 내가 고친 내용과 비교해 주세요.',
  code: 'stale',
  details: { data: readData(t), rev: await dataRevision(t.data) },
}, 409);
const linesOf = (d) => d.qs.reduce((t, q) => t + (q.script ? q.script.length : 0), 0);
const isQuiz = (d) => d.qs.some((q) => q.ans !== undefined);
// 풀 수 있는 상태: 문항이 있고 모든 문항에 정답이 있거나(평가), 대본만 있는 지문 듣기
export function readiness(t, d) {
  if (!t.audio_key) return { ok: false, why: '음원이 아직 없어요' };
  if (!d.qs.length) return { ok: false, why: '문항이 아직 없어요' };
  if (t.kind === 'passage') return linesOf(d) ? { ok: true } : { ok: false, why: '대본이 아직 없어요' };
  const miss = d.qs.filter((q) => q.ans === undefined).map((q) => q.no);
  if (miss.length) return { ok: false, why: `정답이 없는 문항: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ' 등' : ''}` };
  return { ok: true };
}

// 채점: 맞음 1, 틀림 0, 안 고름 null. 정답이 여러 개(복수 정답)면 그 가운데 하나면 맞아요
function gradeOne(q, a) {
  if (a === null || a === undefined || a === '') return null;
  if (q.ans === undefined) return null;
  if (Array.isArray(q.ans)) return q.ans.includes(int(a)) ? 1 : 0;
  if (typeof q.ans === 'number') return int(a) === q.ans ? 1 : 0;
  const okList = String(q.ans).split('|').map(normText).filter(Boolean);
  return okList.includes(normText(a)) ? 1 : 0;
}
export function gradeListen(d, answers) {
  const list = Array.isArray(answers) ? answers : [];
  const ans = d.qs.map((q, i) => {
    const a = list[i];
    if (a === null || a === undefined || a === '') return null;
    return typeof q.ans === 'string' ? str(a, 200) : int(a);
  });
  const results = d.qs.map((q, i) => gradeOne(q, ans[i]));
  const score = d.qs.reduce((t, q, i) => t + (results[i] === 1 ? q.pts || 1 : 0), 0);
  const total = d.qs.reduce((t, q) => t + (q.pts || 1), 0);
  return { answers: ans, results, score, total };
}

const ATTEMPT_COLS = 'id, try_no, answers, results, score, total, created_at';
const attemptOut = (a) => ({ id: a.id, try_no: a.try_no, score: a.score, total: a.total, created_at: a.created_at, answers: safeParse(a.answers, []), results: safeParse(a.results, []) });

// 학생에게 보내는 문항: 낸 적이 있으면 정답과 대본까지, 아니면 문제만
function publicQs(d, reveal) {
  return d.qs.map((q) => {
    const o = { no: q.no };
    for (const k of ['seg', 'ask', 'choices', 'pics', 'pic', 'pts', 'page', 'box', 'from']) if (q[k] !== undefined) o[k] = q[k];
    o.kind = q.choices || q.pics || typeof q.ans === 'number' || Array.isArray(q.ans) ? 'mc' : q.ans !== undefined ? 'sa' : 'none';
    if (reveal) {
      if (q.ans !== undefined) o.ans = q.ans;
      if (q.script) o.script = q.script;
      if (q.k) o.k = q.k;
    }
    return o;
  });
}
async function filesOut(env, t, d, reveal) {
  // 음원은 서울 CDN 을 켜 두었으면 CDN 주소로 주고, CDN 이 안 될 때 쓸 사이트 주소(audio_alt)도 같이 줘요 (cdn.js)
  const cdn = await cdnUrl(env, await getSettings(env), t.audio_key);
  const site = await signFile(env, t.audio_key);
  const out = { audio: cdn || site, ...(cdn ? { audio_alt: site } : {}), paper: t.paper_key ? await signFile(env, t.paper_key) : null, pages: [], files: {} };
  for (const p of d.pages || []) out.pages.push(await signFile(env, `listen/${t.id}/${p}`));
  // 정답 공개 전에는 문항이나 보기에 쓰인 그림만 서명해요. 예전 문항도 저장된 그림 이름으로 찾아요.
  const pictures = reveal ? null : new Set(d.qs.flatMap((q) => [q.pic, ...(q.pics || [])]));
  for (const [name, key] of Object.entries(d.files || {})) {
    if (pictures && (!pictures.has(name) || /^(answer|script)$/i.test(name) || !/\.(png|jpe?g|webp|gif|svg)$/i.test(key))) continue;
    out.files[name] = await signFile(env, key);
  }
  return out;
}
const metaOut = (t) => ({
  id: t.id,
  slug: t.slug,
  level: t.level,
  grade: t.grade,
  year: t.year,
  month: t.month,
  kind: t.kind,
  title: t.title,
  duration: t.duration,
  status: t.status,
  has_audio: !!t.audio_key,
  has_paper: !!t.paper_key,
  n: t.n ?? null,
  lines: t.lines ?? null,
  updated_at: t.updated_at,
});
const META_COLS = `id, slug, level, grade, year, month, kind, title, duration, status, audio_key, paper_key, updated_at, created_at,
  json_array_length(data, '$.qs') AS n,
  (SELECT COALESCE(SUM(json_array_length(j.value, '$.script')), 0) FROM json_each(data, '$.qs') j) AS lines`;

async function testOr404(env, id) {
  const t = await env.DB.prepare('SELECT * FROM listen_tests WHERE id = ?').bind(id).first();
  if (!t) throw new HttpError(404, '듣기 평가를 찾을 수 없어요.');
  return t;
}

// 파일을 붙이거나 바꿀 때 최신 문항 자료에 그 파일만 반영해요.
async function updateListenData(env, t, edit) {
  for (let n = 0; n < 4; n++) {
    const next = edit(readData(t));
    if (!next) return null;
    const saved = await env.DB.prepare('UPDATE listen_tests SET data = ?, updated_at = ? WHERE id = ? AND data IS ?')
      .bind(JSON.stringify(next.data), now(), t.id, t.data).run();
    if (saved.meta.changes) return next.previous;
    t = await testOr404(env, t.id);
  }
  throw new HttpError(409, '다른 화면에서 듣기 자료를 고치는 중이에요. 한 번 더 시도해 주세요.', 'listen_busy');
}

function keepListenLocks(incoming, previous) {
  return incoming.map((q, i) => {
    const was = previous.find((x) => x.no === q.no) || previous[i];
    if (!was?.lock?.length) return q;
    const next = { ...q, lock: was.lock };
    for (const field of was.lock) {
      if (Object.hasOwn(was, field)) next[field] = was[field];
      else delete next[field];
    }
    return next;
  });
}

// 듣기 숙제를 이 학생이 받았는지 (only_ids 나 schools 가 없으면 반 전체)
// from: 새로 등록한 학생이 숙제를 받기 시작한 때 (0039 users.hw_from). 그보다 먼저 낸 듣기는 선생님이 그 학생을 골라서 냈을 때만 받아요
const idsOfJson = (v) => {
  const x = v ? safeParse(v, null) : null;
  return Array.isArray(x) ? x.map((n) => int(n)).filter(Boolean) : null;
};
const keysOfJson = (v) => {
  const x = v ? safeParse(v, null) : null;
  return Array.isArray(x) && x.length ? x.map(String) : null;
};
export function listenGets(g, uid, schoolK = '', from = 0) {
  const only = idsOfJson(g.only_ids);
  if (only && only.includes(uid)) return true;
  if (tooOld(from, g.created_at)) return false;
  const sch = keysOfJson(g.schools);
  if (!only && !sch) return true;
  return !!(sch && schoolK && sch.includes(schoolK));
}

// 숙달 숙제(반에 낼 때 정한 기준 master %, 0027): 처음 세 번 안에 기준을 넘으면 숙달이에요. 그때까지는 정답과 대본을 가리고 틀린 번호만 알려 줘요
// (11/11: 예전에는 한 번 내면 정답과 대본이 보여서, 같은 문제를 다시 풀 때 답만 외워도 숙달로 찍혔어요). 세 번 풀고도 기준 아래면 정답과 대본을 열고
// 선생님 화면에 '세 번 풀었지만 기준 아래'로 보여요. att: [{try_no, score, total}]
export const LISTEN_TRIES = 3;
// 틀린 문항 받아쓰기 숙제 (0038): 처음 낸 답안에서 틀린 문항의 대본 줄 열쇠 ['문항 차례-줄 차례']. 학생 화면의 '틀린 문항만'과 같은 기준이에요
export const DICT_PASS = 0.8;
export function wrongKeys(d, results) {
  const out = [];
  d.qs.forEach((q, i) => {
    if ((results || [])[i] !== 1 && q.script && q.script.length) q.script.forEach((_, k) => out.push(`${i}-${k}`));
  });
  return out;
}
// 틀린 문항 받아쓰기를 끝냈는지: 틀린 문항에 대본이 없으면(0줄) 바로 끝, 아니면 pass 비율 넘게
// pass: listen_dict.wpass (0052). 문장 숙제(hw)는 1(해야 할 것을 다), 예전 행(NULL)은 80%
export const dictHwDone = (wdone, wtotal, wpass) => wtotal !== null && wtotal !== undefined && (wtotal === 0 || (wdone || 0) / wtotal >= (wpass || DICT_PASS));

// 받아쓰기 숙제 정하기 (#843, 원장님 12/4 '틀린 것을 잘 알게, 리스닝 실력이 늘게'): 틀린 문항마다
//   ① 근거 문장(q.k)이 있고 모두 검증된 시간이면 → 그 근거 문장 (m 'k')
//   ② 검증된 문장 시간은 있는데 근거가 없으면 → 학생이 그 문항에서 고른 문장 2개 (m 'pick', 문장이 적으면 전부)
//   ③ 검증된 문장 시간이 없으면 → 지금처럼 그 문항 대본 줄 (m 'line', 모두 모아 80%)
// 대본을 나눠 쓰는 문항(from)은 대본을 가진 문항의 대본으로 해요. 두 문항이 다 틀리면 근거는 문항마다 따로예요
export function planHw(d, results) {
  const units = [];
  const snap = {}; // 숙제에 쓰는 대본 줄을 그때 모습(글·재생 구간·문장)으로 찍어 둬요
  d.qs.forEach((q, i) => {
    if ((results || [])[i] === 1) return;
    const o = ownerOf(d, i);
    if (o < 0) return;
    const sc = d.qs[o].script;
    sc.forEach((l, li) => (snap[`${o}-${li}`] = snapLine(l)));
    const ver = [];
    sc.forEach((l, li) => (sentsOf(l) || []).forEach((x) => x.v && ver.push(`${o}-${li}-${x.j}`)));
    // 근거 문장은 선생님이 확인한 것(kc)만 바로 써요. 확인 전이면 학생이 고르는 쪽으로 (GPT 검토 #844)
    const kk = q.kc ? (q.k || []).map((id) => `${o}-${id.replace('.', '-')}`) : [];
    const no = q.no;
    if (kk.length && kk.every((k) => ver.includes(k))) units.push({ q: i, no, m: 'k', keys: kk, need: kk.length });
    else if (ver.length) units.push({ q: i, no, m: 'pick', cand: ver, need: Math.min(2, ver.length) });
    else units.push({ q: i, no, m: 'line', keys: sc.map((_, li) => `${o}-${li}`) });
  });
  return { units, snap };
}
// 부모님 보고서 (#843): 받아쓰기 숙제를 문항마다 줄여요. 셈은 풀이 화면·서버와 같은 hwReport(common.js)
export const dictHwReport = (hwJson, linesJson, picksJson) => hwReport(safeParse(hwJson, null), safeParse(linesJson, {}) || {}, safeParse(picksJson, {}) || {}, DICT_PASS);
// 학생에게 보내는 숙제: 정답과 대본을 가리는 동안(숙달 숙제 처음 세 번)은 어느 문장이 근거인지 보내지 않아요
const hwOut = (h, locked) => (locked || !h.units ? { done: h.done, total: h.total, pass: h.pass } : h);
const legacyRow = (cur) => !!cur && cur.wtotal !== null && cur.wtotal !== undefined && !(safeParse(cur.data, {}) || {}).hw;
// 이 학생의 받아쓰기 숙제 상태. 처음 낸 답안으로 정한 숙제(hw)를 그때의 시험 판(rev)과 함께 고정해 둬요(write 일 때만).
// 그래야 엔진이 나중에 문장 시간을 바꿔도 하던 숙제의 기준이 바뀌지 않아요. 예전에 세어 둔 행(hw 없이 wtotal 만 있는 행)은 예전 방식 그대로 마쳐요
async function hwState(env, t, d, uid, firstResults, write) {
  for (let n = 0; n < 5; n++) {
    const cur = uid ? await env.DB.prepare('SELECT data, done, wdone, wtotal, wpass FROM listen_dict WHERE test_id = ? AND user_id = ?').bind(t.id, uid).first() : null;
    const data = safeParse(cur && cur.data, {}) || {};
    const lines = data.lines || {};
    if (legacyRow(cur)) {
      const wk = wrongKeys(d, firstResults);
      const c = { done: wk.filter((k) => lines[k] && lines[k].ok).length, total: wk.length };
      if (write && (cur.wdone !== c.done || cur.wtotal !== c.total)) await env.DB.prepare('UPDATE listen_dict SET wdone = ?, wtotal = ? WHERE test_id = ? AND user_id = ?').bind(c.done, c.total, t.id, uid).run();
      return { ...c, pass: DICT_PASS };
    }
    const hw = data.hw || { rev: await dataRevision(t.data), at: now(), ...planHw(d, firstResults) };
    const c = hwCount(hw, lines, data.picks, d.qs, DICT_PASS);
    const out = { ...c, pass: 1, units: hw.units, snap: hw.snap || {}, picks: data.picks || {} };
    if (!write || (data.hw && cur.wdone === c.done && cur.wtotal === c.total && cur.wpass === 1)) return out;
    const next = JSON.stringify({ ...data, lines, hw });
    // 받아쓰기를 아직 안 한 학생은 빈 행을 만들어요 (updated_at 0: 학습 보고서의 받아쓰기 기록에 섞이지 않게)
    const r = await env.DB.prepare(
      `INSERT INTO listen_dict (test_id, user_id, data, done, total, updated_at, wdone, wtotal, wpass) VALUES (?, ?, ?, 0, ?, 0, ?, ?, 1)
       ON CONFLICT(test_id, user_id) DO UPDATE SET data = excluded.data, wdone = excluded.wdone, wtotal = excluded.wtotal, wpass = 1 WHERE listen_dict.data IS ?`,
    )
      .bind(t.id, uid, next, linesOf(d), c.done, c.total, cur ? cur.data : null)
      .run();
    if (r.meta.changes) return out;
  }
  throw new HttpError(409, '받아쓰기 숙제를 정하지 못했어요. 화면을 새로 열어 주세요.', 'dict_busy');
}
export function listenMaster(att, master) {
  if (!master) return { master: null, mastered: false, locked: false, stuck: false };
  const mastered = att.some((a) => a.try_no <= LISTEN_TRIES && (!a.total || (a.score / a.total) * 100 >= master));
  return { master, mastered, locked: !mastered && att.length > 0 && att.length < LISTEN_TRIES, stuck: !mastered && att.length >= LISTEN_TRIES };
}

async function previewTarget(env, user, url) {
  if (user.role !== 'admin') return user;
  const uid = int(url.searchParams.get('as'));
  if (!uid) return { id: 0, class_id: null, role: 'admin', preview: true };
  const u = await env.DB.prepare("SELECT id, name, class_id, role, hw_from FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
  if (!u) throw new HttpError(404, '학생을 찾을 수 없어요.');
  return u;
}

// ---------------------------------------------------------------- 엔진 작업 줄 세우기
async function queueTask(env, kind, payload, at = now()) {
  const r = await env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, payload, created_at, updated_at) VALUES (?, NULL, 'queued', ?, ?, ?) RETURNING id")
    .bind(kind, JSON.stringify(payload), at, now())
    .first();
  return r ? r.id : null;
}
async function busyTask(env, kind, key, val) {
  return env.DB.prepare(`SELECT id, status FROM tasks WHERE kind = ? AND status IN ('queued','running') AND json_extract(payload, '$.${key}') = ?`).bind(kind, val).first();
}

// 학생 화면에 보이는 듣기 상태 (낸 점수, 받아쓰기, 녹음)
async function myState(env, uid, ids) {
  const out = new Map();
  if (!uid || !ids.length) return out;
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const [att, dict, recs] = await env.DB.batch([
      env.DB.prepare(
        `SELECT test_id, COUNT(*) AS tries, MAX(score) AS best, MAX(CASE WHEN try_no <= ${LISTEN_TRIES} THEN score END) AS best3, MAX(total) AS total, MAX(created_at) AS last_at,
                (SELECT a2.score FROM listen_attempts a2 WHERE a2.test_id = a.test_id AND a2.user_id = a.user_id ORDER BY a2.try_no LIMIT 1) AS first
           FROM listen_attempts a WHERE user_id = ? AND test_id IN (${inList(chunk.length)}) GROUP BY test_id`,
      ).bind(uid, ...chunk),
      env.DB.prepare(`SELECT test_id, done, total, wdone, wtotal, wpass FROM listen_dict WHERE user_id = ? AND test_id IN (${inList(chunk.length)})`).bind(uid, ...chunk),
      env.DB.prepare(`SELECT test_id, status, COUNT(*) AS n FROM listen_recs WHERE user_id = ? AND test_id IN (${inList(chunk.length)}) GROUP BY test_id, status`).bind(uid, ...chunk),
    ]);
    for (const r of att.results) out.set(r.test_id, { tries: r.tries, first: r.first, best: r.best, best3: r.best3, total: r.total, last_at: r.last_at });
    for (const r of dict.results) out.set(r.test_id, { ...(out.get(r.test_id) || {}), dict: { done: r.done, total: r.total, wdone: r.wdone, wtotal: r.wtotal, ...(r.wpass ? { wpass: r.wpass } : {}) } });
    for (const r of recs.results) {
      const o = out.get(r.test_id) || {};
      o.recs = { ...(o.recs || {}), [r.status]: r.n };
      out.set(r.test_id, o);
    }
  }
  return out;
}

// ==================================================================== 학생
export async function handleListenStudent(request, env, path, user) {
  if (!path.startsWith('/api/student/listen')) return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  // ---------------------------------------------------------------- 듣기 탭: 우리 반에 낸 듣기와 자료실
  if (path === '/api/student/listen' && m === 'GET') {
    const t = await previewTarget(env, user, url);
    const { results } = await env.DB.prepare(`SELECT ${META_COLS} FROM listen_tests WHERE status = 'ready' ORDER BY level, grade, year DESC, month DESC, id`).all();
    // 고른 학생이나 학교에만 낸 듣기는 받은 학생에게만 (11/11)
    const all = t.class_id ? (await env.DB.prepare('SELECT test_id, due_at, created_at, only_ids, schools, note, master, dict FROM listen_classes WHERE class_id = ? ORDER BY created_at DESC').bind(t.class_id).all()).results : [];
    const sch = all.some((g) => g.schools) && t.id ? schoolKey(((await env.DB.prepare('SELECT school FROM users WHERE id = ?').bind(t.id).first()) || {}).school) : '';
    const st = await myState(env, t.id, results.map((r) => r.id));
    // 새로 등록한 학생은 등록하기 전에 낸 듣기를 받지 않아요 (이미 풀기 시작한 듣기는 그대로)
    const given = all.filter((g) => listenGets(g, t.id, sch, st.has(g.test_id) ? 0 : t.hw_from));
    const byId = new Map(results.map((r) => [r.id, r]));
    return json({
      assigned: given.filter((g) => byId.has(g.test_id)).map((g) => ({ ...metaOut(byId.get(g.test_id)), due_at: g.due_at, given_at: g.created_at, note: g.note || '', master: g.master || null, dict: g.dict ? 1 : 0, me: st.get(g.test_id) || null })),
      library: results.map((r) => ({ ...metaOut(r), me: st.get(r.id) || null })),
      student: t.id ? { grade: null } : null,
    });
  }

  if (!(mm = path.match(/^\/api\/student\/listen\/(\d+)(?:\/(submit|dict|rec|recs))?$/))) return null;
  const id = int(mm[1]);
  const act = mm[2] || '';
  const target = await previewTarget(env, user, url);
  const t = await testOr404(env, id);
  if (t.status !== 'ready' && user.role !== 'admin') throw new HttpError(404, '이 듣기는 아직 풀 수 없어요.');
  const d = readData(t);
  const preview = user.role === 'admin';

  const attempts = async () =>
    target.id ? (await env.DB.prepare(`SELECT ${ATTEMPT_COLS} FROM listen_attempts WHERE test_id = ? AND user_id = ? ORDER BY try_no`).bind(id, target.id).all()).results : [];
  const recRows = async () => (target.id ? (await env.DB.prepare('SELECT * FROM listen_recs WHERE test_id = ? AND user_id = ?').bind(id, target.id).all()).results : []);
  const recOut = (r) => ({ qno: r.qno, mode: r.mode, status: r.status, lines: (safeParse(r.lines, []) || []).map(({ key, ...x }) => x), checked_at: r.checked_at, updated_at: r.updated_at }); // eslint-disable-line no-unused-vars
  // 이 학생이 받은 듣기 숙제 (마감, 숙달 기준). 고른 학생이나 학교에만 낸 듣기는 받은 학생에게만
  const givenFor = async () => {
    const g = target.class_id ? await env.DB.prepare('SELECT due_at, created_at, master, dict, only_ids, schools FROM listen_classes WHERE test_id = ? AND class_id = ?').bind(id, target.class_id).first() : null;
    if (!g) return null;
    const sch = g.schools && target.id ? schoolKey(((await env.DB.prepare('SELECT school FROM users WHERE id = ?').bind(target.id).first()) || {}).school) : '';
    if (listenGets(g, target.id, sch, target.hw_from)) return g;
    // 등록하기 전에 낸 듣기라도 이미 풀기 시작했으면 숙제로 봐요
    return listenGets(g, target.id, sch) && (await attempts()).length ? g : null;
  };

  if (act === '' && m === 'GET') {
    const att = await attempts();
    const given = await givenFor();
    // 틀린 문항 받아쓰기 숙제 (0038, #843): 처음 낸 답안으로 정한 숙제와 한 것. 예전에 푼 학생은 여기서 정해 적어 둬요
    const dictHw = given && given.dict && att.length ? await hwState(env, t, d, target.id, safeParse(att[0].results, []), !preview && target.id === user.id) : null;
    const dict = target.id ? await env.DB.prepare('SELECT data, done, total FROM listen_dict WHERE test_id = ? AND user_id = ?').bind(id, target.id).first() : null;
    const ms = listenMaster(att, given && !preview ? given.master : null);
    const reveal = (att.length > 0 && !ms.locked) || t.kind === 'passage' || preview;
    const s = await getSettings(env);
    return json({
      test: { ...metaOut(t), n: d.qs.length, lines: linesOf(d), quiz: isQuiz(d), due_at: given ? given.due_at : null, master: given ? given.master || null : null, dict: given && given.dict ? 1 : 0 },
      // 틀린 문항 받아쓰기 숙제: { done 한 것, total 해야 할 것, pass 끝내는 기준(비율), units 문항마다 할 것, picks 학생이 고른 문장 }
      dict_hw: dictHw ? hwOut(dictHw, ms.locked) : null,
      // 숙달 숙제에서 기준 아래이고 세 번을 다 안 풀었으면 정답과 대본을 아직 가려요 (locked)
      locked: ms.locked,
      stuck: ms.stuck,
      tries_max: LISTEN_TRIES,
      qs: publicQs(d, reveal),
      files: await filesOut(env, t, d, reveal),
      attempts: att.map(attemptOut),
      dict: dict ? { lines: (safeParse(dict.data, {}) || {}).lines || {}, done: dict.done, total: dict.total } : { lines: {}, done: 0, total: linesOf(d) },
      recs: (await recRows()).map(recOut),
      reveal,
      preview,
      focus: s.focus_guard && !preview,
      academy: { name: s.academy_name },
    });
  }

  // ---------------------------------------------------------------- 내고 채점 (낼 때마다 쌓여요. 처음 낸 점수가 반 결과에 들어가요)
  if (act === 'submit' && m === 'POST') {
    const b = await readJson(request);
    if (int(b.updated_at) && int(b.updated_at) !== t.updated_at) throw new HttpError(409, '선생님이 문제를 바꿨어요. 화면을 새로 고쳐서 다시 풀어 주세요.', 'changed');
    if (!isQuiz(d)) throw new HttpError(400, '이 듣기는 채점할 문항이 없어요.');
    if (b.rid != null && (typeof b.rid !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.rid))) {
      throw new HttpError(400, '제출 번호를 확인할 수 없어요. 화면을 새로 열어 주세요.', 'bad_rid');
    }
    const rid = b.rid?.toLowerCase() ?? null;
    const g = gradeListen(d, b.answers);
    if (preview) return json({ qs: publicQs(d, true), reveal: true, locked: false, attempt: { id: 0, try_no: 1, ...g, created_at: now() }, preview: true });
    const ts = now();
    // 찍기 구분 (0032): 낼 때까지 앱에서 음원을 얼마나 들었는지 (%). 학생 화면이 들은 시간(초)을 보내요. 예전 화면은 안 보내서 NULL
    const dur = Number(t.duration) > 0 ? Number(t.duration) : Number(b.dur) || 0;
    const heard = b.heard === undefined || b.heard === null || !(dur > 0) ? null : Math.max(0, Math.min(100, Math.round(((Number(b.heard) || 0) / dur) * 100)));
    const inserted = await env.DB.prepare(
      `INSERT INTO listen_attempts (test_id, user_id, try_no, answers, results, score, total, created_at, heard, rid)
       VALUES (?, ?, (SELECT COALESCE(MAX(try_no), 0) + 1 FROM listen_attempts WHERE test_id = ? AND user_id = ?), ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(test_id, user_id, rid) WHERE rid IS NOT NULL DO NOTHING
       RETURNING ${ATTEMPT_COLS}`,
    )
      .bind(id, user.id, id, user.id, JSON.stringify(g.answers), JSON.stringify(g.results), g.score, g.total, ts, heard, rid)
      .first();
    // 같은 제출의 응답을 못 받았으면 이미 저장된 답과 점수를 돌려줘요.
    const row = inserted || await env.DB.prepare(`SELECT ${ATTEMPT_COLS} FROM listen_attempts WHERE test_id = ? AND user_id = ? AND rid = ?`).bind(id, user.id, rid).first();
    if (!row) throw new HttpError(409, '채점 결과를 아직 확인하지 못했어요. 한 번 더 눌러 주세요.', 'listen_receipt');
    const attempt = attemptOut(row);
    // 숙달 숙제: 기준 아래이고 세 번을 다 안 풀었으면 정답과 대본은 아직 보내지 않아요 (채점 결과와 틀린 번호만)
    const given = await givenFor();
    const tries = given && given.master ? (await env.DB.prepare('SELECT try_no, score, total FROM listen_attempts WHERE test_id = ? AND user_id = ?').bind(id, user.id).all()).results : [];
    const ms = listenMaster(tries, given ? given.master : null);
    // 틀린 문항 받아쓰기 숙제 (0038): 처음 낼 때 틀린 문항의 대본 줄 수를 적어 둬요 (학생 홈과 선생님 과제 판이 이것으로 남은 숙제를 세요)
    let dictHw = null;
    if (given && given.dict) {
      const firstRes = attempt.try_no === 1 ? attempt.results : safeParse(((await env.DB.prepare('SELECT results FROM listen_attempts WHERE test_id = ? AND user_id = ? ORDER BY try_no LIMIT 1').bind(id, user.id).first()) || {}).results, []);
      dictHw = hwOut(await hwState(env, t, d, user.id, firstRes, true), ms.locked);
    }
    return json({ qs: publicQs(d, !ms.locked), reveal: !ms.locked, locked: ms.locked, stuck: ms.stuck, dict_hw: dictHw, attempt });
  }

  // ---------------------------------------------------------------- 받아쓰기: 줄(문항-줄)이나 문장(문항-줄-문장)마다 쳐 본 것을 모아 둬요 (맞았는지는 서버가 다시 봐요)
  if (act === 'dict' && m === 'PUT') {
    if (preview) return json({ ok: true, preview: true });
    const att = await env.DB.prepare('SELECT results FROM listen_attempts WHERE test_id = ? AND user_id = ? ORDER BY try_no LIMIT 1').bind(id, user.id).first();
    if (!att && t.kind !== 'passage') throw new HttpError(409, '먼저 문제를 풀고 내면 받아쓰기를 할 수 있어요.', 'not_yet');
    const b = await readJson(request);
    const inc = b.lines && typeof b.lines === 'object' ? b.lines : {};
    const given = att ? await givenFor() : null;
    const firstRes = att ? safeParse(att.results, []) : null;
    // 받아쓰기 숙제면 먼저 숙제를 정해 둬요 (아직 안 정했을 때). 숙제 문장은 정할 때의 글로 채점해요
    const hwNow = given && given.dict ? await hwState(env, t, d, user.id, firstRes, true) : null;
    const snap = (hwNow && hwNow.snap) || null;
    const graded = [];
    for (const [k, v] of Object.entries(inc).slice(0, 300)) {
      const mk = /^(\d+)-(\d+)(?:-(\d+))?$/.exec(k);
      if (!mk) continue;
      // 숙제로 찍어 둔 줄이면 그때의 글로, 아니면 지금 대본으로 채점해요
      const target = keyText(k, d.qs, snap);
      if (target === null) continue;
      const typed = str(v && v.t, 1500);
      const ok = normText(typed) === normText(target);
      // p: 이번에 확인하기 전까지 그 줄·문장을 다시 들은 횟수 (부모님 보고서 '다시 듣기 몇 번')
      graded.push({ k, typed, ok, cloze: !!v?.c, plays: Math.max(0, Math.min(50, int(v && v.p, 0) || 0)) });
    }
    const total = linesOf(d);
    // 동시에 저장한 줄이 있으면 최신 답을 다시 읽어 합쳐요. 읽은 뒤 바뀐 기록은 덮어쓰지 않아요.
    for (let attempt = 0; attempt < 5; attempt++) {
      const cur = await env.DB.prepare(
        `SELECT d.data, d.wtotal, d.done, d.total, d.updated_at,
                EXISTS (SELECT 1 FROM listen_dict_days sd WHERE sd.test_id = d.test_id AND sd.user_id = d.user_id) AS has_days
           FROM listen_dict d WHERE d.test_id = ? AND d.user_id = ?`,
      ).bind(id, user.id).first();
      const data = safeParse(cur?.data, {}) || {};
      const lines = { ...(data.lines || {}) };
      const ts = now();
      for (const { k, typed, ok, cloze, plays } of graded) {
        const was = lines[k] || {};
        // 전체 받아쓰기로 맞힌 줄은 나중에 빈칸을 채우거나 틀려도 그대로 둬요.
        const cz = cloze ? !(was.ok && !was.c) : !!was.c && !ok;
        const p = Math.min(999, (was.p || 0) + plays);
        lines[k] = { t: was.ok && !ok ? was.t : typed, ok: ok || !!was.ok, n: Math.min(99, (was.n || 0) + 1), ...(cz ? { c: 1 } : {}), ...(p ? { p } : {}), ...(ok && !was.ok ? { at: ts } : was.at ? { at: was.at } : {}) };
      }
      // 고른 문장 (m 'pick'): 이미 맞힌 문장은 그대로 두고 나머지만 바꿔요
      let picks = data.picks || {};
      if (data.hw && b.picks && typeof b.picks === 'object') {
        picks = { ...picks };
        for (const u of data.hw.units.filter((x) => x.m === 'pick')) {
          const want = b.picks[u.q];
          if (!Array.isArray(want)) continue;
          const kept = pickedOf(u, picks).filter((k) => keyOk(lines, k, d.qs, data.hw.snap));
          picks[u.q] = [...new Set([...kept, ...want.map(String).filter((k) => u.cand.includes(k))])].slice(0, u.need);
        }
      }
      // done: 다 한 줄 (줄 전체를 맞혔거나, 문장으로 나뉜 줄은 문장을 모두 맞힌 줄)
      let done = 0;
      d.qs.forEach((q, qi) => (q.script || []).forEach((l, li) => {
        const ss = sentsOf(l);
        if ((lines[`${qi}-${li}`] || {}).ok || (ss && ss.every((x) => (lines[`${qi}-${li}-${x.j}`] || {}).ok))) done++;
      }));
      let w = null;
      if (data.hw) w = { ...hwCount(data.hw, lines, picks, d.qs, DICT_PASS), pass: 1 };
      else if (legacyRow(cur) && firstRes) {
        const wk = wrongKeys(d, firstRes);
        w = { done: wk.filter((k) => lines[k] && lines[k].ok).length, total: wk.length, pass: DICT_PASS };
      }
      const next = { ...data, lines, ...(Object.keys(picks).length ? { picks } : {}) };
      const write = env.DB.prepare(
        `INSERT INTO listen_dict (test_id, user_id, data, done, total, updated_at, wdone, wtotal, wpass) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(test_id, user_id) DO UPDATE SET data = excluded.data, done = excluded.done, total = excluded.total,
           updated_at = MAX(listen_dict.updated_at, excluded.updated_at), wdone = excluded.wdone, wtotal = excluded.wtotal, wpass = excluded.wpass
         WHERE listen_dict.data = ? RETURNING 1 AS saved`,
      ).bind(id, user.id, JSON.stringify(next), done, total, graded.length ? ts : 0,
        w ? w.done : null, w ? w.total : null, w && data.hw ? 1 : null, cur?.data ?? null);
      const writes = [write];
      if (graded.length || JSON.stringify(picks) !== JSON.stringify(data.picks || {})) {
        const day = kstMidnight(ts);
        const oldAt = !cur?.has_days && cur?.updated_at > 0 && Object.keys(data.lines || {}).length ? cur.updated_at : 0;
        // 기존에 확인할 수 있는 마지막 보고 상태는 한 번 옮겨요. 처음부터 날짜별 활동이 있었던 것으로 만들지 않아요.
        const oldSummary = oldAt ? hwReport(data.hw, data.lines, data.picks, DICT_PASS) : null;
        // 다시 듣기·고쳐 쓰기의 누적 횟수를 날짜별 기록에 복제하지 않아요.
        const summary = hwReport(data.hw, lines, picks, DICT_PASS)?.map(({ plays, fixes, ...u }) => u) || null;
        writes.push(env.DB.prepare(
          `WITH incoming(test_id, user_id, day, checked_at, done, total, summary, legacy) AS (
             SELECT ?, ?, ?, ?, ?, ?, ?, 1
              WHERE ? > 0 AND NOT EXISTS (SELECT 1 FROM listen_dict_days WHERE test_id = ? AND user_id = ?)
             UNION ALL
             SELECT ?, ?, ?, ?, ?, ?, ?, 0
           )
           INSERT INTO listen_dict_days (test_id, user_id, day, checked_at, done, total, summary, legacy)
           SELECT * FROM incoming WHERE changes() = 1 ORDER BY legacy DESC
           ON CONFLICT(test_id, user_id, day) DO UPDATE SET
             checked_at = MAX(listen_dict_days.checked_at, excluded.checked_at),
             done = excluded.done, total = excluded.total, summary = excluded.summary,
             legacy = CASE WHEN excluded.checked_at > 0 AND excluded.legacy = 0 THEN 0 ELSE listen_dict_days.legacy END`,
        ).bind(id, user.id, kstMidnight(oldAt), oldAt, cur?.done || 0, cur?.total || 0, JSON.stringify(oldSummary), oldAt, id, user.id,
          id, user.id, day, graded.length ? ts : 0, done, total, JSON.stringify(summary)));
      }
      const [written] = await env.DB.batch(writes);
      if (written.results.length) {
        const ms = given && given.master ? listenMaster((await env.DB.prepare('SELECT try_no, score, total FROM listen_attempts WHERE test_id = ? AND user_id = ?').bind(id, user.id).all()).results, given.master) : { locked: false };
        return json({
          ok: true,
          done,
          total,
          ...(w ? { dict_hw: hwOut({ ...w, ...(data.hw ? { units: data.hw.units, snap: data.hw.snap || {}, picks } : {}) }, ms.locked) } : {}),
          lines: Object.fromEntries(Object.keys(inc).filter((k) => lines[k]).map((k) => [k, lines[k]])),
        });
      }
    }
    throw new HttpError(409, '받아쓰기 기록을 합치지 못했어요. 확인을 한 번 더 눌러 주세요.', 'dict_busy');
  }

  // ---------------------------------------------------------------- 따라읽기, 쉐도잉 녹음 올리기 (엔진이 듣고 확인하면 파일은 지워요)
  if (act === 'rec' && m === 'POST') {
    if (preview) throw new HttpError(400, '미리보기에서는 녹음을 올리지 않아요.');
    const att = await env.DB.prepare('SELECT 1 FROM listen_attempts WHERE test_id = ? AND user_id = ? LIMIT 1').bind(id, user.id).first();
    if (!att && t.kind !== 'passage') throw new HttpError(409, '먼저 문제를 풀고 내면 따라읽기를 할 수 있어요.', 'not_yet');
    const len = int(request.headers.get('Content-Length'), 0);
    if (len > MAX_REC) throw new HttpError(413, '녹음이 너무 길어요. 문항을 나눠서 올려 주세요.');
    const form = await request.formData();
    const qi = int(form.get('q'), -1);
    const mode = form.get('mode') === 'shadow' ? 'shadow' : 'follow';
    const q = d.qs[qi];
    if (!q || !q.script) throw new HttpError(400, '대본이 있는 문항을 골라 주세요.');
    const clips = [];
    for (const [k, v] of form.entries()) {
      const mk = /^c(\d+)$/.exec(k);
      if (!mk || typeof v === 'string') continue;
      const i = int(mk[1]);
      if (!q.script[i]) continue;
      const type = String(v.type || '').split(';')[0];
      if (!REC_TYPES.includes(type)) throw new HttpError(400, '녹음 파일 형식이 올바르지 않아요.');
      if (v.size < 800) continue; // 거의 빈 녹음
      clips.push({ i, file: v, type });
    }
    if (!clips.length) throw new HttpError(400, '올릴 녹음이 없어요. 다시 녹음해 주세요.');
    const ts = now();
    let row = await env.DB.prepare('SELECT * FROM listen_recs WHERE test_id = ? AND user_id = ? AND qno = ? AND mode = ?').bind(id, user.id, qi, mode).first();
    if (!row) {
      row = await env.DB.prepare(
        "INSERT INTO listen_recs (test_id, user_id, qno, mode, lines, status, created_at, updated_at) VALUES (?, ?, ?, ?, '[]', 'queued', ?, ?) ON CONFLICT(test_id, user_id, qno, mode) DO UPDATE SET updated_at = excluded.updated_at RETURNING *",
      )
        .bind(id, user.id, qi, mode, ts, ts)
        .first();
    }
    const lines = safeParse(row.lines, []) || [];
    const old = [];
    for (const c of clips) {
      const ext = c.type === 'audio/mp4' || c.type === 'audio/x-m4a' || c.type === 'audio/aac' ? 'm4a' : c.type === 'audio/mpeg' ? 'mp3' : c.type === 'audio/wav' ? 'wav' : c.type === 'audio/ogg' ? 'ogg' : 'webm';
      const key = `lrec/${user.id}/${row.id}/${c.i}-${Date.now().toString(36)}.${ext}`;
      await env.BUCKET.put(key, c.file.stream(), { httpMetadata: { contentType: c.type } });
      const k = lines.findIndex((x) => x.i === c.i);
      if (k >= 0 && lines[k].key) old.push(lines[k].key);
      const v = { i: c.i, st: 'wait', key, at: ts };
      if (k >= 0) lines[k] = v;
      else lines.push(v);
    }
    lines.sort((a, b) => a.i - b.i);
    if (old.length) await env.BUCKET.delete(old);
    let taskId = row.task_id;
    const busy = taskId ? await env.DB.prepare("SELECT id FROM tasks WHERE id = ? AND status = 'queued'").bind(taskId).first() : null;
    if (!busy) taskId = await queueTask(env, 'listen_check', { rec: row.id });
    await env.DB.prepare("UPDATE listen_recs SET lines = ?, status = 'queued', task_id = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(lines), taskId, ts, row.id).run();
    const fresh = await env.DB.prepare('SELECT * FROM listen_recs WHERE id = ?').bind(row.id).first();
    return json({ ok: true, rec: recOut(fresh) });
  }
  if (act === 'recs' && m === 'GET') return json({ recs: (await recRows()).map(recOut) });
  return null;
}

// ==================================================================== 선생님
function metaFrom(b, base = {}) {
  const level = LEVELS.includes(b.level) ? b.level : base.level || 'high';
  const kind = KINDS.includes(b.kind) ? b.kind : base.kind || 'hak';
  const title = str(b.title ?? base.title, 120).trim();
  if (!title) throw new HttpError(400, '제목을 적어 주세요.');
  const slug = b.slug === undefined ? base.slug ?? null : str(b.slug, 60).trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || null;
  return {
    slug,
    level,
    grade: b.grade === undefined ? base.grade ?? null : int(b.grade),
    year: b.year === undefined ? base.year ?? null : int(b.year),
    month: b.month === undefined ? base.month ?? null : int(b.month),
    kind,
    title,
  };
}

export async function handleListenAdmin(request, env, path) {
  if (!path.startsWith('/api/admin/listen')) return null;
  const m = request.method;
  const url = new URL(request.url);
  let mm;

  // ---------------------------------------------------------------- 자료실 목록과 만들기
  if (path === '/api/admin/listen' && m === 'GET') {
    const [tests, cls, att, build, made] = await env.DB.batch([
      env.DB.prepare(`SELECT ${META_COLS} FROM listen_tests ORDER BY level, grade, year DESC, month DESC, id`),
      env.DB.prepare('SELECT lc.test_id, lc.class_id, lc.due_at, lc.closed_at, c.name, c.color FROM listen_classes lc JOIN classes c ON c.id = lc.class_id WHERE c.archived = 0 ORDER BY c.name'),
      env.DB.prepare('SELECT test_id, COUNT(DISTINCT user_id) AS users, AVG(CAST(score AS REAL) / total) AS avg FROM listen_attempts WHERE try_no = 1 AND total > 0 GROUP BY test_id'),
      env.DB.prepare("SELECT id, kind, status, progress, progress_msg, error, json_extract(payload, '$.test') AS test_id, updated_at FROM tasks WHERE kind IN ('listen_build','listen_tts','listen_fetch') AND (status IN ('queued','running') OR (status = 'failed' AND updated_at > ?)) ORDER BY id DESC").bind(now() - 3 * 86400),
      // 지문 듣기로 이미 만든 강의 (지문 듣기 만들기 창에서 '만들었어요'로 보여요)
      env.DB.prepare("SELECT DISTINCT json_extract(data, '$.lecture_id') AS lid FROM listen_tests WHERE kind = 'passage' AND json_extract(data, '$.lecture_id') IS NOT NULL"),
    ]);
    const attBy = new Map(att.results.map((r) => [r.test_id, r]));
    const taskBy = new Map();
    const updAt = new Map(tests.results.map((r) => [r.id, int(r.updated_at, 0)]));
    for (const r of build.results) {
      if (taskBy.has(r.test_id)) continue;
      // 실패한 뒤에 다시 만들어 완성했으면 옛 실패는 보이지 않아요
      if (r.status === 'failed' && int(r.updated_at, 0) < (updAt.get(r.test_id) || 0)) continue;
      taskBy.set(r.test_id, { id: r.id, kind: r.kind, status: r.status, progress: r.progress, msg: r.progress_msg, error: r.error });
    }
    return json({
      tests: tests.results.map((r) => ({
        ...metaOut(r),
        classes: cls.results.filter((c) => c.test_id === r.id).map((c) => ({ id: c.class_id, name: c.name, color: c.color, due_at: c.due_at, closed: !!c.closed_at })),
        users: attBy.get(r.id) ? attBy.get(r.id).users : 0,
        avg: attBy.get(r.id) ? attBy.get(r.id).avg : null,
        task: taskBy.get(r.id) || null,
      })),
      passages: made.results.map((r) => int(r.lid)).filter(Boolean),
    });
  }
  if (path === '/api/admin/listen' && m === 'POST') {
    const b = await readJson(request);
    const meta = metaFrom(b);
    if (meta.slug) {
      const dup = await env.DB.prepare('SELECT id FROM listen_tests WHERE slug = ?').bind(meta.slug).first();
      if (dup) {
        if (b.reuse) return json({ id: dup.id, reused: true });
        throw new HttpError(409, '같은 이름의 듣기가 이미 있어요.', 'dup');
      }
    }
    const data = cleanData(b.data || {});
    const ts = now();
    const r = await env.DB.prepare(
      "INSERT INTO listen_tests (slug, level, grade, year, month, kind, title, data, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?) RETURNING id",
    )
      .bind(meta.slug, meta.level, meta.grade, meta.year, meta.month, meta.kind, meta.title, JSON.stringify(data), ts, ts)
      .first();
    // 지문 듣기와 새로 만든 듣기는 대본이 있으면 엔진이 바로 음원을 만들어요
    if ((meta.kind === 'passage' || meta.kind === 'made') && linesOf(data) && b.tts !== false) await queueTask(env, 'listen_tts', { test: r.id });
    return json({ id: r.id });
  }

  // ---------------------------------------------------------------- 자동 예약 (0037): 고른 회차를 정한 요일마다 한 회차씩 내요
  if (path === '/api/admin/listen/plans' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const { results } = await env.DB.prepare('SELECT * FROM listen_plans WHERE class_id = ? ORDER BY active DESC, id DESC LIMIT 30').bind(cid).all();
    const all = [...new Set(results.flatMap((p) => safeParse(p.test_ids, [])))].slice(0, 400);
    const names = new Map();
    for (let i = 0; i < all.length; i += 90) {
      const part = all.slice(i, i + 90);
      const r = await env.DB.prepare(`SELECT id, title FROM listen_tests WHERE id IN (${inList(part.length)})`).bind(...part).all();
      for (const x of r.results) names.set(x.id, x.title);
    }
    return json({
      plans: results.map((p) => {
        const ids = safeParse(p.test_ids, []);
        return { id: p.id, n: ids.length, pos: p.pos, days: safeParse(p.days, []), hour: p.hour, due_days: p.due_days, next_at: p.next_at, active: !!p.active, last_at: p.last_at, dict: p.dict ? 1 : 0,
          next_title: p.active && ids[p.pos] ? names.get(ids[p.pos]) || '' : '', titles: ids.map((id) => names.get(id) || '(지운 듣기)') };
      }),
    });
  }
  if (path === '/api/admin/listen/plans' && m === 'POST') {
    const b = await readJson(request);
    const cid = int(b.class_id);
    if (!(await env.DB.prepare('SELECT 1 FROM classes WHERE id = ?').bind(cid).first())) throw new HttpError(404, '반을 찾을 수 없어요.');
    const ids = [...new Set((Array.isArray(b.test_ids) ? b.test_ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 200);
    if (!ids.length) throw new HttpError(400, '예약할 듣기를 골라 주세요.');
    const days = [...new Set((Array.isArray(b.days) ? b.days : []).map((x) => int(x, -1)).filter((x) => x >= 0 && x <= 6))].sort();
    if (!days.length) throw new HttpError(400, '내는 요일을 하나 이상 골라 주세요.');
    const hour = Math.min(23, Math.max(0, int(b.hour, 16)));
    const dueDays = Math.min(60, Math.max(1, int(b.due_days, 7)));
    // 시작일(YYYY-MM-DD, 한국 날짜)의 0시 바로 앞에서부터 첫 내는 때를 찾아요. 시작일을 안 주면 오늘
    const ymd = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start || '')) ? String(b.start) : '';
    const from = ymd ? Math.floor(Date.parse(`${ymd}T00:00:00+09:00`) / 1000) - 1 : kstMidnight(now()) - 1;
    const nextAt = nextRelease(from, days, hour);
    const r = await env.DB.prepare('INSERT INTO listen_plans (class_id, test_ids, pos, days, hour, due_days, next_at, active, created_by, created_at, dict) VALUES (?, ?, 0, ?, ?, ?, ?, 1, ?, ?, ?)')
      .bind(cid, JSON.stringify(ids), JSON.stringify(days), hour, dueDays, nextAt, null, now(), b.dict ? 1 : null)
      .run();
    return json({ ok: true, id: r.meta.last_row_id, next_at: nextAt });
  }
  if ((mm = path.match(/^\/api\/admin\/listen\/plans\/(\d+)$/)) && m === 'DELETE') {
    // 멈추기: 이미 낸 회차는 그대로 두고 남은 회차만 내지 않아요
    await env.DB.prepare('UPDATE listen_plans SET active = 0, next_at = NULL WHERE id = ?').bind(int(mm[1])).run();
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- 반 결과: 반 학생 × 이 반에 낸 듣기
  if ((mm = path.match(/^\/api\/admin\/listen\/class\/(\d+)$/)) && m === 'GET') {
    const cid = int(mm[1]);
    const [stu, givenOnly, freeRows] = await env.DB.batch([
      env.DB.prepare("SELECT id, name, login_id, school, hw_from FROM users WHERE role = 'student' AND active = 1 AND class_id = ? ORDER BY name").bind(cid),
      env.DB.prepare(
        `SELECT lc.test_id, lc.due_at, lc.created_at, lc.closed_at, lc.only_ids, lc.schools, lc.master, lc.dict, t.title, t.level, t.grade, t.year, t.month, t.kind, t.status,
                json_array_length(t.data, '$.qs') AS n
           FROM listen_classes lc JOIN listen_tests t ON t.id = lc.test_id WHERE lc.class_id = ? ORDER BY lc.created_at DESC`,
      ).bind(cid),
      // 배정이 없어도 반 학생의 시험, 받아쓰기, 따라읽기 기록을 같은 듣기 결과 표에 보여요.
      env.DB.prepare(
        `WITH class_students AS MATERIALIZED (
           SELECT id FROM users WHERE role = 'student' AND active = 1 AND class_id = ?
         ), activity AS (
           SELECT a.test_id, a.created_at AS at FROM class_students s JOIN listen_attempts a ON a.user_id = s.id
           UNION ALL SELECT d.test_id, d.updated_at FROM class_students s JOIN listen_dict d ON d.user_id = s.id
           UNION ALL SELECT r.test_id, r.created_at FROM class_students s JOIN listen_recs r ON r.user_id = s.id
         )
         SELECT a.test_id, MIN(a.at) AS first_at, t.title, t.level, t.grade, t.year, t.month, t.kind, t.status, json_array_length(t.data, '$.qs') AS n
           FROM activity a JOIN listen_tests t ON t.id = a.test_id
          WHERE NOT EXISTS (SELECT 1 FROM listen_classes lc WHERE lc.class_id = ? AND lc.test_id = a.test_id)
          GROUP BY a.test_id`,
      ).bind(cid, cid),
    ]);
    // free: 지금 배정은 없고 풀이 기록이 남은 것 (마감 없음, 기록이 있는 학생만 표시)
    const given = {
      results: [
        ...givenOnly.results,
        ...freeRows.results.map((f) => ({ test_id: f.test_id, due_at: null, created_at: f.first_at, closed_at: null, only_ids: null, schools: null, master: null, dict: null, title: f.title, level: f.level, grade: f.grade, year: f.year, month: f.month, kind: f.kind, status: f.status, n: f.n, free: true })),
      ].sort((x, y) => (y.created_at || 0) - (x.created_at || 0)),
    };
    const ids = new Set(given.results.map((g) => g.test_id));
    const cells = {};
    if (ids.size && stu.results.length) {
      const [att, dict, recs] = await env.DB.batch([
        env.DB.prepare(
          `SELECT a.test_id, a.user_id, COUNT(*) AS tries, MAX(a.score) AS best, MAX(CASE WHEN a.try_no <= ${LISTEN_TRIES} THEN a.score END) AS best3, MAX(a.total) AS total,
                  (SELECT a2.score FROM listen_attempts a2 WHERE a2.test_id = a.test_id AND a2.user_id = a.user_id ORDER BY a2.try_no LIMIT 1) AS first,
                  (SELECT a2.heard FROM listen_attempts a2 WHERE a2.test_id = a.test_id AND a2.user_id = a.user_id ORDER BY a2.try_no LIMIT 1) AS heard,
                  MIN(a.created_at) AS first_at
             FROM listen_attempts a JOIN users u ON u.id = a.user_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1 GROUP BY a.test_id, a.user_id`,
        ).bind(cid),
        // cz: 맞힌 줄 가운데 빈칸 채우기로 한 줄 수 (11/11)
        env.DB.prepare(
          `SELECT d.test_id, d.user_id, d.done, d.total, d.wdone, d.wtotal, d.wpass,
                  (SELECT COUNT(*) FROM json_each(d.data, '$.lines') j WHERE json_extract(j.value, '$.ok') AND json_extract(j.value, '$.c') = 1) AS cz
             FROM listen_dict d JOIN users u ON u.id = d.user_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1 AND json_valid(d.data)`,
        ).bind(cid),
        env.DB.prepare(
          `SELECT r.test_id, r.user_id, SUM(r.status = 'ok') AS ok, SUM(r.status = 'redo') AS redo, SUM(r.status = 'queued') AS wait, COUNT(*) AS n
             FROM listen_recs r JOIN users u ON u.id = r.user_id WHERE u.class_id = ? AND u.role = 'student' AND u.active = 1 GROUP BY r.test_id, r.user_id`,
        ).bind(cid),
      ]);
      const put = (uid, tid, o) => {
        if (!ids.has(tid)) return;
        cells[uid] = cells[uid] || {};
        cells[uid][tid] = { ...(cells[uid][tid] || {}), ...o };
      };
      // heard: 처음 낼 때까지 앱에서 들은 음원 (%, 모르면 없음)
      for (const r of att.results) put(r.user_id, r.test_id, { tries: r.tries, first: r.first, best: r.best, best3: r.best3, total: r.total, at: r.first_at, ...(r.heard === null || r.heard === undefined ? {} : { heard: r.heard }) });
      // dw: 틀린 문항 받아쓰기 [한 것, 해야 할 것, 끝내는 비율] (0038·0052, 세어 둔 것이 있을 때만)
      for (const r of dict.results) put(r.user_id, r.test_id, { ...(r.done > 0 || r.wtotal === null || r.wtotal === undefined ? { dict: [r.done, r.total, r.cz || 0] } : {}), ...(r.wtotal !== null && r.wtotal !== undefined ? { dw: [r.wdone || 0, r.wtotal, r.wpass || DICT_PASS] } : {}) });
      for (const r of recs.results) put(r.user_id, r.test_id, { rec: { ok: r.ok, redo: r.redo, wait: r.wait, n: r.n } });
    }
    // to: 고른 학생이나 학교에만 낸 듣기는 받은 학생 번호 (반 전체면 없어요)
    // 새로 등록한 학생은 등록하기 전에 낸 듣기를 받지 않아요 (기록이 있으면 받은 학생으로 봐요)
    const toOf = (g) => {
      const who = stu.results.filter((s) => listenGets(g, s.id, schoolKey(s.school), cells[s.id] && cells[s.id][g.test_id] ? 0 : s.hw_from));
      if (g.free) return stu.results.filter((s) => cells[s.id] && cells[s.id][g.test_id]).map((s) => s.id);
      return !g.only_ids && !g.schools && who.length === stu.results.length ? null : who.map((s) => s.id);
    };
    return json({ students: stu.results.map(({ school, hw_from, ...s }) => s), tests: given.results.map((g) => ({ id: g.test_id, title: g.title, level: g.level, grade: g.grade, year: g.year, month: g.month, kind: g.kind, n: g.n, due_at: g.due_at, given_at: g.created_at, closed: !!g.closed_at, ready: g.status === 'ready', to: toOf(g), master: g.master || null, dict: g.dict ? 1 : 0, ...(g.free ? { free: 1 } : {}) })), cells, dict_pass: DICT_PASS });
  }

  // ---------------------------------------------------------------- 반에 내기, 빼기
  // 반 여러 개에 한 번에 (11/11 과제 내기 창): class_ids, 고른 학생 only {반: [학생]}, 학교 schools {반: [학교]}, 남길 말 note.
  // 같은 듣기를 이미 반 전체에 냈으면 반 전체로 두고, 둘 다 고른 학생이면 합쳐요 (강의 과제와 같아요). 목록에서 지운 것은 새로 낸 대로
  if (path === '/api/admin/listen/assign' && m === 'POST') {
    const b = await readJson(request);
    const cids = [...new Set([...(Array.isArray(b.class_ids) ? b.class_ids : []), b.class_id].map((x) => int(x)).filter(Boolean))].slice(0, 40);
    const ids = [...new Set((Array.isArray(b.test_ids) ? b.test_ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 60);
    if (!cids.length || !ids.length) throw new HttpError(400, '반과 듣기를 골라 주세요.');
    const found = (await env.DB.prepare(`SELECT id FROM classes WHERE id IN (${inList(cids.length)})`).bind(...cids).all()).results.map((r) => r.id);
    if (found.length !== cids.length) throw new HttpError(404, '반을 찾을 수 없어요.');
    const due = int(b.due_at) || null;
    const note = str(b.note, 200) || null;
    const master = int(b.master, 0) >= 50 && int(b.master, 0) <= 100 ? int(b.master, 0) : null;
    // dict: 틀린 문항은 받아쓰기까지 해야 끝나는 숙제 (0038). 안 보내면(예전 화면) 이미 정해 둔 대로 둬요
    const dictHw = b.dict === undefined ? null : b.dict ? 1 : 0;
    const ts = now();
    const onlyOf = (cid) => {
      const v = b.only && typeof b.only === 'object' ? b.only[cid] : null;
      return Array.isArray(v) ? [...new Set(v.map((x) => int(x)).filter(Boolean))] : null;
    };
    const schOf = (cid) => {
      const v = b.schools && typeof b.schools === 'object' ? cleanSchools(b.schools[cid]) : null;
      return v && v.length ? v : null;
    };
    const qs = [];
    for (const cid of cids) {
      const only = onlyOf(cid);
      const sch = schOf(cid);
      if (only && !only.length && !sch) continue; // 이 반에서는 받을 학생을 고르지 않았어요
      for (const tid of ids) {
        qs.push(
          env.DB.prepare(
            `INSERT INTO listen_classes (test_id, class_id, due_at, created_at, only_ids, schools, note, master, dict) SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM listen_tests WHERE id = ?
             ON CONFLICT(test_id, class_id) DO UPDATE SET due_at = excluded.due_at, note = COALESCE(excluded.note, listen_classes.note), master = excluded.master, dict = COALESCE(excluded.dict, listen_classes.dict),
               only_ids = CASE WHEN listen_classes.closed_at IS NOT NULL THEN excluded.only_ids
                 WHEN listen_classes.only_ids IS NULL AND listen_classes.schools IS NULL THEN NULL
                 WHEN excluded.only_ids IS NULL AND excluded.schools IS NULL THEN NULL
                 ELSE (SELECT json_group_array(value) FROM (SELECT value FROM json_each(COALESCE(listen_classes.only_ids, '[]')) UNION SELECT value FROM json_each(COALESCE(excluded.only_ids, '[]')))) END,
               schools = CASE WHEN listen_classes.closed_at IS NOT NULL THEN excluded.schools
                 WHEN listen_classes.only_ids IS NULL AND listen_classes.schools IS NULL THEN NULL
                 WHEN excluded.only_ids IS NULL AND excluded.schools IS NULL THEN NULL
                 ELSE NULLIF((SELECT json_group_array(value) FROM (SELECT value FROM json_each(COALESCE(listen_classes.schools, '[]')) UNION SELECT value FROM json_each(COALESCE(excluded.schools, '[]')))), '[]') END,
               closed_at = NULL`,
          ).bind(cid, due, ts, only ? JSON.stringify(only) : null, sch ? JSON.stringify(sch) : null, note, master, dictHw, tid),
        );
      }
    }
    for (let i = 0; i < qs.length; i += 50) await env.DB.batch(qs.slice(i, i + 50));
    return json({ ok: true, n: ids.length, classes: cids.length });
  }
  if (path === '/api/admin/listen/unassign' && m === 'POST') {
    const b = await readJson(request);
    const cid = int(b.class_id);
    const tid = int(b.test_id);
    if (b.close) await env.DB.prepare('UPDATE listen_classes SET closed_at = ? WHERE test_id = ? AND class_id = ?').bind(b.close === 'reopen' ? null : now(), tid, cid).run();
    else await env.DB.prepare('DELETE FROM listen_classes WHERE test_id = ? AND class_id = ?').bind(tid, cid).run();
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- 녹음 확인 결과 (반이나 학생마다)
  if (path === '/api/admin/listen/recs' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const uid = int(url.searchParams.get('user_id'));
    const tid = int(url.searchParams.get('test_id'));
    const where = [];
    const vals = [];
    if (cid) {
      where.push('u.class_id = ?');
      vals.push(cid);
    }
    if (uid) {
      where.push('r.user_id = ?');
      vals.push(uid);
    }
    if (tid) {
      where.push('r.test_id = ?');
      vals.push(tid);
    }
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.test_id, r.user_id, r.qno, r.mode, r.lines, r.status, r.updated_at, r.checked_at, u.name, t.title, t.data
         FROM listen_recs r JOIN users u ON u.id = r.user_id JOIN listen_tests t ON t.id = r.test_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.updated_at DESC LIMIT 200`,
    )
      .bind(...vals)
      .all();
    return json({
      recs: results.map((r) => {
        const d = cleanData(safeParse(r.data, {}) || {});
        const q = d.qs[r.qno];
        return {
          id: r.id,
          test_id: r.test_id,
          title: r.title,
          user_id: r.user_id,
          name: r.name,
          qno: q ? q.no : r.qno + 1,
          mode: r.mode,
          status: r.status,
          updated_at: r.updated_at,
          checked_at: r.checked_at,
          lines: (safeParse(r.lines, []) || []).map((x) => ({ i: x.i, st: x.st, score: x.score ?? null, heard: x.heard || '', en: q && q.script && q.script[x.i] ? q.script[x.i].en : '' })),
        };
      }),
    });
  }

  // ---------------------------------------------------------------- 지문 듣기 만들기: 강의 지문을 엔진 목소리로 문장마다 읽어요
  if (path === '/api/admin/listen/from-lectures' && m === 'POST') {
    const b = await readJson(request);
    const ids = [...new Set((Array.isArray(b.lecture_ids) ? b.lecture_ids : []).map((x) => int(x)).filter(Boolean))].slice(0, 30);
    if (!ids.length) throw new HttpError(400, '강의를 골라 주세요.');
    const { results } = await env.DB.prepare(`SELECT id, title, source, script, passage, translation, options FROM lectures WHERE id IN (${inList(ids.length)})`).bind(...ids).all();
    const have = new Set(
      (await env.DB.prepare(`SELECT json_extract(data, '$.lecture_id') AS lid FROM listen_tests WHERE kind = 'passage' AND json_extract(data, '$.lecture_id') IN (${inList(ids.length)})`).bind(...ids).all()).results.map((r) => r.lid),
    );
    const made = [];
    let skipped = 0;
    for (const l of results) {
      if (have.has(l.id)) {
        skipped++;
        continue;
      }
      const lines = passageLines(l);
      if (!lines.length) {
        skipped++;
        continue;
      }
      const opts = safeParse(l.options, {}) || {};
      const lv = String(opts.level || '');
      const level = lv.startsWith('mid') ? 'mid' : 'high';
      const grade = int(lv.slice(-1)) || null;
      const ts = now();
      const data = cleanData({ qs: [{ no: 1, script: lines }], lecture_id: l.id });
      const r = await env.DB.prepare(
        "INSERT INTO listen_tests (slug, level, grade, year, month, kind, title, data, status, created_at, updated_at) VALUES (NULL, ?, ?, NULL, NULL, 'passage', ?, ?, 'draft', ?, ?) RETURNING id",
      )
        .bind(level, grade, str(`${l.source ? `${l.source} ` : ''}${l.title}`, 120), JSON.stringify(data), ts, ts)
        .first();
      await queueTask(env, 'listen_tts', { test: r.id });
      made.push(r.id);
    }
    return json({ ok: true, made, skipped });
  }

  if (!(mm = path.match(/^\/api\/admin\/listen\/(\d+)(?:\/(file|build|tts|src|results|print))?$/))) return null;
  const id = int(mm[1]);
  const act = mm[2] || '';
  const t = await testOr404(env, id);
  const d = readData(t);

  if (act === '' && m === 'GET') {
    const [cls, att] = await env.DB.batch([
      env.DB.prepare('SELECT lc.class_id, lc.due_at, lc.closed_at, c.name, c.color FROM listen_classes lc JOIN classes c ON c.id = lc.class_id WHERE lc.test_id = ?').bind(id),
      env.DB.prepare('SELECT COUNT(DISTINCT user_id) AS users, COUNT(*) AS n FROM listen_attempts WHERE test_id = ?').bind(id),
    ]);
    const task = await env.DB.prepare("SELECT id, kind, status, progress, progress_msg, error, updated_at FROM tasks WHERE kind IN ('listen_build','listen_tts','listen_fetch') AND json_extract(payload, '$.test') = ? ORDER BY id DESC LIMIT 1").bind(id).first();
    return json({
      test: { ...metaOut(t), n: d.qs.length, lines: linesOf(d), audio_bytes: t.audio_bytes },
      data: d,
      rev: await dataRevision(t.data),
      files: await filesOut(env, t, d, true),
      ready: readiness(t, d),
      classes: cls.results.map((c) => ({ id: c.class_id, name: c.name, color: c.color, due_at: c.due_at, closed: !!c.closed_at })),
      attempts: att.results[0] || { users: 0, n: 0 },
      task: task ? { id: task.id, kind: task.kind, status: task.status, progress: task.progress, msg: task.progress_msg, error: task.error, updated_at: task.updated_at } : null,
    });
  }
  if (act === '' && m === 'PUT') {
    const b = await readJson(request);
    if (b.data && b.base_rev != null && b.base_rev !== await dataRevision(t.data)) return staleEdit(t);
    const meta = metaFrom(b, t);
    if (meta.slug && meta.slug !== t.slug) {
      const dup = await env.DB.prepare('SELECT id FROM listen_tests WHERE slug = ? AND id != ?').bind(meta.slug, id).first();
      if (dup) throw new HttpError(409, '같은 이름의 듣기가 이미 있어요.', 'dup');
    }
    let data = d;
    if (b.data) {
      // 학생이 이미 풀었으면 문항 수는 못 바꿔요 (점수가 어긋나요)
      const next = cleanData(b.data);
      const done = await env.DB.prepare('SELECT 1 FROM listen_attempts WHERE test_id = ? LIMIT 1').bind(id).first();
      if (done && next.qs.length !== d.qs.length) throw new HttpError(409, '학생이 이미 푼 듣기라서 문항 수는 바꿀 수 없어요. 새 듣기로 만들어 주세요.', 'locked');
      data = { ...next, pages: next.pages || d.pages, files: next.files || d.files };
    }
    // 보이기(ready)와 숨기기(hidden)는 선생님이 정해요. 다 갖추지 못했으면 만드는 중(draft)
    const r = readiness({ ...t, ...meta }, data);
    let status = ['ready', 'hidden'].includes(b.status) ? b.status : t.status;
    if (b.status === 'ready' && !r.ok) throw new HttpError(400, `아직 학생에게 낼 수 없어요. ${r.why}.`, 'not_ready');
    if (!r.ok) status = 'draft';
    else if (status === 'draft') status = 'ready';
    const raw = b.data ? JSON.stringify(data) : t.data;
    const saved = await env.DB.prepare(
      `UPDATE listen_tests SET slug = ?, level = ?, grade = ?, year = ?, month = ?, kind = ?, title = ?, data = ?, status = ?, updated_at = ?
       WHERE id = ? AND data IS ? AND slug IS ? AND level IS ? AND grade IS ? AND year IS ? AND month IS ?
         AND kind IS ? AND title IS ? AND status IS ? AND audio_key IS ?`,
    )
      .bind(meta.slug, meta.level, meta.grade, meta.year, meta.month, meta.kind, meta.title, raw, status, now(), id,
        t.data, t.slug, t.level, t.grade, t.year, t.month, t.kind, t.title, t.status, t.audio_key)
      .run();
    if (!saved.meta.changes) return staleEdit(await testOr404(env, id));
    return json({ ok: true, status, ...(b.data ? { data, rev: await dataRevision(raw) } : {}) });
  }
  if (act === '' && m === 'DELETE') {
    const keys = [t.audio_key, t.paper_key, ...(d.pages || []).map((p) => `listen/${id}/${p}`), ...Object.values(d.files || {})].filter(Boolean);
    const recKeys = [];
    for (const r of (await env.DB.prepare('SELECT lines FROM listen_recs WHERE test_id = ?').bind(id).all()).results) for (const x of safeParse(r.lines, []) || []) if (x.key) recKeys.push(x.key);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM listen_tests WHERE id = ?').bind(id),
      env.DB.prepare('DELETE FROM listen_classes WHERE test_id = ?').bind(id),
      env.DB.prepare('DELETE FROM listen_attempts WHERE test_id = ?').bind(id),
      env.DB.prepare('DELETE FROM listen_dict WHERE test_id = ?').bind(id),
      env.DB.prepare('DELETE FROM listen_recs WHERE test_id = ?').bind(id),
      env.DB.prepare("DELETE FROM tasks WHERE kind IN ('listen_build','listen_tts','listen_fetch') AND status IN ('queued','failed') AND json_extract(payload, '$.test') = ?").bind(id),
    ]);
    for (let i = 0; i < keys.length + recKeys.length; i += 900) await env.BUCKET.delete([...keys, ...recKeys].slice(i, i + 900));
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- 파일 올리기: 음원(audio), 문제지 PDF(paper), 대본이나 정답 PDF(script, answer), 그림(pic-이름)
  if (act === 'file' && m === 'PUT') {
    const what = String(url.searchParams.get('what') || '');
    if (!/^(audio|paper|script|answer|pic-[a-z0-9_-]{1,40})$/i.test(what)) throw new HttpError(400, '파일 종류가 올바르지 않아요.');
    const len = int(request.headers.get('Content-Length'), 0);
    if (!len) throw new HttpError(411, '파일 크기를 알 수 없어요.');
    if (len > MAX_FILE) throw new HttpError(413, '파일이 너무 커요. 95MB까지 올릴 수 있어요.');
    const type = String(request.headers.get('Content-Type') || '').split(';')[0] || 'application/octet-stream';
    const okType = what === 'audio' ? /^audio\//.test(type) || type === 'video/mp4' : what.startsWith('pic-') ? /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(type) : type === 'application/pdf';
    if (!okType) throw new HttpError(400, what === 'audio' ? 'mp3 같은 음원 파일을 올려 주세요.' : what.startsWith('pic-') ? '그림 파일을 올려 주세요.' : 'PDF 파일을 올려 주세요.');
    const ext = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'video/mp4': 'mp4', 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }[type] || 'bin';
    const key = `listen/${id}/${what.toLowerCase()}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const obj = await env.BUCKET.put(key, request.body, { httpMetadata: { contentType: type } });
    const dur = Number(url.searchParams.get('duration')) || null;
    const ts = now();
    let old = null;
    if (what === 'audio') {
      old = t.audio_key;
      await env.DB.prepare('UPDATE listen_tests SET audio_key = ?, audio_bytes = ?, duration = COALESCE(?, duration), updated_at = ? WHERE id = ?').bind(key, obj.size, dur, ts, id).run();
    } else if (what === 'paper') {
      old = t.paper_key;
      await env.DB.prepare('UPDATE listen_tests SET paper_key = ?, updated_at = ? WHERE id = ?').bind(key, ts, id).run();
    } else {
      const name = what.toLowerCase();
      old = await updateListenData(env, t, (latest) => ({
        data: { ...latest, files: { ...latest.files, [name]: key } },
        previous: latest.files?.[name] || null,
      }));
    }
    if (old && old !== key) await env.BUCKET.delete(old);
    return json({ ok: true, key, size: obj.size });
  }
  if (act === 'file' && m === 'DELETE') {
    const what = String(url.searchParams.get('what') || '').toLowerCase();
    if (what === 'paper' && t.paper_key) {
      const removed = await env.DB.prepare('UPDATE listen_tests SET paper_key = NULL, updated_at = ? WHERE id = ? AND paper_key IS ?')
        .bind(now(), id, t.paper_key).run();
      if (removed.meta.changes) await env.BUCKET.delete(t.paper_key);
    } else if (d.files?.[what]) {
      const key = d.files[what];
      const removed = await updateListenData(env, t, (latest) => {
        if (latest.files?.[what] !== key) return null;
        const files = { ...latest.files };
        delete files[what];
        return { data: { ...latest, files }, previous: key };
      });
      if (removed) await env.BUCKET.delete(removed);
    }
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- EBS 음원 주소로 넣기: 브라우저가 받을 수 없는 EBS 음원은 학원 PC 엔진이 받아 올려요 (listen_fetch)
  if (act === 'src' && m === 'PUT') {
    const b = await readJson(request);
    const u = (() => {
      try {
        return new URL(String(b.audio || ''));
      } catch {
        return null;
      }
    })();
    const host = u ? u.hostname.toLowerCase() : '';
    if (!u || u.protocol !== 'https:' || !/(^|\.)ebsi?\.co\.kr$/.test(host) || !/\.mp3$/i.test(u.pathname) || u.href.length > 400) throw new HttpError(400, 'EBS 음원(mp3) 주소만 넣을 수 있어요.');
    await updateListenData(env, t, (latest) => ({ data: { ...latest, src: { ...latest.src, audio: u.href } } }));
    if (t.audio_key && !b.force) return json({ ok: true, already: true });
    const busy = await busyTask(env, 'listen_fetch', 'test', id);
    if (busy) return json({ ok: true, task_id: busy.id, already: true });
    const tid = await queueTask(env, 'listen_fetch', { test: id, ...(b.build ? { build: true } : {}) });
    return json({ ok: true, task_id: tid });
  }

  // ---------------------------------------------------------------- 엔진에게 맡기기: 문항 나누기와 정답 읽기(build), 음원 만들기(tts)
  if ((act === 'build' || act === 'tts') && m === 'POST') {
    const kind = act === 'build' ? 'listen_build' : 'listen_tts';
    if (act === 'build' && !t.audio_key) throw new HttpError(400, '먼저 음원을 올려 주세요.');
    if (act === 'tts' && !linesOf(d)) throw new HttpError(400, '대본이 있어야 음원을 만들 수 있어요.');
    const busy = await busyTask(env, kind, 'test', id);
    if (busy) return json({ ok: true, task_id: busy.id, already: true });
    const b = await readJson(request).catch(() => ({}));
    // retime: 예전에 읽은 문항과 대본은 그대로 두고 대본 줄 시간만 다시 맞춰요 (Claude 를 다시 쓰지 않아요)
    const tid = await queueTask(env, kind, { test: id, ...(b && b.force ? { force: true } : {}), ...(b && b.retime && act === 'build' ? { retime: true } : {}) });
    return json({ ok: true, task_id: tid });
  }

  // ---------------------------------------------------------------- 문항마다 맞힌 학생 (이 반, 처음 낸 답)
  if (act === 'results' && m === 'GET') {
    const cid = int(url.searchParams.get('class_id'));
    const { results } = await env.DB.prepare(
      `SELECT a.user_id, a.answers, a.results, a.score, a.total, a.created_at, u.name FROM listen_attempts a JOIN users u ON u.id = a.user_id
        WHERE a.test_id = ? AND a.try_no = 1 ${cid ? 'AND u.class_id = ?' : ''} ORDER BY u.name`,
    )
      .bind(...(cid ? [id, cid] : [id]))
      .all();
    const rows = results.map((r) => ({ user_id: r.user_id, name: r.name, score: r.score, total: r.total, created_at: r.created_at, answers: safeParse(r.answers, []), results: safeParse(r.results, []) }));
    const right = d.qs.map((_, i) => rows.filter((r) => r.results[i] === 1).length);
    return json({ qs: d.qs.map((q) => ({ no: q.no, ans: q.ans ?? null })), rows, right });
  }

  // ---------------------------------------------------------------- 인쇄 문서 (문제지, 정답, 대본, 받아쓰기 종이)
  if (act === 'print' && m === 'GET') {
    const s = await getSettings(env);
    return json({ test: { ...metaOut(t), n: d.qs.length }, qs: d.qs, files: await filesOut(env, t, d, true), academy: { name: s.academy_name, phone: s.academy_phone, logo: logoUrl(s), header: s.header_text } });
  }
  return null;
}

// 강의 대본(script.sentences)이나 지문에서 문장마다 한 줄 (지문 듣기 대본)
function passageLines(l) {
  const sc = safeParse(l.script, null);
  if (sc && Array.isArray(sc.sentences) && sc.sentences.length) {
    return sc.sentences
      .filter((x) => x && x.en && !x.heading)
      .map((x) => ({ en: String(x.en).replace(/\s+/g, ' ').trim(), ko: x.ko ? String(x.ko).trim() : undefined }))
      .filter((x) => x.en)
      .slice(0, MAX_LINES);
  }
  const text = String(l.passage || '')
    .split('\n')
    .filter((x) => !/^\s*##/.test(x))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return [];
  return (text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || []).map((x) => ({ en: x.trim() })).filter((x) => x.en.length > 1).slice(0, MAX_LINES);
}

// ==================================================================== 엔진
// 작업을 엔진에게 줄 때 함께 보내는 정보. 없어진 듣기면 null (작업을 지워요)
export async function listenTaskPayload(env, t, origin) {
  const p = safeParse(t.payload, {}) || {};
  if (t.kind === 'listen_check') {
    const r = await env.DB.prepare('SELECT * FROM listen_recs WHERE id = ?').bind(int(p.rec)).first();
    if (!r) return null;
    const lt = await env.DB.prepare('SELECT id, title, data FROM listen_tests WHERE id = ?').bind(r.test_id).first();
    if (!lt) return null;
    const d = readData(lt);
    const q = d.qs[r.qno];
    const s = await getSettings(env);
    const clips = (safeParse(r.lines, []) || [])
      .filter((x) => x.st === 'wait' && x.key && q && q.script && q.script[x.i])
      .map((x) => ({ i: x.i, key: x.key, text: q.script[x.i].en, url: `${origin}/api/engine/listen/rec/${r.id}/${x.i}` }));
    if (!clips.length) return null;
    return { id: t.id, kind: t.kind, lecture_id: null, title: `${lt.title} ${q ? q.no : r.qno + 1}번 녹음 확인`, rec: r.id, mode: r.mode, clips, pass: { follow: s.rec_pass_follow, shadow: s.rec_pass_shadow } };
  }
  const lt = await env.DB.prepare('SELECT * FROM listen_tests WHERE id = ?').bind(int(p.test)).first();
  if (!lt) return null;
  const d = readData(lt);
  const file = (what) => `${origin}/api/engine/listen/${lt.id}/file/${what}`;
  const base = {
    id: t.id,
    kind: t.kind,
    lecture_id: null,
    title: lt.title,
    test: { ...metaOut(lt), n: d.qs.length },
    data: d,
    force: !!p.force,
    retime: !!p.retime,
  };
  if (t.kind === 'listen_fetch') {
    if (!d.src || !d.src.audio) return null;
    return { ...base, src: d.src.audio, up: `${origin}/api/engine/listen/${lt.id}/up` };
  }
  if (t.kind === 'listen_build') {
    return {
      ...base,
      files: {
        audio: lt.audio_key ? file('audio') : null,
        paper: lt.paper_key ? file('paper') : null,
        script: d.files && d.files.script ? file('script') : null,
        answer: d.files && d.files.answer ? file('answer') : null,
      },
      up: `${origin}/api/engine/listen/${lt.id}/up`,
    };
  }
  return { ...base, up: `${origin}/api/engine/listen/${lt.id}/up` };
}

// 엔진이 다 했어요
export async function listenTaskDone(env, t, b) {
  const p = safeParse(t.payload, {}) || {};
  const ts = now();
  if (t.kind === 'listen_check') {
    const r = await env.DB.prepare('SELECT * FROM listen_recs WHERE id = ?').bind(int(p.rec)).first();
    if (!r) return;
    const lines = safeParse(r.lines, []) || [];
    const got = new Map((Array.isArray(b.clips) ? b.clips : []).map((c) => [int(c.i), c]));
    const del = [];
    for (const x of lines) {
      const c = got.get(x.i);
      if (!c || x.st !== 'wait' || (c.key && c.key !== x.key)) continue;
      if (x.key) del.push(x.key);
      x.st = c.ok ? 'ok' : 'redo';
      x.score = Math.max(0, Math.min(100, int(c.score, 0)));
      x.heard = str(c.heard, 400);
      if (c.why) x.why = str(c.why, 120);
      delete x.key;
      x.at = ts;
    }
    const status = lines.some((x) => x.st === 'wait') ? 'queued' : lines.some((x) => x.st === 'redo') ? 'redo' : 'ok';
    await env.DB.batch([
      env.DB.prepare('UPDATE listen_recs SET lines = ?, status = ?, checked_at = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(lines), status, ts, ts, r.id),
      env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, updated_at = ? WHERE id = ?").bind(ts, t.id),
    ]);
    if (del.length) await env.BUCKET.delete(del);
    // 확인하는 동안 새로 올린 녹음이 있으면 다시 줄 세워요
    if (status === 'queued') {
      const tid = await queueTask(env, 'listen_check', { rec: r.id });
      await env.DB.prepare('UPDATE listen_recs SET task_id = ? WHERE id = ?').bind(tid, r.id).run();
    }
    return;
  }
  let lt = await env.DB.prepare('SELECT * FROM listen_tests WHERE id = ?').bind(int(p.test)).first();
  const finishMissing = () => env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, updated_at = ? WHERE id = ?").bind(ts, t.id).run();
  if (!lt) {
    await finishMissing();
    return;
  }
  // EBS 음원을 받아 올렸어요: 길이를 적고, 부탁받았으면 문항 나누기를 이어서 줄 세워요
  if (t.kind === 'listen_fetch') {
    const dur = Number(b.duration) > 0 ? Number(b.duration) : lt.duration;
    await env.DB.batch([
      env.DB.prepare('UPDATE listen_tests SET duration = ?, updated_at = ? WHERE id = ?').bind(dur, ts, lt.id),
      env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, result = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ msg: str(b.msg, 300) }), ts, t.id),
    ]);
    if (p.build && lt.audio_key && !(await busyTask(env, 'listen_build', 'test', lt.id))) await queueTask(env, 'listen_build', { test: lt.id });
    return;
  }
  const inc = b.data && typeof b.data === 'object' ? cleanData(b.data) : null;
  for (let n = 0; n < 4; n++) {
    const old = readData(lt);
    const data = inc ? {
      ...old, ...inc, qs: inc.qs.length ? keepListenLocks(inc.qs, old.qs) : old.qs,
      pages: inc.pages || old.pages, files: { ...old.files, ...inc.files },
      build: { at: ts, msg: str(b.msg, 300), model: str(b.model, 60) },
    } : old;
    const dur = Number(b.duration) > 0 ? Number(b.duration) : lt.duration;
    const status = lt.status === 'hidden' ? 'hidden' : readiness(lt, data).ok ? 'ready' : 'draft';
    const [saved] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE listen_tests SET data = ?, duration = ?, status = ?, updated_at = ?
         WHERE id = ? AND data IS ? AND audio_key IS ? AND status IS ? AND duration IS ?`,
      ).bind(JSON.stringify(data), dur, status, ts, lt.id, lt.data, lt.audio_key, lt.status, lt.duration),
      env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, result = ?, updated_at = ? WHERE id = ? AND changes() = 1")
        .bind(JSON.stringify({ msg: str(b.msg, 300) }), ts, t.id),
    ]);
    if (saved.meta.changes) return;
    lt = await env.DB.prepare('SELECT * FROM listen_tests WHERE id = ?').bind(int(p.test)).first();
    if (!lt) {
      await finishMissing();
      return;
    }
  }
  throw new HttpError(409, '듣기 자료가 바뀌는 중이에요. 제작 결과를 다시 보내 주세요.', 'listen_busy');
}

export async function listenTaskFailed(env, t) {
  if (t.kind !== 'listen_check') return;
  const p = safeParse(t.payload, {}) || {};
  const r = await env.DB.prepare('SELECT * FROM listen_recs WHERE id = ?').bind(int(p.rec)).first();
  if (!r) return;
  // 엔진이 확인하지 못했어요: 학생이 기다리지 않게 다시 하라고 알려요 (녹음 파일은 지워요)
  const lines = safeParse(r.lines, []) || [];
  const del = [];
  for (const x of lines) {
    if (x.st !== 'wait') continue;
    if (x.key) del.push(x.key);
    delete x.key;
    x.st = 'redo';
    x.why = 'check_failed';
  }
  await env.DB.prepare("UPDATE listen_recs SET lines = ?, status = 'redo', checked_at = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(lines), now(), now(), r.id).run();
  if (del.length) await env.BUCKET.delete(del);
}

// 엔진이 파일을 받고 올려요 (Bearer 인증은 worker.js 에서 끝났어요)
export async function handleListenEngine(request, env, path) {
  const m = request.method;
  let mm;
  if ((mm = path.match(/^\/api\/engine\/listen\/rec\/(\d+)\/(\d+)$/)) && m === 'GET') {
    const r = await env.DB.prepare('SELECT lines FROM listen_recs WHERE id = ?').bind(int(mm[1])).first();
    const x = r && (safeParse(r.lines, []) || []).find((l) => l.i === int(mm[2]));
    if (!x || !x.key) throw new HttpError(404, '녹음이 없어요.', 'gone');
    return serveObject(request, env, x.key, { cache: 'no-store' });
  }
  if ((mm = path.match(/^\/api\/engine\/listen\/(\d+)\/file\/(audio|paper|script|answer)$/)) && m === 'GET') {
    const t = await env.DB.prepare('SELECT audio_key, paper_key, data FROM listen_tests WHERE id = ?').bind(int(mm[1])).first();
    if (!t) throw new HttpError(404, '듣기가 없어요.', 'gone');
    const d = cleanData(safeParse(t.data, {}) || {});
    const key = mm[2] === 'audio' ? t.audio_key : mm[2] === 'paper' ? t.paper_key : d.files && d.files[mm[2]];
    if (!key) throw new HttpError(404, '파일이 없어요.');
    return serveObject(request, env, key, { cache: 'no-store' });
  }
  // 학원 PC 폴더로 받은 듣기 넣기 (1.11.2 엔진 inbox): 문항과 대본을 그대로 넣고, EBS 음원 주소가 있으면 엔진이 받아 시간을 맞춰요.
  // 같은 slug 가 있으면 새로 만들지 않아요. 학생이 푼 기록이 있거나 음원이 이미 있으면 문항을 덮지 않아요 (학생 기록을 지키려고요)
  if (path === '/api/engine/listen/import' && m === 'POST') {
    const b = await readJson(request);
    const meta = metaFrom(b);
    if (!meta.slug) throw new HttpError(400, '듣기 이름(slug)이 없어요.');
    const data = cleanData(b.data || {});
    if (!data.qs.length) throw new HttpError(400, '문항이 없어요.');
    const src = cleanData({ src: { audio: String((b.src && b.src.audio) || '') } }).src;
    if (src) data.src = src;
    const ts = now();
    let row = await env.DB.prepare('SELECT * FROM listen_tests WHERE slug = ?').bind(meta.slug).first();
    let created = false;
    let updated = false;
    if (!row) {
      row = await env.DB.prepare(
        "INSERT INTO listen_tests (slug, level, grade, year, month, kind, title, data, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?) RETURNING *",
      )
        .bind(meta.slug, meta.level, meta.grade, meta.year, meta.month, meta.kind, meta.title, JSON.stringify(data), ts, ts)
        .first();
      created = true;
    } else {
      for (let n = 0; n < 4 && !row.audio_key; n++) {
        const used = await env.DB.prepare('SELECT 1 AS x FROM listen_attempts WHERE test_id = ? LIMIT 1').bind(row.id).first();
        if (used) break;
        const old = readData(row);
        const merged = { ...old, qs: keepListenLocks(data.qs, old.qs), ...(data.src ? { src: data.src } : {}) };
        const saved = await env.DB.prepare(
          `UPDATE listen_tests SET title = ?, data = ?, updated_at = ?
           WHERE id = ? AND data IS ? AND audio_key IS NULL AND NOT EXISTS (SELECT 1 FROM listen_attempts WHERE test_id = ?)`,
        ).bind(meta.title, JSON.stringify(merged), ts, row.id, row.data, row.id).run();
        if (saved.meta.changes) {
          updated = true;
          break;
        }
        if (n === 3) throw new HttpError(409, '듣기 자료가 바뀌는 중이에요. 파일을 다시 보내 주세요.', 'listen_busy');
        row = await testOr404(env, row.id);
      }
    }
    let task = null;
    const fresh = await env.DB.prepare('SELECT audio_key FROM listen_tests WHERE id = ?').bind(row.id).first();
    if (src && !(fresh && fresh.audio_key) && !(await busyTask(env, 'listen_fetch', 'test', row.id))) task = await queueTask(env, 'listen_fetch', { test: row.id, build: true });
    return json({ ok: true, id: row.id, created, updated, task });
  }
  // 엔진이 만든 음원(audio), 문제지 쪽 그림(page-1.webp 등), 그림(pic-이름)
  if ((mm = path.match(/^\/api\/engine\/listen\/(\d+)\/up$/)) && m === 'PUT') {
    const id = int(mm[1]);
    const t = await env.DB.prepare('SELECT * FROM listen_tests WHERE id = ?').bind(id).first();
    if (!t) throw new HttpError(404, '듣기가 없어요.', 'gone');
    const url = new URL(request.url);
    const what = String(url.searchParams.get('what') || '').toLowerCase();
    if (!/^(audio|page-\d{1,2}|pic-[a-z0-9_-]{1,40})$/.test(what)) throw new HttpError(400, '파일 종류가 올바르지 않아요.');
    const len = int(request.headers.get('Content-Length'), 0);
    if (!len || len > MAX_FILE) throw new HttpError(413, '파일 크기가 올바르지 않아요.');
    const type = String(request.headers.get('Content-Type') || '').split(';')[0];
    const ext = { 'audio/mpeg': 'mp3', 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[type];
    if (!ext || (what === 'audio') !== (ext === 'mp3')) throw new HttpError(400, '파일 형식이 올바르지 않아요.');
    const name = `${what}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const key = `listen/${id}/${name}`;
    const obj = await env.BUCKET.put(key, request.body, { httpMetadata: { contentType: type } });
    const ts = now();
    if (what === 'audio') {
      await env.DB.prepare('UPDATE listen_tests SET audio_key = ?, audio_bytes = ?, duration = COALESCE(?, duration), updated_at = ? WHERE id = ?').bind(key, obj.size, Number(url.searchParams.get('duration')) || null, ts, id).run();
      if (t.audio_key && t.audio_key !== key) await env.BUCKET.delete(t.audio_key);
    } else if (what.startsWith('page-')) {
      // 쪽 그림: page-1 을 올리면 새로 그리는 것이라 예전 쪽 그림을 지우고, 다음 쪽은 차례로 이어 붙여요
      const n = int(what.slice(5));
      const gone = await updateListenData(env, t, (latest) => {
        const old = latest.pages || [];
        const pages = n === 1 ? [name] : [...old];
        const drop = n === 1 ? old : [pages[n - 1]];
        pages[n - 1] = name;
        return {
          data: { ...latest, pages: pages.filter(Boolean) },
          previous: drop.filter((x) => x && x !== name).map((x) => `listen/${id}/${x}`),
        };
      });
      if (gone.length) await env.BUCKET.delete(gone);
    } else {
      const oldKey = await updateListenData(env, t, (latest) => ({
        data: { ...latest, files: { ...latest.files, [what]: key } },
        previous: latest.files?.[what],
      }));
      if (oldKey && oldKey !== key) await env.BUCKET.delete(oldKey);
    }
    return json({ ok: true, key, name, size: obj.size });
  }
  return null;
}

// ---------------------------------------------------------------- 자동 예약 돌리기 (10분마다 worker.js scheduled 가 불러요)
const KST = 9 * 3600;
const kstMidnight = (sec) => Math.floor((sec + KST) / 86400) * 86400 - KST;
// after(초)보다 뒤에 오는 첫 '내는 요일의 hour 시(한국 시각)'
export function nextRelease(after, days, hour) {
  const base = kstMidnight(after);
  for (let d = 0; d <= 8; d++) {
    const t = base + d * 86400 + hour * 3600;
    const wd = new Date((t + KST) * 1000).getUTCDay();
    if (t > after && days.includes(wd)) return t;
  }
  return null;
}
// 낼 때가 된 예약마다 다음 회차 하나를 반에 내요. 이미 그 반에 낸 회차와 풀 수 없는 회차는 건너뛰어요. 마감은 낸 날부터 due_days 일 뒤 밤 11시 59분
export async function runListenPlans(env, nowSec) {
  const { results } = await env.DB.prepare('SELECT * FROM listen_plans WHERE active = 1 AND next_at IS NOT NULL AND next_at <= ? ORDER BY next_at LIMIT 8').bind(nowSec).all();
  let sent = 0;
  for (const p of results) {
    const ids = safeParse(p.test_ids, []);
    const days = safeParse(p.days, []);
    const given = new Set((await env.DB.prepare('SELECT test_id FROM listen_classes WHERE class_id = ?').bind(p.class_id).all()).results.map((r) => r.test_id));
    let pos = p.pos;
    let tid = 0;
    while (pos < ids.length) {
      const id = ids[pos++];
      if (given.has(id)) continue;
      if (await env.DB.prepare("SELECT 1 FROM listen_tests WHERE id = ? AND status = 'ready'").bind(id).first()) {
        tid = id;
        break;
      }
    }
    const stmts = [];
    if (tid) {
      const due = kstMidnight(nowSec) + (p.due_days + 1) * 86400 - 60;
      stmts.push(env.DB.prepare('INSERT INTO listen_classes (test_id, class_id, due_at, created_at, dict) VALUES (?, ?, ?, ?, ?) ON CONFLICT(test_id, class_id) DO NOTHING').bind(tid, p.class_id, due, nowSec, p.dict ? 1 : null));
      sent++;
    }
    const more = pos < ids.length;
    const next = more ? nextRelease(nowSec, days, p.hour) : null;
    stmts.push(env.DB.prepare('UPDATE listen_plans SET pos = ?, last_at = ?, next_at = ?, active = ? WHERE id = ?').bind(pos, tid ? nowSec : p.last_at, next, more && next ? 1 : 0, p.id));
    await env.DB.batch(stmts);
  }
  return { sent };
}
