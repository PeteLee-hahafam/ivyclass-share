// 아이비 그래머 인쇄 (gprint.html#문제지번호/문서): 문제지, 시험지, 정답지, 개념 정리
// 선생님만 열 수 있어요(/api/admin/gr). 네 문서 모두 만든 문제지의 문항 차례를 그대로 써요 (따로 다시 뽑지 않아요).
// 문제지와 시험지에는 출처를 넣지 않아요. 정답지에는 원본 정답 미확인과 같은 단원 해설 참고를 그대로 적어요
import { ownPatch, withSecond, mergeTxt } from './own.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DOCS = [
  ['paper', '문제지'],
  ['exam', '시험지'],
  ['key', '정답지'],
  ['concepts', '개념 정리'],
];
const KIND = { ivy: '직접 만든 문제', concept_writing: '개념과 쓰기', grammar_problems: '문제집', grammar_problem_and_concept: '개념과 문제' };
// 정답 표시 (admin.js 의 KEY_TAG 와 같아요)
const KEY_TAG = {
  own: ['직접 만든 정답', ''], ok: ['선생님 확인', ''], edit: ['선생님이 고친 정답', ''], src: ['원본 해설에서', ''], ai2: ['AI 두 번 같음', 'unit'], ai3: ['AI 셋 중 둘', 'unit'], ai4: ['AI 네 번째 판정', 'unit'], ai5: ['AI 다섯 번째 판정', 'unit'],
  ai1: ['AI 한 번', 'none'], check: ['확인 필요', 'none'], fail: ['아직 못 풂', 'none'],
};
const partLine = (p) => `${p[0] ? `${p[0]} ` : ''}${p[2]}${p[4] ? ` (${p[4]})` : ''}`;
function keyOf(id) {
  const f = S.fix && S.fix.get(id);
  const k = S.key && S.key[id];
  if (f) return { tag: f.kind, parts: f.parts, work: f.work || (k ? k[2] : '') };
  if (k) return { tag: k[0], parts: k[1], work: k[2] };
  return null;
}
const SLICE = 930; // 키가 큰 해설 그림은 이 높이(화면 px)쯤에서 빈 줄을 찾아 나눠요 (A4 한 쪽 안)
const HALF = 420; // 번호까지 이 너비(화면 px) 안이면 한 줄에 둘 (A4 본문 너비 약 710px)

let S = null; // { info, set, cat, Q: Map, cards, C: Map, sol, src }
const files = new Map();

async function getJson(url) {
  const r = await fetch(url, { credentials: 'same-origin', headers: { 'X-Ivy': '1' } });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error((d && d.error) || '불러오지 못했어요.');
  return d;
}
function data(name) {
  const f = S.info.state.files[name];
  if (!f) return Promise.resolve(ownPatch(name, null));
  if (!files.has(name)) files.set(name, getJson(`/api/admin/gr/d/${name}?h=${f.h}`).then((d) => ownPatch(name, d)));
  return files.get(name);
}

