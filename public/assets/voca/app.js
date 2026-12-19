// 아이비 보카마스터를 아이비클래스에 붙여요: 반 → 단어(선생님), 학생 앱 단어 탭(학생)
// 단어 체험판의 lab.js 가 하던 일(단어장 모으기, 자료 고침 얹기, 클래스카드 카드 읽기)을 여기서 하고,
// 화면(teacher.js, student.js)과 계산(core.js)은 체험판과 같아요. 저장은 store.js 가 강의실 서버로 해요
import { html, useState, useEffect, useRef, useAsync, Icon, Btn, Empty, Skel, Seg, Modal, toast, api } from '../ui.js';
import * as core from './core.js';
import { LIBRARY, setLibrary, isSent } from './library.js';
import { ccLoadIds, ccAll, ccIndex, ccLoad } from './cclib.js';
import { labIdiomIds, idiomLoadForLab, idiomScope, idiomWhy } from './idiom.js';
import { labTopicBooks, topicLoadForLab, topicWhy, topicLabel, TOPIC_SET } from './topic.js';
import { createStore } from './store.js';
import { TeacherApp, SetPicker, AddModal, TYPE_W, TYPE_S } from './teacher.js';
import { StudentApp } from './student.js';
import { IvyPlanImport } from './ivyplan.js';

(function loadCss() {
  const href = '/assets/voca/voca.css';
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  document.head.appendChild(l);
})();

// 날짜: 모든 반과 학생이 같은 날 번호를 써요 (반을 옮겨도 기록이 맞게). 0일 = 2025년 1월 1일
const BASE = new Date('2025-01-01T12:00:00');
const WEEK = '일월화수목금토';
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function today() {
  const n = new Date();
  const d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12);
  return Math.round((d - BASE) / 86400000);
}
const dateObj = (off) => {
  const d = new Date(BASE.getTime());
  d.setDate(d.getDate() + off);
  return d;
};
const dateLbl = (off) => {
  const d = dateObj(off);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
};
const rel = (n) => (n <= 0 ? '오늘' : n === 1 ? '내일' : n === 2 ? '모레' : `${n}일 뒤`);

// 반 설정이 아직 없을 때 (선생님이 처음 단어 탭을 열면)
const NEW_LAB = { v: 2, dailyNew: 10, dailyNewSent: 2, wordMode: 'mix', sentMode: 'mix', sets: [], ssets: [] };

// ------------------------------------------------------------ 소리 (브라우저 읽어 주기)
const canSpeak = (() => {
  try {
    return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function';
  } catch {
    return false;
  }
})();
let voice = null;
function pickVoice() {
  try {
    const vs = window.speechSynthesis.getVoices() || [];
    voice = vs.find((v) => /en[-_]US/i.test(v.lang) && /Samantha|Google US|Aria|Jenny|Natural/i.test(v.name)) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
  } catch {
    voice = null;
  }
}
if (canSpeak) {
  pickVoice();
  try {
    window.speechSynthesis.onvoiceschanged = pickVoice;
  } catch {
    /* 무시 */
  }
}
let finishSpeech = null;
function speak(text, rate = 0.9, onFinish) {
  if (!canSpeak || !text) return;
  const words = Array.isArray(text) ? text : [text];
  const synth = window.speechSynthesis;
  finishSpeech?.();
  let index = 0;
  const finish = () => {
    if (finishSpeech !== finish) return;
    finishSpeech = null;
    onFinish?.();
  };
  const next = () => {
    if (finishSpeech !== finish) return;
    if (index === words.length) { finish(); return; }
    try {
      const u = new window.SpeechSynthesisUtterance(words[index++]);
      u.lang = 'en-US';
      u.rate = rate;
      if (voice) u.voice = voice;
      u.onend = next;
      u.onerror = finish;
      synth.speak(u);
    } catch { finish(); }
  };
  finishSpeech = finish;
  try {
    synth.cancel();
    next();
  } catch { finish(); }
  return () => {
    // 화면을 떠나는 동안 시험 첫 문제의 발음이 먼저 시작될 수 있어요.
    if (finishSpeech !== finish) return;
    finish();
    synth.cancel();
  };
}

// ------------------------------------------------------------ 세트 모으기 (체험판 lab.js 와 같아요)
const fixCache = new WeakMap();
function fx(set, fix) {
  if (!set) return set;
  fix = fix || null;
  const c = fixCache.get(set);
  if (c && c.fix === fix) return c.out;
  const out = core.fixSet(set, fix);
  fixCache.set(set, { fix, out });
  return out;
}
const exNameCache = new WeakMap();
function exNamed(e, base) {
  const name = `${base.name} 예문`;
  if (e.name === name) return e;
  const c = exNameCache.get(e);
  if (c && c.name === name) return c.out;
  const out = { ...e, name, note: `단어장 '${base.name}'에 붙어 있던 예문` };
  exNameCache.set(e, { name, out });
  return out;
}
const exCache = new WeakMap();
function exOf(base) {
  let e = exCache.get(base);
  if (e === undefined) {
    e = core.exampleSet(base);
    exCache.set(base, e);
  }
  return e;
}
const same = (a, b) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);
function memoIndex() {
  const m = { w: { refs: null, v: null }, s: { refs: null, v: null } };
  return (slot, sets, build) => {
    const x = m[slot];
    if (!same(x.refs, sets)) {
      x.refs = sets;
      x.v = build(sets);
    }
    return x.v;
  };
}

// 견본 자료(기출 어휘, 강의 단어)는 보관함에서 한 번만 받아요
let libP = null;
function loadLibrary() {
  if (!libP) {
    libP = fetch('/media/voca/cc/library.json', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setLibrary(list))
      .catch(() => {
        libP = null;
      });
  }
  return libP;
}

function useVoca({ cid, as }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState(null);
  const [lec, setLec] = useState(NO_LEC);
  const ref = useRef(null);
  useEffect(() => {
    setSt(null);
    setErr(null);
    setLec(NO_LEC);
    const s = createStore({ cid, as, poll: as || !cid ? 45000 : 20000 });
    ref.current = s;
    const off = s.subscribe((x) => x.ready && setSt(x));
    s.onError((m) => toast(m, 'err'));
    Promise.all([s.init(), loadLibrary()]).catch(setErr);
    // 강의 단어 (못 받아도 단어 공부는 그대로 해요)
    let on = true;
    api(`/api/voca/lec${as ? `?as=${as}` : cid ? `?class_id=${cid}` : ''}`)
      .then((d) => on && d && Array.isArray(d.sets) && setLec({ sets: d.sets, done: d.done || {} }))
      .catch(() => {});
    return () => {
      on = false;
      off();
      s.close();
    };
  }, [cid, as]);
  return { st: st && { ...st, lec }, err, store: ref.current };
}

// ------------------------------------------------------------ 강의 단어 (11/10)
// 반에 낸 강의를 다 본 학생에게 다음 날부터 그 강의의 단어와 문장이 새로 배울 것 맨 앞에 들어가요 (선생님이 넣지 않아도 돼요).
// 학생 앱은 그 학생이 다 본 강의만, 선생님 화면은 반 학생 누구든 받은 강의를 단어장 뒤에 붙여 현황을 세요
const NO_LEC = { sets: [], done: {} };
function lecUnlocked(lec, sid, day) {
  return Object.entries((lec && lec.done && lec.done[sid]) || {})
    .filter(([, at]) => dayOfDate(new Date(at * 1000)) < day)
    .sort((a, b) => a[1] - b[1])
    .map(([lid]) => lid);
}
function lecPick(lec, sids, day) {
  const by = new Map((lec.sets || []).map((s) => [s.id, s]));
  const ids = [...new Set(sids.flatMap((sid) => lecUnlocked(lec, sid, day)))];
  return {
    words: ids.map((id) => by.get(`lec${id}`)).filter(Boolean),
    sents: ids.map((id) => by.get(`lec${id}s`)).filter(Boolean),
  };
}

