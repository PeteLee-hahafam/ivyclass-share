// 공용 도구 모음
export const now = () => Math.floor(Date.now() / 1000);
// 제작 엔진 소식이 끊긴 지 몇 초인지 (일하는 중인 작업과 강의만). 1.6.2 엔진부터 일하는 동안 1분마다 소식을 보내요.
// 선생님 화면은 10분이 넘으면 '다시 시작' 단추를 보여 줘요
export const quietOf = (status, at) => (['running', 'scripting', 'rendering'].includes(status) && at ? Math.max(0, now() - at) : 0);

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

export async function readJson(request) {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, '요청 형식이 올바르지 않아요.', 'bad_json');
  }
}

export function str(v, max = 2000) {
  if (v === undefined || v === null) return '';
  return String(v).trim().slice(0, max);
}

export function int(v, fallback = null) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

const enc = new TextEncoder();

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 24) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 0~9가 고르게 나오도록 250 이상인 값은 버려요
export function randomDigits(n) {
  let out = '';
  while (out.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 250 && out.length < n) out += String(b % 10);
  }
  return out;
}

export async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

// PBKDF2. 무료 요금제 CPU 한도 안에서 돌도록 반복 횟수를 맞췄어요.
const PBKDF2_ITER = 10000;

export async function hashPassword(password, saltHex) {
  const salt = saltHex || toHex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITER },
    key,
    256,
  );
  return { hash: toHex(bits), salt };
}

export async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}

// 파일 주소 서명용 비밀값. 처음 쓸 때 만들어 DB에 둬요.
export async function linkSecret(env) {
  const get = () => env.DB.prepare("SELECT value FROM settings WHERE key = 'link_secret'").first();
  let row = await get();
  if (row && row.value) return row.value;
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('link_secret', ?) ON CONFLICT(key) DO NOTHING").bind(randomToken(32)).run();
  row = await get();
  return row.value;
}

// 아이비매니저 연결 비밀값 (주간 연결 키 link, 내보내기 행 id). Cloudflare 에 WEEKLY_EXPORT_SECRET(32자 이상)이 있으면 그것을 쓰고,
// 없으면 처음 쓸 때 만들어 DB(settings.manager_link_secret)에 둬요 (12/19 16:21 원장님 '클라우드플레어 접속이 안된다': 원장님이 따로 넣지 않아도 되게).
// 이름에 secret 이 들어 있어 백업 파일에는 들어가지 않아요 (api_backup SECRET_KEY). 새 DB 에 백업을 되살리면 새 값이 생겨 link 가 바뀌어요.
export async function managerSecret(env) {
  const v = env.WEEKLY_EXPORT_SECRET;
  if (typeof v === 'string' && v.trim().length >= 32) return v;
  const get = () => env.DB.prepare("SELECT value FROM settings WHERE key = 'manager_link_secret'").first();
  let row = await get();
  if (row && row.value) return row.value;
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('manager_link_secret', ?) ON CONFLICT(key) DO NOTHING").bind(randomToken(48)).run();
  row = await get();
  return row.value;
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function parseCookies(request) {
  const out = {};
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name, value, { maxAge, secure }) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  if (secure) c += '; Secure';
  return c;
}

// 시청 구간 비트맵: 1초 = 1비트
export function bitsDecode(b64, nbits) {
  const out = new Uint8Array(Math.ceil(nbits / 8));
  if (!b64) return out;
  try {
    const bin = atob(b64);
    for (let i = 0; i < Math.min(bin.length, out.length); i++) out[i] = bin.charCodeAt(i);
  } catch {
    /* 잘못된 값은 비어 있는 것으로 봐요 */
  }
  return out;
}

