import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { chunkCount, chunkSents, fillChunkCounts } from '../src/api_chunks.js';
import { classScores } from '../src/api_exam.js';
import { handleStudent } from '../src/api_student.js';
import { html } from '../public/assets/vendor/standalone.mjs';

const db = new DatabaseSync(':memory:');
const migrations = new URL('../migrations/', import.meta.url);
const files = readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort();
const repair = '0051_chunk_counts_refresh.sql';
for (const file of files.filter((name) => name !== repair)) {
  db.exec(readFileSync(new URL(file, migrations), 'utf8'));
}

const at = Math.floor(Date.now() / 1000);
const valid = [{ en: 'We', ko: '우리는' }, { en: 'read books', ko: '책을 읽어요' }];
const draft = (chunks, numbers = [1, 2, 3]) => ({ sentences: numbers.map((n) => ({ n, chunks })) });
const scripts = [
  JSON.stringify(draft([{ en: 'We', ko: '우리는' }, { en: 'read books', ko: '   ' }])),
  JSON.stringify(draft(valid, [1, '1', 1])),
  JSON.stringify(draft(valid)),
  JSON.stringify(draft([{ en: 'We', ko: '우리는' }, { en: '　', ko: '책을 읽어요' }])),
  JSON.stringify({ sentences: ['옛 메모', ...draft(valid, ['0x10', 16]).sentences,
    { n: 17, chunks: [...valid, { en: '', fill: true }] }] }),
  '{invalid saved JSON',
  JSON.stringify(draft(valid)),
];
const expected = [0, 1, 3, 0, 1, 0, 3];
const setupLecture = db.prepare(
  "INSERT INTO lectures (id, title, status, created_at, updated_at, script, chunk_n) VALUES (?, ?, 'done', 1, 1, ?, ?)",
);
db.exec("INSERT INTO classes (id, name, created_at) VALUES (1, '가상 반', 1)");
db.exec("INSERT INTO users (id, role, login_id, name, pw_hash, pw_salt, class_id, created_at) VALUES (11, 'student', 'fixture11', '가상 학생', 'x', 'x', 1, 1)");
for (const [offset, script] of scripts.entries()) {
  const id = offset + 1;
  setupLecture.run(id, '가상 강의 ' + id, script, 3);
  db.prepare('INSERT INTO assignments (lecture_id, class_id, created_at) VALUES (?, 1, 1)').run(id);
  const completedAt = id === 7 ? at - 31 * 86400 : at - id;
  db.prepare('INSERT INTO progress (user_id, lecture_id, completed_at) VALUES (11, ?, ?)').run(id, completedAt);
}
db.exec("INSERT INTO chunk_read (user_id, lecture_id, rows, runs, total, first_clean, clean, created_at, updated_at) VALUES (11, 7, '{}', 1, 3, 2, 3, 1, 1)");
db.exec(readFileSync(new URL(repair, migrations), 'utf8'));
assert.equal(db.prepare('SELECT COUNT(*) n FROM lectures WHERE chunk_n IS NULL').get().n, scripts.length);
assert.equal(db.prepare('SELECT first_clean FROM chunk_read WHERE lecture_id = 7').get().first_clean, 2);

let savedDuringRefresh = false;
const env = { DB: {
  prepare(sql) {
    const statement = db.prepare(sql);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async all() { return { results: statement.all(...values) }; },
      async first() { return statement.get(...values) ?? null; },
      run() {
        return sql.startsWith('SELECT') ? { results: statement.all(...values) }
          : { meta: { changes: Number(statement.run(...values).changes) } };
      },
    };
  },
  async batch(statements) {
    if (savedDuringRefresh) {
      savedDuringRefresh = false;
      db.prepare('UPDATE lectures SET script = ?, chunk_n = 2 WHERE id = 8').run(JSON.stringify(draft(valid, [1, 2])));
    }
    return statements.map((statement) => statement.run());
  },
} };
const student = { id: 11, role: 'student', class_id: 1, call_name: '' };
async function studentGet(path) {
  return (await handleStudent(new Request('https://fixture.invalid' + path), env, path, student)).json();
}

// 교사부터 열어도 학생이 먼저 홈에 들를 필요가 없어요. 요청 한 번에는 빈 수를 최대 3건만 채워요.
const teacher = await classScores(env, 1);
assert.deepEqual(teacher.chunk.by[11].wait.map((row) => row.lecture_id), [3]);
assert.deepEqual(db.prepare('SELECT chunk_n FROM lectures ORDER BY id').all().map((row) => row.chunk_n), [0, 1, 3, null, null, null, null]);

