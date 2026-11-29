// 강의 문장을 단어장에 넣을 때 강의의 끊어 읽기 덩어리 (api_voca.js /api/voca/lec): 실제 migration 으로 만든 메모리 sqlite 에서 확인해요
// 기준 시각(LEC_CHUNK_FROM) 뒤에 처음 다 본 강의만 덩어리를 넘기고, 그 전에 다 본 강의는 예전처럼 덩어리 없이 (아이비 보카가 어림해 끊어요)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const at = (rel) => new URL(rel, new URL('../', import.meta.url));
const { handleVoca } = await import(at('src/api_voca.js'));
const { buildSentIndex, prep, chunksOf, assemble, grade, autoChunks } = await import(at('public/assets/voca/core.js'));
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const db = new DatabaseSync(':memory:');
const MIG = fileURLToPath(at('migrations/'));
for (const f of fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(fileURLToPath(at('migrations/' + f)), 'utf8'));
const stmt = (sql) => { let a = []; const o = { bind: (...x) => { a = x; return o; }, all: async () => ({ results: db.prepare(sql).all(...a) }), first: async () => db.prepare(sql).get(...a) || null, run: async () => db.prepare(sql).run(...a) }; o._all = () => ({ results: db.prepare(sql).all(...a) }); return o; };
const env = { DB: { prepare: stmt, batch: async (l) => l.map((s) => s._all()) } };
const q = (sql, ...a) => db.prepare(sql).run(...a);
q("INSERT INTO classes (id, name, created_at) VALUES (1, '반', 1)");
q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (11, 'student', 'u11', '가', 'x', 'x', 1, 1, 1)");
const FROM = 1795618800;
const sent = (n, en, ko, chunks) => ({ n, en, ko, chunks });
const script = (extra = []) => JSON.stringify({
  words: [{ en: 'reluctant', ko: '꺼리는', n: 1 }, { en: 'grasp', ko: '이해하다', n: 2 }, { en: 'novel', ko: '새로운', n: 3 }],
  sentences: [
    sent(1, 'Many people are reluctant to change their habits.', '많은 사람들은 습관을 바꾸기를 꺼린다.', [{ en: 'Many people', ko: '많은 사람들은' }, { en: 'are reluctant', ko: '꺼린다' }, { en: 'to change their habits.', ko: '자신의 습관을 바꾸는 것을' }]),
    // 덩어리를 이으면 문장과 다른 것 → 넘기지 않아요
    sent(2, 'Students grasp new ideas quickly.', '학생들은 새로운 생각을 빨리 이해한다.', [{ en: 'Students grasp', ko: '학생들은 이해한다' }, { en: 'new ideas', ko: '새로운 생각을' }]),
    // 뜻이 빠진 덩어리 → 넘기지 않아요
    sent(3, 'A novel approach can help.', '새로운 접근이 도움이 될 수 있다.', [{ en: 'A novel approach', ko: '새로운 접근이' }, { en: 'can help.', ko: '' }]),
    ...extra,
  ],
});
for (const [id, done] of [[101, FROM - 100], [102, FROM + 100]]) {
  q("INSERT INTO lectures (id, title, source, status, created_at, updated_at, script) VALUES (?, ?, '', 'done', 1, 1, ?)", id, '강의' + id, script());
  q('INSERT INTO assignments (lecture_id, class_id, created_at) VALUES (?, 1, 1)', id);
  q('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (11, ?, ?)', id, done);
}
const res = await handleVoca(new Request('http://x/api/voca/lec'), env, '/api/voca/lec', { id: 11, role: 'student', class_id: 1, hw_from: 0 });
const out = await res.json();
const S = (id) => out.sets.find((x) => x.id === `lec${id}s`);
eq(!!S(101) && !!S(102), true, '두 강의 모두 문장이 있어요');
eq(S(101).sents.map((x) => !!x.chunks), [false, false, false], '기준 전에 다 본 강의는 덩어리를 넘기지 않아요');
eq(S(102).sents.map((x) => !!x.chunks), [true, false, false], '기준 뒤 강의: 맞는 덩어리만');
eq(S(102).sents[0].chunks, [['Many people', '많은 사람들은'], ['are reluctant', '꺼린다'], ['to change their habits.', '자신의 습관을 바꾸는 것을']], '덩어리와 뜻');
// 아이비 보카 문장 모음에서 그대로 쓰여요 (뜻이 붙은 덩어리)
const idx = buildSentIndex([S(102)]);
const x = idx.map.get(idx.order[0]);
eq(x.chunks.map((c) => [c.e, c.k]), S(102).sents[0].chunks, '문장 모음의 덩어리');
const y = idx.map.get(idx.order[1]);
eq(y.chunks.every((c) => !c.k), true, '덩어리가 안 맞는 문장은 예전처럼 어림해 끊어요');
// 다른 학생이 기준 전에 먼저 다 봤으면, 나중에 본 학생에게도 덩어리를 넘기지 않아요 (반 전체가 같은 문장 조각)
q("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, created_at, class_id, active) VALUES (12, 'student', 'u12', '나', 'x', 'x', 1, 1, 1)");
q('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (12, 102, ?)', FROM - 5);
const out2 = await (await handleVoca(new Request('http://x/api/voca/lec'), env, '/api/voca/lec', { id: 11, role: 'student', class_id: 1, hw_from: 0 })).json();
eq(out2.sets.find((x) => x.id === 'lec102s').sents.map((x) => !!x.chunks), [false, false, false], '누구라도 기준 전에 다 봤으면 넘기지 않아요');
// GPT PR616 P2: 대본 chunks 가 배열이 아니면 (1, "x", {}) 덩어리 없음으로, 강의 단어 전체는 그대로 나와요
q("INSERT INTO lectures (id, title, source, status, created_at, updated_at, script) VALUES (103, '강의103', '', 'done', 1, 1, ?)", JSON.stringify({ words: [{ en: 'odd', ko: '이상한', n: 1 }], sentences: [{ n: 1, en: 'This is an odd case here.', ko: '이건 이상한 경우다.', chunks: 1 }, { n: 2, en: 'odd text', ko: 'x', chunks: { a: 1 } }] }));
q('INSERT INTO assignments (lecture_id, class_id, created_at) VALUES (103, 1, 1)');
q('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (11, 103, ?)', FROM + 200);
const r3 = await handleVoca(new Request('http://x/api/voca/lec'), env, '/api/voca/lec', { id: 11, role: 'student', class_id: 1, hw_from: 0 });
eq(r3.status, 200, 'chunks 가 배열이 아니어도 실패하지 않아요');
const o3 = await r3.json();
eq(!!o3.sets.find((x) => x.id === 'lec103'), true, '강의 단어는 그대로');
eq((o3.sets.find((x) => x.id === 'lec103s') || { sents: [] }).sents.every((x) => !x.chunks), true, '덩어리는 없음');

