import { HttpError, json, readJson, str, int, now, getSettings, setSettings, sha256Hex, safeEqual, safeParse, cleanStyle, callText, engineOptions, LECTURE_KINDS, SOLVE_DEFAULT, asgFor } from './util.js';
import { serveObject } from './media.js';
import { cleanQuiz } from './quiz.js';
import { cleanBankItem, queueFirstBank, ensureHomework, bankRows } from './bank.js';
import { ltTaskPayload, ltTaskDone, ltTaskFailed } from './api_lt.js';
import { listenTaskPayload, listenTaskDone, listenTaskFailed } from './api_listen.js';
import { askTaskPayload, askTaskDone } from './api_voca.js';
import { grammarHello } from './api_grammar.js';
import { backupHello } from './api_backup.js';
import { chunkCount } from './api_chunks.js';

export async function engineAuth(request, env) {
  const h = request.headers.get('Authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) return false;
  const s = await getSettings(env);
  if (!s.engine_token_hash) return false;
  return safeEqual(await sha256Hex(token), s.engine_token_hash);
}

// 엔진이 일하다 멈춘 작업(꺼짐, 잠듦, 인터넷 끊김)은 다시 줄을 세워요.
// 1.6.2 엔진부터는 일하는 동안 1분마다 소식을 보내서(beat) 10분 넘게 소식이 없으면 멈춘 것으로 봐요. 예전 엔진은 3시간을 기다려요
const STALE = 3 * 3600;
const BEAT_STALE = 10 * 60;
// 같은 작업이 세 번 멈추면 실패로 바꿔요 (엔진이 계속 꺼지는 작업을 끝없이 다시 하지 않게). 선생님이 다시 시도하면 처음부터 세요
const MAX_TRIES = 3;
const STUCK_MSG = '제작 엔진이 일하다 세 번 멈췄어요. 학원 PC를 확인하고 다시 시도해 주세요.';
// 듣기 평가(1.9.0 엔진부터): listen_build 음원 받아 적어 문항 나누기와 정답 읽기, listen_tts 음원 만들기, listen_check 학생 녹음 확인
// 단어 자료(1.9.0): claude_json 선생님 화면이 Claude 에게 묻는 글 (예문 해석, PDF 단어 뽑기, 뜻 채우기)
const TASK_KINDS = ['transcribe', 'summarize', 'quiz', 'bank', 'read', 'ltwrite', 'listen_check', 'listen_build', 'listen_tts', 'listen_fetch', 'claude_json'];
const NO_LECTURE = ['read', 'ltwrite', 'listen_check', 'listen_build', 'listen_tts', 'listen_fetch', 'claude_json'];
// 예전 엔진은 무슨 작업을 할 수 있는지 알려 주지 않아요. 그때는 자막·요약만 줘요 (확인 문제는 1.1.8부터, 문제 은행과 사진 읽기는 1.3.0부터, 레벨테스트 라이팅 채점은 1.5.0부터)
const OLD_ENGINE_KINDS = ['transcribe', 'summarize'];
const round2 = (x) => Math.round(Number(x) * 100) / 100;

// Claude API 크레딧이 없을 때 (1.6.4 엔진부터): 엔진은 그 일을 실패로 두지 않고 /wait 로 다시 줄을 세운 뒤,
// 크레딧이 다시 생길 때까지 Claude 가 필요 없는 일(영상 만들기, 자막)만 받아 가요 (/next 에 wait: 'credit').
// 크레딧이 다시 생기거나 엔진을 새로 켜면 /next 에 resume 을 보내요. 그때 크레딧 때문에 실패했던 예전 작업(1.6.3까지)도 다시 줄 세워요
export const CREDIT_WAIT_MSG = 'Claude API 크레딧 충전을 기다리는 중';
const CREDIT_ERR = '%Claude API 크레딧이 없어요%';
const CLAUDE_TASKS = ['summarize', 'quiz', 'bank', 'read', 'ltwrite', 'listen_build', 'claude_json'];
const REQUEUE_DAYS = 7;

// 크레딧이 없어서 실패한 최근 7일 안의 강의 대본, 요약, 확인 문제, 문제 은행을 다시 줄 세워요.
// 사진 읽기와 레벨테스트 채점은 선생님이 이미 다른 길로 갔을 수 있어서 그대로 둬요.
// 같은 강의에 더 새 작업이 있거나(선생님이 다시 시도) 확인 문제가 이미 있으면 그 작업도 그대로 둬요
function requeueCredit(env, msg) {
  const since = now() - REQUEUE_DAYS * 86400;
  return [
    env.DB.prepare(
      `UPDATE lectures SET status = 'queued', error = NULL, progress = 0, progress_msg = ?, engine_tries = 0, updated_at = ?
        WHERE status = 'failed' AND error LIKE ? AND updated_at > ?`,
    ).bind(msg, now(), CREDIT_ERR, since),
    env.DB.prepare(
      `UPDATE tasks SET status = 'queued', error = NULL, claimed_at = NULL, progress = 0, progress_msg = ?, tries = 0, updated_at = ?
        WHERE status = 'failed' AND error LIKE ? AND updated_at > ? AND kind IN ('summarize','quiz','bank')
          AND EXISTS (SELECT 1 FROM lectures l WHERE l.id = tasks.lecture_id AND (tasks.kind <> 'quiz' OR l.quiz IS NULL))
          AND NOT EXISTS (SELECT 1 FROM tasks n WHERE n.lecture_id = tasks.lecture_id AND n.kind = tasks.kind AND n.id > tasks.id)`,
    ).bind(msg, now(), CREDIT_ERR, since),
  ];
}

// 크레딧을 기다리는 동안 줄에 선 Claude 일(대본, 요약, 문제, 사진 읽기, 라이팅 채점)에 까닭을 적어 두고, 다시 생기면 지워요
function markCredit(env, on) {
  if (!on) {
    return [
      env.DB.prepare("UPDATE lectures SET progress_msg = NULL WHERE status = 'queued' AND progress_msg = ?").bind(CREDIT_WAIT_MSG),
      env.DB.prepare("UPDATE tasks SET progress_msg = NULL WHERE status = 'queued' AND progress_msg = ?").bind(CREDIT_WAIT_MSG),
    ];
  }
  return [
    env.DB.prepare("UPDATE lectures SET progress_msg = ? WHERE status = 'queued' AND progress_msg IS NOT ?").bind(CREDIT_WAIT_MSG, CREDIT_WAIT_MSG),
    env.DB.prepare(`UPDATE tasks SET progress_msg = ? WHERE status = 'queued' AND kind IN (${CLAUDE_TASKS.map(() => '?').join(',')}) AND progress_msg IS NOT ?`).bind(
      CREDIT_WAIT_MSG,
      ...CLAUDE_TASKS,
      CREDIT_WAIT_MSG,
    ),
  ];
}

// 강의를 만든 목소리 정보 (이름 목소리를 같은 목소리로 만들 때 써요). 비밀 키는 들어 있지 않아요.
export function voiceOf(raw) {
  const v = safeParse(raw, null);
  if (!v || typeof v !== 'object' || !/^[0-9a-f]{8,40}$/.test(String(v.k || ''))) return null;
  return v;
}

function cleanVoice(v) {
  if (!v || typeof v !== 'object') return null;
  const k = str(v.k, 40);
  if (!/^[0-9a-f]{8,40}$/.test(k)) return null;
  const out = { k, provider: str(v.provider, 20), voice: str(v.voice, 80), model: str(v.model, 60), speed: Number(v.speed) || 1, tone: v.tone === 'jondaet' ? 'jondaet' : 'banmal', label: str(v.label, 80) };
  if (v.style) out.style = str(v.style, 300);
  return out;
}

function cleanSlots(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 60)
    .map((x) => ({ t: round2(x && x.t), d: round2(x && x.d) }))
    .filter((x) => Number.isFinite(x.t) && x.t >= 0 && x.d > 0 && x.d < 5);
}

