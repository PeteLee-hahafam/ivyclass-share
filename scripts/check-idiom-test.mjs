// 숙어 단어책 시험 사본 (설계 stage3 6-1, 6-2, C-2): 기존 시험은 그대로, 숙어 문항은 낼 때 담은 사본으로만 보이고 채점해요.
// 사용: node scripts/check-idiom-test.mjs [main 의 예전 core.js 가 있는 폴더]  (폴더를 주면 기존 시험을 예전 코드와 바이트까지 비교해요)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as core from '../public/assets/voca/core.js';
import { idiomSets } from '../public/assets/voca/idiom.js';
import { itemsFromTest, viewOf, answerOf } from '../public/assets/voca/printpdf.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const J = (x) => JSON.stringify(x);

// ---- 바탕 자료: 기존 6권 책 예문 세트 + 합성 숙어 60단원
const bookDir = join(root, 'public/assets/voca/book');
const ccSets = [];
for (const f of readdirSync(bookDir).filter((x) => x.endsWith('.json')).sort()) {
  const all = JSON.parse(readFileSync(join(bookDir, f), 'utf8'));
  for (const [id, ex] of Object.entries(all)) ccSets.push({ id, kind: 'cc', name: id, words: Object.entries(ex).map(([en, [sen, tr, form]], i) => ({ en: en.replace(/\|\d+$/, ''), ko: `뜻${i}`, pos: 'v', sen, tr, form })) });
}
function fakeIdiom() {
  const units = [];
  let n = 0;
  for (let u = 1; u <= 60; u++) {
    const items = [];
    for (let i = 0; i < 10; i++) { n++; const en = `phrase ${n}`; items.push({ id: `idm-a${String(n).padStart(3, '0')}`, en, ko: `숙어 뜻 ${n}`, sen: `We ${en} now.`, tr: '해석', form: en, blank: true, cue: '', src: '' }); }
    units.push({ u, topic: '', items });
  }
  return { ver: '합성', units };
}
const SHA = 'a'.repeat(64);
const idm = fakeIdiom();
const ix = core.buildIndex([...ccSets.slice(0, 20), ...idiomSets(idm, SHA)]);
const ixNoSha = core.buildIndex([...ccSets.slice(0, 20), ...idiomSets(idm)]);
const ccIx = core.buildIndex(ccSets);
const ccKeys = ccIx.order.slice(0, 400);
const idmKeys = ix.order.filter(core.isIdmKey);

// ---- 1) 기존 시험은 예전 코드와 같아요
eq(ccIx.idiomSha, undefined, '숙어 없는 색인에는 idiomSha 칸이 없음');
const mk = (c, o) => c.makeTest({ id: o.id, name: 't', day: 5, keys: o.keys, n: o.n, type: o.type, index: o.index, track: 'w', per: o.per || null });
const cases = [];
for (const type of ['c', 'w', 'mix']) for (let s = 0; s < 6; s++) cases.push({ id: `t${type}${s}`, keys: ccKeys, n: 20, type, index: ccIx });
cases.push({ id: 'per1', keys: [], n: 10, type: 'mix', index: ccIx, per: { s1: ccKeys.slice(0, 30), s2: ccKeys.slice(30, 60) } });
const oldDir = process.argv[2];
const OLD = oldDir ? await import(pathToFileURL(join(oldDir, 'core.js')).href) : null;
for (const o of cases) {
  const t = mk(core, o);
  ok(!t.src && J(t).indexOf('snap') < 0, `${o.id}: 기존 시험에 src·snap 없음`);
  const ans = core.itemsFor(t, 's1').map((it, i) => (it.opts ? (i % 3 ? it.opts.findIndex((x) => x.ok) : 0) : i % 2 ? ccIx.map.get(it.k).en : 'wrong'));
  const g = core.gradeTest(t, ans, ccIx, 's1');
  ok(g.res.every((r) => !('bad' in r)), `${o.id}: 기존 채점 결과에 bad 칸 없음`);
  if (OLD) {
    const t0 = mk(OLD, o);
    eq(J(t), J(t0), `${o.id}: 시험 문항이 예전 코드와 바이트까지 같음`);
    eq(J(g), J(OLD.gradeTest(t0, ans, ccIx, 's1')), `${o.id}: 채점이 예전 코드와 바이트까지 같음`);
  }
  const p = itemsFromTest(t.per ? { ...t, items: t.per.s1 } : t);
  ok(p.every((it) => !('snap' in it) && !('fixed' in it)), `${o.id}: 인쇄 문항에 숙어 표시 없음`);
  ok(p.every((it) => viewOf(it, ccIx) === ccIx.map.get(it.k)), `${o.id}: 인쇄 글은 지금 색인 그대로`);
  const src = t.per ? t.per.s1 : t.items;
  ok(p.every((it, i) => (src[i].t === 'r' ? it.t === 'rchoice' : src[i].opts ? it.t === 'choice' : it.t === 'word') && it.opts === src[i].opts), `${o.id}: 인쇄 방향 = 앱 방향 (r → rchoice 뜻 보고 영어 고르기, c → choice)`);
}
if (OLD) eq(J([...core.buildIndex(ccSets).map]), J([...OLD.buildIndex(ccSets).map]), '6권 색인이 예전 코드와 같음');

