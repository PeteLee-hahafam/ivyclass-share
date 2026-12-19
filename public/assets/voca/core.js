// 단어와 문장 암기 계산 (화면 없는 순수 코드)
// 체험판과 아이비클래스가 같은 파일을 써요. 결합할 때 이 파일은 그대로 옮겨요.
//
// 기억 모델: 카드(단어 하나, 문장 하나)마다 s(안정도, 일) 하나. s일이 지나면 기억할 확률이 90%로 떨어져요.
//   기억할 확률 R(t) = 1 / (1 + t / (9s))      (t = 마지막으로 꺼낸 뒤 지난 날)
//   맞히면 s가 커지고(덜 기억날 때 맞힐수록 더 많이), 틀리면 s가 0.35배(많아야 5)로 줄고 다음 날 다시 나와요(d).
//   다음 복습 = 마지막 날 + round(s) (적어도 1일 뒤), 틀린 뒤에는 d(다음 날)
// 단어 방식 (반 설정)
//   의미만:   뜻 고르기 → 영어 고르기 → 듣고 뜻 고르기
//   스펠링만: 글자 맞추기 → 우리말 보고 쓰기(첫 글자) → 힌트 없이 쓰기 → 듣고 쓰기
//   섞어서:   뜻 고르기 → 우리말 보고 쓰기 → 힌트 없이 쓰기와 듣고 뜻 고르기 번갈아 → 듣고 쓰기
// 문장 방식 (반 설정)
//   해석:   해석 고르기 → 덩어리 뜻 잇기 → 듣고 해석 고르기
//   영작:   덩어리 배열 → 단어 배열 → 직접 쓰기
//   섞어서: 해석 고르기 → 덩어리 배열 → 덩어리 뜻 잇기와 단어 배열 번갈아 → 듣고 해석 고르기와 직접 쓰기 번갈아
// 기억 단계: 새로(s=0), 익히는 중(s<7), 기억함(7<=s<21), 오래 기억(s>=21)
// 기록(hist) 한 칸: [날, 1 맞음 | 0 틀림, 문제 종류, 'q' 퀴즈에서]   시험은 문제 종류가 't'

// 교재를 만들며 바로잡은 표제어와 뜻(bookfix.js)은 로그인한 사람에게만 열려요 (12/20 형님 "로그인으로 막아", 서버 src/share.js PROTECT).
// 이 파일은 로그인 화면이 미리 읽어서 여기서 가져오지 않고, 세트를 읽는 cclib.js 가 받아서 넣어 줘요 (useBookFix)
let BOOK_FIX = {};
export function useBookFix(v) {
  BOOK_FIX = v && typeof v === 'object' ? v : {};
}
export const STAGES = ['새로', '익히는 중', '기억함', '오래 기억'];
export const KIND_LABEL = {
  c: '뜻 고르기', r: '영어 고르기', lc: '듣고 뜻 고르기', k: '글자 맞추기', s: '우리말 보고 쓰기', sx: '힌트 없이 쓰기', l: '듣고 쓰기', b: '기출 문장 빈칸', rb: '책 떠올리기 빈칸', mq: '책 선택형',
  tc: '해석 고르기', tm: '덩어리 뜻 잇기', tl: '듣고 해석 고르기', wc: '덩어리 배열', ww: '단어 배열', wt: '직접 쓰기',
  w: '영어 쓰기', t: '시험',
};
export const WORD_MODES = [['mix', '섞어서'], ['mean', '의미만'], ['spell', '스펠링만']];
export const SENT_MODES = [['mix', '섞어서'], ['read', '해석'], ['write', '영작']];
export const MODE_STEPS = {
  mean: '뜻 고르기, 영어 고르기, 듣고 뜻 고르기 차례로 어려워져요. 철자는 묻지 않아요.',
  spell: '글자 맞추기, 우리말 보고 쓰기, 힌트 없이 쓰기, 듣고 쓰기 차례로 어려워져요.',
  mix: '뜻 고르기로 시작해서 우리말 보고 쓰기, 힌트 없이 쓰기, 듣고 쓰기까지 가요. 뜻과 철자를 같이 익혀요.',
  read: '해석 고르기, 덩어리 뜻 잇기, 듣고 해석 고르기 차례로 어려워져요.',
  write: '덩어리 배열, 단어 배열, 직접 쓰기 차례로 어려워져요.',
  smix: '해석 고르기로 시작해서 덩어리 배열, 단어 배열, 직접 쓰기까지 가요. 해석과 영작을 번갈아 물어요.',
};
const CHOICE = ['c', 'r', 'lc', 'tc', 'tl', 'mq'];
export const isChoice = (t) => CHOICE.includes(t);

export const keyOf = (en) => String(en || '').trim().toLowerCase();

// ------------------------------------------------------------ 작은 도구
// 책 선택형(4·5부) 원문에서 표시한 말(marks)을 앞에서부터 차례로 찾아 굵게 할 곳을 나눠요.
// 학생 화면, 선생님 미리 보기, 인쇄 창 목록이 같은 방법을 써요 (GPT #1125)
export function markSegs(stem, marks) {
  const s = String(stem || '');
  const out = [];
  let at = 0;
  for (const m of marks || []) {
    const i = m ? s.indexOf(m, at) : -1;
    if (i < 0) continue;
    if (i > at) out.push({ t: s.slice(at, i), b: false });
    out.push({ t: m, b: true });
    at = i + m.length;
  }
  if (at < s.length) out.push({ t: s.slice(at), b: false });
  return out;
}

export function hash(s) {
  let h = 2166136261;
  s = String(s);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, r) {
  const a = arr.slice();
  for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); const t = a[k]; a[k] = a[j]; a[j] = t; }
  return a;
}
// 섞되 원래 차례 그대로는 나오지 않게
function derange(n, r) {
  let a = [];
  for (let g = 0; g < 12; g++) {
    a = shuffle([...Array(n).keys()], r);
    if (n < 2 || a.some((v, i) => v !== i)) break;
  }
  return a;
}
// 단어 채점용: 소문자, 따옴표 통일, 글자와 공백만
export function norm(s) {
  return String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z' -]/g, '').replace(/\s+/g, ' ').trim();
}
// 문장 채점용: 문장부호와 줄표는 띄어쓰기로 봐요
export function normS(s) {
  return String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim();
}
function table(a, b, eq = (x, y) => x === y) {
  const d = [];
  for (let i = 0; i <= a.length; i++) {
    const row = [];
    for (let j = 0; j <= b.length; j++) row.push(i === 0 ? j : j === 0 ? i : 0);
    d.push(row);
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (eq(a[i - 1], b[j - 1]) ? 0 : 1));
  }
  return d;
}
export function lev(a, b) {
  return table(a, b)[a.length][b.length];
}
// 내 답과 정답을 맞춰서 다른 칸을 표시해요 (글자 단위 또는 낱말 단위)
export function diff(a, b, eq = (x, y) => x === y) {
  const sa = typeof a === 'string' ? a.split('') : a;
  const sb = typeof b === 'string' ? b.split('') : b;
  const d = table(sa, sb, eq);
  const ua = sa.map((c) => ({ c, bad: false }));
  const tb = sb.map((c) => ({ c, bad: false }));
  let i = sa.length, j = sb.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (eq(sa[i - 1], sb[j - 1]) ? 0 : 1)) {
      if (!eq(sa[i - 1], sb[j - 1])) { ua[i - 1].bad = true; tb[j - 1].bad = true; }
      i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { ua[i - 1].bad = true; i--; }
    else { tb[j - 1].bad = true; j--; }
  }
  return { a: ua, b: tb };
}

// ------------------------------------------------------------ 단어 모으기 (같은 단어는 하나로, 문장만 늘어나요)
export function findAt(sen, form) {
  if (!sen || !form) return -1;
  const esc = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(^|[^A-Za-z])(' + esc + ')(?![A-Za-z])', 'i').exec(sen);
  return m ? m.index + m[1].length : -1;
}