// 넣어 둔 클래스카드 세트의 카드 읽기 (처음 열 때 한 번)
function useCc(lab) {
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState(false);
  const [step, setStep] = useState(null);
  const [tries, setTries] = useState(0);
  const have = ccAll();
  const need = lab ? [...new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => core.exBase(x.id)))].filter((id) => /^cc-/.test(id) && !have[id]) : [];
  const key = need.join(',');
  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    setErr(false);
    ccLoadIds(key.split(','), (a, b) => on && setStep([a, b]))
      .then(() => on && setTick((t) => t + 1))
      .catch(() => on && setErr(true));
    return () => {
      on = false;
    };
  }, [key, tries]);
  const enabled = (lab?.sets || []).filter((x) => x.on).map((x) => core.exBase(x.id));
  const missingEty = [...new Set(enabled.filter((id) => have[id]?.etyMiss))].sort().join(',');
  useEffect(() => {
    if (!missingEty) return undefined;
    let on = true;
    const attach = () => ccLoadIds(missingEty.split(','))
      .then(() => on && setTick((t) => t + 1))
      .catch(() => {});
    // 수업 도중 단원이 켜졌거나 어원·책 예문을 못 받았으면 단어 공부는 열어 두고 별도로 확인해요.
    attach();
    const retry = setTimeout(attach, 31000);
    return () => { on = false; clearTimeout(retry); };
  }, [missingEty]);
  return { need, loading: need.length > 0 && !tick, err, step, retry: () => setTries((n) => n + 1) };
}

// 반 단어장의 숙어 단원 세트 읽기 (설계 stage3 C-1). 클래스카드와 달리 화면을 막지 않아요: 못 받으면 err 로 알리고 다른 공부는 그대로.
// 화면에 들어올 때마다(그리고 반·계정·미리보기 학생이 바뀌면) 판과 권한을 다시 확인해요. 확인 전에는 예전 결과를 쓰지 않아요 (GPT PR604)
function useIdiom(lab, admin, who) {
  const [res, setRes] = useState({ k: '', sets: null, err: null });
  const [tries, setTries] = useState(0);
  const need = labIdiomIds(lab);
  const key = need.join(',');
  const scope = idiomScope(admin, who);
  // 결과는 그 결과를 낸 요청(범위·단원·다시 불러오기 횟수)과 지금이 같을 때만 써요. 범위가 바뀐 첫 화면에서 예전 결과를 돌려주지 않게 (GPT PR604 r2)
  const k = `${scope}|${key}|${tries}`;
  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    idiomLoadForLab({ admin, scope, force: tries > 0 })
      .then((r) => on && setRes({ k, sets: r.sets, err: null }))
      .catch((e) => on && setRes({ k, sets: null, err: e }));
    return () => { on = false; };
  }, [k]);
  const cur = !!key && res.k === k;
  const sets = cur ? res.sets : null;
  const err = cur ? res.err : null;
  return { need, sets, err, loading: !!key && !cur, ready: !key || !!sets, retry: () => setTries((n) => n + 1) };
}
// 반 단어장의 증보 편·MASTER 단원 세트 읽기 (12/2, topic.js). 숙어처럼 화면을 막지 않아요: 못 받으면 err 로 알리고 다른 공부는 그대로
function useTopic(lab, who) {
  const [res, setRes] = useState({ k: '', sets: null, err: null });
  const [tries, setTries] = useState(0);
  const need = labTopicBooks(lab);
  // 다시 읽는 기준은 켜진 단원 목록이에요 (같은 책에서 단원만 바뀌어도 서버가 새 목록을 주게, GPT VM-1202-03 재검)
  const key = [...new Set(((lab && lab.sets) || []).filter((x) => x && x.on === true && TOPIC_SET.test(String(x.id))).map((x) => x.id))].sort().join(',');
  const k = `${who}|${key}|${tries}`;
  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    // 한 권이 실패해도 받은 권은 쓰고, 실패한 권(bad)만 알려서 다시 받게 해요 (GPT VM-1202-03)
    topicLoadForLab(lab)
      .then((r) => on && setRes({ k, sets: r.sets, err: r.failed.length ? r.failed[0].err : null, bad: r.failed.map((x) => x.b) }))
      .catch((e) => on && setRes({ k, sets: null, err: e, bad: need }));
    return () => { on = false; };
  }, [k]);
  const cur = !!key && res.k === k;
  return { need, bad: cur ? res.bad || [] : [], sets: cur ? res.sets : null, err: cur ? res.err : null, loading: !!key && !cur, ready: !key || !!(cur && res.sets), retry: () => setTries((n) => n + 1) };
}
function TopicNote({ tp }) {
  if (!tp || !tp.err) return null;
  return html`<div class="notice amber" style="margin:10px 0"><${Icon} name="info" /><div>${(tp.bad && tp.bad.length ? tp.bad : tp.need).map(topicLabel).join(', ')} 단원 자료를 불러오지 못했어요. ${topicWhy(tp.err.message)} 다른 단어 공부는 그대로 할 수 있어요.
    <div style="margin-top:6px"><${Btn} size="sm" icon="refresh" onClick=${tp.retry}>다시 불러오기</${Btn}></div></div></div>`;
}
const bookSets = (idm, tp) => (idm.sets || tp.sets ? { ...(idm.sets || {}), ...(tp.sets || {}) } : null);
function IdiomNote({ idm }) {
  if (!idm || !idm.err) return null;
  return html`<div class="notice amber" style="margin:10px 0"><${Icon} name="info" /><div>숙어 자료를 불러오지 못했어요 (숙어 단원 ${idm.need.length}개). ${idiomWhy(idm.err.message)} 다른 단어 공부는 그대로 할 수 있어요.
    ${idm.retry && html`<div style="margin-top:6px"><${Btn} size="sm" icon="refresh" onClick=${idm.retry}>다시 불러오기</${Btn}></div>`}</div></div>`;
}

// 책 QR (12/11 원장님): 반에 켜지 않은 권이어도 책의 QR 로 온 학생은 그 Day 를 보고 시험까지 볼 수 있어요.
// 반 단어장에 없을 때만 자료 목록에서 같은 권·Day 세트를 읽어 여기 둬요 (반 설정과 숙제에는 넣지 않아요)
const qrSets = new Map();
async function loadQrDay(code, day, fix) {
  if (!core.isBookQr({ code, day })) return null;
  const catalog = await ccIndex();
  const meta = core.findQrMeta(catalog.sets, code, day, fix);
  return meta ? keepQr(meta, fix) : null;
}
// 새로 고침 뒤 이어 풀던 책 퀴즈의 세트를 다시 읽어요 (GPT #1115: 기록을 버리지 않게)
async function loadQrSet(setId, fix) {
  const catalog = await ccIndex();
  const meta = core.findQrSetMeta(catalog.sets, setId, fix);
  return meta ? keepQr(meta, fix) : null;
}
async function keepQr(meta, fix) {
  const set = fx(await ccLoad(meta), fix);
  if (core.qrVisible([set], fix).length === 0) return null;
  qrSets.set(set.id, set);
  return set.id;
}
// 학원 전체에서 숨긴 세트는 이미 읽어 둔 것이어도 쓰지 않아요
const qrNow = (fix) => core.qrVisible([...qrSets.values()], fix);

