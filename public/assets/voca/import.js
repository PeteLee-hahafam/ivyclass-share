// 자료 넣기: PDF나 사진, 붙여 넣은 글에서 외울 단어와 문장을 뽑아요 (화면 없는 코드)
// PDF 글자는 pdf.js 로 읽고, 글자가 없는 스캔본은 쪽을 그림으로 바꿔서 보내요.
// Claude 가 단어장이면 목록 그대로, 지문이면 외울 단어와 문장을 골라 뜻, 해석, 끊어 읽기, 그럴듯하게 틀린 해석을 붙여요.
// 아이비클래스에 붙일 때는 이 일을 학원 PC 제작 엔진이 맡아요 (화면은 같아요).
import { keyOf, normS, splitWords, findAt } from './core.js';
import { POS } from './library.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
export const MAX_PAGES = 20;
export const MAX_IMAGE_PAGES = 8;

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(Object.assign(new Error('script'), { code: 'load' }));
    document.head.appendChild(s);
  });
}
let lib = null;
// 일꾼 스크립트를 먼저 읽어 두면 pdf.js 가 따로 일꾼을 띄우지 않고 이 화면에서 바로 읽어요
export function pdfjs() {
  if (!lib) {
    lib = (async () => {
      if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
      if (!window.pdfjsWorker) await loadScript(PDFJS + 'pdf.worker.min.js');
      const L = window.pdfjsLib;
      L.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return L;
    })().catch((e) => { lib = null; throw e; });
  }
  return lib;
}

export const isPdf = (f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '');
export const isImage = (f) => /^image\//i.test(f.type);

// 한 쪽의 글자를 줄 단위로 이어요 (조각 사이가 벌어져 있으면 띄어 써요)
function pageText(items) {
  let out = '', lastY = null, lastEnd = null;
  for (const it of items) {
    if (!it || typeof it.str !== 'string') continue;
    const tr = it.transform || [1, 0, 0, 10, 0, 0];
    const h = Math.hypot(tr[2], tr[3]) || 10;
    const x = tr[4], y = tr[5];
    if (lastY !== null && Math.abs(y - lastY) > h * 0.5) out += '\n';
    else if (lastEnd !== null && x - lastEnd > h * 0.12 && !/\s$/.test(out) && !/^\s/.test(it.str)) out += ' ';
    out += it.str;
    lastY = y;
    lastEnd = x + (it.width || 0);
    if (it.hasEOL) { out += '\n'; lastY = null; lastEnd = null; }
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 한글 글꼴을 넣지 않은 PDF(한글 프로그램, 오래된 스캔 문서)를 읽을 때 쓰는 한국어 문자표. 파일 하나에 묶어 두었어요
let cmapPack = null;
const loadCMaps = () => {
  if (!cmapPack) cmapPack = fetch('/assets/voca/pdfjs/korea-cmaps.json').then((r) => { if (!r.ok) throw new Error('cmap'); return r.json(); }).catch((e) => { cmapPack = null; throw e; });
  return cmapPack;
};
class KoreanCMaps {
  async fetch({ name }) {
    const pack = await loadCMaps();
    if (!pack[name]) throw new Error(`CMap ${name}`);
    const bin = atob(pack[name]);
    const cMapData = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) cMapData[i] = bin.charCodeAt(i);
    return { cMapData, compressionType: 1 };
  }
}

export async function readPdf(file, max = MAX_PAGES) {
  const L = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await L.getDocument({ data, CMapReaderFactory: KoreanCMaps, isEvalSupported: false, useSystemFonts: true }).promise;
  const n = Math.min(doc.numPages, max);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(pageText(tc.items));
    page.cleanup();
  }
  return { doc, pages, total: doc.numPages };
}
// 글자가 거의 없으면 스캔본으로 봐요
export function looksScanned(pages) {
  const letters = pages.join('').replace(/[^A-Za-z가-힣]/g, '').length;
  return letters < 40 * Math.max(1, pages.length);
}
export async function renderPages(doc, count = MAX_IMAGE_PAGES) {
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, count); i++) {
    const page = await doc.getPage(i);
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2.2, 1600 / vp0.width) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    out.push(await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85)));
    page.cleanup();
  }
  return out.filter(Boolean);
}

