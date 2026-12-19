// 받아쓰기 날짜 요약이 백업에 들어가고, 예전 백업도 요약을 지우지 않는지 확인해요.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { handleBackup } from '../src/api_backup.js';

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  return db;
}
const api = (db, path = '') => handleBackup(
  new Request('https://fixture.invalid/api/admin/backup' + path),
  { DB: { prepare(sql) {
    const stmt = db.prepare(sql);
    return {
      first: () => stmt.get(),
      bind(...args) { return { all: () => ({ results: stmt.all(...args) }) }; },
      all: () => ({ results: stmt.all() }),
    };
  } } },
  '',
  'web',
).then((r) => r.json());
const old = { test_id: 5, user_id: 2, data: '{"lines":{}}', done: 0, total: 2, updated_at: 1000, wdone: 0, wtotal: 2 };
const dir = mkdtempSync(join(tmpdir(), 'ivy-listen-restore-'));
const jsonl = join(dir, 'backup.jsonl.gz');
const sql = join(dir, 'restore.sql');
const restore = fileURLToPath(new URL('./restore-backup.mjs', import.meta.url));
function restoredSql(pages, ...options) {
  const lines = [{ ivyclass_backup: 1, at: 1000, origin: '가상 검수' }, ...pages];
  writeFileSync(jsonl, gzipSync(lines.map((page) => JSON.stringify(page)).join('\n') + '\n'));
  execFileSync(process.execPath, [restore, jsonl, sql, ...options], { stdio: 'pipe' });
  return readFileSync(sql, 'utf8');
}

const src = database();
const dest = database();
try {
  src.prepare('INSERT INTO listen_dict (test_id,user_id,data,done,total,updated_at,wdone,wtotal,wpass) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(old.test_id, old.user_id, '{"lines":{"0-0-0":{"ok":true}}}', 1, 2, 2000, 1, 2, 1);
  src.prepare('INSERT INTO listen_dict_days (test_id,user_id,day,checked_at,done,total,summary) VALUES (?,?,?,?,?,?,?)')
    .run(5, 2, 1000, 2000, 1, 2, '[{"no":1,"m":"k","need":2,"done":1}]');
  const catalog = await api(src);
  assert.ok(!catalog.unknown.includes('listen_dict_days'));
  const dailyIndex = catalog.tables.findIndex((t) => t.name === 'listen_dict_days');
  assert.ok(dailyIndex > 0 && catalog.tables[dailyIndex - 1].name === 'listen_dict');
  const parents = await api(src, '?table=listen_dict');
  const daily = await api(src, '?table=listen_dict_days');
  const readDays = (db) => db.prepare('SELECT * FROM listen_dict_days').all();
  assert.deepEqual(daily.rows.map((r) => r.summary), ['[{"no":1,"m":"k","need":2,"done":1}]']);
  dest.exec(restoredSql([parents, daily]));
  assert.deepEqual(readDays(dest), readDays(src), '현재 형식 백업은 요약까지 복원해요');
  dest.exec(restoredSql([{ table: 'listen_dict', rows: [old] }], '--overwrite'));
  assert.deepEqual({ ...dest.prepare('SELECT done, wpass FROM listen_dict').get() }, { done: 0, wpass: 1 });
  assert.deepEqual(readDays(dest), readDays(src), '예전 형식의 덮어쓰기로 날짜별 요약을 지우지 않아요');
  dest.exec(restoredSql([parents, daily], '--overwrite'));
  assert.deepEqual(readDays(dest), readDays(src), '새 형식의 덮어쓰기도 요약을 보존해요');
  dest.exec('DELETE FROM listen_dict WHERE test_id = 5 AND user_id = 2');
  assert.deepEqual(readDays(dest), [], '원래 기록을 의도적으로 지우면 그 요약도 정리돼요');
} finally {
  src.close();
  dest.close();
  for (const f of [jsonl, sql]) rmSync(f, { force: true });
  rmdirSync(dir);
}
