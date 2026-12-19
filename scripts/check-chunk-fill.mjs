import assert from 'node:assert/strict';
import { chunkSents } from '../src/api_chunks.js';

// GPT 제안 #762: 엔진이 낱말을 채워 넣은 덩어리(fill)가 있는 문장은 구문 복습에 내지 않아요. 문장부호만 채운 것은 그대로
const script = { sentences: [
  { n: 1, en: 'The club did not cancel the meeting.', ko: '동아리는 회의를 취소하지 않았다.', chunks: [{ en: 'The club', ko: '동아리는' }, { en: 'did not', ko: '했다', fill: true }, { en: 'cancel the meeting.', ko: '회의를 취소' }] },
  { n: 2, en: 'After lunch, our team brought three maps.', ko: '점심 뒤에 우리 팀은 지도 세 장을 가져왔다.', chunks: [{ en: 'After lunch,', ko: '점심 식사 뒤에' }, { en: 'our team brought three maps.', ko: '우리 팀은 지도 세 장을 가져왔다' }] },
] };
assert.deepEqual(chunkSents(script).map((s) => s.n), [2]);
console.log('구문 복습: 낱말을 채워 넣은 덩어리가 있는 문장은 빼요.');