export function bitsEncode(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function bitsCount(bytes, nbits) {
  let c = 0;
  for (let i = 0; i < nbits; i++) if (bytes[i >> 3] & (1 << (i & 7))) c++;
  return c;
}

// 매일 앱 알림을 보내기 시작하는 시각 (오후 3시부터 8시까지, 한국 시간. 그때부터 세 시간 안에 보내요)
export const PUSH_HOURS = [15, 16, 17, 18, 19, 20];

export async function getSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    academy_name: s.academy_name || '우리 학원',
    app_name: s.app_name || '온라인 강의실',
    header_text: s.header_text || '',
    academy_phone: s.academy_phone || '',
    logo_key: s.logo_key || '',
    // 휴대폰 홈 화면: 아이콘 아래 이름, 학원 로고로 만든 앱 아이콘(만든 때 = 버전, 만든 로고 버전), 로고 아이콘을 쓸지(logo) 기본 아이콘을 쓸지(default)
    app_label: s.app_label || '아이비클래스',
    app_icon: s.app_icon || '',
    app_icon_from: s.app_icon_from || '',
    app_icon_mode: s.app_icon_mode === 'default' ? 'default' : 'logo',
    app_icon_bg: ICON_BG_KEYS.includes(s.app_icon_bg) ? s.app_icon_bg : 'navy',
    complete_threshold: int(s.complete_threshold, 90),
    prevent_skip: s.prevent_skip === '1',
    // 안 끝낸 숙제 알리기: 학생 앱을 열면 경고 창(처음에는 켜짐), 매일 앱 알림(처음에는 켜짐)과 보낼 시각(한국 시간, 처음에는 오후 6시)
    hw_warn: s.hw_warn !== '0',
    // 딴 짓 경고: 강의 보기, 듣기 평가, 단어 공부 중에 다른 앱으로 나가면 경고하고 두 번째는 그 단원을 처음부터 (처음에는 켜짐)
    focus_guard: s.focus_guard !== '0',
    // 복습 퀴즈: 강의를 다 본 지 이틀, 일주일, 3주 뒤에 그 강의의 확인 문제 몇 개를 다시 물어요 (처음에는 켜짐, api_review.js)
    review_quiz: s.review_quiz !== '0',
    // 끊어 읽기 연습 (0031): 강의를 다 본 뒤 문장을 덩어리로 끊어 뜻을 맞춰요. 처음에는 켜짐
    chunk_read: s.chunk_read !== '0',
    // 따라읽기, 쉐도잉 녹음이 통과하는 점수 (엔진이 받아 적은 말과 대본이 얼마나 같은지, 100점 만점)
    rec_pass_follow: Math.max(30, Math.min(100, int(s.rec_pass_follow, 70))),
    rec_pass_shadow: Math.max(30, Math.min(100, int(s.rec_pass_shadow, 60))),
    push_auto: s.push_auto !== '0',
    push_hour: PUSH_HOURS.includes(int(s.push_hour, 18)) ? int(s.push_hour, 18) : 18,
    default_minutes: int(s.default_minutes, 15),
    default_tone: s.default_tone || 'banmal',
    engine_token_hash: s.engine_token_hash || '',
    // 학생 영상과 듣기 음원을 보낼 서울 CDN 주소 (예: ivyclass.b-cdn.net). 비어 있으면 지금처럼 이 사이트가 보내요 (cdn.js)
    cdn_host: s.cdn_host || '',
    engine_last_seen: int(s.engine_last_seen, 0),
    engine_info: s.engine_info ? safeParse(s.engine_info) : null,
    board_style: safeParse(s.board_style, {}) || {},
    solve_rules: s.solve_rules || '', // 빈 값이면 기본 풀이 기준(SOLVE_DEFAULT)
    recovery_at: int(s.recovery_at, 0),
    // 레벨테스트: 링크로 받기(처음에는 켜져 있어요), 기본 영역 묶음, 학원 교재 목록(없으면 기본 목록)
    lt_open: s.lt_open !== '0',
    lt_preset: s.lt_preset || 'new',
    lt_books: safeParse(s.lt_books, null),
  };
}

