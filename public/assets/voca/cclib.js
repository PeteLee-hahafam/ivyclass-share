// 클래스카드에서 옮긴 학원 자료 (2026-11-08에 읽어 온 세트 6,851개 전부)
//   /media/voca/cc/index.json  세트 목록 (이름, 묶음, 카드 수, 만든 선생님, 어느 묶음 파일에 있는지, 정리 상태와 이유)
//     st: k 남긴 세트, d 중복이라 뺀 세트, c 합본이라 뺀 세트, v 단어, 문장 카드로 못 바꿔서 보기만 되는 세트
//     t: w 단어, s 문장, v 보기만 (드릴, 용어, 국어 자료)
//   /media/voca/cc/pNN.json    카드 묶음 파일. 그 묶음의 세트를 처음 넣거나 열 때만 읽어요
// 넣은 세트는 반 설정(lab.sets, lab.ssets)에 번호만 남기고 카드는 이 파일에서 읽어요.
// (세트 하나가 2천 장이 넘기도 해서 저장소 문서 하나에 다 담을 수 없어요)
// 2026-11-14: 아이비에듀 VOCA MASTER 8권(세트 240개)의 뜻, 철자, 품사 표시를 고쳐 묶음 파일 여섯 개를 다시 올렸어요 (v=5).
//   고치기 전 파일은 보관함에 pNN_bak1114.json 으로 남아 있어요 (p04, p05, p06, p07, p12, p13).
// 자료 파일은 강의실 보관함(R2 voca/cc/)에 있어요. 처음 한 번 반 → 단어에서 자료 꾸러미를 올려요 (src/api_voca.js).
import { BOOK_EX, BOOK_ETY, BOOK_FIX } from './bookfix.js';
import { keyOf, useBookFix } from './core.js';
// 세트에 얹는 고친 뜻 (core.js fixSet). 이 파일은 로그인한 뒤에만 읽어요
useBookFix(BOOK_FIX);
const BOOK_EX_V = 'b=9';
const V = 'v=5';
const EN = /[A-Za-z]/;
let indexP = null;
const parts = {};
const cache = {};

export function ccIndex() {
  if (!indexP) {
    indexP = fetch(`/media/voca/cc/index.json?${V}`, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error('cc'); return r.json(); })
      .catch((e) => { indexP = null; throw e; });
  }
  return indexP;
}
function part(p) {
  if (!parts[p]) {
    parts[p] = fetch(`/media/voca/cc/p${String(p).padStart(2, '0')}.json?${V}`, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error('cc'); return r.json(); })
      .then((arr) => new Map(arr.map((x) => [x.id, x])))
      .catch((e) => { delete parts[p]; throw e; });
  }
  return parts[p];
}

// 묶음 이름: '폴더 > Reader's Bank > Level 1' → { kind: '폴더', name: "Reader's Bank > Level 1" }
export function groupLabel(g) {
  const m = /^(폴더|클래스) > (.*)$/.exec(g || '');
  return m ? { kind: m[1], name: m[2] } : { kind: '', name: g || '기타' };
}

