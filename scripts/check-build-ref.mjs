// 운영 판 확인 파일을 가상의 배포 빌드에서 확인해요.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const temp = realpathSync(tmpdir());
const root = mkdtempSync(join(temp, 'ivy-build-ref-'));
const executable = join(root, 'cloud', 'scripts', 'pack-engine.mjs');
const marker = join(root, 'cloud', 'public', 'assets', 'build-ref.txt');
const expected = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16) + '\n';

function build(value) {
  const env = { ...process.env };
  if (value === undefined) delete env.WORKERS_CI_COMMIT_SHA;
  else env.WORKERS_CI_COMMIT_SHA = value;
  const child = spawnSync(process.execPath, [executable], { env, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
}

try {
  mkdirSync(dirname(executable), { recursive: true });
  copyFileSync(new URL('./pack-engine.mjs', import.meta.url), executable);

  build();
  assert.equal(existsSync(marker), false);
  const first = '1'.repeat(40);
  const second = '0A'.repeat(20);
  build(first);
  assert.equal(readFileSync(marker, 'utf8'), expected(first));
  build(second);
  assert.equal(readFileSync(marker, 'utf8'), expected(second.toLowerCase()));
  build('잘못된 값');
  assert.equal(existsSync(marker), false);
  build(first);
  build();
  assert.equal(existsSync(marker), false);
  console.log('배포 판 확인 파일 생성·갱신·로컬 재빌드 확인');
} finally {
  const resolved = realpathSync(root);
  assert.equal(dirname(resolved), temp);
  assert.match(basename(resolved), /^ivy-build-ref-/);
  rmSync(resolved, { recursive: true });
}