// 판서 스타일 (선생님이 고른 글꼴·색·표기 방식·AI 판서 규칙). public/assets/board.js 의 DEFAULT_STYLE 과 같아야 해요.
// 규칙 버전 2: 괄호 안은 사선만, 문장 뒤 분사구문, 의문문, 도치. 버전 3: 수식어 괄호.
// 버전 4: 해석 기준, 동그라미는 동사만(조동사·사이 부사까지 한 덩어리), 접속부사·문두 전명구 괄호, 병렬 세모, 긴 주어 뒤 사선, 소제목
// 버전 5: 유도부사 there·here 괄호, of(소유·동격)는 앞 명사와 한 덩어리, 2형식 사이 부사(not just)도 한 동그라미 (board.js RULES_ADDED 와 같아요)
// 버전 6: 사선은 괄호 안에서만(긴 주어 뒤 사선 없앰), 괄호 안이 길면 쉼표 바로 뒤 사선, of(소유·동격) 앞에서 끊지 않기, 문장 뒤 ~ing 분사구문은 이름표 'V처럼'
// 버전 7: 목적격 보어 3단어 이상 괄호, 사역·지각 뒤 동사원형 밑줄, Let's 한 동그라미, 비교 than·as 뒤 괄호 (원장님 12/7)
const RULES_ADDED = {
  2: [
    "- 괄호 안에는 밑줄·동그라미 같은 표시 없이 사선만 쓴다. 사선은 긴 명사절·형용사절·부사절에서만, 절의 주어+동사(또는 주어+동사+목적어)까지 읽은 뒤 수식어가 시작되는 곳처럼 자연스럽게 쉬어 읽는 곳에만 긋는다",
    "- 문장 뒤에 나오는 분사구문은 괄호로 묶지 않는다. ~ing 분사는 동그라미 치고 이름표는 V 대신 'V처럼'(동사처럼 해석), p.p. 분사는 동그라미에 V'. 앞 문장에 이어 '그리고' 또는 '그래서'를 붙여 해석한다",
    "- 의문문은 의문사를 괄호, 앞에 나오는 be동사·조동사는 주어와 함께 밑줄(주어가 길면 괄호)로 주어임을 분명히 하고 '은/는/이/가'를 붙여 해석한다. 주어 뒤에 오는 말은 품사와 상관없이 동사처럼 동그라미 치고 '~니?/~까?'를 붙여 해석한다",
    "- 도치 구문은 맨 앞으로 나온 말을 괄호, 나머지는 의문문처럼 앞의 be동사·조동사와 주어를 함께 밑줄, 주어 뒤에 오는 말은 동사처럼 동그라미",
  ],
  3: ["- 부사, 전치사구 같은 수식어는 괄호. 이어서 나오는 수식어는 통으로 한 괄호 (예: (all night), (quietly on the bench))"],
  4: [
    "- 판서는 해석 기준: 읽고 해석하는 덩어리대로 표시한다",
    "- 동그라미는 동사(해석할 때 '~다', '~니?'가 붙는 말)에만 친다. 접속부사(however, therefore 등)는 괄호",
    "- 사선은 괄호 안에서만 긋는다. 주어가 길어도 동사 앞에는 사선을 긋지 않는다",
    "- 소제목은 문장에 붙어 있어도 떼어서 그 문단 위에 따로 쓴다",
  ],
  5: [
    "- There is/are, Here is처럼 문장을 이끄는 there·here(유도부사)는 괄호. 뒤의 동사는 동그라미, 동사 뒤의 진짜 주어는 밑줄 ('~이 있다'로 해석)",
    "- of가 '~의'(소유)나 '~라는'(동격)으로 앞 명사에 붙으면 of구를 따로 괄호 치지 않고 앞 명사와 함께 한 덩어리로 묶는다 (예: (the legs of the desk))",
  ],
  6: [
    "- 괄호 안이 길어서 쉼표에서 쉬어 읽을 때는 쉼표 바로 뒤에 사선",
    "- 소유격이나 동격의 of 앞에서는 사선으로 끊지 않고 앞 명사와 이어서 읽는다",
  ],
  7: [
    "- 목적격 보어도 3단어 이상이면 괄호, 그보다 짧으면 밑줄 (예: made him (the captain of the team))",
    "- 사역·지각동사(make, let, have, see, hear, watch, feel) 뒤의 동사원형 목적격 보어는 3단어 이상이 아니면 밑줄 (예: saw him run → him, run 각각 밑줄)",
    "- Let's + 동사는 한 동그라미, 뒤의 장소·수식어는 괄호 (예: Let's go (to the park)). 주어 없는 명령문은 맨 앞 동사를 동그라미",
    "- 비교급·원급 비교는 be동사와 비교 형용사를 한 동그라미, than·as 뒤는 괄호 (예: is taller (than me))",
  ],
};
const RULES_V = 7;
const VERB_RULE = "- 동사는 조동사와 사이에 낀 부사까지 한 동그라미 (예: will also search). 현재완료·과거완료도 have, has, had부터 p.p.까지 한 동그라미 (예: has already finished). 시제와 태(수동태)도 해석 기준으로 함께 묶는다";
const FRONT_RULE = "- 문장 맨 앞에 나오는 부사는 단어·구·절 모두 괄호. For example, In addition 같은 전명구도 부사구라서 통째로 괄호";
const CONJ_RULE = "- 등위접속사는 문장과 문장을 이을 때 세모. 뒤에 주어 없이 동사가 와서 병렬로 이어질 때도 세모";
const SC_RULE = "- 2형식은 해석 기준('~다')이라 보어가 3단어까지면 동사와 보어를 함께 동그라미, 3단어가 넘으면 동사는 동그라미, 보어는 괄호. 동사와 보어 사이의 부사(not, just 등)도 그 동그라미 안에 넣고 따로 괄호 치지 않는다 (예: are not just decorations)";
export const DEFAULT_RULES = [
  RULES_ADDED[4][0],
  "- 주어·목적어·목적격 보어는 밑줄",
  VERB_RULE,
  SC_RULE,
  "- 주어·목적어는 3단어 이상이면 구로 보고 괄호",
  "- 동명사구, to부정사구, 분사구는 괄호",
  FRONT_RULE,
  "- that절, what절, whether절, if절, 복합관계대명사절 같은 명사절은 모두 괄호",
  CONJ_RULE,
  ...RULES_ADDED[2],
  ...RULES_ADDED[3],
  ...RULES_ADDED[4].slice(1),
  ...RULES_ADDED[5],
  ...RULES_ADDED[6],
  ...RULES_ADDED[7],
].join('\n');