const keepMemo = new WeakMap();   // 찾아보기에 이미 낸 시험의 낱말을 넣었는지 (단어장 찾아보기마다)
function buildCtx(st, store, memo, extra) {
  const lab = st.lab || NEW_LAB;
  const fix = st.fix;
  // 숙어 단원 세트는 이 화면이 방금 확인한 결과(extra.idiomSets)만 써요
  const raw = { ...Object.fromEntries(LIBRARY.map((s) => [s.id, s])), ...ccAll(), ...((extra && extra.idiomSets) || {}), ...st.sets };
  const baseSets = {};
  const gone = (fix && fix.hidden) || {};   // 지운 세트 (11/22): 학원 전체에서 빼요. 학생 기록은 남아요
  for (const id in raw) if (!gone[id]) baseSets[id] = fx(raw[id], fix);
  const allSets = { ...baseSets };
  for (const x of lab.ssets || []) {
    if (!core.isExId(x.id)) continue;
    const b = baseSets[core.exBase(x.id)];
    if (st.sets && st.sets[x.id]) {
      if (b) allSets[x.id] = exNamed(allSets[x.id], b);
      continue;
    }
    if (b && b.words) allSets[x.id] = fx(exOf(b), fix);
  }
  const pick = (list, sent) => (list || []).filter((x) => x.on).map((x) => allSets[x.id]).filter((s) => s && isSent(s) === sent);
  const day = today();
  // 강의 단어: 학생은 자기가 다 본 강의를 새로 배울 것 맨 앞에, 선생님 화면은 반 학생 누구든 받은 강의를 단어장 뒤에
  const lec = st.lec || NO_LEC;
  const me = st.me || null;
  const L = lecPick(lec, me ? [me] : Object.keys(lec.done || {}), day);
  const lw = L.words.map((s) => fx(s, fix));
  const ls = L.sents.map((s) => fx(s, fix));
  for (const s of [...lw, ...ls]) allSets[s.id] = s;
  // 학생별 책 (11/14): 책을 정한 학생은 자기 책의 Day 를 맨 앞에 두고, 다른 책에만 있는 단어는 새로 꺼내지 않아요
  const wsets = pick(lab.sets, false);
  const myBook = me && lab.books ? lab.books[me] : null;
  const bo = myBook ? core.bookOrder(wsets, myBook) : null;
  const index = memo('w', me ? [...lw, ...(bo ? bo.sets : wsets)] : [...wsets, ...lw], core.buildIndex);
  core.markOff(index, bo ? bo.off : null, myBook);
  const sindex = memo('s', me ? [...ls, ...pick(lab.ssets, true)] : [...pick(lab.ssets, true), ...ls], core.buildSentIndex);
  // 이미 낸 시험의 낱말 (11/22 GPT 검토 PR505): 시험에 담아 둔 낱말, 없으면 지운 세트와 반에서 뺀 세트에서 찾아요 (예전에 낸 시험)
  let spare = null;
  const findSpare = (k, track) => {
    if (!spare) {
      const ids = [...Object.keys(gone), ...(lab.sets || []).map((x) => x.id), ...(lab.ssets || []).map((x) => x.id), ...Object.keys(st.sets || {})];
      const ss = [...new Set(ids)].map((id) => raw[id] && fx(raw[id], fix)).filter(Boolean);
      spare = { w: core.buildIndex(ss.filter((x) => !isSent(x))), s: core.buildSentIndex(ss.filter((x) => isSent(x))) };
    }
    return spare[track].map.get(k) || null;
  };
  // 시험이나 단어장이 바뀔 때, 그리고 찾을 곳(숨긴 클래스카드 세트가 다 읽힘, 반 설정에 남긴 낱말, 지운 세트 목록, 직접 넣은 세트)이 바뀔 때 다시 봐요
  // (GPT PR505 재검수: 첫 화면에서는 클래스카드 자료가 아직 안 읽혀서 숨긴 세트의 낱말을 못 찾고, 읽힌 뒤에도 단어장이 그대로라 다시 보지 않던 것)
  const ccN = Object.keys(ccAll()).length;
  const km = keepMemo.get(index);
  if (!km || km.tests !== st.tests || km.s !== sindex || km.cc !== ccN || km.keep !== lab.keep || km.skeep !== lab.skeep || km.gone !== gone || km.sets !== st.sets) {
    core.keepTestWords(Object.values(st.tests || {}), index, sindex, (k, track) => (track === 's' ? lab.skeep : lab.keep)?.[k] || findSpare(k, track));
    keepMemo.set(index, { tests: st.tests, s: sindex, cc: ccN, keep: lab.keep, skeep: lab.skeep, gone, sets: st.sets });
  }
  const students = (st.roster || []).map((r) => ({ ...(st.students[r.sid] || { sid: r.sid, cards: {}, scards: {}, streak: 0, lastDone: null, log: [], ses: null }), sid: r.sid, name: r.name }));
  const allTests = Object.values(st.tests || {}).sort((a, b) => b.day - a.day || String(b.id).localeCompare(String(a.id)));
  // 종이 시험 기록(paper: 인쇄한 시험지나 직접 넣은 기록)은 학생 앱 시험과 따로 (학생 앱에는 보이지 않아요)
  const tests = allTests.filter((t) => !t.paper);
  const papers = allTests.filter((t) => t.paper);
  const withQr = () => (qrSets.size ? [...wsets, ...qrNow(fix).filter((q) => !wsets.some((w) => w.id === q.id))] : wsets);
  const quizIndex = (ses) => ses.bookUnit ? core.bookUnitIndex(withQr(), ses.bookUnit) : ses.track === 's' ? sindex : index;
  const sayCard = (ses) => {
    const c = ses && !ses.fin ? ses.q[ses.pos] : null;
    if (!c) return;
    const x = quizIndex(ses)?.map.get(c.entry || c.k);
    if (!x) return;
    if (ses.track === 's') {
      if (c.t === 'learn' || c.t === 'tl') speak(x.en, 0.85);
    } else if (c.t === 'learn' || c.t === 'l' || c.t === 'lc') speak(x.en);
  };
  return {
    lab: { ...lab, className: extra.className || '' },
    index,
    sindex,
    quizIndex,
    lecSets: { words: lw, sents: ls, all: lec.sets || [] },
    day,
    dayKey: ymd(dateObj(day)),
    dateObj,
    dateLbl,
    dayOf: (d) => dayOfDate(d),
    rel,
    tests,
    papers,
    students,
    allSets,
    findBookDay: (code, day) => core.findBookDay(wsets, code, day, raw) || core.findBookDay(qrNow(fix), code, day, raw),
    loadQrDay: (code, day) => loadQrDay(code, day, fix),
    loadQrSet: (setId) => loadQrSet(setId, fix),
    customSets: st.sets || {},
    fix,
    canSpeak,
    speak,
    sayCard,
    touch: () => {},
    touched: () => true,
    getLab: () => store.getState().lab || NEW_LAB,
    saveLab: (patch) => store.saveLab({ ...(store.getState().lab || NEW_LAB), ...patch }),
    saveSet: store.saveSet,
    deleteSet: store.deleteSet,
    saveFix: (f) => store.saveFix(f),
    patchFix: (field, key, value, log) => (store.patchFix ? store.patchFix(field, key, value, log) : Promise.resolve(false)),
    saveTest: store.saveTest,
    answerQuiz: st.live && st.me && !st.preview ? store.answerQuiz : null,
    pinQuiz: store.pinQuiz,
    finishQuiz: st.live && st.me && !st.preview ? store.finishQuiz : null,
    submitTest: st.live && st.me && !st.preview ? store.submitTest : null,
    pendingTest: st.live && st.me && !st.preview ? store.pendingTest : null,
    deleteTest: store.deleteTest,
    save: store.saveStudent,
    switchTo: null,
    ...extra,
  };
}

const Loading = ({ text }) => html`<div class="voca-load"><${Skel} h=${34} w="50%" mb=${16} /><${Skel} h=${120} /><div class="faint" style="font-size:13px;margin-top:8px">${text || ''}</div></div>`;

