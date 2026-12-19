// 아이비 보카마스터 2.0 증보 편과 MASTER 단원 세트 (12/2, 설계 docs/review/voca-topic-site-design.md)
// - 자료: /api/voca/topic?b={권} (서버 src/api_topic.js 에 묶인 JSON). 선생님은 언제나, 학생은 반 단어장에 그 권 단원이 켜져 있을 때만.
// - 세트 열쇠: tp-{권}-uNN. 낱말 열쇠는 숙어처럼 'idm:' + 영구 ID (cf-…, ms-…, sy-…, pl-…, fm-…).
//   'idm:' 꼴을 같이 쓰면 시험에 보인 글을 담아 두는 사본(snap)과 채점·검사 경로(core.isIdmKey, checkIdiomTest)를 그대로 써요.
//   영구 ID라서 본책 Day 세트나 클래스카드의 같은 철자 낱말과 기록이 섞이지 않아요.
export const TOPIC_BOOKS = [
  ['conf', '혼동어'], ['syn', '동의어와 반의어'], ['syn2', '동의어와 반의어 2부 문맥'], ['syn3', '동의어와 반의어 3부 반의어'], ['syn4', '동의어와 반의어 4부 바꿔 쓰기'], ['syn5', '동의어와 반의어 5부 골라 쓰기'], ['poly', '다의어'], ['fam', '파생어'], ['master', 'MASTER'],
];
// 원장님이 반에 넣어도 된다고 정하시기 전의 권 (12/12 #1118): 선생님 화면에 단원과 낱말 수만 보이고 반에 넣는 단추는 막아요
export const TOPIC_DRAFT = new Set(['syn2', 'syn3', 'syn4', 'syn5']);
export const TOPIC_SET = /^tp-(conf|master|syn2|syn3|syn4|syn5|syn|poly|fam)-u(\d{2})$/;
const pad = (n) => String(n).padStart(2, '0');
export const topicSetId = (b, u) => `tp-${b}-u${pad(u)}`;
export const topicLabel = (b) => (TOPIC_BOOKS.find(([k]) => k === b) || [b, b])[1];
export const labTopicBooks = (lab) => [...new Set(((lab && lab.sets) || []).filter((x) => x && x.on === true && typeof x.id === 'string').map((x) => (TOPIC_SET.exec(x.id) || [])[1]).filter(Boolean))];

export function topicSets(data, sha = '') {
  if (!data || !Array.isArray(data.units)) return [];
  const label = topicLabel(data.book);
  // 책 떠올리기 문항(2·3부)은 그 문항이 인쇄된 단원의 세트에 붙여요 (GPT #1122). 앞 단원 낱말을 묻는 복습 문항이면
  // 그 낱말 카드를 이 단원 세트에도 같은 열쇠로 넣어, 이 단원만 켠 반에서도 문항이 나와요 (두 단원을 다 켜면 한 카드로 합쳐져요)
  const itemOf = new Map();
  // 학생은 켜진 단원만 받아요. 앞 단원 낱말은 자료의 그 단원 rev (복습 문항이 묻는 카드 사본)에서 찾아요
  for (const u of data.units) for (const it of [...(u.rev || []), ...(u.items || [])]) itemOf.set(it.id, it);
  const recIn = (u) => {
    const m = new Map();
    for (const r of u.recall || []) {
      if (!r || !r.blank || !r.ans || !itemOf.has(r.id)) continue;
      m.set(r.id, [...(m.get(r.id) || []), { u: u.u, q: r.q, sen: r.blank, ans: r.ans, cue: r.cue || '', new: !!r.new }]);
    }
    return m;
  };
  return data.units.map((u) => ({
    ...(sha ? { idiomSha: sha } : {}),
    id: topicSetId(data.book, u.u),
    kind: 'book',
    readonly: true,
    name: `${label} ${pad(u.u)}단원`,
    note: u.topic || '',
    ver: data.ver || '',
    words: (() => { const rec = recIn(u); const own = new Set((u.items || []).map((it) => it.id)); return [...(u.items || []), ...[...rec.keys()].filter((id) => !own.has(id)).map((id) => ({ ...itemOf.get(id), rev: true }))].map((it) => ({
      k: 'idm:' + it.id,
      id: it.id,
      en: it.en,
      pos: it.pos || '',
      ko: it.ko,
      kl: [it.ko, it.gl, it.ety && `(어원: ${it.ety})`].filter(Boolean).join(' '),
      f: 0,
      sen: it.sen || '',
      tr: it.tr || '',
      src: it.src || '',
      form: it.blank ? it.form : '',
      blank: !!it.blank,
      cue: it.pair || it.fam || '',
      // 동의어와 반의어 책의 유의어 짝은 서로를 syn 으로 둬요 (보기에서 서로 빼고, 카드에 비슷한 말로 보여요)
      // 2부(syn2)는 문장마다 '바꿔 쓸 말'(syn)과 '반대말'(ant)을 책 그대로 가져요
      syn: Array.isArray(it.syn) ? it.syn.slice() : it.rel === '유의어' && it.pair ? String(it.pair).split('/').map((t) => t.trim()).filter((t) => t && t.toLowerCase() !== String(it.en).trim().toLowerCase()) : [],
      ant: Array.isArray(it.ant) ? it.ant.slice() : [],
      // 2부 덮고 떠올리기의 새 문맥 문장 (책 권말 정답과 단서). 같은 카드의 예문으로 더해져 빈칸 문제에 나와요
      // 2부는 문맥이 뜻을 정해요: 뜻 고르기에 책 예문을 함께 보여 주고 시험 사본에도 남겨요 (GPT #1120)
      ...(data.book === 'syn2' ? { ctx: true } : {}),
      ...(rec.has(it.id) ? { rec: rec.get(it.id) } : {}),
      ...(it.rev ? { rev: true } : {}),   // 앞 단원 낱말 (이 단원의 복습 문항용)
      // 4·5부 책 선택형 문항 (지시문·제시문·보기·정답·풀이). 하루 공부에는 나오지 않고 퀴즈·시험에서만 책 차례 보기로 나와요
      ...(it.mq ? { mq: { ...it.mq, opts: it.mq.opts.slice() } } : {}),
      ...(Array.isArray(it.more) && it.more.length ? { more: it.more.map((m) => ({ sen: m.sen, tr: m.tr || '', form: m.form || it.en })) } : {}),
    })); })(),
  }));
}