// 판을 들고 오는 책 세트의 책 이름: 증보 편 tp-{권}-uNN 은 그 권, 그 밖(숙어 단어책)은 idiom
const srcBook = (id) => { const m = /^tp-([a-z][a-z0-9]*)-u\d{2}$/.exec(String(id || '')); return m ? m[1] : 'idiom'; };
export function buildIndex(sets) {
  const map = new Map();
  const order = [];
  for (const set of sets) {
    for (const w of set.words || []) {
      const k = w.k || keyOf(w.en); // 고친 단어는 처음 열쇠를 그대로 써요 (학생 기록이 이어지게)
      if (!k) continue;
      let x = map.get(k);
      if (!x) {
        x = { key: k, en: w.en, pos: w.pos || '', ko: w.ko || '', kl: w.kl || w.ko || '', f: w.f || 0, syn: [], ant: [], sens: [], from: [] };
        map.set(k, x);
        order.push(k);
      }
      if (!x.ko && w.ko) { x.ko = w.ko; x.kl = w.kl || w.ko; }
      if (w.ctx) x.ctx = true;
      if (w.mq && !x.mq) x.mq = w.mq;   // 책 선택형 문항 (동의어와 반의어 4·5부)
      // 책 떠올리기 문항 (빈칸 문장과 권말 정답). 같은 카드가 여러 단원 세트에 있으면 (앞 단원 복습) 단원·번호로 모아요
      if (Array.isArray(w.rec) && w.rec.length) {
        const have = new Set((x.rec || []).map((r) => r.u + ':' + r.q));
        x.rec = [...(x.rec || []), ...w.rec.filter((r) => !have.has(r.u + ':' + r.q))];
      }   // 문맥으로 뜻이 정해지는 카드 (동의어와 반의어 2부): 뜻 고르기에 책 예문을 같이 보여요
      // 책의 어원 분해 (VETERAN 1, cclib withBookExamples)
      if (w.ety && !x.ety) { x.ety = w.ety; x.etyNote = w.etyNote || ''; x.etyAdd = w.etyAdd || []; x.etyRoot = w.etyRoot || ''; }
      // 판(sha)을 들고 온 책 세트(숙어, 증보 편)의 낱말은 어느 책 몇 판에서 왔는지 적어 둬요. 시험에는 뽑힌 낱말의 책과 판만 남겨요 (makeTest, GPT VM-1202-03)
      if (set.idiomSha && !x.sha) { x.sha = set.idiomSha; x.bk = srcBook(set.id); }
      x.f = Math.max(x.f, w.f || 0);
      for (const s of w.syn || []) if (!x.syn.includes(s)) x.syn.push(s);
      for (const s of w.ant || []) if (!x.ant.includes(s)) x.ant.push(s);
      if (w.sen && !x.sens.some((s) => s.sen === w.sen)) {
        // blank:false (숙어 단어책, 11/24): 예문에 표현이 떨어져 들어 있거나 모양이 바뀌어 빈칸을 낼 수 없는 예문이에요. 빈칸 자리를 두지 않아요.
        x.sens.push({ sen: w.sen, src: w.src || '', tr: w.tr || '', form: w.form || w.en, at: w.blank === false ? -1 : findAt(w.sen, w.form || w.en) });
      }
      // 같은 카드의 다른 예문 (동의어와 반의어 2부 덮고 떠올리기의 새 문맥, 12/12). 책 문장 다음 차례로 더해요
      for (const m of w.more || []) {
        if (m && m.sen && !x.sens.some((s) => s.sen === m.sen)) x.sens.push({ sen: m.sen, src: '', tr: m.tr || '', form: m.form || w.en, at: findAt(m.sen, m.form || w.en) });
      }
      if (!x.from.some((f) => f.id === set.id)) x.from.push({ id: set.id, name: set.name, kind: set.kind });
    }
  }
  // 책(아이비 보카마스터)에 실린 낱말은 책의 뜻과 철자를 보여요 (11/22). 다른 단어장이 먼저 들어 있던 반에서는
  // 같은 낱말이 그 단어장의 뜻으로 나와 책과 달랐어요. 열쇠와 차례는 그대로라 학생 기록과 공부 차례는 바뀌지 않아요.
  const seen = new Set();
  for (const set of sets) {
    const b = bookDay(bookNameOf(set));
    if (!b || !bookCode(b.book)) continue;
    for (const w of set.words || []) {
      const k = w.k || keyOf(w.en);
      const x = k && map.get(k);
      if (!x || seen.has(k) || !w.ko) continue;
      seen.add(k);
      x.en = w.en; x.pos = w.pos || x.pos; x.ko = w.ko; x.kl = w.kl || w.ko;
    }
  }
  // 숙어 단어책 세트(voca/idiom.js)는 학생 자료 판(sha)을 들고 와요. 시험을 낼 때 그 판을 시험에 남겨요 (makeTest)
  const idm = sets.find((x) => x && x.idiomSha);
  return idm ? { map, order, idiomSha: idm.idiomSha } : { map, order };
}

// ------------------------------------------------------------ 문장 모으기
export const sentKey = (en) => 'x' + hash(normS(en)).toString(36);
// 배열 문제에 쓸 낱말 (줄표 뒤에 붙은 낱말은 떼어요)
export function splitWords(en) {
  return String(en || '').replace(/([―—])(?=\S)/g, '$1 ').split(/\s+/).filter(Boolean);
}
// 덩어리가 없는 문장은 쉼표에서 끊고 다섯 낱말 안쪽으로 나눠요
export function autoChunks(en) {
  const parts = [];
  let cur = [];
  for (const w of splitWords(en)) {
    cur.push(w);
    if (/[,;:]$/.test(w)) { parts.push(cur); cur = []; }
  }
  if (cur.length) parts.push(cur);
  const out = [];
  for (const p of parts) {
    for (let i = 0; i < p.length; i += 5) {
      const seg = p.slice(i, i + 5);
      if (seg.length === 1 && out.length && i > 0) out[out.length - 1] += ' ' + seg[0];
      else out.push(seg.join(' '));
    }
  }
  return out;
}
export function buildSentIndex(sets) {
  const map = new Map();
  const order = [];
  for (const set of sets) {
    for (const s of set.sents || []) {
      const en = String(s.en || '').trim();
      if (!en) continue;
      const key = s.k || sentKey(en); // 고친 문장은 처음 열쇠를 그대로 써요
      let x = map.get(key);
      let chunks = (Array.isArray(s.chunks) ? s.chunks : []).map((c) => (Array.isArray(c) ? { e: String(c[0] || '').trim(), k: String(c[1] || '').trim() } : { e: String((c && c.e) || '').trim(), k: String((c && c.k) || '').trim() })).filter((c) => c.e);
      const given = chunks.length > 0 && normS(chunks.map((c) => c.e).join(' ')) === normS(en);
      if (!given) chunks = autoChunks(en).map((e) => ({ e, k: '' }));
      // 같은 문장이 여러 세트에 있으면 덩어리는 세트 차례와 상관없이 정해요 (11/25 GPT PR616: 선생님과 학생의 세트 차례가 달라요).
      //   0 강의 밖 세트 (그 가운데 먼저 나온 것), 1 덩어리 없는 강의 문장 (어림), 2 덩어리 있는 강의 문장 (세트 번호가 작은 것)
      const rank = set.kind !== 'lecture' ? 0 : given ? 2 : 1;
      if (!x) {
        // 예전 덩어리 (legacy): 이 차례에서 처음 나온 세트의 덩어리, 강의 덩어리는 쓰지 않던 때의 규칙 그대로 (GPT PR616 2차).
        //   사본(ch)이 없는 진행 중 공부(ses.q)는 그 학생에게 전에 보이던 조각으로 보이고 채점해요. 지금 덩어리와 같으면 null
        const legacy = set.kind === 'lecture' && given ? autoChunks(en).map((e) => ({ e, k: '' })) : null;
        x = { key, en, ko: s.ko || '', chunks, legacy, wrong: (s.wrong || []).filter((w) => w && w !== s.ko), src: s.src || '', tag: s.tag || '', words: splitWords(en), from: [], cr: rank, cs: String(set.id || '') };
        map.set(key, x);
        order.push(key);
      } else if (rank < x.cr || (rank === 2 && x.cr === 2 && String(set.id || '') < x.cs)) {
        if (!x.legacy) x.legacy = x.chunks;
        x.chunks = chunks;
        x.cr = rank;
        x.cs = String(set.id || '');
      }
      if (!x.ko && s.ko) x.ko = s.ko;
      if (!x.from.some((f) => f.id === set.id)) x.from.push({ id: set.id, name: set.name, kind: set.kind });
    }
  }
  return { map, order };
}

// ------------------------------------------------------------ 자료 고침 (저장소 fix/main 문서 하나)
// 선생님이 부탁한 고침을 한 곳에 적어 두고, 세트를 화면에 낼 때 모든 세트에 한꺼번에 적용해요.
// 원래 자료(클래스카드 묶음 파일, 기출, 강의 자료)는 그대로 두고 고침만 위에 얹어요.
//   names    [{from, to}]        세트 제목, 폴더 이름의 글자 바꾸기 규칙 (예: 하이클래스 → 아이비에듀)
//   setNames {세트 번호: 새 제목}  세트 하나만 제목 바꾸기
//   words    {단어 열쇠: {ko, kl}} 그 단어가 든 모든 단어장에
//   sents    {문장 열쇠: {en, ko}} 그 문장이 든 모든 문장, 예문에 (영어를 고쳐도 열쇠는 그대로라 학생 기록이 이어져요)
//   log      [{at, what, n}]     무엇을 바꿨는지 (설정 탭에 보여요)
export function fixText(t, fix) {
  let s = String(t == null ? '' : t);
  for (const r of (fix && fix.names) || []) if (r && r.from) s = s.split(r.from).join(r.to || '');
  return s;
}
export function fixName(set, fix) {
  if (!fix || !set) return set ? set.name : '';
  return (fix.setNames && fix.setNames[set.id]) || fixText(set.name, fix);
}
export function fixSet(set, fix) {
  if (!set) return set;
  // 교재를 만들며 바로잡은 표제어와 뜻을 먼저 얹어요 (그 세트에만). 선생님이 고친 것이 그 위에 와요.
  const bf = set.words && BOOK_FIX[set.id];
  if (bf) {
    let any = false;
    // 한 세트에 철자가 같은 표제어가 둘이면 (눕다 lie, 거짓말하다 lie) 둘째부터는 '철자|2' 로 적은 것만 얹어요.
    const seen = new Map();
    const nw = set.words.map((w) => {
      const k = w.k || keyOf(w.en);
      const n = (seen.get(k) || 0) + 1;
      seen.set(k, n);
      const p = n === 1 || !Object.hasOwn(bf, `${k}|2`) ? bf[k] : bf[`${k}|${n}`];
      if (!p) return w;
      any = true;
      return { ...w, ...p, k };
    });
    if (any) set = { ...set, words: nw };
  }
  if (!fix) return set;
  const name = fixName(set, fix);
  const note = set.note ? fixText(set.note, fix) : set.note;
  const g = set.g ? fixText(set.g, fix) : set.g;
  let { words, sents } = set;
  let changed = name !== set.name || note !== set.note || g !== set.g;
  if (words && fix.words) {
    let any = false;
    const nw = words.map((w) => { const k = w.k || keyOf(w.en); const p = fix.words[k]; if (!p) return w; any = true; return { ...w, ...p, k }; });
    if (any) { words = nw; changed = true; }
  }
  if (words && fix.sents) {
    // 단어장 예문의 영어, 해석도 같이 (예문 세트를 만들 때 고친 문장이 들어가게)
    let any = false;
    const nw = words.map((w) => { if (!w.sen) return w; const p = fix.sents[sentKey(w.sen)]; if (!p) return w; any = true; return { ...w, sen: p.en || w.sen, tr: p.ko || w.tr, sk: sentKey(w.sen) }; });
    if (any) { words = nw; changed = true; }
  }
  if (sents && fix.sents) {
    let any = false;
    const ns = sents.map((x) => { const k = x.k || sentKey(x.en); const p = fix.sents[k]; if (!p) return x; any = true; return { ...x, ...p, k }; });
    if (any) { sents = ns; changed = true; }
  }
  // 선생님이 제목을 바꾼 세트 (setNames)는 idName 에 원래 이름(글자 고침만 얹은 것)을 따로 둬요. 책, Day, QR 은 idName 으로만 찾아요 (11/22 GPT 검토 PR505)
  const renamed = !!(fix.setNames && fix.setNames[set.id]);
  return changed ? { ...set, name, note, g, words, sents, ...(name !== set.name ? { orig: set.orig || set.name } : {}), ...(renamed ? { renamed: true, idName: fixText(set.orig || set.name, fix) } : {}) } : set;
}
// 책 이름을 찾을 때 쓰는 이름: 선생님이 제목을 바꿨어도 원래 이름 (11/22 원장님 '세트 자체 이름 바꾸기')
export const bookNameOf = (s) => (s ? s.idName || s.orig || s.name : '');
// 책과 Day 를 알아보는 이름들: 바꾼 제목은 넣지 않아요. 다른 책 Day 처럼 이름을 바꿔도 그 책 QR 에 걸리지 않게 (11/22 GPT 검토 PR505)
export const bookIdNames = (s, orig) => (s ? (s.renamed ? [s.idName, orig] : [s.name, s.orig, orig]).filter(Boolean) : []);

