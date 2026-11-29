// 듣기 평가 인쇄 (lprint.html#듣기번호/문서): 문제지, 답안지, 정답, 대본, 받아쓰기 종이(학생용, 정답)
// 선생님만 열 수 있어요 (/api/admin/listen/:id/print)
import { MARKS, metaLine, ansText, spName } from './common.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DOCS = [
  ['paper', '문제지'],
  ['sheet', '답안지'],
  ['key', '정답'],
  ['script', '대본'],
  ['dict', '받아쓰기'],
  ['dictkey', '받아쓰기 정답'],
];

let data = null;
const parse = () => {
  const [id, doc] = location.hash.replace(/^#/, '').split('/');
  return { id: Number(id) || 0, doc: DOCS.some((d) => d[0] === doc) ? doc : 'script' };
};

function head(title, sub) {
  const a = data.academy || {};
  return `<header class="lp-head">
    <div class="lp-ac">${a.logo ? `<img src="${esc(a.logo)}" alt="">` : ''}<span>${esc(a.name || '')}</span></div>
    <h1>${esc(data.test.title)}</h1>
    <div class="lp-sub">${esc(title)}${sub ? `, ${esc(sub)}` : ''}</div>
    <div class="lp-who"><span>반 <i></i></span><span>이름 <i></i></span><span>점수 <i></i></span></div>
  </header>`;
}

// 받아쓰기 빈칸: 네 글자 넘는 낱말을 골라 비워요 (lv 가 클수록 많이). 같은 대본이면 늘 같은 자리
function blanks(en, lv, seed) {
  const toks = en.split(/(\s+)/);
  let k = seed;
  return toks.map((t) => {
    const m = /^([^A-Za-z']*)([A-Za-z'][A-Za-z'-]*)([^A-Za-z']*)$/.exec(t);
    if (!m || m[2].replace(/[^A-Za-z]/g, '').length < 4) return { t, b: false };
    k = (k * 9301 + 49297) % 233280;
    const pick = k / 233280 < [0, 0.3, 0.5, 0.75][lv];
    return { t, b: pick, pre: m[1], core: m[2], post: m[3] };
  });
}

function render() {
  const { doc } = parse();
  const book = $('book');
  const qs = data.qs;
  const ko = $('ko').checked;
  const lv = Number($('lv').value) || 2;
  $('opt-ko').hidden = doc !== 'script';
  $('opt-lv').hidden = !(doc === 'dict' || doc === 'dictkey');
  for (const a of $('docs').querySelectorAll('a')) a.classList.toggle('on', a.dataset.doc === doc);
  let html = '';
  if (doc === 'paper') {
    const hasText = qs.some((q) => q.ask || q.choices);
    if (data.files.paper && !hasText) {
      html = `<section class="lp-page lp-center">${head('문제지')}<p class="lp-note">문제지 PDF가 따로 있어요. 아래 단추로 열어서 인쇄해 주세요.</p>
        <p><a class="lp-btn pri" href="${esc(data.files.paper)}" target="_blank" rel="noopener">문제지 PDF 열기</a></p></section>`;
    } else if (!hasText) {
      html = `<section class="lp-page lp-center">${head('문제지')}<p class="lp-note">문제지 PDF도, 발문과 보기도 아직 없어요. 듣기 화면에서 문제지를 올리거나 엔진에게 맡겨 주세요.</p></section>`;
    } else {
      html = `<section class="lp-page">${head('문제지', `${qs.length}문항`)}<div class="lp-cols">${qs
        .map(
          (q) => `<div class="lp-q"><div class="lp-qh"><b>${q.no}.</b> ${esc(q.ask || '')}</div>
          ${q.choices ? `<ol class="lp-ch">${q.choices.map((c, k) => `<li><span>${MARKS[k]}</span> ${esc(c)}</li>`).join('')}</ol>` : q.pics ? `<ol class="lp-ch pics">${q.pics.map((c, k) => `<li><span>${MARKS[k]}</span> <em>${esc(c)}</em></li>`).join('')}</ol>` : ''}</div>`,
        )
        .join('')}</div>
        ${data.files.paper ? '<p class="lp-note">문제지 PDF도 있어요. 듣기 화면에서 열 수 있어요.</p>' : ''}</section>`;
    }
  } else if (doc === 'sheet') {
    html = `<section class="lp-page">${head('답안지')}<div class="lp-omr">${qs
      .map((q) => `<div class="lp-om"><b>${q.no}</b>${typeof q.ans === 'string' ? '<span class="lp-line"></span>' : MARKS.slice(0, 5).map((m) => `<span class="lp-bub">${m}</span>`).join('')}</div>`)
      .join('')}</div></section>`;
  } else if (doc === 'key') {
    html = `<section class="lp-page">${head('정답')}<table class="lp-key"><tbody>${chunk(qs, 10)
      .map((row) => `<tr>${row.map((q) => `<th>${q.no}</th>`).join('')}</tr><tr>${row.map((q) => `<td>${esc(ansText(q) || '?')}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></section>`;
  } else if (doc === 'script') {
    html = `<section class="lp-page">${head('듣기 대본')}${qs
      .filter((q) => q.script)
      .map(
        (q, i) => `<div class="lp-sq"><div class="lp-sqh">${data.test.kind === 'passage' ? '' : `<b>${q.no}.</b> `}${esc(q.ask || '')}${q.ans !== undefined ? `<span class="lp-ans">정답 ${esc(ansText(q))}</span>` : ''}</div>
        ${q.script.map((l) => `<p class="lp-l">${l.sp ? `<span class="lp-sp">${esc(spName(l.sp))}</span>` : ''}<span class="en">${esc(l.en)}</span>${ko && l.ko ? `<span class="ko">${esc(l.ko)}</span>` : ''}</p>`).join('')}</div>`,
      )
      .join('') || '<p class="lp-note">대본이 아직 없어요.</p>'}</section>`;
  } else {
    const key = doc === 'dictkey';
    html = `<section class="lp-page">${head(key ? '받아쓰기 정답' : '받아쓰기', '들으며 빈칸을 채워요')}${qs
      .filter((q) => q.script)
      .map(
        (q, qi) => `<div class="lp-sq"><div class="lp-sqh">${data.test.kind === 'passage' ? '' : `<b>${q.no}.</b>`}</div>${q.script
          .map((l, li) => {
            const parts = blanks(l.en, lv, qi * 131 + li * 17 + 7);
            return `<p class="lp-l dict">${l.sp ? `<span class="lp-sp">${esc(spName(l.sp))}</span>` : ''}<span class="en">${parts
              .map((p) => (p.b ? `${esc(p.pre)}${key ? `<u class="lp-fill">${esc(p.core)}</u>` : `<span class="lp-blank" style="width:${(Math.max(3, p.core.length) * 0.62 + 1).toFixed(1)}em"></span>`}${esc(p.post)}` : esc(p.t)))
              .join('')}</span></p>`;
          })
          .join('')}</div>`,
      )
      .join('') || '<p class="lp-note">대본이 아직 없어요.</p>'}</section>`;
  }
  book.innerHTML = html;
  $('bar-title').textContent = data.test.title;
  document.title = `${data.test.title} ${DOCS.find((d) => d[0] === doc)[1]}`;
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function load() {
  const { id } = parse();
  if (!id) {
    $('msg').textContent = '인쇄할 듣기를 찾을 수 없어요.';
    return;
  }
  try {
    const r = await fetch(`/api/admin/listen/${id}/print`, { credentials: 'same-origin', headers: { 'X-Ivy': '1' } });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || '불러오지 못했어요.');
    data = d;
  } catch (e) {
    $('msg').textContent = `${e.message} 선생님 계정으로 로그인했는지 확인해 주세요.`;
    return;
  }
  $('docs').innerHTML = DOCS.map(([k, t]) => `<a href="#${id}/${k}" data-doc="${k}">${t}</a>`).join('');
  $('msg').textContent = `${metaLine(data.test)}. 종이 크기는 A4, 여백은 기본으로 인쇄해 주세요.`;
  $('print').disabled = false;
  render();
}
window.addEventListener('hashchange', () => data && render());
$('ko').addEventListener('change', render);
$('lv').addEventListener('change', render);
$('print').addEventListener('click', () => window.print());
load();