// 예전 기본 규칙 줄을 새 규칙으로 바꾸고, 저장한 뒤 새로 생긴 기본 규칙은 한 번만 더해요 (board.js migrateRules 와 같아요)
const OLD_RULE_LINES = [
  ["- 주어·목적어·보어는 밑줄", "- 주어·목적어·목적격 보어는 밑줄"],
  ["- 2형식은 '~다'로 해석하니까 동사와 보어를 함께 동그라미. 단, 보어가 3단어 이상이면 동사는 동그라미, 보어는 따로 표시", SC_RULE],
  ["- 2형식은 해석 기준('~다')이라 보어가 3단어까지면 동사와 보어를 함께 동그라미, 3단어가 넘으면 동사는 동그라미, 보어는 괄호", SC_RULE],
  ["- 주어·목적어·보어라도 3단어 이상이면 구로 보고 괄호", "- 주어·목적어는 3단어 이상이면 구로 보고 괄호"],
  ["- 끊어 읽기 사선(/)은 긴 명사절·형용사절·부사절의 괄호 안에서만 쓴다. 의미 단위마다 끊지 말고, 절의 주어+동사(또는 주어+동사+목적어)까지 읽은 뒤 수식어가 시작되는 곳처럼 자연스럽게 쉬어 읽는 곳에만 긋는다", "- 괄호 안에는 밑줄·동그라미 같은 표시 없이 사선만 쓴다. 사선은 긴 명사절·형용사절·부사절에서만, 절의 주어+동사(또는 주어+동사+목적어)까지 읽은 뒤 수식어가 시작되는 곳처럼 자연스럽게 쉬어 읽는 곳에만 긋는다"],
  ["- 동사는 시제와 태(조동사·수동태 포함)까지 해석 기준으로 동그라미", VERB_RULE],
  ["- 문장 맨 앞에 나오는 부사는 단어·구·절 모두 괄호", FRONT_RULE],
  ["- 등위접속사는 문장과 문장을 이을 때만 세모", CONJ_RULE],
  ["- 의문문은 의문사를 괄호, be동사·조동사 뒤의 주어는 밑줄(길면 괄호)로 주어임을 분명히 하고 '은/는/이/가'를 붙여 해석한다. 주어 뒤에 오는 말은 품사와 상관없이 동사처럼 동그라미 치고 '~니?/~까?'를 붙여 해석한다", RULES_ADDED[2][2]],
  ["- 도치 구문은 맨 앞으로 나온 말을 괄호, 나머지는 의문문처럼 주어는 밑줄, 주어 뒤에 오는 말은 동사처럼 동그라미", RULES_ADDED[2][3]],
  ["- 문장 뒤에 나오는 분사구문은 괄호로 묶지 않고 분사를 동사처럼 동그라미. 앞 문장에 이어 '그리고' 또는 '그래서'를 붙여 해석한다", RULES_ADDED[2][1]],
  ["- 주절의 주어가 길면 주어가 끝나고 동사가 시작되는 곳, 읽을 때 쉬는 곳에 사선", RULES_ADDED[4][2]],
];
function migrateRules(text, v) {
  const lines = String(text)
    .split('\n')
    .map((line) => {
      const hit = OLD_RULE_LINES.find(([a]) => line.trim() === a);
      return hit ? hit[1] : line;
    });
  const from = Number(v) || 1;
  for (const [ver, add] of Object.entries(RULES_ADDED)) {
    if (from >= Number(ver)) continue;
    const missing = add.filter((a) => !lines.some((l) => l.trim() === a));
    if (!missing.length) continue;
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    lines.push(...missing);
  }
  return lines.join('\n');
}