// ------------------------------------------------------------ 학습 보고서(report/page.js)가 반의 단어 기록을 읽을 때
// 화면 없이 한 번 읽어서 계산할 준비만 해요 (저장하지 않아요). 클래스카드 카드를 못 읽으면 뜻 없이 영어만 보여요
export const dayOfDate = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12) - BASE) / 86400000);
export { dateObj as vocaDate };
export async function loadVocaCtx(cid, extra = {}) {
  const params = new URLSearchParams({ class_id: String(cid) });
  if (extra.reportDays) {
    params.set('report_from', extra.reportDays.from);
    params.set('report_to', extra.reportDays.to);
  }
  const [st] = await Promise.all([api(`/api/voca/state?${params}`), loadLibrary()]);
  if (!st || !st.cid) return null;
  const lab = st.lab;
  if (lab) {
    const have = ccAll();
    const need = [...new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => core.exBase(x.id)))].filter((id) => /^cc-/.test(id) && !have[id]);
    if (need.length) await ccLoadIds(need).catch(() => {});
  }
  // 과제 내기 창: 숙어를 못 받으면 조용히 빼지 않고 ctx.idiomErr 로 알려요 (GPT PR604)
  let idiomSets = null;
  let idiomErr = null;
  const need = labIdiomIds(lab);
  if (need.length) {
    try { idiomSets = (await idiomLoadForLab({ admin: true, scope: idiomScope(true, `c${cid}`) })).sets; } catch (e) { idiomErr = { need, err: e }; }
  }
  // 증보 편·MASTER 단원 (topic.js): 못 받으면 숙어와 같이 idiomErr 로 알려요 (그 단원 세트를 시험에서 조용히 빼지 않게)
  if (labTopicBooks(lab).length) {
    // 받은 권은 쓰고, 못 받은 권의 단원만 idiomErr 에 넣어요 (GPT VM-1202-03)
    const tidsOf = (bs) => (lab.sets || []).filter((x) => x && x.on && bs.includes((TOPIC_SET.exec(x.id) || [])[1])).map((x) => x.id);
    let got;
    try { got = await topicLoadForLab(lab); } catch (e) { got = { sets: {}, failed: labTopicBooks(lab).map((b) => ({ b, err: e })) }; }
    idiomSets = { ...(idiomSets || {}), ...got.sets };
    if (got.failed.length) {
      idiomErr = { need: [...((idiomErr && idiomErr.need) || []), ...tidsOf(got.failed.map((x) => x.b))], err: (idiomErr && idiomErr.err) || got.failed[0].err };
    }
  }
  const noop = () => {};
  const store = { getState: () => st, saveLab: noop, saveFix: noop, patchFix: async () => false, saveSet: noop, deleteSet: noop, saveTest: noop, deleteTest: noop, saveStudent: noop };
  const ctx = buildCtx({ ...st, sets: st.sets || {}, tests: st.tests || {}, students: st.students || {}, roster: st.roster || [] }, store, memoIndex(), { ...extra, idiomSets, archivedTests: st.archivedTests || [] });
  return idiomErr ? { ...ctx, idiomErr } : ctx;
}

