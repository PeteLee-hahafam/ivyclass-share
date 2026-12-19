// 아이비 보카 자료 칸 (11/25 원장님: 자료를 '무슨 자료냐'로 나눠 넣고, 클래스카드 옛 자료는 쌓아 두지 말고 따로)
// 자료를 넣을 때 먼저 칸을 고르고, 칸마다 필요한 것(학년, 출판사, 단원 …)만 물어요. 세트에는 shelf 와 meta 를 남겨요.
// 칸은 세트 하나의 성격이에요. 학생 기억 기록은 지금처럼 단어·문장마다 이어져요.
import { isV2 } from './ivybook.js';
import { sentKey, keyOf } from './core.js';

// ask: 넣을 때 묻는 칸 (meta 의 열쇠), track: 'w' 단어, 's' 문장, 'ws' 둘 다
export const SHELVES = [
  { id: 'ivy', name: '아이비 보카 2.0', track: 'w', desc: '학원 단어장 (권·Day)', how: 'book' },
  { id: 'tbw', name: '교과서 단어', track: 'w', desc: '학년·출판사·과', ask: ['grade', 'pub', 'unit'] },
  { id: 'tbs', name: '교과서 본문 풀이', track: 's', desc: '본문·대화문 문장과 해석', ask: ['grade', 'pub', 'unit', 'part'] },
  { id: 'school', name: '학교 시험 문장', track: 'ws', desc: '교과서·외부지문, 시험 범위', ask: ['school', 'grade', 'exam'] },
  { id: 'mock', name: '모의고사 단어', track: 'w', desc: '기출 은행에서 번호 고르기', how: 'mock' },
  { id: 'syn', name: '구문책 문장', track: 's', desc: '권·단원', ask: ['book', 'unit'] },
  { id: 'wr', name: '영작 교재 문장', track: 's', desc: '권·단원', ask: ['book', 'unit'] },
  { id: 'etc', name: '기타', track: 'ws', desc: '부교재, 수업 자료 등', ask: ['what'] },
];
export const SHELF = Object.fromEntries(SHELVES.map((s) => [s.id, s]));
// 넣는 화면에는 없지만 목록에서 거르는 칸: 클래스카드에서 옮긴 옛 자료
export const CC_SHELF = { id: 'cc', name: '클래스카드 옛 자료', track: 'ws' };

export const ASK = {
  grade: { label: '학년', ph: '예: 중2' },
  pub: { label: '출판사(저자)', ph: '예: 동아(윤정미)' },
  unit: { label: '단원', ph: '예: 5과, Unit 3, Day 2' },
  part: { label: '종류', ph: '예: 본문, 대화문, 읽기' },
  school: { label: '학교', ph: '예: 송산중' },
  exam: { label: '시험 범위', ph: '예: 2학기 기말' },
  book: { label: '책', ph: '예: 아이비 구문 1' },
  what: { label: '자료 이름', ph: '예: 리딩 부교재 3강' },
};

// 세트가 어느 칸인지: 넣을 때 정한 칸 → 없으면 출처로 짐작
export function shelfOf(set) {
  if (!set) return 'etc';
  if (set.shelf && (SHELF[set.shelf] || set.shelf === 'cc')) return set.shelf;
  if (set.kind === 'cc') return isV2(set.id) ? 'ivy' : 'cc';
  if (set.kind === 'mock') return 'mock';
  return 'etc';
}
export const shelfName = (id) => (SHELF[id] || (id === 'cc' ? CC_SHELF : SHELF.etc)).name;

// 넣는 자료의 기본 이름: 칸 이름 대신 적은 것들로 (예: '중2 동아(윤정미) 5과 본문')
export function metaName(shelf, meta, noun) {
  const sh = SHELF[shelf] || SHELF.etc;
  const parts = (sh.ask || []).map((k) => String((meta || {})[k] || '').trim()).filter(Boolean);
  return parts.length ? `${parts.join(' ')}${noun ? ` ${noun}` : ''}` : `${sh.name}${noun && sh.track === 'ws' ? ` ${noun}` : ''}`;
}
export const metaLine = (set) => {
  const m = set && set.meta;
  if (!m) return '';
  return Object.keys(ASK).map((k) => m[k]).filter(Boolean).join(' · ');
};

