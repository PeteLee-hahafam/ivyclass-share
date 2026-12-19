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

// 서버 채점, 학생 미리보기, 빈칸과 틀린 낱말 표시가 같은 규칙을 써요.
const NUMS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
export function listenPunctuation(s) {
  const text = String(s || '');
  const chars = text.split('');
  const wordChar = /[\p{L}\p{N}]/u;
  let opening = -1;
  let possibleClosing = -1;
  const closePair = (end) => {
    if (end >= 0) {
      chars[opening] = '"';
      chars[end] = '"';
    }
    opening = -1;
    possibleClosing = -1;
  };
  for (const mark of text.matchAll(/['‘’]/g)) {
    const i = mark.index;
    const before = text[i - 1] || '';
    const after = text[i + 1] || '';
    if (mark[0] !== '’' && !wordChar.test(before) && wordChar.test(after)) {
      closePair(possibleClosing);
      opening = i;
    } else if (opening >= 0 && mark[0] !== '‘' && /\S/.test(before) && !wordChar.test(after)) {
      // s' 다음에 글이 이어지면 인용 끝일 수도, 인용 안의 복수 소유격일 수도 있어요.
      // 확실한 닫는 부호가 나오면 그 부호를, 끝까지 없으면 첫 후보를 짝지어요.
      if (before.toLowerCase() === 's' && /\s/.test(after)) {
        if (possibleClosing < 0) possibleClosing = i;
      } else {
        closePair(i);
      }
    }
  }
  closePair(possibleClosing);
  // 원문과 길이가 같아야 빈칸 바깥에는 원래 인용부호를 그대로 보여 줄 수 있어요.
  return chars.join('').replace(/[’‘`]/g, "'");
}
const tokenWords = (s) =>
  s
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9'\s가-힣]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (NUMS[w] !== undefined ? String(NUMS[w]) : w));
export const words = (s) => tokenWords(listenPunctuation(s));
export const normText = (s) => words(s).join(' ');

// 쳐 본 글과 대본을 낱말마다 비교해요: [{w, ok}] (대본 낱말 기준, 빠진 낱말도 틀린 것으로)
export function wordDiff(typed, target) {
  const a = words(typed);
  const b = String(target || '').split(/\s+/).filter(Boolean);
  // long-term은 채점에서 long과 term 두 낱말이에요. 각 낱말이 어느 원래 표기에 속하는지 기억해요.
  const groups = listenPunctuation(target).match(/\S+/g) || [];
  const bn = groups.flatMap((w, group) => tokenWords(w).map((word) => ({ word, group })));
  // 가장 긴 공통 부분열로 맞춘 낱말을 찾아요
  const n = a.length;
  const m = bn.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === bn[j].word ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hit = new Set();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === bn[j].word) {
      hit.add(j);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const missed = new Set(bn.filter((_, index) => !hit.has(index)).map((part) => part.group));
  return b.map((w, k) => ({ w, ok: !missed.has(k) }));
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

// ------------------------------------------------------------ 문장 받아쓰기 (#843 데이터 계약)
// 대본 줄 s = [{a, b, t, v}]: 그 줄 en 안의 글자 범위(엔진이 한 곳에서 나눠요), 시간 t, 검증된 시간이면 v: 1
// 서버가 저장할 때 모양을 검사하니(cleanLine) 여기서는 그대로 읽어요. 문장이 없으면 null
export function sentsOf(line) {
  const s = line && Array.isArray(line.s) ? line.s : null;
  if (!s || !s.length || !line.en) return null;
  return s.map((x, j) => ({ j, en: line.en.slice(x.a, x.b).trim(), t: Array.isArray(x.t) ? x.t : null, v: !!(x.v && Array.isArray(x.t)) }));
}
// 받아쓰기 열쇠: 줄 '문항-줄', 문장 '문항-줄-문장'
export const sentKey = (qi, li, j) => `${qi}-${li}-${j}`;
// 숙제를 정할 때 찍어 둔 줄 (hw.snap['문항-줄'] = { en, t, s: [{ en, t, v }] }). 숙제는 이 글과 이 재생 구간으로만 해요.
// 엔진이 나중에 문장을 다시 나누거나 선생님이 대본을 고쳐도, 같은 열쇠에 새 글과 옛 음원이 섞이지 않게요
export function snapLine(line) {
  const ss = sentsOf(line);
  return { en: line.en, ...(line.sp ? { sp: line.sp } : {}), ...(line.t ? { t: line.t } : {}), ...(ss ? { s: ss.map((x) => ({ en: x.en, ...(x.t ? { t: x.t } : {}), ...(x.v ? { v: 1 } : {}) })) } : {}) };
}
// 열쇠의 원문: 숙제 사진이 있으면 그 글, 없으면 지금 대본. 없는 자리면 null
export function keyText(key, qs, snap) {
  const m = /^(\d+)-(\d+)(?:-(\d+))?$/.exec(key);
  if (!m) return null;
  const sn = snap && snap[`${m[1]}-${m[2]}`];
  if (sn) return m[3] === undefined ? sn.en : sn.s && sn.s[+m[3]] ? sn.s[+m[3]].en : null;
  const l = qs && qs[+m[1]] && qs[+m[1]].script && qs[+m[1]].script[+m[2]];
  if (!l) return null;
  if (m[3] === undefined) return l.en;
  const ss = sentsOf(l);
  return ss && ss[+m[3]] ? ss[+m[3]].en : null;
}
// 맞혔는지: 맞은 기록의 글이 그 원문과 같아야 해요(같은 자리 열쇠라도 글이 바뀌었으면 아니에요).
// 문장은 같은 원문 줄 전체를 '전체 받아쓰기'로 맞힌 예전 기록도 이어받아요(빈칸 채우기는 이어받지 않아요)
export function keyOk(lines, key, qs, snap) {
  const text = keyText(key, qs, snap);
  if (text === null) return false;
  const same = (r, want) => !!(r && r.ok && normText(r.t || '') === normText(want));
  if (same(lines && lines[key], text)) return true;
  const m = /^(\d+)-(\d+)-\d+$/.exec(key);
  if (!m) return false;
  const lk = `${m[1]}-${m[2]}`;
  const lr = lines && lines[lk];
  const whole = keyText(lk, qs, snap);
  return whole !== null && !(lr && lr.c) && same(lr, whole) && normText(whole).includes(normText(text));
}
// 학생이 고른 문장 (고를 수 있는 문장 가운데, 해야 할 수만큼)
export const pickedOf = (u, picks) => [...new Set(((picks || {})[u.q] || []).filter((k) => (u.cand || []).includes(k)))].slice(0, u.need);
export const unitKeys = (u, picks) => (u.m === 'pick' ? pickedOf(u, picks) : u.keys);
// 숙제(hw = { units, snap })로 한 것 / 해야 할 것을 세요. 줄 단위(m 'line')는 예전처럼 모아서 pass(80%)
// 풀이 화면·서버·부모님 보고서가 모두 이 셈을 써요
export function hwCount(hw, lines, picks, qs, pass = 0.8) {
  let done = 0;
  let total = 0;
  const pool = new Set();
  const ok = (k) => keyOk(lines, k, qs, hw && hw.snap);
  for (const u of (hw && hw.units) || []) {
    if (u.m === 'line') {
      u.keys.forEach((k) => pool.add(k));
      continue;
    }
    done += unitKeys(u, picks).filter(ok).length;
    total += u.need;
  }
  if (pool.size) {
    const need = Math.ceil(pool.size * pass - 1e-9);
    done += Math.min(need, [...pool].filter(ok).length);
    total += need;
  }
  return { done, total };
}
// 부모님 보고서: 문항마다 '몇 번을 어떻게 했다'. 대본 원문과 고른 답은 넣지 않아요(지금 공개 범위)
//   [{ no 문항 번호, m 'k'|'pick', need 해야 할 문장, done 맞힌 문장, cz 그 가운데 빈칸 채우기로 한 것, plays 다시 들은 횟수, fixes 고쳐 쓴 횟수 }]
//   줄 숙제(m 'line')는 하나로 모아 { nos, m 'line', need, done, lines }
export function hwReport(hw, lines, picks, pass = 0.8) {
  if (!hw || !Array.isArray(hw.units) || !hw.units.length) return null;
  const ok = (k) => keyOk(lines, k, null, hw.snap);
  const out = [];
  const pool = [];
  for (const u of hw.units) {
    if (u.m === 'line') {
      pool.push(u);
      continue;
    }
    const keys = unitKeys(u, picks);
    const recs = keys.map((k) => (lines && lines[k]) || {});
    const done = keys.filter(ok);
    out.push({ no: u.no || u.q + 1, m: u.m, need: u.need, done: done.length, cz: done.filter((k) => lines[k] && lines[k].c).length, plays: recs.reduce((t, r) => t + (r.p || 0), 0), fixes: recs.reduce((t, r) => t + Math.max(0, (r.n || 0) - 1), 0) });
  }
  if (pool.length) {
    const keys = [...new Set(pool.flatMap((u) => u.keys))];
    const need = Math.ceil(keys.length * pass - 1e-9);
    out.push({ nos: pool.map((u) => u.no || u.q + 1), m: 'line', need, done: Math.min(need, keys.filter(ok).length), lines: keys.length });
  }
  return out;
}
