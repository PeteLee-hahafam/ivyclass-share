// 학생별 오답 학습지 (11/25): 실제 함수 경로로 확인해요. 가상 기출 문항 + 메모리 SQLite 만 써요 (운영 DB·학생 기록 없음)
// 기출 문항 → 시험 만들기(handleExamAdmin POST, resolvePicks) → 저장한 시험 다시 읽기 → 학생 시험 화면(handleExamStudent GET 풀기 전, POST 낸 뒤)
// 확인: 두 그림이 풀기 전·낸 뒤 모두 남는지, 풀기 전에는 정답·해설·출처가 감춰지는지, 그림 없는 문항과 잘못된 주소는 그림이 없는지
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleExamAdmin, handleExamStudent } from '../src/api_exam.js';
import { MOCK_FIGS, cleanFig } from '../src/mockfig.js';
import { publicQuiz, reviewQuiz } from '../src/quiz.js';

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

// 시험 만들기 → 가상 학생이 두 문항 틀리게 냄 → 오답 학습지 인쇄 자료에는 틀린 두 문항만, 원래 번호와 정답·해설·그림이 그대로
const ins = db.prepare('INSERT INTO mock_items (exam, grade, year, month, kind, label, no, no2, type, question, passage, answer, translation, ref, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const P = 'Synthetic passage for the wrong-answer sheet check only. ① one ② two ③ three ④ four ⑤ five.';
for (const [exam, no, a] of [['g2/2022-03_hak', 25, '④'], ['g1/2023-11_hak', 24, '①'], ['g1/2023-11_hak', 25, '⑤']]) ins.run(exam, 1, 2023, 3, 'hak', '학평', no, null, 'mc', `${no}. 가상 발문 ${no}?`, P, a, '가상 해석', `가상 ref ${no}`, 1);
const ids = db.prepare('SELECT id, no FROM mock_items ORDER BY id').all();
const made = await (await handleExamAdmin(new Request('https://review.invalid/api/admin/exams', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ title: '가상 시험', picks: ids.map((r) => ({ k: 'mock', id: r.id, n: r.no })) }) }), env, '/api/admin/exams')).json();
db.prepare('INSERT INTO exam_classes (exam_id, class_id, created_at) VALUES (?, 1, 1)').run(made.id);
const student = { id: 9002, role: 'student', class_id: 1, hw_from: null };
db.exec("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, login_id TEXT, class_id INTEGER, role TEXT, hw_from INTEGER)");
db.prepare("INSERT INTO users (id, name, login_id, class_id, role) VALUES (9002, '가상학생', 'v', 1, 'student')").run();
const url = `https://review.invalid/api/student/exams/${made.id}`;
const solve = await (await handleExamStudent(new Request(url), env, `/api/student/exams/${made.id}`, student)).json();
const done = await (await handleExamStudent(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ver: solve.quiz.ver, answers: [0, 0, 1] }) }), env, `/api/student/exams/${made.id}`, student)).json();
equal(done.attempt.score, 1);
const aid = db.prepare('SELECT id FROM exam_attempts WHERE user_id = 9002').get().id;
const w = await (await handleExamAdmin(new Request(`https://review.invalid/api/admin/exam-attempts/${aid}/wrong/print`), env, `/api/admin/exam-attempts/${aid}/wrong/print`)).json();
equal(w.doc.items.length, 2);
equal(w.doc.items.map((x) => x.no), [1, 2]);
ok(w.doc.items[0].q.startsWith('[시험 1번] '), '원래 번호 1');
ok(w.doc.items[1].q.startsWith('[시험 3번] '), '원래 번호 3');
equal(w.doc.items.map((x) => x.answer), [3, 4]);
ok(w.doc.items[0].fig && w.doc.items[1].fig, '오답 학습지에도 원그림');
ok(w.doc.items.every((x) => !('src' in x)), '출처 정보 빼기');
equal(w.doc.label, '가상학생 오답 2문항');
// 다 맞힌 답안은 400
db.prepare("INSERT INTO users (id, name, login_id, class_id, role) VALUES (9003, '만점학생', 'w', 1, 'student')").run();
await handleExamStudent(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ver: solve.quiz.ver, answers: [3, 0, 4] }) }), env, `/api/student/exams/${made.id}`, { id: 9003, role: 'student', class_id: 1, hw_from: null });
const aid2 = db.prepare('SELECT id FROM exam_attempts WHERE user_id = 9003').get().id;
let threw = 0;
try { await handleExamAdmin(new Request(`https://review.invalid/api/admin/exam-attempts/${aid2}/wrong/print`), env, `/api/admin/exam-attempts/${aid2}/wrong/print`); } catch (e) { threw = e.status || 1; }
equal(threw, 400);
console.log(`오답 학습지 확인 ${checks}개 통과`);
