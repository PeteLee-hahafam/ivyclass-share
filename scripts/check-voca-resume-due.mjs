import assert from 'node:assert/strict';
import { applyTest, buildSentIndex, answer, dueOf, recordReview, stageOf } from '../public/assets/voca/core.js';

// #767: 이어서 하는 오늘 공부에 이미 퀴즈로 먼저 복습한 낱말이 남아 있어도 간격을 두 번 늘리지 않아요
const index = buildSentIndex([{ id: 'qa', sents: [{ en: 'The birds played nearby.', ko: '새들이 근처에서 놀았다.' }] }]);
const [k] = index.order;
const x = index.map.get(k);
const day = 100;
const due = { s: 10, last: 90, hist: [] };
assert.equal(dueOf(due), 100);
const qses = { day, track: 's', quiz: true, pos: 0, q: [{ k, t: 'wt' }], first: 0, again: {}, fb: null };
const afterQuiz = answer({ day, index, ses: qses, cards: { [k]: due } }, x.en).cards;
assert.ok(dueOf(afterQuiz[k]) > day);
const old = { day, track: 's', pos: 0, q: [{ k, t: 'wt' }], first: 0, again: {}, fb: null };
const r = answer({ day, index, ses: old, cards: afterQuiz }, x.en);
assert.equal(r.cards[k].s, afterQuiz[k].s);
assert.equal(dueOf(r.cards[k]), dueOf(afterQuiz[k]));
assert.equal(stageOf(r.cards[k]), stageOf(afterQuiz[k]));
assert.equal(r.cards[k].hist.at(-1)[1], 1);
assert.equal(r.ses.first, 1);
// 오답은 그대로 다음 날 다시
const w = answer({ day, index, ses: old, cards: afterQuiz }, 'The birds nearby.');
assert.equal(dueOf(w.cards[k]), day + 1);
// 복습할 때가 된 낱말과 새 낱말은 전과 같이 간격이 늘어요
const n = answer({ day, index, ses: old, cards: { [k]: due } }, x.en);
assert.ok(n.cards[k].s > due.s && n.cards[k].last === day);
const fresh = answer({ day, index, ses: old, cards: {} }, x.en);
assert.equal(fresh.cards[k].s, 1);

// 저장된 답을 화면 없이 다시 적용해도 실제 공부와 퀴즈의 기록이 같아요.
assert.deepEqual(recordReview(due, { day, ok: true, kind: 'wt' }), n.cards[k]);
assert.deepEqual(recordReview(due, { day, ok: true, kind: 'wt', mode: 'quiz' }), afterQuiz[k]);
assert.deepEqual(recordReview(afterQuiz[k], { day, ok: false, kind: 'wt' }), w.cards[k]);
const retry = { ...old, q: [{ k, t: 'wt', retry: true }] };
assert.deepEqual(answer({ day, index, ses: retry, cards: afterQuiz }, x.en).cards, afterQuiz);

// 시험 정답은 기존 카드에만 남고, 오답은 다음 날 복습할 카드를 만들어요.
assert.deepEqual(applyTest({}, [{ k, ok: true }], day), {});
const failedTest = applyTest({}, [{ k, ok: false }], day)[k];
assert.equal(dueOf(failedTest), day + 1);
assert.equal(failedTest.first, day);
assert.deepEqual(failedTest.hist, [[day, 0, 't']]);
const passedTest = applyTest(afterQuiz, [{ k, ok: true }], day)[k];
assert.equal(dueOf(passedTest), dueOf(afterQuiz[k]));
assert.deepEqual(passedTest.hist.at(-1), [day, 1, 't']);

const history = Array.from({ length: 40 }, (_, i) => [i + 50, 1, 'wt']);
const before = { ...due, hist: history };
const first = recordReview(before, { day, ok: false, kind: 'wt' });
const sameDay = recordReview(first, { day, ok: true, kind: 'wt' });
assert.equal(sameDay.hist.length, 40);
assert.deepEqual(sameDay.hist.at(0), history[2]);
assert.deepEqual(sameDay.hist.slice(-2), [[day, 0, 'wt'], [day, 1, 'wt']]);
assert.equal(dueOf(sameDay), day + 1);
assert.equal(before.hist.length, 40);
assert.deepEqual(before.hist.at(0), [50, 1, 'wt']);
console.log('이어서 하는 오늘 공부: 먼저 복습한 낱말은 정답만 남기고 날짜는 그대로예요.');
