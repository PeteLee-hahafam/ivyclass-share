// 아이비 그래머 인쇄 (gprint.html#문제지번호/문서): 문제지, 시험지, 정답지, 개념 정리
// 선생님만 열 수 있어요(/api/admin/gr). 네 문서 모두 만든 문제지의 문항 차례를 그대로 써요 (따로 다시 뽑지 않아요).
// 문제지와 시험지에는 출처를 넣지 않아요. 정답지에는 원본 정답 미확인과 같은 단원 해설 참고를 그대로 적어요
import { OWN_SRC, ownPatch, withSecond, mergeTxt, sameQids } from './own.js';
import { OWN } from './own_bank.js';
import { canPickGrammarQuestion } from './question_selection.js';
const $ = (id) => document.getElementById(id);
// 글자 문제: <u>밑줄</u> 과 [표] … [/표] (줄마다 '|' 로 칸 나눔) 를 그려요 (12/2, 학생 화면과 같은 규칙)
const punderline = (t) => esc(t).replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
const ptyped = (t) => String(t || '').split(/(\[표\][\s\S]*?\[\/표\])/).map((x) => {
  if (!x.startsWith('[표]')) return punderline(x);
  const rows = x.slice(3, -4).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((c) => c.trim()));
  const n = Math.max(...rows.map((r) => r.length), 1);
  return `<table class="gs-tbl">${rows.map((r) => `<tr>${r.map((c, i) => `<td colspan="${i === r.length - 1 ? n - r.length + 1 : 1}">${punderline(c)}</td>`).join('')}</tr>`).join('')}</table>`;
}).join('');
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
  // 이미 낸 숙제를 찍을 때는 그때 담은 정답만 써요. 그때 정답이 없었으면 지금 정답으로 채우지 않아요 ('확인 필요')
  if (S.snap) {
    const sn = Object.hasOwn(S.snap, id) ? S.snap[id] : null;
    return sn && sn.key ? { tag: sn.key[0], parts: sn.key[1], work: sn.key[2] || '' } : null;
  }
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
const raw = new Map(); // 서버에서 받은 그대로 (직접 만든 문항으로 바꿔 끼우기 전)
function data(name) {
  const f = S.info.state.files[name];
  if (!f) return Promise.resolve(ownPatch(name, null));
  if (!files.has(name)) files.set(name, getJson(`/api/admin/gr/d/${name}?h=${f.h}`).then((d) => (raw.set(name, d), ownPatch(name, d))));
  return files.get(name);
}