// ------------------------------------------------------------ 과제 내기 창의 '단어' 칸 (11/11 원장님 '보카도 숙제로')
// 고른 반마다 단어 시험을 하나씩 만들어 넣어요 (반 → 단어 → 시험 내기와 같은 시험). 반마다 켜 둔 단어장이 달라서 반을 모두 읽어
// 단어장을 합쳐 보여 줘요. 받을 학생을 골랐으면 그 학생에게만(per), '학생마다 틀린 것'이면 학생마다 자기가 틀린 것으로 만들어요
const ctxCache = new Map(); // 반 번호 → { at, p } (창을 다시 열어도 1분 안이면 다시 읽지 않아요)
export function loadClassVoca(cid) {
  const c = ctxCache.get(cid);
  if (c && Date.now() - c.at < 60000) return c.p;
  const p = loadVocaCtx(cid).catch(() => {
    ctxCache.delete(cid);   // 읽지 못한 반은 기억하지 않아요. 다시 누르면 바로 다시 읽어요 (11/22)
    return null;
  });
  ctxCache.set(cid, { at: Date.now(), p });
  // 숙어 자료를 받지 못한 결과는 1분 동안 다시 쓰지 않아요 (다음에 열거나 낼 때 숙어를 다시 읽게)
  p.then((ctx) => { const c2 = ctxCache.get(cid); if (ctx && ctx.idiomErr && c2 && c2.p === p) ctxCache.delete(cid); });
  return p;
}
// 과제 내기 창을 닫지 않고 그 반에 단어장을 넣어요 (11/22). 반 → 단어의 '자료 넣기'와 같은 창이에요.
// 닫을 때 저장이 끝나기를 기다렸다가 돌아가므로, 돌아가면 넣은 단어장이 목록에 보여요. 넣기만 하고 시험은 내지 않아요
function AddHere({ cid, name, onClose }) {
  const { st, err, store } = useVoca({ cid });
  const memo = useRef(memoIndex()).current;
  const cc = useCc(st && st.lab);
  const idm = useIdiom(st && st.lab, true, `c${cid}`);
  const tp = useTopic(st && st.lab, `c${cid}`);
  const [closing, setClosing] = useState(false);
  const close = async () => {
    if (closing) return;
    setClosing(true);
    try {
      if (store && store.flush) await store.flush();
    } catch {
      /* 저장 실패는 저장소가 알려요 */
    }
    ctxCache.delete(cid);
    onClose();
  };
  const title = name ? `자료 넣기 (${name})` : '자료 넣기';
  if (err) return html`<${Modal} title=${title} onClose=${onClose}><div class="notice amber"><${Icon} name="info" /><div>단어 화면을 열 수 없어요. ${err.message || ''}</div></div></${Modal}>`;
  if (!st || cc.loading) {
    return html`<${Modal} title=${title} onClose=${onClose}>${cc.err
      ? html`<div class="notice amber"><${Icon} name="info" /><div>클래스카드 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.
          <div style="margin-top:8px"><${Btn} size="sm" icon="refresh" onClick=${cc.retry}>다시 불러오기</${Btn}></div></div></div>`
      : html`<${Loading} />`}</${Modal}>`;
  }
  const ctx = buildCtx(st, store, memo, { className: name, focus: false, idiomSets: bookSets(idm, tp) });
  return html`<${AddModal} ctx=${ctx} start="file" onClose=${close} title=${title} note=${html`<${IdiomNote} idm=${idm} /><${TopicNote} tp=${tp} />`} />`;
}
export function VocaAssign({ cids, spec, setSpec, names = {} }) {
  const [ctxs, setCtxs] = useState(null);
  const [again, setAgain] = useState(0);
  const [addTo, setAddTo] = useState(null); // 자료 넣기 창을 연 반 번호
  const before = useRef(null); // 자료 넣기 창을 열기 전에 있던 단어장 번호
  const [fresh, setFresh] = useState(0); // 돌아와서 새로 보이는 단어장 수
  const key = cids.join(',');
  useEffect(() => {
    let on = true;
    setCtxs(null);
    if (!cids.length) return undefined;
    Promise.all(cids.map((cid) => loadClassVoca(cid))).then((xs) => on && setCtxs(xs));
    return () => {
      on = false;
    };
  }, [key, again]);
  const set = (patch) => setSpec({ ...spec, ...patch });
  // 범위를 고르면 시험을 같이 내요 (11/22). 탭을 열어 보기만 해서는 내지 않고, '빼기'로 다시 뺄 수 있어요
  const choose = (patch) => setSpec({ ...spec, ...patch, on: true });
  const noun = spec.track === 's' ? '문장' : '단어';
  if (!cids.length) return html`<div class="hint">오른쪽에서 반을 먼저 고르면 그 반의 ${core.shelf(noun)}이 나와요.</div>`;
  if (!ctxs) return html`<${Skel} h=${160} />`;
  const ok = ctxs.filter(Boolean);
  // 하나도 읽지 못했으면 '단어장이 없어요'가 아니라 '읽지 못했어요'예요. 다시 읽어 볼 수 있게 해요
  if (!ok.length) {
    return html`<div class="notice amber"><${Icon} name="info" /><div>단어 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 불러와 주세요.
      <div style="margin-top:8px"><${Btn} size="sm" icon="refresh" onClick=${() => { for (const cid of cids) ctxCache.delete(cid); setAgain(again + 1); }}>다시 불러오기</${Btn}></div></div></div>`;
  }
  // 고른 반들의 켜 둔 단어장(문장)을 합쳐요
  const seen = new Map();
  for (const c of ok) for (const x of (spec.track === 's' ? c.lab.ssets : c.lab.sets) || []) if (x.on && c.allSets[x.id] && !seen.has(x.id)) seen.set(x.id, c.allSets[x.id]);
  const sets = [...seen.values()];
  // 자료 넣기 창을 닫고 돌아왔을 때: 새로 생긴 단어장이 몇 개인지만 알려 줘요 (고르는 것은 선생님이 해요)
  if (before.current && !addTo) {
    const n = sets.filter((x) => !before.current.has(x.id)).length;
    before.current = null;
    if (n !== fresh) setFresh(n);
  }
  const openAdd = (cid) => { before.current = new Set(sets.map((x) => x.id)); setFresh(0); setAddTo(cid); };
  const closeAdd = () => { setAddTo(null); setCtxs(null); setAgain(again + 1); };   // 목록을 비워 두고 다시 읽어요 (옛 목록으로 '새 단어장'을 세지 않게)
  const addBtns = html`<div class="row v-asg-add" style="gap:8px;align-items:center;flex-wrap:wrap">
    ${cids.length > 1 && html`<span class="faint" style="font-size:13px">어느 반에 넣을까요?</span>`}
    ${cids.map((cid) => html`<${Btn} key=${cid} size="sm" icon="upload" onClick=${() => openAdd(cid)}>${cids.length > 1 ? names[cid] || `반 ${cid}` : `${core.shelf(noun)} 넣기`}</${Btn}>`)}
    <span class="faint" style="font-size:13px">넣어도 이 창에서 고른 것은 그대로예요.</span></div>`;
  const pick = new Set(spec.sets || []);
  const setPick = (fn) => choose({ sets: [...(typeof fn === 'function' ? fn(pick) : fn)] });
  // 책의 Day 로 (11/14): 고른 반에 Day 로 묶인 책이 있을 때만 보여요
  const bookInfo = ok.map((c) => {
    const books = core.booksOf((c.lab.sets || []).filter((x) => x.on).map((x) => c.allSets[x.id]).filter(Boolean));
    const names = new Set(books.map((b) => b.book));
    const none = books.length === 1 ? 0 : c.students.filter((s) => !names.has((c.lab.books || {})[s.sid])).length;
    return { books, none, max: Math.max(0, ...books.map((b) => b.days[b.days.length - 1].day)) };
  });
  const hasBooks = spec.track !== 's' && bookInfo.some((b) => b.books.length);
  const noBook = bookInfo.reduce((a, b) => a + (b.books.length ? b.none : 0), 0);
  const maxDay = Math.max(1, ...bookInfo.map((b) => b.max));
  const dayOpts = Array.from({ length: maxDay }, (_, i) => i + 1);
  const chosen = !!spec.on && (spec.scope === 'miss' || spec.scope === 'day' || (spec.sets || []).length > 0);   // 과제 내기 창의 '단어 시험' 셈과 같아요
  const nOpts = spec.track === 's' ? [[3, '3'], [5, '5'], [8, '8'], [10, '10']] : [[10, '10'], [20, '20'], [30, '30'], [40, '40'], ...(spec.scope === 'day' ? [[999, '전부']] : [])];
  // 숙어 단원을 못 받은 반이 있으면 알려요 (그 반의 숙어 단원만 목록에서 빠져요, GPT PR604)
  const idmBad = ok.filter((c) => c.idiomErr);
  const idmNote = idmBad.length > 0 && html`<${IdiomNote} idm=${{ need: idmBad.flatMap((c) => c.idiomErr.need), err: idmBad[0].idiomErr.err, retry: () => { for (const cid of cids) ctxCache.delete(cid); setAgain(again + 1); } }} />`;
  return html`<div class="stack sm v-asg">${idmNote}
    ${chosen
      ? html`<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><span class="v-asg-on"><${Icon} name="check" size="sm" />이 ${noun} 시험을 같이 내요.</span><${Btn} size="sm" onClick=${() => set({ on: false, scope: 'sets', sets: [] })}>빼기</${Btn}></div>`
      : html`<div class="hint" style="margin:0">아래에서 범위를 고르면 ${noun} 시험을 같이 내요. 고르지 않으면 내지 않아요.</div>`}
    ${html`
      <div class="field"><label>무엇을</label><${Seg} value=${spec.track} onChange=${(v) => set({ track: v, sets: [], n: v === 's' ? 5 : 20, type: 'mix' })} label="무엇을" options=${[['w', '단어'], ['s', '문장']]} /></div>
      <div class="field"><label>범위</label><${Seg} value=${spec.scope} onChange=${(v) => choose({ scope: v })} label="범위" options=${[...(hasBooks ? [['day', '책의 Day로']] : []), ['sets', `${core.shelf(noun)}에서`], ['miss', `학생마다 틀린 ${noun}`]]} />
        ${spec.scope === 'sets' && !sets.length ? html`<div class="notice amber" style="margin-top:10px"><${Icon} name="info" /><div>고른 반에 켜 둔 ${core.shelf(noun)}이 없어서 시험을 만들 수 없어요. 아래 단추로 ${core.shelf(noun)}을 먼저 넣어 주세요. 클래스카드 자료실, PDF, 사진, 붙여 넣기로 넣을 수 있어요.</div></div>
          <div style="margin-top:10px">${addBtns}</div>`
          : spec.scope === 'day' ? html`<div class="row" style="gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">
              <select class="input sm" style="width:auto" value=${spec.d0 || 1} onChange=${(e) => choose({ d0: +e.target.value, d1: Math.max(+e.target.value, +spec.d1 || 0) })} aria-label="시작 Day">${dayOpts.map((d) => html`<option value=${d}>Day ${d}</option>`)}</select>
              <span>부터</span>
              <select class="input sm" style="width:auto" value=${Math.max(spec.d0 || 1, spec.d1 || 1)} onChange=${(e) => choose({ d1: +e.target.value })} aria-label="끝 Day">${dayOpts.filter((d) => d >= (spec.d0 || 1)).map((d) => html`<option value=${d}>Day ${d}</option>`)}</select>
              <span>까지</span></div>
            <div class="hint">학생마다 자기 책의 그 Day 단어로 시험을 만들어요. 책은 반 → 단어 → 설정의 '학생별 책'에서 정해요.${noBook ? ` 책을 정하지 않은 학생 ${noBook}명에게는 내지 않아요.` : ''}</div>`
          : spec.scope === 'sets' ? html`<${SetPicker} sets=${sets} pick=${pick} setPick=${setPick} noun=${noun} />
          <div class="hint">고른 ${core.shelf(noun)}에서 무작위로 뽑아요.${ok.length > 1 ? ` 반마다 그 반에 켜 둔 ${core.shelf(noun)}만 써요.` : ''}</div>
          ${fresh > 0 && html`<div class="notice" style="margin-top:8px"><${Icon} name="info" /><div>새로 넣은 ${core.shelf(noun)} ${fresh}개가 목록에 들어왔어요. 시험에 쓰려면 골라 주세요. 넣기만 해서는 시험이 나가지 않아요.</div></div>`}
          <div style="margin-top:8px">${addBtns}</div>`
          : html`<div class="hint">학생마다 자기가 틀리고 아직 못 고친 ${noun === '단어' ? '단어로만' : `${noun}으로만`} 만들어요. 틀린 것이 없는 학생은 빼요.</div>`}</div>
      <div class="field"><label>${spec.scope === 'miss' ? '한 사람당 문항 수 (많아야)' : '문항 수'}</label><${Seg} value=${spec.n} onChange=${(v) => set({ n: v })} label="문항 수" options=${nOpts} /></div>
      <div class="field"><label>방식</label><${Seg} value=${spec.type} onChange=${(v) => set({ type: v })} label="방식" options=${spec.track === 's' ? TYPE_S : TYPE_W} /></div>
      <div class="field"><label>시험 이름</label><input class="input" value=${spec.name || ''} onInput=${(e) => set({ name: e.target.value })} placeholder=${`예: ${noun} 시험`} /></div>
      ${ok.length < ctxs.length && html`<div class="warn" style="font-size:13px">단어 자료를 읽지 못한 반이 있어요. 그 반에는 내지 않아요.</div>`}`}
    ${addTo && html`<${AddHere} cid=${addTo} name=${names[addTo]} onClose=${closeAdd} />`}
  </div>`;
}
// 고른 범위의 숙어 단원을 그 반에서 읽지 못했으면 시험을 줄여 만들지 않아요 (GPT PR604 7126746289).
// 모든 반을 먼저 확인하고, 하나라도 그러면 아무 반에도 만들지 않고 이유를 알려요 (다시 낼 때 같은 stamp 라 겹치지 않아요).
// 그 반에 없는 단어장을 고른 정상 상황(다른 반 단어장)은 그대로 둬요. 숙어 자료를 받지 못한 경우만 막아요.
// only: 받을 학생 번호 목록 (null 이면 반 전체, [] 이면 아무도). 틀린 단어 시험은 받는 학생의 숙어 기록만 봐요 (GPT PR604 r4)
export function idiomShortfall(ctx, spec, only = null) {
  if (!ctx || !ctx.idiomErr || (spec.track === 's')) return null;
  const need = new Set(ctx.idiomErr.need);
  if ((spec.scope || 'sets') === 'sets') {
    const miss = (spec.sets || []).filter((id) => need.has(id));
    return miss.length ? { ids: miss, err: ctx.idiomErr.err } : null;
  }
  if (spec.scope === 'miss') {
    // 학생 카드에 숙어 열쇠가 있으면 틀린 숙어가 빠질 수 있어요
    const sids = only ? new Set(only.map((id) => `u${id}`)) : null;
    const has = ctx.students.filter((s) => !sids || sids.has(s.sid)).some((s) => Object.keys(core.cardsOf(s, 'w') || {}).some(core.isIdmKey));
    return has ? { ids: [...need], err: ctx.idiomErr.err } : null;
  }
  return null;
}
// 단어 시험 한 반의 계획 (11/22 GPT 검토 PR503): 과제 내기 창의 미리보기와 실제로 보내는 시험이 같은 계산을 써요.
// 돌려주는 것: { st: 'ok' | 'empty', name, track, keys, per, n, min, max, people }. min, max 는 학생 한 사람이 받는 문항 수
export function vocaTestName(spec) {
  const noun = spec.track === 's' ? '문장' : '단어';
  const d0 = Math.max(1, +spec.d0 || 1), d1 = Math.max(d0, +spec.d1 || d0);
  const dayName = spec.scope === 'day' ? `Day ${d0}${d1 > d0 ? `~${d1}` : ''} 단어 시험` : '';
  return (spec.name || '').trim() || dayName || (spec.scope === 'miss' ? `틀린 ${noun} 다시 보기` : `${noun} 시험`);
}
export function planVocaTest(ctx, only, spec) {
  const track = spec.track === 's' ? 's' : 'w';
  const idx = track === 's' ? ctx.sindex : ctx.index;
  const n = spec.n || 20;
  const name = vocaTestName(spec);
  const sids = only ? only.map((id) => `u${id}`) : null;
  const out = (keys, per) => {
    const ns = per ? Object.values(per).map((ks) => Math.min(n, ks.filter((k) => idx.map.has(k)).length)).filter(Boolean)
      : keys.length ? new Array(sids ? sids.length : ctx.students.length || 1).fill(Math.min(n, keys.filter((k) => idx.map.has(k)).length)) : [];
    if (!ns.length || !Math.max(...ns)) return { st: 'empty', name, track, n };
    return { st: 'ok', name, track, keys, per, n, min: Math.min(...ns), max: Math.max(...ns), people: per ? Object.keys(per).length : sids ? sids.length : ctx.students.length };
  };
  if (spec.scope === 'day' && track === 'w') {
    // 책의 Day 로 (11/14): 학생마다 자기 책의 그 Day 단어로 만들어요. 책을 정하지 않은 학생은 반에 책이 하나뿐일 때만 그 책으로
    const books = core.booksOf((ctx.lab.sets || []).filter((x) => x.on).map((x) => ctx.allSets[x.id]).filter(Boolean));
    const bm = new Map(books.map((b) => [b.book, b]));
    const d0 = Math.max(1, +spec.d0 || 1), d1 = Math.max(d0, +spec.d1 || d0);
    const per = {};
    for (const s of ctx.students.filter((x) => !sids || sids.includes(x.sid))) {
      const b = bm.get((ctx.lab.books || {})[s.sid]) || (books.length === 1 ? books[0] : null);
      if (!b) continue;
      const ids = new Set(b.days.filter((d) => d.day >= d0 && d.day <= d1).map((d) => d.id));
      const ks = idx.order.filter((k) => idx.map.get(k).from.some((f) => ids.has(f.id)));
      if (ks.length) per[s.sid] = core.shuffle(ks, core.rnd(core.hash(`${s.sid}-${spec.stamp || ''}`)));
    }
    return out([], per);
  }
  if (spec.scope === 'miss') {
    const per = {};
    for (const s of ctx.students.filter((x) => !sids || sids.includes(x.sid))) {
      const ks = core.wrongStats(core.cardsOf(s, track), idx, ctx.day).map((x) => x.k);
      if (ks.length) per[s.sid] = ks;
    }
    return out([], per);
  }
  const pick = new Set(spec.sets || []);
  const keys = idx.order.filter((k) => idx.map.get(k).from.some((f) => pick.has(f.id)));
  return out(keys, keys.length && sids ? Object.fromEntries(sids.map((sid) => [sid, keys])) : null);
}
// 미리보기: 반마다 [{ cid, st: 'ok' | 'empty' | 'fail', ...계획 }]. 읽기만 하고 아무것도 쓰지 않아요
export async function previewVocaTests(list, spec) {
  return Promise.all(list.map(async ({ cid, only }) => {
    const ctx = await loadClassVoca(cid);
    return ctx ? { cid, ...planVocaTest(ctx, only, spec) } : { cid, st: 'fail' };
  }));
}
// 단어 시험 만들기: list [{ cid, only: null | [학생 번호] }], spec { track, scope, sets, n, type, name, due, note, stamp }.
// 반마다 결과를 돌려줘요 (11/22 GPT 검토 PR503): [{ cid, st, n }]. st 는
//   'sent' 보냄 (again: 이미 나가 있어서 다시 쓰지 않음), 'empty' 낼 단어나 받을 학생이 없음, 'fail' 단어 자료를 읽지 못함, 'lost' 저장했는지 알 수 없음
// 같은 stamp 로 다시 부르면 이미 나간 반의 시험은 다시 쓰지 않아요 (학생이 벌써 푼 기록을 덮지 않게)
export async function makeVocaTests(list, spec) {
  const res = [];
  // 숙어 단원을 읽지 못한 반이 하나라도 있으면 아무 반에도 쓰지 않고 이유를 알려요 (GPT PR604)
  const ctxs = new Map();
  const bad = [];
  for (const { cid, only } of list) {
    ctxCache.delete(cid);   // 보낼 때는 늘 새로 읽어요 (이미 나간 시험을 보고 건너뛰려고)
    const ctx = await loadClassVoca(cid);
    ctxs.set(cid, ctx);
    const sf = idiomShortfall(ctx, spec, only || null);
    if (sf) bad.push({ cid, ...sf });
  }
  if (bad.length) {
    for (const b of bad) ctxCache.delete(b.cid); // 다시 낼 때는 숙어 자료를 다시 읽어요
    const n = bad.reduce((a, b) => a + b.ids.length, 0);
    throw Object.assign(new Error(`고른 숙어 단원 ${n}개를 불러오지 못해서 시험을 만들지 않았어요. ${idiomWhy(bad[0].err && bad[0].err.message)}`), { code: 'idiom_unavailable', bad });
  }
  for (const { cid, only } of list) {
    const ctx = ctxs.get(cid);
    if (!ctx) { res.push({ cid, st: 'fail' }); continue; }
    // stamp: 과제 내기 창이 다시 보낼 때 같은 번호를 써서 시험이 둘 생기지 않게 해요 (11/22). 반마다 따로 줄 수도 있어요 (새로 고른 학생에게만 보낼 때, 11/28)
    const stamp = (list.find((x) => x.cid === cid) || {}).stamp || spec.stamp;
    const id = `t-${stamp || Date.now().toString(36)}-${cid}`;
    if (stamp && (ctx.tests || []).some((t) => t.id === id)) { res.push({ cid, st: 'sent', again: true }); continue; }
    const pl = planVocaTest(ctx, only, spec);
    if (pl.st !== 'ok') { res.push({ cid, st: 'empty' }); continue; }
    const t = core.makeTest({ id, name: pl.name, day: ctx.day, keys: pl.keys, n: pl.n, type: spec.type || 'mix', index: pl.track === 's' ? ctx.sindex : ctx.index, track: pl.track, per: pl.per });
    t.scope = spec.scope === 'miss' ? 'miss' : 'sets';
    if (spec.due) t.due = spec.due;
    if (spec.note) t.note = spec.note;
    if (spec.master) t.master = spec.master;
    try {
      await api('/api/voca/doc', { method: 'PUT', body: { path: `c${cid}/tests/${id}`, data: t } });
      res.push({ cid, st: 'sent', n: pl.max });
    } catch (e) {
      res.push({ cid, st: !e || !e.status || e.status >= 500 ? 'lost' : 'fail', why: e && e.message });
    }
    ctxCache.delete(cid);
  }
  return res;
}