// ------------------------------------------------------------ 단어장 예문을 문장 세트로
// 단어 밑에 예문을 두면 학생도 선생님도 잘 안 읽어요. 예문은 문장에 따로 넣어 해석, 영작으로 익혀요.
// 단어장 'X'의 예문 세트 번호는 'X~ex'예요 (저장하지 않고 단어장에서 그때그때 만들어요)
export const EX = '~ex';
export const isExId = (id) => String(id || '').endsWith(EX);
export const exBase = (id) => (isExId(id) ? String(id).slice(0, -EX.length) : id);
export function exampleSet(set) {
  const sents = [];
  const seen = new Set();
  for (const w of (set && set.words) || []) {
    const en = String(w.sen || '').trim();
    const ko = String(w.tr || '').trim();
    if (!en || !ko || !/[A-Za-z]/.test(en) || !/[가-힣]/.test(ko)) continue;
    const k = normS(en);
    if (seen.has(k)) continue;
    seen.add(k);
    sents.push(w.sk ? { en, ko, chunks: [], wrong: [], src: w.src || '', tag: '', k: w.sk } : { en, ko, chunks: [], wrong: [], src: w.src || '', tag: '' });
  }
  return { id: set.id + EX, track: 's', kind: set.kind, ex: set.id, name: `${set.name} 예문`, note: `단어장 '${set.name}'에 붙어 있던 예문`, g: set.g, u: set.u, sents };
}

// ------------------------------------------------------------ 기억 계산
export function ret(c, day) {
  if (!c || !c.s) return 0;
  return 1 / (1 + Math.max(0, day - c.last) / (9 * c.s));
}
export function dueOf(c) {
  if (!c || !c.s) return Infinity;
  return c.d != null ? c.d : c.last + Math.max(1, Math.round(c.s));
}
// 틀렸을 때: 안정도를 줄이고 다음 날 다시 (예전에 잘 알던 것은 다시 익히는 속도가 빨라서 조금 남겨 둬요)
export function lapse(c0, day) {
  return { s: Math.max(0.4, Math.min(5, (c0 && c0.s ? c0.s : 1) * 0.35)), last: day, d: day + 1 };
}
export function stageOf(c) {
  return !c || !c.s ? 0 : c.s < 7 ? 1 : c.s < 21 ? 2 : 3;
}
const BASE = { c: 1.5, r: 1.7, lc: 2.0, k: 1.5, s: 2.0, sx: 2.4, l: 2.4, b: 2.4, rb: 2.4, mq: 2.0, tc: 1.5, tm: 2.0, tl: 2.2, wc: 1.6, ww: 2.0, wt: 2.6 };
export function grow(s, R, k) {
  return Math.max(1, s) * (BASE[k] || 1.5) * (1 + 1.2 * (1 - R));
}

// 이미 채점된 답 한 개를 카드에 반영해요. 날짜와 문제 종류만 같으면 화면 없이도 같은 기억 상태가 나와요.
export function recordReview(prev, { day, ok, kind, mode = 'study' }) {
  if (mode === 'test' && ok && !prev) return prev;
  const base = prev || { s: 0, last: day, hist: [] };
  const card = { ...base, hist: (base.hist || []).slice() };
  if (mode === 'test') {
    // 시험 정답은 기록만 남기고, 오답은 다음 날 다시 봐요.
    if (!ok) Object.assign(card, lapse(base, day), { first: base.first ?? day });
  } else if (mode === 'quiz') {
    // 퀴즈에서 맞혀도 복습할 때가 된 카드만 간격이 늘어요.
    if (!ok) {
      Object.assign(card, lapse(base, day));
      if (!base.s) card.first = day;
    } else if (base.s && dueOf(base) <= day) {
      card.s = grow(base.s, ret(base, day), kind);
      card.last = day;
      delete card.d;
    }
  } else if (!(ok && base.s && dueOf(base) > day)) {
    // 이어서 하는 오늘 공부 중에 이미 복습한 카드는 정답만 남겨요 (#767).
    if (!base.s) card.s = ok ? 1 : 0.4;
    else if (ok) card.s = grow(base.s, ret(base, day), kind);
    else Object.assign(card, lapse(base, day));
    if (ok) delete card.d;
    if (!base.s) card.first = day;
    card.last = day;
  }
  const entry = [day, ok ? 1 : 0, mode === 'test' ? 't' : kind];
  if (mode === 'quiz') entry.push('q');
  card.hist.push(entry);
  if (card.hist.length > 40) card.hist = card.hist.slice(-40);
  return card;
}

export function hasBlank(w) {
  return !!(w && w.sens.some((s) => s.at >= 0));
}
// 단어 문제 종류 (c 카드, w 단어, mode 반 설정)
export function kindFor(c, w, mode = 'mix') {
  if (w && w.mq) return 'mq';   // 책 선택형은 언제나 책 문항 그대로
  const t = kindFor0(c, mode);
  // 문맥 카드(동의어와 반의어 2부)는 듣고 뜻 고르기 대신 책 예문을 보여 주는 뜻 고르기로 (GPT #1120)
  if (w && w.ctx && t === 'lc') return 'c';
  // 책 떠올리기 문항이 있는 카드는 철자 쓰기를 책의 빈칸 문장(rb)으로 내요 (GPT #1120)
  if (w && Array.isArray(w.rec) && w.rec.length && (t === 's' || t === 'sx' || t === 'k')) return 'rb';
  return t;
}
function kindFor0(c, mode) {
  const s = c ? c.s : 0;
  const n = c && c.hist ? c.hist.length : 0;
  if (mode === 'mean') return s < 1 ? 'c' : s < 3 ? 'r' : 'lc';
  if (mode === 'spell') return s < 1 ? 'k' : s < 3 ? 's' : s < 7 ? 'sx' : 'l';
  return s < 1 ? 'c' : s < 3 ? 's' : s < 7 ? (n % 2 ? 'lc' : 'sx') : 'l';
}
// 문장 문제 종류 (덩어리가 셋보다 적은 짧은 문장은 낱말로 물어요)
export function skindFor(c, x, mode = 'mix') {
  const s = c ? c.s : 0;
  const n = c && c.hist ? c.hist.length : 0;
  const many = !!x && x.chunks.length >= 3;
  const tm = many && x.chunks.every((ch) => ch.k) ? 'tm' : 'tc';
  const wc = many ? 'wc' : 'ww';
  if (mode === 'read') return s < 1 ? 'tc' : s < 7 ? tm : 'tl';
  if (mode === 'write') return s < 1 ? wc : s < 4 ? 'ww' : 'wt';
  return s < 1 ? 'tc' : s < 3 ? wc : s < 7 ? (n % 2 ? tm : 'ww') : (n % 2 ? 'tl' : 'wt');
}
// 틀린 문제를 그 자리에서 다시 낼 때는 한 단계 쉽게 (일정에는 영향 없어요)
const EASIER = { l: 's', sx: 's', lc: 'c', tl: 'tc', wt: 'ww' };