// #문제지/문서/a숙제번호 (12/1): 이미 낸 숙제에서 열면 그 숙제를 낼 때 담은 문항 차례·지문·보기 차례·정답으로 찍어요
// (같은 문제지를 다른 날 두 반에 냈어도 숙제마다 따로). 숙제 번호가 없으면 지금 은행으로 찍어요
const parse = () => {
  const [id, doc, a] = location.hash.replace(/^#/, '').split('/');
  const asg = /^a\d+$/.test(a || '') ? Number(a.slice(1)) : 0;
  return { id: Number(id) || 0, doc: DOCS.some((d) => d[0] === doc) ? doc : 'paper', asg };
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

const PRINT_SIZE = { '0.5': 'small', '0.65': 'large' };
const scale = () => Number($('scale').value) || 0.565;
const imgW = (w, k = 1) => (w ? Math.round(w * scale() * k) : 0);
// 원장님 12/4 '사진은 절대 안 된다': 옛 문제집에서 잘라 온 문제·해설 그림은 인쇄물에 넣지 않아요 (글자로 새로 쓴 것만)
function img() {
  return '<div class="gp-missing">글자로 옮기는 중인 문항이에요</div>';
}
// 키가 큰 그림: 불러온 뒤 빈 줄에서 여러 쪽으로 나눠요
function tall() {
  return img();
}

function items() {
  // 이미 낸 숙제는 그때 담은 목록·내용으로 (지금 자료실에서 빠진 문항도 그때 번호 그대로)
  if (S.snap) return S.set.qids.map((id) => S.Q.get(id) || fromSnap(id)).filter(Boolean);
  // 아직 내지 않은 문제지는 5지선다·서술형만 인쇄해요 (낼 때와 같은 문항 수)
  // 저장한 문제지: 겹쳐서 빠진 옛 번호를 남은 번호로 이어요 (GPT #1100). 배정 때 저장한 문항(S.snap)은 위에서 저장된 그대로 써요
  return sameQids(S.set.qids).filter(canPickGrammarQuestion).map((id) => S.Q.get(id)).filter(Boolean);
}
function fromSnap(id) {
  const sn = S.snap[id];
  if (!sn) return null;
  return { id, src: 'IV', page: 0, cs: sn.cs || [], img: sn.img, w: sn.w, h: sn.h, pnum: '', inst: sn.inst || '' };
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
          ${q.inst ? `<div class="gp-inst">${punderline(q.inst)}</div>` : ''}${S.txt.get(q.id) ? `<div class="gp-typed">${ptyped(S.txt.get(q.id))}</div>` : img('i', q.img, q.w, q.h)}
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
      // 이미 낸 글 문항은 저장한 정답을 써요. 이전 자체 문항은 지문 글이 저장되지 않았어도 자료실 그림으로 처리하지 않아요.
      const ownQuestion = q.src === OWN_SRC && q.id.startsWith('iv-');
      if (S.snap && (S.snap[q.id]?.txt || ownQuestion)) {
        const e = keyOf(q.id);
        const currentWork = S.currentOwnWork?.get(q.id);
        const explanation = e?.work ? `<p class="gp-ktext gp-kwork">${esc(e.work)}</p>`
          : currentWork ? `<p class="gp-ktext gp-kwork"><b>현재 아이비 해설</b> ${esc(currentWork)}</p>` : '';
        if (!e) none++;
        const ans = e
          ? `<div class="gp-kans"><b>정답</b><span>${e.parts.map((p) => esc(partLine(p))).join('<i> / </i>')}</span><em class="gp-tag ${(KEY_TAG[e.tag] || ['', ''])[1]}">${esc((KEY_TAG[e.tag] || ['정답'])[0])}</em></div>${explanation}`
          : '<p class="gp-warn">낼 때 담은 정답이 없어요. 직접 확인이 필요해요.</p>';
        const meta = conceptLabels(q).slice(0, 3).map(esc).join(', ');
        return `<div class="gp-k"><div class="gp-kh"><b>${n}.</b>${e ? '' : '<span class="gp-tag none">확인 필요</span>'}<span>${meta}</span></div>${ans}</div>`;
      }
      // 이미 낸 숙제에서 그림으로 낸 문항: 지금 글 문항으로 바뀌었어도 서버의 원본 해설만 '현재 원본 해설'로 (없으면 미확인)
      const s = S.snap && Object.hasOwn(S.snap, q.id) ? S.solRaw && S.solRaw[q.id] : S.sol && S.sol[q.id];
      const st = s ? s[0] : 'none';
      const ownExplanation = q.src === OWN_SRC && !S.snap && S.txt.has(q.id) && st === 'text' && !s[1];
      const tag = ownExplanation ? '' : st === 'text' ? `<span class="gp-tag">${S.snap && Object.hasOwn(S.snap, q.id) ? '현재 원본 해설' : '원본 해설'}</span>` : st === 'unit' ? '<span class="gp-tag unit">같은 단원 해설 참고</span>' : '<span class="gp-tag none">원본 정답 미확인</span>';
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
      const printedSourceText = !S.snap && S.txt.has(q.id) && st === 'text' && !s[1] ? s[4] : '';
      const ans = e
        ? `<div class="gp-kans"><b>정답</b><span>${e.parts.map((p) => esc(partLine(p))).join('<i> / </i>')}</span><em class="gp-tag ${(KEY_TAG[e.tag] || ['', ''])[1]}">${esc((KEY_TAG[e.tag] || ['정답'])[0])}</em></div>${e.work && e.work !== printedSourceText ? `<p class="gp-ktext gp-kwork">${esc(e.work)}</p>` : ''}`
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
  return `<section class="gp-page">${head('정답지', `${list.length}문항${none ? `, ${S.snap ? '확인 필요' : '원본 정답 미확인'} ${none}문항` : ''}. 선생님용이에요`, false)}${table}<div class="gp-key">${body}</div></section>`;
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
const msgReady = () => `${items().length}문항. 종이는 A4, 여백은 기본, 배율은 100%로 인쇄해 주세요.`;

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
      S.solRaw = raw.get('sol') || {};
      S.key = key;
      S.fix = new Map(fix.fix.map((r) => [r[0], { parts: r[1], work: r[2], kind: r[3] }]));
    }
  } catch (e) {
    $('msg').textContent = e.message;
    return;
  }
  if (no !== renderNo) return;
  const book = $('book');
  book.dataset.printSize = PRINT_SIZE[$('scale').value] || 'normal';
  book.innerHTML = doc === 'paper' ? renderPaper(false) : doc === 'exam' ? renderPaper(true) : doc === 'key' ? renderKey() : renderConcepts();
  const ids0 = S.snap ? S.set.qids : sameQids(S.set.qids); // 같은 문항으로 이어진 옛 번호는 사라진 것으로 세지 않아요
  const lost = ids0.length - items().length;
  settle(no);
  const odd = S.snap ? 0 : ids0.filter((x) => !canPickGrammarQuestion(x)).length;
  if (lost - odd > 0) $('msg').textContent += ` 자료실에서 사라진 문항 ${lost - odd}개는 빠졌어요.`;
  if (odd) $('msg').textContent += ` 5지선다·서술형이 아닌 문항 ${odd}개는 빼고 인쇄해요. 대신할 문항을 담아 주세요.`;
  void id;
}