// GPT PR616 P1: 같은 문장이 선생님 세트(어림 덩어리)와 강의(대본 덩어리)에 다 있으면, 세트 차례와 상관없이 선생님 세트 덩어리를 써요
const EN = 'Many people are reluctant to change their habits.';
const lab = { id: 'mine1', kind: 'mine', track: 's', sents: [{ en: EN, ko: '많은 사람들은 습관을 바꾸기를 꺼린다.' }] };
const lec = { id: 'lec102s', kind: 'lecture', track: 's', sents: [{ en: EN, ko: 'x', chunks: [['Many people', '많은 사람들은'], ['are reluctant', '꺼린다'], ['to change', '바꾸는 것을'], ['their habits.', '그들의 습관을']] }] };
const A = buildSentIndex([lab, lec]);
const B = buildSentIndex([lec, lab]);
const ch = (ix) => ix.map.get(ix.order[0]).chunks.map((c) => c.e);
eq(ch(A), ch(B), '선생님 차례(반 설정 먼저)와 학생 차례(강의 먼저)의 덩어리가 같아요');
eq(ch(A).length, 2, '선생님 세트의 어림 덩어리 (예전과 같아요)');
// 강의에만 있는 문장: 덩어리 없는 강의(예전)가 하나라도 있으면 어림, 모두 덩어리 있으면 세트 번호가 작은 강의
const old = { id: 'lec90s', kind: 'lecture', track: 's', sents: [{ en: EN, ko: 'x' }] };
eq(ch(buildSentIndex([lec, old])), ch(buildSentIndex([old, lec])), '예전 강의와 새 강의: 차례와 상관없이 같아요');
eq(ch(buildSentIndex([lec, old])).length, 2, '예전 강의가 있으면 어림');
const lec2 = { id: 'lec200s', kind: 'lecture', track: 's', sents: [{ en: EN, ko: 'x', chunks: [['Many people are', '많은 사람들은'], ['reluctant to change their habits.', '습관을 바꾸기를 꺼린다']] }] };
eq(ch(buildSentIndex([lec2, lec])), ch(buildSentIndex([lec, lec2])), '덩어리 있는 강의 둘: 차례와 상관없이 같아요');
eq(ch(buildSentIndex([lec2, lec])).length, 4, '세트 번호가 작은 강의(lec102s)');
// 덩어리 문제는 낼 때의 덩어리를 함께 적어요: 나중에 덩어리가 바뀌어도 저장한 답이 그대로 맞아요
const ixOld = buildSentIndex([lab]);
const card = prep({ k: ixOld.order[0], t: 'wc' }, ixOld, 7);
eq(card.ch.map((c) => c[0]), ch(ixOld), '문제에 덩어리 사본');
const good = card.tiles.slice().sort((a, b) => a - b);
const ixNew = buildSentIndex([lec]);
const xNew = ixNew.map.get(ixNew.order[0]);
eq(assemble(card, xNew, good), EN, '덩어리가 바뀐 뒤에도 저장한 답이 맞아요 (사본 기준)');
eq(chunksOf(card, xNew).length, 2, '보이는 조각도 사본');
const oldCard = { k: card.k, t: 'wc', tiles: card.tiles };
eq(chunksOf(oldCard, xNew).length, 4, '사본이 없는 예전 문제는 지금 덩어리');
const tm = prep({ k: ixNew.order[0], t: 'tm' }, ixNew, 3);
eq([tm.ch.length, tm.mo.length], [4, 4], '덩어리 뜻 잇기도 사본');

