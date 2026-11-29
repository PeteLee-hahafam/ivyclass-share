// 서울 CDN 으로 큰 영상과 음원 보내기 (11/9)
// 한국 통신사에서 이 사이트는 Cloudflare 미국 서버(시애틀, SEA)를 거쳐 와서, 국제 회선이 붐비는 저녁에 학생 영상이 끊겨요.
// 설정 cdn_host(예: ivyclass.b-cdn.net, Bunny CDN 의 서울 서버)가 있으면 학생 강의 영상과 듣기 음원 주소를 그 CDN 주소로 줘요.
// CDN 은 처음 한 번만 이 사이트의 /media/cdn/... 에서 파일을 받아 담아 두고, 그다음부터는 학생이 서울에서 바로 받아요.
// 주소 모양: /media/cdn/<묶음>/<서명>/<파일 열쇠> (/media/ 아래라야 정적 파일보다 사이트가 먼저 받아요, wrangler.toml run_worker_first)
//  - 묶음은 30일마다 바뀌고, 이번 묶음과 바로 전 묶음만 열려요 (나눠 준 주소는 길어야 60일 동안 열려요).
//  - 서명은 사이트 서명 비밀(link_secret)로 만들어서 아무나 주소를 지어낼 수 없어요. 쿼리 없이 경로에만 있어서 CDN 이 그대로 담아 둬요.
//  - 파일 열쇠는 새로 만들 때마다 바뀌어요(…/video-시각.mp4, …/audio-시각.mp3). 그래서 오래 담아 둬도 옛 영상이 나오지 않아요.
// 학생 이름 목소리처럼 학생마다 다른 파일은 CDN 으로 보내지 않아요 (OK 에 맞는 강의 영상과 듣기 음원만).
import { HttpError, int, now, hmacHex, linkSecret, safeEqual } from './util.js';
import { serveObject } from './media.js';

const DAYS = 30;
const OK = /^(lectures\/\d+\/video-\d+\.mp4|listen\/\d+\/audio-[a-z0-9]+\.(mp3|m4a|wav|ogg|webm))$/;
const TYPES = { mp4: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm' };
export const cdnBucket = (t = now()) => Math.floor(t / (DAYS * 86400));
const sigOf = async (env, b, key) => (await hmacHex(await linkSecret(env), `cdn:${b}:${key}`)).slice(0, 32);
export const cdnHost = (s) => (s && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s.cdn_host || '') ? s.cdn_host : '');

// CDN 을 켜 두었고 보낼 수 있는 파일이면 CDN 주소, 아니면 null (부르는 쪽이 지금처럼 사이트 주소를 써요)
export async function cdnUrl(env, s, key) {
  const host = cdnHost(s);
  if (!host || !key || !OK.test(key)) return null;
  const b = cdnBucket();
  return `https://${host}/media/cdn/${b}/${await sigOf(env, b, key)}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

// CDN 이 처음 한 번 받으러 오는 곳 (로그인 없이 서명으로만 열려요)
export async function serveCdn(request, env, path) {
  const m = path.match(/^\/media\/cdn\/(\d+)\/([0-9a-f]{32})\/(.+)$/);
  if (!m) throw new HttpError(404, '없는 파일이에요.');
  let key = '';
  try {
    key = m[3].split('/').map(decodeURIComponent).join('/');
  } catch {
    throw new HttpError(404, '없는 파일이에요.');
  }
  if (!OK.test(key)) throw new HttpError(404, '없는 파일이에요.');
  const b = int(m[1]);
  const cur = cdnBucket();
  if (b !== cur && b !== cur - 1) throw new HttpError(403, '주소가 오래됐어요. 화면을 새로 고쳐 주세요.', 'expired');
  if (!safeEqual(m[2], await sigOf(env, b, key))) throw new HttpError(403, '열 수 없는 주소예요.');
  return serveObject(request, env, key, { type: TYPES[key.split('.').pop()], cache: 'public, max-age=2592000, immutable' });
}
