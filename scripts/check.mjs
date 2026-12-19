// 올리기 전에 자바스크립트 파일에 문법 오류가 없는지 확인해요: npm run check
// - src, scripts, public 아래의 모든 .js, .mjs 파일을 봐요 (폴더를 새로 만들어도 빠지지 않게 끝까지 내려가요)
// - import, export 가 있는 파일은 모듈로 읽어요. 그래야 가져온 이름을 또 선언한 것 같은 오류가 잡혀요
//   (11/11: 예전에는 파일을 그냥 읽어서 이런 오류를 놓쳤고, assets/report 폴더는 아예 보지 않았어요)
// - 그다음 약속 확인(표 바꾸는 파일을 이어 붙였는지, 새 표가 백업 목록에 있는지)과 이어진 파일 확인(가져오는 이름이 정말 있는지)을 해요
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '_engine', 'wstate', '.wrangler']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(m?js)$/.test(name)) out.push(p);
  }
  return out;
}

let bad = 0;
let n = 0;
for (const d of ['src', 'scripts', 'public']) {
  if (!existsSync(join(root, d))) continue;
  for (const p of walk(join(root, d))) {
    n++;
    const code = readFileSync(p, 'utf8');
    const isModule = /\.mjs$/.test(p) || /^\s*(import\s[^(]|export\s)/m.test(code);
    try {
      if (isModule) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: code, stdio: ['pipe', 'pipe', 'pipe'] });
      else execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' });
    } catch (e) {
      bad++;
      console.error(`✗ ${relative(root, p)}\n${String(e.stderr || e.message).replace(/\[stdin\]/g, relative(root, p))}`);
    }
  }
}
console.log(bad ? `문법 오류 ${bad}개 (${n}개 파일 확인)` : `문법 확인 끝: ${n}개 파일 이상 없음`);
if (bad) process.exit(1);

// 약속 확인 (11/11): AGENTS.md 의 약속 가운데 기계로 볼 수 있는 것
// - migrations 폴더의 파일은 모두 src/db.js 에 이어 붙였는지 (안 붙이면 실제 사이트에 표가 안 생겨요)
// - 새로 만든 표는 src/api_backup.js 의 백업 목록(BACKUP_TABLES)이나 일부러 뺀 목록(SKIP_TABLES)에 있는지 (없으면 백업에서 빠져요)
{
  const rules = [];
  const migDir = join(root, 'migrations');
  const files = existsSync(migDir) ? readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort() : [];
  const db = readFileSync(join(root, 'src', 'db.js'), 'utf8');
  for (const f of files) {
    if (!db.includes(`'../migrations/${f}'`) || !db.includes(`['${f}',`)) rules.push(`migrations/${f} 을 src/db.js 의 MIGRATIONS 에 이어 붙여 주세요`);
  }
  const made = new Set();
  for (const f of files) {
    const sql = readFileSync(join(migDir, f), 'utf8');
    for (const m of sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_0-9]+)/gi)) made.add(m[1]);
    for (const m of sql.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([A-Za-z_0-9]+)/gi)) made.delete(m[1]);
    for (const m of sql.matchAll(/ALTER\s+TABLE\s+([A-Za-z_0-9]+)\s+RENAME\s+TO\s+([A-Za-z_0-9]+)/gi)) {
      made.delete(m[1]);
      made.add(m[2]);
    }
  }
  const bk = readFileSync(join(root, 'src', 'api_backup.js'), 'utf8');
  const known = new Set([...bk.matchAll(/\bT\('([A-Za-z_0-9]+)'/g)].map((m) => m[1]));
  const skip = (bk.match(/SKIP_TABLES\s*=\s*\[([^\]]*)\]/) || [])[1] || '';
  for (const m of skip.matchAll(/'([A-Za-z_0-9]+)'/g)) known.add(m[1]);
  for (const t of made) if (!known.has(t)) rules.push(`새 표 ${t} 를 src/api_backup.js 의 BACKUP_TABLES 에 더해 주세요 (백업하면 안 되는 표면 SKIP_TABLES 에)`);
  for (const r of rules) console.error(`✗ ${r}`);
  console.log(rules.length ? `약속 어긴 곳 ${rules.length}개` : `약속 확인 끝: 표 ${made.size}개, 표 바꾸는 파일 ${files.length}개 이상 없음`);
  if (rules.length) process.exit(1);
}

