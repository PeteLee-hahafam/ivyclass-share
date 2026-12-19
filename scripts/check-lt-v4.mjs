// 레벨테스트 4판 (12/19 원장님 피드백: 실력 없는 설정인데 결과가 높게 나옴, 단어는 5개만 맞아도 올라가는 듯, 문항 수 늘리기, 듣기 넣기)
// - 어휘: 구간마다 8문항(앞 4문항은 1~3판 그대로), 6개 이상이어야 위로, 찍을 몫(1/4)을 빼고 아는 비율 셈
// - 문법·리딩·듣기: 단계 이동은 그대로, 레벨은 본 문항 전체로 셈(ltMlLevel)
// - 신규 상담 묶음에 듣기
// - 판 번호가 1~3인 지난 기록은 그대로 (check-lt-bank-ver.mjs 와 같이 봐요)
import assert from 'node:assert/strict';
const core = await import(new URL('../src/lt/core.js', import.meta.url));
const flow = await import(new URL('../src/lt/flow.js', import.meta.url));
const { LT_VBANDS, LT_BANK_VER, ltBlock, ltAnalyzeVoc, ltAnalyzeLevel, ltMlLevel, ltScoreBlock, ltModNext } = core;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

ok(LT_BANK_VER >= 4, '지금 판은 4판 이후 (5판은 check-lt-v5.mjs)');
ok(flow.LT_PRESETS.new.mods.includes('listen'), '신규 상담 묶음에 듣기');
eq(flow.LT_PRESETS.new.mods, ['voc', 'gram', 'read', 'listen'], '신규 상담: 어휘, 문법, 리딩, 듣기');

// ---- 어휘 문항
const pos = [0, 0, 0, 0];
const allEn = new Set();
for (const B of LT_VBANDS) {
  const v1 = ltBlock('voc', B.b, 1);
  const v3 = ltBlock('voc', B.b, 3);
  const v4 = ltBlock('voc', B.b, 4);
  eq(v1.length, 4, `${B.b} 1판 4문항`);
  eq(v3, v1, `${B.b} 3판 = 1판`);
  eq(v4.length, 8, `${B.b} 4판 8문항`);
  eq(v4.slice(0, 4), v1, `${B.b} 4판 앞 4문항 = 1판 그대로`);
  v4.forEach((it) => {
    ok(!allEn.has(it.en), `${it.en} 겹치지 않음`); allEn.add(it.en);
    eq(it.opts.length, 4, `${it.en} 보기 4개`);
    eq(new Set(it.opts).size, 4, `${it.en} 보기 겹침 없음`);
    eq(it.opts[it.a], it.ko, `${it.en} 정답 = 뜻`);
  });
  v4.slice(4).forEach((it) => pos[it.a]++);
  eq(new Set(v4.map((it) => it.ko)).size, 8, `${B.b} 8단어 뜻이 모두 달라요`);
  // 더한 4문항: 정답과 품사가 같은 오답이 3개 (품사만 보고 고르지 못하게, GPT 7868668426)
  v4.slice(4).forEach((it) => eq(it.opts.filter((o) => o !== it.ko && core.ltMeanPos(o) === core.ltMeanPos(it.ko)).length, 3, `${it.en} 같은 품사 오답 3개`));
  // 오답 뜻이 그 구간 다른 낱말의 정답 뜻이어도, 그 문항의 정답 뜻과는 달라요
  v4.slice(4).forEach((it) => ok(it.opts.filter((o) => o === it.ko).length === 1, `${it.en} 정답 뜻 하나`));
}
eq(pos, [9, 9, 9, 9], '더한 36문항 정답 자리 고르게');

// ---- 어휘 이동: 4판은 8문항 중 6개 이상이어야 위로, 5개면 멈춤
const vstep = (band, score, ver = 4) => { const n = ver >= 4 ? 8 : 4; const it = ltBlock('voc', band, ver); return ltScoreBlock('voc', band, it.map((x, i) => (i < score ? x.a : (x.a + 1) % 4)), it.map(() => 1000), ver); };
eq(ltModNext('voc', [vstep(4, 5)], 4), { done: false, key: 3 }, '4판: 5/8 이면 위로 가지 않고 아래 구간 확인');
eq(ltModNext('voc', [vstep(4, 6)], 4), { done: false, key: 5 }, '4판: 6/8 이면 위로');
eq(ltModNext('voc', [vstep(4, 7), vstep(5, 4)], 4), { done: true }, '4판: 시작 구간 7/8, 위 구간 4/8 이면 끝');
eq(ltModNext('voc', [vstep(4, 2, 3)], 4), { done: false, key: 5 }, '1~3판 기록은 2/4 면 위로 (그대로)');
// 아는 낱말 수: 찍을 몫을 빼요 (8문항 중 2개 = 찍은 정도 → 0)
eq(ltAnalyzeVoc([vstep(1, 2)]).size, 0, '4판: 2/8 은 아는 낱말 0');
ok(ltAnalyzeVoc([vstep(1, 8), vstep(2, 8), vstep(3, 8), vstep(4, 8), vstep(5, 8), vstep(6, 8), vstep(7, 8)]).level === 12, '4판: 다 맞히면 12');
// 반만 맞히며 올라가도 낮게: 구간마다 5/8 (지난 방식이면 2/4 로 계속 올라가요)
{
  const v4 = ltAnalyzeVoc([vstep(4, 6), vstep(5, 6), vstep(6, 5), vstep(3, 6), vstep(2, 7)]);
  const v1 = ltAnalyzeVoc([vstep(4, 2, 1), vstep(5, 2, 1), vstep(6, 2, 1), vstep(7, 2, 1), vstep(8, 2, 1), vstep(9, 2, 1), vstep(3, 3, 1)]);
  ok(v4.level < v1.level, `반쯤 맞히는 학생: 4판 ${v4.level} < 지난 방식 ${v1.level}`);
}

