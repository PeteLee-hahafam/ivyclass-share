// 교사 QR: 같은 단어를 가진 다른 책으로 이동하지 않고 원래 교재 번호를 읽는지 확인해요.
import assert from 'node:assert/strict';
import { answer, bookPart, bookUnitIndex, buildIndex, buildQuiz, findBookDay, findBookMeta, findQrMeta, findQrSetMeta, finishQuiz, isBookQr, next, qrVisible, studentGate } from '../public/assets/voca/core.js';

const cases = [
  [1, 'cc-19939612', 'cc-1772364', 52],
  [7, 'cc-19939606', 'cc-1809972', 46],
  [19, 'cc-19939594', 'cc-1903622', 37],
  [23, 'cc-19939590', 'cc-1933602', 34],
  [25, 'cc-19939588', 'cc-1935270', 33],
];
let checked = 0;
const eq = (actual, expected) => { assert.equal(actual, expected); checked++; };
for (const [day, id, of, foreignDay] of cases) {
  const copy = { id, t: 'w', st: 'd', of, name: `VOCA MASTER VETERAN 2 (Day${String(day).padStart(2, '0')})` };
  const otherBook = { id: of, t: 'w', st: 'k', name: `강성태 영단어 어원편 DAY ${foreignDay} 하이클래스 버전` };
  const variant = { ...copy, id: id+'-definition', of: id, name: `VOCA MASTER VETERAN 2 _ 영영풀이 (Day${String(day).padStart(2, '0')})` };
  const noPos = { ...variant, id: id+'-nopos', name: `VOCA MASTER VETERAN 2 _ 품사 제외 (Day${String(day).padStart(2, '0')})` };
  // 실제 목록처럼 변형 두 개가 같은 Day 이름으로 함께 있어도 원래 세트를 골라요
  eq(findBookMeta([variant, otherBook, noPos, copy], 'v2', day, null), copy);
  const before = JSON.stringify([otherBook, variant, copy]);
  eq(findBookMeta([otherBook, variant, copy], 'v2', day, null), copy);
  eq(findBookMeta([copy, otherBook], 'V2', String(day), null), copy);
  eq(JSON.stringify([otherBook, variant, copy]), before);
  const kept = { ...copy, id: id+'-kept', st: 'k' };
  eq(findBookMeta([copy, kept], 'v2', day, null), kept);
  eq(findBookMeta([kept, copy], 'v2', day, null), kept);
  eq(findBookMeta([copy, { ...copy, id: id+'-ambiguous' }], 'v2', day, null), null);
}
const base = { id: 'review-only', t: 'w', name: 'VOCA MASTER VETERAN 2 (Day02)' };
eq(findBookMeta([base], 'v2', 2, null), base);
eq(findBookMeta([{...base,t:'s'}], 'v2', 2, null), null);
eq(findBookMeta([{...base,st:'c'},{...base,st:'v'}], 'v2', 2, null), null);
eq(findBookMeta([base], 'a2', 2, null), null);
eq(findBookMeta([base], 'v2', 1, null), null);
eq(findBookMeta([], 'v2', 2, null), null);
const renamed = { ...base, name: '교사용 이름' };
eq(findBookMeta([renamed], 'v2', 2, {setNames:{[renamed.id]:base.name}}), renamed);
eq(findBookMeta([base], 'v2', 2, {setNames:{[base.id]:'교사용 이름'}}), base);
const oldTitle = { ...base, name: '옛이름 VETERAN 2 (Day02)' };
eq(findBookMeta([oldTitle], 'v2', 2, {names:[{from:'옛이름',to:'VOCA MASTER'}]}), oldTitle);
const words = Array.from({length:40},(_,i)=>i+1);
assert.deepEqual(bookPart(words,'A'),words.slice(0,20)); checked++;
assert.deepEqual(bookPart(words,'B'),words.slice(20)); checked++;
console.log(`교사 QR 회귀 검사 ${checked}개 통과 (실제 목록의 다섯 중복 번호, 표준 우선, 다른 책 미연결, 모호한 후보 거절, A/B 유지)`);

