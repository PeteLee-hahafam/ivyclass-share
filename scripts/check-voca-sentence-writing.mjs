import assert from 'node:assert/strict';
import { buildSentIndex, grade, answer } from '../public/assets/voca/core.js';

const index = buildSentIndex([{ id: 'qa', sents: [
  { en: 'The birds played nearby.', ko: '새들이 근처에서 놀았다.' },
  { en: 'The drivers arrived early.', ko: '운전자들이 일찍 도착했다.' },
] }]);
const [birds, drivers] = index.order;
const card = { k: birds, t: 'wt' };
const sentence = index.map.get(birds);
for (const [key, val] of [[birds, 'The birds prayed nearby.'], [drivers, 'The driver arrived early.']]) {
  const mark = grade({ k: key, t: 'wt' }, index.map.get(key), val);
  assert.equal(mark.ok, false);
  assert.equal(mark.recheck, true);
  assert.equal(mark.du.filter(word => word.bad).length, 1);
}
assert.equal(grade(card, sentence, 'THE BIRDS PLAYED NEARBY!').ok, true);
assert.equal(grade(card, sentence, 'The birds prayed nearly.').recheck, undefined);
assert.equal(grade(card, sentence, 'The birds nearby.').recheck, undefined);
assert.equal(grade(card, sentence, null).ok, false);

const day = 25;
const ses = { day, track: 's', pos: 0, q: [card], first: 0, again: {}, fb: null };
const wrong = answer({ day, index, ses, cards: {} }, 'The birds prayed nearby.');
assert.equal(wrong.ses.first, 0);
assert.equal(wrong.cards[birds].hist[0][1], 0);
assert.equal(wrong.ses.q[1].retry, true);
const exact = answer({ day, index, ses, cards: {} }, 'The birds played nearby.');
assert.equal(exact.ses.first, 1);
assert.equal(exact.cards[birds].hist[0][1], 1);
console.log('문장 직접 쓰기: 철자와 뜻이 달라진 낱말은 다시 확인하고 첫 정답으로 세지 않아요.');
