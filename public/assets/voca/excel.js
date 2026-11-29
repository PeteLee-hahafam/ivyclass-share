// 엑셀(xlsx)과 csv 에서 단어·문장 줄 읽기 (11/25 원장님: 자료를 직접 입력, PDF, 엑셀, 사진으로 다양하게)
// 바깥 라이브러리 없이 읽어요 (GPT PR623: SheetJS 0.18.5 는 보안 공지가 난 판이라 쓰지 않아요).
// xlsx 는 zip 안의 XML 이라 브라우저의 DecompressionStream 으로 풀고, 첫 시트의 칸 글자만 꺼내요. 수식·서식은 보지 않아요.
// 옛 .xls(이진 파일)는 읽지 않아요. 엑셀에서 '다른 이름으로 저장 → xlsx' 하면 돼요.
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 3000;
export const isSheet = (f) => /\.(xlsx|csv)$/i.test((f && f.name) || '');
export const isOldXls = (f) => /\.xls$/i.test((f && f.name) || '');
const err = (code) => Object.assign(new Error(code), { code });

// ---------------------------------------------------------------- zip
const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
async function inflate(data) {
  if (typeof DecompressionStream === 'undefined') throw err('nozip');
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([data]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
// 이름 → 내용(Uint8Array)을 꺼내는 함수. 필요한 파일만 풀어요
export function openZip(buf) {
  const b = new Uint8Array(buf);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw err('notzip');
  const n = u16(b, e + 10);
  let p = u32(b, e + 16);
  const files = new Map();
  const dec = new TextDecoder();
  for (let k = 0; k < n && p + 46 <= b.length; k++) {
    if (u32(b, p) !== 0x02014b50) throw err('notzip');
    const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32), off = u32(b, p + 42);
    files.set(dec.decode(b.subarray(p + 46, p + 46 + nlen)), { method, csize, off });
    p += 46 + nlen + xlen + clen;
  }
  return {
    has: (name) => files.has(name),
    async read(name) {
      const f = files.get(name);
      if (!f) return null;
      if (u32(b, f.off) !== 0x04034b50) throw err('notzip');
      const start = f.off + 30 + u16(b, f.off + 26) + u16(b, f.off + 28);
      const raw = b.subarray(start, start + f.csize);
      if (f.method === 0) return raw;
      if (f.method === 8) return inflate(raw);
      throw err('zipmethod');
    },
  };
}

// ---------------------------------------------------------------- xlsx XML (정규식으로 필요한 것만)
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unxml = (s) => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, g) => (g[0] === '#' ? String.fromCodePoint(g[1].toLowerCase() === 'x' ? parseInt(g.slice(2), 16) : +g.slice(1)) : ENT[g.toLowerCase()]));
// <t> 조각을 이어 붙여요. 일본어 읽기(rPh) 조각은 빼요
// 태그 이름 앞의 이름공간 접두사(x:row, ss:t …)는 떼고 읽어요. 접두사 이름은 파일마다 달라도 뜻이 같아요 (GPT PR623 7161953929)
export const bare = (xml) => String(xml || '').replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z_])/g, '<$1');
// 빈 태그는 <t/>, <t />, <si /> 처럼 띄어 써도 같아요
const runText = (xml) => unxml([...String(xml).replace(/<rPh(?=[\s/>])[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?=[\s/>])[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => m[1] || '').join('')).replace(/_x([0-9A-F]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
export const sharedStrings = (xml) => [...bare(xml).matchAll(/<si(?=[\s/>])[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => (m[1] ? runText(m[1]) : ''));
// 태그 안 속성 하나 읽기: 큰따옴표·작은따옴표, = 앞뒤 띄어쓰기, 이름공간 접두사(r:id) 모두 같게 (GPT PR623 7162438252)
export function attr(tag, name) {
  const m = new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(String(tag || ''));
  return m ? unxml(m[1] ?? m[2]) : undefined;
}
const colIdx = (ref) => { const L = /^([A-Z]+)/.exec(ref || ''); if (!L) return -1; let n = 0; for (const ch of L[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// 시트 XML → 칸 배열의 줄들. total 은 글자가 있는 전체 줄 수
export function sheetRows(xml, sst, max = MAX_ROWS) {
  const rows = [];
  let total = 0;
  for (const rm of bare(xml).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = [];
    let next = 0;
    for (const cm of (rm[1] || '').matchAll(/<c(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = attr(cm[1], 'r');
      const i = at && /^[A-Z]+\d+$/.test(at) ? colIdx(at) : next;
      next = i + 1;
      const t = attr(cm[1], 't') || 'n';
      const body = cm[2] || '';
      const v = (/<v(?=[\s>])[^>]*>([\s\S]*?)<\/v>/.exec(body) || [])[1];
      let s = '';
      if (t === 's') s = sst[+v] ?? '';
      else if (t === 'inlineStr') s = runText((/<is(?=[\s>])[^>]*>([\s\S]*?)<\/is>/.exec(body) || [])[1] || '');
      else if (v != null) s = unxml(v);
      if (i >= 0 && i < 200) r[i] = s;
    }
    const cells = Array.from({ length: r.length }, (_, i) => String(r[i] ?? '').trim());
    if (!cells.some(Boolean)) continue;
    total++;
    if (rows.length < max) rows.push(cells);
  }
  return { rows, total };
}
// 통합문서에서 첫 시트의 파일 이름 (workbook.xml 차례 → rels)
async function firstSheet(z, dec) {
  const wb = bare(dec.decode((await z.read('xl/workbook.xml')) || new Uint8Array()));
  const rid = attr((/<sheet(?=[\s/>])([^>]*)/.exec(wb) || [])[1], 'id');
  const rels = bare(dec.decode((await z.read('xl/_rels/workbook.xml.rels')) || new Uint8Array()));
  let target = '';
  for (const m of rels.matchAll(/<Relationship(?=[\s/>])([^>]*)>/g)) if (rid && attr(m[1], 'Id') === rid) target = attr(m[1], 'Target') || '';
  if (target) { const p = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`; if (z.has(p)) return p; }
  return z.has('xl/worksheets/sheet1.xml') ? 'xl/worksheets/sheet1.xml' : '';
}

// ---------------------------------------------------------------- csv
// 따옴표 안의 쉼표·줄바꿈을 지켜요. 한글 엑셀이 저장한 csv(EUC-KR)도 읽어요
export function parseCsv(text, max = MAX_ROWS) {
  const rows = [];
  let total = 0, row = [], cell = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  const end = () => { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) { total++; if (rows.length < max) rows.push(row); } row = []; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && !cell) q = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; end(); }
    else cell += ch;
  }
  if (cell || row.length) end();
  return { rows, total };
}
const decodeText = (buf) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('euc-kr').decode(buf); } };

// 파일 → { rows, total } (빈 줄 빼고, 앞 MAX_ROWS 줄까지. total 로 몇 줄을 못 읽었는지 알려요)
export async function readSheet(file) {
  if (isOldXls(file)) throw err('xls');
  if (!isSheet(file)) throw err('type');
  if (file.size > MAX_BYTES) throw err('big');
  const buf = await file.arrayBuffer();
  if (/\.csv$/i.test(file.name)) return parseCsv(decodeText(buf));
  const z = openZip(buf);
  const dec = new TextDecoder();
  const path = await firstSheet(z, dec);
  if (!path) throw err('nosheet');
  const sst = z.has('xl/sharedStrings.xml') ? sharedStrings(dec.decode(await z.read('xl/sharedStrings.xml'))) : [];
  return sheetRows(dec.decode(await z.read(path)), sst);
}

const latin = (s) => /[A-Za-z]{2,}/.test(s) && !/[가-힣]/.test(s);
const hangul = (s) => /[가-힣]/.test(s);
// 영어가 가장 많은 칸과 한글이 가장 많은 칸. 첫 줄이 '단어, 뜻'처럼 머리줄이면 빼요
export function guessCols(rows) {
  const n = Math.max(0, ...rows.map((r) => r.length));
  const score = (f) => Array.from({ length: n }, (_, i) => rows.slice(0, 200).filter((r) => f(r[i] || '')).length);
  const L = score(latin);
  const H = score(hangul);
  const en = L.indexOf(Math.max(...L));
  let ko = -1;
  let best = 0;
  H.forEach((v, i) => { if (i !== en && v > best) { best = v; ko = i; } });
  const head = rows.length > 1 && /^(단어|word|영어|english|문장|sentence|no\.?|번호)$/i.test((rows[0][en] || '').trim()) ? 1 : 0;
  return { en, ko, head, n };
}
// 칸 안의 줄바꿈·탭은 띄어쓰기로 (한 칸이 두 줄로 갈라져 영어와 뜻의 짝이 깨지지 않게, GPT PR623)
export const cellText = (s) => String(s ?? '').replace(/\s*[\r\n\t]+\s*/g, ' ').trim();
// 칸을 정한 뒤 '영어<탭>뜻' 줄로 (붙여 넣기 화면이 그대로 받아요)
export const toLines = (rows, { en, ko, head }) => rows.slice(head).map((r) => [cellText(r[en]), ko >= 0 ? cellText(r[ko]) : '']).filter(([e]) => e).map(([e, k]) => (k ? `${e}\t${k}` : e)).join('\n');
