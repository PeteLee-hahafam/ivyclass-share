// 종이(A4) 인쇄 화면이 같이 쓰는 도구: 쪽 나누기(단 흘리기), 좁은 화면 맞추기, 글꼴 미리 받기
// print.html(시험지, 숙제지)과 note.html(학습지)이 써요
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

// ------------------------------------------------------------ 쪽 나누기
export function layoutChoices(root) {
  for (const ch of root.querySelectorAll('.ch[data-auto]')) {
    for (const k of ['c5', 'c3', 'c2', 'c1']) {
      ch.classList.remove('c5', 'c3', 'c2', 'c1');
      ch.classList.add(k);
      if (k === 'c1') break;
      if (![...ch.querySelectorAll('.ct')].some((t) => t.scrollWidth > t.clientWidth + 0.5)) break;
    }
  }
}

export function fits(c) {
  const last = c.lastElementChild;
  return !last || last.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 0.5;
}

// blocks 를 쪽마다 두 단(one 이면 한 단)에 차례로 흘려 담아요. maxGap 은 단을 채우려고 문항 사이를 벌릴 수 있는 최대 폭(px)
export function flow(book, group, blocks, { first, running, footer, wm, maxGap = 34, one: single = false, splitWide }) {
  const pages = [];
  let cols = [];
  let ci = 0;
  const newPage = (one = single) => {
    const p = el('section', `page ${group}`);
    p.innerHTML = (pages.length ? running : first) + `<div class="cols${one ? ' one' : ''}"><div class="col"></div>${one ? '' : '<div class="col"></div>'}</div>` + footer + wm;
    book.appendChild(p);
    pages.push(p);
    cols = [...p.querySelectorAll('.col')];
    ci = 0;
  };
  const col = () => cols[ci];
  const next = () => {
    if (ci < cols.length - 1) ci++;
    else newPage();
  };
  const takeKeep = () => {
    const carry = [];
    while (col().lastElementChild && col().lastElementChild.classList.contains('keep')) carry.unshift(col().removeChild(col().lastElementChild));
    return carry;
  };
  newPage();
  for (const b of blocks) {
    const wasEmpty = !col().children.length;
    col().appendChild(b);
    layoutChoices(b);
    if (fits(col())) continue;
    if (!wasEmpty) {
      // 다음 단으로 (바로 앞의 영역 머리도 같이)
      col().removeChild(b);
      const carry = takeKeep();
      if (col().children.length) next();
      for (const c of carry) col().appendChild(c);
      col().appendChild(b);
      layoutChoices(b);
      if (fits(col())) continue;
    }
    // 빈 단에도 안 들어가면 글자를 조금 줄이고, 그래도 넘치면 그 문제만 한 쪽 전체 너비로
    b.classList.add('tight');
    layoutChoices(b);
    if (fits(col())) continue;
    col().removeChild(b);
    const carry = takeKeep();
    // 아무 문항도 없는 첫 쪽은 통째로 넓혀서 이름 칸과 유의 사항을 보존해요.
    const keepPage = splitWide && pages.length === 1 && cols.length === 2 && cols.every((c) => !c.children.length);
    if (keepPage) {
      cols[0].parentElement.classList.add('one');
      cols[1].remove();
      cols = [cols[0]];
      ci = 0;
    } else {
      newPage(true);
    }
    for (const c of carry) col().appendChild(c);
    col().appendChild(b);
    layoutChoices(b);
    if (fits(col())) {
      if (keepPage) continue;
    } else if (splitWide?.(b, col(), () => { newPage(true); return col(); })) {
      continue;
    }
    newPage();
  }
  // 단을 채우게 문항 사이를 고르게 벌려요 (마지막 단은 그대로)
  const all = pages.flatMap((p) => [...p.querySelectorAll('.col')]);
  const used = all.filter((c) => c.children.length);
  const last = used[used.length - 1];
  for (const c of all) {
    if (c === last || c.children.length < 2) continue;
    const kids = [...c.children];
    const free = c.getBoundingClientRect().bottom - kids[kids.length - 1].getBoundingClientRect().bottom;
    const gaps = kids.slice(0, -1).filter((k) => !k.classList.contains('keep'));
    if (free <= 1 || !gaps.length) continue;
    const add = Math.min(free / gaps.length, maxGap);
    for (const k of gaps) k.style.marginBottom = `${(parseFloat(getComputedStyle(k).marginBottom) || 0) + add}px`;
  }
  // 빈 쪽은 지워요 (한 쪽 전체 너비 문제 뒤에 남은 쪽)
  for (const p of pages.slice()) {
    if (![...p.querySelectorAll('.col')].some((c) => c.children.length) && pages.length > 1) {
      p.remove();
      pages.splice(pages.indexOf(p), 1);
    }
  }
  pages.forEach((p, i) => (p.querySelector('.pg').textContent = `${i + 1} / ${pages.length}`));
  return pages;
}

// 좁은 화면: 쪽을 다시 나누지 않고 통째로 줄여서 보여 줘요 (글자 크기를 줄이면 줄바꿈이 달라져 인쇄와 어긋나요)
export function fitScreen() {
  const book = $('book');
  const page = book.querySelector('.page');
  if (!page) return;
  book.classList.remove('fit');
  book.style.cssText = '';
  const w = page.offsetWidth;
  const room = document.documentElement.clientWidth - 16;
  if (room >= w) return;
  const k = room / w;
  book.classList.add('fit');
  book.style.width = `${w}px`;
  book.style.marginLeft = '8px';
  book.style.transform = `scale(${k})`;
  book.style.marginBottom = `${-book.offsetHeight * (1 - k)}px`;
}

const FONTS = ['400 10pt "Noto Serif P"', '600 10pt "Noto Serif P"', '700 10pt "Noto Serif P"', 'italic 400 10pt "Noto Serif P"', '500 10pt "Noto Serif KR Variable"', '700 10pt "Pretendard Variable"'];
export async function loadFonts(text) {
  const t = [...new Set(String(text).replace(/\s+/g, ''))].join('') + 'Aa①②③④⑤';
  await Promise.all(FONTS.map((f) => document.fonts.load(f, t))).catch(() => {});
  await document.fonts.ready;
}

export function say(t) {
  $('msg').textContent = t;
}