// ------------------------------------------------------------ 보기와 조각 만들기
// 같은 품사부터 보면서 화면에 같은 말이 두 번 나오지 않게 해요.
function wordChoices(words, field, answer) {
  const seen = new Set([keyOf(answer)]);
  const picked = [];
  for (const word of words) {
    const label = keyOf(word[field]);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    picked.push(word);
    if (picked.length === 3) break;
  }
  return picked;
}
export function choiceOpts(index, key, seed) {
  const w = index.map.get(key);
  const r = rnd(hash(key) ^ seed);
  // 철자가 같은 다른 카드(다의어의 다른 뜻)의 뜻과, 그 뜻과 글이 같은 다른 낱말의 뜻은 보기에서 빼요.
  // 영어만 보고는 그 뜻도 맞는 답이라서요 (GPT VM-1202-03: present 를 묻는데 current 의 '현재의'가 보기로 나오던 것)
  const { koOf } = homo(index);
  // 유의어 짝의 뜻과 글이 같은 보기도 빼요 (assist 를 묻는데 짝 help 의 '돕다'와 같은 aid 의 '돕다')
  const alsoRight = new Set([...(koOf.get(keyOf(w.en)) || []), ...(w.syn || []).flatMap((s) => [...(koOf.get(keyOf(s)) || [])])]);
  const all = [...index.map.values()].filter((x) => x.key !== key && x.ko && x.ko !== w.ko && !alsoRight.has(x.ko) && !synOf(w, x));
  const same = shuffle(all.filter((x) => x.pos === w.pos), r);
  const other = shuffle(all.filter((x) => x.pos !== w.pos), r);
  const pick = wordChoices(same.concat(other), 'ko', w.ko).map((x) => ({ t: x.ko, ok: false }));
  return shuffle(pick.concat([{ t: w.ko, ok: true }]), r);
}
// 유의어 짝은 서로의 보기에 넣지 않아요 (뜻이 겹쳐서 둘 다 맞는 답이 돼요. 동의어와 반의어 책의 유의어 짝, GPT VM-1202-03 #783)
const synOf = (w, x) => (w.syn || []).some((s) => keyOf(s) === keyOf(x.en)) || (x.syn || []).some((s) => keyOf(s) === keyOf(w.en));
// 철자별 뜻 모음 (다의어처럼 철자가 같은 카드가 여럿일 때 보기를 거르려고). 같은 찾아보기에서는 한 번만 만들어요
const homoCache = new WeakMap();
function homo(index) {
  let h = homoCache.get(index.map);
  if (!h) {
    const koOf = new Map();
    for (const x of index.map.values()) {
      const e = keyOf(x.en);
      if (!koOf.has(e)) koOf.set(e, new Set());
      if (x.ko) koOf.get(e).add(x.ko);
    }
    h = { koOf, size: index.map.size };
    homoCache.set(index.map, h);
  }
  if (h.size !== index.map.size) { homoCache.delete(index.map); return homo(index); }
  return h;
}
// 영어 고르기 보기 4개 (뜻을 보고 영어를 골라요). 보인 뜻을 가진 다른 철자(다의어의 다른 카드 포함)는 보기에서 빼요
export function enOpts(index, key, seed) {
  const w = index.map.get(key);
  const r = rnd(hash(key) ^ seed ^ 0x5bd1);
  const { koOf } = homo(index);
  const all = [...index.map.values()].filter((x) => x.key !== key && x.ko !== w.ko && !(koOf.get(keyOf(x.en)) || new Set()).has(w.ko) && !synOf(w, x));
  const same = shuffle(all.filter((x) => x.pos === w.pos), r);
  const other = shuffle(all.filter((x) => x.pos !== w.pos), r);
  const pick = wordChoices(same.concat(other), 'en', w.en).map((x) => ({ t: x.en, ok: false }));
  return shuffle(pick.concat([{ t: w.en, ok: true }]), r);
}
// 해석 고르기 보기 4개 (그럴듯하게 틀린 해석을 먼저, 모자라면 같은 지문의 다른 문장 해석)
export function transOpts(sindex, key, seed) {
  const x = sindex.map.get(key);
  const r = rnd(hash(key) ^ seed ^ 0x2c1b);
  const wrong = shuffle(x.wrong, r).slice(0, 2).map((t) => ({ t, ok: false }));
  const others = [...sindex.map.values()].filter((y) => y.key !== key && y.ko && y.ko !== x.ko && !x.wrong.includes(y.ko));
  const near = others.filter((y) => y.from.some((f) => x.from.some((g) => g.id === f.id)));
  const pool = shuffle(near, r).concat(shuffle(others.filter((y) => !near.includes(y)), r));
  const fill = pool.slice(0, 3 - wrong.length).map((y) => ({ t: y.ko, ok: false }));
  return shuffle(wrong.concat(fill, [{ t: x.ko, ok: true }]), r);
}
// 단어 배열에서 긴 문장은 앞이나 뒤 덩어리를 채워 두고 낱말 14개 안쪽만 배열해요 (날마다 앞뒤를 바꿔요)
export function prefill(x, fromEnd = false) {
  const total = x.words.length;
  if (total <= 16) return 0;
  let fix = 0;
  const list = fromEnd ? x.chunks.slice().reverse() : x.chunks;
  for (const ch of list) {
    if (total - fix <= 14) break;
    fix += splitWords(ch.e).length;
  }
  return Math.min(fix, total - 3);
}
// 덩어리 문제(덩어리 배열 wc, 덩어리 뜻 잇기 tm)는 낼 때의 덩어리를 문제에 함께 적어요 (card.ch = [[영어, 뜻], ...]).
// 나중에 같은 문장의 덩어리가 바뀌어도 (강의 덩어리, 11/25 GPT PR616) 이미 낸 문제와 저장된 답의 조각 번호가 그대로 맞아요.
// 예전에 낸 문제(ch 없음)는 지금 문장 모음의 덩어리를 써요.
// mode 'session': 학생의 진행 중 공부(ses.q). 사본이 없으면 그 학생에게 전에 보이던 예전 덩어리(x.legacy)를 써요.
//   시험 문항(선생님이 낸 것)은 선생님 화면의 차례로 만들어서 지금 덩어리(x.chunks)와 같아요
export const chunksOf = (card, x, mode = '') => {
  if (card && Array.isArray(card.ch) && card.ch.length) return card.ch.map((c) => ({ e: String((c && c[0]) || ''), k: String((c && c[1]) || '') }));
  if (!x) return [];
  return mode === 'session' && x.legacy ? x.legacy : x.chunks;
};
export function prep(card, index, seed) {
  const t = card.t;
  const k = card.entry || card.k;
  const x = index.map.get(k);
  if (!x) return card;
  if (t === 'c' || t === 'lc') {
    card.opts = choiceOpts(index, k, seed);
    // 문맥 카드는 낼 때의 책 예문(첫 예문)을 문항에 담아요. 나중에 자료가 바뀌어도 같은 문제로 보여요
    if (t === 'c' && x.ctx && x.sens[0]) card.cx = { sen: x.sens[0].sen, form: x.sens[0].form };
  }
  // 영어 고르기는 발문(뜻)도 낼 때의 글로 남겨요. 나중에 뜻이 바뀌어도 발문과 보기가 같은 판으로 보여요 (GPT VM-1202-03 #783)
  else if (t === 'r') { card.opts = enOpts(index, k, seed); card.q = x.ko; }
  else if (t === 'mq') {
    // 책 선택형: 책의 보기와 차례 그대로 (섞지 않아요). 문항 글을 카드에 담아 다시 열어도, 자료가 바뀌어도 같은 문제예요
    const m = x.mq;
    if (m) { card.mq = { ask: m.ask, stem: m.stem, marks: (m.marks || []).slice(), why: m.why || '', why2: m.why2 || '' }; card.opts = m.opts.map((o, i) => ({ t: o, ok: i === m.ans })); }
  }
  else if (t === 'rb') {
    // 떠올리기 빈칸: 그 카드의 책 문항 가운데 하나. 문항(단원·번호·빈칸 문장·정답·단서)을 카드에 담아 다시 열어도 같은 문제예요
    const rs = x.rec || [];
    const r = rs.length ? rs[Math.abs(hash(card.k) ^ seed) % rs.length] : null;
    if (r) card.rb = { u: r.u, q: r.q, sen: r.sen, ans: r.ans, cue: r.cue, new: !!r.new };
    else card.t = 's';
  }
  else if (t === 'tc' || t === 'tl') card.opts = transOpts(index, card.k, seed);
  else if (t === 'k') { const ls = x.en.replace(/ /g, '').split(''); card.lt = derange(ls.length, rnd(hash(card.k) ^ seed ^ 0x77)).map((i) => ls[i]); }
  else if (t === 'wc') { card.ch = x.chunks.map((c) => [c.e, c.k]); card.tiles = derange(card.ch.length, rnd(hash(card.k) ^ seed ^ 0x4d)); }
  else if (t === 'ww') {
    const end = (seed & 1) === 1;
    const fix = card.noPre ? 0 : prefill(x, end);
    card.pre = end ? 0 : fix;
    card.post = end ? fix : 0;
    card.tiles = derange(x.words.length - fix, rnd(hash(card.k) ^ seed ^ 0x5b)).map((i) => i + card.pre);
  }
  else if (t === 'tm') { card.ch = x.chunks.map((c) => [c.e, c.k]); card.mo = derange(card.ch.length, rnd(hash(card.k) ^ seed ^ 0x21)); }
  return card;
}
// 배열 문제의 답(고른 조각 차례)을 문장으로 이어요
export function assemble(card, x, order, mode = '') {
  if (!x || !Array.isArray(order) || !order.length) return '';
  const toks = card.t === 'wc' ? chunksOf(card, x, mode).map((c) => c.e) : x.words;
  const post = card.post || 0;
  return toks.slice(0, card.pre || 0).concat(order.map((i) => toks[i] || ''), post ? toks.slice(toks.length - post) : []).join(' ');
}

// ------------------------------------------------------------ 오늘 공부 만들기
// 복습할 것(잊을 때가 된 것부터) + 새로 배울 것(하루 정한 만큼). 새로 배운 것은 한 번 보여 주고 두 문제 뒤에 바로 물어봐요.
// 새 단어 고르는 방법 (반 설정 pace): count 하루 dailyNew 개씩, set 단어장 세트(DAY) 하나씩 통째로
export const PACES = [['count', '개수대로'], ['set', '세트(DAY)대로']];
// 세트대로일 때 강의 단어는 세트를 밀어내지 않고 하루 이만큼까지 더해요
export const LEC_EXTRA = 10;

export function planToday({ day, cards, index, dailyNew, pace = 'count' }) {
  const due = [];
  // 책 선택형(4·5부)은 하루 공부(간격 반복)에 넣지 않아요. 보기를 외우게 되니까 퀴즈·시험에서만 풀어요
  const book = (k) => { const x = index.map.get(k); return !!(x && x.mq); };
  for (const k of index.order) {
    if (book(k)) continue;
    const c = cards[k];
    if (c && c.s > 0 && dueOf(c) <= day) due.push(k);
  }
  due.sort((a, b) => ret(cards[a], day) - ret(cards[b], day));
  const capped = due.slice(0, 60);
  const off = index.off || null; // 책을 정한 학생은 다른 책의 단어를 새로 꺼내지 않아요
  if (pace === 'set') {
    // 세트(DAY)대로: 아직 안 배운 단어가 남은 첫 세트를 하루에 통째로 배워요. 복습이 밀려도 줄이지 않아요 (DAY 진도를 지켜요).
    // 단어의 세트는 처음 나온 세트(from[0])예요. 강의 단어는 따로 하루 LEC_EXTRA 개까지 뒤에 더해요
    let set = null;
    const news = [];
    const lec = [];
    for (const k of index.order) {
      if (cards[k] || (off && off.has(k)) || book(k)) continue;
      const x = index.map.get(k);
      const f = (x && x.from && x.from[0]) || { id: '', name: '' };
      if (f.kind === 'lecture') {
        if (lec.length < LEC_EXTRA) lec.push(k);
        continue;
      }
      if (!set) set = { id: f.id, name: f.name };
      if (f.id === set.id) news.push(k);
    }
    return { due: capped, news: [...news, ...lec], backlog: due.length, set };
  }
  // 복습이 많이 밀리면 새로 배울 것을 줄여요 (30개 넘으면 절반, 50개 넘으면 0)
  const nNew = due.length > 50 ? 0 : due.length > 30 ? Math.floor(dailyNew / 2) : dailyNew;
  const news = index.order.filter((k) => !cards[k] && !(off && off.has(k)) && !book(k)).slice(0, nNew);
  return { due: capped, news, backlog: due.length, set: null };
}

