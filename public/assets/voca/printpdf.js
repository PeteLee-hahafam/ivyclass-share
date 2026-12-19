// 단어, 문장 시험지 PDF (A4). 화면 없이 PDF만 만들어요. 결합할 때 그대로 옮겨 써요.
// 글꼴: 우리말 Pretendard(자주 쓰는 한글 2,350자), 영어 Source Serif 4. 둘 다 SIL OFL.
import { rnd, shuffle, dueOf, ret, wrongStats, hash, itemView, isIdmKey } from './core.js';

// 문항 글: 낸 시험을 인쇄할 때(fixed) 숙어 문항은 사본(snap)만 써요 (설계 stage3 6-1). 사본이 없으면 null 이라 그 문항은 빠지고 화면이 알려요.
// 새로 뽑는 종이 시험지(fixed 아님)는 지금 색인 그대로예요
export const viewOf = (it, index) => (it.snap ? itemView(it, index) : isIdmKey(it.k) && it.fixed ? null : index.map.get(it.k));

export const FONT_FILES = {
  ko: '/assets/voca/fonts/Pretendard-Regular-ko.ttf',
  koB: '/assets/voca/fonts/Pretendard-Bold-ko.ttf',
  en: '/assets/voca/fonts/SourceSerif4-Regular-latin.ttf',
  enB: '/assets/voca/fonts/SourceSerif4-SemiBold-latin.ttf',
};

// ------------------------------------------------------------ 문제 고르기
// 단어 t: mean(영어 보고 뜻 쓰기) word(뜻 보고 영어 쓰기) choice(영어 보고 뜻 고르기, 앱 시험 c) rchoice(뜻 보고 영어 고르기, 앱 시험 r)
// 문장 t: tr(영어 보고 해석 쓰기) wr(우리말 보고 영작, hint 는 섞은 덩어리)
const wordType = (mode, i) => (mode === 'mix' ? (i % 2 ? 'word' : 'mean') : mode);
const sentType = (mode, i) => (mode === 'mix' ? (i % 2 ? 'wr' : 'tr') : mode);
// 책 선택형(동의어와 반의어 4·5부)은 고른 종류와 상관없이 책 문항 그대로 내요. 앱 시험(core testItem)과 같은 규칙이에요 (GPT #1124)
const mqOpts = (m) => m.opts.map((t, i) => ({ t, ok: i === m.ans }));
const wordItem = (k, t, index) => { const x = index.map.get(k); return x && x.mq ? { t: 'mq', k, opts: mqOpts(x.mq) } : { t, k }; };
function sentItem(k, t, index, seed) {
  const it = { t, k };
  if (t === 'wr') { const x = index.map.get(k); it.hint = shuffle(x.chunks.map((c) => c.e.replace(/[,.;:?!]+$/, '')), rnd(hash(k) ^ seed)); }
  return it;
}
export function pickClassItems({ keys, index, n, mode, seed }) {
  const pool = shuffle([...new Set(keys)].filter((k) => index.map.has(k)), rnd(seed));
  return pool.slice(0, n).map((k, i) => wordItem(k, wordType(mode, i), index));
}
export function pickSentItems({ keys, index, n, mode, seed }) {
  const pool = shuffle([...new Set(keys)].filter((k) => index.map.has(k)), rnd(seed));
  return pool.slice(0, n).map((k, i) => sentItem(k, sentType(mode, i), index, seed));
}

// 학생마다: 복습할 때가 된 단어, 자주 틀린 단어, 기억이 약한 단어 차례로
export function pickPersonalItems({ stu, index, day, n, mode, seed }) {
  const cards = stu.cards || {};
  const learned = index.order.filter((k) => cards[k] && cards[k].s > 0);
  const scored = learned.map((k) => {
    const c = cards[k];
    const lapses = (c.hist || []).filter((h) => h[1] !== 1).length;
    const due = dueOf(c) <= day + 1;
    return { k, score: (due ? 0 : 10) + ret(c, day) - lapses * 0.08 };
  }).sort((a, b) => a.score - b.score);
  return shuffle(scored.slice(0, n).map((x) => x.k), rnd(seed)).map((k, i) => wordItem(k, wordType(mode, i), index));
}

