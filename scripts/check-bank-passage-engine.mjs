// 엔진(bankgen.py)과 사이트(quiz.js)가 '본문이 있어야 푸는 서술형'을 같은 기준으로 보는지 (1.14.5, GPT #1143 권고)
// 실행: cloud 에서 node scripts/check-bank-passage-engine.mjs
import assert from 'node:assert/strict';
import { needsPassage, pickPassage } from '../src/quiz.js';
import { runPythonJson } from './python-runner.mjs';

const sents = ['Mina flies a red kite.', 'Her brother carries a box.', 'They walk to the park.'];
const find = '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.';
const cases = [
  { name: '요약문 빈칸, ref 있음', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina has a _____ kite.', answer: 'red', ref: '1번 문장' }, need: true, problems: 0 },
  { name: 'ref 가 글 전체', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina has a _____ kite.', answer: 'red', ref: '글 전체' }, need: true, problems: 1 },
  { name: 'ref 가 다른 문장', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina has a _____ kite.', answer: 'red', ref: '3번 문장' }, need: true, problems: 1 },
  { name: '원문에 빈칸만', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina _____ a red kite.', answer: 'flies', ref: '1번 문장' }, need: true, problems: 1, why: 'self' },
  // GPT #1144: 다른 문장에 같은 정답이 있어도 원문 빈칸은 막아요(아래 sents2 로 따로 돌림)
  { name: '지문에 답 없음', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina has a _____ kite.', answer: 'blue', ref: '1번 문장' }, need: true, problems: 1, why: 'none' },
  { name: '위 글에서 찾아', x: { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 위 글에서 찾아 쓰시오.', text: 'Mina has a _____ kite.', answer: 'red', ref: '1번 문장' }, need: true, problems: 0 },
  { name: '형태를 바꾸지 말고', x: { type: 'sa', kind: 'blank', q: '본문에서 찾아 형태를 바꾸지 말고 쓰시오.', text: 'Mina has a _____ kite.', answer: 'red', ref: '1번 문장' }, need: true, problems: 0 },
  { name: '알맞은 형태로 바꿔', x: { type: 'sa', kind: 'blank', q: '다음 지문을 읽고 빈칸에 알맞은 형태로 바꿔 쓰시오.', text: 'Mina has a _____ kite.', answer: 'red' }, need: false, problems: 0 },
  { name: '찾으라는 말 없는 빈칸', x: { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'They walk to the _____.', answer: 'park' }, need: false, problems: 0 },
  { name: '단어 쓰기, text 에 답 없음', x: { type: 'sa', kind: 'word', q: '다음 뜻에 해당하는 단어를 쓰시오.', text: 'a container with flat sides', answer: 'box', ref: '2번 문장' }, need: true, problems: 0 },
  { name: '가리키는 말, text 에 대상 있음', x: { type: 'sa', kind: 'refer', q: '밑줄 친 They가 가리키는 것을 쓰시오.', text: 'Mina flies a red kite. Her brother carries a box. __They__ walk to the park.', answer: 'Mina and her brother', accept: ['Her brother'] }, need: false, problems: 0 },
  { name: '형태 바꾸기는 대상 아님', x: { type: 'sa', kind: 'form', q: '알맞은 형태로 쓰시오.', text: 'Her brother ( carry ) a box.', answer: 'carries' }, need: false, problems: 0 },
  { name: '객관식은 대상 아님', x: { type: 'mc', area: 'topic', q: '이 글의 주제는?', choices: ['a', 'b', 'c', 'd', 'e'], answer: 0 }, need: false, problems: 0 },
];

// 같은 정답이 다른 문장에도 있을 때(GPT #1144 사례): 원문 빈칸은 엔진·사이트 모두 막고, 요약문은 근거 문장(1번)을 그대로 붙여요
const sents2 = ['Mina flies a red kite.', 'A red car stops.', 'They walk to the park.'];
const cases2 = [
  { name: '원문 빈칸 + 다른 문장에 같은 답', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina flies a _____ kite.', answer: 'red', ref: '1번 문장' }, problems: 1, why: 'self', ctx: '' },
  { name: '요약문 빈칸 + 다른 문장에 같은 답', x: { type: 'sa', kind: 'blank', q: find, text: 'Mina has a _____ kite.', answer: 'red', ref: '1번 문장' }, problems: 0, why: '', ctx: 'Mina flies a red kite.' },
  { name: '요약문 빈칸, 근거를 2번으로', x: { type: 'sa', kind: 'blank', q: find, text: 'There is a _____ car.', answer: 'red', ref: '2번 문장' }, problems: 0, why: '', ctx: 'A red car stops.' },
];
const py2 = runPythonJson(
  `import sys, json
sys.path.insert(0, 'engine')
from ivy_engine import bankgen as b
d = json.loads(sys.argv[1])
print(json.dumps([len(b.passage_problems(c['x'], d['sents'])) for c in d['cases']]))`,
  [JSON.stringify({ sents: sents2, cases: cases2 })],
);
cases2.forEach((c, i) => {
  assert.equal(py2[i], c.problems, `엔진이 고치라고 하는 수: ${c.name}`);
  const p = pickPassage(c.x, sents2);
  assert.equal(p.why, c.why, `사이트 판정: ${c.name}`);
  assert.equal(p.ctx, c.ctx, `사이트가 실제로 붙인 문장: ${c.name}`);
});

const py = runPythonJson(
  `import sys, json
sys.path.insert(0, 'engine')
from ivy_engine import bankgen as b
d = json.loads(sys.argv[1])
print(json.dumps([[b.needs_passage(c['x']), len(b.passage_problems(c['x'], d['sents']))] for c in d['cases']]))`,
  [JSON.stringify({ sents, cases })],
);
cases.forEach((c, i) => {
  assert.equal(needsPassage(c.x), c.need, `사이트 판정: ${c.name}`);
  assert.equal(py[i][0], c.need, `엔진 판정: ${c.name}`);
  assert.equal(py[i][1], c.problems, `엔진이 고치라고 하는 수: ${c.name}`);
  if (c.why) assert.equal(pickPassage(c.x, sents).why, c.why, `사이트가 붙이지 않는 까닭: ${c.name}`);
  // 엔진이 통과시킨 찾아 쓰기 문항에는 사이트가 문장을 붙일 수 있어야 해요
  if (c.need && !c.problems) {
    const ctx = pickPassage(c.x, sents).ctx;
    assert.ok(ctx, `사이트가 문장을 붙임: ${c.name}`);
    const r = /(\d+)\s*번/.exec(c.x.ref || '');
    if (r) assert.equal(ctx, sents[+r[1] - 1], `붙인 문장이 근거 문장과 같음: ${c.name}`);
  }
});
console.log(`엔진과 사이트의 본문 판정 맞춤 검사 통과: ${cases.length + cases2.length}개`);