// 권 하나 받기. 판(sha)이 같으면 다시 받지 않아요 (If-None-Match → 304). 실패하면 예전 결과를 지워요 (권한이 없어졌을 때 남지 않게)
const books = new Map();
export async function topicLoad(b) {
  const cur = books.get(b) || {};
  // ETag 는 받은 글(학생은 켜진 단원만)의 판, X-Topic-Sha 는 책 전체의 판이에요 (시험에 남기는 판)
  const r = await fetch(`/api/voca/topic?b=${b}`, { credentials: 'same-origin', cache: 'no-store', headers: cur.etag && cur.sets ? { 'If-None-Match': cur.etag } : {} });
  if (r.status === 304 && cur.sets) return cur;
  if (!r.ok) {
    books.delete(b);
    const j = await r.json().catch(() => ({}));
    throw new Error(j.code || 'http_' + r.status);
  }
  const sha = r.headers.get('X-Topic-Sha') || '';
  const data = await r.json();
  const sets = Object.fromEntries(topicSets(data, sha).map((s) => [s.id, s]));
  const next = { sha, etag: r.headers.get('ETag') || '', sets, units: data.units.map((u) => ({ u: u.u, topic: u.topic, n: (u.items || []).length })) };
  books.set(b, next);
  return next;
}
// 반 단어장에 켜진 권들을 모두 받아 세트 한 묶음으로. 한 권이 실패해도 받은 권은 그대로 두고, 실패한 권만 failed 로 알려요 (GPT VM-1202-03)
export async function topicLoadForLab(lab) {
  const bs = labTopicBooks(lab);
  const got = await Promise.allSettled(bs.map((b) => topicLoad(b)));
  const sets = {};
  const failed = [];
  got.forEach((g, i) => {
    if (g.status === 'fulfilled') Object.assign(sets, g.value.sets);
    else failed.push({ b: bs[i], err: g.reason instanceof Error ? g.reason : new Error(String(g.reason)) });
  });
  return { sets, failed };
}
export function topicWhy(code) {
  if (code === 'not_assigned') return '우리 반에 이 책의 단원이 켜져 있지 않아요.';
  if (code === 'http_401' || code === 'login_required') return '다시 로그인해 주세요.';
  // 원장님 학원 사이트에서 학원 열쇠를 아직 안 넣었거나 열쇠가 꺼졌을 때 (서버 src/share.js)
  if (code === 'no_data') return '자료가 없어요.';
  return '인터넷 연결을 확인하고 다시 해 주세요.';
}