const HEAVY = ['l', 'sx', 'lc', 'wt', 'tl', 'ww'];
export function buildSession({ day, cards, index, dailyNew, mode = 'mix', track = 'w', pace = 'count' }) {
  const { due, news } = planToday({ day, cards, index, dailyNew, pace });
  const kf = track === 's' ? skindFor : kindFor;
  const reviews = due.map((k) => ({ k, t: kf(cards[k], index.map.get(k), mode) }));
  // 첫 문제는 가벼운 것으로
  if (reviews.length > 1 && HEAVY.includes(reviews[0].t)) {
    const e = reviews.findIndex((x) => !HEAVY.includes(x.t));
    if (e > 0) reviews.unshift(reviews.splice(e, 1)[0]);
  }
  // 새로 배울 것 흐름: 보기1, 보기2, 확인1, 보기3, 확인2 ... (본 것은 다른 문제를 지나서 물어봐요)
  const seq = [];
  const check = (k) => ({ k, t: kf(null, index.map.get(k), mode), fresh: true });
  news.forEach((k, j) => {
    seq.push({ k, t: 'learn' });
    if (j >= 1) seq.push(check(news[j - 1]));
  });
  if (news.length) seq.push(check(news[news.length - 1]));
  // 복습 하나, 새로 배울 것 하나씩 번갈아
  const q = [];
  for (let i = 0, j = 0; i < reviews.length || j < seq.length;) {
    if (i < reviews.length) q.push(reviews[i++]);
    if (j < seq.length) q.push(seq[j++]);
  }
  q.forEach((c, n) => prep(c, index, day * 1000 + n));
  const before = {};
  for (const c of q) before[c.k] = stageOf(cards[c.k]);
  return { day, track, mode, q, pos: 0, first: 0, again: {}, news: news.length, before, fb: null, picked: -1, fin: false };
}

export function targetOf(card, x) {
  if (!x) return '';
  if (card.t === 'c' || card.t === 'lc' || card.t === 'tc' || card.t === 'tl') return x.ko;
  if (card.t === 'tm') return '';
  if (card.t === 'b') { const s = x.sens && (x.sens[card.si] || x.sens[0]); return s ? s.form : x.en; }
  if (card.t === 'rb') return card.rb && card.rb.ans ? card.rb.ans : x.en;
  if (card.t === 'mq') { const o = (card.opts || []).find((y) => y.ok); return o ? o.t : ''; }
  return x.en;
}

// 문장 낱말 비교 (대소문자, 문장부호는 보지 않아요)
const sameWord = (p, q) => normS(p) === normS(q);
// 답 하나를 채점해요 (기억 상태는 바꾸지 않아요)
export function grade(card, x, val) {
  const t = card.t;
  const target = targetOf(card, x);
  const g = { ok: false, near: false, given: '', target };
  if (isChoice(t)) {
    const o = card.opts && card.opts[val];
    g.ok = !!(o && o.ok);
    g.given = o ? o.t : '';
    return g;
  }
  if (t === 'tm') {
    g.mist = Math.max(0, Number(val) || 0);
    g.ok = g.mist === 0;
    return g;
  }
  if (t === 'wc' || t === 'ww') {
    g.given = assemble(card, x, val, 'session');
    g.ok = !!g.given && normS(g.given) === normS(x.en);
    if (!g.ok && g.given) { const d = diff(splitWords(g.given), x.words, sameWord); g.du = d.a; g.dt = d.b; }
    return g;
  }
  if (t === 'wt') {
    g.given = val == null ? '' : String(val).trim();
    const written = normS(g.given), expected = normS(x.en);
    const a = written.split(' ').filter(Boolean), b = expected.split(' ').filter(Boolean);
    const d = table(a, b)[a.length][b.length];
    g.ok = !!written && written === expected;
    g.near = !g.ok && d === 1;
    // 한 낱말의 철자만 한 글자 다를 때는 정답을 보여 주기 전에 한 번 확인해요.
    if (g.near && a.length === b.length) {
      const i = a.findIndex((word, i) => word !== b[i]);
      g.recheck = i >= 0 && a[i].length >= 5 && b[i].length >= 5 && lev(a[i], b[i]) === 1;
    }
    if (g.given && !g.ok) { const df = diff(splitWords(g.given), x.words, sameWord); g.du = df.a; g.dt = df.b; }
    return g;
  }
  // 단어 쓰기 (k, s, sx, l, 예전 b, 떠올리기 빈칸 rb)
  g.given = val == null ? '' : String(val).trim();
  const a = norm(g.given), b = norm(target);
  g.ok = !!a && a === b;
  if (!g.ok && a && b.replace(/ /g, '').length >= 4 && lev(a, b) === 1) g.near = true;
  if (!g.ok && g.given) { const df = diff(a, b); g.du = df.a; g.dt = df.b; }
  return g;
}

// 답 하나를 채점하고 기억 상태를 바꿔요. cards 와 ses 는 새 객체로 돌려줘요.
export function answer({ day, cards, index, ses }, val) {
  if (!ses || ses.fin || ses.fb) return { cards, ses };
  const card = ses.q[ses.pos];
  if (!card || card.t === 'learn') return { cards, ses };
  const x = index.map.get(card.entry || card.k);
  const g = grade(card, x, val);
  const ok = g.ok;
  const c0 = cards[card.k] || { s: 0, last: day, hist: [] };
  const c = card.retry
    ? { ...c0, hist: (c0.hist || []).slice() }
    : recordReview(c0, { day, ok, kind: card.t, mode: ses.quiz ? 'quiz' : 'study' });
  const retry = ok ? null : prep({ k: card.k, ...(card.entry ? { entry: card.entry } : {}), t: EASIER[card.t] || card.t, retry: true }, index, day * 1000 + ses.q.length + 57);
  const fb = { ...g, retry: !!card.retry, fresh: !!card.fresh, due: card.retry ? dueOf(c0) : dueOf(c) };
  return { cards: { ...cards, [card.k]: c }, ses: recordSessionAnswer(ses, fb, isChoice(card.t) ? val : -1, retry) };
}

export function recordSessionAnswer(ses, fb, picked, retry) {
  const card = ses.q[ses.pos];
  const s2 = { ...ses, fb, picked };
  if (retry) {
    s2.q = ses.q.slice();
    s2.q.splice(Math.min(s2.q.length, ses.pos + 4), 0, retry);
  }
  if (!card.retry) {
    if (fb.ok) s2.first = ses.first + 1;
    else s2.again = { ...ses.again, [card.entry || card.k]: 1 };
    if (ses.quiz) { s2.combo = fb.ok ? (ses.combo || 0) + 1 : 0; s2.best = Math.max(ses.best || 0, s2.combo); }
  }
  return s2;
}

export function next(ses) {
  if (!ses || ses.fin) return ses;
  const card = ses.q[ses.pos];
  if (card && card.t !== 'learn' && !ses.fb) return ses;
  const pos = ses.pos + 1;
  if (pos >= ses.q.length) return { ...ses, pos, fb: null, picked: -1, fin: true };
  return { ...ses, pos, fb: null, picked: -1 };
}

// 하루 공부를 끝냈을 때 (연속 학습일과 기록). 단어든 문장이든 하나라도 끝내면 그날은 공부한 날이에요.
export function finishDay(stu, ses, day) {
  const act = stu.act ?? stu.lastDone ?? null;
  const streak = act === day ? stu.streak || 1 : act === day - 1 ? (stu.streak || 0) + 1 : 1;
  const n = ses.q.filter((c) => !c.retry && c.t !== 'learn').length;
  const entry = { day, n, first: ses.first, again: Object.keys(ses.again).length, news: ses.news };
  if (ses.track === 's') return { ...stu, streak, act: day, slastDone: day, slog: (stu.slog || []).filter((x) => x.day !== day).concat([entry]).slice(-60) };
  return { ...stu, streak, act: day, lastDone: day, log: (stu.log || []).filter((x) => x.day !== day).concat([entry]).slice(-60) };
}
export function streakNow(stu, day) {
  const act = stu.act ?? stu.lastDone;
  if (act === day || act === day - 1) return stu.streak || 0;
  return 0;
}

// ------------------------------------------------------------ 요약 (학생, 반)
export const cardsOf = (stu, track) => (track === 's' ? stu.scards : stu.cards) || {};
export function summary(stu, index, day, track = 'w') {
  const cards = cardsOf(stu, track);
  const counts = [0, 0, 0, 0];
  let due = 0, sumR = 0, nR = 0, f7 = 0, ok7 = 0, lapses7 = 0;
  for (const k of index.order) {
    const c = cards[k];
    const sg = stageOf(c);
    counts[sg]++;
    if (c && c.s > 0) {
      if (dueOf(c) <= day) due++;
      sumR += ret(c, day); nR++;
      for (const h of c.hist || []) {
        if (h[0] > day - 7 && h[0] <= day && h[2] !== 't' && h[3] !== 'q') { f7++; if (h[1] === 1) ok7++; else lapses7++; }
      }
    }
  }
  return {
    counts, total: index.order.length, known: counts[2] + counts[3], learning: counts[1], newLeft: counts[0], due,
    avgR: nR ? sumR / nR : 0, acc7: f7 ? ok7 / f7 : null, tries7: f7, lapses7,
    doneToday: track === 's' ? stu.slastDone === day : stu.lastDone === day, streak: streakNow(stu, day),
  };
}