// ------------------------------------------------------------ 주간, 월간 평가의 단어 (11/11)
// 그 기간에 이 반에 낸 단어 시험의 단어와, 반 학생이 그 기간에 '오늘의 단어'로 새로 배운 단어에서 뽑아 시험을 하나 만들어요.
// 평가(eval)는 숙달 기준 없이 한 번만 봐요. from, to 는 초
export async function vocaEvalPlan(cid, from, to) {
  const ctx = await loadClassVoca(cid);
  if (!ctx) return null;
  const d0 = dayOfDate(new Date(from * 1000));
  const d1 = dayOfDate(new Date(to * 1000 - 1000));
  const keys = new Set();
  for (const t of ctx.tests) {
    if (t.eval || (t.track || 'w') !== 'w' || t.day < d0 || t.day > d1) continue;
    for (const it of t.items || []) keys.add(it.k);
    for (const v of Object.values(t.per || {})) for (const it of v) keys.add(it.k);
  }
  for (const s of ctx.students) {
    for (const [k, c] of Object.entries(s.cards || {})) {
      const first = c && (c.first ?? (c.hist && c.hist[0] ? c.hist[0][0] : null));
      if (first != null && first >= d0 && first <= d1) keys.add(k);
    }
  }
  return { ctx, keys: [...keys].filter((k) => ctx.index.map.has(k)) };
}
export async function makeVocaEval(cid, plan, { n = 20, kind = 'week', title, due = 0 }) {
  if (!plan || !plan.keys.length) return 0;
  const id = `t-${Date.now().toString(36)}-${cid}e`;
  const t = core.makeTest({ id, name: title, day: plan.ctx.day, keys: plan.keys, n, type: 'mix', index: plan.ctx.index, track: 'w' });
  if (!t.items.length) return 0;
  t.eval = kind;
  t.scope = 'sets';
  if (due) t.due = due;
  await api('/api/voca/doc', { method: 'PUT', body: { path: `c${cid}/tests/${id}`, data: t } });
  ctxCache.delete(cid);
  return t.items.length;
}