// 문장 줄 읽기: '영어<탭>해석' 한 줄, 또는 영어 줄 바로 아래에 해석 줄 (교과서 본문을 복사해 오면 이렇게 와요)
// 같은 문장이 또 나오면: 앞의 해석이 비었으면 뒤의 해석으로 채우고, 둘이 다르면 alt 로 남겨 선생님이 고르게 해요 (GPT PR623)
// 해석 줄이 두 줄로 이어지면(복사하다 줄이 접힌 것) 한 해석으로 이어 붙여요
export const putKo = (it, ko) => {
  if (!ko) return;
  if (!it.ko) it.ko = ko;
  else if (it.ko !== ko && !(it.alt || []).includes(ko)) it.alt = [...(it.alt || []), ko];
};
export function parseSentLines(text) {
  const out = [];
  out.skipped = [];
  const seen = new Map();
  let last = null;
  let dup = false;
  const lines = String(text || '').split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n];
    const line = raw.trim().replace(/^\d{1,3}[.)]\s+/, '');
    if (!line) { last = null; continue; }
    let en = '', ko = '';
    if (line.includes('\t')) { const [a, ...b] = line.split('\t'); en = a.trim(); ko = b.join(' ').trim(); }
    else if (/[가-힣]/.test(line) && !/[A-Za-z]{3,}.*[A-Za-z]{3,}.*[A-Za-z]{3,}/.test(line.replace(/[가-힣].*$/, ''))) {
      if (!last) { out.skipped.push({ n: n + 1, line: raw.trim() }); continue; }
      if (!last.ko || dup) putKo(last, line);
      else last.ko = `${last.ko} ${line}`;
      continue;
    } else en = line;
    if (!/[A-Za-z]/.test(en)) { out.skipped.push({ n: n + 1, line: raw.trim() }); continue; }
    const k = sentKey(en);
    if (seen.has(k)) { last = seen.get(k); dup = true; putKo(last, ko); continue; }
    last = { en, ko };
    dup = false;
    seen.set(k, last);
    out.push(last);
  }
  return out;
}

// 단어 줄 읽기. 탭으로 나뉜 줄(엑셀에서 칸을 정해 온 줄, 엑셀 복사)은 첫 칸을 그대로 단어로 써요
// (don’t, look after sb/sth, B2B 처럼 기호·숫자가 든 단어도, GPT PR623 7161953929). 읽지 못한 줄은 skipped 에 줄 번호와 함께 남겨요
export function parseLines(text) {
  const out = [];
  const seen = new Map();
  out.skipped = [];
  String(text || '').split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    if (!line) return;
    let en = '', ko = '';
    const m = line.match(/^([A-Za-z][A-Za-z0-9'’./()~ -]*?)\s*(?:,|:|\s-\s|\s{2,}|\s(?=[^A-Za-z0-9'’./()~ -]))\s*(.*)$/);
    if (raw.includes('\t')) { const [a, ...b] = raw.split('\t'); en = a.trim(); ko = b.join(' ').trim(); }
    else if (/^[A-Za-z][A-Za-z0-9'’./()~ -]*$/.test(line)) en = line;
    else if (m) { en = m[1].trim(); ko = m[2].trim(); }
    if (!en || !/[A-Za-z]/.test(en)) { out.skipped.push({ n: n + 1, line }); return; }
    const k = keyOf(en);
    if (!k) { out.skipped.push({ n: n + 1, line }); return; }
    if (seen.has(k)) { putKo(seen.get(k), ko); return; }   // 같은 단어: 빈 뜻은 채우고 다른 뜻은 고르게 (GPT PR623)
    const it = { en, ko, pos: '' };
    seen.set(k, it);
    out.push(it);
  });
  return out;
}