// 틀린 기록 (오늘의 공부, 퀴즈, 시험을 모두 모아요). fixed: 마지막으로 틀린 뒤에 다시 맞혔는지
export function wrongStats(cards, index, day) {
  const out = [];
  for (const k of index.order) {
    const c = cards && cards[k];
    if (!c || !c.hist || !c.hist.length) continue;
    let n = 0, lastI = -1, last = null;
    const src = { d: 0, q: 0, t: 0 };
    c.hist.forEach((h, i) => {
      if (h[1] === 1) return;
      n++; lastI = i; last = h[0];
      src[h[3] === 'q' ? 'q' : h[2] === 't' ? 't' : 'd']++;
    });
    if (!n) continue;
    const fixed = c.hist.slice(lastI + 1).some((h) => h[1] === 1);
    out.push({ k, n, last, fixed, src, stage: stageOf(c), R: ret(c, day) });
  }
  return out.sort((a, b) => (a.fixed - b.fixed) || (b.n - a.n) || (b.last - a.last) || index.order.indexOf(a.k) - index.order.indexOf(b.k));
}
// 시험에 낼 틀린 단어 차례: 아직 못 고친 것, 많이 틀린 것부터
export const missKeys = (cards, index, day) => wrongStats(cards, index, day).map((x) => x.k);

export function classOverview(students, index, day, sindex = null) {
  const rows = students.map((s) => ({
    stu: s,
    sum: summary(s, index, day),
    ssum: sindex ? summary(s, sindex, day, 's') : null,
    open: wrongStats(s.cards || {}, index, day).filter((x) => !x.fixed).length,
  }));
  const miss = new Map();
  for (const { stu } of rows) {
    for (const [k, c] of Object.entries(stu.cards || {})) {
      if (!index.map.has(k)) continue;
      const bad = (c.hist || []).some((h) => h[0] > day - 7 && h[0] <= day && h[1] !== 1);
      if (bad) miss.set(k, (miss.get(k) || 0) + 1);
    }
  }
  const forgot = [...miss.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([k, n]) => ({ key: k, n, w: index.map.get(k) }));
  const learned = rows.filter((r) => r.sum.avgR > 0);
  return {
    rows, forgot,
    doneToday: rows.filter((r) => r.sum.doneToday).length,
    avgR: learned.length ? learned.reduce((a, r) => a + r.sum.avgR, 0) / learned.length : 0,
    avgKnown: rows.length ? rows.reduce((a, r) => a + r.sum.known, 0) / rows.length : 0,
    behind: rows.filter((r) => r.sum.due > 30).length,
  };
}

// ------------------------------------------------------------ 퀴즈 (학생이 스스로 더 하는 연습)
export const QUIZ_SRC = [['today', '오늘 배운 것'], ['learning', '익히는 중'], ['miss', '틀린 것만'], ['all', '배운 것 전체']];
export function quizPool({ cards, index, day, src }) {
  const learned = index.order.filter((k) => cards[k] && cards[k].s > 0);
  if (src === 'today') return learned.filter((k) => cards[k].first === day || (cards[k].hist || []).some((h) => h[0] === day));
  if (src === 'learning') return learned.filter((k) => stageOf(cards[k]) === 1);
  if (src === 'miss') return missKeys(cards, index, day).filter((k) => cards[k] && cards[k].s > 0);
  return learned;
}
export function buildQuiz({ cards, index, day, track = 'w', src = 'all', mode = 'mix', n = 10, seed = 1, keys = null, bookUnit = null }) {
  const r = rnd(seed);
  let pool = keys ? keys.filter((k) => index.map.has(k)) : quizPool({ cards, index, day, src });
  // 전체에서는 기억이 약한 것부터, 틀린 것은 못 고친 것부터 골라요
  if (!keys && src === 'all') pool = pool.slice().sort((a, b) => ret(cards[a], day) - ret(cards[b], day)).slice(0, n * 2);
  const pick = shuffle(!keys && src === 'miss' ? pool.slice(0, n) : shuffle(pool, r).slice(0, n), r);
  const kf = track === 's' ? skindFor : kindFor;
  const q = pick.map((entry, i) => {
    const x = index.map.get(entry);
    const k = x.memoryKey || entry;
    let t = kf(cards[k], x, mode);
    // 뜻이 둘인 철자를 단서 없이 묻지 않아요. 해당 뜻을 보여 주고 영어를 고르거나 써요.
    if (x.homograph && (t === 'c' || t === 'lc')) t = 'r';
    if (x.homograph && t === 'l') t = 'sx';
    // 틀린 문제를 다시 끼워 넣어도 처음 낸 문항의 번호는 그대로예요.
    return prep({ k, ...(entry !== k ? { entry } : {}), t, itemNo: i }, index, seed + i * 13);
  });
  return { quiz: true, track, mode, src: keys ? 'again' : src, ...(bookUnit ? { bookUnit } : {}), day, q, pos: 0, first: 0, again: {}, news: 0, before: {}, fb: null, picked: -1, fin: false, combo: 0, best: 0 };
}
export function finishQuiz(stu, ses, day) {
  const n = ses.q.filter((c) => !c.retry).length;
  const miss = ses.bookUnit ? [...new Set(ses.q.filter((c) => Object.hasOwn(ses.again, c.entry || c.k)).map((c) => c.k))] : Object.keys(ses.again);
  const entry = { day, track: ses.track, src: ses.src, n, first: ses.first, best: ses.best || 0, miss };
  return { ...stu, qlog: (stu.qlog || []).concat([entry]).slice(-40) };
}

// ------------------------------------------------------------ 시험
// 단어: c 뜻 고르기, r 영어 고르기, w 영어 쓰기   문장: tc 해석 고르기, wc 덩어리 배열, ww 단어 배열(짧은 문장)
// type 단어: mix 섞어서, c 의미만, w 스펠링만   문장: mix 섞어서, read 해석, write 영작
// per: 학생마다 다른 문제 { sid: [단어 키] } (틀린 단어 시험)
function testItem(k, i, type, track, index, seed) {
  let t;
  if (track === 's') {
    t = type === 'read' ? 'tc' : type === 'write' ? 'wc' : i % 2 ? 'wc' : 'tc';
    if (t === 'wc' && index.map.get(k).chunks.length < 3) t = 'ww';
  } else t = type === 'w' ? 'w' : type === 'c' ? (i % 2 ? 'r' : 'c') : i % 2 ? 'w' : 'c';
  if (track !== 's' && index.map.get(k) && index.map.get(k).mq) t = 'mq';   // 책 선택형은 어느 시험 종류든 책 문항 그대로
  const it = { k, t };
  if (t === 'ww') it.noPre = true;
  prep(it, index, seed);
  delete it.noPre;
  // 숙어 단어책 문항(열쇠 idm:)은 낼 때 보인 글을 문항에 담아요 (설계 stage3 6-1). 나중에 자료가 바뀌거나 빠져도 이 사본으로 보이고 채점해요
  if (isIdmKey(k)) { const x = index.map.get(k); it.snap = { en: x.en, ko: x.ko, ...(it.cx ? { cx: it.cx } : {}), ...(it.mq ? { mq: it.mq } : {}) }; delete it.cx; delete it.mq; }
  return it;
}
// ------------------------------------------------------------ 책과 Day (11/14 원장님 '학생마다 단어장이 다르다')
// 세트 이름 끝의 Day 번호로 책을 묶어요: 'VOCA MASTER STARTER 1 (Day03)' → 책 'VOCA MASTER STARTER 1', Day 3
export function bookDay(name) {
  const m = /^(.*?)[\s\-,]*[(\[]?\s*day\s*0*(\d{1,3})\s*[)\]]?\s*$/i.exec(String(name || '').trim());
  if (!m) return null;
  const book = m[1].replace(/^\[[^\]]*\]\s*/, '').trim();
  return book ? { book, day: +m[2] } : null;
}
// 책의 QR 주소에 쓰는 권 코드 (s1, b2, a1, v2 ...): 책 이름의 단계 첫 글자와 권 번호
export function bookCode(book) {
  const m = /(STARTER|BASIC|ADVANCED|VETERAN)\s*(\d)/i.exec(String(book || ''));
  return m ? (m[1][0] + m[2]).toLowerCase() : '';
}
// 받침에 따라 조사 고르기: josa('단어', '을', '를') → '를', josa('문장', '은', '는') → '은' (GPT PR613: '단어을', '단어은'으로 나오던 것)
// '으로/로' 는 받침이 ㄹ 이어도 '로' 예요
export function josa(w, withB, noB) {
  const c = String(w || '').slice(-1).charCodeAt(0) - 0xac00;
  const fin = c >= 0 && c < 11172 ? c % 28 : 0;
  if (withB === '으로') return fin && fin !== 8 ? '으로' : '로';
  return fin ? withB : noB;
}
// 단어 묶음은 '단어장', 문장 묶음은 그냥 '문장'이라고 불러요 (원장님 11/24: 메뉴에 '문장장' 대신 '문장')
export const shelf = (noun) => (noun === '문장' ? '문장' : `${noun}장`);
// 교재 A·B 묶음. 홀수 단어인 Day는 책처럼 앞 묶음에 하나 더 둬요.
export function bookPart(items, part) {
  const half = Math.ceil(items.length / 2);
  if (part === 'A') return items.slice(0, half);
  if (part === 'B') return items.slice(half);
  return items;
}

export function bookWords(words) {
  const unique = new Map();
  for (const w of words) {
    const k = w.k || keyOf(w.en);
    if (k) unique.set(JSON.stringify([k, w.ko || '']), w);
  }
  return [...unique.values()];
}
// 현재 배정부터 확인해요. 같은 철자의 서로 다른 뜻은 문제에서 구분하고 기억 기록에는 원래 열쇠를 써요.
const bookIndexCache = new WeakMap();
export function bookUnitIndex(assigned, { setId, part, version }) {
  const set = assigned.find((s) => s.id === setId);
  if (!set || !['', 'A', 'B'].includes(part)) return null;
  if (!bookIndexCache.has(set)) bookIndexCache.set(set, new Map());
  const units = bookIndexCache.get(set);
  if (!units.has(part)) {
    const words = bookWords(set.words || []);
    const spellings = new Map(), memoryKeys = new Map();
    for (const w of words) {
      const en = keyOf(w.en), k = w.k || en;
      spellings.set(en, (spellings.get(en) || 0) + 1);
      memoryKeys.set(k, (memoryKeys.get(k) || 0) + 1);
    }
    const rows = bookPart(words, part);
    const entries = rows.map((w) => {
      const k = w.k || keyOf(w.en);
      return memoryKeys.get(k) > 1 ? { ...w, k: JSON.stringify([k, w.ko || '']) } : w;
    });
    const index = buildIndex([{ ...set, words: entries }]);
    rows.forEach((w, i) => {
      const x = index.map.get(index.order[i]);
      x.memoryKey = w.k || keyOf(w.en);
      x.homograph = spellings.get(keyOf(w.en)) > 1;
    });
    // 저장된 보기·정답이 개정 전 내용이면 다시 출제하도록 걸러요.
    index.bookVersion = hash(JSON.stringify([...index.map.values()].map(x => [x.key, x.en, x.ko, x.kl, x.pos, x.sens, x.homograph])));
    units.set(part, index.order.length ? index : null);
  }
  const index = units.get(part);
  return index && (version === undefined || version === index.bookVersion) ? index : null;
}

