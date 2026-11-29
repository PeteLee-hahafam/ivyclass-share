// 기출 문제 은행 (11/23 원장님): 학평·모평·수능 18~45번 독해 문항을 번호별로 넣어 두고, 새 강의에서 번호만 골라 강의를 만들어요
// - 같은 지문이라도 '모의고사 풀이'(hs_mock)와 '내신 대비'(hs_naesin)는 다른 강의예요. 번호마다 종류별로 이미 만든 강의를 따로 보여 줘요
// - 문항 글은 사이트 코드에 넣지 않고 선생님 화면에서 자료 파일(ivy_mock_bank.json)을 올려 넣어요 (공개판에 나가지 않게)
import { HttpError, json, readJson, str, int, now, safeParse } from './util.js';

const KINDS = ['hak', 'mo', 'csat'];

// 모의고사 단어 (보카 → 자료 넣기 → 모의고사): 번호마다 뽑아 둔 단어. 단어 저장(PUT …/words)과 기출 자료 파일 넣기가 같이 써요
const WORD_POS = ['v', 'n', 'a', 'ad', 'phr', ''];
function cleanWords(list) {
  const seen = new Set();
  const words = [];
  for (const w of Array.isArray(list) ? list.slice(0, 150) : []) {
    if (!w || typeof w !== 'object') continue;
    const en = str(w.en, 60).trim();
    const ko = str(w.ko, 80).trim();
    if (!en || !ko || !/[A-Za-z]/.test(en) || seen.has(en.toLowerCase())) continue;
    seen.add(en.toLowerCase());
    words.push({ en, pos: WORD_POS.includes(w.pos) ? w.pos : '', ko, kl: str(w.kl, 160).trim() || ko, form: str(w.form, 60).trim() || en, sen: str(w.sen, 600).trim(), tr: str(w.tr, 600).trim() });
  }
  return words;
}

function cleanItem(x) {
  if (!x || typeof x !== 'object') return null;
  const exam = str(x.exam, 40);
  const grade = int(x.grade), year = int(x.year), month = int(x.month), no = int(x.no), no2 = int(x.no2);
  const kind = KINDS.includes(x.kind) ? x.kind : '';
  const passage = str(x.passage, 12000);
  if (!/^g[1-3]\/\d{4}-\d{2}_[a-z0-9]+$/.test(exam) || grade < 1 || grade > 3 || year < 2000 || month < 1 || month > 12 || no < 1 || no > 50 || !kind || passage.length < 40) return null;
  return {
    exam, grade, year, month, kind, no, no2: no2 > no && no2 <= 50 ? no2 : null,
    label: str(x.label, 80), type: str(x.type, 120), question: str(x.question, 6000), passage, plain: str(x.plain, 12000),
    answer: str(x.answer, 200), translation: str(x.translation, 12000), ref: str(x.ref, 8000),
    // 다른 학원에서 내려받은 기출 자료 파일(설정 → 기록 백업 → 다른 학원에 자료 나눠 주기)에는 뽑아 둔 단어도 들어 있어요
    words: cleanWords(x.words),
  };
}

// 시험 ID 의 달 (g3/2024-04_hak → 4). 실제 시행 달(month)을 고쳐도 ID 는 그대로 두므로,
// 고치기 전 달로 만든 옛 강의를 함께 찾을 때 써요 (GPT 57회차: 2024 고3 학평은 5월 시행, ID 는 04)
export function examMonth(exam) {
  const m = /^g[1-3]\/\d{4}-(\d{2})_/.exec(String(exam || ''));
  return m ? Number(m[1]) : 0;
}

// 출처 글: '2025년 고1 9월 모의고사 31번', '2026학년도 수능 31번' (화면 shelf.js mockSource 와 같은 꼴)
export function mockSource(it) {
  const nos = it.no2 ? `${it.no}~${it.no2}번` : `${it.no}번`;
  if (it.grade === 3 && it.month === 11) return `${it.year + 1}학년도 수능 ${nos}`;
  return `${it.year}년 고${it.grade} ${it.month}월 모의고사 ${nos}`;
}