// 같은 열쇠라도 다른 권에서는 뜻·표기·예문이 다를 수 있어요. 기록에는 기존 열쇠를 써요.
const basic = { id: 'basic', name: 'BASIC 1 Day01', words: [
  { k: 'common', en: 'common', ko: '흔한', sen: 'A common bird sang.' },
] };
const advanced = { id: 'advanced', name: 'ADVANCED 1 Day01', words: [
  { k: 'common', en: 'Common', ko: '공동의', sen: 'We share a common goal.' },
  { en: 'only', ko: '유일한' }, { en: 'new', ko: '새로운' }, { en: 'dry', ko: '마른' }, { en: 'cool', ko: '시원한' },
] };
const assigned = [basic, advanced];
const unit = { setId: advanced.id, part: 'A' };
const a = bookUnitIndex(assigned, unit);
const b = bookUnitIndex(assigned, { ...unit, part: 'B' });
assert.deepEqual(a.order, ['common', 'only', 'new']);
assert.deepEqual(b.order, ['dry', 'cool']);
assert.deepEqual(bookUnitIndex(assigned, { ...unit, part: '' }).order, [...a.order, ...b.order]);
const word = a.map.get('common');
assert.equal(word.en, 'Common');
assert.equal(word.ko, '공동의');
assert.deepEqual(word.sens.map(s => s.sen), ['We share a common goal.']);
const opts = { cards: {}, day: 10, index: a, mode: 'mean', keys: ['common'], bookUnit: unit };
const quiz = buildQuiz(opts);
const first = quiz.q[0];
assert.deepEqual(new Set(first.opts.map(o => o.t)), new Set(['공동의', '유일한', '새로운']));
const wrong = answer({ ...opts, ses: quiz }, first.opts.findIndex(o => !o.ok));
assert.equal(wrong.ses.fb.target, '공동의');
assert.deepEqual(Object.keys(wrong.cards), ['common']);
const resumed = JSON.parse(JSON.stringify(next(wrong.ses)));
const restored = bookUnitIndex(assigned, resumed.bookUnit);
assert.equal(restored.map.get(resumed.q[resumed.pos].k).en, 'Common');
const retryCard = resumed.q[resumed.pos];
assert.equal(retryCard.opts.find(o => o.ok).t, '공동의');
const right = answer({ day: 10, cards: wrong.cards, index: restored, ses: resumed }, retryCard.opts.findIndex(o => o.ok));
assert.equal(next(right.ses).fin, true);
const missedOnly = buildQuiz({ ...opts, index: restored, keys: Object.keys(right.ses.again), bookUnit: right.ses.bookUnit });
assert.equal(missedOnly.q[0].opts.find(o => o.ok).t, '공동의');
assert.equal(bookUnitIndex([basic], resumed.bookUnit), null);
assert.equal(bookUnitIndex(assigned, { ...unit, part: '?' }), null);
const ordinary = buildIndex(assigned);
const oldQuiz = buildQuiz({ ...opts, bookUnit: null, index: ordinary });
assert.equal(Object.hasOwn(oldQuiz, 'bookUnit'), false);
assert.equal(oldQuiz.q[0].opts.find(o => o.ok).t, '흔한');
const changed = { ...advanced, words: advanced.words.map(w => ({ ...w, ko: w.ko + ' (개정)' })) };
assert.equal(bookUnitIndex([changed], { ...unit, version: a.bookVersion }), null);
assert.equal(bookUnitIndex([JSON.parse(JSON.stringify(advanced))], { ...unit, version: a.bookVersion }).bookVersion, a.bookVersion);

