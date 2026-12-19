// 문법 → 관리 → 「자료실 위치와 다시 올리기」 창이 열리는지 확인해요 (12/19: 창 안에서 M을 찾지 못해 열리자마자 멈췄어요)
// SetupModal 함수만 잘라, 화면 부품은 글자로 바꿔 그려 봐요. 문법 자료(M)를 받기 전과 받은 뒤 모두 오류 없이 문항 수가 나와야 해요.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const js = readFileSync(new URL('../public/assets/grammar/admin.js', import.meta.url), 'utf8');
const start = js.indexOf('function SetupModal(');
assert.ok(start >= 0, 'SetupModal 함수가 없어요');
const end = js.indexOf('\n}\n', start);
const src = js.slice(start, end + 2);
assert.match(js, /<\$\{SetupModal\}[^`]*\bM=\$\{M\}/, 'SetupModal을 부를 때 M을 넘겨야 해요');

const html = (strs, ...vals) => strs.reduce((o, s, i) => o + s + (i < vals.length ? (vals[i] === false || vals[i] == null ? '' : typeof vals[i] === 'function' ? 'fn' : String(vals[i])) : ''), '');
const make = new Function('html', 'Modal', 'PathForm', 'engineLine', 'fmtDate', `${src}; return SetupModal;`);
const SetupModal = make(html, 'Modal', 'PathForm', () => ({ tone: 'ok', text: '엔진' }), () => '12/19');
const state = { counts: { q: 31234, concepts: 120, cards: 900, images: 71546 }, at: 1797670000, lib_at: '2026-12-19T09:00:00Z' };
const before = SetupModal({ info: { state }, onClose() {}, onDone() {} });
assert.ok(!before.includes((31234).toLocaleString()) && before.includes('…'), '자료를 받기 전에는 다른 수(엔진 전체 줄 수)를 섞지 않고 …로 둬야 해요');
const after = SetupModal({ info: { state }, M: { qs: { length: 30001 } }, onClose() {}, onDone() {} });
assert.ok(after.includes((30001).toLocaleString()), '자료를 받은 뒤에는 받은 문항 수를 보여야 해요');
const first = SetupModal({ info: {}, onClose() {}, onDone() {} });
assert.ok(!first.includes('문항'), '처음 올리기 전에는 숫자 칸이 없어야 해요');
console.log('✓ 문법 자료실 창: 자료 받기 전·후, 처음 올리기 전 모두 열려요');