// ---- 2) 숙어 시험: 판(sha)과 사본
assert.throws(() => mk(core, { id: 'x', keys: idmKeys, n: 10, type: 'mix', index: ixNoSha }), /idiom_src/);
checks++;
const ti = mk(core, { id: 'i1', keys: idmKeys, n: 20, type: 'mix', index: ix });
eq(ti.src, { idiom: SHA }, '숙어 시험에 학생 자료 판 sha');
ok(ti.items.every((it) => it.snap && it.snap.en === ix.map.get(it.k).en && it.snap.ko === ix.map.get(it.k).ko), '숙어 문항마다 en·ko 사본');
ok(ti.items.every((it) => ['c', 'r', 'w'].includes(it.t)), '숙어 시험 문항 종류 c/r/w');
eq(core.checkIdiomTest(ti), [], '완결된 숙어 시험은 문제 없음');
const mixed = mk(core, { id: 'm1', keys: [...idmKeys.slice(0, 30), ...ix.order.filter((k) => !core.isIdmKey(k)).slice(0, 30)], n: 30, type: 'mix', index: ix });
ok(mixed.items.some((it) => core.isIdmKey(it.k)) && mixed.items.some((it) => !core.isIdmKey(it.k)), '섞인 시험');
ok(mixed.items.every((it) => core.isIdmKey(it.k) === !!it.snap), '섞인 시험: 숙어 문항에만 사본');
const per = mk(core, { id: 'p1', keys: [], n: 10, type: 'mix', index: ix, per: { s1: idmKeys.slice(0, 15), s2: ix.order.filter((k) => !core.isIdmKey(k)).slice(0, 15) } });
eq(per.src, { idiom: SHA }, '학생별 시험도 숙어가 있으면 판 sha');
ok(per.per.s1.every((it) => it.snap) && per.per.s2.every((it) => !it.snap), '학생별 시험: 숙어 문항에만 사본');

// 정답 그대로 답하기
const right = (t, sid, index) => core.itemsFor(t, sid).map((it) => (it.opts ? it.opts.findIndex((x) => x.ok) : core.itemView(it, index).en));
eq(core.gradeTest(ti, right(ti, 's1', ix), ix, 's1').score, 20, '숙어 시험 전부 맞힘');

