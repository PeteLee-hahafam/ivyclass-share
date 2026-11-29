// 기출·변형 문제 모음 (11/24 원장님): 선생님이 올린 내신 기출·변형 문제를 모의고사 번호별로 모아 두고, 시험 만들기에서 번호로 꺼내 써요
// - 나누기(PDF → 문항)와 분류(어느 모의고사 몇 번 지문인지)는 선생님 화면이 해요. 서버는 저장하고, 번호별로 꺼내 주기만 해요
// - 시험 만들기 '모의고사 번호로 담기': 그 번호의 원래 기출 문제 + 모아 둔 내신 기출·변형 문제 + 그 번호로 만든 강의
import { HttpError, json, readJson, str, int, now, safeParse } from './util.js';
import { mockSource, examMonth } from './api_mockbank.js';
import { mockQuestions } from './mockq.js';

const AREAS = ['vocab', 'grammar', 'translate', 'content', 'topic', 'title', 'gist', 'detail', 'refer', 'blank', 'order', 'insert', 'irrelevant', 'summary', 'purpose', 'infer', 'meaning', 'define'];
const SA_KINDS = ['word', 'form', 'blank', 'refer'];
const ORIGINS = ['school', 'variant', 'other'];
export const ORIGIN_NAME = { school: '내신 기출', variant: '변형 문제', other: '기타' };

// 문항 하나를 시험 문항 모양으로 (모르는 칸은 버려요)
export function cleanQ(x) {
  if (!x || typeof x !== 'object') return null;
  const type = x.type === 'sa' ? 'sa' : 'mc';
  const q = str(x.q, 600).trim();
  if (!q) return null;
  const out = { type, area: AREAS.includes(x.area) ? x.area : 'content', q, text: str(x.text, 12000).trim() };
  if (type === 'mc') {
    const choices = (Array.isArray(x.choices) ? x.choices : []).map((c) => str(c, 400).trim()).slice(0, 6);
    if (choices.length < 2 || choices.some((c) => !c)) return null;
    const a = Number.isInteger(x.answer) && x.answer >= 0 && x.answer < choices.length ? x.answer : null;
    Object.assign(out, { choices, answer: a });
  } else {
    out.kind = SA_KINDS.includes(x.kind) ? x.kind : 'word';
    out.answer = str(x.answer, 400).trim();
    const accept = (Array.isArray(x.accept) ? x.accept : []).map((s) => str(s, 400).trim()).filter(Boolean).slice(0, 6);
    if (accept.length) out.accept = accept;
  }
  const why = str(x.why, 2000).trim();
  if (why) out.why = why;
  return out;
}

const hasAnswer = (d) => (d.type === 'mc' ? Number.isInteger(d.answer) : !!d.answer);

function rowOut(r, src) {
  const d = safeParse(r.data, null);
  if (!d) return null;
  return { ...d, qb_id: r.id, set_name: r.set_name, origin: r.origin, mock_id: r.mock_id, no: r.no, score: r.score, source: src || '', no_answer: !hasAnswer(d) };
}

async function sourcesOf(env, ids) {
  const map = new Map();
  const list = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < list.length; i += 90) {
    const chunk = list.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT id, grade, year, month, no, no2 FROM mock_items WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all();
    for (const m of results) map.set(m.id, mockSource(m));
  }
  return map;
}

// 원래 기출 문제 (시험 문항 모양, 41~42 같은 묶음은 문항마다)
export function originalItems(m) {
  return mockQuestions(m).map((x) => {
    const { no, ...rest } = x;
    return { ...rest, mock_no: no };
  });
}