export function cleanStyle(x) {
  const o = x && typeof x === 'object' ? x : {};
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const c = (o.colors && typeof o.colors === 'object' && o.colors) || {};
  return {
    hand: pick(o.hand, ['gaegu', 'pen', 'print'], 'gaegu'),
    en_font: pick(o.en_font, ['serif', 'sans'], 'serif'),
    labels: pick(o.labels, ['en', 'ko', 'none'], 'en'),
    modifier: pick(o.modifier, ['box', 'paren', 'paren2'], 'paren'),
    verb_mark: pick(o.verb_mark, ['circle', 'under'], 'circle'),
    conj_mark: pick(o.conj_mark, ['triangle', 'circle', 'none'], 'triangle'),
    long_paren: o.long_paren === undefined ? true : !!o.long_paren,
    sc_circle: o.sc_circle === undefined ? true : !!o.sc_circle,
    fill: o.fill !== false,
    ko: pick(o.ko, ['always', 'step'], 'always'),
    colors: {
      subject: hex(c.subject, '#2457d6'),
      verb: hex(c.verb, '#e0362c'),
      modifier: hex(c.modifier, '#179c55'),
      connector: hex(c.connector, '#e5860b'),
      note: hex(c.note, '#e0362c'),
      highlight: hex(c.highlight, '#ffe27a'),
      accent: hex(c.accent, '#1f2d5c'),
    },
    rules: o.rules === undefined || o.rules === null ? DEFAULT_RULES : migrateRules(String(o.rules).trim(), o.rules_v).slice(0, 3000),
    rules_v: RULES_V,
  };
}