// ---- 3) 자료가 바뀌거나 빠지거나 못 받아도 사본으로 그리고 채점해요
const gone = core.buildIndex(ccSets.slice(0, 20)); // 숙어 자료 불러오기 실패 / 표현 삭제
const ans1 = right(ti, 's1', ix);
eq(core.gradeTest(ti, ans1, gone, 's1').score, 20, '숙어 자료가 없어도 사본으로 채점 (키 없음·불러오기 실패)');
ok(ti.items.every((it) => core.itemView(it, gone) && core.itemView(it, gone).en === it.snap.en), '숙어 자료가 없어도 사본으로 보임');
const changed = fakeIdiom(); changed.units.forEach((u) => u.items.forEach((x) => { x.en += ' (고침)'; x.ko += ' (고침)'; }));
const ix2 = core.buildIndex([...ccSets.slice(0, 20), ...idiomSets(changed, 'b'.repeat(64))]);
eq(core.gradeTest(ti, ans1, ix2, 's1').score, 20, '학생 판이 바뀌어도 옛 시험은 옛 사본 기준');
ok(ti.items.every((it) => !core.itemView(it, ix2).en.includes('고침')), '판이 바뀌어도 옛 문항 글 그대로');
eq(core.gradeTest(mixed, right(mixed, 's1', ix), gone, 's1').res.filter((r) => core.isIdmKey(r.k)).every((r) => r.ok), true, '섞인 시험: 숙어 자료가 없어도 숙어 문항 채점');
// 인쇄: 사본을 떨어뜨리지 않음
const pi = itemsFromTest(ti);
ok(pi.every((it) => it.fixed && it.snap), '인쇄 변환이 사본과 fixed 를 지님');
ok(pi.every((it) => viewOf(it, gone) && viewOf(it, gone).en === it.snap.en), '인쇄: 숙어 자료가 없어도 사본 글');
ok(pi.filter((it) => it.t === 'choice' || it.t === 'rchoice').every((it) => it.opts.some((o) => o.ok)), '인쇄 고르기 정답 유지');
const tc = mk(core, { id: 'ic', keys: idmKeys, n: 20, type: 'c', index: ix }); const pc = itemsFromTest(tc);
ok(tc.items.some((it) => it.t === 'r') && pc.every((it, i) => (tc.items[i].t === 'r') === (it.t === 'rchoice') && viewOf(it, gone).en === tc.items[i].snap.en), '숙어 고르기 시험의 r 문항은 인쇄에서도 뜻 보고 영어 고르기 (자료 없어도 사본)');
{ // GPT 재현: r 문항 {snap carry out/수행하다} 은 문제가 뜻이고 보기가 영어
  const r = { k: 'idm:idm-a001', t: 'r', snap: { en: 'carry out', ko: '수행하다' }, opts: [{ t: 'carry out', ok: true }, { t: 'put off', ok: false }] };
  const [pr] = itemsFromTest({ items: [r] });
  eq([pr.t, viewOf(pr, gone).ko, answerOf(pr, viewOf(pr, gone))], ['rchoice', '수행하다', '① carry out'], '(GPT 재현) r 인쇄: 문제 뜻, 정답 ① carry out');
  const z = JSON.parse(JSON.stringify(r)); z.opts.forEach((o) => { o.ok = false; });
  eq(answerOf(itemsFromTest({ items: [z] })[0], viewOf(itemsFromTest({ items: [z] })[0], gone)), '', '정답 0개 보기에서도 answerOf 예외 없음');
}

// ---- 4) 불완전한 사본: 오류로 멈추고, 색인으로 되돌아가지 않아요
const clone = (t) => JSON.parse(JSON.stringify(t));
const noSnap = clone(ti); delete noSnap.items[0].snap;
eq(core.itemProblem(noSnap.items[0]), 'snap');
eq(core.itemView(noSnap.items[0], ix), null, '사본 없는 숙어 문항은 색인이 있어도 보이지 않음 (되돌아가지 않음)');
const g1 = core.gradeTest(noSnap, right(ti, 's1', ix), ix, 's1');
ok(g1.res[0].bad && !g1.res[0].ok && g1.res.slice(1).every((r) => r.ok), '사본 없는 문항만 bad, 나머지는 그대로 채점');
ok(core.idiomBlocked(noSnap, 's1'), '사본 없는 시험은 낼 수 없음');
ok(core.checkIdiomTest(noSnap).some((p) => p.why === 'snap' && p.i === 0), '검사가 문항 위치를 알려 줌');
const noEn = clone(ti); noEn.items[1].snap.en = ' '; eq(core.itemProblem(noEn.items[1]), 'snap', 'en 빈 사본');
const noKo = clone(ti); delete noKo.items[1].snap.ko; eq(core.itemProblem(noKo.items[1]), 'snap', 'ko 없는 사본');
const ci = ti.items.findIndex((it) => it.opts);
const twoOk = clone(ti); twoOk.items[ci].opts.forEach((o) => { o.ok = true; }); eq(core.itemProblem(twoOk.items[ci]), 'opts', '정답 보기가 여럿');
const emptyOpt = clone(ti); emptyOpt.items[ci].opts[0].t = ''; eq(core.itemProblem(emptyOpt.items[ci]), 'opts', '빈 보기');
const badT = clone(ti); badT.items[0].t = 'k'; eq(core.itemProblem(badT.items[0]), 'type', '숙어 시험에 없는 종류');
const noSrc = clone(ti); delete noSrc.src; ok(core.checkIdiomTest(noSrc).some((p) => p.why === 'src') && core.idiomBlocked(noSrc, 's1'), '판 sha 없는 숙어 시험은 낼 수 없음');
// 인쇄 차단 근거: 선생님 화면은 checkIdiomTest 가 하나라도 있으면 시험지를 만들지 않아요 (teacher.js PrintModal, TestModal 인쇄 버튼)
for (const [name, f] of [['사본 없음', (t) => delete t.items[0].snap], ['빈 보기', (t) => { t.items[ci].opts[0].t = ''; }], ['정답 0개', (t) => t.items[ci].opts.forEach((o) => { o.ok = false; })], ['정답 2개', (t) => t.items[ci].opts.forEach((o) => { o.ok = true; })], ['잘못된 종류', (t) => { t.items[0].t = 'k'; }], ['src 없음', (t) => delete t.src]]) {
  const t = clone(ti); f(t); ok(core.checkIdiomTest(t).length > 0, `인쇄·제출 차단: ${name}`);
}
const perBad = clone(per); delete perBad.per.s1[0].snap;
ok(core.idiomBlocked(perBad, 's1') && !core.idiomBlocked(perBad, 's2'), '학생별 시험: 문제 있는 학생만 막힘');
const perNoSrc = clone(per); delete perNoSrc.src;
ok(core.idiomBlocked(perNoSrc, 's1') && !core.idiomBlocked(perNoSrc, 's2'), '(GPT 재현) 판 sha 없는 학생별 시험: 숙어가 있는 학생만 막히고 기존 단어만 받은 학생은 그대로');
ok(core.checkIdiomTest(perNoSrc).some((p) => p.why === 'src'), '판 sha 누락은 전체 검사에는 보고');
ok(!core.idiomBlocked(clone(mk(core, { id: 'c8', keys: ccKeys, n: 10, type: 'mix', index: ccIx })), 's1'), '기존 시험은 막히지 않음');
eq(core.checkIdiomTest(clone(mk(core, { id: 'c9', keys: ccKeys, n: 10, type: 'mix', index: ccIx }))), [], '기존 시험은 숙어 검사 대상 아님');
// 인쇄: 사본 없는 숙어 문항은 빠짐 (지금 색인으로 되돌아가지 않음)
const pn = itemsFromTest(noSnap);
eq(viewOf(pn[0], ix), null, '인쇄: 사본 없는 숙어 문항은 색인이 있어도 null');
// 예외 없이 결과 계산
ok((() => { try { core.gradeTest(noSnap, null, gone, 's1'); core.checkIdiomTest({}); core.checkIdiomTest(null); return true; } catch { return false; } })(), '불완전 시험·빈 시험에서도 예외 없음');


