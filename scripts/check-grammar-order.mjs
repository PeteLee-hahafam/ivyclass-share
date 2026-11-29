// 문법 강의의 빌려 쓰는 개념과 빈 권 안내를 가상 강의로 확인해요. 운영 자료를 읽거나 바꾸지 않아요.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOK, LESSONS, lessonForLecture } from '../public/assets/grammar/book.js';
import { shelfOf } from '../public/assets/shelf.js';

let checks = 0;
function same(actual, expected) { assert.deepEqual(actual, expected); checks++; }
const where = (lecture) => {
  const x = lessonForLecture(lecture);
  return x ? [x.vol, x.n, x.page] : null;
};
same(LESSONS.length, 67);
for (const x of LESSONS) {
  same(where({ title: x.title, options: { gr_cid: x.id } }), [x.vol, x.n, x.page]);
  same(where({ title: x.title }), [x.vol, x.n, x.page]);
}
for (const cid of ['reason_clause', 'condition_clause']) {
  same(where({ title: '3권 8강 부사절', options: { gr_cid: cid } }), [3, 8, 41]);
  same(where({ title: '1권 16강 접속사', options: { gr_cid: cid } }), [1, 16, 76]);
  same(where({ options: { gr_cid: cid } }), [3, 8, 41]);
}
same(where({ title: '접속사', options: { gr_cid: 'conj_basic' } }), [1, 16, 76]);
same(where({ title: '관계대명사 what' }), [3, 4, 19]);
same(where({ title: '관계대명사 WHAT' }), [3, 4, 19]);
same(where({ title: '현재완료' }), null);
same(where({ title: '없는 강의', options: { gr_cid: 'unknown' } }), null);
same(where(null), null);

// 실제 화면의 묶음 계산을 실행해요. 전체에서는 빈 권을 알려 주고 필터에서는 빈 검색 결과를 유지해요.
const teacher = readFileSync(new URL('../public/assets/teacher.js', import.meta.url), 'utf8');
const start = teacher.indexOf('  const gramMissing = {};');
const end = teacher.indexOf('  const lessonTag = ', start);
assert.ok(start >= 0 && end > start);
// lectures: 거르기 전 전체 강의 (예전 영상 판정, GPT PR587), shelfOf: 자료실
const calc = new Function('list', 'lectures', 'filter', 'q', 'isGram', 'GR_BOOK', 'LESSONS', 'lessonForLecture', 'shelfOf',
  `let groups = [];${teacher.slice(start, end)}return {groups, gramMissing, olderIds};`);
const group = (list, filter = '', all = list) => calc(list, all, filter, '', true, BOOK, LESSONS, lessonForLecture, shelfOf);
const first = { id: 20, title: '품사와 문장 성분', status: 'done', options: { gr_cid: 'foundation' } };
const one = group([first]);
same(one.groups.map(([title, ls]) => [title, ls.length]), [
  ['1권 단어와 문장', 1], ['2권 동사와 준동사', 0], ['3권 절과 특수 구문', 0],
]);
same(Object.values(one.gramMissing).map((x) => x.length), [20, 24, 22]);
same(group([]).groups.length, 3);
same(group([], 'done').groups.length, 0);
same(group([first], 'done').groups.length, 1);
// 같은 강의 완성 영상이 둘이면 최근 것(id 큰 것)이 대표이고 예전 것은 olderIds (GPT PR585, 587). 거르기 전 전체(lectures)로 판정해요
const again = { id: 21, title: '품사와 문장 성분', status: 'done', options: { gr_cid: 'foundation', shelf: 'grammar' } };
const firstG = { ...first, options: { ...first.options, shelf: 'grammar' } };
same([...group([firstG, again]).olderIds], [20]);
same([...group([again], '', [firstG, again]).olderIds], [20]);
same([...group([firstG, { ...again, status: 'render_queued' }]).olderIds], []);
const another = (id, cid) => ({ id, title: '가상 강의', options: { gr_cid: cid } });
const order = group([another(30, 'personal'), another(40, 'personal'), first]);
same(order.groups[0][1].map((x) => x.id), [20, 40, 30]);
const outside = group([another(50, 'not_in_book')]);
same(outside.groups.at(-1)[0], '교재 밖 문법 강의');
same(outside.groups.at(-1)[1].map((x) => x.id), [50]);
console.log(`문법 교재 차례 확인 끝: ${checks}개 비교 통과 (운영 자료 변경 없음)`);
