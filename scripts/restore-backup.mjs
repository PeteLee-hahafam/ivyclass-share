// 기록 백업 파일(ivyclass-backup-날짜.jsonl.gz)을 데이터베이스에 넣을 SQL 로 바꿔요.
//   node scripts/restore-backup.mjs <백업 파일> [만들 SQL 파일] [--overwrite] [--only=표1,표2] [--settings]
//   npx wrangler d1 execute ivyclass --remote --file=restore.sql   (실제 사이트에 넣을 때. 먼저 --local 로 해 보세요)
// - 처음에는 '없는 줄만 넣기'(INSERT OR IGNORE)예요. 지금 있는 기록은 건드리지 않아요.
//   --overwrite 를 붙이면 백업의 값으로 덮어써요 (학생, 설정, 레벨테스트는 덮어쓰지 않아요. 비밀번호가 지워지기 때문이에요)
// - 백업에는 비밀번호가 없어요. 새 데이터베이스에 되살린 학생은 비밀번호가 비어 있어서 선생님이 학생마다 새 비밀번호를 만들어 줘야 해요.
//   원장님 계정은 사이트의 처음 설정 화면에서 먼저 다시 만든 뒤에 이 SQL 을 넣어요 (같은 번호의 계정은 넣지 않고 넘어가요)
// - 설정(학원 이름 등)은 --settings 를 붙일 때만 넣어요
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const out = args.filter((a) => !a.startsWith('--'))[1] || 'restore.sql';
const overwrite = args.includes('--overwrite');
const withSettings = args.includes('--settings');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
if (!file) {
  console.error('쓰는 법: node scripts/restore-backup.mjs <백업 파일> [만들 SQL 파일] [--overwrite] [--only=표1,표2] [--settings]');
  process.exit(1);
}

const raw = readFileSync(file);
const text = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8');
const lines = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const head = lines[0] && lines[0].ivyclass_backup ? lines.shift() : null;
if (!head) {
  console.error('아이비클래스 백업 파일이 아니에요.');
  process.exit(1);
}

// 백업에서 뺀 칸 가운데 꼭 있어야 하는 칸은 빈 값으로 채워요 (비밀번호는 다시 만들어야 해요)
const FILL = {
  users: (r) => ({ pw_hash: '', pw_salt: '' }),
  lt_sessions: (r) => ({ token_hash: `restored-${r.id}` }),
};
// 덮어쓰면 안 되는 표 (뺀 칸이 지워져요)
const NEVER_OVERWRITE = new Set(['users', 'lt_sessions', 'settings']);
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : 'NULL') : typeof v === 'boolean' ? (v ? '1' : '0') : `'${String(v).replace(/'/g, "''")}'`);

const sql = [`-- ${new Date(head.at * 1000).toISOString()} 에 받은 백업 (${head.origin || ''})`, `-- ${overwrite ? '덮어쓰기' : '없는 줄만 넣기'}`];
const count = {};
for (const page of lines) {
  const t = page.table;
  if (!/^[a-z_0-9]+$/.test(t || '') || (only.length && !only.includes(t)) || (t === 'settings' && !withSettings)) continue;
  for (const row of page.rows || []) {
    const r = { ...row, ...(FILL[t] ? FILL[t](row) : {}) };
    const cols = Object.keys(r).filter((c) => /^[A-Za-z_0-9]+$/.test(c));
    const values = `${t} (${cols.join(', ')}) VALUES (${cols.map((c) => q(r[c])).join(', ')})`;
    if (overwrite && t === 'listen_dict') {
      // REPLACE는 기존 행을 지워서, 오래된 백업에 없던 날짜별 요약도 같이 사라져요.
      const updates = cols.filter((c) => c !== 'test_id' && c !== 'user_id').map((c) => `${c} = excluded.${c}`);
      const conflict = updates.length ? `DO UPDATE SET ${updates.join(', ')}` : 'DO NOTHING';
      sql.push(`INSERT INTO ${values} ON CONFLICT(test_id, user_id) ${conflict};`);
    } else {
      const verb = overwrite && !NEVER_OVERWRITE.has(t) ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE';
      sql.push(`${verb} INTO ${values};`);
    }
    count[t] = (count[t] || 0) + 1;
  }
}
writeFileSync(out, `${sql.join('\n')}\n`);
const total = Object.values(count).reduce((a, n) => a + n, 0);
console.log(`${out} 을 만들었어요: ${total.toLocaleString()}줄 (${Object.entries(count).map(([t, n]) => `${t} ${n}`).join(', ')})`);
console.log('먼저 시험용으로: npx wrangler d1 execute ivyclass --local --file=' + out);