// 학생마다 틀린 것만: 아직 못 고친 것, 많이 틀린 것부터
export function pickMissItems({ stu, index, day, n, mode, seed, track = 'w' }) {
  const cards = (track === 's' ? stu.scards : stu.cards) || {};
  const keys = wrongStats(cards, index, day).map((x) => x.k).slice(0, n);
  return shuffle(keys, rnd(seed)).map((k, i) => (track === 's' ? sentItem(k, sentType(mode, i), index, seed) : wordItem(k, wordType(mode, i), index)));
}

// 학생 앱으로 낸 시험을 종이로 (문제 그대로)
export function itemsFromTest(test) {
  if (test.track === 's') return test.items.map((it) => (it.t === 'tc' ? { t: 'tr', k: it.k } : { t: 'wr', k: it.k, hint: null }));
  // 사본(snap)을 떨어뜨리지 않아요. 숙어 문항은 fixed 로 표시해 지금 색인으로 되돌아가지 않게 해요
  const keep = (it) => (isIdmKey(it.k) ? { fixed: true, ...(it.snap ? { snap: it.snap } : {}) } : {});
  // 앱의 영어 고르기(r)는 뜻을 보고 영어를 고르는 문제예요. 종이에서도 같은 방향(rchoice)으로 내요 (GPT PR603: 예전에는 영어를 문제로 보여 답이 드러났어요)
  // 책 선택형(mq)은 따로 찍어요: 지시문, 원문(표시한 말은 굵게), 보기 전체를 줄을 바꿔 넣어요 (GPT #1124: 예전에는 choice 로 바뀌어 '골라 쓰기 001'만 찍혔어요)
  return test.items.map((it) => (it.t === 'mq' ? { t: 'mq', k: it.k, opts: it.opts || [], ...keep(it) } : it.opts ? { t: it.t === 'r' ? 'rchoice' : 'choice', k: it.k, opts: it.opts, ...keep(it) } : { t: 'word', k: it.k, ...keep(it) }));
}

export function answerOf(it, x) {
  if (it.t === 'mean' || it.t === 'tr') return x.ko;
  if (it.t === 'choice' || it.t === 'rchoice' || it.t === 'mq') { const i = it.opts.findIndex((o) => o.ok); return i < 0 ? '' : `${'①②③④'[i]} ${it.opts[i].t}`; }
  return x.en;
}

// ------------------------------------------------------------ PDF 만들기
const PAGE = [595.28, 841.89];
const ML = 44, MR = 44, MT = 46, MB = 54;
const CW = PAGE[0] - ML - MR;

