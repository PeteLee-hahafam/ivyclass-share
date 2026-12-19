import assert from 'node:assert/strict';
import { marksForPrint, STYLE_PRESETS } from '../public/assets/board.js';

function shapes(en, verb, object, complement, { type, label = 'O.C', style } = {}) {
  const marks = [
    { id: 'verb', text: verb, label: 'V', type: 'under' },
    { id: 'object', text: object, label: 'O', type: 'under' },
    { id: 'complement', text: complement, label, type },
  ];
  return marksForPrint({ en, marks }, style).map(({ s, e, type }) => [type, en.slice(s, e)]);
}

for (const type of ['under', 'box', 'circle']) {
  assert.deepEqual(shapes('I saw him run.', 'saw', 'him', 'run', { type }), [
    ['circle', 'saw'], ['under', 'him'], ['under', 'run'],
  ]);
  assert.deepEqual(shapes('They named her team captain.', 'named', 'her', 'team captain', { type, label: 'OC' }), [
    ['circle', 'named'], ['under', 'her'], ['under', 'team captain'],
  ]);
}
for (const type of ['under', 'box']) {
  assert.deepEqual(shapes('She made us close the door.', 'made', 'us', 'close the door', { type }), [
    ['circle', 'made'], ['under', 'us'], ['paren', 'close the door'],
  ]);
}
assert.deepEqual(shapes('We found her at home.', 'found', 'her', 'at home', { type: 'box', label: '전치사구' }), [
  ['circle', 'found'], ['under', 'her'], ['paren', 'at home'],
]);
assert.deepEqual(shapes('I saw him run.', 'saw', 'him', 'run', { type: 'box', style: STYLE_PRESETS.sample.style }), [
  ['under', 'saw'], ['under', 'him'], ['box', 'run'],
]);