// AI 강의의 목차 (단계 시작 시간). 선생님이 고친 목차가 있으면 건드리지 않아요.
function cleanChapters(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list.slice(0, 60)) {
    const t = round2(x && x.t);
    const title = str(x && x.title, 60);
    if (!Number.isFinite(t) || t < 0 || !title) continue;
    if (out.length && out[out.length - 1].t >= t) continue;
    out.push({ t, title });
  }
  return out;
}

// renderOnly: Claude API 크레딧을 기다리는 엔진에는 영상 만들기만 줘요 (대본은 Claude 가 써요)
// 강의 종류 (options.kind). 1.7.0 엔진은 만들 줄 아는 종류를 lkinds 로 알려 줘요.
// 그보다 오래된 엔진은 지문 강의 종류만 받고, 문제·대화문·문법 강의는 새 엔진이 올 때까지 줄에 남겨 둬요
const OLD_ENGINE_LKINDS = ['hs_text', 'hs_naesin', 'ms_text', 'ms_naesin'];
// 강의 옵션 가운데 새 엔진만 아는 것 (1.8.0, lfeat): 내 설명 영상이나 녹음(explain), 참고 풀이(ref).
// 모르는 엔진이 만들면 그 자료를 빼고 만들어 버려서, 아는 엔진이 올 때까지 남겨 둬요
const LECTURE_FEATS = ['explain', 'ref'];
const KIND_SQL = "CASE WHEN json_valid(options) THEN json_extract(options, '$.kind') END";
const featSql = (f) => `CASE WHEN json_valid(options) THEN json_extract(options, '$.${f}') END`;
const NEED_NEW_ENGINE = '이 강의는 새 제작 엔진이 만들어요. 엔진이 스스로 새 버전으로 바뀌면 바로 만들어요 (엔진 화면의 새 버전 확인을 눌러도 돼요).';