const lie1 = { en: 'lie', ko: '눕다', sen: 'I lie down.' };
const lie2 = { en: 'lie', ko: '거짓말하다', sen: 'Do not lie.' };
const senses = { ...advanced, words: [lie1, lie1, lie2, ...advanced.words.slice(1)] };
const senseIndex = bookUnitIndex([senses], unit);
assert.deepEqual(senseIndex.order.map(k => senseIndex.map.get(k).ko), ['눕다', '거짓말하다', '유일한']);
assert.deepEqual(bookUnitIndex([senses], { ...unit, part: 'B' }).order, ['new', 'dry', 'cool']);
const entries = senseIndex.order.slice(0, 2);
const senseOpts = { ...opts, keys: entries, index: senseIndex };
const both = buildQuiz(senseOpts);
assert.equal(both.q.length, 2);
assert.deepEqual(new Set(both.q.map(c => c.entry)), new Set(entries));
let progress = { cards: {}, ses: both };
while (!progress.ses.fin) {
  const card = progress.ses.q[progress.ses.pos];
  const shown = senseIndex.map.get(card.entry);
  assert.equal(card.k, 'lie');
  assert.equal(card.t, 'r');
  assert.equal(shown.sens[0].sen, shown.ko === '눕다' ? lie1.sen : lie2.sen);
  assert.equal(card.opts.filter(o => o.t === 'lie').length, 1);
  const pick = card.opts.findIndex(o => o.ok === !!card.retry);
  assert.notEqual(pick, -1);
  progress = answer({ ...senseOpts, ...progress }, pick);
  progress.ses = next(progress.ses);
}
assert.deepEqual(Object.keys(progress.cards), ['lie']);
assert.equal(progress.cards.lie.hist.length, 2);
assert.deepEqual(new Set(Object.keys(progress.ses.again)), new Set(entries));
assert.deepEqual(finishQuiz({}, progress.ses, 10).qlog[0].miss, ['lie']);
const repeat = buildQuiz({ ...senseOpts, keys: Object.keys(progress.ses.again) });
assert.deepEqual(new Set(repeat.q.map(c => c.entry)), new Set(entries));
console.log('학생 QR 단원 범위·예문·보기·채점·재개·오답 재시도·배정 해제·일반 퀴즈 통과');

