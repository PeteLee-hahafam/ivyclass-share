// 다른 학원에 자료 나눠 주기 (11/29 형님 원장님 모임: "아이비 보카 2.0, 아이비 그래머, 모의고사 자료를 다른 원장님들께도")
// - 공개판(GitHub)에는 이 자료들을 넣지 않아요. 원장님이 설정 → 기록 백업에서 파일로 내려받아 아는 분께만 따로 드려요
// - 받은 학원은 지금 있는 '넣기' 화면으로 넣어요: 단어는 반 → 단어의 자료 꾸러미 올리기, 기출은 새 강의 → 기출 문제 은행의 기출 자료 파일 넣기
// - 학생, 반, 성적, 숙제 기록은 하나도 넣지 않아요. 원장님만 받아요 (worker.js 에서 requireOwner)
import { json, int, safeParse } from './util.js';

const MOCK_PAGE = 250;

export async function handleSharePack(request, env, path) {
  if (!path.startsWith('/api/admin/share-pack/') || request.method !== 'GET') return null;
  const url = new URL(request.url);

  // 기출 문제 은행: 기출 자료 파일 넣기(/api/admin/mock-bank/import)와 같은 모양으로, 해석 교정과 뽑아 둔 단어까지
  if (path === '/api/admin/share-pack/mock') {
    const after = int(url.searchParams.get('after'), 0);
    const { results } = await env.DB.prepare(
      `SELECT id, exam, grade, year, month, kind, label, no, no2, type, question, passage, plain, answer, translation, ref, words
         FROM mock_items WHERE id > ? ORDER BY id LIMIT ?`,
    )
      .bind(after, MOCK_PAGE)
      .all();
    const items = results.map(({ id, words, ...x }) => ({ ...x, words: safeParse(words, null) || undefined }));
    const total = after ? null : (await env.DB.prepare('SELECT COUNT(*) AS n FROM mock_items').first()).n;
    return json({ items, next: results.length === MOCK_PAGE ? results[results.length - 1].id : null, total });
  }

  // 단어 자료 꾸러미의 문서 몫: 자료 고침(fix/main)과 해석을 만든 예문 세트(sets/…). 반 문서(c…), 학생 문서(u…)는 넣지 않아요
  // 클래스카드 세트 파일은 화면이 /media/voca/cc/<이름>.json 으로 하나씩 받아요 (큰 파일을 여기서 다시 묶지 않게)
  if (path === '/api/admin/share-pack/voca-docs') {
    const { results } = await env.DB.prepare("SELECT path, data FROM voca_docs WHERE path = 'fix/main' OR path LIKE 'sets/%' ORDER BY path").all();
    const docs = {};
    for (const r of results) {
      const d = safeParse(r.data, null);
      if (d && typeof d === 'object') docs[r.path] = d;
    }
    return json({ docs });
  }

  // 아이비 그래머 교재 글: 원장님이 사이트에서 고친 개념 정리(note)와 문제집(work), 그리고 개념 이름표(label).
  // 교재 원문은 프로그램에 들어 있어서 받는 학원도 이미 있어요. 고친 글과 이름표만 나눠요. 문제 자료실(문항, 그림)은 넣지 않아요
  if (path === '/api/admin/share-pack/gr-book') {
    const { results } = await env.DB.prepare("SELECT kind, key, body FROM gr_book WHERE kind IN ('note','work','label') ORDER BY kind, key").all();
    const rows = results.map((r) => [r.kind, r.key, r.body]);
    const seen = new Set(rows.filter((r) => r[0] === 'label').map((r) => r[1]));
    const c = await env.DB.prepare("SELECT value FROM settings WHERE key = 'gr_clabel'").first();
    const all = c ? safeParse(c.value, {}) || {} : {};
    for (const [id, v] of Object.entries(all)) if (!seen.has(id) && Array.isArray(v) && v[0]) rows.push(['label', id, String(v[0])]);
    return json({ rows });
  }
  return null;
}
