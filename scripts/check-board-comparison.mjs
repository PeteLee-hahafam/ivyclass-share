import assert from 'node:assert/strict';
import { marksForPrint } from '../public/assets/board.js';

function shapes(en, verb, complement, suffix, type = 'under', style) {
  const marks = [
    { id: 'verb', text: verb, label: 'V', type: 'under' },
    { id: 'complement', text: complement, label: 'C', type },
  ];
  if (suffix) marks.push({ id: 'suffix', text: suffix, type: 'box' });
  return marksForPrint({ en, marks }, style)
    .filter(({ type }) => type !== 'label')
    .map(({ s, e, type }) => [type, en.slice(s, e)]);
}

assert.deepEqual(shapes('This book is more interesting than that one.', 'is', 'more interesting than that one'), [
  ['circle', 'is more interesting'], ['paren', 'than that one'],
]);
assert.deepEqual(shapes('I am as tall as my father.', 'am', 'as tall as my father', null, 'box'), [
  ['circle', 'am as tall'], ['paren', 'as my father'],
]);
assert.deepEqual(shapes('He is not as old as she is.', 'is', 'as old as she is', 'as she is'), [
  ['circle', 'is not as old'], ['paren', 'as she is'],
]);
assert.deepEqual(shapes('They are taller than you.', 'are', 'taller', 'than you'), [
  ['circle', 'are taller'], ['paren', 'than you'],
]);
assert.deepEqual(shapes('He is more than happy.', 'is', 'more than happy'), [
  ['circle', 'is more than happy'],
]);
assert.deepEqual(shapes('He was a teacher rather than a lawyer.', 'was', 'a teacher rather than a lawyer'), [
  ['circle', 'was'], ['paren', 'a teacher rather than a lawyer'],
]);