export async function makePdf({ PDFLib, fontkit, fontBytes, sheets, academy = '아이비클래스', key = true, hint = false }) {
  const { PDFDocument, rgb } = PDFLib;
  const C = { ink: rgb(0.09, 0.125, 0.106), ink2: rgb(0.23, 0.27, 0.25), muted: rgb(0.41, 0.45, 0.43), line: rgb(0.74, 0.77, 0.75), soft: rgb(0.93, 0.945, 0.925), board: rgb(0.118, 0.227, 0.184), white: rgb(1, 1, 1) };
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(sheets.length === 1 ? sheets[0].title : `${sheets[0].title} (학생별 ${sheets.length}장)`);
  doc.setCreator(academy);
  doc.setProducer(academy);
  const F = {}, G = {};
  for (const k of ['ko', 'koB', 'en', 'enB']) {
    // 한글 글꼴은 통째로 넣어요 (나눠 넣으면 글자가 빠지는 문제가 있어요). 영어 글꼴만 쓴 글자만 넣어요
    F[k] = await doc.embedFont(fontBytes[k], { subset: k === 'en' || k === 'enB' });
    G[k] = fontkit.create(fontBytes[k]);
  }
  // 글꼴에 없는 글자는 비슷한 것으로 바꾸거나 ?로 찍어요 (빈 네모가 찍히지 않게)
  const SWAP = { '―': '—', ' ': ' ', ' ': ' ' };
  const clean = (s, f) => {
    let out = '';
    for (const ch of String(s == null ? '' : s)) {
      const c = SWAP[ch] || ch;
      out += G[f].hasGlyphForCodePoint(c.codePointAt(0)) ? c : '?';
    }
    return out;
  };
  const W = (s, f, size) => F[f].widthOfTextAtSize(clean(s, f), size);
  const T = (p, s, x, y, size, f, color = C.ink) => { const t = clean(s, f); if (t) p.drawText(t, { x, y, size, font: F[f], color }); };
  const fit = (s, f, size, maxW) => {
    let t = clean(s, f);
    if (F[f].widthOfTextAtSize(t, size) <= maxW) return t;
    while (t.length > 1 && F[f].widthOfTextAtSize(t + '…', size) > maxW) t = t.slice(0, -1);
    return t + '…';
  };
  // 줄 바꾸기 (우리말은 띄어쓰기에서, 너무 긴 낱말은 글자에서)
  const wrap = (s, f, size, maxW) => {
    const words = clean(s, f).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? cur + ' ' + w : w;
      if (F[f].widthOfTextAtSize(next, size) <= maxW) { cur = next; continue; }
      if (cur) lines.push(cur);
      if (F[f].widthOfTextAtSize(w, size) <= maxW) { cur = w; continue; }
      let part = '';
      for (const ch of w) { if (F[f].widthOfTextAtSize(part + ch, size) > maxW) { lines.push(part); part = ch; } else part += ch; }
      cur = part;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  };

  // 굵게 표시할 곳이 있는 영어 글 줄 바꾸기. 표시는 학생 화면(MqStem)과 같게 marks 를 앞에서부터 차례로 찾아요
  const markRuns = (s, marks) => {
    const str = clean(s, 'en'), bold = new Array(str.length).fill(false);
    let at = 0;
    for (const m of marks || []) {
      const i = m ? str.indexOf(m, at) : -1;
      if (i < 0) continue;
      for (let j = i; j < i + m.length; j++) bold[j] = true;
      at = i + m.length;
    }
    return { str, bold };
  };
  const wrapRich = (s, marks, size, maxW) => {
    const { str, bold } = markRuns(s, marks);
    const words = [];
    let cur = null;
    for (let i = 0; i < str.length; i++) {
      if (/\s/.test(str[i])) { cur = null; continue; }
      if (!cur) { cur = []; words.push(cur); }
      const b = bold[i], last = cur[cur.length - 1];
      if (last && last.b === b) last.t += str[i]; else cur.push({ t: str[i], b });
    }
    const wOf = (segs) => segs.reduce((a, g) => a + F[g.b ? 'enB' : 'en'].widthOfTextAtSize(g.t, size), 0);
    const sp = F.en.widthOfTextAtSize(' ', size);
    const lines = [];
    let line = [], lw = 0;
    for (const w of words) {
      const ww = wOf(w);
      if (line.length && lw + sp + ww > maxW) { lines.push(line); line = []; lw = 0; }
      if (line.length) { line.push({ t: ' ', b: false }); lw += sp; }
      line.push(...w); lw += ww;
    }
    if (line.length) lines.push(line);
    return lines.length ? lines : [[]];
  };
  const drawRich = (p, segs, x, y, size) => {
    for (const g of segs) { const f = g.b ? 'enB' : 'en'; if (g.t.trim()) p.drawText(g.t, { x, y, size, font: F[f], color: C.ink }); x += F[f].widthOfTextAtSize(g.t, size); }
  };

  const ctx = { page: null, y: 0, sheet: null };
  const newPage = (cont) => {
    ctx.page = doc.addPage(PAGE);
    ctx.y = PAGE[1] - MT;
    if (cont && ctx.sheet) {
      const s = ctx.sheet;
      T(ctx.page, `${s.title}${s.student ? `, ${s.student}` : ''} (이어서)`, ML, ctx.y - 9, 8.5, 'ko', C.muted);
      ctx.page.drawLine({ start: { x: ML, y: ctx.y - 16 }, end: { x: PAGE[0] - MR, y: ctx.y - 16 }, thickness: 0.6, color: C.line });
      ctx.y -= 30;
    }
  };
  const ensure = (h) => { if (ctx.y - h < MB) newPage(true); };
  const box = (p, x, y, w, h) => p.drawRectangle({ x, y, width: w, height: h, borderColor: C.ink2, borderWidth: 0.8, color: C.white });
  const num = (p, n, x, y) => {
    p.drawCircle({ x, y, size: 7.6, borderColor: C.board, borderWidth: 1 });
    const s = String(n);
    const size = s.length > 2 ? 6.4 : 7.6;
    T(p, s, x - W(s, 'koB', size) / 2, y - size * 0.36, size, 'koB', C.board);
  };

  const header = (s, total) => {
    const p = ctx.page;
    const y = ctx.y;
    T(p, `${academy}, ${s.className}`, ML, y - 9, 8.5, 'ko', C.muted);
    T(p, fit(s.title, 'koB', 17, CW - 230), ML, y - 32, 17, 'koB');
    T(p, s.sub, ML, y - 48, 8.8, 'ko', C.muted);
    const right = PAGE[0] - MR, bh = 26, by = y - 44;
    const sw = 78, nw = 128;
    box(p, right - sw, by, sw, bh);
    T(p, '점수', right - sw + 7, by + 9, 8, 'ko', C.muted);
    const tt = `/ ${total}`;
    T(p, tt, right - 7 - W(tt, 'ko', 10), by + 8.5, 10, 'ko', C.ink2);
    box(p, right - sw - 8 - nw, by, nw, bh);
    T(p, '이름', right - sw - 8 - nw + 7, by + 9, 8, 'ko', C.muted);
    if (s.student) T(p, fit(s.student, 'koB', 11.5, nw - 40), right - sw - 8 - nw + 32, by + 8.5, 11.5, 'koB');
    p.drawLine({ start: { x: ML, y: y - 60 }, end: { x: right, y: y - 60 }, thickness: 1.6, color: C.board });
    ctx.y = y - 76;
  };
  const section = (letter, title, note) => {
    ensure(70);
    const p = ctx.page, y = ctx.y;
    p.drawRectangle({ x: ML, y: y - 12, width: 15, height: 15, color: C.board });
    T(p, letter, ML + 7.5 - W(letter, 'koB', 9) / 2, y - 8.6, 9, 'koB', C.white);
    T(p, title, ML + 22, y - 9, 11, 'koB');
    if (note) T(p, note, ML + 22 + W(title, 'koB', 11) + 8, y - 9, 8.6, 'ko', C.muted);
    ctx.y = y - 26;
  };

  // 책 선택형: 한 줄 전체를 써요. 지시문, 원문(표시한 말 굵게), 보기(짧으면 두 줄 두 칸, 길면 한 줄에 하나씩 줄 바꿈). 글자를 줄이거나 자르지 않아요
  const MQW = CW - 22;
  const mqLayout = (it, w) => {
    const m = w.mq || {};
    const ask = wrap(m.ask || '', 'ko', 9.4, MQW);
    const stem = wrapRich(m.stem || '', m.marks, 10.8, MQW);
    const ow = (MQW - 10) / 2;
    const grid = it.opts.length > 1 && it.opts.every((o) => W(o.t, 'en', 10.2) <= ow - 18);
    const opts = it.opts.map((o) => wrap(o.t, 'en', 10.2, grid ? ow - 18 : MQW - 18));
    const optH = grid ? Math.ceil(opts.length / 2) * 16 : opts.reduce((a, ls) => a + ls.length * 14 + 3, 0);
    const h = 13 + (ask.length - 1) * 12.5 + 8 + stem.length * 15.5 + 6 + optH + 8;
    return { ask, stem, opts, grid, ow, h };
  };
  const drawMq = (it, w, n) => {
    const L = mqLayout(it, w);
    ensure(L.h + 4);
    const p = ctx.page, px = ML + 22;
    let y = ctx.y;
    num(p, n, ML + 7.6, y - 9.5);
    L.ask.forEach((ln, i) => T(p, ln, px, y - 13 - i * 12.5, 9.4, 'ko', C.ink2));
    y -= 13 + (L.ask.length - 1) * 12.5 + 8;
    L.stem.forEach((segs, i) => drawRich(p, segs, px, y - 11 - i * 15.5, 10.8));
    y -= L.stem.length * 15.5 + 6;
    if (L.grid) {
      L.opts.forEach((ls, j) => {
        const ox = px + (j % 2) * (L.ow + 10), oy = y - 11 - Math.floor(j / 2) * 16;
        T(p, '①②③④⑤'[j], ox, oy, 10, 'ko', C.ink2);
        T(p, ls[0], ox + 16, oy, 10.2, 'en');
      });
      y -= Math.ceil(L.opts.length / 2) * 16;
    } else {
      L.opts.forEach((ls, j) => {
        T(p, '①②③④⑤'[j], px, y - 11, 10, 'ko', C.ink2);
        ls.forEach((ln, i) => T(p, ln, px + 16, y - 11 - i * 14, 10.2, 'en'));
        y -= ls.length * 14 + 3;
      });
    }
    ctx.y = y - 8;
    p.drawLine({ start: { x: ML, y: ctx.y + 3 }, end: { x: PAGE[0] - MR, y: ctx.y + 3 }, thickness: 0.4, color: C.line, dashArray: [1.5, 2] });
    ctx.y -= 4;
  };

  const colGap = 26, colW = (CW - colGap) / 2;
  const promptW = colW * 0.5 - 20;
  const itemH = (it, w) => {
    if (it.t === 'choice' || it.t === 'rchoice') return 50;
    if (it.t === 'word') return Math.max(24, wrap(w.ko, 'ko', 10, promptW).length * 13 + 11);
    return 24;
  };
  const drawWordItem = (it, w, n, x, y, h) => {
    const p = ctx.page;
    num(p, n, x + 7.6, y - 9.5);
    const px = x + 22;
    if (it.t === 'choice' || it.t === 'rchoice') {
      const r = it.t === 'rchoice'; // 뜻을 문제로, 영어를 보기로
      if (r) T(p, fit(w.ko, 'koB', 11.5, colW - 24), px, y - 13, 11.5, 'koB');
      else T(p, fit(w.en, 'enB', 12.5, colW - 24), px, y - 13, 12.5, 'enB');
      const ow = (colW - 22) / 2;
      it.opts.forEach((o, j) => {
        const ox = px + (j % 2) * ow, oy = y - 30 - Math.floor(j / 2) * 14;
        T(p, '①②③④'[j], ox, oy, 9.2, 'ko', C.ink2);
        T(p, fit(o.t, r ? 'en' : 'ko', 9.2, ow - 16), ox + 12, oy, 9.2, r ? 'en' : 'ko', C.ink2);
      });
    } else {
      if (it.t === 'mean') T(p, fit(w.en, 'enB', 12.5, promptW), px, y - 13.5, 12.5, 'enB');
      else wrap(w.ko, 'ko', 10, promptW).forEach((ln, i) => T(p, ln, px, y - 13 - i * 13, 10, 'ko'));
      const lx = px + promptW + 6, ly = y - 15.5;
      let sx = lx;
      if (it.t === 'word' && hint) { T(p, w.en.charAt(0), lx, ly + 2.5, 11, 'en', C.muted); sx = lx + W(w.en.charAt(0), 'en', 11) + 2; }
      p.drawLine({ start: { x: sx, y: ly }, end: { x: x + colW, y: ly }, thickness: 0.7, color: C.ink2 });
    }
    p.drawLine({ start: { x, y: y - h + 1 }, end: { x: x + colW, y: y - h + 1 }, thickness: 0.4, color: C.line, dashArray: [1.5, 2] });
  };

  // 문장 문제: tr 영어 보고 해석 쓰기, wr 우리말 보고 영작 (hint: 차례를 섞은 덩어리 보기)
  const drawSent = (it, x, n) => {
    const maxW = CW - 22;
    const isTr = it.t === 'tr';
    const pf = isTr ? 'en' : 'ko', ps = isTr ? 10.8 : 10.4, lead = isTr ? 15.5 : 15;
    const lines = wrap(isTr ? x.en : x.ko, pf, ps, maxW);
    const hl = !isTr && hint && it.hint && it.hint.length ? wrap(it.hint.join('  /  '), 'en', 9.2, maxW - 16) : [];
    const rules = isTr ? Math.max(2, Math.ceil(x.ko.length / 40)) : Math.max(2, Math.ceil(x.en.length / 62));
    const gap = 23;
    const bh = hl.length ? hl.length * 12.5 + 7 : 0;
    const h = 13 + (lines.length - 1) * lead + (bh ? bh + 8 : 0) + rules * gap + 10;
    ensure(h + 4);
    const p = ctx.page;
    let y = ctx.y;
    num(p, n, ML + 7.6, y - 9.5);
    lines.forEach((ln, i) => T(p, ln, ML + 22, y - 13 - i * lead, ps, pf));
    y -= 13 + (lines.length - 1) * lead;
    if (bh) {
      p.drawRectangle({ x: ML + 22, y: y - 8 - bh, width: maxW, height: bh, color: C.soft });
      hl.forEach((ln, i) => T(p, ln, ML + 30, y - 8 - 11 - i * 12.5, 9.2, 'en', C.ink2));
      y -= bh + 8;
    }
    for (let r = 0; r < rules; r++) {
      const ly = y - gap * (r + 1) + 4;
      p.drawLine({ start: { x: ML + 22, y: ly }, end: { x: PAGE[0] - MR, y: ly }, thickness: 0.6, color: C.line });
    }
    ctx.y = y - rules * gap - 10;
  };

  for (const s of sheets) {
    ctx.sheet = s;
    newPage(false);
    header(s, s.items.length);
    let n = 1;
    if (s.track === 's') {
      const hasTr = s.items.some((x) => x.t === 'tr'), hasWr = s.items.some((x) => x.t === 'wr');
      const how = [hasTr && '영어 문장은 우리말로 해석하고', hasWr && `우리말은 영어 문장으로 쓰세요${hint ? ' (덩어리 보기는 차례를 섞었어요)' : ''}`].filter(Boolean).join(', ');
      section('A', '문장', how);
      for (const it of s.items) { const x = s.index.map.get(it.k); if (x) { drawSent(it, x, n); n++; } }
      continue;
    }
    const words = s.items;
    const hasMean = words.some((x) => x.t === 'mean'), hasWord = words.some((x) => x.t === 'word'), hasChoice = words.some((x) => x.t === 'choice'), hasRChoice = words.some((x) => x.t === 'rchoice'), hasMq = words.some((x) => x.t === 'mq');
    const how = [hasMean && '영어는 뜻을 쓰고', hasWord && `우리말은 영어로 쓰세요${hint ? ' (첫 글자는 적어 두었어요)' : ''}`, hasChoice && '알맞은 뜻을 고르세요', hasRChoice && '뜻에 맞는 영어를 고르세요', hasMq && '책 문항은 지시대로 고르세요'].filter(Boolean).join(', ');
    section('A', '단어', how);
    // 차례는 앱 시험과 같게 두고, 책 선택형은 한 줄 전체에, 나머지는 두 칸에 둘씩 찍어요
    for (let i = 0; i < words.length;) {
      const a = words[i];
      if (a.t === 'mq') { drawMq(a, viewOf(a, s.index), n); n++; i++; continue; }
      const b = words[i + 1] && words[i + 1].t !== 'mq' ? words[i + 1] : null;
      i += b ? 2 : 1;
      const wa = viewOf(a, s.index), wb = b ? viewOf(b, s.index) : null;
      const h = Math.max(itemH(a, wa), b ? itemH(b, wb) : 0);
      ensure(h + 4);
      drawWordItem(a, wa, n, ML, ctx.y, h);
      if (b) drawWordItem(b, wb, n + 1, ML + colW + colGap, ctx.y, h);
      n += b ? 2 : 1;
      ctx.y -= h + 6;
    }
  }

  // 정답 (맨 뒤에 모아서)
  if (key) {
    ctx.sheet = null;
    newPage(false);
    T(ctx.page, `${academy}, ${sheets[0].className}`, ML, ctx.y - 9, 8.5, 'ko', C.muted);
    T(ctx.page, `정답  ${sheets.length === 1 ? sheets[0].title : `${sheets[0].title} (학생별)`}`, ML, ctx.y - 31, 15, 'koB');
    ctx.page.drawLine({ start: { x: ML, y: ctx.y - 42 }, end: { x: PAGE[0] - MR, y: ctx.y - 42 }, thickness: 1.2, color: C.board });
    ctx.y -= 58;
    const cols = 3, gap = 14, kw = (CW - gap * (cols - 1)) / cols, rowH = 14.5;
    for (const s of sheets) {
      if (sheets.length > 1) { ensure(36); T(ctx.page, s.student || s.title, ML, ctx.y - 10, 10.5, 'koB'); ctx.y -= 18; }
      if (s.track === 's') {
        s.items.forEach((it, i) => {
          const x = s.index.map.get(it.k);
          if (!x) return;
          const isEn = it.t === 'wr';
          const ls = wrap(answerOf(it, x), isEn ? 'en' : 'ko', 9.4, CW - 22);
          ensure(ls.length * 13 + 6);
          T(ctx.page, `${i + 1}.`, ML, ctx.y - 10, 8.6, 'koB', C.board);
          ls.forEach((ln, j) => T(ctx.page, ln, ML + 22, ctx.y - 10 - j * 13, 9.4, isEn ? 'en' : 'ko'));
          ctx.y -= ls.length * 13 + 5;
        });
        ctx.y -= 10;
        continue;
      }
      const rows = Math.ceil(s.items.length / cols);
      for (let r = 0; r < rows; r++) {
        ensure(rowH + 2);
        for (let c = 0; c < cols; c++) {
          const i = r + c * rows;
          const it = s.items[i];
          if (!it) continue;
          const w = viewOf(it, s.index);
          const x = ML + c * (kw + gap);
          T(ctx.page, `${i + 1}.`, x, ctx.y - 10, 8.6, 'koB', C.board);
          const isEn = it.t === 'word';
          // 책 선택형 보기가 긴 문장이면 잘린 글 대신 번호만 적어요 (번호가 곧 답이에요)
          let a = answerOf(it, w);
          if (it.t === 'mq' && W(a, 'ko', 9.2) > kw - 22) a = a.split(' ')[0];
          T(ctx.page, fit(a, isEn ? 'enB' : 'ko', 9.2, kw - 22), x + 20, ctx.y - 10, 9.2, isEn ? 'enB' : 'ko');
        }
        ctx.y -= rowH;
      }
      ctx.y -= 10;
    }
  }

  // 쪽 번호
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const t = `${i + 1} / ${pages.length}`;
    T(p, t, PAGE[0] / 2 - W(t, 'ko', 8) / 2, MB - 26, 8, 'ko', C.muted);
    T(p, academy, ML, MB - 26, 8, 'ko', C.muted);
  });
  return doc.save();
}