// 교사 QR은 반 배정 없이 자료 목록에서 찾아요. 같은 권·Day의 남긴 세트를 먼저 쓰고,
// 없으면 그 이름의 중복 세트가 하나뿐일 때 원래 번호로 읽어요. of는 다른 책일 수 있어 따라가지 않아요.
export function findBookMeta(sets, code, day, fix) {
  const c = String(code || '').toLowerCase();
  const matches = (sets || []).filter((s) => s && s.t === 'w' && [fixName(s, fix), s.name].some((name) => {
    const entry = bookDay(name);
    return entry && entry.day === +day && bookCode(entry.book) === c;
  }));
  const kept = matches.find((s) => !s.st || s.st === 'k');
  if (kept) return kept;
  // 같은 Day 의 영영풀이·품사 제외 세트는 원래 세트를 of 로 가리키는 변형이라 빼요 (실제 목록: Day01 후보 3개 중 2개)
  const ids = new Set(matches.map((s) => s.id));
  const copies = matches.filter((s) => s.st === 'd' && !ids.has(s.of));
  return copies.length === 1 ? copies[0] : null;
}

// 학생 책 QR (12/11 원장님, GPT #1115 검수): 반 배정과 학원 전체 숨김은 다른 설정이에요.
// 반에 켜지 않은 권은 QR 로 열되, 학원 전체에서 숨긴 세트(fix.hidden)는 QR 로도 열지 않아요.
export const isBookQr = (want) => !!(want && want.day > 0 && /^[sbav][12]$/i.test(String(want.code || '')));
export const qrVisible = (sets, fix) => {
  const gone = (fix && fix.hidden) || {};
  return (sets || []).filter((s) => s && !gone[s.id]);
};
// 숨긴 원본을 같은 권·Day 에서 of 로 가리키는 변형(영영풀이·품사 제외)은 원본 대신 열지 않아요 (GPT #1115 재검: 시험 범위가 바뀜).
// 다른 책을 of 로 가리키는 정상 교재(VETERAN 2 다섯 Day)는 그대로예요
export function findQrMeta(sets, code, day, fix) {
  const gone = (fix && fix.hidden) || {};
  const all = sets || [];
  const c = String(code || '').toLowerCase();
  const sameDay = new Set(all.filter((s) => s && [fixName(s, fix), s.name].some((name) => {
    const entry = bookDay(name);
    return entry && entry.day === +day && bookCode(entry.book) === c;
  })).map((s) => s.id));
  return findBookMeta(all.filter((s) => s && !gone[s.id] && !(s.of && gone[s.of] && sameDay.has(s.of))), code, day, fix);
}
// 이어 풀던 책 퀴즈(qses.bookUnit)의 세트를 자료 목록에서 다시 찾아요 (새로 고침 뒤 일반 단어 탭에서 들어올 때)
export const findQrSetMeta = (sets, setId, fix) => (setId ? qrVisible(sets, fix).find((s) => s.id === setId && s.t === 'w') || null : null);
// 학생 단어 탭 입구: 반이 없으면 막고, 공부할 단어가 없어도 책 QR 로 왔으면 들여보내요
export function studentGate({ cid, on, want }) {
  if (!cid) return 'noclass';
  if (!on && !isBookQr(want)) return 'empty';
  return 'ok';
}

// 반에 켠 단어장 중에서 책에 찍힌 단원을 찾아요. 표시 이름을 고친 뒤에도 인쇄한 QR을 쓸 수 있어요.
export function findBookDay(sets, code, day, originals = {}) {
  const c = String(code || '').toLowerCase();
  let copy = null;
  for (const s of sets || []) {
    if (!s || !s.words) continue;
    for (const name of bookIdNames(s, originals[s.id]?.name)) {
      const b = bookDay(name);
      if (!b || b.day !== +day || bookCode(b.book) !== c) continue;
      const hit = { id: s.id, book: b.book, day: b.day };
      if (s.st === 'k') return hit;
      if (!copy) copy = hit;
      break;
    }
  }
  return copy;
}
// 켜 둔 단어장에서 Day 가 둘 넘는 책만: [{ book, days: [{ day, id }] }]
export function booksOf(sets) {
  const m = new Map();
  for (const s of sets || []) {
    const b = s && s.words ? bookDay(bookNameOf(s)) : null;
    if (!b) continue;
    if (!m.has(b.book)) m.set(b.book, { book: b.book, days: [] });
    m.get(b.book).days.push({ day: b.day, id: s.id });
  }
  return [...m.values()].filter((b) => b.days.length > 1).map((b) => ({ ...b, days: b.days.sort((x, y) => x.day - y.day) }));
}
// 학생의 책을 맨 앞에 Day 차례로 두고, 다른 책의 세트 번호를 off 로 돌려줘요
export function bookOrder(sets, book) {
  const books = booksOf(sets);
  const mine = books.find((b) => b.book === book);
  if (!mine) return null;
  const myIds = new Set(mine.days.map((d) => d.id));
  const off = new Set();
  for (const b of books) if (b.book !== book) for (const d of b.days) off.add(d.id);
  const byId = new Map(sets.map((s) => [s.id, s]));
  return { sets: [...mine.days.map((d) => byId.get(d.id)), ...sets.filter((s) => !myIds.has(s.id))], off };
}
// 다른 책에만 있는 단어는 찾아볼 수는 있지만 새로 배울 것으로 꺼내지 않아요 (index.off)
export function markOff(index, off, book) {
  if (!off) { index.off = null; index.offBook = null; return index; }
  if (index.offBook === book && index.off) return index;
  const s = new Set();
  for (const k of index.order) { const x = index.map.get(k); if (x.from.length && x.from.every((f) => off.has(f.id))) s.add(k); }
  index.off = s; index.offBook = book;
  return index;
}

// ------------------------------------------------------------ 숙어 단어책 시험 사본 (설계 stage3 6-1, 6-2)
export const isIdmKey = (k) => String(k || '').startsWith('idm:');
const nonEmpty = (v) => typeof v === 'string' && !!v.trim();
// 한 문항의 사본 문제 (없으면 ''). 숙어 문항만 봐요
export function itemProblem(it) {
  if (!it || !isIdmKey(it.k)) return '';
  const s = it.snap;
  if (!s || !nonEmpty(s.en) || !nonEmpty(s.ko)) return 'snap';
  if (!['c', 'r', 'w', 'mq'].includes(it.t)) return 'type';
  if (it.t === 'mq' && !(s.mq && nonEmpty(s.mq.stem))) return 'snap';
  if (it.t === 'c' || it.t === 'r' || it.t === 'mq') {
    if (!Array.isArray(it.opts) || it.opts.length < 2 || !it.opts.every((o) => o && nonEmpty(o.t)) || it.opts.filter((o) => o.ok).length !== 1) return 'opts';
  }
  return '';
}
// 문항을 보여 주고 채점할 글. 숙어 문항은 사본(snap)만, 그 밖의 문항은 지금처럼 색인에서 읽어요
export function itemView(it, index) {
  if (!it) return null;
  if (!isIdmKey(it.k)) return index.map.get(it.k) || null;
  if (itemProblem(it) === 'snap') return null;
  return { key: it.k, en: it.snap.en, ko: it.snap.ko, kl: it.snap.ko, pos: '', idm: true, sens: [], syn: [], ant: [], from: [], ...(it.snap.cx ? { cx: it.snap.cx } : {}), ...(it.snap.mq ? { mq: it.snap.mq } : {}) };
}
// 시험 전체 사본 검사: [{ sid, i, k, why }]. 예외를 던지지 않아요 (화면이 깨지지 않게)
export function checkIdiomTest(test) {
  const out = [];
  if (!test) return out;
  const lists = test.per ? Object.entries(test.per) : [['', test.items || []]];
  let any = false;
  for (const [sid, items] of lists) {
    (items || []).forEach((it, i) => {
      if (!it || !isIdmKey(it.k)) return;
      any = true;
      const why = itemProblem(it);
      if (why) out.push({ sid, i, k: it.k, why });
    });
  }
  if (any && !(test.src && /^[0-9a-f]{64}$/.test(test.src.idiom || ''))) out.push({ sid: '', i: -1, k: '', why: 'src' });
  return out;
}
// 이 학생의 문항에 사본 문제가 있는지 (제출을 막을 때)
// 그 학생에게 숙어 문항이 없으면 막지 않아요 (GPT PR603: 학생별 시험에서 숙어가 없는 학생까지 판 누락으로 막히던 것)
export const idiomBlocked = (test, sid) => {
  if (!test || !itemsFor(test, sid).some((it) => it && isIdmKey(it.k))) return false;
  return checkIdiomTest(test).some((p) => p.why === 'src' || !test.per || p.sid === sid);
};

