// 보고서의 영어 레벨 한 줄 (report/draft.js lvShort, ltChange): 레벨 이름과 지난번과 비교한 말
import assert from 'node:assert/strict';
import { lvShort, ltChange } from '../public/assets/report/draft.js';
let n = 0;
const eq = (a, b, why) => { assert.equal(a, b, why); n++; };
eq(lvShort(1), '초1', '1은 초1'); eq(lvShort(7), '중1', '7은 중1'); eq(lvShort(12), '고3', '12는 고3');
eq(lvShort(0), '초1 전', '0은 초1 전'); eq(lvShort(null), '-', '없으면 -'); eq(lvShort(13), '고3', '넘치면 고3'); eq(lvShort(8.4), '중2', '반올림');
const t = (y, m, d) => Math.floor(new Date(y, m - 1, d, 12).getTime() / 1000);
eq(ltChange({ overall: 8, at: t(2026, 11, 20) }, { overall: 7, at: t(2026, 9, 3) }), '지난번(9월 3일 중1)보다 한 단계 올랐어요', '한 단계 오름');
eq(ltChange({ overall: 9, at: t(2026, 11, 20) }, { overall: 7, at: t(2026, 9, 3) }), '지난번(9월 3일 중1)보다 두 단계 올랐어요', '두 단계 오름');
eq(ltChange({ overall: 7, at: t(2026, 11, 20) }, { overall: 7, at: t(2026, 9, 3) }), '지난번(9월 3일)과 같은 레벨이에요', '같음');
eq(ltChange({ overall: 6, at: t(2026, 11, 20) }, { overall: 7, at: t(2026, 9, 3) }), '지난번(9월 3일 중1)과 비교해 한 단계 아래예요', '내려감');
eq(ltChange({ overall: 7, at: 1 }, null), '', '지난 결과 없으면 말 없음');
console.log(`check-report-level: ${n}개 확인 통과`);