// GPT PR616 2차: 사본 없는 진행 중 공부(ses.q)는 그 학생에게 전에 보이던 조각으로 (학생 차례 [기준 전 강의 어림 3, 반 설정 명시 덩어리 5])
{
  const EN2 = 'When we moved to the city, my brother cried every night for a month.';
  const labS = { id: 'mine2', kind: 'mine', track: 's', sents: [{ en: EN2, ko: 'x', chunks: [['When we moved', '우리가 이사했을 때'], ['to the city,', '도시로'], ['my brother cried', '내 동생은 울었다'], ['every night', '매일 밤'], ['for a month.', '한 달 동안']] }] };
  const oldLec = { id: 'lec50s', kind: 'lecture', track: 's', sents: [{ en: EN2, ko: 'x' }] };
  const stuIx = buildSentIndex([oldLec, labS]); // 학생 차례 (강의 먼저)
  const tchIx = buildSentIndex([labS, oldLec]); // 선생님 차례
  const xs = stuIx.map.get(stuIx.order[0]);
  const auto = autoChunks(EN2);
  eq([xs.chunks.length, xs.legacy.length, auto.length], [5, auto.length, auto.length], '학생 색인: 지금 5, 예전 어림');
  eq(tchIx.map.get(tchIx.order[0]).legacy, null, '선생님 색인: 예전과 지금이 같아요');
  // 예전 학생 공부 카드 (사본 없음, 예전 어림 조각 차례)
  const oldCard = { k: stuIx.order[0], t: 'wc', tiles: auto.map((_, i) => auto.length - 1 - i) };
  const right = auto.map((_, i) => i);
  eq(chunksOf(oldCard, xs, 'session').length, auto.length, '진행 중 공부는 예전 조각');
  eq(assemble(oldCard, xs, right, 'session'), EN2, '예전 정답이 문장 전체로 이어져요');
  eq(grade(oldCard, xs, right).ok, true, '예전 정답이 맞음으로 채점');
  // 시험 문항(선생님이 낸 것, 사본 없음)은 지금 덩어리 (선생님 화면과 같음)
  eq(chunksOf({ k: oldCard.k, t: 'wc' }, xs).length, 5, '사본 없는 시험 문항은 지금 덩어리');
  // 새로 만든 공부 카드는 사본으로
  const fresh = prep({ k: stuIx.order[0], t: 'wc' }, stuIx, 9);
  eq([fresh.ch.length, chunksOf(fresh, xs, 'session').length], [5, 5], '새 공부 카드는 사본');
  eq(grade(fresh, xs, fresh.tiles.slice().sort((p, q) => p - q)).ok, true, '새 카드 정답 맞음');
  // 새 강의(덩어리 있음)가 먼저인 학생 차례: 예전에는 강의 덩어리를 안 썼으니 예전 = 어림
  const ix3 = buildSentIndex([{ ...oldLec, id: 'lec300s', sents: [{ en: EN2, ko: 'x', chunks: [['When we moved to the city,', 'a'], ['my brother cried every night for a month.', 'b']] }] }]);
  const x3 = ix3.map.get(ix3.order[0]);
  eq([x3.chunks.length, x3.legacy.length], [2, auto.length], '강의만 있는 문장: 지금 강의 덩어리, 예전 어림');
}

console.log(`강의 끊어 읽기 덩어리 확인 끝: ${checks}개 통과`);