// 로고 버전 (올린 때): 로고 주소의 ?v= 와 앱 아이콘을 어느 로고로 만들었는지 맞춰 보는 데 써요
export const logoVer = (s) => (s.logo_key ? s.logo_key.replace(/^.*logo-/, '').replace(/\..*$/, '') : '');
export function logoUrl(s) {
  return s.logo_key ? `/media/logo?v=${encodeURIComponent(logoVer(s))}` : null;
}
// 휴대폰 앱 아이콘: 학원 로고로 만든 아이콘을 쓰고 있으면 그 버전, 아니면 '' (기본 아이콘 /icons/)
export const APP_ICONS = { 'icon-192': 192, 'icon-512': 512, 'maskable-512': 512, 'apple-touch-icon': 180 };
// 앱 아이콘 바탕색 (public/assets/appicon.js ICON_BGS 와 같은 이름, 처음은 남색)
export const ICON_BG_KEYS = ['navy', 'blue', 'burgundy', 'black', 'white', 'green'];
export const appIconVer = (s) => (s.app_icon_mode !== 'default' && s.app_icon && s.logo_key ? s.app_icon : '');
export const appIconKey = (ver, name) => `brand/app-icon-${ver}-${name}.png`;

export async function setSettings(env, obj) {
  const stmts = Object.entries(obj).map(([k, v]) =>
    env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(
      k,
      v === null || v === undefined ? null : String(v),
    ),
  );
  if (stmts.length) await env.DB.batch(stmts);
}

export function safeParse(s, fallback = null) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