// 책에서 바로 온 선생님에게는 반 선택 없이 교재에 적힌 단어만 보여 줘요.
export function VocaTeacherBookDay({ code, tag }) {
  const match = /^(\d{1,3})([ab]?)$/i.exec(tag);
  const day = match ? Number(match[1]) : 0;
  const part = match ? match[2].toUpperCase() : '';
  const { data, loading, error, reload } = useAsync(async () => {
    if (!day || !/^[sbav][12]$/i.test(code)) return null;
    const [catalog, fix] = await Promise.all([ccIndex(), api('/api/admin/voca/book-fix')]);
    const meta = core.findBookMeta(catalog.sets, code, day, fix);
    if (!meta) return null;
    const set = core.fixSet(await ccLoad(meta), fix);
    const entry = core.bookDay(set.name) || core.bookDay(meta.name);
    // 같은 단어가 두 번 든 것은 하나로 줄이되, 철자는 같고 뜻이 다른 표제어 (눕다 lie, 거짓말하다 lie) 는 둘 다 보여요.
    const words = core.bookWords(set.words);
    return { book: entry.book, words: core.bookPart(words, part) };
  }, [code, tag]);
  if (loading) return html`<${Skel} h=${220} />`;
  if (error) return html`<${Empty} title="단어를 불러오지 못했어요" action=${html`<${Btn} onClick=${() => reload()}>다시 불러오기</${Btn}>`} />`;
  if (!data || !data.words.length) return html`<${Empty} icon="bookOpen" title="이 QR에 맞는 단원이 없어요">책의 권과 단원 번호를 확인해 주세요.</${Empty}>`;
  return html`<section class="panel"><div class="panel-h"><h2>${data.book}, Day ${String(day).padStart(2, '0')}${part ? ' ' + part : ''}</h2></div>
    <div class="panel-b"><p>이 단원 단어 ${data.words.length}개</p><ol>${data.words.map((w, i) => html`<li key=${w.en + '|' + i} style="margin:8px 0"><strong>${w.en}</strong>　${w.ko}
      ${canSpeak && html`<button class="ibtn" aria-label=${w.en + ' 발음 듣기'} onClick=${() => speak(w.en)}><${Icon} name="volume" /></button>`}</li>`)}</ol></div></section>`;
}

// ------------------------------------------------------------ 선생님: 반 → 단어
export function VocaTeacher({ cls, info, openId }) {
  const { st, err, store } = useVoca({ cid: cls.id });
  const memo = useRef(memoIndex()).current;
  const cc = useCc(st && st.lab);
  const idm = useIdiom(st && st.lab, true, `c${cls.id}`);
  const tp = useTopic(st && st.lab, `c${cls.id}`);
  const [pack, setPack] = useState(null); // 클래스카드 자료가 보관함에 있는지
  useEffect(() => {
    api('/api/admin/voca/cc').then(setPack).catch(() => setPack({ ready: false, files: [] }));
  }, []);
  if (err) return html`<div class="panel"><${Empty} icon="alert" title="단어 화면을 열 수 없어요">${err.message}</${Empty}></div>`;
  if (!st || !pack) return html`<${Loading} />`;
  if (cc.loading) {
    return html`<div class="panel"><${Empty} icon="bookOpen" title=${cc.err ? '클래스카드 자료를 불러오지 못했어요' : '클래스카드 자료를 불러오는 중이에요'}
      action=${cc.err && html`<${Btn} kind="primary" icon="refresh" onClick=${cc.retry}>다시 불러오기</${Btn}>`}>
      ${cc.err ? (pack.ready ? '인터넷 연결을 확인하고 다시 해 주세요.' : '자료 꾸러미를 아직 올리지 않았어요. 아래에서 올려 주세요.') : `넣어 둔 세트 ${cc.need.length.toLocaleString('ko-KR')}개의 카드를 읽고 있어요${cc.step && cc.step[1] > 1 ? ` (${cc.step[0]}/${cc.step[1]})` : ''}.`}</${Empty}>
      ${cc.err && !pack.ready && html`<${PackUpload} onDone=${() => location.reload()} />`}</div>`;
  }
  const ctx = buildCtx(st, store, memo, { className: cls.name, academy: info && info.academy_name, focus: false, idiomSets: bookSets(idm, tp) });
  return html`<div class="voca-wrap">
    ${!pack.ready && html`<${PackUpload} onDone=${() => api('/api/admin/voca/cc').then(setPack)} compact />`}
    <${IdiomNote} idm=${idm} />
    <${TopicNote} tp=${tp} />
    <${IvyPlanImport} ctx=${ctx} cid=${cls.id} />
    <${TeacherApp} ctx=${ctx} openId=${openId} />
  </div>`;
}

