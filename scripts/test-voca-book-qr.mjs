// 교사 QR: 같은 단어를 가진 다른 책으로 이동하지 않고 원래 교재 번호를 읽는지 확인해요.
import assert from 'node:assert/strict';
import { findBookMeta, bookPart } from '../public/assets/voca/core.js';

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
