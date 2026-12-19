// 본문이 딸리지 않은 서술형 검사 (12/15 학생 신고: "본문에서 찾아 쓰시오"인데 화면에 본문이 없음)
// 실행: cloud 에서 node scripts/check-quiz-passage.mjs (Node 22.5+ 내장 SQLite)
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { needsPassage, passageFor, pickPassage, lectureSentences, attachPassages, publicQuiz, CTX_MASK } from '../src/quiz.js';

const sents = ['I have a big family.', 'My mother cooks on weekdays.', 'My father cooks dinner on Sundays.', 'We eat together.', 'I love my family.'];
const script = JSON.stringify({ sentences: sents.map((en, i) => ({ n: i + 1, en })) });
const blank = { type: 'sa', kind: 'blank', q: '다음은 본문 내용을 정리한 것이다. 빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'On _____, my father cooks dinner.', answer: 'Sundays', accept: ['Sunday'], hint: '본문에서 찾아 한 단어로, S로 시작' };
const refer = { type: 'sa', kind: 'refer', q: '밑줄 친 He가 가리키는 것을 본문에서 찾아 영어로 쓰시오.', text: 'My brother studies English every day. __He__ plays soccer after school.', answer: 'My brother' };
const form = { type: 'sa', kind: 'form', q: '괄호 안의 단어를 알맞은 형태로 바꿔 쓰시오.', text: 'Jimin ( have ) a cute dog.', answer: 'has' };
const word = { type: 'sa', kind: 'word', q: '다음 뜻에 해당하는 단어를 쓰시오.', text: 'the people you live with', answer: 'family', hint: '본문에서 찾아 한 단어로, f로 시작' };
const ctxBlank = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'We eat _____.', answer: 'together' };
const mc = { type: 'mc', area: 'content', q: '이 글의 주제로 알맞은 것은?', choices: ['a', 'b', 'c', 'd', 'e'], answer: 0 };

// 1. 어떤 문항에 본문이 필요한가
assert.equal(needsPassage(blank), true, '본문에서 찾는 빈칸인데 text 에 답이 없으면 필요');
assert.equal(needsPassage(refer), false, 'text 에 답이 있으면 필요 없음');
assert.equal(needsPassage(form), false, '형태 바꾸기는 대상 아님');
assert.equal(needsPassage(word), true, '단어 쓰기인데 text 에 답이 없으면 필요');
assert.equal(needsPassage(ctxBlank), false, '본문에서 찾으라고 하지 않은 빈칸은 대상 아님');
assert.equal(needsPassage(mc), false, '객관식은 대상 아님');
assert.equal(needsPassage({ ...refer, text: '__He__ plays soccer after school.' }), true);
assert.equal(needsPassage({ ...blank, accept: [], answer: 'the Sundays', text: 'It is on Sundays. On _____, he cooks.' }), false, '관사 차이는 봐줌');

// GPT #1143: 발문 두 가지
assert.equal(needsPassage({ ...blank, q: '빈칸에 알맞은 말을 위 글에서 찾아 쓰시오.', hint: '' }), true, "'위 글에서 찾아'도 대상");
assert.equal(needsPassage({ ...blank, q: '다음 지문을 읽고 빈칸에 알맞은 형태로 바꿔 쓰시오.', hint: '' }), false, '형태 바꾸기 빈칸은 대상 아님');
assert.equal(needsPassage({ ...blank, q: '다음 지문을 읽고 물음에 답하시오. 빈칸에 알맞은 말을 쓰시오.', hint: '' }), false, '찾으라는 말이 없으면 대상 아님');

assert.equal(needsPassage({ ...blank, q: '빈칸에 알맞은 말을 본문에서 찾아 형태를 바꾸지 말고 쓰시오.', hint: '' }), true, "'형태를 바꾸지 말고'는 찾아 쓰기");
assert.equal(needsPassage({ ...blank, q: '빈칸에 알맞은 말을 본문에서 찾아 형태 그대로 쓰시오.', hint: '' }), true);
assert.equal(needsPassage({ ...blank, q: '본문에서 찾아 알맞은 형태로 쓰시오.', hint: '' }), false);