async function claimLecture(env, renderOnly, lkinds, noFeat = []) {
  const ok = (lkinds.length ? `(${KIND_SQL} IS NULL OR ${KIND_SQL} IN (${lkinds.map(() => '?').join(',')}))` : `${KIND_SQL} IS NULL`) + noFeat.map((f) => ` AND ${featSql(f)} IS NULL`).join('');
  return env.DB.prepare(
    `UPDATE lectures SET status = CASE status WHEN 'queued' THEN 'scripting' ELSE 'rendering' END,
            engine_claimed_at = ?, progress = 0, progress_msg = '작업을 시작했어요', updated_at = ?
      WHERE id = (SELECT id FROM lectures WHERE ${renderOnly ? "status = 'render_queued'" : `(status = 'render_queued' OR (status = 'queued' AND ${ok}))`} ORDER BY updated_at LIMIT 1)
      RETURNING *`,
  )
    .bind(now(), now(), ...(renderOnly ? [] : lkinds))
    .first();
}

async function claimTask(env, kinds) {
  const ok = kinds.filter((k) => TASK_KINDS.includes(k));
  if (!ok.length) return null;
  for (let i = 0; i < 5; i++) {
    const t = await env.DB.prepare(
      `UPDATE tasks SET status = 'running', claimed_at = ?, progress = 0, progress_msg = '작업을 시작했어요', updated_at = ?
        WHERE id = (SELECT id FROM tasks WHERE status = 'queued' AND kind IN (${ok.map(() => '?').join(',')})
                     ORDER BY CASE WHEN kind IN ('read', 'listen_check', 'claude_json') THEN 0 WHEN kind = 'ltwrite' THEN 1 WHEN payload LIKE '%"backfill":true%' THEN 3 ELSE 2 END, created_at LIMIT 1)
        RETURNING *`,
    )
      .bind(now(), now(), ...ok)
      .first();
    if (!t) return null;
    if (NO_LECTURE.includes(t.kind)) return { t, l: null };
    const l = await env.DB.prepare('SELECT * FROM lectures WHERE id = ?').bind(t.lecture_id).first();
    if (l) return { t, l };
    await env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(t.id).run();
  }
  return null;
}

// 크레딧 없이 할 수 있는 듣기 만들기 하나 받기: 음원은 있고 문제지(paper_key), 대본(files.script), 정답(files.answer) PDF 가 없는 듣기예요.
// 엔진(listen.build)은 PDF 가 없으면 Claude 를 쓰지 않고 지금 문항과 대본으로 시간만 맞춰요. 이 길이 고장 나도 다른 일은 계속 받게 오류는 삼켜요
async function claimListenNoClaude(env) {
  try {
    const t = await env.DB.prepare(
      `UPDATE tasks SET status = 'running', claimed_at = ?, progress = 0, progress_msg = '작업을 시작했어요', updated_at = ?
        WHERE id = (SELECT q.id FROM tasks q JOIN listen_tests lt ON lt.id = json_extract(q.payload, '$.test')
                     WHERE q.status = 'queued' AND q.kind = 'listen_build' AND lt.audio_key IS NOT NULL AND lt.paper_key IS NULL AND json_valid(lt.data)
                       AND json_extract(lt.data, '$.files.script') IS NULL AND json_extract(lt.data, '$.files.answer') IS NULL
                     ORDER BY q.created_at, q.id LIMIT 1)
        RETURNING *`,
    )
      .bind(now(), now())
      .first();
    return t ? { t, l: null } : null;
  } catch (e) {
    console.error('claimListenNoClaude', e);
    return null;
  }
}

export async function queueQuiz(env, lectureId) {
  const l = await env.DB.prepare('SELECT quiz IS NOT NULL AS has_quiz FROM lectures WHERE id = ?').bind(lectureId).first();
  if (!l || l.has_quiz) return null;
  const busy = await env.DB.prepare("SELECT id FROM tasks WHERE lecture_id = ? AND kind = 'quiz' AND status IN ('queued','running')").bind(lectureId).first();
  if (busy) return null;
  return env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, created_at, updated_at) VALUES ('quiz', ?, 'queued', ?, ?)").bind(lectureId, now() + 2, now());
}