// 강의 학년 (새 강의, 강의 목록 구분, 대본·문제 수준)
export const LECTURE_LEVELS = ['mid1', 'mid2', 'mid3', 'high1', 'high2', 'high3'];
// 강의 자료실: 교과서 강의(naesin, 1.8.0 때 이름은 교과서 내신대비), 모의고사 강의(학년, 연도, 시험 달로 나눠요), 부교재 강의(sub, EBS 교재 등, 11/10),
// 문법 강의, 구문 강의, 그 밖의 강의. 지문이 나온 자료로 나눠요. 자료실을 정하지 않은 예전 강의는 화면(shelf.js)이 출처 글자를 읽어서 나눠요
export const LECTURE_SHELVES = ['mock', 'naesin', 'sub', 'grammar', 'syntax', 'other'];
// 모의고사 풀이 기준 (설정 → 판서 스타일): 모의고사 풀이와 수능형 변형 강의에서 AI가 유형마다 이 순서로 풀어요.
// 선생님이 고치지 않았으면(빈 값) 이 기본 기준을 엔진에 보내요
export const SOLVE_DEFAULT = `[모든 유형]
- 발문부터 읽고 무슨 유형인지, 무엇을 찾는 문제인지 먼저 말한다
- 선택지를 훑어 글의 소재를 짐작한 뒤 지문을 읽는다
- 지문을 읽으며 단서에 표시하고, 정답 근거 문장을 짚은 다음 오답 선지를 하나씩 지운다
[주제, 제목, 요지, 주장]
- 첫 문장과 마지막 문장, 역접(However, But, Yet) 뒤, 결론 신호(Therefore, Thus, In short) 뒤, 필자의 판단(should, must, need, important)에서 주제문을 찾는다
- 예시(For example)는 주제를 뒷받침할 뿐이라 정답 근거로 삼지 않는다
- 오답은 너무 넓거나 좁은 것, 지문의 말을 비튼 것, 맞는 말이지만 지문에 없는 것이다
[빈칸]
- 빈칸 문장을 먼저 해석해 빈칸에 들어갈 것이 주제인지, 원인, 결과, 대조인지 정한다
- 빈칸과 같은 뜻을 다시 말하는 문장(재진술)을 찾아 근거로 삼는다
- 빈칸 앞뒤의 연결어로 같은 방향인지 반대 방향인지 정하고, 선택지를 근거 문장에 넣어 확인한다
[글의 순서]
- 주어진 글의 마지막 말과 (A), (B), (C)의 첫 말을 잇는다
- 지시어(this, these, such), 대명사(it, they), 관사(a에서 the로), 연결어(However, Also, Then), 시간 순서를 단서로 쓴다
[문장 삽입]
- 주어진 문장의 지시어, 대명사, 연결어를 먼저 본다
- 지문에서 흐름이 끊기는 곳(앞뒤가 이어지지 않거나 지시어가 가리킬 것이 없는 곳)을 찾고, 넣어서 앞뒤가 이어지는지 확인한다
[무관한 문장]
- 첫 문장에서 소재와 방향을 잡고, 소재는 같지만 방향이 다른 문장을 고른다
[요약문 완성]
- 요약문을 먼저 읽고 (A), (B) 자리에 무엇이 들어갈지 정한 뒤, 지문의 주제문과 결론에서 같은 뜻의 말을 찾는다 (바꿔 쓴 말에 주의)
[어법]
- 문장의 진짜 주어와 동사부터 찾는다
- 밑줄마다 확인할 것을 말한다: 동사 자리인지 준동사 자리인지, 수 일치, 능동과 수동, 관계사(what, that, which, 관계부사), 병렬, 대명사의 수, 형용사와 부사 자리
[어휘]
- 밑줄 낱말을 반대말로 바꿔 넣어 흐름이 더 자연스러우면 그것이 답이다
- 앞뒤 문장의 논리(원인과 결과, 대조)로 확인한다
[내용 일치, 실용문]
- 선택지를 먼저 읽고 지문에서 같은 곳을 찾아 하나씩 맞춰 본다
- 숫자, 날짜, 부정어, only, all 같은 말에 주의한다
[심경, 분위기]
- 처음과 나중의 감정을 나타내는 말(형용사, 동사, 행동 묘사)에 표시하고, 감정이 바뀐 계기를 짚는다
[목적]
- 글쓴이가 바라는 것이 나오는 문장(I am writing to, I would like to, Please)을 찾는다. 앞부분은 배경일 때가 많다
[지칭]
- 등장인물을 먼저 정리하고, 각 대명사가 가리키는 사람을 앞뒤 문장의 행동으로 따라간다
[장문]
- 제목은 글 전체의 주제로, 어휘와 빈칸은 그 문단의 흐름으로 푼다. 순서 장문은 시간과 인물의 움직임으로 잇는다`;
// 강의 종류 (엔진 1.7.0, engine/ivy_engine/kinds.py 와 같은 이름): 고등부 교과서 본문·내신 대비·모의고사 풀이·수능형 변형,
// 중등부 교과서 본문·내신 대비·대화문, 문법 개념·문제 풀이. 고르지 않은 예전 강의는 비어 있어요
export const LECTURE_KINDS = ['hs_text', 'hs_naesin', 'hs_mock', 'hs_variant', 'ms_text', 'ms_naesin', 'ms_dialogue', 'gr_concept', 'gr_problems'];
// 특정 학생에게만 낸 과제 (assignments.picked = 1 이면 assignment_students 에 있는 학생만 받아요, 0 이면 반 전체).
// asgFor: 과제(별칭 a)를 그 학생(u: 학생 id SQL, 예 'u.id' 나 '?')이 받았는지. asgOnly: 고른 학생 id 목록(JSON), 반 전체면 NULL
// 새로 등록한 학생(0039 users.hw_from)은 등록하기 전에 반 전체에 낸 과제를 받지 않아요. 이미 보기 시작한 강의와 그 학생을 골라서 낸 과제는 그대로예요.
// u 가 두 번 들어가니 '?' 를 넘기지 말고 학생 번호를 숫자로 넣어 주세요
export const asgFor = (a = 'a', u = 'u.id') =>
  `((${a}.picked = 0 AND NOT EXISTS (SELECT 1 FROM users nu WHERE nu.id = ${u} AND nu.hw_from > ${a}.created_at AND NOT EXISTS (SELECT 1 FROM progress np WHERE np.user_id = nu.id AND np.lecture_id = ${a}.lecture_id))) OR EXISTS (SELECT 1 FROM assignment_students ast WHERE ast.assignment_id = ${a}.id AND ast.user_id = ${u}))`;