// 2. 붙이는 문장: 답이 든 문장 하나만
const L = { script };
assert.deepEqual(lectureSentences(L), sents);
assert.equal(passageFor(blank, sents), sents[2]);
assert.equal(passageFor(word, sents), sents[0], '답이 여러 문장에 있으면 첫 문장');
assert.equal(passageFor({ ...word, ref: '5번 문장' }, sents), sents[4], 'ref 가 가리키는 문장에 답이 있으면 그 문장');
assert.deepEqual(pickPassage({ ...blank, answer: 'Mondays', accept: [] }, sents), { ctx: '', why: 'none' }, '지문에 답이 없으면 붙이지 않음');
assert.deepEqual(lectureSentences({ passage: 'He said "Go." Then we left! Why? No reason' }), ['He said "Go."', 'Then we left!', 'Why?', 'No reason']);
// 원문에 빈칸만 뚫은 문항은 그 문장을 붙이지 않음 (베껴 쓰기가 됨)
const kite = ['Mina flies a red kite.', 'Her brother carries a box.', 'They walk to the park.'];
const selfBlank = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'Mina _____ a red kite.', answer: 'flies' };
assert.deepEqual(pickPassage(selfBlank, kite), { ctx: '', why: 'self' }, '앞뒤 문장만 주지 않음: 찾아 쓸 낱말이 없어서 근거가 안 됨 (GPT #1146)');
// 같은 낱말이 다른 문장에 있어도 그 문장을 본문이라고 내놓지 않음 (GPT #1144: 'A red car stops.' 사례)
const car = ['Tom is here.', 'Mina flies a red kite.', 'A red car stops.', 'It is fast.'];
const redBlank = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'Mina flies a _____ kite.', answer: 'red', ref: '2번 문장' };
assert.deepEqual(pickPassage(redBlank, car), { ctx: '', why: 'self' });
assert.deepEqual(pickPassage({ ...redBlank, ref: '' }, car), { ctx: '', why: 'self' }, 'ref 가 없어도 같음');
assert.equal(pickPassage({ ...redBlank, text: 'The kite that Mina flies is _____.' }, car).ctx, car[1], '요약문이면 ref 가 가리키는 근거 문장');
// ref 가 문장을 적었으면 그 문장만: 같은 낱말이 앞 문장에 있어도 넘어가지 않음
const redSum = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'The car is _____.', answer: 'red', ref: '3번 문장' };
assert.equal(pickPassage(redSum, car).ctx, car[2]);
assert.equal(pickPassage({ ...redSum, ref: '' }, car).ctx, car[1], 'ref 가 없으면 답이 든 첫 문장');
assert.deepEqual(pickPassage(redSum, car, [{ type: 'sa', kind: 'word', q: '배열하시오.', text: '(stops, a red car)', answer: 'x' }]), { ctx: '', why: 'clash' }, 'ref 문장을 못 쓰면 다른 문장으로 넘어가지 않고 clash');
// 다른 문항이 바꿔서 낸 문장은 붙이지 않음 (답이 보임). 다른 문항 정답 문장은 ctx 에 없어야 함
const formBox = { type: 'sa', kind: 'form', q: '괄호 안의 단어를 알맞은 형태로 바꿔 쓰시오.', text: 'Her brother ( carry ) a box.', answer: 'carries' };
const sumBlank = { type: 'sa', kind: 'blank', q: '다음 요약문의 빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'Mina has a _____ kite.', answer: 'red' };
assert.equal(passageFor(sumBlank, kite, [formBox, sumBlank]), kite[0]);
assert.equal(passageFor(sumBlank, kite, [formBox, sumBlank]).includes('carries'), false, '다른 문항의 답 문장은 붙지 않음');
const boxWord = { type: 'sa', kind: 'word', q: '다음 뜻에 해당하는 단어를 본문에서 찾아 쓰시오.', text: 'a container with flat sides', answer: 'box' };
// 필수 근거 문장을 다른 문항이 바꿔 냈으면 그 문항이 묻는 낱말만 가리고 붙임 (12/15 세어 보니 숙제에만 111문항)
assert.deepEqual(pickPassage(boxWord, kite, [formBox, boxWord]), { ctx: `Her brother ${CTX_MASK} a box.`, why: '', how: 'masked' });
// (A) [ a / b ] 로 고르게 한 낱말도 가림
const pickAB = { type: 'mc', area: 'grammar', q: '(A)에 알맞은 것은?', text: 'Her brother (A) [ carry / carries ] a box.', choices: ['a', 'b', 'c', 'd', 'e'], answer: 1 };
assert.equal(passageFor(boxWord, kite, [pickAB, boxWord]), `Her brother ${CTX_MASK} a box.`);
// 낱말 배열 문항이 그 문장을 묻고 있으면 가릴 낱말이 없어서 못 붙임
const arrange = { type: 'sa', kind: 'word', q: '낱말을 바르게 배열하시오.', text: '(a box, carries, her brother)', answer: 'x' };
assert.deepEqual(pickPassage(boxWord, kite, [arrange, boxWord]), { ctx: '', why: 'clash' });
// 가려야 할 낱말이 내 답이면 못 붙임
assert.deepEqual(pickPassage({ ...boxWord, answer: 'carries', text: 'to hold and take something' }, kite, [formBox]), { ctx: '', why: 'clash' });
// 가리지 않아도 되는 문장이 있으면 그쪽을 씀
const two = ['Tom has a box.', 'Her brother carries a box.'];
assert.deepEqual(pickPassage(boxWord, two, [formBox]), { ctx: two[0], why: '', how: 'plain' });
// 요약문 + ref: 가림 없는 다른 문장(자동차)으로 넘어가지 않고 ref 문장을 가려서 붙임 (GPT #1146 재검)
const kc2 = ['Mina flies a red kite.', 'A red car stops.'];
const kiteIs = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'The kite is _____.', answer: 'red', ref: '1번 문장' };
const fliesB = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'Mina _____ a red kite.', answer: 'flies' };
assert.deepEqual(pickPassage(kiteIs, kc2, [fliesB, kiteIs]), { ctx: `Mina ${CTX_MASK} a red kite.`, why: '', how: 'masked' });
// ref 문장을 가릴 수도 없으면 범위 밖으로 넘어가지 않음
assert.deepEqual(pickPassage(kiteIs, kc2, [{ type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'Mina flies a _____ kite.', answer: 'red' }, kiteIs]), { ctx: '', why: 'clash' });
// 빈칸 문항이 적어 둔 ref 문장에 답이 없으면 다른 문장으로 넘어가지 않음 (GPT #1146: blue kite / red car)
const blue = ['Mina flies a blue kite.', 'A red car stops.'];
assert.deepEqual(pickPassage(kiteIs, blue), { ctx: '', why: 'none' });
assert.equal(pickPassage({ ...kiteIs, ref: '' }, blue).ctx, blue[1], '번호가 아예 없으면 전체에서 찾음(대조군)');
assert.equal(pickPassage({ ...kiteIs, ref: '글 전체' }, blue).ctx, blue[1]);
// 합자(ﬂ)가 든 원문도 가려짐: 찾기와 가리기를 같은 글자로 (GPT #1146)
const lig = ['Mina ﬂies a red kite.'];
const kiteWord = { type: 'sa', kind: 'word', q: '다음 뜻에 해당하는 단어를 본문에서 찾아 쓰시오.', text: 'a toy that flies in the wind on a string', answer: 'kite' };
const fliesBlank = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'Mina _____ a red kite.', answer: 'flies' };
const ligPick = pickPassage({ ...kiteWord, text: 'a toy on a string' }, lig, [fliesBlank]);
assert.equal(ligPick.how, 'masked');
assert.equal(/flies|ﬂies/.test(ligPick.ctx), false, '합자 낱말도 가려짐');
assert.equal(ligPick.ctx, `Mina ${CTX_MASK} a red kite.`);
// 다른 문항의 답이 여러 낱말이면 그 구간을 통째로: 그 문항의 다른 곳에 같은 낱말이 있어도 새지 않음
const multi = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: 'Mina _____ kite. She flies high.', answer: 'flies a red' };
const multiPick = pickPassage({ ...kiteWord, text: 'a toy on a string' }, ['Mina flies a red kite today in the big park.'], [multi]);
assert.equal(multiPick.ctx, `Mina ${CTX_MASK} ${CTX_MASK} ${CTX_MASK} kite today in the big park.`);
assert.deepEqual(pickPassage({ ...kiteWord, text: 'a toy on a string' }, ['Mina flies a red kite.'], [multi]), { ctx: '', why: 'clash' }, '5낱말 중 3낱말을 가려야 하면 40% 를 넘어서 못 붙임');
// 40% 는 가린 낱말이 나온 횟수로 셈 (고유 낱말 수가 아님)
const gogo = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 쓰시오.', text: '_____ kite.', answer: 'Go go go' };
assert.deepEqual(pickPassage({ ...kiteWord, text: 'a toy on a string' }, ['Go go go kite.'], [gogo]), { ctx: '', why: 'clash' });

