// 공용 제작 엔진 설치 파일 검사 (11/29): share/IvyEngine-Setup.bat 가 share/engine_setup.ps1 과 맞는지
// - engine_setup.ps1 만 고치고 bat 를 다시 만들지 않으면, 원장님들이 GitHub 에서 받는 파일은 옛 내용 그대로예요
// - bat 안에는 영문과 숫자만 있어야 해요 (윈도우 명령 창이 한글을 잘못 읽어요). 비밀 코드(ivy1. 연결 코드)가 들어가면 안 돼요
// - 공개판에는 share/ 폴더가 없어서 이 검사는 건너뛰어요
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const share = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'share');
const src = join(share, 'engine_setup.ps1');
if (!existsSync(src)) {
  console.log('공용 엔진 설치 파일 검사: 원본 저장소가 아니라 건너뛰어요');
  process.exit(0);
}
// 윈도우에서는 C:\… 경로를 그대로 import 하면 안 돼서 file:// 주소로 바꿔요 (GPT PR679)
const { buildBat } = await import(pathToFileURL(join(share, 'make-engine-setup.mjs')).href);
const want = buildBat(readFileSync(src, 'utf8'));
const have = readFileSync(join(share, 'IvyEngine-Setup.bat'), 'utf8');
const fails = [];
if (have !== want) fails.push('IvyEngine-Setup.bat 가 engine_setup.ps1 과 달라요. node share/make-engine-setup.mjs 로 다시 만들어 주세요.');
if (/[^\x00-\x7f]/.test(have)) fails.push('IvyEngine-Setup.bat 에 영문이 아닌 글자가 있어요.');
const ps = Buffer.from((/EncodedCommand (\S+)/.exec(have) || [])[1] || '', 'base64').toString('utf16le');
if (/ivy1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(ps + have)) fails.push('설치 파일에 연결 코드가 들어 있어요. 공용 파일에는 비밀 코드를 넣으면 안 돼요.');
if (!/\/_engine\/install\.ps1/.test(ps)) fails.push('설치 파일이 강의실의 /_engine/install.ps1 을 받지 않아요.');
if (fails.length) {
  for (const f of fails) console.error('✗ ' + f);
  process.exit(1);
}
console.log('공용 엔진 설치 파일 검사: 이상 없음');