// ---- 문법·리딩·듣기 판정
const lstep = (mod, key, score, ver = 4) => { const it = ltBlock(mod, key, ver); return ltScoreBlock(mod, key, it.map((x, i) => (i < score ? x.a : (x.a + 1) % x.opts.length)), it.map(() => 1000), ver); };
for (const mod of ['gram', 'read', 'listen']) {
  // 단계마다 하나씩 틀리며 6→7→…→12 (지난 방식이면 12)
  const steps = [6, 7, 8, 9, 10, 11, 12].map((k) => lstep(mod, k, 2));
  const old = [6, 7, 8, 9, 10, 11, 12].map((k) => lstep(mod, k, 2, 3));
  const nv = ltAnalyzeLevel(mod, steps).level;
  const ov = ltAnalyzeLevel(mod, old).level;
  ok(nv < ov, `${mod}: 단계마다 하나씩 틀리면 4판 ${nv} < 지난 방식 ${ov}`);
  // 모두 맞히면 높게, 모두 틀리면 0
  eq(ltAnalyzeLevel(mod, [8, 10, 12].map((k) => lstep(mod, k, 3))).level, 12, `${mod}: 8→10→12 다 맞히면 12`);
  eq(ltAnalyzeLevel(mod, [6, 5, 3, 1].map((k) => lstep(mod, k, 0))).level, 0, `${mod}: 다 틀리면 0`);
  // 통과한 단계보다 높게 주지 않아요
  const st2 = [lstep(mod, 6, 3), lstep(mod, 8, 1), lstep(mod, 7, 1)];
  ok(ltMlLevel(mod, st2) <= 6, `${mod}: 6 통과, 7·8 못 하면 6 이하`);
  // 같은 경로에서 맞힌 수가 늘면 레벨이 내려가지 않아요
  for (let k = 3; k <= 10; k++) {
    let prev = -1;
    for (let sc = 0; sc <= 3; sc++) {
      const lv = ltMlLevel(mod, [lstep(mod, k, 3), lstep(mod, k + 1, sc)]);
      ok(lv >= prev, `${mod} ${k}: 맞힌 수가 늘면 레벨이 내려가지 않아요`);
      prev = lv;
    }
  }
}
// 반올림: θ 를 정수 격자(j/20)로 찾아요. GPT 7868668426 사례: 문법 3단계 시작, 3·4·5·6단계 3/3, 2/3, 2/3, 0/3 → 최대점 3.50, 결과 4
{
  const steps = [[3, 3], [4, 2], [5, 2], [6, 0]].map(([k, sc]) => { const it = ltBlock('gram', k, 4); return ltScoreBlock('gram', k, it.map((x, i) => (i < sc ? x.a : (x.a + 1) % x.opts.length)), it.map(() => 65000 / 3), 4); });
  eq(ltModNext('gram', steps.slice(0, 3), 3).key, 6, '그 경로: 5 다음 6');
  ok(ltModNext('gram', steps, 3).done, '그 경로: 6에서 끝');
  eq(ltMlLevel('gram', steps), 4, '반올림 사례 결과 4');
}
// 판 없는 지난 기록과 1~3판은 지난 방식 (통과한 가장 높은 단계)
{
  const old = [6, 7, 8].map((k) => lstep('gram', k, 2, 3));
  eq(ltAnalyzeLevel('gram', old).level, ltModNext('gram', old).done ? ltModNext('gram', old).result : 8, '3판 문법은 지난 방식');
  const legacy = JSON.parse(JSON.stringify(old)); legacy.forEach((s) => delete s.ver);
  eq(ltAnalyzeLevel('gram', legacy).level, ltAnalyzeLevel('gram', old).level, '판 없는 기록 = 1~3판 방식');
}

// ---- 응시 흐름: 4판 응시, 어휘 블록 8문항, 리딩 리포트까지
{
  const s = flow.newState({ name: '김시험', grade: 8, years: '1to2', kind: 'new' }, flow.LT_PRESETS.new.mods, '2026-12-19');
  s.bank = 4; // 4판 응시 흐름 그대로 확인 (새 응시는 5판, check-lt-v5.mjs)
  eq(flow.publicView({ status: 'running' }, s).block.items.length, 8, '어휘 첫 블록 8문항');
  let n = 0;
  while (!s.done && n++ < 60) { const c = s.cur; const it = ltBlock(c.mod, c.key, s.bank, c.form); flow.submitBlock(s, { mod: c.mod, key: c.key, form: c.form || 'A', answers: it.map((x, i) => (i % 2 ? x.a : (x.a + 1) % x.opts.length)), times: it.map(() => 3000) }); }
  ok(s.done, '응시 끝');
  ok(s.res.listen && s.res.listen.steps.length > 0, '듣기까지 봤어요');
  const a = flow.analyze({}, s, core.LT_BOOKS_DEFAULT);
  ok(a.overall.level <= 5, `반만 맞히는 중2 종합 ${a.overall.level} (초5 이하)`);
  const html = core.ltReport2HTML(a, { academy: 'A', print: true, history: [] });
  ok(html.includes('듣기'), '리포트에 듣기');
}
console.log(`레벨테스트 4판 확인 ${checks}개 통과`);
