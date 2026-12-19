// 학습지 인쇄 (/note.html#강의번호/종류): 강의 지문으로 단어 시험 노트(voc), 해석 시험 노트(tr), 영작 노트(comp),
// 필기용 강의노트(board)를 하나씩 따로 A4 종이 모양으로 만들어 인쇄해요. 시험 노트는 학생용(문제)과 정답도 따로 인쇄해요.
// 필기용 강의노트는 판서를 따라 적는 빈 노트라서 정답이 없고, 학생도 강의 화면에서 열어요 (학생은 이 노트만 볼 수 있어요)
// 고른 방식(문제 방식, 섞은 순서, 고른 문장)은 이 브라우저에 강의마다 기억해 둬요. 방식이 같으면 언제 열어도 같은 순서라서
// 학생용을 먼저 인쇄하고 정답을 나중에 인쇄해도 맞아요.
import { $, esc, el, flow, fitScreen, loadFonts, say } from './paper.js';
import { normalizeScript, resolveRange, joinChunks, introAdverbs, scPairs, marksForPrint } from './board.js';

const KINDS = [
  ['voc', '단어 시험', '단어 시험 노트'],
  ['tr', '해석 시험', '해석 시험 노트'],
  ['comp', '영작', '영작 노트'],
  ['board', '강의노트', '필기용 강의노트'],
];
const NAME = Object.fromEntries(KINDS.map(([k, , n]) => [k, n]));
const DEF = {
  voc: { mode: 'mix', shuffle: true, rel: true, first: false, seed: 1 },
  tr: { marks: true, pick: null }, // marks: 학생용에도 판서식 구문 표시 (예전 'slash' 를 이어받아요)
  comp: { hint: 'chunk', seed: 1, pick: null },
  board: { tr: true, boxes: true },
};
const CHOICE = { mode: ['en', 'ko', 'mix'], hint: ['chunk', 'word', 'none'] };

let D = null; // 강의에서 받은 자료 (문장, 단어, 학원)
const st = { id: 0, kind: 'voc', o: {} };
let renderNo = 0;

// ------------------------------------------------------------ 고른 방식 기억하기 (못 해도 괜찮아요)
const storeKey = (id) => `ivy-note-${id}`;
function loadOpts(id) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(storeKey(id)) || '{}') || {};
  } catch {
    saved = {};
  }
  const o = {};
  for (const [k, def] of Object.entries(DEF)) {
    const s = saved[k] && typeof saved[k] === 'object' ? { ...saved[k] } : {};
    if (k === 'tr' && 'slash' in s && !('marks' in s)) s.marks = s.slash; // 예전 '끊어 읽기 사선' 고름을 구문 표시로
    const v = { ...def };
    for (const f of Object.keys(def)) {
      if (!(f in s)) continue;
      if (CHOICE[f]) v[f] = CHOICE[f].includes(s[f]) ? s[f] : def[f];
      else if (f === 'seed') v[f] = Number.isInteger(s[f]) && s[f] > 0 ? s[f] : def[f];
      else if (f === 'pick') v[f] = Array.isArray(s[f]) ? s[f].map(Number).filter(Number.isFinite) : null;
      else v[f] = !!s[f];
    }
    o[k] = v;
  }
  return { kind: KINDS.some(([k]) => k === saved.kind) ? saved.kind : null, o };
}
function saveOpts() {
  try {
    localStorage.setItem(storeKey(st.id), JSON.stringify({ kind: st.kind, ...st.o }));
  } catch {
    /* 저장하지 못하면 다음에 기본 방식으로 열려요 */
  }
}

// ------------------------------------------------------------ 정해진 순서로 섞기 (같은 씨앗이면 늘 같은 순서)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const randFor = (...parts) => rng(hashOf(parts.join('|')));
function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// 보기는 원래 순서와 똑같이 나오지 않게 섞어요 (보기 순서로 답이 드러나지 않게)
function mix(list, rand) {
  if (list.length < 2) return list.slice();
  const same = (a) => a.every((x, i) => x === list[i]);
  for (let k = 0; k < 12; k++) {
    const a = shuffle(list, rand);
    if (!same(a)) return a;
  }
  return list.slice(1).concat(list[0]);
}

// ------------------------------------------------------------ 끊어 읽기 덩어리
// 1.6.0 엔진 대본은 문장마다 덩어리(chunks: 영어와 그 뜻)가 있어요. 예전 대본은 판서 표시(밑줄, 괄호, 동그라미)로 나눠요.
const sameLen = (t) => String(t).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
const hasWord = (t) => /[A-Za-z0-9]/.test(t);
function alignChunks(s) {
  if (!s.chunks || s.chunks.length < 2) return null;
  const hay = sameLen(s.en);
  const out = [];
  let pos = 0;
  for (const c of s.chunks) {
    const nd = sameLen(c.en).trim();
    const i = nd ? hay.indexOf(nd, pos) : -1;
    if (i < 0 || hasWord(s.en.slice(pos, i))) return null;
    out.push({ s: i, e: i + nd.length, ko: c.ko || '' });
    pos = i + nd.length;
  }
  if (hasWord(s.en.slice(pos))) return null;
  out[0].s = 0;
  for (let k = 0; k < out.length - 1; k++) out[k].e = out[k + 1].s;
  out[out.length - 1].e = s.en.length;
  return out;
}