export async function handleMockBank(request, env, path) {
  const m = request.method;
  if (!path.startsWith('/api/admin/mock-bank')) return null;
  // 자료 넣기: 여러 번에 나눠 보내요 (한 번에 200문항까지). 같은 시험·번호는 새 글로 바꿔요
  if (path === '/api/admin/mock-bank/import' && m === 'POST') {
    const b = await readJson(request);
    const list = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(cleanItem);
    const ok = list.filter(Boolean);
    const t = now();
    const stmts = ok.map((x) =>
      env.DB.prepare(
        `INSERT INTO mock_items (exam, grade, year, month, kind, label, no, no2, type, question, passage, plain, answer, translation, ref, words, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (exam, no) DO UPDATE SET grade = excluded.grade, year = excluded.year, month = excluded.month, kind = excluded.kind, label = excluded.label,
           no2 = excluded.no2, type = excluded.type, question = excluded.question, passage = excluded.passage, plain = COALESCE(excluded.plain, mock_items.plain), answer = excluded.answer,
           translation = excluded.translation, ref = excluded.ref, words = COALESCE(excluded.words, mock_items.words), updated_at = excluded.updated_at`,
      ).bind(x.exam, x.grade, x.year, x.month, x.kind, x.label, x.no, x.no2, x.type, x.question, x.passage, x.plain || null, x.answer, x.translation, x.ref, x.words.length ? JSON.stringify(x.words) : null, t),
    );
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    return json({ ok: true, saved: ok.length, skipped: list.length - ok.length });
  }
  // 들어 있는 시험 목록 (학년·해·달마다 문항 수)
  if (path === '/api/admin/mock-bank' && m === 'GET') {
    const u = new URL(request.url);
    const grade = int(u.searchParams.get('grade')), year = int(u.searchParams.get('year')), month = int(u.searchParams.get('month'));
    if (!grade || !year || !month) {
      const { results } = await env.DB.prepare('SELECT exam, grade, year, month, kind, label, COUNT(*) AS n, SUM(plain IS NOT NULL) AS np FROM mock_items GROUP BY exam ORDER BY year DESC, month DESC, grade').all();
      return json({ exams: results });
    }
    // 한 시험의 번호 목록과, 번호마다 종류별로 이미 만든 강의
    const { results: items } = await env.DB.prepare('SELECT id, exam, grade, year, month, kind, label, no, no2, type, answer, plain IS NOT NULL AS has_plain, words IS NOT NULL AS has_words, (SELECT COUNT(*) FROM q_items q WHERE q.mock_id = mock_items.id) AS qn FROM mock_items WHERE grade = ? AND year = ? AND month = ? ORDER BY no').bind(grade, year, month).all();
    // 강의는 문항 id(bank)로 먼저 찾고, id 없는 옛 강의는 학년·해·달로 찾아요. 달은 지금 달과 시험 ID 의 달을 모두 봐요
    // (시행 달을 고친 시험의 옛 강의가 목록에서 빠지지 않게)
    const ids = items.map((it) => it.id);
    const months = [...new Set([month, ...items.map((it) => examMonth(it.exam)).filter(Boolean)])];
    const { results: lecs } = await env.DB.prepare(
      `SELECT id, title, status, json_extract(options, '$.kind') AS k, json_extract(options, '$.bank') AS bank, json_extract(options, '$.mock.no') AS no, json_extract(options, '$.mock.no2') AS no2
         FROM lectures WHERE json_extract(options, '$.shelf') = 'mock' AND status != 'failed'
           AND (${ids.length ? `json_extract(options, '$.bank') IN (${ids.map(() => '?').join(',')}) OR ` : ''}(json_extract(options, '$.mock.grade') = ? AND json_extract(options, '$.mock.year') = ? AND json_extract(options, '$.mock.month') IN (${months.map(() => '?').join(',')})))`,
    ).bind(...ids, grade, year, ...months).all();
    const out = items.map((it) => {
      const made = {};
      for (const l of lecs) {
        const hit = l.bank ? l.bank === it.id : l.no && l.no >= it.no && l.no <= (it.no2 || it.no);
        if (!hit) continue;
        const k = l.k || 'hs_naesin';
        (made[k] = made[k] || []).push({ id: l.id, title: l.title, status: l.status });
      }
      return { ...it, source: mockSource(it), made };
    });
    return json({ items: out });
  }
  // 모의고사 단어 (보카 → 자료 넣기 → 모의고사): 번호마다 뽑아 둔 단어
  if (path === '/api/admin/mock-bank/words' && m === 'GET') {
    const ids = (new URL(request.url).searchParams.get('ids') || '').split(',').map((x) => int(x)).filter(Boolean).slice(0, 60);
    if (!ids.length) return json({ items: [] });
    const { results } = await env.DB.prepare(`SELECT id, grade, year, month, no, no2, words FROM mock_items WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    return json({ items: results.map((r) => ({ id: r.id, no: r.no, no2: r.no2, source: mockSource(r), words: safeParse(r.words, null) })) });
  }
  let mm;
  if ((mm = path.match(/^\/api\/admin\/mock-bank\/(\d+)\/words$/)) && m === 'PUT') {
    const b = await readJson(request);
    const words = cleanWords(b.words);
    if (!words.length) throw new HttpError(400, '저장할 단어가 없어요.');
    const r = await env.DB.prepare('UPDATE mock_items SET words = ? WHERE id = ?').bind(JSON.stringify(words), int(mm[1])).run();
    if (!r.meta.changes) throw new HttpError(404, '그 문항을 찾을 수 없어요.');
    return json({ ok: true, n: words.length });
  }
  // 한 문항 전체 (새 강의 칸을 채우거나 강의를 만들 때)
  if ((mm = path.match(/^\/api\/admin\/mock-bank\/(\d+)$/)) && m === 'GET') {
    const it = await env.DB.prepare('SELECT * FROM mock_items WHERE id = ?').bind(int(mm[1])).first();
    if (!it) throw new HttpError(404, '그 문항을 찾을 수 없어요.');
    return json({ item: { ...it, source: mockSource(it) } });
  }
  return null;
}
