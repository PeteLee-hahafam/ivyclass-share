// 기출 도표 원그림 (PR618): 실제 함수 경로로 확인해요. 가상 기출 문항 + 메모리 SQLite 만 써요 (운영 DB·학생 기록 없음)
// 기출 문항 → 시험 만들기(handleExamAdmin POST, resolvePicks) → 저장한 시험 다시 읽기 → 학생 시험 화면(handleExamStudent GET 풀기 전, POST 낸 뒤)
// 확인: 두 그림이 풀기 전·낸 뒤 모두 남는지, 풀기 전에는 정답·해설·출처가 감춰지는지, 그림 없는 문항과 잘못된 주소는 그림이 없는지
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleExamAdmin, handleExamStudent } from '../src/api_exam.js';
import { MOCK_FIGS, cleanFig } from '../src/mockfig.js';
import { publicQuiz, reviewQuiz } from '../src/quiz.js';
import { QuizItem } from '../public/assets/quizview.js';

let checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; };
const equal = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

const db = new DatabaseSync(':memory:');
for (const f of ['0006_exams.sql', '0040_mock_items.sql', '0041_mock_plain.sql', '0042_qbank.sql', '0043_mock_words.sql']) db.exec(fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
const env = { DB: {
  prepare(sql) { return {
    args: [], bind(...args) { this.args = args; return this; },
    async all() { return { results: db.prepare(sql).all(...this.args) }; },
    async first() { return db.prepare(sql).get(...this.args); },
    async run() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  }; },
  async batch(st) { db.exec('BEGIN'); try { for (const s of st) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
} };

// 그림 지도: 주소·파일·크기
for (const [k, f] of Object.entries(MOCK_FIGS)) {
  ok(/^g[1-3]\/\d{4}-\d{2}_[a-z0-9]+:\d+$/.test(k), k);
  equal(cleanFig(f), { src: f.src, w: f.w, h: f.h, alt: f.alt }, k);
  const png = fs.readFileSync(new URL(`../public${f.src}`, import.meta.url));
  equal([png.readUInt32BE(16), png.readUInt32BE(20)], [f.w, f.h], `${k} 그림 크기`);
}
for (const bad of [null, {}, { src: 'https://evil.example/a.png' }, { src: '/assets/charts/../x.png' }, { src: '/assets/charts/a.svg' }, { src: '//evil/a.png' }, { src: '/media/a.png' }]) equal(cleanFig(bad), null, JSON.stringify(bad));

// 가상 기출 문항 3개: 그림 있는 두 도표 + 같은 시험의 그림 없는 24번
const ins = db.prepare('INSERT INTO mock_items (exam, grade, year, month, kind, label, no, no2, type, question, passage, answer, translation, ref, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const P = 'Synthetic chart statements for checking only. ① one ② two ③ three ④ four ⑤ five.';
const rows = [['g2/2022-03_hak', 2, 2022, 3, 25, '④'], ['g1/2023-11_hak', 1, 2023, 11, 25, '⑤'], ['g1/2023-11_hak', 1, 2023, 11, 24, '①']];
for (const [exam, g, y, mo, no, a] of rows) ins.run(exam, g, y, mo, 'hak', '학평', no, null, 'mc', `${no}. 다음 도표의 내용과 일치하지 않는 것은?`, P, a, '가상 해석', `가상 ref ${no}`, 1);
const ids = db.prepare('SELECT id, exam, no FROM mock_items ORDER BY id').all();

// 시험 만들기 (실제 handler) → 저장한 JSON 확인
const res = await handleExamAdmin(new Request('https://review.invalid/api/admin/exams', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ title: '가상 도표 시험', picks: ids.map((r) => ({ k: 'mock', id: r.id, n: r.no })) }) }), env, '/api/admin/exams');
const made = await res.json();
equal(made.n, 3);
const saved = JSON.parse(db.prepare('SELECT items FROM exams WHERE id = ?').get(made.id).items).items;
equal(saved.map((x) => !!x.fig), [true, true, false], '저장한 시험의 그림');
equal(saved[0].fig.src, MOCK_FIGS['g2/2022-03_hak:25'].src);
equal(saved[1].fig.src, MOCK_FIGS['g1/2023-11_hak:25'].src);

// 학생 시험 화면: 반에 내고 가상 학생으로 풀기 전 GET, 낸 뒤 POST
db.prepare('INSERT INTO exam_classes (exam_id, class_id, created_at) VALUES (?, 1, 1)').run(made.id);
const student = { id: 9001, role: 'student', class_id: 1, hw_from: null };
const url = `https://review.invalid/api/student/exams/${made.id}`;
const solve = await (await handleExamStudent(new Request(url), env, `/api/student/exams/${made.id}`, student)).json();
const sItems = solve.quiz.items;
equal(sItems.length, 3);
equal(sItems.map((x) => (x.fig ? x.fig.src : null)), [saved[0].fig.src, saved[1].fig.src, null], '풀기 전 그림');
for (const x of sItems) for (const k of ['answer', 'why', 'ref', 'accept', 'src']) ok(!(k in x), `풀기 전 ${k} 감춤`);
const ver = solve.quiz.ver;
const done = await (await handleExamStudent(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ver, answers: [3, 4, 0] }) }), env, `/api/student/exams/${made.id}`, student)).json();
equal(done.quiz.items.map((x) => (x.fig ? x.fig.src : null)), [saved[0].fig.src, saved[1].fig.src, null], '낸 뒤 그림');
equal(done.attempt.score, 3);
equal(done.quiz.items.map((x) => x.answer), [3, 4, 0]);

// 원문제의 해설은 why 없이 ref에만 있을 수 있어요. 교사 정답·학생 채점 화면에서 보여야 해요.
function visibleText(node) {
  if (Array.isArray(node)) return node.map(visibleText).join('');
  if (typeof node === 'string') return node;
  return node && node.props ? visibleText(node.props.children) : '';
}
const original = done.quiz.items[0];
const note = original.ref;
equal(note, '가상 ref 25');
const shown = (it, mode) => visibleText(QuizItem({ it, i: 0, mode, result: 1 }));
for (const mode of ['review', 'key']) {
  ok(shown(original, mode).includes(note), `${mode}: 원문제 해설 표시`);
  const both = shown({ ...original, why: '가상 풀이' }, mode);
  ok(both.includes('가상 풀이') && both.includes(note), `${mode}: 풀이와 참고 자료 모두 표시`);
}
ok(!shown(original, 'solve').includes(note), '제출 전 해설 숨김');

// 저장된 시험에 다른 주소가 들어 있어도 학생에게는 안 보내요
const tampered = { ver: 1, items: [{ ...saved[0], fig: { src: 'https://evil.example/x.png', w: 1, h: 1 } }, { ...saved[1], fig: { ...saved[1].fig, extra: 'x', w: -3 } }] };
equal(publicQuiz(tampered).items.map((x) => x.fig || null), [null, { src: saved[1].fig.src, w: null, h: saved[1].fig.h, alt: saved[1].fig.alt }]);
equal(reviewQuiz(tampered).items.map((x) => x.fig || null), [null, { src: saved[1].fig.src, w: null, h: saved[1].fig.h, alt: saved[1].fig.alt }]);
// 로컬 견본용: 실제 학생 응답을 파일로 남겨요 (MOCKFIG_OUT 이 있을 때만)
if (process.env.MOCKFIG_OUT) fs.writeFileSync(process.env.MOCKFIG_OUT, JSON.stringify({ solve: solve.quiz, review: done.quiz, attempt: done.attempt }));
console.log(`원그림 경로 확인 ${checks}개 통과`);
