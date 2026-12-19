// 아이비 그래머: 학원 PC 영문법 자료실(Codex 가 만든 문제은행)의 개념과 문항으로 문제지, 시험지, 정답지, 개념 정리를 만들어요.
// - 엔진(1.10.0)이 자료실을 읽기만 해서 올려요. 문항, 개념, 해설은 JSON 몇 개로 보관함(R2)에 두고(gr/d/<해시>.json, gzip),
//   그림은 내용 해시로 둬요: gr/i/<해시> 학생에게 보여도 되는 그림(문제, 개념 카드), gr/t/<해시> 선생님만 보는 해설 그림
// - 무료 요금제(요청 한 번에 CPU 10ms, 하루 쓰기 10만 줄) 때문에 사이트는 큰 JSON 을 풀어 보지 않고 그대로 넘겨요.
//   고르기와 찾기는 선생님 화면(브라우저)이 해요. 데이터베이스에는 선생님이 표시한 것(gr_cur)과 만든 문제지(gr_sets)만 적어요
// - 교사용 해설(sol)과 해설 그림(gr/t)은 선생님만, 출처 이름(src)은 원장님만 받아요
// - 정답(1.11.0 엔진): 엔진이 Claude 로 만든 정답 후보는 자료 파일 key(선생님만), 선생님이 확인하거나 고친 정답은 표 gr_key 에 있어요
import { HttpError, json, readJson, str, int, now, setSettings, safeParse, getSettings, logoUrl } from './util.js';
import { closeGrammarFlags } from './api_flags.js';
import { currentUser, isOwner, requireOwner, requireRole, sessionToken } from './auth.js';
import { serveObject } from './media.js';
import { OWN_CONCEPTS, OWN_CONCEPTS_REV } from '../public/assets/grammar/own_concepts.js';

const NAMES = ['cat', 'src', 'q', 'qt', 'sol', 'cards'];
// key 는 정답 만들기가 따로 올려요 (자료실 올리기의 commit 은 지금 key 를 그대로 둬요)
// key: 정답 만들기, rt: 사진 문항을 글자로 새로 만들기 (엔진 1.13.0, 원장님 12/4)
// rtx: 시험 돌리기 결과(검수용, 화면에는 안 써요)
// rtn: 정식 rt 가 이미 있을 때 새 판을 만드는 중간 결과(화면에는 안 써요). 다 끝나면 rt 로 한 번에 바꿔요 (GPT #855)
const DATA = [...NAMES, 'key', 'rt', 'rtx', 'rtn'];
const TEACHER_ONLY = ['sol', 'key'];
const KEY_KIND = ['ok', 'edit'];
// 새 정답 후보, 선생님이 고친 해설, 숙제에 담는 해설에 같은 길이를 허용해요.
export const GRAMMAR_EXPLANATION_MAX = 2000;
// 문제 은행의 대체 정답을 교정과 배정 양쪽에서 같은 수까지 보관해요.
// 12개였을 때 lv1-15-076·lv1-17-289의 13번째 대체 답이 숙제에서 빠져 20개로 늘렸어요. 은행은 check-grammar-alt-duplicate가 이 수를 넘지 않게 봐요. (Claude 12/10)
export const GRAMMAR_ALTERNATES_MAX = 20;
const HEX = /^[0-9a-f]{64}$/;
const QID = /^[A-Za-z0-9_.:-]{1,80}$/;
const dkey = (h) => `gr/d/${h}.json`;
// 지울 후보 가운데 지금 자료·바로 전 자료(정식 rt, 이전 rt, 시험 rtx, 정답 key 모두) 어디에서도 쓰지 않는 해시만 (GPT #848 검수)
export function unused(cands, ...states) {
  const used = new Set(states.flatMap((s) => Object.values((s && s.files) || {}).map((x) => x && x.h)));
  return [...new Set(cands.map((x) => x && x.h).filter((h) => h && HEX.test(h) && !used.has(h)))];
}
const ikey = (cls, h) => `gr/${cls}/${h}`;
const KEYS = ['gr_state', 'gr_sync', 'gr_path', 'gr_want', 'gr_prev', 'gr_keys', 'gr_keys_want', 'gr_keys_budget', 'gr_rt', 'gr_rt_want', 'gr_rt_budget', 'gr_rt_limit', 'gr_clabel_h', 'gr_clabel_v'];
// 개념 이름표(학생 오답 노트를 개념별로 묶어요): 큰 cat 자료를 사이트가 풀지 않도록, 선생님 화면이 cat 을 받은 뒤 개념 이름만 올려요.
// gr_clabel = {개념 id: [이름, 위 개념 id]}, gr_clabel_h = 자료실 판, gr_clabel_v = 자체 제작 개념 판
const CLABEL_MAX = 800;
const OWN_LABELS = new Map(OWN_CONCEPTS.map(({ id, label }) => [id, [label, '']]));

