// 검사에서 생성기(Python)를 직접 돌릴 때 쓰는 도우미예요. check-*.mjs 이름이 아니라 혼자 실행되지 않아요.
// 윈도와 맥·리눅스 모두에서 저장소 폴더를 바로 잡고(fileURLToPath), 설치된 Python 3를 찾아요. (Claude 12/10, GPT #1094·#1095)
// 찾는 차례: 환경 변수 PYTHON → python3 → python → py -3(윈도 런처)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 원본 저장소는 cloud/ 옆에 engine/ 이 있고, 공개판은 사이트 폴더 안에 engine/ 이 있어요 (pack-engine.mjs 와 같이, 12/19)
const site = fileURLToPath(new URL('..', import.meta.url));
export const repoRoot = existsSync(fileURLToPath(new URL('../engine/ivy_engine', import.meta.url))) ? site : fileURLToPath(new URL('../..', import.meta.url));
const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
let found;

export function findPython() {
  if (found !== undefined) return found;
  const tries = [process.env.PYTHON ? [process.env.PYTHON, []] : null, ['python3', []], ['python', []], ['py', ['-3']]].filter(Boolean);
  for (const [cmd, pre] of tries) {
    const r = spawnSync(cmd, [...pre, '-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8', timeout: 20000, env });
    if (r.status === 0 && String(r.stdout).trim() === '3') return (found = [cmd, pre]);
  }
  return (found = null);
}

// code 를 저장소 폴더에서 실행하고 표준 출력 마지막 줄을 JSON 으로 읽어요.
export function runPythonJson(code, args = []) {
  const py = findPython();
  if (!py) throw new Error('Python 3를 찾지 못했어요. 환경 변수 PYTHON 에 python.exe 경로를 적어 주세요.');
  const r = spawnSync(py[0], [...py[1], '-c', code, ...args], { cwd: repoRoot, encoding: 'utf8', timeout: 60000, env });
  if (r.status !== 0 || r.error) throw new Error('생성기를 실행하지 못했어요 (' + py.flat().join(' ') + ').\n' + (r.error ? r.error.message : r.stderr));
  return JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop());
}