async function load() {
  const { id, asg } = parse();
  if (!id) {
    $('msg').textContent = '인쇄할 문제지를 찾을 수 없어요.';
    return;
  }
  try {
    const info = await getJson('/api/admin/gr');
    if (!info.state) throw new Error('아직 문법 자료가 없어요.');
    S = { info };
    const [set, cat, q0, cards, cur, qt, key0, rt] = await Promise.all([getJson(`/api/admin/gr/sets/${id}`).then((d) => d.set).catch((e) => (asg ? null : Promise.reject(e))), data('cat'), data('q'), data('cards'), getJson('/api/admin/gr/cur').catch(() => ({})), data('qt'), data('key'), data('rt')]);
    const q = withSecond(q0, qt, key0, rt);
    S.txt = new Map(mergeTxt(cur.txt));
    S.set = set;
    S.cat = cat;
    // 개념 이름의 가운뎃점은 쉼표로 (선생님 화면과 같아요)
    for (const x of [...cat.concepts, ...(cat.groups || [])]) x.label = String(x.label || '').replace(/\s*·\s*/g, ', ');
    S.C = new Map(cat.concepts.map((c) => [c.id, c]));
    S.Q = new Map(q.map((r) => [r[0], { id: r[0], src: r[1], page: r[2], cs: r[7], img: r[10], w: r[11], h: r[12], pnum: r[13], inst: r[17] }]));
    S.cards = cards.map((r) => ({ id: r[0], title: String(r[4] || '').replace(/\s*·\s*/g, ', '), cs: r[5], img: r[6], w: r[7], h: r[8] }));
    if (info.owner && info.state.files.src) S.src = await data('src').catch(() => null);
    if (asg) {
      const d = await getJson(`/api/admin/gr/asg/${asg}`);
      if (!d.asg || d.asg.set_id !== id) throw new Error('이 숙제를 찾을 수 없어요.');
      S.snap = d.asg.snap || {};
      // 문제지(세트)를 지웠어도 숙제에 담은 것으로 찍어요
      S.set = { opts: {}, ...(S.set || {}), title: (S.set && S.set.title) || d.asg.title, qids: d.asg.qids || [] };
      const authored = new Map(OWN.map((q) => [q[0], q]));
      S.currentOwnWork = new Map();
      for (const [qid, sn] of Object.entries(S.snap)) {
        if (!sn) continue;
        const q = S.Q.get(qid);
        const current = key0?.[qid];
        const item = authored.get(qid);
        // 글과 보기 순서, 지시문, 정답이 같음을 확인한 경우에만 현재 해설을 참고로 보여 줘요.
        if (item && sn.key?.[0] === 'own' && !sn.key[2] && current?.[0] === 'own' && current[2]
            && sn.txt && sn.txt === item[5] && sn.inst === item[4] && JSON.stringify(sn.key[1]) === JSON.stringify(current[1])) {
          S.currentOwnWork.set(qid, current[2]);
        }
        if (sn.txt) S.txt.set(qid, sn.txt);
        else S.txt.delete(qid);
        if (q) Object.assign(q, { inst: sn.inst ?? q.inst, img: sn.img ?? q.img, w: sn.w ?? q.w, h: sn.h ?? q.h, cs: sn.cs || q.cs });
      }
    }
  } catch (e) {
    $('msg').textContent = `${e.message} 선생님 계정으로 로그인했는지 확인해 주세요.`;
    return;
  }
  $('bar-title').textContent = S.set.title;
  $('docs').innerHTML = DOCS.map(([k, t]) => `<a href="#${id}/${k}${asg ? `/a${asg}` : ''}" data-doc="${k}">${t}</a>`).join('');
  render();
}

window.addEventListener('hashchange', () => S && S.set && render());
$('scale').addEventListener('change', () => S && S.set && render());
$('cards').addEventListener('change', () => S && S.set && render());
$('print').addEventListener('click', () => window.print());
load();