const parse = () => {
  const [id, doc] = location.hash.replace(/^#/, '').split('/');
  return { id: Number(id) || 0, doc: DOCS.some((d) => d[0] === doc) ? doc : 'paper' };
};

// 문제은행 앱의 pure_scope 와 같아요: 같은 묶음의 다른 세부 개념이 섞이지 않은 카드
function pureOf(cat) {
  const C = new Map(cat.concepts.map((c) => [c.id, c]));
  const anc = (id) => {
    const out = new Set();
    let c = id;
    while (C.get(c) && C.get(c).parent_id && !out.has(C.get(c).parent_id)) {
      c = C.get(c).parent_id;
      out.add(c);
    }
    return out;
  };
  return (id, ids) => {
    const c = C.get(id);
    if (!c) return true;
    const ok = new Set([id, ...anc(id)]);
    for (const x of cat.concepts) if (anc(x.id).has(id)) ok.add(x.id);
    return !ids.some((x) => C.get(x) && C.get(x).group_id === c.group_id && !ok.has(x));
  };
}

function head(docName, sub, who) {
  const a = S.info.academy || {};
  return `<header class="gp-head">
    <div class="gp-ac">${a.logo ? `<img src="${esc(a.logo)}" alt="">` : ''}<span>${esc(a.name || '')}</span></div>
    <h1>${esc(S.set.title)}</h1>
    <div class="gp-sub">${esc(docName)}${sub ? `, ${esc(sub)}` : ''}</div>
    ${who ? '<div class="gp-who"><span>반 <i></i></span><span>이름 <i></i></span><span>점수 <i></i></span></div>' : ''}
  </header>${S.set.opts.note && (who || docName === '문제지') ? `<div class="gp-note">${esc(S.set.opts.note)}</div>` : ''}`;
}

const scale = () => Number($('scale').value) || 0.565;
const imgW = (w, k = 1) => (w ? Math.round(w * scale() * k) : 0);
function img(cls, h, w, ht, k = 1) {
  if (!h) return '<div class="gp-missing">그림이 없어요</div>';
  const W = imgW(w, k);
  return `<img src="/media/gr/${cls}/${h}" alt="" ${W ? `style="width:${W}px"` : ''} ${w && ht ? `width="${w}" height="${ht}"` : ''} data-wait="1">`;
}
// 키가 큰 그림: 불러온 뒤 빈 줄에서 여러 쪽으로 나눠요
function tall(cls, h, w, ht) {
  if (!h) return '<div class="gp-missing">그림이 없어요</div>';
  const W = Math.min(imgW(w), 700);
  if (!w || !ht || (ht * W) / w <= SLICE) return img(cls, h, w, ht);
  return `<div class="gp-tall" data-src="/media/gr/${cls}/${h}" data-w="${W}" data-wait="1"><div class="gp-missing">긴 해설 그림을 나누는 중이에요…</div></div>`;
}

function items() {
  return S.set.qids.map((id) => S.Q.get(id)).filter(Boolean);
}
const conceptLabels = (q) => q.cs.map((c) => (S.C.get(c) || {}).label).filter(Boolean);
function srcLabel(id) {
  const t = S.src && S.src.find((s) => s.id === id);
  if (t) return t.title;
  const i = S.cat.sources.findIndex((s) => s.id === id);
  const s = S.cat.sources[i];
  return `자료 ${i + 1}${s && KIND[s.kind] ? ` (${KIND[s.kind]})` : ''}`;
}

function renderPaper(exam) {
  const list = items();
  const mins = S.set.opts.minutes;
  const sub = exam ? [`${list.length}문항`, mins ? `시험 시간 ${mins}분` : '', '답은 왼쪽 번호로 써요'].filter(Boolean).join(', ') : `${list.length}문항`;
  return `<section class="gp-page">${head(exam ? '시험지' : '문제지', sub, exam)}
    <div class="gp-flow">${list
      .map((q, i) => {
        // 그림이 쪽 너비의 반쯤이면 한 줄에 둘(왼쪽부터 차례로), 넓으면 한 줄에 하나
        const W = S.txt.get(q.id) ? 0 : imgW(q.w);
        return `<div class="gp-q ${W && W + 36 <= HALF ? 'half' : 'full'}"><div class="gp-qn">${i + 1}</div><div class="gp-qb">
          ${q.inst ? `<div class="gp-inst">${esc(q.inst)}</div>` : ''}${S.txt.get(q.id) ? `<div class="gp-typed">${esc(S.txt.get(q.id)).replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>')}</div>` : img('i', q.img, q.w, q.h)}
          ${exam ? '<div class="gp-ans">답<i></i></div>' : ''}</div></div>`;
      })
      .join('')}</div></section>`;
}

function renderKey() {
  const list = items();
  const seen = new Map();
  let none = 0;
  const body = list
    .map((q, i) => {
      const n = i + 1;
      const s = S.sol && S.sol[q.id];
      const st = s ? s[0] : 'none';
      const tag = st === 'text' ? '<span class="gp-tag">원본 해설</span>' : st === 'unit' ? '<span class="gp-tag unit">같은 단원 해설 참고</span>' : '<span class="gp-tag none">원본 정답 미확인</span>';
      const meta = [q.pnum ? `원래 ${q.pnum}번` : '', conceptLabels(q).slice(0, 3).join(', '), (q.src === 'IV' || q.src === 'IVK' || q.src === 'IVL' || q.src === 'IV2' ? '' : `${srcLabel(q.src)} ${q.page}쪽`)].filter(Boolean).map(esc).join(', ');
      let main = '';
      let long = false;
      if (!s || st === 'none') {
        none++;
        main = `<p class="gp-warn">원본에서 정답을 찾지 못했어요. 직접 확인이 필요해요.</p><div class="gp-small">${img('i', q.img, q.w, q.h, 0.8)}</div>`;
      } else if (st === 'unit') {
        if (s[1] && seen.has(s[1])) main = `<p class="gp-ktext">같은 단원 해설은 ${seen.get(s[1])}번에 있어요. 원래 ${esc(q.pnum)}번을 찾아 보세요.</p>`;
        else {
          if (s[1]) seen.set(s[1], n);
          long = true;
          main = `<p class="gp-ktext">정답 대신 같은 단원의 해설 쪽이에요. 원래 ${esc(q.pnum)}번을 찾아 보세요.</p><div class="gp-kimg">${s[1] ? tall('t', s[1], s[2], s[3]) : `<p class="gp-ktext">${esc(s[4])}</p>`}</div>`;
        }
      } else {
        main = `<div class="gp-kimg">${s[1] ? tall('t', s[1], s[2], s[3]) : s[4] ? `<p class="gp-ktext">${esc(s[4])}</p>` : img('i', q.img, q.w, q.h)}</div>`;
      }
      const pre = s && s[5] && s[5].length ? `<p class="gp-ktext">문제에 적혀 있던 답: ${esc(s[5].join(', '))}</p>` : '';
      const e = keyOf(q.id);
      const ans = e
        ? `<div class="gp-kans"><b>정답</b><span>${e.parts.map((p) => esc(partLine(p))).join('<i> / </i>')}</span><em class="gp-tag ${(KEY_TAG[e.tag] || ['', ''])[1]}">${esc((KEY_TAG[e.tag] || ['정답'])[0])}</em></div>${e.work ? `<p class="gp-ktext gp-kwork">${esc(e.work)}</p>` : ''}`
        : '';
      return `<div class="gp-k ${long ? 'long' : ''}"><div class="gp-kh"><b>${n}.</b>${tag}<span>${meta}</span></div>${ans}${main}${pre}</div>`;
    })
    .join('');
  // 빠른 정답: 짧은 정답은 표로 먼저 (채점할 때 보기 좋게)
  const quick = list.map((q, i) => {
    const e = keyOf(q.id);
    const a = e ? e.parts.map((p) => p[2]).join(', ') : '';
    return [i + 1, a && a.length <= 14 ? a : a ? '아래' : '?'];
  });
  const table = S.key && quick.some((x) => x[1] !== '?')
    ? `<table class="gp-quick"><tbody>${chunk(quick, 10).map((row) => `<tr>${row.map((x) => `<th>${x[0]}</th>`).join('')}</tr><tr>${row.map((x) => `<td>${esc(x[1])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '';
  return `<section class="gp-page">${head('정답지', `${list.length}문항${none ? `, 원본 정답 미확인 ${none}문항` : ''}. 선생님용이에요`, false)}${table}<div class="gp-key">${body}</div></section>`;
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

function renderConcepts() {
  const list = items();
  const pure = pureOf(S.cat);
  const order = new Map(S.cat.concepts.map((c, i) => [c.id, i]));
  const ids = [...new Set(list.flatMap((q) => q.cs))].filter((c) => S.C.has(c)).sort((a, b) => order.get(a) - order.get(b));
  const per = Number($('cards').value) || 2;
  const rels = S.cat.relations.filter((r) => ids.includes(r.from) && ids.includes(r.to) && r.kind !== 'contains');
  const blocks = ids
    .map((c) => {
      const cards = S.cards.filter((k) => k.cs.includes(c) && pure(c, k.cs)).slice(0, per);
      if (!cards.length) return '';
      const g = S.cat.groups.find((x) => x.id === S.C.get(c).group_id);
      return `<section class="gp-concept"><h2>${esc(S.C.get(c).label)}<span>${esc(g ? g.label : '')}</span></h2><div class="gp-flow">${cards
        .map((k) => {
          const W = Math.min(imgW(k.w, 0.85), 700);
          return `<div class="gp-card ${W && W <= HALF ? 'half' : 'full'}"><div class="gp-ct">${esc(k.title)}</div>${img('i', k.img, k.w, k.h, 0.85)}</div>`;
        })
        .join('')}</div></section>`;
    })
    .filter(Boolean);
  const relHtml = rels.length
    ? `<div class="gp-rels"><b>함께 살펴볼 개념 연결</b>${rels.map((r) => `<div>${esc(S.C.get(r.from).label)} ↔ ${esc(S.C.get(r.to).label)}${r.reason ? `: ${esc(r.reason)}` : ''}</div>`).join('')}</div>`
    : '';
  return `<section class="gp-page">${head('개념 정리', `개념 ${ids.length}개`, false)}${relHtml}${blocks.join('') || '<p class="gp-ktext">이 문제지의 개념만 다룬 개념 카드가 없어요.</p>'}</section>`;
}

// 그림을 다 불러와야 인쇄할 수 있어요 (빈 칸으로 인쇄되지 않게)
let renderNo = 0;
async function settle(no) {
  const book = $('book');
  const waits = [...book.querySelectorAll('img[data-wait]')];
  const talls = [...book.querySelectorAll('.gp-tall[data-wait]')];
  let done = 0;
  const total = waits.length + talls.length;
  const tick = () => {
    if (no !== renderNo) return;
    done++;
    $('msg').textContent = done < total ? `그림 ${done}/${total}장 불러오는 중이에요…` : msgReady();
    $('print').disabled = done < total;
  };
  $('print').disabled = total > 0;
  $('msg').textContent = total ? `그림 0/${total}장 불러오는 중이에요…` : msgReady();
  for (const el of waits) {
    const fin = () => {
      el.removeAttribute('data-wait');
      tick();
    };
    if (el.complete && el.naturalWidth) fin();
    else {
      el.addEventListener('load', fin, { once: true });
      el.addEventListener('error', () => {
        const d = document.createElement('div');
        d.className = 'gp-missing';
        d.textContent = '그림을 아직 올리는 중이에요. 학원 PC가 다 올린 뒤 다시 인쇄해 주세요.';
        el.replaceWith(d);
        tick();
      }, { once: true });
    }
  }
  for (const el of talls) {
    sliceTall(el)
      .catch(() => {
        el.innerHTML = '<div class="gp-missing">그림을 아직 올리는 중이에요. 학원 PC가 다 올린 뒤 다시 인쇄해 주세요.</div>';
      })
      .finally(tick);
  }
}
const msgReady = () => `${S.set.qids.length}문항. 종이는 A4, 여백은 기본, 배율은 100%로 인쇄해 주세요.`;

async function sliceTall(el) {
  const im = new Image();
  im.src = el.dataset.src;
  await im.decode();
  const W = im.naturalWidth;
  const H = im.naturalHeight;
  const disp = Number(el.dataset.w) || W;
  const k = disp / W;
  const maxH = Math.floor(SLICE / k);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0);
  // 그림 아래쪽 빈 곳은 자르고, 쪽을 나눌 때는 잘리는 곳 가까이에서 가장 빈 줄을 찾아요
  const parts = [];
  let start = 0;
  while (start < H) {
    let stop = Math.min(H, start + maxH);
    if (stop < H) {
      const y0 = Math.max(start + 40, stop - 110);
      const px = ctx.getImageData(0, y0, W, stop - y0).data;
      let best = stop;
      let bestInk = Infinity;
      for (let y = 0; y < stop - y0; y++) {
        let ink = 0;
        for (let x = 0; x < W; x += 2) if (px[(y * W + x) * 4] < 160) ink++;
        if (ink <= bestInk) {
          bestInk = ink;
          best = y0 + y;
        }
      }
      stop = best;
    }
    const pc = document.createElement('canvas');
    pc.width = W;
    pc.height = stop - start;
    pc.getContext('2d').drawImage(c, 0, start, W, stop - start, 0, 0, W, stop - start);
    pc.className = 'gp-slice';
    pc.style.width = `${disp}px`;
    parts.push(pc);
    start = stop;
  }
  el.removeAttribute('data-wait');
  el.replaceChildren(...parts);
}

async function render() {
  const { id, doc } = parse();
  const no = ++renderNo;
  for (const a of $('docs').querySelectorAll('a')) a.classList.toggle('on', a.dataset.doc === doc);
  $('opt-cards').hidden = doc !== 'concepts';
  const name = DOCS.find((d) => d[0] === doc)[1];
  document.title = `${S.set.title} ${name}`;
  $('print').disabled = true;
  try {
    if (doc === 'key' && !S.sol) {
      $('msg').textContent = '정답과 해설을 불러오는 중이에요…';
      const [sol, key, fix] = await Promise.all([data('sol'), data('key').catch(() => null), getJson('/api/admin/gr/keyfix').catch(() => ({ fix: [] }))]);
      S.sol = sol;
      S.key = key;
      S.fix = new Map(fix.fix.map((r) => [r[0], { parts: r[1], work: r[2], kind: r[3] }]));
    }
  } catch (e) {
    $('msg').textContent = e.message;
    return;
  }
  if (no !== renderNo) return;
  $('book').innerHTML = doc === 'paper' ? renderPaper(false) : doc === 'exam' ? renderPaper(true) : doc === 'key' ? renderKey() : renderConcepts();
  const lost = S.set.qids.length - items().length;
  settle(no);
  if (lost) $('msg').textContent += ` 자료실에서 사라진 문항 ${lost}개는 빠졌어요.`;
  void id;
}

async function load() {
  const { id } = parse();
  if (!id) {
    $('msg').textContent = '인쇄할 문제지를 찾을 수 없어요.';
    return;
  }
  try {
    const info = await getJson('/api/admin/gr');
    if (!info.state) throw new Error('아직 문법 자료가 없어요.');
    S = { info };
    const [set, cat, q0, cards, cur, qt, key0] = await Promise.all([getJson(`/api/admin/gr/sets/${id}`).then((d) => d.set), data('cat'), data('q'), data('cards'), getJson('/api/admin/gr/cur').catch(() => ({})), data('qt'), data('key')]);
    const q = withSecond(q0, qt, key0);
    S.txt = new Map(mergeTxt(cur.txt));
    S.set = set;
    S.cat = cat;
    // 개념 이름의 가운뎃점은 쉼표로 (선생님 화면과 같아요)
    for (const x of [...cat.concepts, ...(cat.groups || [])]) x.label = String(x.label || '').replace(/\s*·\s*/g, ', ');
    S.C = new Map(cat.concepts.map((c) => [c.id, c]));
    S.Q = new Map(q.map((r) => [r[0], { id: r[0], src: r[1], page: r[2], cs: r[7], img: r[10], w: r[11], h: r[12], pnum: r[13], inst: r[17] }]));
    S.cards = cards.map((r) => ({ id: r[0], title: String(r[4] || '').replace(/\s*·\s*/g, ', '), cs: r[5], img: r[6], w: r[7], h: r[8] }));
    if (info.owner && info.state.files.src) S.src = await data('src').catch(() => null);
  } catch (e) {
    $('msg').textContent = `${e.message} 선생님 계정으로 로그인했는지 확인해 주세요.`;
    return;
  }
  $('bar-title').textContent = S.set.title;
  $('docs').innerHTML = DOCS.map(([k, t]) => `<a href="#${id}/${k}" data-doc="${k}">${t}</a>`).join('');
  render();
}

window.addEventListener('hashchange', () => S && S.set && render());
$('scale').addEventListener('change', () => S && S.set && render());
$('cards').addEventListener('change', () => S && S.set && render());
$('print').addEventListener('click', () => window.print());
load();