export async function handleQBank(request, env, path) {
  const m = request.method;
  let mm;
  // 분류에 쓰는 기출 지문 모음 (선생님 화면이 받아서 직접 비교해요)
  if (path === '/api/admin/qbank/index' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, exam, grade, year, month, no, no2, COALESCE(plain, passage) AS t FROM mock_items ORDER BY year DESC, month DESC, grade, no').all();
    return json({ items: results.map((r) => ({ ...r, source: mockSource(r) })) });
  }
  // 나눈 문항 저장 (한 번에 100개까지)
  if (path === '/api/admin/qbank/items' && m === 'POST') {
    const b = await readJson(request);
    const set = str(b.set_name, 80).trim();
    if (!set) throw new HttpError(400, '문제 묶음 이름을 넣어 주세요.');
    const origin = ORIGINS.includes(b.origin) ? b.origin : 'school';
    const list = (Array.isArray(b.items) ? b.items : []).slice(0, 100);
    const t = now();
    const ok = [];
    for (const x of list) {
      const d = cleanQ(x && x.data);
      if (!d) continue;
      ok.push(env.DB.prepare('INSERT INTO q_items (set_name, origin, mock_id, no, score, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(set, origin, int(x.mock_id) || null, int(x.no) || null, Math.max(0, Math.min(100, int(x.score))), JSON.stringify(d), t, t));
    }
    for (let i = 0; i < ok.length; i += 50) await env.DB.batch(ok.slice(i, i + 50));
    return json({ ok: true, saved: ok.length, skipped: list.length - ok.length });
  }
  // 묶음 목록
  if (path === '/api/admin/qbank/sets' && m === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT set_name, origin, COUNT(*) AS n, SUM(mock_id IS NULL) AS unsorted, MIN(created_at) AS created_at FROM q_items GROUP BY set_name, origin ORDER BY created_at DESC',
    ).all();
    return json({ sets: results });
  }
  // 묶음 하나의 문항, 또는 분류 안 된 문항 모두
  if (path === '/api/admin/qbank/items' && m === 'GET') {
    const u = new URL(request.url);
    const set = u.searchParams.get('set');
    const origin = u.searchParams.get('origin') || '';
    // 같은 이름이라도 종류(내신 기출, 변형 문제)가 다르면 다른 묶음이에요 (목록과 같은 기준, GPT PR581 지적)
    const { results } = await (set
      ? (origin ? env.DB.prepare('SELECT * FROM q_items WHERE set_name = ? AND origin = ? ORDER BY no, id').bind(set, origin) : env.DB.prepare('SELECT * FROM q_items WHERE set_name = ? ORDER BY origin, no, id').bind(set))
      : env.DB.prepare('SELECT * FROM q_items WHERE mock_id IS NULL ORDER BY set_name, no, id LIMIT 300')).all();
    const src = await sourcesOf(env, results.map((r) => r.mock_id));
    return json({ items: results.map((r) => rowOut(r, src.get(r.mock_id))).filter(Boolean) });
  }
  // 묶음 지우기
  if (path === '/api/admin/qbank/sets' && m === 'DELETE') {
    const u = new URL(request.url);
    const set = u.searchParams.get('set') || '';
    const origin = u.searchParams.get('origin') || '';
    if (!origin) throw new HttpError(400, '지울 묶음의 종류를 알려 주세요.');
    const r = await env.DB.prepare('DELETE FROM q_items WHERE set_name = ? AND origin = ?').bind(set, origin).run();
    return json({ ok: true, deleted: r.meta.changes || 0 });
  }
  // 문항 하나: 다른 번호로 옮기기, 정답 고치기, 지우기
  if ((mm = path.match(/^\/api\/admin\/qbank\/items\/(\d+)$/))) {
    const id = int(mm[1]);
    const row = await env.DB.prepare('SELECT * FROM q_items WHERE id = ?').bind(id).first();
    if (!row) throw new HttpError(404, '그 문항을 찾을 수 없어요.');
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM q_items WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    if (m === 'PUT') {
      const b = await readJson(request);
      let mock = row.mock_id;
      if ('mock_id' in b) {
        mock = int(b.mock_id) || null;
        if (mock && !(await env.DB.prepare('SELECT id FROM mock_items WHERE id = ?').bind(mock).first())) throw new HttpError(400, '그 기출 번호를 찾을 수 없어요.');
      }
      let data = row.data;
      if (b.data) {
        const d = cleanQ(b.data);
        if (!d) throw new HttpError(400, '문항을 읽을 수 없어요.');
        data = JSON.stringify(d);
      }
      await env.DB.prepare('UPDATE q_items SET mock_id = ?, data = ?, updated_at = ? WHERE id = ?').bind(mock, data, now(), id).run();
      const src = await sourcesOf(env, [mock]);
      return json({ ok: true, item: rowOut({ ...row, mock_id: mock, data }, src.get(mock)) });
    }
  }
  // 시험 만들기: 기출 번호 하나에서 꺼낼 문제
  if ((mm = path.match(/^\/api\/admin\/mock-bank\/(\d+)\/pool$/)) && m === 'GET') {
    const mid = int(mm[1]);
    const mk = await env.DB.prepare('SELECT * FROM mock_items WHERE id = ?').bind(mid).first();
    if (!mk) throw new HttpError(404, '그 기출 번호를 찾을 수 없어요.');
    const source = mockSource(mk);
    const { results: qs } = await env.DB.prepare('SELECT * FROM q_items WHERE mock_id = ? ORDER BY origin, set_name, no, id').bind(mid).all();
    // 문항 id(bank)가 있는 강의는 그 id 로만 이어요. 학년·해·달·번호로 찾는 것은 bank 가 없는 옛 강의만 (번호 목록과 같은 기준)
    const { results: lecs } = await env.DB.prepare(
      `SELECT id, title, json_extract(options, '$.kind') AS k FROM lectures
        WHERE status = 'done' AND json_extract(options, '$.shelf') = 'mock' AND (json_extract(options, '$.bank') = ?
          OR (json_extract(options, '$.bank') IS NULL AND json_extract(options, '$.mock.grade') = ? AND json_extract(options, '$.mock.year') = ? AND json_extract(options, '$.mock.month') IN (?, ?) AND json_extract(options, '$.mock.no') BETWEEN ? AND ?))
        ORDER BY id`,
    ).bind(mid, mk.grade, mk.year, mk.month, examMonth(mk.exam) || mk.month, mk.no, mk.no2 || mk.no).all();
    return json({
      mock: { id: mk.id, exam: mk.exam, grade: mk.grade, year: mk.year, month: mk.month, no: mk.no, no2: mk.no2, source },
      original: originalItems(mk),
      items: qs.map((r) => rowOut(r, source)).filter(Boolean),
      lectures: lecs,
    });
  }
  return null;
}