// 세 낱말짜리 짧은 문장: 낱말 비율(2/3)로는 못 잡지만 다른 문항을 정답으로 되돌리면 같은 문장 (GPT #1143 재검)
const short = ['Mina flies kites.', 'She is happy.'];
const formShort = { type: 'sa', kind: 'form', q: '괄호 안의 단어를 알맞은 형태로 바꿔 쓰시오.', text: 'Mina ( fly ) kites.', answer: 'flies' };
const sumShort = { type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 위 글에서 찾아 쓰시오.', text: 'The child _____ something.', answer: 'flies' };
assert.deepEqual(pickPassage(sumShort, short, [formShort, sumShort]), { ctx: '', why: 'clash' });
assert.equal(passageFor(sumShort, short, [sumShort]), short[0], '부딪치는 문항이 없으면 붙임');
const fixShort = { type: 'sa', kind: 'fix', q: '어법상 틀린 곳을 찾아 고쳐 쓰시오.', text: 'ⓐ__Mina__ ⓑ__fly__ ⓒ__kites__.', mark: 'ⓑ', answer: 'flies' };
assert.deepEqual(pickPassage(sumShort, short, [fixShort, sumShort]), { ctx: '', why: 'clash' }, '어법 고치기로 낸 문장도 같음');
// 지문을 그대로 실은 다른 문항(주제 등)은 이미 보이는 글이라 부딪치는 것이 아님
const whole = { type: 'mc', area: 'topic', q: '다음 글의 주제로 가장 적절한 것은?', text: kite.join(' '), choices: ['a', 'b', 'c', 'd', 'e'], answer: 0 };
assert.equal(passageFor(boxWord, kite, [whole, boxWord]), kite[1]);
// 가리키는 말: 대명사 문장 앞쪽에서 대상이 든 문장을 고름
const story = ['Tom has a dog.', 'The dog is brown.', 'Tom walks it every day.', 'The dog likes the park.'];
const ref2 = { type: 'sa', kind: 'refer', q: '밑줄 친 it이 가리키는 것을 본문에서 찾아 쓰시오.', text: 'Tom walks __it__ every day.', answer: 'the dog', accept: ['dog'] };
assert.equal(needsPassage(ref2), true);
assert.equal(passageFor(ref2, story), story[1], '대명사 문장 바로 앞의 대상 문장');
assert.equal(pickPassage({ ...ref2, ref: '3번 문장' }, story).ctx, story[1], 'ref 가 대명사 문장을 가리켜도 앞 문장의 대상을 찾음(빈칸에만 둔 제한과 구분)');

// 3. 학생에게 보내는 문항에 ctx 만 붙고 정답은 새지 않음
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE lectures (id INTEGER PRIMARY KEY, script TEXT, passage TEXT)');
db.prepare('INSERT INTO lectures VALUES (?, ?, ?)').run(7, script, null);
db.prepare('INSERT INTO lectures VALUES (?, ?, ?)').run(8, null, 'A dog runs. The cat sleeps on Mondays. Birds sing.');
const env = { DB: { prepare(sql) { return { args: [], bind(...a) { this.args = a; return this; }, async all() { return { results: db.prepare(sql).all(...this.args) }; } }; } } };
const items = [mc, blank, refer, form, { ...blank, text: 'The cat likes to sleep every _____.', answer: 'Mondays', accept: ['Monday'], src: { l: 8 } }, { ...word, answer: 'nothing' }].map((x, i) => ({ no: i + 1, src: { l: 7 }, ...x }));
const pub = publicQuiz({ ver: 1, items });
await attachPassages(env, pub.items, items, (it) => it.src && it.src.l);
assert.deepEqual(pub.items.map((x) => !!x.ctx), [false, true, false, false, true, false]);
assert.equal(pub.items[1].ctx, sents[2]);
assert.equal(pub.items[4].ctx, 'The cat sleeps on Mondays.');
for (const x of pub.items) for (const k of ['answer', 'accept', 'why', 'ref', 'src']) assert.equal(k in x, false, `학생에게 ${k} 가 가면 안 됨`);
// 강의 번호를 모르면 아무것도 하지 않음 (DB 도 안 읽음)
const pub2 = publicQuiz({ ver: 1, items });
await attachPassages({ DB: { prepare() { throw new Error('DB 를 읽으면 안 됨'); } } }, pub2.items, items, () => 0);
assert.equal(pub2.items.some((x) => x.ctx), false);

// 원문 빈칸 문항에는 아무것도 붙지 않음
const selfIt = [{ no: 1, type: 'sa', kind: 'blank', q: '빈칸에 알맞은 말을 본문에서 찾아 쓰시오.', text: 'We eat _____.', answer: 'together', src: { l: 7 } }];
const pubS = publicQuiz({ ver: 1, items: selfIt });
await attachPassages(env, pubS.items, selfIt, (it) => it.src.l);
assert.equal('ctx' in pubS.items[0], false);

// 강의가 50개를 넘는 묶음도 모두 붙음 (GPT #1143)
for (let i = 100; i < 160; i++) db.prepare('INSERT INTO lectures VALUES (?, ?, ?)').run(i, script, null);
const many = Array.from({ length: 60 }, (_, i) => ({ no: i + 1, ...blank, text: `Summary ${i}: on _____, dinner is by father.`, src: { l: 100 + i } }));
const pub3 = publicQuiz({ ver: 1, items: many });
await attachPassages(env, pub3.items, many, (it) => it.src.l);
assert.equal(pub3.items.filter((x) => x.ctx === sents[2]).length, 60);

console.log('본문이 딸리지 않은 서술형 검사 통과: 판정 14, 문장 고르기 40, 붙이기 7');