// 클래스카드 자료 꾸러미(ivy-voca-data.json.gz) 올리기: 브라우저가 풀어서 파일마다 보관함에 올려요 (처음 한 번)
function PackUpload({ onDone, compact }) {
  const [busy, setBusy] = useState(null);
  const pick = async (file) => {
    if (!file) return;
    setBusy({ msg: '꾸러미를 푸는 중이에요', pct: 0 });
    try {
      let text;
      if (/\.gz$/i.test(file.name)) {
        if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저는 압축을 풀 수 없어요. 크롬이나 엣지 최신 버전에서 해 주세요.');
        text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
      } else text = await file.text();
      const pk = JSON.parse(text);
      if (!pk || !pk.files || !pk.files['index.json']) throw new Error('아이비 단어 자료 꾸러미가 아니에요.');
      const names = Object.keys(pk.files).filter((n) => /^[a-z0-9_-]{1,40}\.json$/.test(n));
      // 목록(index.json)은 맨 나중에 올려요 (도중에 멈춰도 반쪽 자료를 쓰지 않게)
      names.sort((a, b) => (a === 'index.json') - (b === 'index.json'));
      let k = 0;
      for (const n of names) {
        setBusy({ msg: `자료 올리는 중 (${k + 1}/${names.length})`, pct: Math.round((k / names.length) * 100) });
        const body = new Blob([JSON.stringify(pk.files[n])], { type: 'application/json' });
        await api(`/api/admin/voca/cc/${n}`, { method: 'PUT', body, raw: true, headers: { 'Content-Type': 'application/json' } });
        k++;
      }
      // 자료 고침과 해석을 만든 예문 세트 (없을 때만)
      for (const [path, data] of Object.entries(pk.docs || {})) {
        if (!/^(fix\/main|sets\/[A-Za-z0-9_.~-]{1,160})$/.test(path)) continue;
        await api('/api/voca/doc', { method: 'PUT', body: { path, data } }).catch(() => {});
      }
      toast('클래스카드 자료를 넣었어요');
      onDone();
    } catch (e) {
      toast(e.message || '자료를 올리지 못했어요', 'err');
    }
    setBusy(null);
  };
  return html`<div class=${`notice voca-pack ${compact ? '' : 'big'}`}><${Icon} name="upload" />
    <div style="flex:1;min-width:0"><b>클래스카드 자료 꾸러미를 한 번 올려 주세요.</b>
      <div style="font-size:13px;margin-top:2px">${busy ? busy.msg : 'Claude가 드린 ivy-voca-data.json.gz 파일을 고르면 클래스카드 세트 6,851개와 견본 자료가 강의실에 들어가요. 학생 기록은 바뀌지 않아요.'}</div>
      ${busy && html`<div class="bar" style="margin-top:8px"><i style=${`width:${busy.pct}%`}></i></div>`}</div>
    <label class=${`btn ${compact ? 'secondary' : 'primary'} sm`} aria-disabled=${!!busy}>파일 고르기<input type="file" class="sr" accept=".gz,.json,application/gzip,application/json" disabled=${!!busy} onChange=${(e) => pick(e.target.files[0])} /></label>
  </div>`;
}

// ------------------------------------------------------------ 학생: 학생 앱 단어 탭
export function VocaStudent({ preview, onPlaying, openTest, openDay }) {
  const { st, err, store } = useVoca({ as: preview || null });
  const memo = useRef(memoIndex()).current;
  const cc = useCc(st && st.lab);
  // 학생 범위에는 반도 넣어요 (같은 학생이 반을 옮기면 다시 확인하게)
  const idm = useIdiom(st && st.lab, !!preview, st ? `${preview ? `p${preview}` : st.me}@${st.cid}` : '');
  const tp = useTopic(st && st.lab, st ? `${preview ? `p${preview}` : st.me}@${st.cid}` : '');
  // 공부 화면(Play)이 열려 있으면 숙어 안내는 Play 가 한 곳에만 보여 줘요 (GPT PR604: 같은 실패 안내가 두 번 보이던 것)
  const [playing, setPlaying] = useState(false);
  const onPlay = (v) => { setPlaying(!!v); if (onPlaying) onPlaying(v); };
  if (err) return html`<div class="s-body" style="padding-top:24px"><${Empty} icon="alert" title="단어 공부를 열 수 없어요">${err.message}</${Empty}></div>`;
  if (!st) return html`<div class="s-body" style="padding-top:24px"><${Loading} /></div>`;
  const top = html`<header class="s-top"><div class="brand-s"><div class="mark"><${Icon} name="bookOpen" size="sm" /></div>단어</div></header>`;
  const lecL = st.cid ? lecPick(st.lec || NO_LEC, [st.me], today()) : null;
  const on = !!st.cid && ((st.lab && [...(st.lab.sets || []), ...(st.lab.ssets || [])].some((x) => x.on)) || lecL.words.length + lecL.sents.length > 0);
  // 단어장이 하나도 없는 반이어도 책 QR 로 왔으면 그 Day 를 열어요 (GPT #1115 검수 1). 반이 없는 계정과 일반 단어 탭은 그대로
  // 빈 반에서 풀던 책 퀴즈는 일반 단어 탭이 아니라 교재 QR 로 다시 들어오면 이어 풀어요 (일반 탭은 기존 빈 안내 그대로, GPT #1115 재검)
  const gate = core.studentGate({ cid: st.cid, on, want: openDay });
  if (gate === 'noclass') return html`${top}<div class="s-body"><${Empty} icon="users" title="아직 반이 정해지지 않았어요">선생님이 반을 정해 주면 단어 공부를 할 수 있어요.</${Empty}></div>`;
  if (gate === 'empty') return html`${top}<div class="s-body"><${Empty} icon="bookOpen" title="아직 공부할 단어가 없어요">강의를 다 보면 다음 날 그 강의의 단어가 여기에 들어와요. 선생님이 단어장을 정해도 생겨요.</${Empty}></div>`;
  if (cc.loading) {
    return html`${top}<div class="s-body"><${Empty} icon="bookOpen" title=${cc.err ? '단어를 불러오지 못했어요' : '단어를 불러오는 중이에요'}
      action=${cc.err && html`<${Btn} kind="primary" icon="refresh" onClick=${cc.retry}>다시 불러오기</${Btn}>`}>${cc.err ? '인터넷 연결을 확인하고 다시 해 주세요.' : '처음 한 번은 조금 걸려요.'}</${Empty}></div>`;
  }
  // 숙어와 증보 편 단원은 모두 'idm:' 열쇠라 공부 화면은 둘 다 준비될 때까지 그 카드를 기다려요 (student.js idmWait)
  const ctx = { ...buildCtx(st, store, memo, { focus: st.focus && !preview, onPlaying: onPlay, idiomSets: bookSets(idm, tp) }), idiom: { ready: idm.ready && tp.ready, loading: idm.loading || tp.loading, err: idm.err || tp.err, retry: () => { idm.retry(); tp.retry(); } } };
  const me = st.roster.find((r) => r.sid === st.me);
  const stu = { ...(st.students[st.me] || { sid: st.me, cards: {}, scards: {}, streak: 0, lastDone: null, log: [], ses: null }), sid: st.me, name: me ? me.name : '' };
  // 숙어 자료 안내는 학생 앱 머리띠를 밀지 않게 화면 아래에 붙여요
  return html`<${StudentApp} ctx=${{ ...ctx, stu }} openTest=${openTest} openDay=${openDay} />${(idm.err || tp.err) && !playing && html`<div class="s-body" style="padding-top:0"><${IdiomNote} idm=${idm} /><${TopicNote} tp=${tp} /></div>`}`;
}
export { AddHere as _AddHereForCheck }; // 검사(check 브라우저)용
export { useIdiom as _useIdiomForCheck }; // 검사(check 브라우저)용
