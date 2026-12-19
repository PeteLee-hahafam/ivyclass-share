// 선생님 한마디 초안 (report/draft.js noteDraft): 보고서 숫자만 쓰는지, 기준(공부한 날, 과제, 평가, 단어, 문법)에 따라 말이 바뀌는지
import assert from 'node:assert/strict';
import { noteDraft } from '../public/assets/report/draft.js';

let checks = 0;
const has = (t, s, m) => { assert.ok(t.includes(s), `${m}\n  초안: ${t}\n  찾는 말: ${s}`); checks++; };
const not = (t, s, m) => { assert.ok(!t.includes(s), `${m}\n  초안: ${t}\n  없어야 할 말: ${s}`); checks++; };
const W = { p: 'w', start: new Date(2025, 11, 29), days: 7, elapsed: 7 };
const M = { p: 'm', start: new Date(2026, 3, 1), days: 30, elapsed: 20 };
const base = { studyDays: 6, asg: [], asgDone: 0, evsum: { ok: 0, total: 0 }, evals: [], v: null, vtest: { ok: 0, total: 0 }, gcon: null };

// 공부한 날
let t = noteDraft(base, W);
has(t, '2025년 12월 29일~2026년 1월 4일에 7일 가운데 6일을 공부하며 꾸준히', '연도를 넘는 주간 날짜와 6/7 꾸준히');
has(t, '꾸준히 공부를 이어갈 수 있도록', '남은 과제 없고 꾸준하면 격려로 마무리');
not(t, '이번 주', '지난 주간 보고서에도 날짜를 그대로 표시');
t = noteDraft({ ...base, studyDays: 0 }, W);
has(t, '공부한 기록이 없어요', '0일'); has(t, '집에서도 한 번씩 챙겨', '0일이면 집에서 도움 부탁');
t = noteDraft({ ...base, studyDays: 2 }, W);
has(t, '공부한 날이 7일 가운데 2일이에요', '주간 2/7 은 사실만'); has(t, '챙겨 주시면', '적으면 도움 부탁');
t = noteDraft({ ...base, studyDays: 8 }, M);
has(t, '2026년 4월 1일~4월 20일에 20일 가운데 8일 공부했어요', '진행 중인 달은 보고서를 만든 날까지, 8/20 = 좋아요 단계');
not(t, '오늘까지', '다른 날 읽어도 기간이 같은 날짜로 표시');
has(noteDraft({ ...base, studyDays: 8 }, { ...M, elapsed: 30 }), '2026년 4월 1일~4월 30일', '끝난 달은 말일까지');
has(noteDraft({ ...base, studyDays: 0 }, { ...M, elapsed: 1 }), '2026년 4월 1일에는', '하루만 지난 기간에는 날짜를 한 번 표시');
// 강의 숙제
t = noteDraft({ ...base, asg: [1, 2, 3], asgDone: 3 }, W);
has(t, '강의 숙제 3개를 모두 끝냈어요', '과제 다 끝냄');
t = noteDraft({ ...base, asg: [1, 2, 3], asgDone: 1 }, W);
has(t, '3개 가운데 1개를 끝냈고, 2개가 남아', '과제 남음'); has(t, '남은 숙제와 복습', '과제 남으면 도움 부탁');
// 평가
t = noteDraft({ ...base, evsum: { ok: 19, total: 20 }, evals: [{ kind: 'week', ok: 19, total: 20 }] }, W);
has(t, '주간 평가는 20문제 가운데 19개를 맞혔어요 (95%). 아주 잘했어요.', '평가 95%');
t = noteDraft({ ...base, evsum: { ok: 5, total: 20 }, evals: [{ kind: 'month', ok: 5, total: 20 }] }, M);
has(t, '월간 평가는 20문제 가운데 5개를 맞혔어요 (25%). 틀린 문제를 함께 다시 보겠습니다.', '월간 평가 낮으면 다시 보기');
// 주간·월간이 섞이면 따로 (GPT PR607 재현: 주간 18/20 + 월간 2/20)
t = noteDraft({ ...base, evsum: { ok: 20, total: 40 }, evals: [{ kind: 'week', ok: 18, total: 20 }, { kind: 'month', ok: 2, total: 20 }] }, M);
has(t, '주간 평가는 20문제 가운데 18개를 맞혔어요 (90%). 아주 잘했어요.', '섞이면 주간 따로'); has(t, '월간 평가는 20문제 가운데 2개를 맞혔어요 (10%).', '섞이면 월간 따로');
not(t, '40문제', '합친 숫자를 한 종류 이름으로 쓰지 않음');
t = noteDraft({ ...base, evsum: { ok: 14, total: 20 }, evals: [{ kind: 'week', ok: 14, total: 20 }] }, W);
not(t, '아주 잘했어요', '70% 는 칭찬도 걱정도 덧붙이지 않음'); not(t, '다시 보겠습니다', '70%');
// 단어
t = noteDraft({ ...base, v: {}, vtest: { ok: 9, total: 10 } }, W);
has(t, '단어 시험 정답률은 90%예요. 단어를 잘 익히고 있어요.', '단어 90%');
t = noteDraft({ ...base, v: null, vtest: { ok: 9, total: 10 } }, W);
not(t, '단어 시험', '단어 기록(v)이 없으면 단어 말 없음');
// 문법 개념
const gcon = { weak: [{ label: '관계대명사' }, { label: '분사구문' }, { label: '가정법' }], good: [{ label: 'to부정사' }], check: [] };
t = noteDraft({ ...base, gcon }, W);
has(t, "'to부정사' 개념을 잘 이해", '잘하는 개념'); has(t, "'관계대명사', '분사구문' 등 개념은 수업에서 더 연습", '더 연습할 개념 앞 두 개 + 등');
not(t, '가정법', '세 번째 개념 이름은 쓰지 않음');
// 보고서에 없는 숫자를 지어내지 않음: 기록 없는 칸은 말하지 않음
t = noteDraft(base, W);
not(t, '평가', '평가 기록 없으면 평가 말 없음'); not(t, '강의 숙제', '과제 없으면 과제 말 없음'); not(t, '문법', '문법 없으면 문법 말 없음');
assert.ok(noteDraft({ ...base, asg: [1], asgDone: 0, evsum: { ok: 1, total: 2 }, evals: [{ kind: 'week', ok: 1, total: 2 }], v: {}, vtest: { ok: 1, total: 2 }, gcon }, W).length < 400); checks++;
console.log(`check-report-draft: ${checks}개 확인 통과`);