async function grSettings(env) {
  const { results } = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN (${KEYS.map(() => '?').join(',')})`).bind(...KEYS).all();
  const s = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    state: safeParse(s.gr_state, null),
    prev: safeParse(s.gr_prev, null),
    sync: safeParse(s.gr_sync, null),
    path: s.gr_path || '',
    want: int(s.gr_want, 0),
    keys: safeParse(s.gr_keys, null), // 정답 만들기 상황 (엔진이 보내요)
    keysWant: int(s.gr_keys_want, 0), // 원장님이 정답 만들기를 맡긴 때 (0 이면 멈춤)
    keysBudget: int(s.gr_keys_budget, 0), // 쓸 돈 한도 (원)
    rt: safeParse(s.gr_rt, null), // 글자로 새로 만들기 상황 (엔진이 보내요)
    rtWant: int(s.gr_rt_want, 0),
    rtBudget: int(s.gr_rt_budget, 0),
    rtLimit: int(s.gr_rt_limit, 0), // 0 이면 모두, 아니면 시험으로 그 수만큼
    clabelH: s.gr_clabel_h || '',
    clabelV: s.gr_clabel_v || '',
  };
}

// 학생에게 줄 개념 이름표: 문항들의 개념 id 만 골라요 ({id: [이름, 위 개념 id]})
export async function conceptLabels(env, ids) {
  const want = [...new Set(ids)].filter(Boolean);
  if (!want.length) return {};
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'gr_clabel'").first();
  const all = r ? safeParse(r.value, {}) || {} : {};
  const labelOf = (id) => Array.isArray(all[id]) ? all[id] : OWN_LABELS.get(id);
  const out = {};
  for (const id of want) {
    const label = labelOf(id);
    if (label) out[id] = label;
  }
  // 위 개념도 같이 (가장 자세한 개념을 고를 때 써요)
  for (const id of Object.keys(out)) {
    const p = out[id][1];
    if (p && !out[p]) {
      const label = labelOf(p);
      if (label) out[p] = label;
    }
  }
  return out;
}

// 엔진 인사(hello)에 실어 보내요: 자료실 위치, 올리기 요청 시각, 사이트에 있는 자료 파일 해시
// 사진 문항 글자로 새로 만들기는 학교 시험 모양 기준이 든 엔진(1.14.3 이상)만 해요. 옛 엔진은 요청을 못 받아요 (GPT #855 검수)
export const RT_MIN = [1, 14, 3];
// 시작해도 되는 엔진인지: 버전을 모르면 예약하지 않아요 (나중에 지원 엔진이 붙으면 예약이 실려 가요, GPT #855). 막는 까닭을 돌려주고, 괜찮으면 ''
export function rtStartBlock(eng) {
  const v = eng && eng.version;
  if (!v) return '제작 엔진 버전을 아직 확인하지 못했어요. 엔진이 켜져 1.14.3 이상으로 인사한 뒤(보통 30분 안) 시작해 주세요.';
  if (!rtEngineOk(v)) return `제작 엔진이 아직 ${v} 이에요. 1.14.3 이상으로 바뀐 뒤(보통 30분 안) 시작해 주세요.`;
  return '';
}
export function rtEngineOk(version) {
  const p = String(version || '').split('.').map((x) => parseInt(x, 10));
  if (p.length < 3 || p.some((x) => !Number.isFinite(x))) return false;
  for (let i = 0; i < 3; i++) if (p[i] !== RT_MIN[i]) return p[i] > RT_MIN[i];
  return true;
}

export async function grammarHello(env, version) {
  const g = await grSettings(env);
  const rtOk = rtEngineOk(version);
  return { path: g.path, want: g.want, files: g.state ? g.state.files : null, keys: { want: g.keysWant, budget: g.keysBudget }, rt: { want: rtOk ? g.rtWant : 0, budget: g.rtBudget, limit: g.rtLimit } };
}

// ---------------------------------------------------------------- 엔진
function imageType(u8) {
  if (u8.length > 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[8] === 0x57 && u8[9] === 0x45) return 'image/webp';
  if (u8.length > 4 && u8[0] === 0x89 && u8[1] === 0x50) return 'image/png';
  if (u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8) return 'image/jpeg';
  return 'application/octet-stream';
}

export async function handleGrammarEngine(request, env, path) {
  const m = request.method;
  const url = new URL(request.url);
  // 사이트에 이미 있는 그림 (1000개씩)
  if (path === '/api/engine/gr/have' && m === 'GET') {
    const cls = url.searchParams.get('cls') === 't' ? 't' : 'i';
    const r = await env.BUCKET.list({ prefix: `gr/${cls}/`, cursor: url.searchParams.get('cursor') || undefined, limit: 1000 });
    return json({ keys: r.objects.map((o) => o.key.slice(5)), cursor: r.truncated ? r.cursor : '' });
  }
  // 자료 파일 하나 (gzip JSON)
  if (path === '/api/engine/gr/data' && m === 'PUT') {
    const name = url.searchParams.get('name');
    const h = url.searchParams.get('h') || '';
    if (!DATA.includes(name) || !HEX.test(h)) throw new HttpError(400, '자료 이름이나 해시가 올바르지 않아요.');
    const len = int(request.headers.get('Content-Length'), 0);
    if (!len || len > 40 * 1024 * 1024) throw new HttpError(413, '자료 파일이 너무 커요.');
    await env.BUCKET.put(dkey(h), request.body, { httpMetadata: { contentType: 'application/json; charset=utf-8', contentEncoding: 'gzip' } });
    return json({ ok: true });
  }
  // 그림 묶음: [머리 길이 4바이트][머리 JSON [{h, n}]][그림 바이트들]. 보관함이 해시를 다시 맞춰 봐요(sha256)
  if (path === '/api/engine/gr/img' && m === 'POST') {
    const cls = url.searchParams.get('cls') === 't' ? 't' : 'i';
    const len = int(request.headers.get('Content-Length'), 0);
    if (len > 12 * 1024 * 1024) throw new HttpError(413, '그림 묶음이 너무 커요.');
    const buf = await request.arrayBuffer();
    if (buf.byteLength < 4) throw new HttpError(400, '그림 묶음이 비었어요.');
    const hl = new DataView(buf).getUint32(0);
    if (hl > 64 * 1024 || 4 + hl > buf.byteLength) throw new HttpError(400, '그림 묶음 형식이 올바르지 않아요.');
    let head;
    try {
      head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    } catch {
      throw new HttpError(400, '그림 묶음 형식이 올바르지 않아요.');
    }
    if (!Array.isArray(head) || head.length > 40) throw new HttpError(400, '그림 묶음에 그림이 너무 많아요.');
    let off = 4 + hl;
    const parts = [];
    for (const x of head) {
      const n = int(x && x.n, -1);
      if (!x || !HEX.test(x.h) || n < 0 || off + n > buf.byteLength) throw new HttpError(400, '그림 묶음 형식이 올바르지 않아요.');
      parts.push({ h: x.h, u8: new Uint8Array(buf, off, n) });
      off += n;
    }
    for (let i = 0; i < parts.length; i += 6) {
      await Promise.all(
        parts.slice(i, i + 6).map((p) =>
          env.BUCKET.put(ikey(cls, p.h), p.u8, { httpMetadata: { contentType: imageType(p.u8) }, sha256: p.h }).catch(() => {
            throw new HttpError(400, '그림 해시가 맞지 않아요.');
          }),
        ),
      );
    }
    return json({ ok: true, n: parts.length });
  }
  // 새 자료로 바꾸기: 자료 파일이 모두 있는지 보고 바꿔요. 바로 전 자료 파일은 남겨 둬요(열어 둔 화면이 마저 받게)
  if (path === '/api/engine/gr/commit' && m === 'POST') {
    const b = await readJson(request);
    const files = {};
    for (const name of NAMES) {
      const f = b.files && b.files[name];
      if (!f || !HEX.test(f.h)) throw new HttpError(400, `자료 파일(${name})이 없어요.`);
      files[name] = { h: f.h, n: int(f.n, 0), z: int(f.z, 0) };
    }
    const heads = await Promise.all(NAMES.map((name) => env.BUCKET.head(dkey(files[name].h))));
    const lost = NAMES.filter((_, i) => !heads[i]);
    if (lost.length) throw new HttpError(400, `자료 파일이 아직 없어요 (${lost.join(', ')}).`);
    const c = b.counts || {};
    const counts = Object.fromEntries(['q', 'cards', 'concepts', 'groups', 'sources', 'images', 'missing', 'bytes'].map((k) => [k, int(c[k], 0)]));
    const g = await grSettings(env);
    if (g.state && g.state.files && g.state.files.key) files.key = g.state.files.key;
    if (g.state && g.state.files && g.state.files.rt) files.rt = g.state.files.rt;
    if (g.state && g.state.files && g.state.files.rtx) files.rtx = g.state.files.rtx;
    if (g.state && g.state.files && g.state.files.rtn) files.rtn = g.state.files.rtn;
    const state = { files, counts, lib_at: str(b.lib_at, 60), at: now() };
    const same = g.state && NAMES.every((n) => g.state.files[n] && g.state.files[n].h === files[n].h);
    await setSettings(env, { gr_state: JSON.stringify(state), ...(same ? {} : { gr_prev: g.state ? JSON.stringify(g.state) : null }) });
    // 지금 것과 바로 전 것이 아닌 예전 자료 파일은 지워요
    const keep = new Set([...Object.values(files), ...(same ? Object.values((g.prev || {}).files || {}) : Object.values((g.state || {}).files || {}))].map((f) => dkey(f.h)));
    const old = await env.BUCKET.list({ prefix: 'gr/d/', limit: 100 });
    const drop = old.objects.map((o) => o.key).filter((k) => !keep.has(k));
    if (drop.length) await env.BUCKET.delete(drop.slice(0, 40));
    return json({ ok: true });
  }
  // 정답 만들기 소식과 정답 자료 파일 바꾸기 (1.11.0 엔진)
  if (path === '/api/engine/gr/keys' && m === 'POST') {
    const b = await readJson(request);
    const g = await grSettings(env);
    const set = {};
    let gone = [];
    if (b.file) {
      const f = b.file;
      if (!HEX.test(f.h || '')) throw new HttpError(400, '정답 자료 해시가 올바르지 않아요.');
      if (!g.state) throw new HttpError(400, '문법 자료를 먼저 올려 주세요.');
      if (!(await env.BUCKET.head(dkey(f.h)))) throw new HttpError(400, '정답 자료 파일이 아직 없어요.');
      const old = g.state.files.key;
      const next = { ...g.state, files: { ...g.state.files, key: { h: f.h, n: int(f.n, 0), z: int(f.z, 0) } } };
      set.gr_state = JSON.stringify(next);
      // 바로 전 정답 파일 하나만 남기고 그보다 예전 것은 지워요 (열어 둔 화면이 마저 받게)
      if (old && old.h !== f.h) {
        const prev = { ...(g.prev || g.state), files: { ...((g.prev || g.state).files || {}), key: old } };
        set.gr_prev = JSON.stringify(prev);
        gone = unused([g.prev && g.prev.files && g.prev.files.key], next, prev);
      }
    }
    const st = b.stats && typeof b.stats === 'object' ? b.stats : {};
    const num = (v) => Math.max(0, int(v, 0));
    set.gr_keys = JSON.stringify({
      phase: str(st.phase, 20),
      msg: str(st.msg, 300),
      total: num(st.total),
      done: num(st.done),
      src: num(st.src), ai2: num(st.ai2), ai3: num(st.ai3), ai4: num(st.ai4), ai5: num(st.ai5), ai1: num(st.ai1), check: num(st.check), fail: num(st.fail),
      pass: num(st.pass ?? st.pass_no), // 엔진은 pass_no 로 보내요
      inflight: num(st.inflight),
      spent: num(st.spent), // 쓴 돈 (원)
      budget: num(st.budget),
      want: num(st.want),
      at: now(),
    });
    await setSettings(env, set);
    if (gone.length) await env.BUCKET.delete(gone.map(dkey));
    return json({ ok: true });
  }
  // 글자로 새로 만들기 소식과 자료 파일(rt) 바꾸기 (1.13.0 엔진, 원장님 12/4 '사진은 전부 옮겨서 새로 만들어라')
  if (path === '/api/engine/gr/rt' && m === 'POST') {
    const b = await readJson(request);
    const g = await grSettings(env);
    const set = {};
    let gone = [];
    if (b.file) {
      const f = b.file;
      if (!HEX.test(f.h || '')) throw new HttpError(400, '글자 자료 해시가 올바르지 않아요.');
      if (!g.state) throw new HttpError(400, '문법 자료를 먼저 올려 주세요.');
      if (!(await env.BUCKET.head(dkey(f.h)))) throw new HttpError(400, '글자 자료 파일이 아직 없어요.');
      // 시험 돌리기(trial)는 검수용 rtx 로만 바꿔요. 화면이 쓰는 정식 rt 는 그대로 (GPT #848 검수)
      // 정식 rt 가 이미 있으면 만드는 중간 결과는 rtn 에 두고, 끝났을 때(final) rt 로 한 번에 바꿔요: 중간에 멈춰도 있던 추가 문제가 줄지 않아요 (GPT #855)
      const hadRt = !!(g.state.files && g.state.files.rt);
      const name = b.trial ? 'rtx' : b.final || !hadRt ? 'rt' : 'rtn';
      const old = g.state.files[name];
      const next = { ...g.state, files: { ...g.state.files, [name]: { h: f.h, n: int(f.n, 0), z: int(f.z, 0) } } };
      const staged = name === 'rt' && next.files.rtn ? next.files.rtn : null;
      if (staged) delete next.files.rtn;
      set.gr_state = JSON.stringify(next);
      if (old && old.h !== f.h) {
        // 정식(rt)은 바로 전 것을 gr_prev 에 남겨요. 지울 후보: 시험은 바뀐 rtx, 정식은 그보다 예전 rt
        let prev = g.prev;
        if (name === 'rt') {
          prev = { ...(g.prev || g.state), files: { ...((g.prev || g.state).files || {}), rt: old } };
          delete prev.files.rtn;
          set.gr_prev = JSON.stringify(prev);
        }
        gone = unused(name === 'rt' ? [g.prev && g.prev.files && g.prev.files.rt] : [old], next, prev);
      }
      if (staged) gone = [...gone, ...unused([staged], next, set.gr_prev ? JSON.parse(set.gr_prev) : g.prev)];
    }
    const st = b.stats && typeof b.stats === 'object' ? b.stats : {};
    const num = (v) => Math.max(0, int(v, 0));
    set.gr_rt = JSON.stringify({
      phase: str(st.phase, 20),
      msg: str(st.msg, 300),
      total: num(st.total),
      done: num(st.done),
      ok: num(st.ok), ok2: num(st.ok2), drop: num(st.drop), check: num(st.check), dup: num(st.dup), dupc: num(st.dupc),
      pass: num(st.pass ?? st.pass_no),
      inflight: num(st.inflight),
      spent: num(st.spent),
      budget: num(st.budget),
      want: num(st.want),
      limit: num(st.limit),
      at: now(),
    });
    await setSettings(env, set);
    if (gone.length) await env.BUCKET.delete(gone.map(dkey));
    return json({ ok: true });
  }
  // 올리는 상황 (선생님 화면에 보여요)
  if (path === '/api/engine/gr/status' && m === 'POST') {
    const b = await readJson(request);
    const sync = {
      phase: str(b.phase, 20),
      msg: str(b.msg, 300),
      done: int(b.done, 0),
      total: int(b.total, 0),
      bytes: int(b.bytes, 0),
      bytes_total: int(b.bytes_total, 0),
      path: str(b.path, 400),
      want: int(b.want, 0),
      at: now(),
    };
    await setSettings(env, { gr_sync: JSON.stringify(sync) });
    return json({ ok: true });
  }
  return null;
}

// ---------------------------------------------------------------- 그림 (/media/gr/i/<해시>: 로그인한 사람, /media/gr/t/<해시>: 선생님만)
// 문제지 하나에 그림이 수십 장이라 같은 로그인은 몇 분 동안 기억해 둬요
const SEEN = new Map();
export async function serveGrammarFile(request, env, path) {
  const mm = path.match(/^\/media\/gr\/(i|t)\/([0-9a-f]{64})$/);
  if (!mm) throw new HttpError(404, '없는 그림이에요.');
  const token = sessionToken(request);
  const k = `${token}`;
  let role = token ? SEEN.get(k) : null;
  if (role && role.exp < Date.now()) role = null;
  if (!role) {
    const user = await currentUser(request, env);
    requireRole(user);
    if (SEEN.size > 3000) SEEN.clear();
    role = { r: user.role, exp: Date.now() + 5 * 60 * 1000 };
    if (token) SEEN.set(k, role);
  }
  if (mm[1] === 't' && role.r !== 'admin') throw new HttpError(403, '선생님만 볼 수 있어요.');
  return serveObject(request, env, ikey(mm[1], mm[2]), { cache: 'private, max-age=31536000, immutable' });
}

// ---------------------------------------------------------------- 선생님
function cleanOpts(o) {
  const x = o && typeof o === 'object' ? o : {};
  return { minutes: Math.max(0, Math.min(300, int(x.minutes, 0))), note: str(x.note, 200), cols: int(x.cols, 2) === 1 ? 1 : 2 };
}
function cleanIds(list, max = 300) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const x of list) {
    const id = String(x || '');
    if (!QID.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}
// 정답 조각: [소문항, 종류, 정답, [같이 맞는 답], 고친 곳]
const PART_KINDS = ['choice', 'ox', 'word', 'sentence', 'count', 'other'];
function cleanParts(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 30)
    .map((p) => {
      const x = Array.isArray(p) ? p : [];
      const kind = PART_KINDS.includes(x[1]) ? x[1] : 'other';
      const acc = Array.isArray(x[3]) ? x[3].map((a) => str(a, 300)).filter(Boolean).slice(0, GRAMMAR_ALTERNATES_MAX) : [];
      return [str(x[0], 20), kind, str(x[2], 600), acc, str(x[4], 300)];
    })
    .filter((p) => p[2]);
}
const setRow = (r) => ({ id: r.id, title: r.title, n: r.n, opts: cleanOpts(safeParse(r.opts, {})), by: r.by_name || '', created_at: r.created_at, updated_at: r.updated_at });

export async function handleGrammarAdmin(request, env, path, user) {
  if (path !== '/api/admin/gr' && !path.startsWith('/api/admin/gr/')) return null;
  const m = request.method;
  const url = new URL(request.url);
  const owner = isOwner(user);
  let mm;

  if (path === '/api/admin/gr' && m === 'GET') {
    const g = await grSettings(env);
    const s = await getSettings(env);
    const files = g.state ? { ...g.state.files } : null;
    if (files && !owner) delete files.src;
    const sync = g.sync ? { ...g.sync } : null;
    if (sync && !owner) delete sync.path;
    return json({
      owner,
      state: g.state ? { files, counts: g.state.counts, lib_at: g.state.lib_at, at: g.state.at } : null,
      sync,
      want: g.want,
      path: owner ? g.path : undefined,
      keys: g.keys,
      keys_want: g.keysWant,
      keys_budget: g.keysBudget,
      rt: g.rt,
      rt_want: g.rtWant,
      rt_budget: g.rtBudget,
      rt_limit: g.rtLimit,
      clabel_h: g.clabelH,
      clabel_v: g.clabelV,
      engine: { last_seen: s.engine_last_seen, version: (s.engine_info && s.engine_info.version) || '' },
      academy: { name: s.academy_name, logo: logoUrl(s), header: s.header_text },
    });
  }

  // 자료 파일: 해시가 지금 것이나 바로 전 것과 같아야 줘요. 바뀌지 않으니 브라우저가 오래 기억해요
  if ((mm = path.match(/^\/api\/admin\/gr\/d\/([a-z]+)$/)) && m === 'GET') {
    const name = mm[1];
    if (!DATA.includes(name)) throw new HttpError(404, '없는 자료예요.');
    if (name === 'src') requireOwner(user);
    const h = url.searchParams.get('h') || '';
    const g = await grSettings(env);
    const ok = [g.state, g.prev].some((s) => s && s.files && s.files[name] && s.files[name].h === h);
    if (!ok) throw new HttpError(404, '자료가 바뀌었어요. 화면을 새로 고쳐 주세요.', 'stale');
    const o = await env.BUCKET.get(dkey(h));
    if (!o) throw new HttpError(404, '자료 파일이 없어요.');
    return new Response(o.body, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', 'Cache-Control': 'private, max-age=31536000, immutable', ETag: o.httpEtag },
      encodeBody: 'manual',
    });
  }

  // 개념 이름표 올리기: 선생님 화면이 지금 cat 을 받은 뒤 사이트에 이름표가 없거나 예전 것이면 보내요
  if (path === '/api/admin/gr/clabel' && m === 'POST') {
    const b = await readJson(request);
    const g = await grSettings(env);
    const cur = g.state && g.state.files && g.state.files.cat ? g.state.files.cat.h : '';
    const version = b.v === undefined ? '' : b.v;
    if (!cur || b.h !== cur || (b.v !== undefined && version !== OWN_CONCEPTS_REV)) {
      throw new HttpError(409, '문법 자료가 바뀌었어요. 화면을 새로 고쳐 주세요.', 'stale');
    }
    if (g.clabelH === cur && (!version || g.clabelV === version)) return json({ ok: true, same: true });
    const src = b.m && typeof b.m === 'object' && !Array.isArray(b.m) ? b.m : {};
    const out = {};
    let n = 0;
    for (const [id, v] of Object.entries(src)) {
      if (n >= CLABEL_MAX) break;
      if (!QID.test(id) || !Array.isArray(v)) continue;
      const label = str(v[0], 80);
      if (!label) continue;
      const p = str(v[1], 80);
      out[id] = [label, QID.test(p) ? p : ''];
      n++;
    }
    if (!n) throw new HttpError(400, '개념 이름이 없어요.');
    // 자료실 판이 그사이 바뀌거나 다른 교사가 같은 이름표를 먼저 올렸으면 건너뛰어요.
    const saved = await env.DB.prepare(
      `WITH labels(key, value) AS (VALUES ('gr_clabel', ?), ('gr_clabel_h', ?), ('gr_clabel_v', ?))
       INSERT INTO settings (key, value)
       SELECT key, value FROM labels
        WHERE (SELECT CASE WHEN json_valid(value) THEN json_extract(value, '$.files.cat.h') END FROM settings WHERE key = 'gr_state') = ?
          AND (COALESCE((SELECT value FROM settings WHERE key = 'gr_clabel_h'), '') <> ?
            OR (? <> '' AND COALESCE((SELECT value FROM settings WHERE key = 'gr_clabel_v'), '') <> ?))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).bind(JSON.stringify(out), cur, version, cur, cur, version, version).run();
    if (!saved.meta?.changes) return json({ ok: true, same: true });
    return json({ ok: true, n });
  }

  // 자료실 위치 정하기와 다시 올리기 (원장님만: 엔진 연결과 같은 설정이에요)
  if (path === '/api/admin/gr/path' && m === 'PUT') {
    requireOwner(user);
    const b = await readJson(request);
    const p = str(b.path, 400).replace(/^"+|"+$/g, '');
    await setSettings(env, { gr_path: p, gr_want: String(now()) });
    return json({ ok: true, path: p });
  }
  if (path === '/api/admin/gr/sync' && m === 'POST') {
    requireOwner(user);
    await setSettings(env, { gr_want: String(now()) });
    return json({ ok: true });
  }

  // 정답 만들기 맡기기와 멈추기 (원장님만: Claude API 값이 들어요). budget 은 쓸 돈 한도(원)
  if (path === '/api/admin/gr/keys/start' && m === 'POST') {
    requireOwner(user);
    const b = await readJson(request);
    const budget = Math.max(10000, Math.min(500000, int(b.budget, 120000)));
    await setSettings(env, { gr_keys_want: String(now()), gr_keys_budget: String(budget) });
    return json({ ok: true, budget });
  }
  // 사진 문항을 글자로 새로 만들기 맡기기와 멈추기 (원장님만). limit: 시험으로 그 수만큼(0 이면 모두)
  if (path === '/api/admin/gr/rt/start' && m === 'POST') {
    requireOwner(user);
    const eng = (await getSettings(env)).engine_info;
    const block = rtStartBlock(eng);
    if (block) throw new HttpError(409, block);
    const b = await readJson(request);
    const budget = Math.max(10000, Math.min(1000000, int(b.budget, 300000)));
    const limit = Math.max(0, Math.min(100000, int(b.limit, 0)));
    await setSettings(env, { gr_rt_want: String(now()), gr_rt_budget: String(budget), gr_rt_limit: String(limit) });
    return json({ ok: true, budget, limit });
  }
  if (path === '/api/admin/gr/rt/stop' && m === 'POST') {
    requireOwner(user);
    await setSettings(env, { gr_rt_want: '0' });
    return json({ ok: true });
  }
  if (path === '/api/admin/gr/keys/stop' && m === 'POST') {
    requireOwner(user);
    await setSettings(env, { gr_keys_want: '0' });
    return json({ ok: true });
  }
  // 선생님이 확인하거나 고친 정답
  if (path === '/api/admin/gr/keyfix' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT k.qid, k.parts, k.work, k.kind, k.at, u.name AS by_name FROM gr_key k LEFT JOIN users u ON u.id = k.by_id').all();
    return json({ fix: results.map((r) => [r.qid, safeParse(r.parts, []), r.work || '', r.kind, r.at, r.by_name || '']) });
  }
  if (path === '/api/admin/gr/keyfix' && m === 'POST') {
    const b = await readJson(request);
    const qid = String(b.qid || '');
    if (!QID.test(qid)) throw new HttpError(400, '문항을 알 수 없어요.');
    const kind = KEY_KIND.includes(b.kind) ? b.kind : 'edit';
    const parts = cleanParts(b.parts);
    if (!parts.length) throw new HttpError(400, '정답을 적어 주세요.');
    // 선생님이 정답을 정하면 학생이 '정답이 이상해요'로 알린 것도 같이 닫아요 (0029)
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO gr_key (qid, parts, work, kind, by_id, at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(qid) DO UPDATE SET parts = excluded.parts, work = excluded.work, kind = excluded.kind, by_id = excluded.by_id, at = excluded.at`,
      ).bind(qid, JSON.stringify(parts), str(b.work, GRAMMAR_EXPLANATION_MAX), kind, user.id, now()),
      closeGrammarFlags(env, qid, kind === 'edit', user.id),
    ]);
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/api\/admin\/gr\/keyfix\/([A-Za-z0-9_.:-]{1,80})$/)) && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM gr_key WHERE qid = ?').bind(mm[1]).run();
    return json({ ok: true });
  }

  // 개념으로 만든 강의 (강의 options.gr_cid). 강의 수가 적어서 그대로 훑어요
  if (path === '/api/admin/gr/lecs' && m === 'GET') {
    const { results } = await env.DB.prepare(
      "SELECT id, title, status, json_extract(options, '$.gr_cid') AS cid FROM lectures WHERE options LIKE '%\"gr_cid\"%' ORDER BY id DESC LIMIT 400",
    ).all();
    return json({ lecs: results.filter((r) => r.cid).map((r) => ({ id: r.id, title: r.title || '', status: r.status, cid: r.cid })) });
  }
  // 좋은 문제와 삭제 표시
  if (path === '/api/admin/gr/cur' && m === 'GET') {
    // 글자로 고쳐 쓴 문제(0035)도 같이 줘요. 따로 물으면 화면이 한 번 더 기다려요
    const [a, t, k] = await env.DB.batch([env.DB.prepare('SELECT qid, fav, del FROM gr_cur'), env.DB.prepare('SELECT qid, body FROM gr_txt'), env.DB.prepare('SELECT kind, key, body FROM gr_book')]);
    return json({ cur: a.results.map((r) => [r.qid, r.fav, r.del]), txt: t.results.map((r) => [r.qid, r.body]), book: k.results.map((r) => [r.kind, r.key, r.body]) });
  }
  // 교재 고치기 (0036): 개념 정리(note)와 문제집 문제(work)를 선생님이 고친 글. 비워서 보내면 처음 글로 돌아가요
  if (path === '/api/admin/gr/book' && m === 'POST') {
    const b = await readJson(request);
    const kind = b.kind === 'work' ? 'work' : b.kind === 'note' ? 'note' : '';
    const key = String(b.key || '');
    if (!kind || !QID.test(key)) throw new HttpError(400, '무엇을 고칠지 알 수 없어요.');
    const body = String(b.body || '').replace(/\r/g, '').trim().slice(0, 20000);
    if (!body) await env.DB.prepare('DELETE FROM gr_book WHERE kind = ? AND key = ?').bind(kind, key).run();
    else
      await env.DB.prepare('INSERT INTO gr_book (kind, key, body, by_id, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, key) DO UPDATE SET body = excluded.body, by_id = excluded.by_id, at = excluded.at')
        .bind(kind, key, body, int(user.id, 0), now())
        .run();
    return json({ ok: true, body });
  }
  // 교재 글 한꺼번에 넣기 (다른 학원에서 받은 교재 글 꾸러미): 원장님만. 개념 정리(note), 문제집(work), 개념 이름표(label)
  if (path === '/api/admin/gr/book-import' && m === 'POST') {
    requireOwner(user);
    const b = await readJson(request);
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length) throw new HttpError(400, '넣을 교재 글이 없어요.');
    if (rows.length > 3000) throw new HttpError(400, '한 번에 3000줄까지 넣을 수 있어요.');
    const at = now();
    const uid = int(user.id, 0);
    const st = [];
    let n = 0;
    for (const r of rows) {
      if (!Array.isArray(r)) continue;
      const kind = r[0] === 'work' || r[0] === 'note' || r[0] === 'label' ? r[0] : '';
      const key = String(r[1] || '');
      const body = String(r[2] || '').replace(/\r/g, '').trim().slice(0, kind === 'label' ? 80 : 20000);
      if (!kind || !QID.test(key) || !body) continue;
      st.push(env.DB.prepare('INSERT INTO gr_book (kind, key, body, by_id, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, key) DO UPDATE SET body = excluded.body, by_id = excluded.by_id, at = excluded.at').bind(kind, key, body, uid, at));
      n++;
    }
    if (!n) throw new HttpError(400, '넣을 수 있는 교재 글이 없어요. 아이비 그래머 교재 글 파일이 맞는지 확인해 주세요.');
    for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
    return json({ ok: true, n });
  }
  // 이상한 문제를 글자로 고쳐 쓰기: 그림 대신 이 글을 보여 줘요. 비워서 보내면 원래 그림으로 돌아가요
  if (path === '/api/admin/gr/txt' && m === 'POST') {
    const b = await readJson(request);
    const qid = String(b.qid || '');
    if (!QID.test(qid)) throw new HttpError(400, '문항을 알 수 없어요.');
    const body = String(b.body || '').replace(/\r/g, '').trim().slice(0, 3000);
    if (!body) await env.DB.prepare('DELETE FROM gr_txt WHERE qid = ?').bind(qid).run();
    else
      await env.DB.prepare('INSERT INTO gr_txt (qid, body, by_id, at) VALUES (?, ?, ?, ?) ON CONFLICT(qid) DO UPDATE SET body = excluded.body, by_id = excluded.by_id, at = excluded.at')
        .bind(qid, body, int(user.id, 0), now())
        .run();
    return json({ ok: true, body });
  }
  if (path === '/api/admin/gr/cur' && m === 'POST') {
    const b = await readJson(request);
    const ids = cleanIds(b.ids, 500);
    const act = String(b.act || '');
    const set = { fav: 'fav = 1', unfav: 'fav = 0', del: `del = ${now()}`, restore: 'del = 0' }[act];
    if (!set) throw new HttpError(400, '무엇을 할지 알 수 없어요.');
    if (!ids.length) throw new HttpError(400, '문항을 골라 주세요.');
    const col = act === 'fav' || act === 'unfav' ? 'fav' : 'del';
    const val = set.split(' = ')[1];
    const t = now();
    const uid = int(user.id, 0);
    const stmts = [];
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO gr_cur (qid, ${col}, by_id, at) VALUES ${part.map(() => `(?, ${val}, ${uid}, ${t})`).join(', ')}
            ON CONFLICT(qid) DO UPDATE SET ${col} = excluded.${col}, by_id = excluded.by_id, at = excluded.at`,
        ).bind(...part),
      );
    }
    await env.DB.batch(stmts);
    return json({ ok: true, n: ids.length });
  }

  // 만든 문제지 (고른 문항과 차례)
  if (path === '/api/admin/gr/sets' && m === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT s.id, s.title, json_array_length(s.qids) AS n, s.opts, s.created_at, s.updated_at, u.name AS by_name
         FROM gr_sets s LEFT JOIN users u ON u.id = s.created_by ORDER BY s.updated_at DESC LIMIT 300`,
    ).all();
    return json({ sets: results.map(setRow) });
  }
  if (path === '/api/admin/gr/sets' && m === 'POST') {
    const b = await readJson(request);
    const qids = cleanIds(b.qids);
    if (!qids.length) throw new HttpError(400, '문항을 하나 이상 담아 주세요.');
    const title = str(b.title, 80) || '문법 문제지';
    const r = await env.DB.prepare('INSERT INTO gr_sets (title, qids, opts, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(title, JSON.stringify(qids), JSON.stringify(cleanOpts(b.opts)), user.id, now(), now())
      .first();
    return json({ ok: true, id: r.id });
  }
  if ((mm = path.match(/^\/api\/admin\/gr\/sets\/(\d+)$/))) {
    const id = int(mm[1]);
    const row = await env.DB.prepare('SELECT s.*, u.name AS by_name FROM gr_sets s LEFT JOIN users u ON u.id = s.created_by WHERE s.id = ?').bind(id).first();
    if (!row) throw new HttpError(404, '문제지를 찾을 수 없어요.');
    if (m === 'GET') return json({ set: { ...setRow({ ...row, n: (safeParse(row.qids, []) || []).length }), qids: safeParse(row.qids, []) || [] } });
    if (m === 'PUT') {
      const b = await readJson(request);
      const qids = b.qids !== undefined ? cleanIds(b.qids) : safeParse(row.qids, []);
      if (!qids.length) throw new HttpError(400, '문항을 하나 이상 담아 주세요.');
      await env.DB.prepare('UPDATE gr_sets SET title = ?, qids = ?, opts = ?, updated_at = ? WHERE id = ?')
        .bind(b.title !== undefined ? str(b.title, 80) || row.title : row.title, JSON.stringify(qids), JSON.stringify(b.opts !== undefined ? cleanOpts(b.opts) : cleanOpts(safeParse(row.opts, {}))), now(), id)
        .run();
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM gr_sets WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }
  return null;
}
