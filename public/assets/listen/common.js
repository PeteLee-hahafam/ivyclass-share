// 아이비 리스닝: 학생 앱, 선생님 화면, 인쇄가 같이 쓰는 이름과 도구
export const LEVEL = { elem: '초등', mid: '중등', high: '고등' };
export const KIND = { hak: '전국연합학력평가', mo: '모의평가', csat: '수능', sido: '시도 듣기평가', made: '새로 만든 듣기', passage: '지문 듣기', ebs: 'EBS 수능특강' };
export const KIND_SHORT = { hak: '학평', mo: '모평', csat: '수능', sido: '시도', made: '새 듣기', passage: '지문', ebs: 'EBS' };
export const MARKS = ['①', '②', '③', '④', '⑤', '⑥'];

export const gradeName = (t) => (t.grade ? `${LEVEL[t.level] === '초등' ? '초' : LEVEL[t.level] === '중등' ? '중' : '고'}${t.grade}` : LEVEL[t.level] || '');

// 한 줄 설명: '고1, 2024년 3월, 17문항, 24분'
export function metaLine(t, extra = []) {
  const parts = [gradeName(t)];
  if (t.kind === 'ebs') parts.push('EBS 수능특강');
  else if (t.kind === 'sido' && t.year) parts.push(`${t.year}년 ${t.month ? `${t.month}회` : ''}`.trim());
  else if (t.year) parts.push(`${t.year}년${t.month ? ` ${t.month}월` : ''}`);
  if (t.kind === 'passage') parts.push(t.lines ? `${t.lines}문장` : '');
  else if (t.n) parts.push(`${t.n}문항`);
  if (t.duration) parts.push(`${Math.max(1, Math.round(t.duration / 60))}분`);
  return [...parts, ...extra].filter(Boolean).join(', ');
}

export function fmtT(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 받아쓰기 맞춤: 대소문자, 문장부호는 보지 않아요 (서버 api_listen.js normText 와 같아요)
const NUMS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
export const normText = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\./g, '')
    .replace(/[^a-z0-9'\s가-힣]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (NUMS[w] !== undefined ? String(NUMS[w]) : w))
    .join(' ');
export const words = (s) => normText(s).split(' ').filter(Boolean);

// 쳐 본 글과 대본을 낱말마다 비교해요: [{w, ok}] (대본 낱말 기준, 빠진 낱말도 틀린 것으로)
export function wordDiff(typed, target) {
  const a = words(typed);
  const b = String(target || '').split(/\s+/).filter(Boolean);
  const bn = b.map((w) => normText(w));
  // 가장 긴 공통 부분열로 맞춘 낱말을 찾아요
  const n = a.length;
  const m = bn.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === bn[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hit = new Set();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === bn[j]) {
      hit.add(j);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return b.map((w, k) => ({ w, ok: hit.has(k) || !bn[k] }));
}

export const isMc = (q) => q.kind === 'mc' || !!q.choices || !!q.pics || typeof q.ans === 'number' || Array.isArray(q.ans);
export const ansText = (q) => (q.ans === undefined || q.ans === null ? '' : Array.isArray(q.ans) ? q.ans.map((x) => MARKS[x - 1]).join(', ') : typeof q.ans === 'number' ? MARKS[q.ans - 1] : String(q.ans).split('|')[0]);
export const spName = (sp) => ({ M: '남', W: '여', B: '소년', G: '소녀', N: '안내' }[sp] || sp || '');
export const isEmoji = (s) => /\p{Extended_Pictographic}/u.test(String(s || '')) && String(s).length <= 8;

// 듣기 화면 모양 (학생 앱과 선생님 화면이 처음 열 때 한 번 불러요)
export function loadCss() {
  const href = '/assets/listen/listen.css';
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  document.head.appendChild(l);
}