const SPLIT_BEFORE = new Set([
  'in', 'on', 'at', 'for', 'with', 'from', 'by', 'into', 'onto', 'about', 'after', 'before', 'during', 'through', 'without', 'within', 'across', 'along',
  'among', 'around', 'behind', 'below', 'beside', 'between', 'beyond', 'under', 'over', 'toward', 'towards', 'near', 'because', 'although', 'though',
  'while', 'when', 'where', 'which', 'who', 'whom', 'whose', 'that', 'if', 'unless', 'until', 'since', 'whether', 'as', 'to',
]);
const OBJ_PRON = new Set(['me', 'him', 'her', 'us', 'them', 'myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'yourselves', 'themselves']);
const wordsIn = (t) => t.trim().split(/\s+/).filter(Boolean);
const lw = (w) => w.toLowerCase().replace(/[^a-z']/g, '');

function guessChunks(s) {
  const t = { ...s, marks: s.marks.map((m) => ({ ...m })) };
  for (const m of t.marks) {
    m._on = m.on === 'ko' ? 'ko' : 'en';
    m._r = m._on === 'en' ? resolveRange(t.en, m.text, m.occ) : null;
  }
  t._merged = joinChunks(t);
  introAdverbs(t);
  const { pairOf, inPair } = scPairs(t, { sc_circle: true, verb_mark: 'circle' });
  const spans = [];
  const cuts = [];
  for (const m of t.marks) {
    if (m._on !== 'en' || !m._r || t._merged.has(m.id) || inPair.has(m.id)) continue;
    const k = m.type || 'under';
    if (k === 'slash') {
      if (!/^of\b/i.test(t.en.slice(m._r.s))) cuts.push(m._r.s); // of 앞에서는 끊지 않아요
    }
    else if (k === 'under' || k === 'box' || k === 'circle' || k === 'triangle') spans.push(pairOf.get(m.id) || m._r);
  }
  // 가장 바깥 표시만 덩어리로 (괄호 안의 밑줄 같은 것은 빼요)
  const outer = spans.filter((r, i) => !spans.some((o, j) => j !== i && o.s <= r.s && r.e <= o.e && (o.e - o.s > r.e - r.s || j < i)));
  for (const r of outer) cuts.push(r.s, r.e);
  const en = t.en;
  const snap = (p) => {
    while (p < en.length && /\s/.test(en[p])) p++;
    return p;
  };
  const pts = [...new Set(cuts.map(snap))].filter((p) => p > 0 && p < en.length).sort((a, b) => a - b);
  let pieces = [];
  let a = 0;
  for (const p of [...pts, en.length]) {
    if (p > a) pieces.push({ s: a, e: p });
    a = p;
  }
  const text = (x) => en.slice(x.s, x.e);
  // 문장 부호만 남은 조각은 앞 조각에 붙여요
  pieces = pieces.reduce((acc, x) => {
    if (!hasWord(text(x)) && acc.length) acc[acc.length - 1].e = x.e;
    else if (!hasWord(text(x))) acc.push(x);
    else if (acc.length && !hasWord(text(acc[acc.length - 1]))) acc[acc.length - 1].e = x.e;
    else acc.push(x);
    return acc;
  }, []);
  // 한 단어짜리 조각은 이웃 조각(4단어까지)과 합쳐요: There / is → There is, remind / us → remind us (목적어 대명사는 앞 동사에)
  for (let k = 0; k < pieces.length; k++) {
    const x = pieces[k];
    if (wordsIn(text(x)).length !== 1 || /[,;:]\s*$/.test(text(x))) continue;
    const next = pieces[k + 1];
    const prev = pieces[k - 1];
    const toPrev = prev && wordsIn(text(prev)).length <= 4 && !/[,;:]\s*$/.test(text(prev));
    if (toPrev && OBJ_PRON.has(lw(text(x)))) {
      prev.e = x.e;
      pieces.splice(k--, 1);
    } else if (next && wordsIn(text(next)).length <= 4) {
      next.s = x.s;
      pieces.splice(k--, 1);
    } else if (toPrev) {
      prev.e = x.e;
      pieces.splice(k--, 1);
    }
  }
  // 9단어가 넘는 조각은 전치사, 접속사, 쉼표 앞에서 나눠요 (가운데에 가까운 곳, 양쪽 3단어 이상)
  const split = (x) => {
    const toks = [...text(x).matchAll(/\S+/g)].map((m) => ({ w: m[0], at: x.s + m.index }));
    if (toks.length <= 8) return [x];
    let best = -1;
    for (let i = 3; i <= toks.length - 3; i++) {
      if (!(SPLIT_BEFORE.has(lw(toks[i].w)) || /,$/.test(toks[i - 1].w))) continue;
      if (best < 0 || Math.abs(i - toks.length / 2) < Math.abs(best - toks.length / 2)) best = i;
    }
    if (best < 0) return [x];
    return [...split({ s: x.s, e: toks[best].at }), ...split({ s: toks[best].at, e: x.e })];
  };
  pieces = pieces.flatMap(split);
  return pieces.map((x) => ({ s: x.s, e: x.e, ko: '' }));
}

const partsOf = (s) => s._chunks.map((c) => s.en.slice(c.s, c.e).trim()).filter(Boolean);

// 문장 첫 글자를 소문자로 (I, 사람 이름처럼 문장 가운데서도 대문자인 말은 그대로)
function capsOf(sents) {
  const caps = new Set(['I']);
  for (const s of sents) {
    const ws = s.en.split(/\s+/);
    ws.forEach((w, i) => {
      const core = w.replace(/^[^A-Za-z]+|[^A-Za-z’']+$/g, '');
      if (i > 0 && /^[A-Z]/.test(core) && !/[.!?:"“]$/.test(ws[i - 1])) caps.add(core.replace(/[’']s$/, ''));
    });
  }
  return caps;
}
function lowerFirst(t) {
  return t.replace(/^([^A-Za-z]*)([A-Za-z][A-Za-z’'-]*)/, (all, pre, w) => {
    const core = w.replace(/[’']s$/, '');
    if (D.caps.has(core) || /^[A-Z]{2,}/.test(w) || /^I[’']/.test(w)) return all;
    return pre + w[0].toLowerCase() + w.slice(1);
  });
}
const dropEnd = (t) => t.replace(/[.!?]+(["”’)]*)$/, '$1').trim();

function wordHint(s, rand) {
  const ws = s.en
    .split(/\s+/)
    .map((w) => w.replace(/^[“"‘'(\[]+|[,.;:!?”"’)\]]+$/g, ''))
    .filter(hasWord);
  if (ws.length) ws[0] = lowerFirst(ws[0]);
  return mix(ws, rand);
}
function chunkHint(s, rand) {
  const parts = partsOf(s);
  if (parts.length < 2) return null;
  const shown = parts.map((p, i) => {
    const t = i === 0 ? lowerFirst(p) : p;
    return i === parts.length - 1 ? dropEnd(t) : t;
  });
  return mix(shown, rand);
}

// ------------------------------------------------------------ 자료 다듬기
function wordList(sc) {
  const out = [];
  const seen = new Set();
  for (const w of [...sc.words, ...sc.vocab]) {
    const k = String(w.en || '').toLowerCase();
    if (!w.en || !w.ko || seen.has(k)) continue;
    seen.add(k);
    out.push({ en: w.en, ko: w.ko, syn: (w.syn || []).slice(0, 2), ant: (w.ant || []).slice(0, 2) });
  }
  return out.slice(0, 40);
}

function prep(d) {
  const sc = normalizeScript(d.script || {});
  const sents = sc.sentences.filter((s) => s.en);
  D = { lecture: d.lecture || {}, academy: d.academy || {}, sents, caps: capsOf(sents) };
  let aligned = 0;
  D.style = d.style || null;
  for (const s of sents) {
    const al = alignChunks(s);
    s._chunks = al || guessChunks(s);
    s._aligned = !!al;
    if (al) aligned++;
    // 판서식 구문 표시 (해석 시험 노트)
    try {
      s._mk = marksForPrint(s, D.style);
    } catch {
      s._mk = [];
    }
  }
  D.words = wordList(sc);
  D.newWords = sc.words.length > 0;
  D.aligned = aligned;
  D.hasRel = D.words.some((w) => w.syn.length || w.ant.length);
  D.title = D.lecture.title || sc.title || '지문';
  // 필기용 강의노트: 판서 아래 상자의 이름만 써요 (내용은 학생이 강의를 보며 채워요)
  const seen = new Set();
  D.core = sc.vocab.map((v) => v.en).filter((w) => w && !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase())).slice(0, 14);
  D.sumKeys = sc.summary.map((x) => x.k).filter(Boolean).slice(0, 8);
  D.flow = sc.flow.slice(0, 6).map((x) => ({ k: x.k, hot: !!x.hot }));
  D.examKeys = sc.exam.map((x) => x.k).filter(Boolean).slice(0, 6);
  // 학생이 연 노트: 반과 이름을 채워 두고, 이 노트만 보여 줘요
  D.student = d.student && typeof d.student === 'object' ? d.student : null;
}

const usable = (k, s) => (k === 'comp' ? !!(s.en && s.ko) : !!s.en);
function picked(k) {
  const all = D.sents.filter((s) => usable(k, s));
  const p = st.o[k].pick;
  if (!Array.isArray(p)) return all;
  const set = new Set(p);
  const got = all.filter((s) => set.has(s.n));
  return got.length ? got : all;
}
const available = (k) => {
  if (D.student && k !== 'board') return false;
  if (k === 'voc') return D.words.length > 0;
  return D.sents.some((s) => usable(k, s));
};

// ------------------------------------------------------------ 종이에 들어갈 문항 만들기
const lines = (n) => '<div class="wl"></div>'.repeat(n);
const range = (a, b) => (a === b ? `${a}번` : `${a}~${b}번`);
const sec = (t, a, b, what, cls = '') => el('div', `blk sec keep${cls ? ` ${cls}` : ''}`, `<span class="st">${t}</span><span class="sr">${range(a, b)}${what ? `, ${what}` : ''}</span>`);
// 판서식 구문 표시 (해석 시험 노트): 밑줄, 동그라미, 괄호, 세모, 이름표. 사선은 판서처럼 괄호 안에서만 (board.js marksForPrint)
const triBg = (c) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><path d='M3 98 L50 3 L97 98 Z' fill='none' stroke='${c}' stroke-width='1.3' vector-effect='non-scaling-stroke' stroke-linejoin='round'/></svg>`)}")`;
const MK_CLS = { under: 'u', circle: 'c', box: 'b', triangle: 't', paren: 'p', square: 'q', label: 'l' };
function markedHtml(s) {
  const en = s.en;
  const marks = s._mk || [];
  const cuts = new Set(marks.filter((m) => m.type === 'slash').map((m) => m.s));
  // 겹치는 표시는 안쪽으로 넣고(2형식 동그라미 안 이름표), 반만 겹치는 표시는 빼요
  const roots = [];
  const stack = [];
  for (const m of marks.filter((x) => x.type !== 'slash' && x.e > x.s)) {
    while (stack.length && stack[stack.length - 1].e <= m.s) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent && m.e > parent.e) continue;
    const node = { ...m, kids: [] };
    (parent ? parent.kids : roots).push(node);
    stack.push(node);
  }
  const text = (a, b) => {
    let out = '';
    let from = a;
    for (let p = a; p < b; p++) {
      if (p > 0 && cuts.has(p)) {
        out += esc(en.slice(from, p)) + '<span class="sl">/</span>';
        from = p;
      }
    }
    return out + esc(en.slice(from, b));
  };
  const render = (nodes, a, b) => {
    let out = '';
    let pos = a;
    for (const n of nodes) {
      out += text(pos, n.s);
      const cls = MK_CLS[n.type] || 'u';
      const style = `--c:${n.color}${n.type === 'triangle' ? `;background-image:${triBg(n.color)}` : ''}`;
      const inner = render(n.kids, n.s, n.e);
      const body = n.type === 'paren' ? `<i class="pb">(</i>${inner}<i class="pb">)</i>` : n.type === 'square' ? `<i class="pb">[</i>${inner}<i class="pb">]</i>` : inner;
      // style 안의 세모 그림 주소에 큰따옴표가 있어서 꼭 esc 로 감싸요 (안 감싸면 속성이 끊겨 세모가 안 그려져요)
      out += `<span class="mk ${cls}" style="${esc(style)}"${n.lab ? ` data-l="${esc(n.lab)}"` : ''}>${body}</span>`;
      pos = n.e;
    }
    return out + text(pos, b);
  };
  return render(roots, 0, en.length);
}

function buildVoc() {
  const o = st.o.voc;
  const list = o.shuffle ? shuffle(D.words, randFor(st.id, 'voc', o.seed)) : D.words.slice();
  const A = [];
  const B = [];
  if (o.mode === 'en') A.push(...list);
  else if (o.mode === 'ko') B.push(...list);
  else list.forEach((w, i) => (i % 2 ? B : A).push(w));
  // 유의어와 반의어는 영어로 보여 준 단어(뜻 쓰기)에서만 내요. 영어 쓰기 문제의 답이 드러나지 않게요 (12문항까지)
  const C = [];
  if (o.rel && D.hasRel) {
    for (const w of A) {
      if (w.syn.length) C.push({ w, rel: 'syn', ans: w.syn });
      if (w.ant.length) C.push({ w, rel: 'ant', ans: w.ant });
    }
  }
  C.splice(12);
  const blocks = [];
  const kblocks = [];
  let no = 0;
  const hint = (t) => (o.first ? `<span class="fl">${esc(t.trim()[0] || '')}</span>` : '');
  if (A.length) {
    blocks.push(sec('뜻 쓰기', no + 1, no + A.length, '우리말 뜻을 쓰시오', 'vs'));
    kblocks.push(sec('뜻 쓰기', no + 1, no + A.length, '', 'vs'));
    for (const w of A) {
      no++;
      blocks.push(el('div', 'blk vw', `<span class="n">${no}</span><span class="w">${esc(w.en)}</span><span class="a"></span>`));
      kblocks.push(el('div', 'blk kw', `<span class="n">${no}</span><span class="w">${esc(w.en)}</span><span class="a">${esc(w.ko)}</span>`));
    }
  }
  if (B.length) {
    blocks.push(sec('영어 쓰기', no + 1, no + B.length, '영어로 쓰시오', 'vs'));
    kblocks.push(sec('영어 쓰기', no + 1, no + B.length, '', 'vs'));
    for (const w of B) {
      no++;
      blocks.push(el('div', 'blk vw', `<span class="n">${no}</span><span class="w ko">${esc(w.ko)}</span><span class="a">${hint(w.en)}</span>`));
      kblocks.push(el('div', 'blk kw', `<span class="n">${no}</span><span class="w">${esc(w.ko)}</span><span class="a en">${esc(w.en)}</span>`));
    }
  }
  if (C.length) {
    blocks.push(sec('유의어와 반의어', no + 1, no + C.length, '영어로 쓰시오', 'vs'));
    kblocks.push(sec('유의어와 반의어', no + 1, no + C.length, '', 'vs'));
    for (const c of C) {
      no++;
      const tag = c.rel === 'syn' ? '유의어' : '반의어';
      blocks.push(el('div', 'blk vw rel', `<span class="n">${no}</span><span class="w">${esc(c.w.en)}</span><span class="tg">${tag}</span><span class="a">${hint(c.ans[0])}</span>`));
      kblocks.push(el('div', 'blk kw', `<span class="n">${no}</span><span class="w">${esc(c.w.en)} (${tag})</span><span class="a en">${esc(c.ans.join(', '))}</span>`));
    }
  }
  const notes = [];
  if (A.length && B.length) notes.push(`${range(1, A.length)}은 우리말 뜻을, ${range(A.length + 1, A.length + B.length)}은 영어 단어나 숙어를 씁니다.`);
  else if (A.length) notes.push('영어 단어와 숙어의 우리말 뜻을 씁니다.');
  else notes.push('우리말 뜻에 맞는 영어 단어나 숙어를 씁니다.');
  if (C.length) notes.push('유의어와 반의어는 그 단어와 뜻이 비슷하거나 반대인 영어 단어를 씁니다.');
  if (B.length || C.length) notes.push('영어는 철자가 틀리면 정답으로 인정하지 않습니다.');
  return {
    blocks, kblocks, total: no, notes, cols: 2, kcols: 2, gap: 0, kgap: 0,
    keyNotes: ['우리말 뜻은 뜻이 같으면 표현이 조금 달라도 정답으로 봅니다.', ...(B.length || C.length ? ['영어는 철자가 정확해야 정답입니다.'] : [])],
  };
}

function buildTr() {
  const o = st.o.tr;
  const list = picked('tr');
  const blocks = [sec('해석 쓰기', 1, list.length, '우리말로 해석하시오')];
  const kblocks = [sec('해석', 1, list.length)];
  list.forEach((s, i) => {
    const n = Math.min(4, Math.max(2, Math.ceil((s.ko ? s.ko.length : s.en.length / 2) / 30)));
    // 학생용은 고르면 판서식 구문 표시, 정답은 늘 구문 표시 (사선으로 덩어리마다 끊지 않아요)
    const marked = s._mk && s._mk.length > 0;
    blocks.push(el('div', 'blk ts', `<span class="no">${i + 1}</span><div class=${o.marks && marked ? '"en sx"' : '"en"'}>${o.marks && marked ? markedHtml(s) : esc(s.en)}</div>${lines(n)}`));
    kblocks.push(el('div', 'blk tk', `<span class="no">${i + 1}</span><div class=${marked ? '"en sx"' : '"en"'}>${marked ? markedHtml(s) : esc(s.en)}</div><div class="ln"><b>해석</b><span>${esc(s.ko || '')}</span></div>`));
  });
  const anyMarks = list.some((s) => s._mk && s._mk.length);
  return {
    blocks, kblocks, total: list.length, cols: 1, kcols: 1, gap: 28, kgap: 8,
    notes: ['영어 문장을 읽고 우리말로 해석해 씁니다.', o.marks && anyMarks ? '강의 판서처럼 동그라미 친 동사와 밑줄 친 주어를 먼저 보고, 괄호로 묶은 덩어리를 꾸미는 말로 해석해 자연스러운 우리말 문장으로 씁니다.' : '주어와 동사를 먼저 찾고, 덩어리마다 끊어 읽으며 해석합니다.'],
    keyNotes: ['뜻이 맞으면 표현이 조금 달라도 정답으로 봅니다.', ...(anyMarks ? ['밑줄, 동그라미, 괄호와 이름표는 강의 판서와 같은 구문 표시입니다.'] : [])],
  };
}

function buildComp() {
  const o = st.o.comp;
  const list = picked('comp');
  const blocks = [sec('영작하기', 1, list.length, '영어로 쓰시오')];
  const kblocks = [sec('영작', 1, list.length)];
  list.forEach((s, i) => {
    let bk = '';
    if (o.hint !== 'none') {
      const rand = randFor(st.id, 'comp', o.seed, o.hint, s.n);
      const chunks = o.hint === 'chunk' ? chunkHint(s, rand) : null;
      const shown = chunks
        ? chunks.map((c) => `<span class="cp">${esc(c)}</span>`).join('')
        : wordHint(s, rand).map((w) => `<span class="wd">${esc(w)}</span>`).join('<span class="sl">/</span>');
      bk = `<div class="bk"><b>〈보기〉</b><div>${shown}</div></div>`;
    }
    const n = Math.min(4, Math.max(2, Math.ceil(s.en.length / 58)));
    blocks.push(el('div', 'blk ts', `<span class="no">${i + 1}</span><div class="ko">${esc(s.ko)}</div>${bk}${lines(n)}`));
    kblocks.push(el('div', 'blk tk', `<span class="no">${i + 1}</span><div class="en b">${esc(s.en)}</div><div class="ln mute"><b>우리말</b><span>${esc(s.ko)}</span></div>`));
  });
  const what = o.hint === 'word' ? '단어' : '덩어리';
  return {
    blocks, kblocks, total: list.length, cols: 1, kcols: 1, gap: 28, kgap: 8,
    notes: o.hint === 'none'
      ? ['우리말 뜻에 맞게 영어 문장을 씁니다.', '철자와 문장 부호까지 정확하게 씁니다.']
      : [`우리말 뜻에 맞게 〈보기〉의 ${what}를 모두 한 번씩 알맞은 순서로 써서 영어 문장을 완성합니다.`, '문장의 첫 글자는 대문자로 쓰고, 끝에는 마침표 같은 문장 부호를 씁니다.'],
    keyNotes: o.hint === 'none'
      ? ['뜻이 같고 어법이 맞으면 다른 표현도 정답으로 볼 수 있습니다.']
      : [`〈보기〉의 ${what}를 모두 쓰고 순서가 맞아야 정답입니다.`],
  };
}
// 필기용 강의노트: 내용 정리, 지문(줄 간격을 넓게, 문장마다 해석 쓰는 줄), 글의 흐름, 핵심 단어, 메모와 변형 포인트(나란히)
const headBlk = (t, what) => el('div', 'blk sec keep', `<span class="st">${t}</span>${what ? `<span class="sr">${what}</span>` : ''}`);
const fillRows = (rows) => rows.map(([k, n]) => Array.from({ length: n }, (_, i) => `<b>${i ? '' : esc(k)}</b><i></i>`).join('')).join('');
const ARROW = '<svg class="ar" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h9M6.6 2.6 10 6l-3.4 3.4" /></svg>';

function buildBoard() {
  const o = st.o.board;
  const list = D.sents;
  const blocks = [];
  if (o.boxes) {
    const keys = D.sumKeys.length ? D.sumKeys : ['주제', '요지'];
    blocks.push(headBlk('내용 정리', '강의 처음에 함께 채우시오'));
    blocks.push(el('div', 'blk bx', fillRows(keys.map((k) => [k, /요지/.test(k) ? 2 : 1]))));
  }
  blocks.push(sec('지문 필기', list[0].n, list[list.length - 1].n, '판서를 따라 적으시오'));
  for (const s of list) {
    const n = o.tr ? Math.min(3, Math.max(1, Math.ceil(s.en.length / 70))) : 0;
    blocks.push(el('div', 'blk bs', `${s.heading ? `<div class="bh">${esc(s.heading)}</div>` : ''}<div class="bl"><span class="no">${s.n}</span><div class="en">${esc(s.en)}</div></div>${n ? `<div class="bt"><b>해석</b><div>${lines(n)}</div></div>` : ''}`));
  }
  if (o.boxes) {
    if (D.flow.length > 1) {
      blocks.push(headBlk('글의 흐름', '단계마다 내용을 쓰시오'));
      blocks.push(el('div', 'blk bf', D.flow.map((f, i) => `${i ? ARROW : ''}<div class="fb${f.hot ? ' hot' : ''}"><b>${esc(f.k || `${i + 1}단계`)}</b></div>`).join('')));
    }
    if (D.core.length) {
      blocks.push(sec('핵심 단어', 1, D.core.length, '뜻을 쓰시오', 'vs'));
      blocks.push(el('div', 'blk bvx', D.core.map((w, i) => `<div class="vi"><span class="n">${i + 1}</span><span class="w">${esc(w)}</span><span class="a"></span></div>`).join('')));
    }
    // 메모와 변형 포인트는 나란히 (종이를 아껴요)
    const memoHead = '<div class="sec"><span class="st">메모</span><span class="sr">글의 구조, 어법 포인트</span></div>';
    if (D.examKeys.length) {
      const memo = `<div>${memoHead}<div class="bx nl">${fillRows([['', Math.max(4, D.examKeys.length)]])}</div></div>`;
      const exam = `<div><div class="sec"><span class="st">변형 포인트</span><span class="sr">시험에 나올 곳</span></div><div class="bx">${fillRows(D.examKeys.map((k) => [k, 1]))}</div></div>`;
      blocks.push(el('div', 'blk b2', memo + exam));
    } else {
      blocks.push(headBlk('메모', '글의 구조, 어법 포인트'));
      blocks.push(el('div', 'blk bx nl', fillRows([['', 4]])));
    }
  }
  const notes = ['강의를 보면서 선생님이 판서하는 밑줄, 괄호, 사선과 S, V, O, C 같은 표시를 문장에 그대로 따라 적습니다.'];
  if (o.tr) notes.push('문장 아래 해석 칸에는 끊어 읽은 뜻을 이어서 자연스러운 우리말 해석을 씁니다.');
  if (o.boxes) notes.push('정리 칸은 판서 아래 상자와 같습니다. 선생님이 상자를 채울 때 함께 채웁니다.');
  return { blocks, kblocks: null, total: null, head: '필기 방법', notes, cols: 1, gap: 18 };
}
const BUILD = { voc: buildVoc, tr: buildTr, comp: buildComp, board: buildBoard };

// ------------------------------------------------------------ 화면 만들기
function today() {
  const d = new Date();
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

async function render() {
  const my = ++renderNo;
  window.__ready = false;
  const book = $('book');
  $('print-exam').disabled = true;
  $('print-key').disabled = true;
  if (!available(st.kind)) {
    book.classList.remove('fit');
    book.style.cssText = '';
    book.innerHTML = '';
    book.appendChild(el('div', 'group-label', st.kind === 'voc' ? '이 강의 대본에는 단어 목록이 없어요.' : '이 강의 대본에는 문장이 없어요.'));
    window.__ready = true;
    return say(st.kind === 'voc' ? '강의 화면의 관리 칸에서 대본부터 새로 만들면 단어 시험 노트를 만들 수 있어요.' : '다른 학습지를 골라 주세요.');
  }
  const b = BUILD[st.kind]();
  const name = NAME[st.kind];
  const ac = D.academy;
  const title = D.title;
  const ymd = today();
  const logo = ac.logo ? `<img class="hd-logo" src="${esc(ac.logo)}" alt="">` : '';
  const wm = ac.logo ? `<img class="wm" src="${esc(ac.logo)}" alt="">` : '';
  const acad = `<div class="hd-acad"><b>${esc(ac.name || '')}</b>${ac.phone ? `문의 ${esc(ac.phone)}` : ''}</div>`;
  const kicker = esc(D.lecture.source || ac.name || '');
  const sv = D.student;
  const who = `<table class="who"><colgroup><col style="width:14mm"><col style="width:22mm"><col style="width:14mm"><col style="width:22mm"><col style="width:14mm"><col></colgroup>
    <tr><th>반</th><td class="f">${sv ? esc(sv.class_name || '') : ''}</td><th>번호</th><td></td><th>이름</th><td class="f">${sv ? esc(sv.name || '') : ''}</td></tr></table>`;
  const li = (xs) => xs.map((t) => `<li>${esc(t)}</li>`).join('');
  const score = b.total === null ? '' : `<div class="nt-score"><span>점수</span><i></i><em>/ ${b.total}</em></div>`;
  const first = `<header class="hd"><div class="hd-row">${logo}<div class="hd-main"><div class="hd-kicker">${kicker}</div>
      <div class="hd-title">${esc(title)}</div><div class="hd-sub">${esc(name)} &nbsp;|&nbsp; ${ymd}</div></div>${acad}</div>${who}
    <div class="notice nt-notice"><b>${b.head || '유의 사항'}</b><ol>${li(b.notes)}</ol>${score}</div></header>`;
  const running = `<header class="rh"><span>${esc(title)} &nbsp;|&nbsp; ${esc(name)}</span><span class="nm">이름<i>${sv ? esc(sv.name || '') : ''}</i></span></header>`;
  const keyFirst = `<header class="hd"><div class="hd-row">${logo}<div class="hd-main"><div class="hd-kicker">${kicker}</div><div class="hd-title">정답</div>
      <div class="hd-sub">${esc(title)} &nbsp;|&nbsp; ${esc(name)} &nbsp;|&nbsp; ${ymd}</div></div>${acad}</div>
    <div class="notice nt-notice"><b>채점</b><ol>${li(b.keyNotes || [])}</ol></div></header>`;
  const keyRunning = `<header class="rh"><span>${esc(title)} &nbsp;|&nbsp; ${esc(name)} 정답</span><span></span></header>`;
  const footer = `<footer class="foot"><span class="l">이 학습지의 저작권은 ${esc(ac.name || '학원')}에 있으며, 무단 복제와 배포를 금합니다.</span><span class="pg"></span><span class="r">${esc(ac.name || '')}${ac.phone ? ` &nbsp;${esc(ac.phone)}` : ''}</span></footer>`;
  // 글꼴은 글자 묶음마다 따로 받아요. 쓰인 글자를 모두 미리 받아 두어야 잰 높이가 인쇄할 때와 같아요
  const heads = el('div', '', first + running + keyFirst + keyRunning + footer);
  await loadFonts(heads.textContent + b.blocks.concat(b.kblocks || []).map((x) => x.textContent).join('') + '0123456789/~');
  if (my !== renderNo) return;
  book.classList.remove('fit');
  book.style.cssText = '';
  book.innerHTML = '';
  const label = (t, g) => book.appendChild(el('div', `group-label ${g}`, t));
  label(b.kblocks ? `${name}, 학생용 (나눠 줄 것)` : sv ? name : `${name}, 학생에게 나눠 줄 것`, 'g-exam');
  flow(book, 'g-exam', b.blocks, { first, running, footer, wm, maxGap: b.gap, one: b.cols === 1 });
  if (b.kblocks) {
    label(`${name}, 정답 (선생님용)`, 'g-key');
    flow(book, 'g-key', b.kblocks, { first: keyFirst, running: keyRunning, footer, wm, maxGap: b.kgap, one: b.kcols === 1 });
  }
  fitScreen();
  lastOf('');
  document.title = docTitle();
  // 정답이 없는 노트(필기용 강의노트)는 인쇄 단추 하나만
  $('print-exam').textContent = b.kblocks ? '학생용 인쇄' : '인쇄';
  $('print-key').hidden = !b.kblocks;
  $('print-exam').disabled = false;
  $('print-key').disabled = !b.kblocks;
  say(message(b));
  window.__ready = true;
}

// 인쇄 창의 PDF 파일 이름도 되어서 출처를 앞에 써요 (출처로 찾기 쉽게)
function docTitle(what = '') {
  const src = D.lecture.source ? `${D.lecture.source} ` : '';
  const who = D.student && D.student.name ? ` ${D.student.name}` : '';
  return `${src}${D.title} ${NAME[st.kind]}${what === 'key' ? ' 정답' : ''}${who}`;
}

function message(b) {
  const tail = "인쇄 창에서 용지는 A4, 여백은 '없음'이나 '기본값'으로 두면 돼요.";
  if (st.kind === 'board') {
    return D.student
      ? `문장 ${D.sents.length}개예요. 인쇄해서 강의를 보며 선생님 판서를 따라 적어 보세요. 인쇄 창에서 PDF로 저장하면 태블릿 필기 앱에서도 쓸 수 있어요.`
      : `문장 ${D.sents.length}개예요. 판서를 따라 적는 빈 노트라서 정답은 없어요. 학생도 강의 화면에서 바로 열 수 있어요. ${tail}`;
  }
  if (st.kind === 'voc') {
    const old = D.newWords ? '' : ' 예전 엔진으로 만든 대본이라 핵심 단어만 있어요. 대본부터 새로 만들면 단어와 숙어가 20개 넘게 생겨요.';
    return `${b.total}문항이에요.${old} 학생용과 정답을 따로 인쇄하세요. ${tail}`;
  }
  const old = st.kind === 'comp' && st.o.comp.hint === 'chunk' && D.aligned < D.sents.length ? ' 예전 대본은 판서 표시로 덩어리를 나눠요.' : '';
  return `문장 ${b.total}개예요.${old} 학생용과 정답을 따로 인쇄하세요. ${tail}`;
}

// 인쇄할 묶음의 마지막 쪽 뒤에는 쪽을 넘기지 않아요 (빈 종이가 나오지 않게)
function lastOf(what) {
  for (const p of document.querySelectorAll('.page.last')) p.classList.remove('last');
  const ps = document.querySelectorAll(what ? `.page.g-${what}` : '.page');
  if (ps.length) ps[ps.length - 1].classList.add('last');
}
function go(what) {
  document.body.dataset.print = what;
  lastOf(what);
  document.title = docTitle(what);
  setTimeout(() => window.print(), 50);
}

// ------------------------------------------------------------ 위쪽 고르기 막대
function button(cls, text, onClick, attrs = {}) {
  const b = el('button', cls, esc(text));
  b.type = 'button';
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.onclick = onClick;
  return b;
}
function seg(label, value, choices, onPick) {
  const g = el('div', 'nt-g');
  g.appendChild(el('span', '', esc(label)));
  const box = el('div', 'nt-seg');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  for (const [v, t] of choices) box.appendChild(button('', t, () => onPick(v), { 'aria-pressed': String(v === value) }));
  g.appendChild(box);
  return g;
}
function check(label, on, onChange, off = false) {
  const l = el('label', `nt-ck${off ? ' off' : ''}`);
  const i = el('input');
  i.type = 'checkbox';
  i.checked = on && !off;
  i.disabled = off;
  i.onchange = () => onChange(i.checked);
  l.append(i, el('i'), document.createTextNode(label));
  return l;
}
function change(fn) {
  fn(st.o[st.kind]);
  saveOpts();
  ui();
  render();
}
function sentencePicker(k) {
  const all = D.sents.filter((s) => usable(k, s));
  const cur = new Set(picked(k).map((s) => s.n));
  const g = el('div', 'nt-sents');
  g.style.flexBasis = '100%';
  g.appendChild(el('span', '', '문장'));
  for (const s of all) {
    g.appendChild(button('nt-sn', String(s.n), () => {
      if (cur.has(s.n) && cur.size === 1) return say('문장을 하나 이상 골라 주세요.');
      change((o) => {
        const next = new Set(cur);
        if (next.has(s.n)) next.delete(s.n);
        else next.add(s.n);
        o.pick = next.size === all.length ? null : all.filter((x) => next.has(x.n)).map((x) => x.n);
      });
    }, { 'aria-pressed': String(cur.has(s.n)), 'aria-label': `${s.n}번 문장` }));
  }
  if (cur.size < all.length) g.appendChild(button('nt-mini', '모두 고르기', () => change((o) => (o.pick = null))));
  return g;
}

function ui() {
  const tabs = $('tabs');
  tabs.innerHTML = '';
  // 학생은 필기용 강의노트 하나만 보니까 종류 고르기를 숨겨요
  tabs.parentElement.style.display = D.student ? 'none' : '';
  for (const [k, t] of KINDS) {
    const b = button('', t, () => {
      if (st.kind === k) return;
      st.kind = k;
      history.replaceState(history.state, '', `#${st.id}/${k}`);
      saveOpts();
      ui();
      render();
    }, { role: 'tab', 'aria-selected': String(st.kind === k) });
    if (!available(k)) {
      b.disabled = true;
      b.title = k === 'voc' ? '이 강의 대본에는 단어 목록이 없어요' : '이 강의 대본에는 문장이 없어요';
    }
    tabs.appendChild(b);
  }
  const box = $('opts');
  box.innerHTML = '';
  const o = st.o[st.kind];
  if (!available(st.kind)) return;
  if (st.kind === 'voc') {
    box.appendChild(seg('문제', o.mode, [['en', '뜻 쓰기'], ['ko', '영어 쓰기'], ['mix', '섞어서']], (v) => change((x) => (x.mode = v))));
    box.appendChild(check('순서 섞기', o.shuffle, (v) => change((x) => (x.shuffle = v))));
    if (o.shuffle) box.appendChild(button('nt-mini', '다시 섞기', () => change((x) => (x.seed += 1))));
    if (D.hasRel) box.appendChild(check('유의어와 반의어', o.rel, (v) => change((x) => (x.rel = v)), o.mode === 'ko'));
    box.appendChild(check('첫 글자 힌트', o.first, (v) => change((x) => (x.first = v))));
  } else if (st.kind === 'tr') {
    const ck = check('구문 표시 (판서처럼)', o.marks, (v) => change((x) => (x.marks = v)));
    ck.title = '학생용에도 강의 판서처럼 동사 동그라미, 주어 밑줄, 꾸미는 말 괄호를 그려요. 정답에는 늘 그려요';
    box.appendChild(ck);
    box.appendChild(sentencePicker('tr'));
  } else if (st.kind === 'board') {
    box.appendChild(check('해석 쓰는 줄', o.tr, (v) => change((x) => (x.tr = v))));
    const c = check('정리 칸', o.boxes, (v) => change((x) => (x.boxes = v)));
    c.title = '내용 정리, 글의 흐름, 메모, 핵심 단어, 변형 포인트 칸';
    box.appendChild(c);
  } else {
    box.appendChild(seg('보기', o.hint, [['chunk', '덩어리 섞기'], ['word', '단어 섞기'], ['none', '보기 없음']], (v) => change((x) => (x.hint = v))));
    if (o.hint !== 'none') box.appendChild(button('nt-mini', '다시 섞기', () => change((x) => (x.seed += 1))));
    box.appendChild(sentencePicker('comp'));
  }
}

// ------------------------------------------------------------ 시작
async function main() {
  const m = /^(\d+)(?:\/(voc|tr|comp|board))?$/.exec(location.hash.slice(1));
  if (!m) return say('어느 강의의 학습지인지 몰라요. 강의 화면에서 다시 열어 주세요.');
  st.id = Number(m[1]);
  let d;
  try {
    let res = await fetch(`/api/admin/lectures/${st.id}/note`, { credentials: 'same-origin' });
    // 학생은 선생님 주소를 못 열어요. 학생 주소로 필기용 강의노트만 받아요
    if (res.status === 403) res = await fetch(`/api/student/lectures/${st.id}/note`, { credentials: 'same-origin' });
    d = await res.json().catch(() => ({}));
    if (!res.ok) return say(res.status === 401 ? (m[2] === 'board' ? '로그인한 다음 다시 열어 주세요.' : '선생님으로 로그인한 다음 다시 열어 주세요.') : d.error || '학습지를 만들 수 없어요.');
  } catch {
    return say('인터넷 연결을 확인해 주세요.');
  }
  prep(d);
  const saved = loadOpts(st.id);
  st.o = saved.o;
  st.kind = D.student ? 'board' : m[2] || saved.kind || 'voc';
  if (!available(st.kind)) st.kind = KINDS.map(([k]) => k).find(available) || st.kind;
  history.replaceState(history.state, '', `#${st.id}/${st.kind}`);
  $('bar-title').textContent = D.title;
  $('print-exam').onclick = () => go('exam');
  $('print-key').onclick = () => go('key');
  window.addEventListener('afterprint', () => {
    delete document.body.dataset.print;
    lastOf('');
    document.title = docTitle();
  });
  window.addEventListener('resize', fitScreen);
  window.addEventListener('hashchange', () => {
    const h = /^(\d+)\/(voc|tr|comp|board)$/.exec(location.hash.slice(1));
    if (h && Number(h[1]) === st.id && h[2] !== st.kind && available(h[2])) {
      st.kind = h[2];
      ui();
      render();
    } else if (h && Number(h[1]) !== st.id) location.reload();
    else if (h && h[2] !== st.kind) history.replaceState(history.state, '', `#${st.id}/${st.kind}`); // 열 수 없는 학습지 (학생은 강의노트만)
  });
  ui();
  render();
}

main();