// ------------------------------------------------------------ 분석 없이 읽기 (단어와 뜻이 나란히 적힌 목록)
export function parseWordLines(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:\d{1,3}[.)]?|[①-⑳]|[-•·▪■□○●])\s*/, '').trim();
    const m = line.match(/^([A-Za-z][A-Za-z' .~-]*?[A-Za-z.])\s*(?:\t|,|:|\s-\s|\s{2,}|\s(?=[^A-Za-z]))\s*(.*[가-힣].*)$/);
    if (!m) continue;
    let en = m[1].replace(/\s+/g, ' ').trim();
    let rest = m[2].trim();
    let pos = '';
    const tail = en.match(/\s(v|n|a|adj|ad|adv|phr)\.$/i);
    if (tail) { pos = { v: 'v', n: 'n', a: 'a', adj: 'a', ad: 'ad', adv: 'ad', phr: 'phr' }[tail[1].toLowerCase()]; en = en.slice(0, -tail[0].length).trim(); }
    const pm = rest.match(/^(?:\[|\()?\s*(v|n|a|adj|ad|adv|phr|동|명|형|부)\s*(?:\.|\]|\))\s*/i);
    if (pm) {
      const p = pm[1].toLowerCase();
      pos = { v: 'v', n: 'n', a: 'a', adj: 'a', ad: 'ad', adv: 'ad', phr: 'phr', 동: 'v', 명: 'n', 형: 'a', 부: 'ad' }[p] || '';
      rest = rest.slice(pm[0].length);
    }
    const k = keyOf(en);
    if (!k || en.length > 40 || seen.has(k)) continue;
    seen.add(k);
    out.push(word({ en, pos, ko: rest.slice(0, 40) }));
  }
  return out;
}

// ------------------------------------------------------------ Claude 로 분석
function rules(maxW, maxS) {
  return `너는 한국 고등학교 영어 선생님을 돕는 조교예요. 선생님이 올린 자료에서 학생이 외울 단어와 문장을 뽑아요.
JSON 하나로만 답해요. 모양:
{"words":[{"en":"allocate","pos":"v","ko":"배분하다, 할당하다","sen":"자료에 있는 영어 문장 그대로","tr":"그 문장의 우리말 해석"}],
 "sentences":[{"en":"자료에 있는 영어 문장 그대로","ko":"자연스러운 우리말 해석","chunks":[["Because of that,","그래서"],["we use markets and pricing","우리는 시장과 가격 책정을 이용한다"]],"wrong":["그럴듯하지만 틀린 해석","그럴듯하지만 틀린 해석"]}]}
규칙
1. 자료가 단어장(영어 단어와 뜻 목록)이면 목록의 단어를 빠짐없이 넣고, 자료에 적힌 뜻을 살려요. 예문이 있으면 sen 과 tr 에 넣어요.
2. 자료가 지문이면 고등학생이 꼭 외워야 할 단어를 ${maxW}개 안쪽으로 고르고(아주 쉬운 단어는 빼요), 그 단어가 나온 문장을 sen 에 그대로 넣어요.
3. pos 는 v, n, a, ad, phr 가운데 하나. ko 는 수능과 모의고사에서 쓰는 뜻으로 두 개까지, 15자 안쪽.
4. 문장은 자료에 있는 완전한 영어 문장만, 한 글자도 고치지 말고 그대로 넣어요. 지문이면 주제문과 외울 만한 구조가 있는 문장 위주로 ${maxS}개 안쪽, 문장 목록이면 모두 넣어요.
5. chunks 는 끊어 읽기 단위(두 낱말에서 일곱 낱말)로 나누고 덩어리마다 우리말 뜻을 붙여요. 덩어리를 차례대로 이어 붙이면 원래 문장과 똑같아야 해요.
6. wrong 은 핵심 의미 하나만 바꾼 그럴듯한 틀린 해석 두 개예요 (긍정과 부정, 주어와 목적어, 원인과 결과를 바꾸는 식).
7. 자료에 없는 단어나 문장을 지어내지 말아요. 문제 번호, 선택지, 쪽 번호, 머리말은 빼요.
8. 자료에 외울 단어나 문장이 없으면 빈 배열로 답해요.`;
}
function splitText(text, size = 7000) {
  const parts = [];
  let cur = '';
  for (const para of String(text).split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > size) { parts.push(cur); cur = ''; }
    if (para.length > size) { for (let i = 0; i < para.length; i += size) parts.push(para.slice(i, i + size)); continue; }
    cur = cur ? cur + '\n\n' + para : para;
  }
  if (cur.trim()) parts.push(cur);
  return parts.filter((p) => p.trim());
}
// 문장 속에서 그 단어가 쓰인 꼴 (allocate → allocated)
function formIn(en, sen) {
  if (!sen) return en;
  if (findAt(sen, en) >= 0) return en;
  const stem = en.toLowerCase().replace(/(e|y)$/, '');
  const tok = (sen.match(/[A-Za-z][A-Za-z'-]*/g) || []).find((t) => t.toLowerCase().startsWith(stem) && t.length <= en.length + 4);
  return tok || en;
}
function word({ en, pos = '', ko = '', sen = '', tr = '' }) {
  const form = formIn(en, sen);
  return { en, pos: POS[pos] ? pos : /\s/.test(en) ? 'phr' : '', ko, kl: ko, f: 0, sen, src: '', form, tr, syn: [], ant: [] };
}
function cleanWord(w) {
  const en = String((w && w.en) || '').replace(/\s+/g, ' ').trim();
  if (!en || en.length > 40 || !/^[A-Za-z]/.test(en) || /[^A-Za-z' .~-]/.test(en)) return null;
  const sen = String(w.sen || '').replace(/\s+/g, ' ').trim();
  return word({ en, pos: String(w.pos || '').toLowerCase(), ko: String(w.ko || '').trim().slice(0, 40), sen: sen.length <= 400 ? sen : '', tr: sen.length <= 400 ? String(w.tr || '').trim() : '' });
}
function cleanSent(s) {
  const en = String((s && s.en) || '').replace(/\s+/g, ' ').trim();
  if (!en || en.length > 500 || splitWords(en).length < 3 || !/[A-Za-z]/.test(en)) return null;
  const ko = String(s.ko || '').trim();
  let chunks = Array.isArray(s.chunks) ? s.chunks.map((c) => (Array.isArray(c) ? [String(c[0] || '').trim(), String(c[1] || '').trim()] : [String((c && c.e) || '').trim(), String((c && c.k) || '').trim()])).filter((c) => c[0]) : [];
  if (normS(chunks.map((c) => c[0]).join(' ')) !== normS(en)) chunks = [];
  const wrong = (Array.isArray(s.wrong) ? s.wrong : []).map((t) => String(t || '').trim()).filter((t) => t && t !== ko).slice(0, 2);
  return { en, ko, chunks, wrong, src: '', tag: '' };
}

const STOP = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'rate_limited', 'cancelled', 'session_expired', 'images_unavailable', 'image_rejected', 'prompt_too_large'];
export async function analyze({ sample, text = '', images = [], perCall = 4, signal, onStep }) {
  const jobs = [];
  if (images.length) for (let i = 0; i < images.length; i += perCall) jobs.push({ images: images.slice(i, i + perCall) });
  else for (const part of splitText(text)) jobs.push({ text: part });
  if (!jobs.length) throw Object.assign(new Error('empty'), { code: 'empty' });
  const words = new Map(), sents = new Map();
  let failed = 0;
  for (let j = 0; j < jobs.length; j++) {
    if (onStep) onStep(j + 1, jobs.length);
    const job = jobs[j];
    const many = jobs.length > 1;
    const prompt = rules(many ? 25 : 40, many ? 10 : 15) + (job.text
      ? `\n\n자료${many ? ` (${jobs.length}묶음 가운데 ${j + 1}번째)` : ''}:\n<<<\n${job.text}\n>>>`
      : `\n\n자료는 함께 보낸 그림 ${job.images.length}장이에요 (PDF 쪽이나 사진). 그림 속 영어를 읽어서 뽑아요.`);
    const opts = { signal };
    if (job.images) opts.images = job.images;
    let data;
    try { data = await sample.json(prompt, opts); }
    catch (e) {
      if (e && STOP.includes(e.code)) throw e;
      failed++;
      continue;
    }
    for (const w of (data && Array.isArray(data.words) ? data.words : []).map(cleanWord).filter(Boolean)) {
      const k = keyOf(w.en);
      const old = words.get(k);
      if (!old) words.set(k, w);
      else if (!old.sen && w.sen) words.set(k, { ...old, sen: w.sen, tr: w.tr, form: w.form });
    }
    for (const s of (data && Array.isArray(data.sentences) ? data.sentences : []).map(cleanSent).filter(Boolean)) {
      const k = normS(s.en);
      if (!sents.has(k)) sents.set(k, s);
    }
  }
  if (failed === jobs.length) throw Object.assign(new Error('failed'), { code: 'upstream_error' });
  return { words: [...words.values()], sents: [...sents.values()], failed, jobs: jobs.length };
}
export async function canImages(sample) {
  try { const lim = await sample.limits(); return !!(lim && lim.images); } catch (e) { return false; }
}
