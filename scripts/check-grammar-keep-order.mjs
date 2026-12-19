// '정답 새로 담기'가 이미 낸 객관식에서 학생이 고른 보기 글대로 다시 채점하는지 가상 스냅숏으로 확인해요 (12/1). 운영 자료는 읽지 않아요.
import assert from 'node:assert/strict';
import { keepOrder } from '../public/assets/grammar/keeporder.js';
import { gradeQ } from '../src/api_grammar_class.js';

const k = (a, alts = [], work = '') => ['own', [['', 'choice', a, alts, '']], work];
const old = {
  a: { txt: 'It is ___ today.\n① cold   ② coldly   ③ a cold', key: k('①') },
  b: { txt: 'He ___ fast.\n① run   ② runs   ③ running', key: k('①') }, // 처음에 정답을 잘못 등록
  c: { txt: 'She ___ happy.\n① is   ② are   ③ am', key: k('①') },
  d: { txt: 'I ___ it.\n① like   ② likes', key: ['own', [['', 'word', 'like', [], '']], ''] },
  f: { txt: 'Pick.\n① A   ② B   ③ C', key: k('①') },
  g: { txt: 'He ___ fast.\n① run   ② runs   ③ running', key: k('②') }, // 오답 보기 글이 바뀜
  h: { txt: 'He ___ fast.\n① run   ② runs   ③ run', key: k('②') }, // 같은 글의 보기가 둘
  i: { txt: 'She ___ tall.\n① is   ② are', key: k('①') }, // 지문만 고침, 차례 같음
  j: { txt: 'Choices: ①<u>run</u>, ②<u>runs</u>, ③<u>running</u>. The dog ___ daily.', key: k('②') }, // 보기가 문장 안에
  m: { txt: 'Choices: ①<u>is</u>, ②<u>are</u>. She ___ tall.', key: k('②') }, // 보기가 문장 안에, 정답만 바로잡음
};
const fresh = {
  a: { txt: 'It is ___ today.\n① a cold   ② coldly   ③ cold', key: k('③') },
  b: { txt: 'He ___ fast.\n① runs   ② running   ③ run', key: k('①', [], '①의 runs 는 3인칭 단수예요.') },
  c: { txt: 'She ___ very happy.\n① am   ② are   ③ is', key: k('③') },
  d: { txt: 'I ___ it.\n① like   ② likes', key: ['own', [['', 'word', 'like', ['Like'], '']], ''] },
  e: { txt: 'new', key: null },
  f: { txt: 'Pick.\n① C   ② A   ③ B', key: k('②', ['①']) },
  g: { txt: 'He ___ fast.\n① runs   ② ran   ③ run', key: k('①') },
  h: { txt: 'He ___ fast.\n① runs   ② run   ③ run', key: k('①') },
  i: { txt: 'She ___ so tall.\n① is   ② are', key: k('①') },
  j: { txt: 'Choices: ①<u>runs</u>, ②<u>running</u>, ③<u>run</u>. The dog ___ daily.', key: k('①') },
  m: { txt: 'Choices: ①<u>is</u>, ②<u>are</u>. She ___ tall.', key: k('①') },
};
const { snap: out, held } = keepOrder(old, fresh);
assert.equal(out.a.txt, old.a.txt);
assert.deepEqual(gradeQ(out.a, ['①']), [1]);
assert.equal(out.b.txt, old.b.txt);
assert.deepEqual(gradeQ(out.b, ['②']), [1]); // 실제 runs 를 고른 학생
assert.deepEqual(gradeQ(out.b, ['①']), [0]);
assert.equal(out.b.key[2], '②의 runs 는 3인칭 단수예요.'); // 해설 번호도 낸 차례로
assert.equal(out.c, old.c); // 지문과 차례가 같이 바뀜 → 그대로
assert.equal(out.d, fresh.d);
assert.equal(out.e, fresh.e);
assert.equal(out.f.txt, old.f.txt);
assert.deepEqual(gradeQ(out.f, ['①']), [1]);
assert.deepEqual(gradeQ(out.f, ['③']), [1]);
assert.deepEqual(gradeQ(out.f, ['②']), [0]);
assert.equal(out.g, old.g); // 하나하나 맞출 수 없음 → 낸 때 그대로
assert.deepEqual(gradeQ(out.g, ['②']), [1]);
assert.equal(out.h, old.h);
assert.equal(out.i, fresh.i); // 지문만 고침
assert.equal(out.j, old.j); // 보기를 맞춰 볼 수 없고 지문이 바뀜 → 낸 때 그대로
assert.deepEqual(gradeQ(out.j, ['②']), [1]);
assert.equal(out.m, fresh.m); // 지문 그대로 정답만 바로잡음 → 새로 담아요
assert.deepEqual(gradeQ(out.m, ['①']), [1]);
assert.deepEqual(held.sort(), ['c', 'g', 'h', 'j']);
assert.deepEqual(keepOrder(null, fresh), { snap: fresh, held: [] });
