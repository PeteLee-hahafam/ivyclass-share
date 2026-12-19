// 레벨테스트 결과를 학부모에게 보내는 글(결과지·자동 의견·카톡 문구)에 예시 교재(LT_BOOKS_DEFAULT) 이름과 0단계 교재 이름이 나오지 않아야 해요
// (12/19 1-1 레벨 지도 대조, docs/review/curriculum/LEVEL-MAP-1-1.md, GPT #1233 7868201741, #1234 7868307351). 학원이 넣은 교재 이름은 지금처럼 넣어요.
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const { ltAdminDetail } = await import(new URL('../src/lt/admin.js', import.meta.url));
const { LT_BOOKS_DEFAULT, ltBookIsEx, ltBlock, ltReport2HTML, ltPickBook, ltCommentExNames } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

ok(LT_BOOKS_DEFAULT.every((b) => ltBookIsEx(b.skill, b.name)), '예시 이름은 모두 예시');
ok(!ltBookIsEx('read', '학원교재0') && !ltBookIsEx('voc', '중등 리딩 1'), '다른 이름·다른 영역은 예시 아님');

// 저장한 의견: 예시 이름을 찾아 알리고(목록·영역과 상관없이), 결과지에는 저장한 글 그대로 들어가요
ok(JSON.stringify(ltCommentExNames("문법은 '초등 문법 입문' 교재로, 리딩은 '중등 리딩 1'로 시작해요.")) === JSON.stringify(['중등 리딩 1', '초등 문법 입문']), '저장 의견 속 예시 이름 찾기');
ok(ltCommentExNames('').length === 0 && ltCommentExNames(null).length === 0 && ltCommentExNames('턴키 기본으로 시작해요.').length === 0, '예시 이름이 없으면 빈 목록');
const exNames = [...new Set(LT_BOOKS_DEFAULT.map((b) => b.name))];
const own = LT_BOOKS_DEFAULT.map((b, i) => ({ ...b, name: `학원교재${i}` }));
// 같은 영역에서 첫 줄 이름만 바꾼 목록 (GPT 7868307351 1번): 리딩 1~2만 학원 교재, 리딩 3~12는 예시 이름
const firstOnly = LT_BOOKS_DEFAULT.map((b, i) => (i === 0 ? { ...b, name: '학원교재0' } : { ...b }));
ok(ltPickBook(firstOnly, 'read', 7).name === '중등 리딩 1', '첫 줄만 바꾼 목록은 리딩 7에서 예시 이름을 골라요');
const reversed = LT_BOOKS_DEFAULT.slice().reverse().map((b) => ({ ...b }));
const lists = { 예시: LT_BOOKS_DEFAULT, 복사본: LT_BOOKS_DEFAULT.map((b) => ({ ...b })), 역순: reversed, 첫줄만: firstOnly };

let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function session(grade, pRight) {
  const s = flow.newState({ name: '김예시', grade, years: '1to2', kind: 'new' }, ['voc', 'gram', 'read', 'listen'], '2026-12-19');
  for (let n = 0; n < 60 && !s.done; n++) {
    const c = s.cur;
    const items = ltBlock(c.mod, c.key, s.bank, c.form);
    flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: items.map((it) => (rnd() < pRight ? it.a : (it.a + 1) % it.opts.length)), times: items.map(() => 1000) });
  }
  assert.ok(s.done, '응시를 끝까지');
  return s;
}
const parent = (a) => [
  a.comment,
  flow.messageText(a, '아이비에듀', '010-0000-0000', []),
  ltReport2HTML(a, { academy: '아이비에듀', print: true, comment: null, history: [] }),
  ltReport2HTML(a, { academy: '아이비에듀', print: false, comment: null, history: [] }),
].join('\n');
const noEx = (out, m) => { for (const nm of exNames) ok(!out.includes(nm), `${m}: 예시 교재 '${nm}' 없음`); };

