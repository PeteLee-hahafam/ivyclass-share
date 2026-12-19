import assert from 'node:assert/strict';
import { marksForPrint, normalizeScript } from '../public/assets/board.js';

function shapes(en, parts) {
  const [sentence] = normalizeScript({
    sentences: [{ en, marks: parts.map(([text, label, type = 'under']) => ({ text, label, type })) }],
  }).sentences;
  return marksForPrint(sentence).filter((mark) => mark.type !== 'label')
    .map((mark) => [mark.type, en.slice(mark.s, mark.e)]);
}

// 대본은 Let's를 따로 표시하거나 동사 범위에 넣어 올 수 있어요.
for (const parts of [
  [['go', 'V'], ['to the park', '전치사구', 'box']],
  [["Let's", 'V'], ['go', 'V'], ['to the park', '전치사구', 'box']],
  [["Let's", 'S'], ['go', 'V'], ['to the park', '전치사구', 'box']],
  [["Let's go", 'V'], ['to the park', '전치사구', 'box']],
]) {
  assert.deepEqual(shapes("Let's go to the park.", parts), [['circle', "Let's go"], ['paren', 'to the park']]);
}
assert.deepEqual(shapes('Let’s not open the box.', [
  ['not', '부사', 'box'], ['open', 'V'], ['the box', 'O'],
]), [['circle', 'Let’s not open'], ['under', 'the box']]);

// 일반 사역동사 뒤의 보어와 다른 동사 덩어리는 기존 판서 범위를 써요.
assert.deepEqual(shapes('Let them go.', [
  ['Let', 'V'], ['them', 'O'], ['go', 'O.C'],
]), [['circle', 'Let'], ['under', 'them'], ['under', 'go']]);
assert.deepEqual(shapes('We will also walk.', [
  ['We', 'S'], ['will', 'V'], ['also', '부사', 'box'], ['walk', 'V'],
]), [['under', 'We'], ['circle', 'will also walk']]);
