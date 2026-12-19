// 합성 문장으로 서버, 미리보기, 빈칸, 낱말별 오답 표시를 같은 기준으로 검사해요.
import assert from 'node:assert/strict';
import { gradeListen } from '../src/api_listen.js';
import { normText, wordDiff } from '../public/assets/listen/common.js';

// 학생 모듈이 시작할 때 찾는 스타일시트는 이미 있다고 두고, 실제 빈칸 함수를 써요.
globalThis.document = { querySelector: () => true };
const { clozeLine } = await import('../public/assets/listen/student.js');
delete globalThis.document;

const cases = [
  ['Kim said, ‘Wait here.’', 'Kim said, “Wait here.”', true],
  ["I wrote 'yes' on the teachers' board.", "I wrote yes on the teachers’ board.", true],
  ["I read 'news' at the students' club.", 'I read news at the students club.', false],
  ["Ava said, 'The dogs' bowls are full.'", "Ava said the dogs' bowls are full", true],
  ["Ava said, 'The dogs' bowls are full.'", 'Ava said the dogs bowls are full', false],
  ["Say 'we’re ready!' now.", "Say we're ready now", true],
  ["Say 'we’re ready!' now.", 'Say were ready now', false],
  ['The students’ books arrived.', "The students' books arrived!", true],
  ['The students’ books arrived.', 'The students books arrived!', false],
  ['Eight a.m. is fine.', '8 AM IS FINE!', true],
];
for (const [target, typed, ok] of cases) {
  assert.equal(normText(typed) === normText(target), ok, target);
  assert.equal(gradeListen({ qs: [{ ans: target }] }, [typed]).results[0], Number(ok), target);
}

for (const [target, typed] of [["'Jump!'", 'Jump'], ['‘Jump!’', 'Jump'], ["‘Don’t!’", "Don't"], ["Dogs’", "Dogs'"]]) {
  const [w] = clozeLine(target, 'fixture');
  assert.equal(w.blank, true);
  assert.equal(normText(typed), normText(w.core));
  assert.equal(normText(w.pre + typed + w.post), normText(target));
  assert.equal(w.pre + w.core + w.post, target);
}

const target = 'Pack the long-term plan today.';
const missed = (typed) => wordDiff(typed, target).filter((w) => !w.ok).map((w) => w.w);
assert.deepEqual(missed(target), []);
assert.deepEqual(missed('Pack the long term plan now.'), ['today.']);
assert.deepEqual(missed('Pack the long team plan today.'), ['long-term']);
console.log('듣기 받아쓰기 인용부호, 축약과 소유격, 하이픈 낱말 표시 통과');