export function makeTest({ id, name, day, keys = [], n, type, index, track = 'w', per = null }) {
  const base = hash(id);
  // 숙어 문항이 들어가면 학생 자료 판(sha)을 시험에 남겨요. 판을 모르면 시험을 만들지 않아요 (사본 없는 숙어 시험을 막으려고)
  const idmIn = (ks) => ks.some((k) => isIdmKey(k) && index.map.has(k));
  // 판은 시험에 뽑힌 낱말의 책에서만 가져와요. 여러 책이 섞이면 책마다 판을 books 에 남기고, idiom 에는 첫 책의 판을 둬요
  // (예전 시험의 src.idiom 하나만 있는 꼴도 그대로 읽어요). 낱말에 판이 없으면 예전처럼 단어장의 판을 써요
  const src = (ks) => {
    const books = {};
    for (const k of ks) {
      const x = isIdmKey(k) && index.map.get(k);
      if (x && x.sha && !books[x.bk]) books[x.bk] = x.sha;
    }
    const shas = Object.values(books);
    const first = shas[0] || index.idiomSha || '';
    if (!/^[0-9a-f]{64}$/.test(first) || shas.some((h) => !/^[0-9a-f]{64}$/.test(h))) throw new Error('idiom_src');
    return Object.keys(books).length > 1 ? { idiom: first, books } : { idiom: first };
  };
  const mk = (ks, salt) => shuffle(ks, rnd(base ^ salt)).map((k, i) => testItem(k, i, type, track, index, base + salt + i));
  if (per) {
    const out = {};
    Object.entries(per).forEach(([sid, ks], j) => {
      const items = mk(ks.filter((k) => index.map.has(k)).slice(0, n), j + 1);
      if (items.length) out[sid] = items;
    });
    const t = { id, name, day, type, track, items: [], per: out, attempts: {} };
    const all = Object.values(out).flat().map((it) => it.k);
    if (idmIn(all)) t.src = src(all);
    return t;
  }
  const pick = shuffle(keys.filter((k) => index.map.has(k)), rnd(base)).slice(0, n);
  const items = mk(pick, 0);
  const t = { id, name, day, type, track, items, attempts: {} };
  if (idmIn(pick)) t.src = src(pick);
  return t;
}
// 이미 낸 시험의 낱말이 지금 단어장에 없으면 (세트를 지웠거나 반에서 뺐을 때) 찾아보기(map)에만 넣어요.
// 차례(order)에는 넣지 않아서 새로 배울 것이나 복습, 단어 목록에는 나오지 않아요. find(k, track): 지운 세트에서 찾아 주는 함수
export function keepTestWords(tests, index, sindex, find) {
  for (const t of tests || []) {
    const s = t.track === 's';
    const idx = s ? sindex : index;
    const its = [...(t.items || []), ...Object.values(t.per || {}).flat()];
    for (const it of its) {
      if (!it || idx.map.has(it.k)) continue;
      // 숙어 문항은 문항에 사본(it.snap)이 있어요 (GPT PR604). 나머지는 반에서 뺄 때 남긴 낱말(keep)이나 숨긴 세트에서 찾아요
      const p = (t.snap && t.snap[it.k]) || it.snap || (find && find(it.k, s ? 's' : 'w'));
      if (!p) continue;
      idx.map.set(it.k, s ? { key: it.k, en: p.en, ko: p.ko || '', chunks: p.chunks || [], wrong: p.wrong || [], src: '', tag: '', words: p.words || [], from: [], kept: true }
        : { key: it.k, en: p.en, pos: p.pos || '', ko: p.ko || '', kl: p.kl || p.ko || '', f: 0, syn: [], ant: [], sens: [], from: [], kept: true });
    }
  }
}
export const itemsFor = (test, sid) => (test.per ? test.per[sid] || [] : test.items || []);
// 학생마다 자기가 틀린 것으로 만든 시험 (과제 내기 창에서 고른 학생에게만 단어장으로 낸 시험은 scope 'sets', 11/11)
export const perMiss = (test) => !!(test && test.per) && test.scope !== 'sets';
export function gradeTest(test, answers, index, sid) {
  const res = itemsFor(test, sid).map((it, i) => {
    const idm = isIdmKey(it.k);
    const x = idm ? itemView(it, index) : index.map.get(it.k);
    const a = answers ? answers[i] : null;
    // 숙어 문항은 사본으로만 채점해요. 사본이 불완전하면 bad 로 표시해요 (지금 색인으로 되돌아가지 않아요)
    if (idm && (!x || itemProblem(it))) return { k: it.k, ok: false, given: '', bad: true };
    if (!x) return { k: it.k, ok: false, given: '' };
    if (it.opts) { const o = it.opts[a]; return { k: it.k, ok: !!(o && o.ok), given: o ? o.t : '' }; }
    if (it.t === 'wc' || it.t === 'ww') { const g = assemble(it, x, a); return { k: it.k, ok: !!g && normS(g) === normS(x.en), given: g }; }
    const g = String(a || '').trim();
    return { k: it.k, ok: !!g && norm(g) === norm(x.en), given: g };
  });
  return { score: res.filter((x) => x.ok).length, total: res.length, res };
}
// 찍기 구분 (단어 시험, 11/11 원장님 '찍어서 맞히는 건지 구분할 방법'): 학생이 스스로 말하게 하지 않고 드러나는 것만 봐요.
// 고르기 문항(뜻 고르기 c, 영어 고르기 r, 해석 고르기 tc)만 봐요. 쓰는 문항과 배열은 찍을 수 없어요.
//  - 빨리 고른 답(r): 읽을 수 없을 만큼 빨리(뜻과 영어 고르기 1.2초, 해석 고르기 3초 안에) 고른 답이 **세 문항 넘게 연달아** 나온 것.
//    한 화면에 여러 문항이 보여서 두어 문항을 미리 읽고 연달아 누를 수 있어요. 그래서 하나둘은 의심하지 않아요
//  - 한 자리로 밀기(same): 고르기 여섯 문항 넘게에서 화면의 같은 자리 보기를 70% 넘게 고른 것 [자리(1부터), 비율]
//  - 찍기 의심(s): 빨리 골라서 맞힌 문항과 민 자리로 맞힌 문항. solid = 점수에서 의심 문항을 뺀 수
// ev: 답을 넣은 차례대로 [{i 문항, ms 그 문항에 쓴 시간, at 고른 보기의 화면 자리(0부터, 고르기 문항만)}]. 같은 문항을 고쳐 넣으면 시간을 더하고 마지막 자리를 봐요
export const GUESS_FAST = { c: 1.2, r: 1.2, tc: 3 };
const GUESS_RUN = 3;
export function guessTest(items, res, ev) {
  const by = new Map();
  for (const e of Array.isArray(ev) ? ev : []) {
    const it = items[e.i];
    if (!it) continue;
    const x = by.get(e.i) || { i: e.i, ms: 0, at: null };
    x.ms += Math.min(300000, Math.max(0, Number(e.ms) || 0));
    if (e.at !== undefined && e.at !== null) x.at = e.at;
    by.set(e.i, x); // Map 은 처음 넣은 차례를 지켜요 (그 문항을 처음 답한 차례)
  }
  const secs = Math.round([...by.values()].reduce((t, x) => t + x.ms, 0) / 1000);
  const picks = [...by.values()].filter((x) => items[x.i].opts && GUESS_FAST[items[x.i].t] && x.at !== null);
  const rapid = new Set();
  let run = [];
  const flush = () => {
    if (run.length >= GUESS_RUN) for (const i of run) rapid.add(i);
    run = [];
  };
  for (const x of picks) {
    if (x.ms > 0 && x.ms < GUESS_FAST[items[x.i].t] * 1000) run.push(x.i);
    else flush();
  }
  flush();
  const ok = (i) => !!(res[i] && res[i].ok);
  const sus = new Set([...rapid].filter(ok));
  const fl = {};
  if (picks.length >= 6) {
    const cnt = new Map();
    for (const x of picks) cnt.set(x.at, (cnt.get(x.at) || 0) + 1);
    const [top, n] = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n / picks.length >= 0.7) {
      fl.same = [top + 1, Math.round((n / picks.length) * 100)];
      for (const x of picks) if (x.at === top && ok(x.i)) sus.add(x.i);
    }
  }
  if (rapid.size) fl.r = [...rapid].sort((a, b) => a - b);
  if (sus.size) fl.s = [...sus].sort((a, b) => a - b);
  const score = res.filter((x) => x.ok).length;
  return { secs, solid: Math.max(0, score - sus.size), fl: Object.keys(fl).length ? fl : null };
}

// 시험에서 틀린 것은 다음 날 복습에 들어가요. 맞힌 것은 기록만 남겨요 (틀렸던 것을 다시 맞혔는지 보려고)
export function applyTest(cards, res, day) {
  const out = { ...cards };
  for (const x of res) {
    const card = recordReview(out[x.k], { day, ok: x.ok, mode: 'test' });
    if (card) out[x.k] = card;
  }
  return out;
}

// ------------------------------------------------------------ 예시 학생 (체험판에서 선생님 화면을 채우려고, 같은 계산으로 날마다 공부시켜요)
const EASY = ['c', 'r', 'lc', 'tc', 'tl', 'k', 'wc'];
export function autoAnswer(card, x, good) {
  const t = card.t;
  if (isChoice(t)) return card.opts.findIndex((o) => (good ? o.ok : !o.ok));
  if (t === 'tm') return good ? 0 : 1;
  if (t === 'wc' || t === 'ww') return good ? card.tiles.slice().sort((a, b) => a - b) : card.tiles.slice();
  if (t === 'wt') return good ? x.en : x.words.slice(1).join(' ');
  return good ? targetOf(card, x) : 'x' + x.en.slice(1, -1);
}
export function simulate(stu, { from, to, index, dailyNew, study = 1, ability = 0.95, seed = 1, track = 'w', mode = 'mix', pace = 'count' }) {
  const r = rnd(seed);
  const key = track === 's' ? 'scards' : 'cards';
  let s = { ...stu, [key]: { ...(stu[key] || {}) } };
  for (let day = from; day <= to; day++) {
    if (r() > study) continue;
    let ses = buildSession({ day, cards: s[key], index, dailyNew, mode, track, pace });
    if (!ses.q.length) continue;
    let cards = s[key];
    let guard = 0;
    while (!ses.fin && guard++ < 400) {
      const card = ses.q[ses.pos];
      if (card.t !== 'learn') {
        const x = index.map.get(card.k);
        const c = cards[card.k];
        const R = c && c.s ? ret(c, day) : 0.9;
        let p = card.retry ? 0.92 : EASY.includes(card.t) ? Math.min(0.98, R * ability + 0.08) : R * ability;
        if (card.fresh) p = 0.82 * ability + 0.1;
        ({ cards, ses } = answer({ day, cards, index, ses }, autoAnswer(card, x, r() < p)));
      }
      ses = next(ses);
    }
    s = finishDay({ ...s, [key]: cards }, ses, day);
  }
  return s;
}