export async function handleEngine(request, env, path) {
  const m = request.method;
  let mm;
  if (path === '/api/engine/hello' && m === 'POST') {
    const b = await readJson(request);
    // wait: 'credit' 이면 Claude API 크레딧을 기다리는 중이에요 (1.6.4). 강의실 화면이 충전 안내를 보여 줘요
    const info = { version: str(b.version, 40), status: str(b.status, 200), voice: str(b.voice, 80), host: str(b.host, 80) };
    if (b.wait === 'credit') info.wait = 'credit';
    await setSettings(env, { engine_last_seen: now(), engine_info: JSON.stringify(info) });
    const s = await getSettings(env);
    return json({
      academy_name: s.academy_name,
      header_text: s.header_text,
      has_logo: !!s.logo_key,
      default_minutes: s.default_minutes,
      default_tone: s.default_tone,
      board_style: cleanStyle(s.board_style),
      // 모의고사 풀이 기준 (1.8.0 엔진부터 써요)
      solve_rules: s.solve_rules || SOLVE_DEFAULT,
      // 아이비 그래머 (1.10.0 엔진부터): 영문법 자료실 위치, 올리기 요청 시각, 사이트에 있는 자료 파일
      grammar: await grammarHello(env, info.version),
      // 기록 백업 (1.11.6 엔진부터): 마지막 백업이 일주일 넘었으면 want. 엔진이 학원 PC 에 내려받아 둬요 (api_backup.js)
      backup: await backupHello(env),
    });
  }
  if (path === '/api/engine/logo' && m === 'GET') {
    const s = await getSettings(env);
    if (!s.logo_key) throw new HttpError(404, '로고가 없어요.');
    return serveObject(request, env, s.logo_key, { cache: 'no-store' });
  }

  // ---------------------------------------------------------------- 다음 일 받기 (강의 먼저, 그다음 자막·요약)
  if (path === '/api/engine/next' && m === 'POST') {
    const nb = await readJson(request);
    const credit = nb.wait === 'credit';
    const kinds = (Array.isArray(nb.kinds) ? nb.kinds.map((k) => String(k)) : OLD_ENGINE_KINDS).filter((k) => !(credit && CLAUDE_TASKS.includes(k)));
    const lkinds = (Array.isArray(nb.lkinds) ? nb.lkinds.map((k) => String(k)) : OLD_ENGINE_LKINDS).filter((k) => LECTURE_KINDS.includes(k));
    const missing = LECTURE_KINDS.filter((k) => !lkinds.includes(k));
    const lfeat = Array.isArray(nb.lfeat) ? nb.lfeat.map((k) => String(k)) : [];
    const noFeat = LECTURE_FEATS.filter((f) => !lfeat.includes(f));
    // 이 엔진이 못 만드는 강의: 모르는 종류이거나 모르는 자료(내 설명, 참고 풀이)가 있는 강의
    const blocked = [...(missing.length ? [`${KIND_SQL} IN (${missing.map(() => '?').join(',')})`] : []), ...noFeat.map((f) => `${featSql(f)} IS NOT NULL`)];
    await setSettings(env, { engine_last_seen: now() });
    const stale = now() - (Number(nb.beat) > 0 ? BEAT_STALE : STALE);
    // 세 번째로 멈춘 레벨테스트 라이팅 채점은 응시를 선생님 확인으로 돌려요 (실패로 바꾸기 전에 찾아 둬요)
    const ltStuck = (await env.DB.prepare("SELECT * FROM tasks WHERE kind = 'ltwrite' AND status = 'running' AND claimed_at < ? AND tries >= ?").bind(stale, MAX_TRIES - 1).all()).results;
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE lectures SET status = 'failed', error = ?, progress_msg = NULL, updated_at = ?
          WHERE status IN ('scripting','rendering') AND engine_claimed_at < ? AND engine_tries >= ?`,
      ).bind(STUCK_MSG, now(), stale, MAX_TRIES - 1),
      env.DB.prepare(
        `UPDATE lectures SET status = CASE status WHEN 'scripting' THEN 'queued' ELSE 'render_queued' END, engine_tries = engine_tries + 1, progress = 0,
                progress_msg = '제작 엔진이 멈춰서 다시 차례를 기다려요', updated_at = ?
          WHERE status IN ('scripting','rendering') AND engine_claimed_at < ?`,
      ).bind(now(), stale),
      env.DB.prepare("UPDATE tasks SET status = 'failed', error = ?, progress_msg = NULL, updated_at = ? WHERE status = 'running' AND claimed_at < ? AND tries >= ?").bind(STUCK_MSG, now(), stale, MAX_TRIES - 1),
      env.DB.prepare("UPDATE tasks SET status = 'queued', tries = tries + 1, progress = 0, progress_msg = NULL, updated_at = ? WHERE status = 'running' AND claimed_at < ?").bind(now(), stale),
      // 엔진을 새로 켰거나 크레딧이 다시 생겼어요: 크레딧 때문에 실패한 작업을 다시 줄 세우고 기다림 표시를 지워요
      ...(nb.resume && !credit ? [...requeueCredit(env, null), ...markCredit(env, false)] : []),
      // 크레딧을 기다리는 중: 그사이 새로 줄을 선 Claude 일에도 까닭을 적어 둬요
      ...(credit ? markCredit(env, true) : []),
      // 이 엔진이 못 만드는 종류의 강의에는 새 엔진을 기다린다고 적어 둬요
      ...(blocked.length
        ? [env.DB.prepare(`UPDATE lectures SET progress_msg = ? WHERE status = 'queued' AND (${blocked.join(' OR ')}) AND COALESCE(progress_msg, '') != ?`).bind(NEED_NEW_ENGINE, ...missing, NEED_NEW_ENGINE)]
        : []),
    ]);
    for (const t of ltStuck) await ltTaskFailed(env, t);
    // 학생 녹음 확인과 선생님이 기다리는 단어 자료 묻기는 금방 끝나서 강의보다 먼저 해요
    const quickKinds = ['listen_check', 'claude_json'].filter((k) => kinds.includes(k));
    const quick = quickKinds.length ? await claimTask(env, quickKinds) : null;
    const row = quick ? null : await claimLecture(env, credit, lkinds, noFeat);
    if (row) {
      const opts = engineOptions(row.options);
      // 내 설명 파일: 엔진이 받아 적은 글이 있으면 같이 줘서 다시 받아 적지 않게 해요
      const ex = row.status === 'scripting' && int(opts.explain)
        ? await env.DB.prepare("SELECT id, name, mime, size, text, key IS NOT NULL AS has_file FROM materials WHERE id = ? AND purpose = 'explain'").bind(int(opts.explain)).first()
        : null;
      return json({
        job: {
          ...(ex ? { explain: { id: ex.id, name: ex.name, mime: ex.mime, size: ex.size, text: ex.text || '', has_file: !!ex.has_file } } : {}),
          lecture_id: row.id,
          stage: row.status === 'scripting' ? 'script' : 'render',
          title: row.title,
          source: row.source,
          tool: row.tool,
          passage: row.passage,
          translation: row.translation,
          options: opts,
          script: safeParse(row.script, null),
        },
      });
    }
    // 크레딧을 기다리는 동안에도 Claude 가 필요 없는 듣기 만들기는 줘요 (문제지, 대본, 정답 PDF 가 없어서 지금 문항과 대본으로 시간만 맞추는 듣기, 예: EBS 수능특강).
    // 기다리는 엔진은 kinds 에서 listen_build 를 빼고 보내요. 같이 생긴 listen_tts(1.9.0)가 있으면 듣기 만들기를 아는 엔진이에요
    const got = quick || (await claimTask(env, kinds)) || (credit && kinds.includes('listen_tts') ? await claimListenNoClaude(env) : null);
    if (!got) return json({ job: null });
    const { t, l } = got;
    const payload = safeParse(t.payload, {}) || {};
    if (t.kind === 'claude_json') return json({ job: null, task: askTaskPayload(t) });
    if (t.kind.startsWith('listen_')) {
      // 듣기 평가 작업: 듣기나 녹음이 지워졌으면 작업도 지워요
      const task = await listenTaskPayload(env, t, new URL(request.url).origin);
      if (task) return json({ job: null, task });
      await env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(t.id).run();
      return json({ job: null });
    }
    if (t.kind === 'ltwrite') {
      // 레벨테스트 라이팅 채점: 학생 답과 채점 기준을 줘요. 응시 기록이 지워졌으면 작업도 지워요
      const task = await ltTaskPayload(env, t);
      if (task) return json({ job: null, task });
      await env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(t.id).run();
      return json({ job: null });
    }
    if (t.kind === 'read') {
      // 교과서 사진·PDF에서 지문 글자 읽기: 엔진이 파일을 하나씩 받아 가요
      const ids = (payload.ids || []).map((x) => int(x)).filter(Boolean);
      const { results } = ids.length ? await env.DB.prepare(`SELECT id, name, mime, size FROM materials WHERE key IS NOT NULL AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all() : { results: [] };
      const byId = new Map(results.map((r) => [r.id, r]));
      return json({ job: null, task: { id: t.id, kind: 'read', lecture_id: null, title: '사진에서 지문 읽기', mode: payload.mode || 'passage', files: ids.map((x) => byId.get(x)).filter(Boolean) } });
    }
    const task = {
      id: t.id,
      kind: t.kind,
      lecture_id: l.id,
      title: l.title,
      source: l.source,
      tool: l.tool,
      duration: l.duration,
      has_video: !!l.video_key,
      passage: l.passage,
      options: engineOptions(l.options),
      script: safeParse(l.script, null),
      transcript: safeParse(l.transcript, null),
      edit: safeParse(l.edit, {}),
    };
    if (t.kind === 'bank') {
      // 문제 은행 채우기: 선생님 문제 자료(본보기)와 이미 있는 문제(겹치지 않게)를 같이 줘요
      task.translation = l.translation;
      task.want = payload.want || { mc: 24, sa: 8 };
      task.seeds = (
        await env.DB.prepare("SELECT id, name, mime, size, key IS NOT NULL AS has_file, CASE WHEN key IS NULL THEN text END AS text FROM materials WHERE lecture_id = ? AND purpose = 'seed' ORDER BY id LIMIT 20").bind(l.id).all()
      ).results.map((r) => ({ ...r, has_file: !!r.has_file }));
      task.have = (await bankRows(env, l.id, true)).slice(-160).map((r) => {
        const it = safeParse(r.data, {}) || {};
        return { type: r.type, area: r.area, q: str(it.q, 120), text: str(it.text, 140), answer: r.type === 'mc' ? str((it.choices || [])[it.answer], 80) : str(it.answer, 80) };
      });
    }
    return json({ job: null, task });
  }

  // ---------------------------------------------------------------- 강의 만들기 진행
  if ((mm = path.match(/^\/api\/engine\/lectures\/(\d+)\/(progress|script|done|fail|wait)$/)) && m === 'POST') {
    const id = int(mm[1]);
    const b = await readJson(request);
    const l = await env.DB.prepare('SELECT status, options FROM lectures WHERE id = ?').bind(id).first();
    if (!l) throw new HttpError(404, '강의가 없어요. 선생님이 지웠을 수 있어요.', 'gone');
    const act = mm[2];
    if (act === 'progress') {
      await env.DB.prepare('UPDATE lectures SET progress = ?, progress_msg = ?, engine_claimed_at = ?, updated_at = ? WHERE id = ?')
        .bind(Math.max(0, Math.min(100, int(b.progress, 0))), str(b.msg, 200), now(), now(), id)
        .run();
      await setSettings(env, { engine_last_seen: now() });
      return json({ ok: true, status: l.status });
    }
    if (act === 'script') {
      const opts = safeParse(l.options, {});
      const script = typeof b.script === 'string' ? b.script : JSON.stringify(b.script);
      const data = typeof b.script === 'string' ? safeParse(b.script, null) : b.script;
      const answerReview = Array.isArray(data?.answer_review) && data.answer_review.length > 0;
      const next = opts.auto_approve && !answerReview ? 'render_queued' : 'review';
      const title = opts.auto_title ? str(b.title, 120) : '';
      await env.DB.prepare(
        `UPDATE lectures SET script = ?, chunk_n = ?, status = ?, progress = 100, progress_msg = NULL, error = NULL, updated_at = ?${title ? ', title = ?' : ''} WHERE id = ?`,
      )
        // chunk_n: 끊어 읽기 연습에 쓸 문장 수 (0031)
        .bind(...(title ? [script, chunkCount(script), next, now(), title, id] : [script, chunkCount(script), next, now(), id]))
        .run();
      return json({ ok: true, status: next });
    }
    if (act === 'done') {
      const voice = cleanVoice(b.voice);
      const slots = cleanSlots(b.name_slots);
      const chapters = cleanChapters(b.chapters);
      const stmts = [
        env.DB.prepare(
          `UPDATE lectures SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, duration = COALESCE(?, duration),
                  voice = ?, name_slots = ?, done_at = ?, updated_at = ? WHERE id = ?`,
        ).bind(b.duration ? Number(b.duration) : null, voice ? JSON.stringify(voice) : null, slots.length ? JSON.stringify(slots) : null, now(), now(), id),
      ];
      if (chapters.length) {
        const cur = await env.DB.prepare('SELECT edit FROM lectures WHERE id = ?').bind(id).first();
        const edit = safeParse(cur && cur.edit, {}) || {};
        if (!Array.isArray(edit.chapters) || !edit.chapters.length || edit.auto_chapters) {
          edit.chapters = chapters;
          edit.auto_chapters = true;
          stmts.push(env.DB.prepare('UPDATE lectures SET edit = ? WHERE id = ?').bind(JSON.stringify(edit), id));
        }
      }
      const q = await queueQuiz(env, id);
      if (q) stmts.push(q);
      const bq = await queueFirstBank(env, id);
      if (bq) stmts.push(bq);
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
    if (act === 'fail') {
      await env.DB.prepare("UPDATE lectures SET status = 'failed', error = ?, progress_msg = NULL, updated_at = ? WHERE id = ?").bind(str(b.error, 1000), now(), id).run();
      return json({ ok: true });
    }
    if (act === 'wait') {
      // Claude API 크레딧이 없어서 대본을 못 만들었어요: 실패로 두지 않고 다시 줄을 세워요. 크레딧 때문에 실패했던 예전 작업도 같이 기다려요
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE lectures SET status = CASE status WHEN 'rendering' THEN 'render_queued' ELSE 'queued' END, progress = 0, progress_msg = ?, error = NULL, engine_tries = 0, updated_at = ?
            WHERE id = ? AND status IN ('scripting','rendering')`,
        ).bind(CREDIT_WAIT_MSG, now(), id),
        ...requeueCredit(env, CREDIT_WAIT_MSG),
        ...markCredit(env, true),
      ]);
      return json({ ok: true });
    }
  }

  // 엔진이 받아 적은 내 설명 글을 남겨 둬요 (대본을 다시 만들 때 다시 받아 적지 않게)
  if ((mm = path.match(/^\/api\/engine\/materials\/(\d+)\/text$/)) && m === 'PUT') {
    const b = await readJson(request);
    await env.DB.prepare("UPDATE materials SET text = ?, updated_at = ? WHERE id = ? AND purpose = 'explain'").bind(str(b.text, 60000), now(), int(mm[1])).run();
    return json({ ok: true });
  }

  // 엔진이 올린 자료 파일(교과서 사진·PDF, 문제 자료)을 받아 가요
  if ((mm = path.match(/^\/api\/engine\/materials\/(\d+)\/file$/)) && (m === 'GET' || m === 'HEAD')) {
    const r = await env.DB.prepare('SELECT key, mime FROM materials WHERE id = ?').bind(int(mm[1])).first();
    if (!r || !r.key) throw new HttpError(404, '자료 파일이 없어요. 선생님이 지웠을 수 있어요.', 'gone');
    return serveObject(request, env, r.key, { type: r.mime, cache: 'no-store' });
  }

  // 자막을 만들려고 선생님이 올린 영상을 받아 가요
  if ((mm = path.match(/^\/api\/engine\/lectures\/(\d+)\/video$/)) && (m === 'GET' || m === 'HEAD')) {
    const l = await env.DB.prepare('SELECT video_key FROM lectures WHERE id = ?').bind(int(mm[1])).first();
    if (!l) throw new HttpError(404, '강의가 없어요.', 'gone');
    if (!l.video_key) throw new HttpError(404, '영상이 아직 없어요.');
    return serveObject(request, env, l.video_key, { type: 'video/mp4', cache: 'no-store' });
  }

  // ---------------------------------------------------------------- 자막·요약 작업
  if ((mm = path.match(/^\/api\/engine\/tasks\/(\d+)\/(progress|done|fail|wait)$/)) && m === 'POST') {
    const id = int(mm[1]);
    const b = await readJson(request);
    const t = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first();
    if (!t) throw new HttpError(404, '작업이 없어요. 선생님이 취소했을 수 있어요.', 'gone');
    const act = mm[2];
    if (act === 'progress') {
      await env.DB.prepare('UPDATE tasks SET progress = ?, progress_msg = ?, claimed_at = ?, updated_at = ? WHERE id = ?')
        .bind(Math.max(0, Math.min(100, int(b.progress, 0))), str(b.msg, 200), now(), now(), id)
        .run();
      await setSettings(env, { engine_last_seen: now() });
      return json({ ok: true });
    }
    if (act === 'fail') {
      await env.DB.prepare("UPDATE tasks SET status = 'failed', error = ?, progress_msg = NULL, updated_at = ? WHERE id = ?").bind(str(b.error, 1000), now(), id).run();
      if (t.kind === 'ltwrite') await ltTaskFailed(env, t);
      if (t.kind === 'listen_check') await listenTaskFailed(env, t);
      return json({ ok: true });
    }
    if (act === 'wait') {
      // Claude API 크레딧이 없어서 못 만들었어요: 실패로 두지 않고 다시 줄을 세워요 (레벨테스트 응시는 채점 중으로 그대로 둬요)
      await env.DB.batch([
        env.DB.prepare("UPDATE tasks SET status = 'queued', claimed_at = NULL, progress = 0, progress_msg = ?, error = NULL, tries = 0, updated_at = ? WHERE id = ? AND status = 'running'").bind(
          CREDIT_WAIT_MSG,
          now(),
          id,
        ),
        ...requeueCredit(env, CREDIT_WAIT_MSG),
        ...markCredit(env, true),
      ]);
      return json({ ok: true });
    }
    // done
    if (t.kind === 'ltwrite') {
      await ltTaskDone(env, t, b);
      return json({ ok: true });
    }
    if (t.kind.startsWith('listen_')) {
      await listenTaskDone(env, t, b);
      return json({ ok: true });
    }
    if (t.kind === 'claude_json') {
      await askTaskDone(env, t, b);
      return json({ ok: true });
    }
    if (t.kind === 'read') {
      const r = b.read && typeof b.read === 'object' ? b.read : {};
      const result = { title: str(r.title, 120), source: str(r.source, 120), passage: str(r.passage, 20000), translation: str(r.translation, 20000), note: str(r.note, 400), question: str(r.question, 4000) };
      if (!result.passage) throw new HttpError(400, '읽어 낸 지문이 없어요.');
      await env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, result = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(result), now(), id).run();
      return json({ ok: true });
    }
    const l = await env.DB.prepare('SELECT id, edit, options FROM lectures WHERE id = ?').bind(t.lecture_id).first();
    if (!l) throw new HttpError(404, '강의가 없어요.', 'gone');
    if (t.kind === 'bank') {
      const list = (b.bank && Array.isArray(b.bank.items) ? b.bank.items : []).slice(0, 80);
      const fromSeed = !!(b.bank && b.bank.seeded);
      const rows = [];
      for (const raw of list) {
        const it = cleanBankItem(raw);
        if (!it) continue;
        const score = Math.max(1, Math.min(5, int(raw.score, 3)));
        rows.push(env.DB.prepare('INSERT INTO bank_items (lecture_id, type, area, data, score, source, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(l.id, it.type, it.type === 'sa' ? it.kind : it.area, JSON.stringify(it), score, fromSeed ? 'seed' : 'ai', id, now()));
      }
      if (!rows.length) throw new HttpError(400, '문제 은행에 넣을 문제가 없어요.');
      await env.DB.batch([...rows, env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, result = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ added: rows.length }), now(), id)]);
      await ensureHomework(env, l.id);
      return json({ ok: true, added: rows.length });
    }
    const stmts = [env.DB.prepare("UPDATE tasks SET status = 'done', progress = 100, progress_msg = NULL, error = NULL, updated_at = ? WHERE id = ?").bind(now(), id)];
    if (t.kind === 'transcribe' && Array.isArray(b.transcript)) {
      const segs = b.transcript
        .slice(0, 6000)
        .map((x) => ({ s: round2(x.s), e: round2(x.e), text: str(x.text, 400) }))
        .filter((x) => Number.isFinite(x.s) && Number.isFinite(x.e) && x.text);
      stmts.push(env.DB.prepare('UPDATE lectures SET transcript = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(segs), now(), l.id));
      const opts = safeParse(l.options, {}) || {};
      if (opts.auto_summary && segs.length) {
        const busy = await env.DB.prepare("SELECT id FROM tasks WHERE lecture_id = ? AND kind = 'summarize' AND status IN ('queued','running')").bind(l.id).first();
        if (!busy) stmts.push(env.DB.prepare("INSERT INTO tasks (kind, lecture_id, status, created_at, updated_at) VALUES ('summarize', ?, 'queued', ?, ?)").bind(l.id, now() + 1, now()));
        const q = await queueQuiz(env, l.id);
        if (q) stmts.push(q);
        const bq = await queueFirstBank(env, l.id);
        if (bq) stmts.push(bq);
      }
    }
    if (t.kind === 'quiz') {
      const quiz = cleanQuiz(b.quiz);
      if (quiz.items.length < 5) throw new HttpError(400, '확인 문제가 너무 적어요.');
      stmts.push(env.DB.prepare('UPDATE lectures SET quiz = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(quiz), now(), l.id));
    }
    if (t.kind === 'summarize' && b.summary && typeof b.summary === 'object') {
      const sm = cleanSummary(b.summary);
      stmts.push(env.DB.prepare('UPDATE lectures SET summary = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(sm), now(), l.id));
      const edit = safeParse(l.edit, {}) || {};
      if ((!Array.isArray(edit.chapters) || !edit.chapters.length) && sm.chapters.length) {
        edit.chapters = sm.chapters;
        stmts.push(env.DB.prepare('UPDATE lectures SET edit = ? WHERE id = ?').bind(JSON.stringify(edit), l.id));
      }
    }
    await env.DB.batch(stmts);
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- 학생 이름 목소리
  if (path === '/api/engine/names/missing' && m === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT u.id, u.name, u.call_name, l.voice
         FROM users u JOIN assignments a ON a.class_id = u.class_id JOIN lectures l ON l.id = a.lecture_id
        WHERE u.role = 'student' AND u.active = 1 AND l.status = 'done' AND l.voice IS NOT NULL AND l.name_slots IS NOT NULL AND ${asgFor('a', 'u.id')}`,
    ).all();
    const have = new Map();
    for (const r of (await env.DB.prepare('SELECT user_id, voice, text FROM name_clips').all()).results) have.set(`${r.user_id}|${r.voice}`, r.text);
    const out = [];
    const seen = new Set();
    for (const r of results) {
      const v = voiceOf(r.voice);
      if (!v) continue;
      const key = `${r.id}|${v.k}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const text = callText(r, v.tone);
      if (!text || have.get(key) === text) continue;
      out.push({ user_id: r.id, text, voice: v });
      if (out.length >= 40) break;
    }
    return json({ names: out });
  }
  if ((mm = path.match(/^\/api\/engine\/names\/(\d+)$/)) && m === 'PUT') {
    const uid = int(mm[1]);
    const url = new URL(request.url);
    const k = str(url.searchParams.get('k'), 40);
    const text = str(url.searchParams.get('text'), 40);
    if (!/^[0-9a-f]{8,40}$/.test(k) || !text) throw new HttpError(400, '이름 목소리 정보가 올바르지 않아요.');
    const u = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").bind(uid).first();
    if (!u) throw new HttpError(404, '학생이 없어요.', 'gone');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 400 * 1024) throw new HttpError(400, '이름 목소리 파일 크기가 올바르지 않아요.');
    const ct = (request.headers.get('Content-Type') || 'audio/mp4').split(';')[0];
    const ext = ct === 'audio/wav' ? 'wav' : ct === 'audio/mpeg' ? 'mp3' : 'm4a';
    const key = `names/${uid}-${k}-${Date.now()}.${ext}`;
    await env.BUCKET.put(key, buf, { httpMetadata: { contentType: ct } });
    const old = await env.DB.prepare('SELECT key FROM name_clips WHERE user_id = ? AND voice = ?').bind(uid, k).first();
    await env.DB.prepare(
      `INSERT INTO name_clips (user_id, voice, key, text, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, voice) DO UPDATE SET key = excluded.key, text = excluded.text, created_at = excluded.created_at`,
    )
      .bind(uid, k, key, text, now())
      .run();
    if (old && old.key && old.key !== key) await env.BUCKET.delete(old.key);
    return json({ ok: true });
  }
  return null;
}

// AI 요약: 한 줄 요약, 핵심 정리, 목차, 단어, 확인 문제
export function cleanSummary(x) {
  const o = x && typeof x === 'object' ? x : {};
  const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  return {
    one_line: str(o.one_line, 200),
    points: arr(o.points, 12).map((p) => str(p, 300)).filter(Boolean),
    chapters: arr(o.chapters, 40)
      .map((c) => ({ t: Math.max(0, round2(c && c.t)), title: str(c && c.title, 60) }))
      .filter((c) => Number.isFinite(c.t) && c.title)
      .sort((a, b) => a.t - b.t),
    vocab: arr(o.vocab, 30)
      .map((v) => ({ en: str(v && v.en, 60), ko: str(v && v.ko, 80) }))
      .filter((v) => v.en),
    quiz: arr(o.quiz, 15)
      .map((q) => ({
        q: str(q && q.q, 300),
        choices: arr(q && q.choices, 5).map((c) => str(c, 160)).filter(Boolean),
        answer: Math.max(0, int(q && q.answer, 0)),
        why: str(q && q.why, 300),
      }))
      .filter((q) => q.q && q.choices.length >= 2),
  };
}

export { TASK_KINDS };