// ---- 5) 종이 시험 기록과 보고서 (GPT PR603: [숙어A, 기존B, 숙어C] 를 인쇄하고 색인에 B 만 있을 때)
{
  const { paperTotal, paperWrongKeys } = await import('../public/assets/voca/paper.js');
  const { vocaPeriod } = await import('../public/assets/voca/report.js');
  const B = ccIx.order[0];
  const mix = { items: [ti.items[0], { k: B, t: 'w' }, ti.items[1]] };
  const printed = itemsFromTest(mix);
  const onlyB = core.buildIndex(ccSets);
  const kept = printed.filter((it) => !!viewOf(it, onlyB));
  eq(kept.length, 3, '색인에 B 만 있어도 사본 덕분에 세 문항 모두 인쇄');
  const sheet = kept.map((it) => ({ k: it.k, t: it.t, ...(it.snap ? { snap: it.snap } : {}) })); // teacher.js make() 의 strip 과 같은 모양
  const paper = { id: 'p-1', paper: true, name: '종이', day: 5, track: 'w', sheet, marks: { s1: { n: 2, total: 3, wrong: [1, 3], day: 5 } } };
  eq(paperTotal(paper, 's1'), 3, '종이 기록 문항 수 3 (번호 보존)');
  eq(paperWrongKeys(paper, 's1'), [ti.items[0].k, ti.items[1].k], '틀린 번호 1·3 → 숙어 A·C');
  const rep = vocaPeriod({ tests: [], papers: [paper], index: onlyB, day: 6 }, { sid: 's1', cards: {}, log: [], slog: [], qlog: [] }, 0, 10);
  const m = rep.miss.filter((x) => core.isIdmKey(x.k));
  const want = new Map([ti.items[0], ti.items[1]].map((it) => [it.k, [it.snap.en, it.snap.ko]]));
  eq(m.map((x) => [x.k, [x.en, x.ko]]).sort(), [...want.entries()].sort(), '보고서 틀린 단어: 숙어 색인이 없어도 사본의 영어·뜻');
  ok(m.length === 2 && m.every((x) => !x.en.startsWith('idm:') && x.ko), '보고서에 열쇠(idm:…)가 그대로 나오지 않음');
}
console.log(`check-idiom-test: ${checks}개 확인 통과${OLD ? ' (예전 코드와 바이트 비교 포함)' : ''}`);