// 이어진 파일 확인 (11/11): 다른 파일에서 가져오는 이름이 정말 그 파일에 있는지 봐요.
// 문법은 맞아도 없는 이름을 가져오면 브라우저에서 화면이 통째로 하얗게 나와요 (학생 앱, 선생님 화면).
// wrangler 에 딸려 오는 esbuild 로 묶어 보기만 하고 파일은 만들지 않아요. esbuild 가 없으면 건너뛰어요
let esbuild = null;
try {
  esbuild = await import('esbuild');
} catch {
  console.log('이어진 파일 확인은 건너뛰었어요 (npm install 을 먼저 해 주세요)');
}
if (esbuild) {
  const pub = join(root, 'public', 'assets');
  const entries = walk(pub).filter((p) => !/[\\/]vendor[\\/]/.test(p) && /^\s*(import\s[^(]|export\s)/m.test(readFileSync(p, 'utf8')));
  const jobs = [
    // /api/… 에서 받는 모듈(공개판의 문법 문제 은행 자리, src/share.js)은 사이트가 주는 것이라 묶어 보지 않아요
    { name: '화면', opt: { entryPoints: entries, platform: 'browser', outdir: join(root, '.check-out'), external: ['/api/*'] } },
    { name: '서버', opt: { entryPoints: [join(root, 'src', 'worker.js')], platform: 'neutral', outdir: join(root, '.check-out'), loader: { '.sql': 'text' }, external: ['cloudflare:*', 'node:*'] } },
  ];
  let linkBad = 0;
  const seen = new Set();
  // 같은 파일을 여러 화면이 가져다 써서 같은 오류가 여러 번 나와요. 한 번만 보여 줘요
  const say = (j, x) => {
    const where = x.location ? `${relative(root, join(root, x.location.file))}:${x.location.line}` : j.name;
    const key = `${where} ${x.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    linkBad++;
    console.error(`✗ ${where}\n  ${x.text}`);
  };
  for (const j of jobs) {
    try {
      const r = await esbuild.build({ ...j.opt, absWorkingDir: root, bundle: true, write: false, format: 'esm', logLevel: 'silent', splitting: false });
      // 통째로 가져온 것(import * as x)에서 없는 이름을 꺼내 쓰는 것은 경고로만 나와요. 이것도 오류로 봐요
      for (const w of r.warnings.filter((x) => x.id === 'import-is-undefined')) say(j, w);
    } catch (e) {
      for (const x of e.errors || [{ text: String(e.message || e) }]) say(j, x);
    }
  }
  console.log(linkBad ? `이어진 파일 오류 ${linkBad}개` : `이어진 파일 확인 끝: 화면 ${entries.length}개와 서버 이상 없음`);
  if (linkBad) process.exit(1);
}
// 4. 따로 만든 검사 (scripts/check-*.mjs, test-*.mjs): 화면 코드를 잘라 돌리는 검사가 코드가 바뀌어 조용히 깨진 채 남지 않게 (11/25, check-grammar-order·check-mockbank 가 깨져 있었어요)
{
  const { spawnSync } = await import('node:child_process');
  const { readdirSync } = await import('node:fs');
  const dir = new URL('.', import.meta.url);
  const list = readdirSync(dir).filter((f) => /^(check|test)-.+\.mjs$/.test(f)).sort();
  let bad = 0;
  for (const f of list) {
    // fileURLToPath: 윈도('C:\\…')와 공백·한글 경로에서도 실제 파일 경로가 돼요 (URL.pathname 은 '/C:/…', '%20' 이 그대로 남아요, GPT PR615)
    const r = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL(f, dir))], { encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0 || r.error) {
      bad++;
      const why = r.error ? (r.error.code === 'ETIMEDOUT' ? '2분 안에 끝나지 않았어요' : String(r.error.message)) : `끝 번호 ${r.status}`;
      console.error(`✗ ${f} (${why})\n${String(r.stderr || r.stdout || '').trim().split('\n').slice(0, 12).join('\n')}`);
    }
  }
  console.log(bad ? `따로 만든 검사 실패 ${bad}개` : `따로 만든 검사 끝: ${list.length}개 통과`);
  if (bad) process.exit(1);
}
process.exit(0);