// 학생 책 QR (GPT #1115 검수): 단어장이 없는 반, 학원 전체 숨김, 새로 고침 뒤 이어 풀기
{
  let n = 0;
  const is = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
  // 1) 입구: 반이 없으면 그대로 막고, 단어장이 없는 반은 책 QR 일 때만 들여보내요. 일반 단어 탭은 그대로
  is(studentGate({ cid: null, on: false, want: { code: 'b1', day: 1 } }), 'noclass', '반 없는 계정은 QR 이어도 기존 안내');
  is(studentGate({ cid: 3, on: false, want: null }), 'empty', '빈 반 일반 단어 탭은 기존 빈 안내');
  is(studentGate({ cid: 3, on: false, want: { code: 'b1', day: 0 } }), 'empty', 'Day 없는 주소는 QR 아님');
  is(studentGate({ cid: 3, on: false, want: { code: 'x9', day: 1 } }), 'empty', '없는 권 코드는 QR 아님');
  is(studentGate({ cid: 3, on: false, want: { code: 'b1', day: 1 } }), 'ok', '빈 반 + BASIC 1 QR 은 열림');
  is(studentGate({ cid: 3, on: false, want: { code: 'A1', day: '1' } }), 'ok', '빈 반 + ADVANCED 1 QR(대문자, 글자 Day)도 열림');
  is(studentGate({ cid: 3, on: true, want: null }), 'ok', '단어장 있는 반은 그대로');
  is(isBookQr({ code: 'v2', day: 30 }) && !isBookQr({ code: 'm1', day: 1 }), true, 'QR 권 코드 s·b·a·v 1·2 만');

  // 2) 학원 전체 숨김: 자료 선택과 이미 읽어 둔 세트 양쪽에서 빼요
  const b1d1 = { id: 'cc-b1d1', t: 'w', st: 'k', name: 'VOCA MASTER BASIC 1 (Day01)' };
  const a1d1 = { id: 'cc-a1d1', t: 'w', st: 'k', name: 'VOCA MASTER ADVANCED 1 (Day01)' };
  const catalog = [b1d1, a1d1];
  const hide = { hidden: { [b1d1.id]: true } };
  is(findQrMeta(catalog, 'b1', 1, null), b1d1, '숨김 없으면 BASIC 1 Day01');
  is(findQrMeta(catalog, 'b1', 1, hide), null, '학원 전체에서 숨긴 BASIC 1 Day01 은 QR 로도 안 열림');
  is(findQrMeta(catalog, 'a1', 1, hide), a1d1, '숨기지 않은 ADVANCED 1 은 그대로 열림');
  // 숨긴 원본을 가리키는 같은 Day 변형은 대신 열지 않아요. 다른 책을 가리키는 정상 교재는 그대로
  const def = { id: 'cc-b1d1-def', t: 'w', st: 'd', of: b1d1.id, name: 'VOCA MASTER BASIC 1 _ 영영풀이 (Day01)' };
  is(findQrMeta([b1d1, def], 'b1', 1, null), b1d1, '숨기기 전에는 원본');
  is(findQrMeta([b1d1, def], 'b1', 1, hide), null, '원본을 숨기면 같은 Day 영영풀이로 바꿔 열지 않음');
  // (숨김은 자료 목록에서 빼는 게 아니라 fix.hidden 표시라, 실제 목록에는 숨긴 원본도 늘 함께 있어요)
  for (const [d, id, of] of cases) {
    const v2 = { id, t: 'w', st: 'd', of, name: `VOCA MASTER VETERAN 2 (Day${String(d).padStart(2, '0')})` };
    const other = { id: of, t: 'w', st: 'k', name: '강성태 영단어 어원편 DAY 1 하이클래스 버전' };
    is(findQrMeta([other, v2], 'v2', d, null), v2, `VETERAN 2 Day${d} 정상 교재`);
    is(findQrMeta([other, v2], 'v2', d, { hidden: { [of]: true } }), v2, `VETERAN 2 Day${d} 다른 책을 숨겨도 그대로`);
  }
  is(findQrSetMeta(catalog, b1d1.id, hide), null, '이어 풀기 다시 읽기도 숨긴 세트는 안 읽음');
  is(findQrSetMeta(catalog, a1d1.id, hide), a1d1, '이어 풀기 다시 읽기');
  is(findQrSetMeta(catalog, '', null), null, '세트 번호 없으면 안 읽음');
  is(findQrSetMeta([{ ...a1d1, t: 's' }], a1d1.id, null), null, '문장 세트는 단어 퀴즈로 안 읽음');
  const loaded = [{ ...b1d1, words: [{ en: 'apple', ko: '사과' }] }, { ...a1d1, words: [{ en: 'common', ko: '공동의' }] }];
  is(qrVisible(loaded, hide).map((s) => s.id), [a1d1.id], '이미 읽어 둔 세트도 숨긴 뒤에는 쓰지 않음');
  is(findBookDay(qrVisible(loaded, hide), 'b1', 1), null, '숨긴 뒤 QR Day 를 찾지 않음');

  // 3) 빈 반 학생과 선생님 학생 미리 보기: 같은 VocaStudent 입구와 같은 퀴즈 경로라 둘 다 첫 문제가 나와요
  const words = (w) => w.map(([en, ko]) => ({ en, ko, sen: `${en} sentence.` }));
  const sets = [
    { ...b1d1, words: words([['apple', '사과'], ['river', '강'], ['quiet', '조용한'], ['build', '짓다']]) },
    { ...a1d1, words: words([['common', '공동의'], ['only', '유일한'], ['dry', '마른'], ['cool', '시원한']]) },
  ];
  for (const who of ['학생', '선생님 미리 보기']) {
    for (const [code, set] of [['b1', sets[0]], ['a1', sets[1]]]) {
      is(studentGate({ cid: 7, on: false, want: { code, day: 1 } }), 'ok', `${who} 빈 반 ${code} 입구`);
      const hit = findBookDay(sets, code, 1);
      is(hit && hit.id, set.id, `${who} ${code} Day01 찾음`);
      const idx = bookUnitIndex(sets, { setId: hit.id, part: '' });
      const q = buildQuiz({ cards: {}, day: 1, index: idx, mode: 'mean', keys: idx.order, bookUnit: { setId: hit.id, part: '' } });
      is(q.q.length > 0 && q.q[0].opts.some((o) => o.ok), true, `${who} ${code} 첫 문제와 정답 보기`);
      is(q.bookUnit.setId, set.id, `${who} ${code} 이어 풀기 열쇠`);
    }
  }
  console.log(`학생 책 QR 빈 반·숨김·이어 풀기 ${n}개 통과`);
}
