// 학생이 누른 번호와 저장된 문법 정답을 같은 선택지 집합으로 채점해요.
import assert from 'node:assert/strict';
import { gradeQ } from '../src/api_grammar_class.js';
import { normalizeGrammarAnswer } from '../public/assets/grammar/answer.js';

const question = { key: ['own', [['', 'choice', '③④', ['①②']]]] };
for (const given of ['③, ④', '④, ③', '３,４', '③, ③, ④', '①, ②']) {
  assert.deepEqual(gradeQ(question, [given]), [1]);
}
for (const given of ['', '③', '④', '②, ③, ④', '34']) {
  assert.deepEqual(gradeQ(question, [given]), [0]);
}
assert.equal(normalizeGrammarAnswer('choice', '①⑩'), normalizeGrammarAnswer('choice', '10, 1'));
assert.equal(normalizeGrammarAnswer('count', '12'), '12');
assert.notEqual(normalizeGrammarAnswer('count', '12'), normalizeGrammarAnswer('count', '1, 2'));
assert.equal(normalizeGrammarAnswer('choice', '⑤'), '5');
assert.equal(normalizeGrammarAnswer('word', 'Grade ⑩'), 'grade 10');
assert.equal(normalizeGrammarAnswer('ox', '×'), 'x');