// 클래스카드 예문 칸: 'He makes {occasional} visits ... 그는 가끔 ...' 처럼 영어 문장과 해석이 한 칸에 있고,
// 예문 뒷면에는 문장 속 낱말 꼴이 들어 있어요. 영어와 해석을 나누고 {} 표시는 지워요.
export function splitExample(ex, exb) {
  const s = String(ex || '').trim();
  if (!EN.test(s)) return null;
  const i = s.search(/[가-힣]/);
  let en = (i < 0 ? s : s.slice(0, i)).trim();
  let ko = i < 0 ? '' : s.slice(i).trim();
  const lead = /[(\[“"'‘]+$/.exec(en);
  if (lead) { ko = lead[0] + ko; en = en.slice(0, -lead[0].length).trim(); }
  const b = String(exb || '').trim();
  if (!ko && /[가-힣]/.test(b)) ko = b;
  const form = (/\{([^}]+)\}/.exec(en) || [])[1] || (/[가-힣]/.test(b) ? '' : b);
  en = en.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  return en && EN.test(en) ? { en, ko, form } : null;
}

// 목록의 한 줄을 체험판 단어장, 문장 모양으로 바꿔요
function toSet(meta, it) {
  const where = groupLabel(meta.g).name;
  const note = meta.u ? `${meta.u} 선생님, ${where}` : where;
  if (it.t === 's') {
    return {
      id: meta.id, track: 's', kind: 'cc', name: meta.name, note, g: meta.g, u: meta.u || '', st: meta.st || 'k', why: meta.why || '',
      sents: it.b.filter((b) => EN.test(b[0]) && b[1]).map(([en, ko, ch]) => ({
        en, ko, chunks: Array.isArray(ch) ? ch.map((e) => [e, '']) : [], wrong: [], src: '', tag: '',
      })),
    };
  }
  return {
    id: meta.id, kind: 'cc', name: meta.name, note, g: meta.g, u: meta.u || '', st: meta.st || 'k', why: meta.why || '',
    words: it.b.filter((b) => EN.test(b[0]) && (b[1] || b[4])).map(([en, ko = '', ex = '', exb = '', def = '']) => {
      const e = splitExample(ex, exb);
      return {
        en, pos: '', ko: ko || def, kl: ko && def ? `${ko} (영영: ${def})` : ko || def, f: 0,
        sen: e ? e.en : '', src: '', form: (e && e.form) || en, tr: e ? e.ko : '', syn: [], ant: [],
      };
    }),
  };
}

export const ccCached = (id) => cache[id] || null;
export const ccCanAdd = (meta) => meta.t === 'w' || meta.t === 's';
// 묶음 파일의 카드 그대로 (미리 보기용, 보기만 되는 세트도)
export async function ccRaw(meta) {
  const m = await part(meta.p);
  return m.get(meta.id) || null;
}
export const ccAll = () => cache;
// 세트 하나 읽기 (한 번 읽은 것은 다시 받지 않아요)
export async function ccLoad(meta) {
  // 어원을 못 받은 VETERAN 1 세트(그때 반에 꺼져 있던 세트)는 다음에 읽을 때 다시 얹어 봐요
  if (cache[meta.id] && !cache[meta.id].etyMiss) return cache[meta.id];
  if (!ccCanAdd(meta)) throw new Error('view-only');
  const m = await part(meta.p);
  const it = m.get(meta.id);
  if (!it) throw new Error('missing');
  const ex = await bookExamples(meta.id);
  if (cache[meta.id] && !ex) return cache[meta.id];
  const set = withBookExamples(toSet(meta, it), ex);
  // 어원이나 책 예문을 못 받은 세트는 표시해 두고 다음에 읽을 때 다시 얹어요 (단어 화면이 31초 뒤 한 번 더 받아요, voca/app.js)
  cache[meta.id] = (BOOK_ETY[meta.id] || BOOK_EX[meta.id]) && !ex ? { ...set, etyMiss: true } : set;
  return cache[meta.id];
}

// 아이비 보카마스터 2.0 책에 실린 확정 예문 (권마다 파일 하나, 그 권의 세트를 처음 읽을 때만 받아요).
// 파일을 못 받으면 예문 없이 그대로 보여 줘요 (단어 공부는 막지 않아요).
// 로그인한 사람에게만 열려요. 원장님 학원 사이트는 같은 주소로 학원 열쇠로 받은 예문을 줘요 (서버 src/share.js PROTECT)
const bookFiles = {};
const isJson = (r) => r.ok && /json/i.test(r.headers.get('Content-Type') || '');
function bookExamples(id) {
  if (BOOK_ETY[id]) return etyOf(BOOK_ETY[id], id);
  const code = BOOK_EX[id];
  if (!code) return null;
  // 못 받았으면(인터넷, 로그인이 풀림, 원장님 사이트의 열쇠) 30초 뒤에 다시 받아 봐요. 열어 둔 화면이 새로 고침 없이 되살아나게 (GPT 7870763637)
  const cur = bookFiles[code];
  if (!cur || (cur.failed && Date.now() - cur.at > 30000)) {
    const ent = { at: Date.now(), failed: false };
    ent.p = fetch(`/assets/voca/book/${code}.json?${BOOK_EX_V}`, { credentials: 'same-origin' })
      .then((r) => (isJson(r) ? r.json() : null))
      .catch(() => null)
      .then((all) => {
        if (!all) ent.failed = true;
        return all;
      });
    bookFiles[code] = ent;
  }
  return bookFiles[code].p.then((all) => (all && all[id]) || null);
}
// VETERAN 1 어원 분해는 서버에서 받아요 (/api/voca/ety, GPT VM-1202-04): 선생님은 전체, 학생은 반에 켜진 세트만.
// 받은 묶음에 없는 세트를 찾으면 (반에 새로 켠 세트) 한 번 더 받아요. 못 받으면 어원 없이 그대로 보여요 (단어 공부는 막지 않아요)
const etyFiles = {};
function etyOf(b, id) {
  const get = () => ({ at: Date.now(), p: fetch(`/api/voca/ety?b=${b}`, { credentials: 'same-origin', cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null) });
  if (!etyFiles[b]) etyFiles[b] = get();
  const cur = etyFiles[b];
  return cur.p.then((all) => {
    if (all && all[id]) return all[id];
    // 30초 넘게 지난 묶음에 없으면 한 번 더 받아요 (그 사이 반에 켠 세트). 막 받은 묶음이면 그대로 둬요 (끈 세트마다 다시 받지 않게)
    if (etyFiles[b] === cur && Date.now() - cur.at > 30000) etyFiles[b] = get();
    return etyFiles[b] === cur ? null : etyFiles[b].p.then((a2) => (a2 && a2[id]) || null);
  });
}
// 원래 자료에 예문이 없는 단어에만 책의 예문을 넣어요 (있던 예문과 학생 기록은 그대로 둬요)
export function withBookExamples(set, ex) {
  if (!ex || !set || !set.words) return set;
  const examples = new Map(Object.entries(ex));
  // 묶음 파일에서 철자를 이미 바로잡았어도 예전 표제어로 저장한 책 예문을 찾아요.
  for (const [oldKey, fix] of Object.entries(BOOK_FIX[set.id] || {})) {
    const newKey = keyOf(fix.en);
    if (newKey && !examples.has(newKey) && Object.hasOwn(ex, oldKey)) {
      examples.set(newKey, ex[oldKey]);
    }
  }
  // 한 세트에 철자가 같은 표제어가 둘이면 (눕다 lie, 거짓말하다 lie) 둘째부터는 '철자|2' 로 저장한 예문을 써요.
  const seen = new Map();
  return {
    ...set,
    words: set.words.map((w) => {
      const k = keyOf(w.en);
      const n = (seen.get(k) || 0) + 1;
      seen.set(k, n);
      const e = (n > 1 && examples.get(`${k}|${n}`)) || examples.get(k);
      // VETERAN 1 (어원편)은 예문 대신 책의 어원 분해를 얹어요 (서버 /api/voca/ety: e 어원, n 설명, a 보탤 뜻·표현, g 어근 묶음, 12/2)
      if (e && !Array.isArray(e)) return e.e ? { ...w, ety: e.e, etyNote: e.n || '', etyAdd: Array.isArray(e.a) ? e.a : [], etyRoot: e.g || '' } : w;
      return e && !w.sen ? { ...w, sen: e[0], tr: e[1], form: e[2] || w.en } : w;
    }),
  };
}
// 반 설정에 번호만 있는 세트들을 읽어요 (목록에서 사라진 번호는 빈 세트로 둬요)
// onStep(받은 묶음 파일 수, 받을 묶음 파일 수): 처음 열 때 얼마나 받았는지 보여 주려고
export async function ccLoadIds(ids, onStep) {
  const idx = await ccIndex();
  const meta = new Map(idx.sets.map((s) => [s.id, s]));
  const need = [...new Set(ids.map((id) => meta.get(id)).filter((m) => m && ccCanAdd(m)).map((m) => m.p))];
  let got = 0;
  if (onStep) onStep(0, need.length);
  await Promise.all(need.map((p) => part(p).then(() => { got += 1; if (onStep) onStep(got, need.length); })));
  await Promise.all(ids.map(async (id) => {
    const m = meta.get(id);
    if (m && ccCanAdd(m)) await ccLoad(m);
    else cache[id] = { id, kind: 'cc', name: '클래스카드 세트 (찾을 수 없음)', note: '목록에서 빠진 세트예요', g: '', u: '', words: [] };
  }));
}