const home = await studentGet('/api/student/lectures');
assert.deepEqual(home.chunks.map((row) => row.id), [3]);
assert.equal(db.prepare('SELECT chunk_n FROM lectures WHERE id = 6').get().chunk_n, 0);
assert.equal(db.prepare('SELECT chunk_n FROM lectures WHERE id = 7').get().chunk_n, null);

for (const [offset, n] of expected.entries()) {
  const path = '/api/student/lectures/' + (offset + 1);
  const detail = await studentGet(path);
  assert.equal(detail.chunk?.n ?? 0, n);
  assert.equal(chunkCount(scripts[offset]), n);
  if (n > 0) {
    assert.equal((await studentGet(path + '/chunks')).sents.length, n);
  } else {
    await assert.rejects(studentGet(path + '/chunks'), (error) => error.status === 404 && error.code === 'no_chunks');
  }
}

// 대본과 올바른 수가 같이 저장되면 먼저 읽어 둔 구판의 수가 덮어쓰지 않아요.
setupLecture.run(8, '동시 수정 가상 강의', JSON.stringify(draft(valid)), null);
savedDuringRefresh = true;
const refreshed = { id: 8, chunk_n: null, has_script: true };
await fillChunkCounts(env, [refreshed]);
assert.equal(refreshed.chunk_n, 2);
assert.equal(db.prepare('SELECT first_clean FROM chunk_read WHERE lecture_id = 7').get().first_clean, 2);
// 대본이 길면 작은 자료와 같은 수의 강의를 한 번에 읽지 않아요.
const longScript = JSON.stringify(draft(valid, Array.from({ length: 600 }, (_, i) => i + 1)));
for (const id of [9, 10, 11]) setupLecture.run(id, '긴 가상 강의 ' + id, longScript, null);
const longLectures = [11, 9, 10].map((id) => ({ id, chunk_n: null, has_script: true }));
await fillChunkCounts(env, longLectures);
assert.deepEqual(longLectures.map((row) => row.chunk_n), [600, null, null]);
await fillChunkCounts(env, longLectures);
assert.deepEqual(longLectures.map((row) => row.chunk_n), [600, 600, null]);
await fillChunkCounts(env, longLectures);
assert.deepEqual(longLectures.map((row) => row.chunk_n), [600, 600, 600]);

const spaced = draft([{ en: '  We    read ', ko: ' 우 리  ' }, { en: '  every day', ko: '  매일   ' }], [1]);
assert.equal(chunkCount(spaced), 1);
assert.deepEqual(chunkSents(spaced)[0].chunks, [{ en: 'We read', ko: '우 리' }, { en: 'every day', ko: '매일' }]);

// 교사 검수도 학생 연습에서 실제로 빠진 중복 문장만 찾아요. 번호뿐인 단계는 잘못 열지 않아요.
const teacherSource = readFileSync(new URL('../public/assets/teacher.js', import.meta.url), 'utf8');
const reviewStart = teacherSource.indexOf('function ReviewChunkFlags(');
const reviewEnd = teacherSource.indexOf('\nfunction Review({', reviewStart);
assert.ok(reviewStart >= 0 && reviewEnd > reviewStart);
const reviewFlags = Function('html', 'Icon', 'Btn', teacherSource.slice(reviewStart, reviewEnd) + '\nreturn ReviewChunkFlags')(
  html, 'svg', 'button',
);
const reviewSentences = [
  { n: '0x10', en: 'We read books.', chunks: valid },
  { n: 16, en: 'We read novels.', chunks: valid },
  { n: 20, en: 'She reads poems.', chunks: [valid[0]] },
  { n: 20, en: 'She reads comics.', chunks: valid },
  { n: 21, en: 'I read stories.', chunks: [valid[0]] },
];
assert.deepEqual(chunkSents({ sentences: reviewSentences }).map((s) => s.en), ['We read books.', 'She reads comics.']);
const view = reviewFlags({
  sentences: reviewSentences,
  steps: [16, 20, 21].map((n) => ({ view: 'sentence', n })),
  onStep() {},
});
function flatten(node) {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== 'object') return [node];
  return [node, ...flatten(node.props?.children)];
}
const nodes = flatten(view);
assert.ok(nodes.includes('대본의 2번째 문장 (번호 16)'));
assert.ok(nodes.includes('앞에 같은 번호로 연습할 수 있는 문장이 있어요'));
assert.ok(nodes.includes('대본의 3번째 문장 (번호 20)'));
assert.ok(nodes.includes('덩어리가 하나뿐이에요'));
assert.ok(!nodes.includes('We read books.') && !nodes.includes('She reads comics.'));
assert.equal(nodes.filter((node) => node?.type === 'button').length, 1);
db.close();
console.log('구문 문장 수: 옛 캐시, 교사 반, 학생 홈·상세·연습, 동시 대본 저장 확인');