// 숙제를 낸 때(made)가 학생이 받기 시작한 때(from, users.hw_from)보다 앞인지. from 이 비어 있으면 모두 받아요
export const tooOld = (from, made) => !!from && !!made && made < from;
export const asgOnly = (a = 'a') => `CASE WHEN ${a}.picked = 1 THEN (SELECT json_group_array(ast.user_id) FROM assignment_students ast WHERE ast.assignment_id = ${a}.id) END`;
export const onlyOf = (v) => {
  if (v === null || v === undefined) return null;
  const x = safeParse(v, []);
  return Array.isArray(x) ? x.map((n) => Number(n)).filter(Boolean) : [];
};
// 학교별로 낸 과제 (0016, assignments.schools): 학교 이름은 띄어쓰기, '등학교'나 '학교', 뒤에 붙은 학년을 떼고 맞춰요.
// 예: '가좌고등학교', '가좌고 2학년', '가좌고2' → '가좌고'. 화면(teacher.js schoolKey)도 똑같이 맞춰요
export function schoolKey(s) {
  return String(s || '')
    .replace(/\s+/g, '')
    .replace(/(\d+학년|\d+)$/, '')
    .replace(/등학교$/, '')
    .replace(/학교$/, '')
    .slice(0, 40);
}
// 받은 학교 이름 목록을 맞춘 이름으로 (없으면 null)
export function cleanSchools(v) {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v.map(schoolKey).filter(Boolean))].slice(0, 20);
  return out.length ? out : null;
}
// DB 의 schools 칸(JSON 배열)을 목록으로 (학교별로 낸 과제가 아니면 null)
export const schoolsOf = (v) => {
  const x = v ? safeParse(v, null) : null;
  return Array.isArray(x) && x.length ? x.map(String) : null;
};
// 모의고사 정보: 시험 본 해, 학년(고1~고3), 시험 달, 문항 번호(41~42번처럼 둘이면 no2). 맞지 않는 값은 빼요
export function cleanMock(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  const year = int(m.year, 0);
  const grade = int(m.grade, 0);
  const month = int(m.month, 0);
  const no = int(m.no, 0);
  const no2 = int(m.no2, 0);
  if (year >= 2000 && year <= 2100) out.year = year;
  if (grade >= 1 && grade <= 3) out.grade = grade;
  if (month >= 1 && month <= 12) out.month = month;
  if (no >= 1 && no <= 50) out.no = no;
  if (out.no && no2 > out.no && no2 <= 50) out.no2 = no2;
  return out.year || out.grade || out.month ? out : null;
}
// 1.4.0 이전 엔진은 mid1, mid2 를 몰라서 학년 이름으로 바꿔 보내요 (새 엔진은 둘 다 알아요)
const OLD_ENGINE_LEVEL = { mid1: '중학교 1학년', mid2: '중학교 2학년' };
export function engineOptions(raw) {
  const o = typeof raw === 'string' ? safeParse(raw, {}) || {} : { ...(raw || {}) };
  if (OLD_ENGINE_LEVEL[o.level]) o.level = OLD_ENGINE_LEVEL[o.level];
  return o;
}

// 학생 이름 부르기: 선생님이 '부를 이름'을 적었으면 그대로, 아니면 김하준 → 하준아 (반말, 반존대), 김하준 학생 (존댓말)
export function callText(user, tone) {
  const custom = String((user && user.call_name) || '').trim();
  if (custom) return custom;
  const base = String((user && user.name) || '').trim();
  if (!base) return '';
  if (tone === 'jondaet') return `${base} 학생`;
  const isHangul = (ch) => ch >= '가' && ch <= '힣';
  const given = base.length === 3 && [...base].every(isHangul) ? base.slice(1) : base;
  const last = given[given.length - 1];
  if (isHangul(last)) return given + ((last.charCodeAt(0) - 0xac00) % 28 ? '아' : '야');
  return given;
}