let named = 0, zero = 0, firstNamed = 0;
for (let i = 0; i < 160; i++) {
  // 40개는 거의 다 틀려서 0단계가 나오게
  const s = session(1 + (i % 12), i < 40 ? 0.05 : 0.6);
  for (const [nm, list] of Object.entries(lists)) {
    const a = flow.analyze({}, s, list);
    const out = parent(a);
    noEx(out, `${nm} 목록 (${i})`);
    if (nm !== '첫줄만') ok(!out.includes('추천 교재'), `${nm} 목록이면 '추천 교재' 말이 없음 (${i})`);
    else if (out.includes('학원교재0')) firstNamed++;
    const d = ltAdminDetail(a, s);
    ok(d.book_hidden.every((k) => a.books[k]), '선생님 화면: 가린 영역은 고른 교재가 있는 영역');
  }
  // 선생님이 예시 이름을 골라 둔 기록, 예전 학원 교재를 골라 둔 뒤 예시로 되돌린 기록
  for (const k of ['voc', 'gram', 'read', 'listen']) {
    const pick = LT_BOOKS_DEFAULT.filter((b) => b.skill === k).slice(-1)[0];
    noEx(parent(flow.analyze({}, { ...s, bookOv: { [k]: pick.name } }, firstOnly)), `예시 이름을 골라 둔 기록 (${i} ${k})`);
    const out3 = parent(flow.analyze({}, { ...s, bookOv: { [k]: '학원교재0' } }, LT_BOOKS_DEFAULT));
    ok(!out3.includes('학원교재0'), `예시로 되돌린 뒤 옛 교재 없음 (${i} ${k})`);
    noEx(out3, `예시로 되돌린 뒤 (${i} ${k})`);
    // 학원 목록에서 학원 교재를 고르면 이름이 들어가요 (0단계가 아니면)
    const ownPick = own.filter((b) => b.skill === k)[0];
    const a4 = flow.analyze({}, { ...s, bookOv: { [k]: ownPick.name } }, own);
    if (a4.mods[k] && a4.mods[k].level > 0) ok(ltReport2HTML(a4, { academy: 'A', print: true, history: [] }).includes(ownPick.name), `고른 학원 교재는 들어감 (${i} ${k})`);
  }
  // 학원 목록: 0단계가 아닌 영역의 교재 이름은 지금처럼, 0단계 영역은 교재 이름 없음
  if (i % 40 === 0) {
    const saved = "수업에서는 '중등 리딩 1' 교재로 시작해요.";
    ok(ltReport2HTML(flow.analyze({}, s, LT_BOOKS_DEFAULT), { academy: 'A', print: true, comment: saved, history: [] }).includes('중등 리딩 1'), '저장한 의견은 고치지 않고 그대로 (그래서 알림이 필요)');
  }
  const b = flow.analyze({}, s, own);
  const out = parent(b);
  const html = ltReport2HTML(b, { academy: '아이비에듀', print: true, comment: null, history: [] });
  for (const k of b.order) {
    if (!b.books[k]) continue;
    if (b.mods[k].level > 0) ok(html.includes(b.books[k].name), `학원 목록 ${k} 교재 이름 들어감 (${i})`);
    else { zero++; ok(!out.includes(`'${b.books[k].name}'`) && !html.includes(`>${b.books[k].name}<`), `0단계 ${k} 교재 이름 없음 (${i})`); }
  }
  if (b.order.some((k) => b.books[k] && b.mods[k].level > 0)) named++;
}
ok(zero > 0, `0단계 사례를 실제로 확인 (${zero}개)`);
ok(named > 100, `학원 목록 교재 이름 확인 (${named}개)`);
ok(firstNamed > 0, `첫 줄만 바꾼 목록에서 학원 교재 이름은 들어감 (${firstNamed}개)`);
console.log(`레벨테스트 예시 교재·0단계 확인 ${checks}개 통과`);
