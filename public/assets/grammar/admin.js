// 아이비 그래머 선생님 화면 (강의 → 문법): 문법 지도(묶음 20개, 개념 176개), 개념 카드, 문제 고르기(고른 개념만 다룬 문제, 섞인 문제 빼기),
// 좋은 문제와 지우기 표시, 담기, 문제지와 시험지와 정답지와 개념 정리 만들기(gprint.html).
// 자료는 학원 PC 제작 엔진이 영문법 자료실에서 읽어 올려요(src/api_grammar.js). 큰 자료 파일은 해시 주소라 브라우저가 한 번 받아 기억해요
import { html, useState, useEffect, useRef, api, Icon, Btn, Field, Seg, Empty, Skel, Modal, Bar, toast, toastErr, confirmBox, fmtDate, ago, go, matches, dueLabel } from '../ui.js';
import { NOTES } from './notes.js';
import { BOOK, LESSONS, lessonOf, seriesOf, lessonById, lessonOfConcept, lessonName, groupIdOf } from './book.js';
import { WORKBOOK } from './workbook.js';
import { LESSON_TEXT as LESSON_TEXT_BASE } from './lessons.js';
import { ownPatch, withSecond, mergeTxt, FIRST, sameQids, REBUILT } from './own.js';
import { OWN_CONCEPTS_REV } from './own_concepts.js';
import { LESSON_TEXT_EXTRA } from './lessons_extra.js';
const LESSON_TEXT = { ...LESSON_TEXT_BASE, ...LESSON_TEXT_EXTRA };
import { DuePicker, daysLater, endOfDay } from '../due.js';
import { LEVELS, LEVEL_ORDER, eventsFromMarks, levelOf } from './levels.js';
import { keepOrder } from './keeporder.js';
import { canPickGrammarQuestion } from './question_selection.js';

// 문제은행 앱(Codex)과 같은 이름. 가운뎃점은 쉼표로 바꿨어요
export const STAGES = {
  quick_check: '개념 확인', step1: '1단계 개념 확인', step2: '2단계 기본 연습', step3: '3단계 서술형', advanced: '4단계 내신 실전', final_quiz: '두 문장 선택',
  foundation_check: '기초 확인', foundation_block: '기초 묶음', lesson_practice: '개념별 연습', concept_note: '개념 확인 노트', sentence_writing: '문장 쓰기',
  review_test: '단원 복습', correct_incorrect: '옳고 그름', point_check: '세부 개념 확인', unit_exercise: '세부 단원 연습', chapter_test: '단원 종합 문제',
  actual_test: '실전 모의고사', syntax_practice: '구문 분석 연습', grammar_syntax: '어법 구문 연습', type_practice: '유형 연습', mock_grammar: '모의고사 어법',
};
export const FORMATS = {
  multiple_choice: '객관식', error_correction: '오류 수정', sentence_transformation: '문장 전환', translation: '영작', word_order: '어순 배열',
  fill_blank: '빈칸 완성', usage_distinction: '용법 구별', binary_choice: '두 문장 선택', true_false: '옳고 그름', short_response: '단답, 기타',
};
export const SRC_KIND = { ivy: '직접 만든 문제', concept_writing: '개념과 쓰기', grammar_problems: '문제집', grammar_problem_and_concept: '개념과 문제' };
const REL_OUT = { prerequisite: '다음에 배울 개념', contains: '안에 든 개념', extends: '넓혀 보기', compare: '비교해 볼 개념', related: '관련 개념', conversion: '바꿔 쓰기' };
const REL_IN = { prerequisite: '먼저 알 개념', contains: '위 개념', extends: '바탕 개념', compare: '비교해 볼 개념', related: '관련 개념', conversion: '바꿔 쓰기' };
const PAGE = 24;
const CART_MAX = 300;

let cssDone = false;
function loadCss() {
  if (cssDone) return;
  cssDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = '/assets/grammar/grammar.css';
  document.head.appendChild(l);
}

// ------------------------------------------------------------ 자료 파일 (해시 주소라 바뀌지 않아요)
const files = new Map();
export function loadData(name, h) {
  const k = `${name}:${h}`;
  if (!files.has(k)) {
    files.set(
      k,
      fetch(`/api/admin/gr/d/${name}?h=${h}`, { credentials: 'same-origin' })
        .then(async (r) => {
          const d = await r.json().catch(() => null);
          if (!r.ok) throw new Error((d && d.error) || '자료를 받지 못했어요. 새로 고쳐 주세요.');
          return ownPatch(name, d);
        })
        .catch((e) => {
          files.delete(k);
          throw e;
        }),
    );
  }
  return files.get(k);
}

// 학생 오답 노트가 개념별로 묶이도록 개념 이름표를 사이트에 올려요 (문법 자료가 바뀌었을 때 한 번).
// 사이트는 큰 자료 파일을 풀어 볼 수 없어서 선생님 화면이 이름만 골라 보내요
function pushLabels(h, cat) {
  const m = {};
  for (const c of cat.concepts || []) m[c.id] = [dotless(c.label), c.parent_id || ''];
  api('/api/admin/gr/clabel', { method: 'POST', body: { h, v: OWN_CONCEPTS_REV, m } }).catch(() => {});
}

// 같은 개념 안에서는 책 차례가 아니라 쉬운 단계부터 보여요 (같은 단계 안에서는 자료실 차례).
// 기초 확인 → 개념 확인 → 대표 유형, 개념별 연습, 유형 연습 → 유형 확장 → 서술형 → 단원 종합 → 심화, 모의고사 어법, 실전
export const STAGE_ORDER = ['foundation_check', 'quick_check', 'point_check', 'concept_note', 'foundation_block', 'lesson_practice', 'step1', 'type_practice', 'correct_incorrect',
  'unit_exercise', 'final_quiz', 'step2', 'sentence_writing', 'grammar_syntax', 'syntax_practice', 'step3', 'review_test', 'chapter_test', 'advanced', 'mock_grammar', 'actual_test'];
const STAGE_RANK = new Map(STAGE_ORDER.map((s, i) => [s, i]));
const stageRank = (s) => STAGE_RANK.get(s) ?? STAGE_ORDER.length;
export const byStage = (a, b) => stageRank(a.stage) - stageRank(b.stage) || a.i - b.i;

// 자료실 개념 이름의 가운뎃점은 쉼표로 보여요 (형용사의 형태·쓰임 → 형용사의 형태, 쓰임)
export const dotless = (s) => String(s || '').replace(/\s*·\s*/g, ', ');

// 문법 지도와 문항을 화면에서 쓰기 좋게 묶어요
export function buildModel(cat, qrows, crows) {
  // 묶음 설명(현재·과거)과 카드 제목(목적격·소유격)도 쉼표로 보여요 (11/10)
  for (const x of [...cat.concepts, ...cat.groups]) {
    x.label = dotless(x.label);
    if (x.summary) x.summary = dotless(x.summary);
  }
  for (const r of cat.relations || []) if (r.reason) r.reason = dotless(r.reason);
  const C = new Map(cat.concepts.map((c) => [c.id, c]));
  const groups = cat.groups.slice().sort((a, b) => a.order - b.order);
  const kids = new Map();
  for (const c of cat.concepts) if (c.parent_id) kids.set(c.parent_id, [...(kids.get(c.parent_id) || []), c.id]);
  const anc = (id) => {
    const out = new Set();
    let c = id;
    while (C.get(c) && C.get(c).parent_id && !out.has(C.get(c).parent_id)) {
      c = C.get(c).parent_id;
      out.add(c);
    }
    return out;
  };
  const allowedCache = new Map();
  const allowed = (id) => {
    if (!allowedCache.has(id)) {
      const s = new Set([id, ...anc(id)]);
      for (const c of cat.concepts) if (anc(c.id).has(id)) s.add(c.id);
      allowedCache.set(id, s);
    }
    return allowedCache.get(id);
  };
  // 문제은행 앱의 pure_scope: 같은 묶음의 다른 세부 개념이 섞이지 않았어요 (위아래 개념은 괜찮아요)
  const pure = (id, ids) => {
    const c = C.get(id);
    if (!c) return true;
    const ok = allowed(id);
    return !ids.some((x) => C.get(x) && C.get(x).group_id === c.group_id && !ok.has(x));
  };
  const allQuestions = qrows.map((r, i) => ({ i, id: r[0], src: r[1], page: r[2], unit: r[3], stage: r[4], basis: r[5], ready: r[6], cs: r[7], fs: r[8], ts: r[9], img: r[10], w: r[11], h: r[12], pnum: r[13], flags: r[14], pcfav: r[15], pcdel: r[16], inst: r[17] }));
  const byId = new Map(allQuestions.map((q) => [q.id, q]));
  const qs = allQuestions.filter((q) => canPickGrammarQuestion(q.id));
  const cards = crows.map((r) => ({ id: r[0], src: r[1], page: r[2], unit: r[3], title: dotless(r[4]), cs: r[5], img: r[6], w: r[7], h: r[8], text: r[9] }));
  // 비어 있는 세부 개념 채우기 (11/11 원장님 'be동사의 현재형은 아예 자료가 없거든 이런 건 채워 두고'):
  // 자료실에서 세부 개념(예: be동사 현재형, 과거진행형)에 묶인 문제와 카드가 하나도 없으면, 바로 위 개념의 문제 가운데
  // 같은 묶음의 다른 개념이 하나도 안 섞인 것을 그 세부 개념의 것으로 봐요 (형제 개념인 be동사 과거형, 현재진행형에 묶인 것은 빠져요).
  // 자료실은 그대로 두고 화면에서만 이렇게 묶어요. borrow: 채운 세부 개념 → 위 개념
  const borrow = new Map();
  {
    const has = new Set();
    for (const q of qs) for (const c of q.cs) has.add(c);
    for (const k of cards) for (const c of k.cs) has.add(c);
    for (const c of cat.concepts) {
      const p = c.parent_id && C.get(c.parent_id);
      if (!p || has.has(c.id) || p.group_id !== c.group_id) continue;
      const only = (cs) => cs.includes(p.id) && cs.every((x) => x === p.id || !C.get(x) || C.get(x).group_id !== c.group_id);
      let n = 0;
      for (const q of qs) if (only(q.cs)) { q.cs = [...q.cs, c.id]; n++; }
      for (const k of cards) if (only(k.cs)) k.cs = [...k.cs, c.id];
      if (n) borrow.set(c.id, p.id);
    }
  }
  const byConcept = new Map();
  for (const q of qs) for (const c of q.cs) byConcept.set(c, [...(byConcept.get(c) || []), q]);
  const groupOf = new Map(cat.concepts.map((c) => [c.id, c.group_id]));
  const srcNo = new Map(cat.sources.map((s, i) => [s.id, i + 1]));
  return {
    cat, C, groups, kids, pure, allowed, qs, byId, byConcept, cards, groupOf, srcNo, borrow,
    units: new Map(cat.units.map((u) => [u.id, u])),
    types: new Map(cat.types.map((t) => [t.id, t])),
    lessons: new Map((cat.lessons || []).map((t) => [t.id, t])),
    sources: cat.sources,
    tops: (gid) => cat.concepts.filter((c) => c.group_id === gid && !(c.parent_id && C.get(c.parent_id) && C.get(c.parent_id).group_id === gid)),
  };
}

// 좋은 문제와 지운 문제: 사이트에서 표시한 것이 먼저, 없으면 학원 PC 문제은행 앱 표시
export const isFav = (cur, q) => {
  const c = cur.get(q.id);
  return c && c[0] !== null && c[0] !== undefined ? !!c[0] : !!q.pcfav;
};
export const isDel = (cur, q) => {
  const c = cur.get(q.id);
  return c && c[1] !== null && c[1] !== undefined ? c[1] > 0 : !!q.pcdel;
};
export const srcName = (M, src, id) => {
  if (id === 'IV') return '1차 아이비 그래머 직접 만든 문제';
  if (id === 'IVK') return '1차 내신 기출 (중1~중3)';
  if (id === 'IVL') return "1차 원장님 교재 It's My Own English Grammar (Level 1~3)";
  if (id === 'IV2') return '추가 문제';
  const t = src && src.find((s) => s.id === id);
  if (t) return t.title;
  const s = M.sources.find((x) => x.id === id);
  return `자료 ${M.srcNo.get(id) || ''}${s && SRC_KIND[s.kind] ? ` (${SRC_KIND[s.kind]})` : ''}`;
};

// ------------------------------------------------------------ 담은 문제 (이 브라우저에 기억해요)
const CART_KEY = 'ivy-gr-cart';
let cart = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(CART_KEY) || 'null');
    if (c && Array.isArray(c.ids)) {
      const ids = c.edit ? sameQids(c.ids) : sameQids(c.ids).filter(canPickGrammarQuestion);
      return { ids: ids.slice(0, CART_MAX), title: c.title || '', edit: c.edit || null, opts: c.opts || null };
    }
  } catch {
    /* 기억 못 해도 괜찮아요 */
  }
  return { ids: [], title: '', edit: null, opts: null };
})();
const cartSubs = new Set();
function setCart(next) {
  cart = { ...cart, ...next };
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    /* 기억 못 해도 괜찮아요 */
  }
  for (const f of cartSubs) f(cart);
}
function useCart() {
  const [c, setC] = useState(cart);
  useEffect(() => {
    cartSubs.add(setC);
    return () => cartSubs.delete(setC);
  }, []);
  return c;
}
function addToCart(ids) {
  const have = new Set(cart.ids);
  const add = ids.filter((id) => canPickGrammarQuestion(id) && !have.has(id));
  const room = CART_MAX - cart.ids.length;
  if (room <= 0) {
    toast(`한 문제지에 ${CART_MAX}문항까지 담을 수 있어요.`, 'err');
    return 0;
  }
  setCart({ ids: [...cart.ids, ...add.slice(0, room)] });
  if (add.length > room) toast(`${room}문항만 담았어요. 한 문제지에 ${CART_MAX}문항까지예요.`, 'err');
  return Math.min(add.length, room);
}
const toggleCart = (id) => (cart.ids.includes(id) ? setCart({ ids: cart.ids.filter((x) => x !== id) }) : addToCart([id]));

// ------------------------------------------------------------ 그림
function GImg({ h, cls = 'i', w, ht, alt = '', eager }) {
  const [bad, setBad] = useState(false);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setBad(false);
    setOk(false);
  }, [h]);
  if (!h) return html`<div class="gr-noimg">그림이 없어요</div>`;
  if (bad) return html`<div class="gr-noimg" style=${w && ht ? `aspect-ratio:${w}/${ht}` : ''}>학원 PC가 그림을 아직 올리는 중이에요</div>`;
  // 그림이 오는 동안 하얀 빈칸으로 보이지 않게 '불러오는 중'을 깔아 둬요 (11/11: 인터넷이 느리면 몇 초 동안 빈 화면 같았어요)
  return html`<span class=${`gr-imgwrap ${ok ? 'ok' : ''}`}>
    ${!ok && html`<span class="gr-imgwait">문제 그림을 불러오는 중이에요</span>`}
    <img class="gr-img" src=${`/media/gr/${cls}/${h}`} loading=${eager ? 'eager' : 'lazy'} decoding="async" width=${w || undefined} height=${ht || undefined}
      style=${w ? `max-width:min(100%, ${Math.round(w / 1.4)}px)` : ''} alt=${alt} onLoad=${() => setOk(true)} onError=${() => setBad(true)}
      ref=${(el) => el && el.complete && el.naturalWidth > 0 && !ok && setOk(true)} /></span>`;
}

// ------------------------------------------------------------ 교재 글 (개념 정리, 문제집): 처음 글(notes.js, workbook.js) 위에 선생님이 고친 글(gr_book)을 덮어요
// 고칠 때 쓰는 글 모양
//   개념 정리:  [소제목] 한 줄 뒤에 내용을 한 줄씩
//   문제집:     ## 유형 | 발문  한 줄 뒤에  문제 => 정답  을 한 줄씩
const OVR = { note: new Map(), work: new Map() };
const noteToText = (n) => (n || []).map(([h, ls]) => `[${h}]\n${ls.join('\n')}`).join('\n\n');
const parseNote = (t) => {
  const out = [];
  for (const raw of String(t || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^\[(.+)\]$/);
    if (m) out.push([m[1].trim(), []]);
    else {
      if (!out.length) out.push(['정리', []]);
      out[out.length - 1][1].push(line);
    }
  }
  return out.filter((x) => x[1].length);
};
const workToText = (w) => (w || []).map(([type, inst, items]) => `## ${type} | ${inst}\n${items.map(([q, a]) => `${q} => ${a}`).join('\n')}`).join('\n\n');
const parseWork = (t) => {
  const out = [];
  for (const raw of String(t || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('##')) {
      const [type, ...rest] = line.replace(/^##\s*/, '').split('|');
      out.push([type.trim() || '문제', rest.join('|').trim(), []]);
    } else {
      if (!out.length) out.push(['문제', '', []]);
      const i = line.lastIndexOf('=>');
      out[out.length - 1][2].push(i < 0 ? [line, ''] : [line.slice(0, i).trim(), line.slice(i + 2).trim()]);
    }
  }
  return out.filter((x) => x[2].length);
};
// 자료실 없이 교재만 쓸 때 (11/30): 개념 이름은 다른 학원에서 받은 교재 글 꾸러미의 이름표(label)를 써요
const LABELS = new Map();
const BOOK_M = { cat: null, cards: [], byConcept: new Map(), pure: () => true, C: { get: (id) => (LABELS.has(id) ? { id, label: LABELS.get(id) } : undefined) } };
const setBookRows = (rows) => {
  OVR.note.clear();
  OVR.work.clear();
  LABELS.clear();
  for (const [kind, key, body] of rows || []) {
    if (kind === 'label') {
      if (body) LABELS.set(key, body);
      continue;
    }
    const v = kind === 'work' ? parseWork(body) : parseNote(body);
    if (OVR[kind] && v.length) OVR[kind].set(key, v);
  }
};
const noteOf = (id) => OVR.note.get(id) || NOTES[id] || null;
const workOf = (id) => OVR.work.get(id) || WORKBOOK[id] || null;
const noteTextOf = (id) => noteToText(noteOf(id));

// 문제 한 개의 내용: 선생님이 글자로 고쳐 쓴 것이 있으면 그 글, 없으면 원본 그림
// 글자 문제의 밑줄: <u>...</u> 만 밑줄로 그리고 나머지는 글자 그대로 (11/28 내신 기출의 밑줄 친 ⓐ~ⓔ)
const uline = (t) => String(t || '').split(/(<u>[\s\S]*?<\/u>)/).map((x) => (x.startsWith('<u>') && x.endsWith('</u>') ? html`<u>${x.slice(3, -4)}</u>` : x));
// 한글 시험지에서 옮긴 표 [표] … [/표] 는 줄마다 '|' 로 칸을 나눈 표로 그려요 (12/2, 학생 화면 student.js 와 같은 규칙)
const gtable = (body) => {
  const rows = body.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((c) => c.trim()));
  const n = Math.max(...rows.map((r) => r.length), 1);
  return html`<div class="gs-tblw"><table class="gs-tbl"><tbody>${rows.map((r) => html`<tr>${r.map((c, i) => html`<td colspan=${i === r.length - 1 ? n - r.length + 1 : 1}>${uline(c)}</td>`)}</tr>`)}</tbody></table></div>`;
};
export const typed = (t) => String(t || '').split(/(\[표\][\s\S]*?\[\/표\])/).map((x) => (x.startsWith('[표]') ? gtable(x.slice(3, -4)) : uline(x)));
function QPic({ g, q, eager }) {
  const t = g.txt && g.txt.get(q.id);
  if (t) return html`<div class="gr-typed">${typed(t)}</div>`;
  return html`<${GImg} h=${q.img} w=${q.w} ht=${q.h} eager=${eager} />`;
}

// ------------------------------------------------------------ 자료 받기
// 지난번에 받은 자료 안내(파일 이름표)를 이 기기에 적어 둬요. 다음에 열 때 사이트 답을 기다리지 않고 바로 자료를 꺼내요 (11/11: 처음 화면이 느려서)
const INFO_KEY = 'ivy.gr.info';
const savedInfo = () => {
  try {
    const v = JSON.parse(localStorage.getItem(INFO_KEY) || 'null');
    return v && v.state && v.state.files && v.state.files.q ? v : null;
  } catch {
    return null;
  }
};
const saveInfo = (d) => {
  try {
    if (d && d.state) localStorage.setItem(INFO_KEY, JSON.stringify(d));
  } catch {
    /* 못 적어도 괜찮아요 */
  }
};

function useGrammar() {
  const [info, setInfo] = useState(savedInfo);
  const [err, setErr] = useState(null);
  const [M, setM] = useState(null);
  const [cur, setCurMap] = useState(new Map());
  const [txt, setTxt] = useState(new Map());
  const [bookV, setBookV] = useState(0); // 교재 글을 고치면 화면을 다시 그려요
  const [src, setSrc] = useState(null);
  // rt: 사진 문항을 글자로 새로 쓴 자료 (엔진 1.13.0). 새 판이 오면 2차 문항을 다시 짜요
  const key = info && info.state ? [...['cat', 'q', 'cards'].map((n) => info.state.files[n].h), (info.state.files.rt || {}).h || ''].join(':') : '';
  const loadInfo = () =>
    api('/api/admin/gr')
      .then((d) => {
        setInfo(d);
        saveInfo(d);
        setErr(null);
      })
      .catch(setErr);
  useEffect(() => {
    loadInfo();
    api('/api/admin/gr/cur')
      .then((d) => {
        setCurMap(new Map(d.cur.map((r) => [r[0], [r[1], r[2]]])));
        setTxt(new Map(mergeTxt(d.txt)));
        setBookRows(d.book);
        setBookV((v) => v + 1);
      })
      .catch(() => {});
  }, []);
  // 엔진이 올리는 동안은 15초마다 상황을 새로 봐요
  const syncing = info && info.sync && !['done', 'error'].includes(info.sync.phase) && Date.now() / 1000 - info.sync.at < 600;
  useEffect(() => {
    if (!syncing) return undefined;
    const t = setInterval(loadInfo, 15000);
    return () => clearInterval(t);
  }, [syncing]);
  useEffect(() => {
    if (!key) return;
    const f = info.state.files;
    let alive = true;
    Promise.all([loadData('cat', f.cat.h), loadData('q', f.q.h), loadData('cards', f.cards.h), loadData('qt', f.qt.h), f.key ? loadData('key', f.key.h) : Promise.resolve({}), f.rt ? loadData('rt', f.rt.h) : Promise.resolve(null)])
      .then(([cat, q, cards, qt, key, rt]) => {
        if (!alive) return;
        setM(buildModel(cat, withSecond(q, qt, key, rt), cards));
        if (info.clabel_h !== f.cat.h || info.clabel_v !== OWN_CONCEPTS_REV) pushLabels(f.cat.h, cat);
      })
      .catch((e) => alive && setErr(e));
    if (info.owner && f.src) loadData('src', f.src.h).then((s) => alive && setSrc(s)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  const mark = async (ids, act) => {
    try {
      await api('/api/admin/gr/cur', { method: 'POST', body: { ids, act } });
      setCurMap((m) => {
        const n = new Map(m);
        for (const id of ids) {
          const c = n.get(id) || [null, null];
          n.set(id, act === 'fav' ? [1, c[1]] : act === 'unfav' ? [0, c[1]] : act === 'del' ? [c[0], Math.floor(Date.now() / 1000)] : [c[0], 0]);
        }
        return n;
      });
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };
  // 글자로 고쳐 쓴 문제 (0035): 그림 대신 이 글을 보여 줘요. 비우면 원래 그림으로 돌아가요
  const saveTxt = async (qid, body) => {
    try {
      const d = await api('/api/admin/gr/txt', { method: 'POST', body: { qid, body } });
      setTxt((m) => {
        const n = new Map(m);
        if (d.body) n.set(qid, d.body);
        else n.delete(qid);
        return n;
      });
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };
  const saveBook = async (kind, key, body) => {
    try {
      const d = await api('/api/admin/gr/book', { method: 'POST', body: { kind, key, body } });
      const v = d.body ? (kind === 'work' ? parseWork(d.body) : parseNote(d.body)) : [];
      if (v.length) OVR[kind].set(key, v);
      else OVR[kind].delete(key);
      setBookV((x) => x + 1);
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };
  // 정답: 엔진이 만든 정답 후보(key)와 선생님이 확인하거나 고친 정답(keyfix). 필요할 때만 받아요
  const [keys, setKeys] = useState(null);
  const [wantKeys, setWantKeys] = useState(false);
  const keyH = info && info.state && info.state.files.key ? info.state.files.key.h : '';
  useEffect(() => {
    if (!wantKeys || !info || !info.state) return undefined;
    let alive = true;
    Promise.all([keyH ? loadData('key', keyH) : Promise.resolve(ownPatch('key', {})), api('/api/admin/gr/keyfix')])
      .then(([k, f]) => alive && setKeys({ key: k || {}, fix: new Map(f.fix.map((r) => [r[0], { parts: r[1], work: r[2], kind: r[3], at: r[4], by: r[5] }])) }))
      .catch(toastErr);
    return () => {
      alive = false;
    };
  }, [wantKeys, keyH]);
  // 정답을 만드는 동안은 30초마다 상황을 새로 봐요 (새 정답 파일이 오면 다시 받아요)
  const making = info && ((info.keys && ['run', 'prepare'].includes(info.keys.phase) && Date.now() / 1000 - info.keys.at < 900) || (info.rt && ['run', 'prepare'].includes(info.rt.phase) && Date.now() / 1000 - info.rt.at < 900));
  useEffect(() => {
    if (!making || syncing) return undefined;
    const t = setInterval(loadInfo, 30000);
    return () => clearInterval(t);
  }, [making, syncing]);
  const saveFix = async (qid, kind, parts, work) => {
    try {
      await api('/api/admin/gr/keyfix', { method: 'POST', body: { qid, kind, parts, work } });
      setKeys((k) => {
        const fix = new Map(k ? k.fix : []);
        fix.set(qid, { parts, work, kind, at: Math.floor(Date.now() / 1000), by: '' });
        return { key: k ? k.key : {}, fix };
      });
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };
  const dropFix = async (qid) => {
    try {
      await api(`/api/admin/gr/keyfix/${encodeURIComponent(qid)}`, { method: 'DELETE' });
      setKeys((k) => {
        const fix = new Map(k ? k.fix : []);
        fix.delete(qid);
        return { key: k ? k.key : {}, fix };
      });
    } catch (e) {
      toastErr(e);
    }
  };
  return { info, err, M, cur, src, mark, reloadInfo: loadInfo, keys, needKeys: () => setWantKeys(true), saveFix, dropFix, txt, saveTxt, bookV, saveBook };
}

// ------------------------------------------------------------ 정답 (엔진이 Claude 로 만든 후보, 선생님 확인)
export const KEY_TAG = {
  own: ['직접 만든 정답', 'ivy'], ok: ['선생님 확인', 'ivy'], edit: ['선생님이 고친 정답', 'ivy'], src: ['원본 해설에서', 'ivy'], ai2: ['AI 두 번 같음', 'sky'], ai3: ['AI 셋 중 둘', 'sky'], ai4: ['AI 네 번째 판정', 'sky'], ai5: ['AI 다섯 번째 판정', 'sky'],
  ai1: ['AI 한 번 (더 푸는 중)', 'amber'], check: ['확인 필요', 'rose'], fail: ['아직 못 풂', 'rose'],
};
// 선생님이 확인하거나 고친 정답이 먼저, 없으면 엔진이 만든 정답
export function effKey(keys, qid) {
  if (!keys) return null;
  const f = keys.fix.get(qid);
  const k = keys.key[qid];
  if (f) return { tag: f.kind, parts: f.parts, work: f.work || (k ? k[2] : ''), ai: k || null, by: f.by };
  if (k) return { tag: k[0], parts: k[1], work: k[2], conf: k[3], note: k[4], ai: k };
  return null;
}
export const partLine = (p) => `${p[0] ? `${p[0]} ` : ''}${p[2]}${p[4] ? ` (${p[4]})` : ''}`;

function KeyView({ e, small }) {
  if (!e) return html`<div class="gr-key none"><b>정답</b><span>아직 정답이 없어요. 원장님이 정답 만들기를 맡기면 차례로 채워져요.</span></div>`;
  const [label, tone] = KEY_TAG[e.tag] || ['정답', ''];
  return html`<div class=${`gr-key ${tone}`}>
    <div class="gr-key-h"><b>정답</b><span class=${`chip ${tone}`}>${label}</span>${e.conf === 'low' ? html`<span class="chip amber">자신 없음</span>` : null}</div>
    <div class="gr-key-a">${e.parts.map((p) => html`<span class="gr-ka">${partLine(p)}${p[3] && p[3].length ? html`<small> 또는 ${p[3].join(', ')}</small>` : null}</span>`)}</div>
    ${!small && e.work ? html`<p class="gr-key-w">${e.work}</p>` : null}
    ${!small && e.note ? html`<p class="gr-key-n">${e.note}</p>` : null}
  </div>`;
}

const KIND_KO = { choice: '보기 고르기', ox: 'O, X', word: '말 쓰기', sentence: '문장 쓰기', count: '개수', other: '그 밖' };
function KeyEdit({ g, q, e, onDone }) {
  const [rows, setRows] = useState(() => (e && e.parts.length ? e.parts : [['', 'other', '', [], '']]).map((p) => [p[0] || '', p[1] || 'other', p[2] || '', (p[3] || []).join(', '), p[4] || '']));
  const [work, setWork] = useState((e && e.work) || '');
  const [busy, setBusy] = useState(false);
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? x.map((y, n) => (n === k ? v : y)) : x)));
  const save = async () => {
    const parts = rows.filter((r) => r[2].trim()).map((r) => [r[0].trim(), r[1], r[2].trim(), r[3].split(',').map((x) => x.trim()).filter(Boolean), r[4].trim()]);
    if (!parts.length) return toast('정답을 적어 주세요.', 'err');
    setBusy(true);
    if (await g.saveFix(q.id, 'edit', parts, work.trim())) {
      toast('고친 정답을 저장했어요.');
      onDone();
    }
    setBusy(false);
  };
  return html`<div class="gr-kedit">
    ${rows.map((r, i) => html`<div class="gr-krow">
      <input class="input sm" value=${r[0]} onInput=${(ev) => set(i, 0, ev.target.value)} placeholder="번호" aria-label="소문항 번호" />
      <select class="input sm" value=${r[1]} onChange=${(ev) => set(i, 1, ev.target.value)} aria-label="정답 종류">${Object.entries(KIND_KO).map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <input class="input sm gr-kans" value=${r[2]} onInput=${(ev) => set(i, 2, ev.target.value)} placeholder="정답 (객관식은 ③)" aria-label="정답" />
      <input class="input sm" value=${r[3]} onInput=${(ev) => set(i, 3, ev.target.value)} placeholder="같이 맞는 답 (쉼표)" aria-label="같이 맞는 답" />
      <input class="input sm" value=${r[4]} onInput=${(ev) => set(i, 4, ev.target.value)} placeholder="고친 곳 (틀린 말 → 고친 말)" aria-label="고친 곳" />
      <button type="button" class="btn ghost icon sm" aria-label="이 줄 빼기" onClick=${() => setRows((x) => x.filter((_, j) => j !== i))}><${Icon} name="x" /></button>
    </div>`)}
    <div class="gr-kedit-b"><button type="button" class="btn ghost sm" onClick=${() => setRows((x) => [...x, ['', 'other', '', '', '']])}><${Icon} name="plus" size="sm" />소문항 더하기</button></div>
    <textarea class="input" rows="2" value=${work} onInput=${(ev) => setWork(ev.target.value)} placeholder="근거 (학생에게 보여 줄 짧은 설명)"></textarea>
    <div class="gr-kedit-b"><span class="gr-sp"></span><${Btn} size="sm" onClick=${onDone}>그만두기</${Btn}><${Btn} kind="primary" size="sm" busy=${busy} onClick=${save}>저장</${Btn}></div>
  </div>`;
}

// 정답 상자: 보기, 맞아요, 고치기, AI 정답으로 되돌리기
function KeyBox({ g, q }) {
  const [edit, setEdit] = useState(false);
  useEffect(() => g.needKeys(), []);
  if (!g.keys) return html`<${Skel} h=${60} />`;
  const e = effKey(g.keys, q.id);
  const fixed = e && (e.tag === 'ok' || e.tag === 'edit');
  return html`<div class="gr-keybox">
    ${edit ? html`<${KeyEdit} g=${g} q=${q} e=${e} onDone=${() => setEdit(false)} />` : html`<${KeyView} e=${e} />`}
    ${!edit && html`<div class="gr-keyact">
      ${e && !fixed && html`<${Btn} size="sm" kind="secondary" icon="check" onClick=${async () => { if (await g.saveFix(q.id, 'ok', e.parts, e.work)) toast('이 정답이 맞다고 표시했어요.'); }}>맞아요</${Btn}>`}
      <${Btn} size="sm" kind="ghost" icon="pencil" onClick=${() => setEdit(true)}>${e ? '고치기' : '정답 쓰기'}</${Btn}>
      ${fixed && e.ai && html`<${Btn} size="sm" kind="ghost" icon="undo" onClick=${() => g.dropFix(q.id)}>AI 정답으로 되돌리기</${Btn}>`}
    </div>`}
  </div>`;
}

// ------------------------------------------------------------ 화면
export function GrammarAdmin({ parts }) {
  loadCss();
  const g = useGrammar();
  const sub = parts[2] || '';
  const [setup, setSetup] = useState(false);
  const { info, err, M } = g;
  if (err && !info) return html`<div class="page"><${Empty} icon="alert" title="아이비 그래머를 열지 못했어요">${err.message}</${Empty}></div>`;
  if (!info) return html`<div class="page wide"><${Skel} h=${34} w="36%" mb=${20} /><${Skel} h=${420} /></div>`;
  const has = !!info.state;
  return html`<div class="page wide gr">
    <div class="ph"><div><h1>${sub === 'sets' ? '만든 문제지' : sub === 'keys' ? '정답 확인' : sub === 'book' ? '교재 인쇄와 문제교재' : '아이비 그래머'}</h1><div class="sub">${sub === 'sets' ? '담은 문제로 만든 문제지예요. 인쇄하거나 반에 숙제로 내요.' : sub === 'keys' ? '문제의 정답을 확인하고 고쳐요.' : sub === 'book' ? '권마다 개념책과 문제집을 인쇄하고, 강마다 문제교재를 써요.' : '교재의 강을 고르면 개념교재, 강의, 문제가 한 화면에 모여요. 문제를 담아 인쇄하거나 반에 숙제로 내요.'}</div></div>
      <div class="actions">
        ${sub ? html`<a class="btn secondary" href="#/grammar"><${Icon} name="arrowLeft" />교재 차례로</a>` : null}
        ${sub !== 'sets' && html`<a class="btn secondary" href="#/grammar/sets"><${Icon} name="printer" />만든 문제지</a>`}
        ${has && html`<${GrMenu} info=${info} onSetup=${() => setSetup(true)} />`}
      </div></div>
    <${SyncBar} info=${info} />
    ${!has && sub === 'book' ? html`<${BookPage} g=${g} />`
      : !has ? html`<${BookOnlyCard} info=${info} /><${Setup} info=${info} onDone=${g.reloadInfo} />`
      : !M ? html`<div class="gr-loading"><span class="dot pulse"></span><div><b>문법 자료를 받는 중이에요</b><div class="muted" style="font-size:13px">문항 3만여 개를 한 번에 받아요. 이 기기에서 처음 열 때만 몇 초 걸리고, 다음부터는 바로 떠요.</div></div></div>
        <div class="gr-layout"><div><${Skel} h=${520} /></div><div><${Skel} h=${40} w="50%" /><${Skel} h=${420} /></div></div>`
      : sub === 'sets' ? html`<${SetsPage} g=${g} />`
      : sub === 'book' ? html`<${BookPage} g=${g} />`
      : sub === 'keys' ? html`<${KeysPage} g=${g} qid=${parts[3] ? decodeURIComponent(parts[3]) : ''} key=${parts[3] || 'keys'} />`
      : html`<${Browse} g=${g} kind=${sub} id=${parts[3] || ''} tab=${parts[4] || ''} />`}
    ${M && html`<${CartDock} g=${g} />`}
    ${setup && html`<${SetupModal} info=${info} M=${M} onClose=${() => setSetup(false)} onDone=${g.reloadInfo} />`}
  </div>`;
}

function engineLine(info) {
  const e = info.engine || {};
  const on = e.last_seen && Date.now() / 1000 - e.last_seen < 150;
  const newEnough = e.version && e.version.split('.').map(Number).reduce((a, x, i) => a + x * [1e6, 1e3, 1][i], 0) >= 1010000;
  if (!on) return { tone: 'rose', text: `학원 PC 제작 엔진이 꺼져 있어요${e.last_seen ? ` (마지막 연결 ${ago(e.last_seen)})` : ''}. 엔진을 켜면 이어서 올려요.` };
  if (!newEnough) return { tone: 'amber', text: `제작 엔진(${e.version || '예전 버전'})이 새 버전(1.10.0)으로 스스로 바뀌면 올리기를 시작해요. 엔진 화면의 새 버전 확인을 눌러도 돼요.` };
  return { tone: 'ivy', text: `제작 엔진 ${e.version} 켜짐` };
}

function SyncBar({ info }) {
  const s = info.sync;
  const st = info.state;
  if (!s) return null;
  const fresh = Date.now() / 1000 - s.at < 900;
  if (s.phase === 'done' && (!st || !st.counts.missing)) return null;
  if (s.phase === 'done') return html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>자료실에서 찾지 못한 그림이 ${st.counts.missing.toLocaleString()}개 있어요. 그 문항은 그림 없이 보여요.</span></div>`;
  if (s.phase === 'error') return html`<div class="gr-sync rose"><${Icon} name="alert" size="sm" /><span>${s.msg}</span></div>`;
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  return html`<div class="gr-sync">
    <span class="chip sky"><span class=${`dot ${fresh ? 'pulse' : ''}`}></span>${fresh ? '올리는 중' : '멈춤'}</span>
    <span>${s.msg}${!fresh ? `. 학원 PC 소식이 ${ago(s.at)} 끊겼어요. 엔진이 켜지면 이어서 올려요.` : ''}</span>
    ${s.phase === 'images' && html`<div class="gr-sync-bar"><${Bar} value=${pct} thin /></div><b class="num">${pct}%</b>`}
  </div>`;
}

// 영문법 자료실이 아직 없어도 교재(개념책, 문제집 인쇄, 강의 만들기)는 쓸 수 있어요 (11/30 다른 학원 원장님들)
function BookOnlyCard({ info }) {
  const n = LESSONS.length;
  return html`<section class="panel gr-setup"><div class="gr-setup-in">
    <div class="gr-setup-ic"><${Icon} name="book" size="lg" /></div>
    <h2>교재만 먼저 쓸 수 있어요</h2>
    <p>문법 교재 3권(${n}강)의 개념책과 문제집 인쇄, 문법 강의 만들기는 문제 자료실이 없어도 돼요. 아래 자료실은 숙제로 낼 문제를 고를 때만 필요해요.</p>
    <p><a class="btn primary" href="#/grammar/book"><${Icon} name="book" />교재 열기</a></p>
    ${info.owner && !LABELS.size && html`<p class="muted">개념 이름이 번호로 보이면 설정 → 기록 백업의 '자료 나눠 받기'에서 아이비 그래머 교재 글 파일을 넣어 주세요.</p>`}
  </div></section>`;
}

function Setup({ info, onDone }) {
  const eng = engineLine(info);
  if (!info.owner) {
    return html`<section class="panel gr-setup"><${Empty} icon="book" title="아직 문법 자료가 없어요">원장님 계정에서 학원 PC의 영문법 자료실을 올리면 여기서 개념과 문제를 고를 수 있어요.</${Empty}></section>`;
  }
  return html`<section class="panel gr-setup">
    <div class="gr-setup-in">
      <div class="gr-setup-ic"><${Icon} name="book" size="lg" /></div>
      <h2>학원 PC 영문법 자료실을 올려요</h2>
      <p>제작 엔진이 자료실을 읽기만 해서 개념 176개, 문항 2만여 개, 개념 카드와 해설 그림을 사이트로 올려요. 자료실 안의 파일은 바꾸지 않아요.</p>
      <p class="faint">그림이 1GB쯤이라 다 올리는 데 시간이 걸려요. 자료가 먼저 올라가면 그림이 올라오는 동안에도 고를 수 있어요. 듣기 만들기와 따로 돌아서 서로 기다리지 않아요.</p>
      <${PathForm} info=${info} onDone=${onDone} />
      <div class=${`gr-eng ${eng.tone}`}><span class="dot"></span>${eng.text}</div>
    </div>
  </section>`;
}

function PathForm({ info, onDone, onClose }) {
  const [p, setP] = useState(info.path || (info.sync && info.sync.path) || '');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await api('/api/admin/gr/path', { method: 'PUT', body: { path: p } });
      toast('올리기를 맡겼어요. 제작 엔진이 1분 안에 시작해요.');
      onDone && onDone();
      onClose && onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<div class="gr-path">
    <${Field} label="영문법 자료실 폴더" hint="학원 PC에서 영문법_자료실 폴더의 위치예요. 비워 두면 문서 폴더의 Codex 결과 폴더에서 찾아요.">
      <input class="input" value=${p} onInput=${(e) => setP(e.target.value)} placeholder="C:\\Users\\…\\outputs\\영문법_자료실" spellcheck="false" />
    </${Field}>
    <${Btn} kind="primary" icon="upload" busy=${busy} onClick=${start}>${info.state ? '다시 올리기' : '올리기 시작'}</${Btn}>
  </div>`;
}

// 12/19 로컬 Claude가 찾음: 이 함수 안에는 M(받은 문법 자료)이 없어 창이 열리자마자 멈췄어요. M은 넘겨받아요.
// 문항 수는 고를 수 있는 문항(M.qs, 화면 위 '문제 N개'와 같은 수)만 보여요. 아직 받는 중이면 '…'로 두어요(엔진이 올린 전체 줄 수와 섞이지 않게).
function SetupModal({ info, M, onClose, onDone }) {
  const st = info.state;
  const eng = engineLine(info);
  return html`<${Modal} title="영문법 자료실" onClose=${onClose}>
    ${st && html`<div class="gr-facts">
      <div><b class="num">${M?.qs ? M.qs.length.toLocaleString() : '…'}</b><span>문항</span></div>
      <div><b class="num">${st.counts.concepts}</b><span>개념</span></div>
      <div><b class="num">${st.counts.cards.toLocaleString()}</b><span>개념 카드</span></div>
      <div><b class="num">${st.counts.images.toLocaleString()}</b><span>그림</span></div>
    </div>
    <p class="faint" style="font-size:13px;margin:4px 0 14px">${st.lib_at ? `자료실 정리 ${fmtDate(Date.parse(st.lib_at) / 1000, true)}, ` : ''}사이트에 올린 때 ${fmtDate(st.at, true)}. 자료실이 바뀌면 엔진이 10분 안에 알아채고 바뀐 것만 다시 올려요.</p>`}
    <${PathForm} info=${info} onDone=${onDone} onClose=${onClose} />
    <div class=${`gr-eng ${eng.tone}`}><span class="dot"></span>${eng.text}</div>
  </${Modal}>`;
}

// ------------------------------------------------------------ 문법 지도 + 고른 개념
function counts(M, cur) {
  const n = new Map();
  for (const c of M.cat.concepts) {
    let k = 0;
    for (const q of M.byConcept.get(c.id) || []) if (q.basis !== 'mixed_unit_scope' && !isDel(cur, q) && M.pure(c.id, q.cs)) k++;
    n.set(c.id, k);
  }
  return n;
}

function Browse({ g, kind, id, tab }) {
  const { M, cur } = g;
  const concept = kind === 'c' && M.C.get(id) ? id : '';
  const lesson = kind === 'l' ? lessonById(id) : concept ? lessonOfConcept(concept) : null;
  const group = kind === 'g' && M.groups.some((x) => x.id === id) ? id : concept ? M.C.get(concept).group_id : lesson ? groupIdOf(lesson) : '';
  const cnt = useMemoCounts(M, cur);
  // 첫 화면은 지도 없이 교재 차례만 넓게 (같은 목록이 두 번 보이지 않게). 강이나 개념을 열면 왼쪽에 지도가 나와요
  if (!kind) return html`<${Overview} g=${g} cnt=${cnt} />`;
  return html`<div class="gr-layout">
    <${GrammarMap} M=${M} cur=${cur} cnt=${cnt} concept=${concept} group=${group} lesson=${lesson} />
    <section class="gr-main">
      ${kind === 'l' && lesson ? html`<${LessonView} g=${g} l=${lesson} key=${lesson.id} cnt=${cnt} tab0=${tab} />`
        : concept ? html`<${ConceptView} g=${g} id=${concept} key=${concept} cnt=${cnt} />`
        : kind === 'g' && group ? html`<${GroupView} g=${g} id=${group} key=${group} cnt=${cnt} />`
        : html`<${Overview} g=${g} cnt=${cnt} />`}
    </section>
  </div>`;
}

let countsMemo = { M: null, cur: null, v: null };
function useMemoCounts(M, cur) {
  if (countsMemo.M !== M || countsMemo.cur !== cur) countsMemo = { M, cur, v: counts(M, cur) };
  return countsMemo.v;
}

const narrow = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
function GrammarMap({ M, cur, cnt, concept, group, lesson }) {
  const [q, setQ] = useState('');
  // 휴대폰에서는 강이나 개념을 고르면 지도를 접어 문제가 바로 보이게 해요
  const [fold, setFold] = useState(() => narrow() && !!(concept || group || lesson));
  useEffect(() => {
    if (narrow() && (concept || group || lesson)) setFold(true);
  }, [concept, group, lesson && lesson.id]);
  const [open, setOpen] = useState(() => new Set(group ? [group] : []));
  useEffect(() => {
    if (group) setOpen((o) => (o.has(group) ? o : new Set([...o, group])));
  }, [group]);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current && (ref.current.querySelector('.gr-c.on') || ref.current.querySelector('.gr-l.on'));
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [concept, lesson && lesson.id]);
  // 11/28: 지도는 교재 차례 그대로 (부 → 강 → 강의 개념). 강을 누르면 강 화면(교재, 문제교재, 강의, 문제), 개념을 누르면 그 개념만
  const hitC = (c) => matches(c.label, q) || matches(c.id, q);
  const hitL = (l) => matches(l.title, q) || matches(`${l.n}강`, q) || l.cs.some((id) => M.C.get(id) && hitC(M.C.get(id)));
  const cRow = (c, on) => html`<a class=${`gr-c kid ${on ? 'on' : ''}`} href=${`#/grammar/c/${c.id}`} aria-current=${on ? 'page' : undefined}>
      <span class="gr-cl">${c.label}</span><small class="num">${(cnt.get(c.id) || 0).toLocaleString()}</small></a>`;
  const lRow = (l) => {
    const on = lesson && lesson.id === l.id;
    const k = lessonCounts(M, cur, l);
    const cs = l.cs.map((id) => M.C.get(id)).filter(Boolean);
    const showKids = on || (q && cs.some(hitC)) || (concept && l.cs.includes(concept));
    return html`<a class=${`gr-l ${on && !concept ? 'on' : ''}`} href=${`#/grammar/l/${l.id}`} aria-current=${on && !concept ? 'page' : undefined}>
        <span class="gr-ln num">${l.n}강</span><span class="gr-cl">${l.title}</span><small class="num">${k.n.toLocaleString()}</small></a>
      ${showKids && cs.length > 1 && cs.filter((c) => !q || hitC(c) || matches(l.title, q)).map((c) => cRow(c, concept === c.id))}`;
  };
  if (fold) {
    const now = concept ? M.C.get(concept).label : lesson ? lessonName(lesson) : (M.groups.find((x) => x.id === group) || {}).label;
    return html`<aside class="gr-map panel folded" aria-label="문법 지도"><button type="button" class="gr-unfold" onClick=${() => setFold(false)}><${Icon} name="list" size="sm" /><span>문법 지도</span><b>${now || ''}</b><${Icon} name="chevronDown" size="sm" /></button></aside>`;
  }
  return html`<aside class="gr-map panel" ref=${ref} aria-label="문법 지도">
    <div class="gr-map-h"><div class="search-in"><${Icon} name="search" size="sm" /><input class="input sm" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="강, 개념 찾기" aria-label="강, 개념 찾기" /></div></div>
    <div class="gr-tree">${M.groups.map((gr, gi) => {
      const ls = LESSONS.filter((l) => groupIdOf(l) === gr.id);
      const shown = q ? ls.filter(hitL) : ls;
      if (q && !shown.length) return null;
      const isOpen = !!q || open.has(gr.id);
      const total = ls.reduce((a, l) => a + lessonCounts(M, cur, l).n, 0);
      return html`<div class=${`gr-g ${group === gr.id ? 'on' : ''}`}>
        <div class="gr-gh">
          <button type="button" class="gr-tg" aria-expanded=${isOpen} aria-label=${`${gr.label} ${isOpen ? '접기' : '펴기'}`} onClick=${() => setOpen((o) => { const n = new Set(o); n.has(gr.id) ? n.delete(gr.id) : n.add(gr.id); return n; })}><${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" /></button>
          <a href=${`#/grammar/g/${gr.id}`} onClick=${() => setOpen((o) => new Set([...o, gr.id]))}><span class="gr-gno num">${String(gi + 1).padStart(2, '0')}</span><span class="gr-gl">${gr.label}</span><small class="num">${total.toLocaleString()}</small></a>
        </div>
        ${isOpen && html`<div class="gr-cs">${shown.map(lRow)}</div>`}
      </div>`;
    })}</div>
  </aside>`;
}

function Overview({ g }) {
  const { M } = g;
  const lecs = useLecs();
  const [vol, setVol] = useState(() => {
    try {
      return Number(localStorage.getItem('ivy-gr-vol')) || 1;
    } catch {
      return 1;
    }
  });
  const pick = (v) => {
    setVol(v);
    try {
      localStorage.setItem('ivy-gr-vol', String(v));
    } catch {
      /* 기억 못 해도 괜찮아요 */
    }
  };
  const bk = BOOK.find((x) => x.vol === vol) || BOOK[0];
  const one = M.qs.filter((q) => FIRST.has(q.src)).length;
  return html`<div class="gr-over">
    <ol class="gr-how" aria-label="쓰는 법">
      <li><span class="num">1</span><div><b>강 고르기</b><span>교재 차례에서 오늘 배울 강을 눌러요</span></div></li>
      <li><span class="num">2</span><div><b>문제 담기</b><span>강 화면에서 '학습 순서로 담기'를 누르면 개념 확인부터 내신 실전까지 차례로 담겨요</span></div></li>
      <li><span class="num">3</span><div><b>인쇄하거나 숙제로 내기</b><span>아래 막대에서 문제지로 인쇄하거나, 강의와 함께 반에 내요</span></div></li>
    </ol>
    <div class="gr-ovh">
      <${Seg} value=${bk.vol} onChange=${pick} label="권 고르기" options=${BOOK.map((x) => [x.vol, `${x.vol}권`])} />
      <span class="faint">${bk.name.replace(/^\d권\s*/, '')}, ${LESSONS.filter((l) => l.vol === bk.vol).length}강</span>
      <span class="gr-sp"></span>
      <span class="faint num">아이비 그래머 문제 ${one.toLocaleString()}개, 추가 문제 ${(M.qs.length - one).toLocaleString()}개</span>
    </div>
    <div class="gr-lcards gr-lcards-all">${LESSONS.filter((l) => l.vol === bk.vol).map((l) => html`<${LessonCard} g=${g} l=${l} lecs=${lecs} key=${l.id} part />`)}</div>
  </div>`;
}

// 강 카드 (묶음 화면과 처음 화면에서 써요)
function LessonCard({ g, l, lecs, part }) {
  const { M, cur } = g;
  const k = lessonCounts(M, cur, l);
  const ls = (lecs || []).filter((x) => x.cid === l.id);
  const done = ls.some((x) => x.status === 'done');
  return html`<a class="gr-lcard" href=${`#/grammar/l/${l.id}`}>
    <span class="gr-lcn num">${l.vol}권 ${l.n}강${part ? html`<span class="gr-lcp">${l.pi}부 ${l.part}</span>` : null}</span>
    <b>${l.title}</b>
    <span class="gr-lcs">${l.cs.map((id) => (M.C.get(id) || {}).label).filter(Boolean).join(', ')}</span>
    <span class="gr-lcm">
      <span class=${`chip ${done ? 'ivy' : ls.length ? 'amber' : ''}`}><${Icon} name="play" size="sm" />${done ? '강의 있음' : ls.length ? '강의 만드는 중' : '강의 없음'}</span>
      <span class="chip sky num"><${Icon} name="layers" size="sm" />문제 ${k.n.toLocaleString()}</span>
      ${!LESSON_TEXT[l.id] && html`<span class="chip amber">교재 원고 없음</span>`}
      ${workOf(l.id) && html`<span class="chip ivy">문제교재</span>`}
    </span>
  </a>`;
}

function useLecs() {
  const [lecs, setLecs] = useState(lecsMemo);
  useEffect(() => {
    let alive = true;
    api('/api/admin/gr/lecs').then((d) => { lecsMemo = d.lecs || []; if (alive) setLecs(lecsMemo); }).catch(() => alive && setLecs([]));
    return () => { alive = false; };
  }, []);
  return lecs;
}
let lecsMemo = null;

function GroupView({ g, id }) {
  const { M } = g;
  const gr = M.groups.find((x) => x.id === id);
  const ls = LESSONS.filter((l) => groupIdOf(l) === id);
  const lecs = useLecs();
  return html`<div>
    <div class="gr-head">
      <div class="gr-crumb"><a href="#/grammar">문법 지도</a></div>
      <h2>${gr.label}</h2>
      <div class="gr-lcards">${ls.map((l) => html`<${LessonCard} g=${g} l=${l} lecs=${lecs} key=${l.id} />`)}</div>
    </div>
    <h3 class="gr-sub">이 부의 모든 문제</h3>
    <${QList} g=${g} scope=${{ group: id }} key=${`g-${id}`} />
  </div>`;
}

// ------------------------------------------------------------ 강 화면 (11/28 원장님 '강의, 문법 교재, 문법 자료가 따로 놀지 않게, 연결도 되고 따로도 쓸 수 있게')
// 한 강에 붙는 자료를 한 화면에: 개념교재(교재 원고), 문제교재(강마다 유형별 문제), 개념 강의, 문법 문제(1차, 2차). 과정마다 칸은 book.js SERIES.res 를 따라요
const RES = {
  concept: ['개념교재', 'bookOpen'],
  work: ['문제교재', 'clipboard'],
  lecture: ['개념 강의', 'play'],
  bank: ['문법 문제', 'layers'],
  csat: ['수능 문제', 'fileText'],
};
function LessonView({ g, l, cnt, tab0 }) {
  const { M, cur } = g;
  const series = seriesOf(l);
  const lecs = useLecs();
  const [tab, setTab] = useState(['q', 'concept', 'work', 'lec'].includes(tab0) ? tab0 : 'q');
  const [only, setOnly] = useState('');
  const [editW, setEditW] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = useCart();
  const i = LESSONS.indexOf(l);
  const prev = LESSONS[i - 1];
  const next = LESSONS[i + 1];
  const cs = l.cs.map((id) => M.C.get(id)).filter(Boolean);
  const k = lessonCounts(M, cur, l);
  const text = LESSON_TEXT[l.id] ? parseNote(LESSON_TEXT[l.id]) : null;
  const work = workOf(l.id);
  const workN = work ? work.reduce((t, x) => t + x[2].length, 0) : 0;
  const ls = (lecs || []).filter((x) => x.cid === l.id);
  const done = ls.find((x) => x.status === 'done');
  const scope = { concepts: only ? [only] : l.cs };
  const makeLec = () => {
    try {
      sessionStorage.setItem('ivy-composer-preset', JSON.stringify(lessonPreset(g, l)));
    } catch {
      return toast('이 브라우저에서는 넘겨줄 수 없어요.', 'err');
    }
    go('/new');
  };
  // 담지 않고 바로 내기: 과제 내기 창이 이 강 개념의 문제를 쉬운 것부터 고르게 골라 둬요 (강의가 완성됐으면 강의도)
  const send = async () => {
    setBusy(true);
    try {
      if (c.ids.length) await sendCart(g);
      else (await import('../teacher.js')).openAssign({ ...(done ? { lectureId: done.id } : {}), kind: 'gr', grConcepts: l.cs });
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const res = series.res.map((r) => {
    const [name, icon] = RES[r];
    if (r === 'concept') return { r, name, icon, ok: !!text, line: text ? `${l.page ? `개념서 ${l.page}쪽부터, ` : ''}${text.length}개 묶음` : '아직 원고가 없어요', act: text && ['보기', () => setTab('concept')] };
    if (r === 'work') return { r, name, icon, ok: !!work, line: work ? `${work.length}개 유형, ${workN}문제` : '아직 없어요', act: [work ? '보기' : '쓰기', () => (work ? setTab('work') : setEditW(true))] };
    if (r === 'lecture') return { r, name, icon, ok: !!done, line: lecs === null ? '불러오는 중' : done ? '완성' : ls.length ? '만드는 중' : '아직 없어요', act: done ? ['보기', () => go(`/lecture/${done.id}`)] : ls.length ? ['보기', () => go(`/lecture/${ls[0].id}`)] : ['만들기', makeLec] };
    if (r === 'bank') return { r, name, icon, ok: k.n > 0, line: `아이비 그래머 ${k.a.toLocaleString()}, 추가 ${k.b.toLocaleString()}`, act: ['고르기', () => setTab('q')] };
    return { r, name, icon, ok: false, line: '준비 중이에요', act: null };
  });
  return html`<div class="gr-lesson">
    <div class="gr-head">
      <div class="gr-crumb"><a href="#/grammar">${series.name}</a><${Icon} name="chevronRight" size="sm" /><a href=${`#/grammar/g/${groupIdOf(l)}`}>${l.vol}권 ${l.pi}부 ${l.part}</a></div>
      <div class="gr-lh">
        <span class="gr-lno num">${l.vol}권 ${l.n}강</span><h2>${l.title}</h2>
        <span class="gr-sp"></span>
        <a class=${`btn ghost sm ${prev ? '' : 'disabled'}`} href=${prev ? `#/grammar/l/${prev.id}` : undefined} aria-disabled=${!prev} title=${prev ? lessonName(prev) : ''}><${Icon} name="chevronLeft" size="sm" />앞 강</a>
        <a class=${`btn ghost sm ${next ? '' : 'disabled'}`} href=${next ? `#/grammar/l/${next.id}` : undefined} aria-disabled=${!next} title=${next ? lessonName(next) : ''}>다음 강<${Icon} name="chevronRight" size="sm" /></a>
      </div>
      <div class="gr-res" style=${`--n:${res.length}`}>${res.map((x) => html`<div class=${`gr-rc ${x.ok ? 'ok' : ''}`}>
        <div class="gr-rch"><${Icon} name=${x.icon} size="sm" /><b>${x.name}</b></div>
        <span class="gr-rcl">${x.line}</span>
        ${x.act && html`<button type="button" class="btn ghost sm" onClick=${x.act[1]}>${x.act[0]}</button>`}
      </div>`)}</div>
      <div class="gr-lact">
        <span class="faint">${c.ids.length ? '담은 문제는 아래 막대에서 문제지로 인쇄하거나 숙제로 내요.' : '아래에서 문제를 담으면 아래 막대에서 문제지로 인쇄하거나 숙제로 내요.'}</span>
        <span class="gr-sp"></span>
        ${!c.ids.length && html`<${Btn} size="sm" kind="ghost" icon="send" busy=${busy} onClick=${send} title="문제를 고르지 않고, 이 강 개념의 문제를 쉬운 것부터 고르게 골라 숙제로 내요">${done ? '강의와 숙제 바로 내기' : '숙제 바로 내기'}</${Btn}>`}
      </div>
      <div class="gr-tabs" role="tablist">
        <button type="button" role="tab" aria-selected=${tab === 'q'} class=${tab === 'q' ? 'on' : ''} onClick=${() => setTab('q')}>문제 고르기 <small class="num">${k.n}</small></button>
        ${series.res.includes('concept') && html`<button type="button" role="tab" aria-selected=${tab === 'concept'} class=${tab === 'concept' ? 'on' : ''} onClick=${() => setTab('concept')}>개념교재</button>`}
        ${series.res.includes('work') && html`<button type="button" role="tab" aria-selected=${tab === 'work'} class=${tab === 'work' ? 'on' : ''} onClick=${() => setTab('work')}>문제교재 <small class="num">${workN}</small></button>`}
        ${series.res.includes('lecture') && html`<button type="button" role="tab" aria-selected=${tab === 'lec'} class=${tab === 'lec' ? 'on' : ''} onClick=${() => setTab('lec')}>강의 <small class="num">${ls.length}</small></button>`}
      </div>
    </div>
    ${tab === 'q' ? html`
      ${cs.length > 1 && html`<div class="gr-cpick" role="group" aria-label="개념으로 좁히기">
        <button type="button" class=${`pick ${!only ? 'on' : ''}`} aria-pressed=${!only} onClick=${() => setOnly('')}>이 강 전체<small class="num">${k.n}</small></button>
        ${cs.map((x) => html`<button type="button" class=${`pick ${only === x.id ? 'on' : ''}`} aria-pressed=${only === x.id} onClick=${() => setOnly(only === x.id ? '' : x.id)}>${x.label}<small class="num">${(cnt.get(x.id) || 0).toLocaleString()}</small></button>`)}
        ${only && html`<a class="gr-cgo" href=${`#/grammar/c/${only}`}>이 개념만 따로 보기<${Icon} name="chevronRight" size="sm" /></a>`}
      </div>`}
      <${QList} g=${g} scope=${scope} key=${`l-${l.id}-${only}`} />`
    : tab === 'concept' ? html`<${LessonText} l=${l} text=${text || []} />`
    : tab === 'work' ? html`<${WorkView} l=${l} work=${work} onEdit=${() => setEditW(true)} />`
    : html`<div class="gr-leclist">
        ${lecs === null ? html`<${Skel} h=${80} />` : ls.length ? ls.map((x) => html`<a class="gr-lecrow" href=${`#/lecture/${x.id}`}><${Icon} name="play" size="sm" /><span class="gr-cl">${x.title || lessonName(l)}</span><span class=${`chip ${x.status === 'done' ? 'ivy' : 'amber'}`}>${x.status === 'done' ? '완성' : '만드는 중'}</span></a>`)
          : html`<div class="panel"><${Empty} icon="play" title="이 강의 강의가 아직 없어요" action=${html`<${Btn} kind="primary" icon="sparkles" onClick=${makeLec}>개념교재로 강의 만들기</${Btn}>`}>개념교재 원고로 10분에서 20분짜리 판서 강의를 만들어요. 강의가 완성되면 이 강 문제와 함께 낼 수 있어요.</${Empty}></div>`}
        ${ls.length > 0 && html`<div><${Btn} size="sm" kind="ghost" icon="sparkles" onClick=${makeLec}>하나 더 만들기</${Btn}></div>`}
      </div>`}
    ${editW && html`<${BookEdit} g=${g} kind="work" id=${l.id} title=${lessonName(l)} onClose=${() => setEditW(false)} />`}
  </div>`;
}

// 개념교재 (교재 원고): 강 화면에서 읽고 인쇄해요. 원고는 교재 저장소에서 만들어요 (lessons.js)
function LessonText({ l, text }) {
  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return toast('새 창을 열 수 없어요. 팝업을 허용해 주세요.', 'err');
    const esc = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(lessonName(l))}</title><style>body{font-family:Pretendard,'Malgun Gothic',sans-serif;margin:28px;color:#111}h1{font-size:22px;border-bottom:2px solid #1e3a2f;padding-bottom:8px}h2{font-size:15px;margin:18px 0 6px;color:#1e3a2f}li{font-size:14px;line-height:1.8}ul{margin:0;padding-left:20px}li.bad{color:#b23b2a}</style><h1>${esc(lessonName(l))}</h1>${text.map(([h, xs]) => `<h2>${esc(h)}</h2><ul>${xs.map((x) => `<li class="${/^X /.test(x) ? 'bad' : ''}">${esc(x)}</li>`).join('')}</ul>`).join('')}`);
    w.document.close();
    w.focus();
    w.print();
  };
  if (!text.length) return html`<div class="panel"><${Empty} icon="bookOpen" title="이 강의 개념교재 원고가 아직 없어요">교재 원고가 들어오면 여기에 나와요.</${Empty}></div>`;
  return html`<div class="gr-note">
    <div class="gr-txtbar"><${Btn} size="sm" kind="secondary" icon="printer" onClick=${print}>이 강 인쇄</${Btn}><span class="faint">${l.page ? `아이비 그래머 ${l.vol}권 ${l.page}쪽부터의 원고예요. ` : ''}강의를 만들 때 이 원고가 강의 자료로 들어가요.</span></div>
    ${text.map(([h, xs]) => html`<section><h4>${h}</h4><ul>${xs.map((x) => html`<li class=${/^X /.test(x) ? 'bad' : ''}>${x}</li>`)}</ul></section>`)}
  </div>`;
}

// 문제교재 (강마다 유형별 문제): 보기와 고치기. 정답은 눌러서 봐요
function WorkView({ l, work, onEdit }) {
  const [ans, setAns] = useState(false);
  if (!work) return html`<div class="panel"><${Empty} icon="clipboard" title="이 강의 문제교재가 아직 없어요" action=${html`<${Btn} kind="primary" icon="pencil" onClick=${onEdit}>문제교재 쓰기</${Btn}>`}>유형마다 발문과 문제, 정답을 적으면 문제집 인쇄에 들어가요.</${Empty}></div>`;
  return html`<div class="gr-note">
    <div class="gr-txtbar"><${Btn} size="sm" kind="secondary" icon="pencil" onClick=${onEdit}>고치기</${Btn}><label class="gr-tog"><input type="checkbox" checked=${ans} onChange=${(e) => setAns(e.target.checked)} />정답 보기</label><span class="faint">문제집 인쇄(교재 편성)에 이 차례로 들어가요.</span></div>
    ${work.map(([type, inst, items], ti) => html`<section><h4>${String.fromCharCode(65 + ti)}. ${type}</h4>${inst && html`<div class="faint" style="font-size:13px;margin-bottom:6px">${inst}</div>`}
      <ol class="gr-wl">${items.map(([q, a]) => html`<li><span>${q}</span>${ans && a ? html`<b class="gr-wa">${a}</b>` : null}</li>`)}</ol></section>`)}
  </div>`;
}

function ConceptView({ g, id }) {
  const { M } = g;
  const c = M.C.get(id);
  const gr = M.groups.find((x) => x.id === c.group_id);
  const parent = c.parent_id && M.C.get(c.parent_id);
  const kids = (M.kids.get(id) || []).map((k) => M.C.get(k)).filter(Boolean);
  const rels = M.cat.relations.filter((r) => (r.from === id || r.to === id) && r.kind !== 'contains');
  // 11/27 원장님: 개념은 모두 아이비 그래머 책 내용으로. 이 개념이 든 강의 책 원고가 있으면 그것을 개념 정리로 보여 주고, 다른 책에서 잘라 온 개념 카드는 빼요
  const les = LESSONS.find((l) => !l.borrowed && l.cs.includes(id)) || LESSONS.find((l) => l.cs.includes(id));
  const book = les && LESSON_TEXT[les.id] ? parseNote(LESSON_TEXT[les.id]) : null;
  const cards = book ? [] : M.cards.filter((k) => k.cs.includes(id) && M.pure(id, k.cs));
  const [tab, setTab] = useState('q');
  const [lec, setLec] = useState(false);
  const note = book || noteOf(id);
  // 이 개념으로 만든 강의 (강의를 만들 때 개념 번호를 같이 적어 둬요)
  const [lecs, setLecs] = useState(null);
  useEffect(() => {
    let alive = true;
    setLecs(null);
    setTab('q');
    api('/api/admin/gr/lecs').then((d) => alive && setLecs((d.lecs || []).filter((x) => x.cid === id || ((lessonOf(x.cid) || {}).cs || []).includes(id)))).catch(() => alive && setLecs([]));
    return () => {
      alive = false;
    };
  }, [id]);
  const doneLec = (lecs || []).find((x) => x.status === 'done');
  return html`<div>
    <div class="gr-head">
      <div class="gr-crumb"><a href="#/grammar">문법 지도</a><${Icon} name="chevronRight" size="sm" /><a href=${`#/grammar/g/${gr.id}`}>${gr.label}</a>${les && html`<${Icon} name="chevronRight" size="sm" /><a href=${`#/grammar/l/${les.id}`}>${les.n}강 ${les.title}</a>`}${parent && html`<${Icon} name="chevronRight" size="sm" /><a href=${`#/grammar/c/${parent.id}`}>${parent.label}</a>`}</div>
      <div class="gr-h2"><h2>${c.label}</h2>${les && html`<a class="btn ghost sm" href=${`#/grammar/l/${les.id}`} title="이 개념이 든 강의 개념교재, 문제교재, 강의, 문제를 한 화면에서 봐요"><${Icon} name="layers" size="sm" />${les.vol}권 ${les.n}강 전체 보기</a>`}</div>
      <ol class="gr-flow">
        <li class=${(lecs || []).length ? 'ok' : ''}><b>1. 개념 강의</b>
          ${(lecs || []).length ? (lecs || []).slice(0, 3).map((x) => html`<a href=${`#/lecture/${x.id}`}>${x.title || c.label}${x.status === 'done' ? '' : ' (만드는 중)'}</a>`) : html`<span>아직 없어요</span>`}
          ${(note || cards.length > 0) && html`<${Btn} size="sm" kind=${(lecs || []).length ? 'ghost' : 'primary'} icon="sparkles" onClick=${() => setLec(true)} title="개념 정리와 개념 카드로 10분에서 20분짜리 판서 강의를 만들어요">${(lecs || []).length ? '하나 더 만들기' : '강의 만들기'}</${Btn}>`}</li>
        <li class=${note ? 'ok' : ''}><b>2. 개념 정리</b>${note ? html`<a href="#" onClick=${(e) => { e.preventDefault(); setTab('note'); }}>${book ? `아이비 그래머 ${les.vol}권 ${les.n}강 보기` : '필기 자료 보기'}</a>` : html`<span>${cards.length ? `개념 카드 ${cards.length}장` : '아직 없어요'}</span>`}</li>
        <li class="ok"><b>3. 문제</b><a href="#" onClick=${(e) => { e.preventDefault(); setTab('q'); }}>아래에서 골라 담기</a></li>
        <li class=${doneLec ? 'ok' : ''}><b>4. 내고 확인</b>${doneLec ? html`<${Btn} size="sm" kind="primary" icon="send" onClick=${() => go(`/lecture/${doneLec.id}`)} title="강의 화면의 숙제 내기에서 이 개념 문제가 함께 골라져 있어요">강의와 문제 함께 내기</${Btn}>` : html`<span>강의가 다 만들어지면 함께 낼 수 있어요</span>`}</li>
      </ol>
      ${M.borrow.has(id) && parent && html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>자료실에 이 세부 개념만 따로 묶인 문제가 없어서, '${parent.label}' 문제 가운데 다른 개념이 섞이지 않은 것을 보여요.</span></div>`}
      ${lec && html`<${ConceptLecture} g=${g} c=${c} gr=${gr} cards=${cards} rels=${rels} onClose=${() => setLec(false)} />`}
      ${(kids.length > 0 || rels.length > 0) && html`<div class="gr-rels">
        ${kids.length > 0 && html`<div class="gr-rel"><span class="gr-rk">세부 개념</span>${kids.map((k) => html`<a class="gr-chip" href=${`#/grammar/c/${k.id}`}>${k.label}</a>`)}</div>`}
        ${rels.map((r) => {
          const other = M.C.get(r.from === id ? r.to : r.from);
          if (!other) return null;
          return html`<div class="gr-rel"><span class="gr-rk">${(r.from === id ? REL_OUT : REL_IN)[r.kind] || '관련 개념'}</span><a class="gr-chip" href=${`#/grammar/c/${other.id}`} title=${r.reason || ''}>${other.label}</a>${r.reason && html`<span class="gr-rr">${r.reason}</span>`}</div>`;
        })}
      </div>`}
      <div class="gr-tabs" role="tablist">
        <button type="button" role="tab" aria-selected=${tab === 'q'} class=${tab === 'q' ? 'on' : ''} onClick=${() => setTab('q')}>문제</button>
        <button type="button" role="tab" aria-selected=${tab === 'note'} class=${tab === 'note' ? 'on' : ''} onClick=${() => setTab('note')}>개념 정리</button>
        ${cards.length > 0 && html`<button type="button" role="tab" aria-selected=${tab === 'cards'} class=${tab === 'cards' ? 'on' : ''} onClick=${() => setTab('cards')}>개념 카드 <small class="num">${cards.length}</small></button>`}
      </div>
    </div>
    ${tab === 'q' ? html`<${QList} g=${g} scope=${{ concept: id }} />` : tab === 'note' ? html`<${NoteView} g=${g} c=${c} note=${note || []} />` : html`<${CardList} g=${g} cards=${cards} concept=${c} />`}
  </div>`;
}

// ------------------------------------------------------------ 교재 편성 (11/11): 문법 교재 3권의 차례. 한 강 = 강의 + 개념 정리 + 문제 + 확인
// 강의를 만들 때는 그 강의 개념 정리 글을 모두 문법 자료로 넣어요. 정리 글이 아직 없는 개념은 개념 카드 글로 채워요
// 관리 메뉴: 자주 쓰지 않는 일(정답 확인, 교재 인쇄, 자료실)은 여기로 모아요 (처음 쓰는 분이 헷갈리지 않게)
function GrMenu({ info, onSetup }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const check = info.keys && info.keys.check;
  return html`<div class="gr-menu" ref=${ref}>
    <button type="button" class="btn ghost" aria-haspopup="menu" aria-expanded=${open} onClick=${() => setOpen(!open)}><${Icon} name="settings" />관리${check ? html`<span class="badge num">${check.toLocaleString()}</span>` : null}<${Icon} name="chevronDown" size="sm" /></button>
    ${open && html`<div class="pop" role="menu">
      <a href="#/grammar/book" role="menuitem" onClick=${() => setOpen(false)}><${Icon} name="book" />교재 인쇄와 문제교재 쓰기</a>
      <a href="#/grammar/keys" role="menuitem" onClick=${() => setOpen(false)}><${Icon} name="checkCircle" />정답 확인${check ? html`<span class="badge num">${check.toLocaleString()}</span>` : null}</a>
      ${info.owner && html`<button type="button" class="pi" role="menuitem" onClick=${() => { setOpen(false); onSetup(); }}><${Icon} name="settings" />자료실 위치와 다시 올리기</button>`}
    </div>`}
  </div>`;
}

function lessonPreset(g, l) {
  const M = g.M || BOOK_M;
  const blocks = l.cs.map((id) => {
    const c = M.C.get(id);
    if (!c) return '';
    const note = noteTextOf(id);
    if (note) return `\n[개념 정리: ${c.label}]\n${note}`;
    const cards = M.cards.filter((k) => k.cs.includes(id) && M.pure(id, k.cs)).sort((a, b) => a.cs.length - b.cs.length).slice(0, 2);
    return cards.length ? `\n[개념 카드: ${c.label}]\n${cards.map((k) => `${k.title}\n${tidyCard(k.text)}`).join('\n')}` : `\n[개념: ${c.label}]`;
  });
  return {
    kind: 'gr_concept',
    gr_cid: l.id,
    shelf: 'grammar',
    title: `문법 ${l.vol}권 ${l.n}강 ${l.title}`,
    source: `아이비 그래머 ${l.vol}권 ${l.part}`,
    // 교재 원고에서 뽑은 글이 있으면 그것을 써요 (강의와 교재의 내용이 같아져요). 없으면 개념 정리와 개념 카드
    passage: LESSON_TEXT[l.id] || [`문법: ${l.title}`, `다룰 개념: ${l.cs.map((id) => (M.C.get(id) || {}).label).filter(Boolean).join(', ')}`, ...blocks].join('\n').slice(0, 11500),
    note: `교재 ${l.vol}권 ${l.n}강의 개념 정리로 문법 자료를 채웠어요. 넣고 싶은 예문이나 설명이 있으면 더 적어 주세요.`,
  };
}
// 개념책과 문제집 인쇄 (11/11): 권마다 개념책(강의 필기 자료)과 문제집(유형별 문제, 맨 뒤에 정답)을 따로 뽑아요.
// 준비된 강만 들어가요. 새 창에 인쇄용 글을 만들어 띄워요
function printVolume(g, vol, kind) {
  const M = g.M || BOOK_M;
  const b = BOOK.find((x) => x.vol === vol);
  const esc = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  const rows = LESSONS.filter((l) => l.vol === vol);
  const ready = rows.filter((l) => (kind === 'note' ? l.cs.some((id) => noteOf(id)) : workOf(l.id)));
  if (!ready.length) return toast(kind === 'note' ? '이 권은 아직 개념 정리가 준비되지 않았어요.' : '이 권은 아직 문제집 문제가 준비되지 않았어요.', 'err');
  const w = window.open('', '_blank');
  if (!w) return toast('새 창을 열 수 없어요. 팝업을 허용해 주세요.', 'err');
  const name = `아이비 그래머 ${b.name} ${kind === 'note' ? '개념책' : '문제집'}`;
  let body = '';
  let part = '';
  const keys = [];
  for (const l of ready) {
    if (l.part !== part) {
      part = l.part;
      body += `<h2 class="part">${l.pi}부 ${esc(part)}</h2>`;
    }
    body += `<section class="lesson"><h3><span>${l.n}강</span>${esc(l.title)}</h3>`;
    if (kind === 'note') {
      for (const id of l.cs) {
        const note = noteOf(id);
        if (!note) continue;
        body += `<h4>${esc((M.C.get(id) || {}).label || '')}</h4>${note.map(([h, ls]) => `<div class="blk"><b>${esc(h)}</b><ul>${ls.map((x) => `<li class="${/^X /.test(x) ? 'bad' : ''}">${esc(x)}</li>`).join('')}</ul></div>`).join('')}`;
      }
      body += '<div class="memo"><b>내 필기</b></div>';
    } else {
      const ans = [];
      workOf(l.id).forEach(([type, inst, items], ti) => {
        const tag = String.fromCharCode(65 + ti);
        body += `<div class="type"><b>${tag}. ${esc(type)}</b> ${esc(inst)}</div><ol>${items.map(([q]) => `<li>${esc(q)}<div class="line"></div></li>`).join('')}</ol>`;
        ans.push(`<p><b>${tag}</b> ${items.map(([, a], i) => `${i + 1}) ${esc(a)}`).join('&nbsp;&nbsp; ')}</p>`);
      });
      keys.push(`<h4>${l.n}강 ${esc(l.title)}</h4>${ans.join('')}`);
    }
    body += '</section>';
  }
  if (keys.length) body += `<h2 class="part key">정답</h2>${keys.join('')}`;
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(name)}</title><style>
    @page{size:A4;margin:16mm 15mm}body{font-family:Pretendard,'Malgun Gothic',sans-serif;color:#111;margin:0;font-size:13px;line-height:1.7}
    h1{font-size:26px;margin:0 0 4px}.sub{color:#555;margin-bottom:18px}h2.part{font-size:17px;color:#fff;background:#1e3a2f;padding:6px 12px;border-radius:6px;margin:22px 0 10px;break-after:avoid}
    h2.key{break-before:page}.lesson{break-inside:auto;margin-bottom:14px}h3{font-size:16px;border-bottom:2px solid #1e3a2f;padding-bottom:4px;margin:16px 0 8px;break-after:avoid}h3 span{color:#1e3a2f;margin-right:8px}
    h4{font-size:14px;margin:12px 0 4px;color:#1e3a2f;break-after:avoid}.blk{margin:4px 0 8px;break-inside:avoid}.blk b{font-size:12.5px;color:#444}ul{margin:2px 0;padding-left:18px}li.bad{color:#b23b2a}
    .memo{border:1px dashed #999;border-radius:6px;min-height:70px;padding:6px 10px;color:#777;margin-top:8px;break-inside:avoid}
    .type{margin:12px 0 4px;break-after:avoid}ol{margin:0 0 6px;padding-left:22px}ol li{margin:5px 0;break-inside:avoid}.line{border-bottom:1px solid #bbb;height:18px;margin:2px 0 4px}
  </style><h1>${esc(name)}</h1><div class="sub">${esc(b.sub)}</div>${body}`);
  w.document.close();
  w.focus();
  w.print();
}

function BookPage({ g }) {
  const { cur } = g;
  const M = g.M || BOOK_M;
  const lib = !!g.M; // 자료실이 올라와 있을 때만 문제 수와 개념 화면 이음이 있어요
  const [editW, setEditW] = useState(null);
  const [lecs, setLecs] = useState(null);
  const [vol, setVol] = useState(1);
  useEffect(() => {
    api('/api/admin/gr/lecs').then((d) => setLecs(d.lecs || [])).catch(() => setLecs([]));
  }, []);
  const used = new Map();
  // 다른 강에서 빌려 온 개념(1권 접속사)은 세지 않아요
  for (const l of LESSONS) if (!l.borrowed) for (const id of l.cs) used.set(id, (used.get(id) || 0) + 1);
  const missing = (M.cat ? M.cat.concepts : []).filter((c) => !used.has(c.id)).map((c) => c.label);
  const twice = [...used].filter((x) => x[1] > 1).map((x) => (M.C.get(x[0]) || {}).label || x[0]);
  const qn = (l) => {
    const s = new Set();
    for (const id of l.cs) for (const q of M.byConcept.get(id) || []) if (!isDel(cur, q)) s.add(q.id);
    return s.size;
  };
  const make = (l) => {
    try {
      sessionStorage.setItem('ivy-composer-preset', JSON.stringify(lessonPreset(g, l)));
    } catch {
      return toast('이 브라우저에서는 넘겨줄 수 없어요.', 'err');
    }
    go('/new');
  };
  const b = BOOK.find((x) => x.vol === vol);
  const rows = LESSONS.filter((l) => l.vol === vol);
  const lecOf = (l) => (lecs || []).filter((x) => x.cid === l.id);
  const doneN = (v) => LESSONS.filter((l) => l.vol === v && lecOf(l).some((x) => x.status === 'done')).length;
  return html`<div class="gr-book">
    <div class="gr-head"><h2>문법 교재 편성</h2><p class="gr-sum">교재 3권의 차례예요. 한 강마다 개념 강의(10분에서 20분), 개념 정리 필기, 문제, 확인이 이어져요.</p></div>
    ${(missing.length > 0 || twice.length > 0) && html`<div class="gr-sync"><${Icon} name="alert" size="sm" /><span>${missing.length ? `교재에 아직 안 넣은 개념: ${missing.join(', ')}. ` : ''}${twice.length ? `두 번 들어간 개념: ${twice.join(', ')}` : ''}</span></div>`}
    <${Seg} value=${vol} onChange=${setVol} label="권 고르기" options=${BOOK.map((x) => [x.vol, `${x.name} (${LESSONS.filter((l) => l.vol === x.vol).length}강${lecs ? `, 강의 ${doneN(x.vol)}편` : ''})`])} />
    <p class="gr-sum">${b.sub}</p>
    <div class="gr-txtbar">
      <${Btn} size="sm" kind="secondary" icon="printer" onClick=${() => printVolume(g, vol, 'note')} title="강의 필기 자료를 강 차례대로 묶어 뽑아요">개념책 인쇄 (${rows.filter((l) => l.cs.some((id) => noteOf(id))).length}강 준비)</${Btn}>
      <${Btn} size="sm" kind="secondary" icon="printer" onClick=${() => printVolume(g, vol, 'work')} title="강마다 유형별 문제를 묶고 맨 뒤에 정답을 붙여요">문제집 인쇄 (${rows.filter((l) => workOf(l.id)).length}강 준비)</${Btn}>
      <span class="faint">개념책과 문제집은 같은 강 번호로 이어져요.</span>
    </div>
    ${b.parts.map(([part], pi) => html`<section class="gr-bpart"><h3>${pi + 1}부 ${part}</h3>
      <div class="gr-brows">${rows.filter((l) => l.pi === pi + 1).map((l) => {
        const ls = lecOf(l);
        const notes = LESSON_TEXT[l.id] ? l.cs.length : l.cs.filter((id) => noteOf(id)).length;
        return html`<div class="gr-brow">
          <div class="gr-bn num">${l.n}강</div>
          <div class="gr-bt">${lib ? html`<a class="gr-btl" href=${`#/grammar/l/${l.id}`}><b>${l.title}</b></a>` : html`<span class="gr-btl"><b>${l.title}</b></span>`}<div class="gr-chips">${l.cs.map((id) => M.C.get(id)).filter(Boolean).map((c) => (lib ? html`<a class="gr-chip" href=${`#/grammar/c/${c.id}`}>${c.label}</a>` : html`<span class="gr-chip">${c.label}</span>`))}</div></div>
          <div class="gr-bs"><span class=${`chip ${notes === l.cs.length ? 'ivy' : notes ? 'amber' : ''}`}>개념 정리 ${notes}/${l.cs.length}</span><span class=${`chip ${workOf(l.id) ? 'ivy' : ''}`}>문제집 ${workOf(l.id) ? `${workOf(l.id).reduce((t, x) => t + x[2].length, 0)}문제` : '준비 전'}</span>${lib && html`<span class="chip" title="자료실 문제 (숙제로 낼 때 써요)">자료실 ${qn(l).toLocaleString()}</span>`}</div>
          <div class="gr-bl"><${Btn} size="sm" kind="ghost" icon="pencil" onClick=${() => setEditW(l)} title="이 강의 문제집 문제를 고치거나 새로 써요">문제집 ${workOf(l.id) ? '고치기' : '쓰기'}</${Btn}></div>
          <div class="gr-bl">${ls.length ? ls.slice(0, 2).map((x) => html`<a class="btn secondary sm" href=${`#/lecture/${x.id}`}><${Icon} name="play" />${x.status === 'done' ? '강의 보기' : '만드는 중'}</a>`) : html`<${Btn} size="sm" kind="ghost" icon="sparkles" onClick=${() => make(l)}>강의 만들기</${Btn}>`}</div>
        </div>`;
      })}</div></section>`)}
    ${editW && html`<${BookEdit} g=${g} kind="work" id=${editW.id} title=${`${editW.vol}권 ${editW.n}강 ${editW.title}`} onClose=${() => setEditW(null)} />`}
  </div>`;
}

// 교재 글 고치기: 개념 정리(kind note, 개념 번호)와 문제집 문제(kind work, 강의 대표 개념 번호)
function BookEdit({ g, kind, id, title, onClose }) {
  const has = OVR[kind].has(id);
  const [v, setV] = useState(() => (kind === 'work' ? workToText(workOf(id)) : noteToText(noteOf(id))));
  const [busy, setBusy] = useState(false);
  const n = kind === 'work' ? parseWork(v).reduce((t, x) => t + x[2].length, 0) : parseNote(v).length;
  const save = async (body) => {
    setBusy(true);
    const ok = await g.saveBook(kind, id, body);
    setBusy(false);
    if (ok) {
      toast(body ? '고친 글을 저장했어요.' : '처음 글로 되돌렸어요.');
      onClose();
    }
  };
  return html`<${Modal} title=${`${kind === 'work' ? '문제집 문제' : '개념 정리'} 고치기: ${title}`} wide onClose=${onClose}
    footer=${html`${has && html`<${Btn} kind="ghost" icon="undo" disabled=${busy} onClick=${async () => { if (await confirmBox({ title: '처음 글로 되돌릴까요?', body: '고친 글은 지워지고 처음에 들어 있던 글이 다시 나와요.', ok: '되돌리기' })) save(''); }}>처음 글로</${Btn}>`}
      <span class="gr-sp"></span><${Btn} onClick=${onClose}>그만</${Btn}><${Btn} kind="primary" icon="check" busy=${busy} disabled=${!n} onClick=${() => save(v)}>저장</${Btn}>`}>
    <p class="hint" style="margin-top:0">${kind === 'work'
      ? '유형마다 "## 유형 | 발문" 한 줄을 쓰고, 그 아래에 "문제 => 정답"을 한 줄에 하나씩 써요. 줄을 지우면 그 문제가 빠지고, 줄을 더하면 문제가 늘어요.'
      : '소제목은 [한 줄 정리]처럼 대괄호로 쓰고, 그 아래에 내용을 한 줄에 하나씩 써요. X 로 시작하는 줄은 틀린 문장으로 빨갛게 보여요.'}</p>
    <textarea class="gr-bookta" rows="20" value=${v} onInput=${(e) => setV(e.target.value)} spellcheck="false"></textarea>
    <div class="faint" style="margin-top:6px">${kind === 'work' ? `지금 ${n}문제` : `지금 소제목 ${n}개`}. 저장하면 개념책, 문제집 인쇄와 강의 자료에 바로 반영돼요.</div>
  </${Modal}>`;
}

// 개념 정리 (필기 자료): 강의를 본 뒤 공책에 옮겨 적는 내용. 인쇄하면 이 부분만 나와요
function NoteView({ g, c, note }) {
  const [edit, setEdit] = useState(false);
  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return toast('새 창을 열 수 없어요. 팝업을 허용해 주세요.', 'err');
    const esc = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(c.label)} 개념 정리</title><style>body{font-family:Pretendard,'Malgun Gothic',sans-serif;margin:28px;color:#111}h1{font-size:22px;border-bottom:2px solid #1e3a2f;padding-bottom:8px}h2{font-size:15px;margin:18px 0 6px;color:#1e3a2f}li{font-size:14px;line-height:1.8}ul{margin:0;padding-left:20px}</style><h1>${esc(c.label)} 개념 정리</h1>${note.map(([h, ls]) => `<h2>${esc(h)}</h2><ul>${ls.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('')}`);
    w.document.close();
    w.focus();
    w.print();
  };
  return html`<div class="gr-note">
    <div class="gr-txtbar"><${Btn} size="sm" kind="secondary" icon="pencil" onClick=${() => setEdit(true)}>${note.length ? '고치기' : '개념 정리 쓰기'}</${Btn}>${note.length > 0 && html`<${Btn} size="sm" kind="secondary" icon="printer" onClick=${print}>필기 자료 인쇄</${Btn}>`}<span class="faint">${note.length ? '강의를 만들 때 이 글이 문법 자료로 들어가요.' : '아직 개념 정리가 없어요. 직접 쓰시면 개념책과 강의 자료에 들어가요.'}</span></div>
    ${edit && html`<${BookEdit} g=${g} kind="note" id=${c.id} title=${c.label} onClose=${() => setEdit(false)} />`}
    ${note.map(([h, ls]) => html`<section><h4>${h}</h4><ul>${ls.map((l) => html`<li class=${/^X /.test(l) ? 'bad' : ''}>${l}</li>`)}</ul></section>`)}
  </div>`;
}

// ------------------------------------------------------------ 개념 카드로 개념 강의 (11/10)
// 고른 개념 카드의 글(자료실 카드 글자 400자)과 함께 짚을 개념으로 새 강의(문법 개념 강의 gr_concept)의 문법 자료를 채워요.
// 강의 만들기 화면(teacher.js Composer)은 따로 불러오는 코드라 sessionStorage 로 넘겨요. 출처 이름(책 이름)은 넣지 않아요
// 책 쪽수 안내(정답 및 해설 p.25)는 강의에 필요 없어서 빼요
const tidyCard = (t) => String(t || '').replace(/정답\s*및\s*해설\s*p\.?\s*\d+/g, ' ').replace(/(?:\s*,){2,}/g, ',').replace(/\s+/g, ' ').trim();
function ConceptLecture({ g, c, gr, cards, rels, onClose }) {
  const { M } = g;
  // 이 개념만 다룬 카드가 먼저, 다룬 개념이 적은 카드 차례
  const list = cards.slice().sort((a, b) => a.cs.length - b.cs.length || String(a.id).localeCompare(String(b.id)));
  const note = noteTextOf(c.id);
  const [sel, setSel] = useState(() => list.slice(0, note ? 1 : 3).map((k) => k.id));
  const flip = (kid) => setSel((x) => (x.includes(kid) ? x.filter((y) => y !== kid) : [...x, kid].slice(-6)));
  const with2 = rels
    .map((r) => {
      const other = M.C.get(r.from === c.id ? r.to : r.from);
      return other && ['compare', 'prerequisite', 'conversion'].includes(r.kind) ? `${other.label}(${(r.from === c.id ? REL_OUT : REL_IN)[r.kind]}${r.reason ? `: ${r.reason}` : ''})` : null;
    })
    .filter(Boolean)
    .slice(0, 4);
  const start = () => {
    const pick = list.filter((k) => sel.includes(k.id));
    if (!pick.length && !note) return toast('개념 카드를 하나 이상 골라 주세요.', 'err');
    const passage = [
      `문법: ${c.label}`,
      with2.length ? `함께 짚을 개념: ${with2.join(', ')}` : '',
      note ? `\n[개념 정리]\n${note}` : '',
      ...pick.map((k, i) => `\n[개념 카드 ${i + 1}] ${k.title}\n${tidyCard(k.text)}`),
    ].filter(Boolean).join('\n');
    try {
      sessionStorage.setItem('ivy-composer-preset', JSON.stringify({
        kind: 'gr_concept',
        gr_cid: c.id,
        shelf: 'grammar',
        title: c.label,
        source: `아이비 그래머 ${gr.label}`,
        passage,
        note: `아이비 그래머 '${c.label}' 개념 카드 ${pick.length}장의 글로 문법 자료를 채웠어요. 기계로 읽은 글이라 줄이 섞여 있어도 AI가 알아봐요. 넣고 싶은 예문이나 설명이 있으면 더 적어 주세요.`,
      }));
    } catch {
      return toast('이 브라우저에서는 넘겨줄 수 없어요. 새 강의에서 직접 붙여 넣어 주세요.', 'err');
    }
    onClose();
    go('/new');
  };
  return html`<${Modal} title=${`개념 강의 만들기: ${c.label}`} onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>그만두기</${Btn}><${Btn} kind="primary" icon="arrowRight" disabled=${!sel.length && !note} onClick=${start}>새 강의 화면으로</${Btn}>`}>
    <p class="hint" style="margin-top:0">고른 개념 카드의 글로 새 강의의 문법 자료를 채워요. 새 강의 화면에서 확인하고 '만들기'를 누르면 학원 PC 엔진이 형태, 쓰임, 예문 판서, 헷갈리는 점, 시험 포인트로 개념 강의를 만들어요.</p>
    <div class="field"><label>개념 카드 (6장까지)</label><div class="lec-pick"><div class="lp-list lp-short gr-lcards">${list.map((k) => html`<label class=${`lp-row ${sel.includes(k.id) ? 'on' : ''}`}><input type="checkbox" checked=${sel.includes(k.id)} onChange=${() => flip(k.id)} />
      <span class="gr-lthumb"><${GImg} h=${k.img} w=${k.w} ht=${k.h} /></span>
      <span class="lp-tx"><span class="lp-t">${k.title}</span><span class="lp-src">${k.cs.length === 1 ? '이 개념만 다뤄요' : `개념 ${k.cs.length}개를 함께 다뤄요`}</span></span></label>`)}</div></div></div>
    ${with2.length > 0 && html`<div class="field"><label>함께 짚을 개념</label><div class="faint" style="font-size:13.5px">${with2.join(', ')}</div></div>`}
  </${Modal}>`;
}

// ------------------------------------------------------------ 문제 고르기
function useQText(info, want) {
  const [qt, setQt] = useState(null);
  useEffect(() => {
    if (!want || qt || !info.state) return;
    loadData('qt', info.state.files.qt.h).then(setQt).catch(toastErr);
  }, [want]);
  return qt;
}
function useSol(info, want) {
  const [sol, setSol] = useState(null);
  useEffect(() => {
    if (!want || sol || !info.state) return;
    loadData('sol', info.state.files.sol.h).then(setSol).catch(toastErr);
  }, [want]);
  return sol;
}

function select(M, cur, scope, f, qt) {
  const base = scope.concepts ? lessonPool(M, scope.concepts) : scope.concept ? M.byConcept.get(scope.concept) || [] : scope.group ? M.qs.filter((q) => q.cs.some((c) => M.groupOf.get(c) === scope.group)) : M.qs;
  const needle = (f.q || '').trim().toLowerCase();
  return base.filter((q) => {
    if (isDel(cur, q) !== !!f.del) return false;
    if (f.fav && !isFav(cur, q)) return false;
    if (f.stage && q.stage !== f.stage) return false;
    if (f.form && !q.fs.includes(f.form)) return false;
    if (f.src === '*' ? false : f.src ? q.src !== f.src : f.own && !FIRST.has(q.src)) return false;
    if (!f.mixed && q.basis === 'mixed_unit_scope') return false;
    if (scope.concept && !f.mixed && !M.pure(scope.concept, q.cs)) return false;
    if (scope.concepts && !f.mixed && !lessonPure(M, scope.concepts, q.cs)) return false;
    if (needle) {
      const t = `${q.id} ${q.pnum} ${(qt && qt[q.id]) || ''} ${q.cs.map((c) => (M.C.get(c) || {}).label || '').join(' ')}`.toLowerCase();
      if (!t.includes(needle)) return false;
    }
    return true;
  });
}

// 강 하나(개념 여러 개)의 문제: 개념마다의 문제를 겹치지 않게 모아요. 강에 없는 같은 묶음 개념이 섞인 문제는 '섞인 문제도'를 켜야 보여요
const poolMemo = new Map();
function lessonPool(M, cs) {
  const k = cs.join(',');
  const hit = poolMemo.get(k);
  if (hit && hit.M === M) return hit.v;
  const seen = new Set();
  const v = [];
  for (const c of cs) for (const q of M.byConcept.get(c) || []) if (!seen.has(q.id)) { seen.add(q.id); v.push(q); }
  poolMemo.set(k, { M, v });
  return v;
}
function lessonPure(M, cs, qcs) {
  const set = new Set(cs);
  const gs = new Set(cs.map((c) => (M.C.get(c) || {}).group_id).filter(Boolean));
  return qcs.every((x) => set.has(x) || !M.C.get(x) || !gs.has(M.C.get(x).group_id));
}
// 강의 문제 수: 1차(직접 만든 문제), 2차(자료실 재편성), 모두. 지운 문제와 단원 종합 문제는 빼요
const countMemo = { M: null, cur: null, m: new Map() };
function lessonCounts(M, cur, l) {
  if (countMemo.M !== M || countMemo.cur !== cur) Object.assign(countMemo, { M, cur, m: new Map() });
  const hit = countMemo.m.get(l.id);
  if (hit) return hit;
  let a = 0;
  let b = 0;
  for (const q of lessonPool(M, l.cs)) {
    if (isDel(cur, q) || q.basis === 'mixed_unit_scope' || !lessonPure(M, l.cs, q.cs)) continue;
    if (FIRST.has(q.src)) a++;
    else b++;
  }
  const v = { a, b, n: a + b };
  countMemo.m.set(l.id, v);
  return v;
}

function QList({ g, scope }) {
  const { M, cur, info, src } = g;
  const [f, setF] = useState({ stage: '', form: '', src: '', mixed: false, fav: false, del: false, q: '', own: true });
  const [shown, setShown] = useState(PAGE);
  const [showSol, setShowSol] = useState(false);
  const [detail, setDetail] = useState(null);
  const [pickN, setPickN] = useState(20);
  // 11/28: 처음 쓰는 분이 헷갈리지 않게 자주 쓰는 것(난이도, 형태, 2차 문제, 정답 보기)만 보이고 나머지는 '더 보기'에 둬요
  const [more, setMore] = useState(false);
  // 골라서 지우기 (11/11): null 이면 평소, Set 이면 고르는 중
  const [sel, setSel] = useState(null);
  const bulk = async () => {
    const ids = [...sel];
    if (!ids.length) return;
    if (!f.del && !(await confirmBox({ title: `고른 ${ids.length}문제를 지울까요?`, body: '목록과 새 문제지에서 빠져요. 지운 문제에서 언제든 되살릴 수 있어요.', ok: '지우기', danger: true }))) return;
    if (await g.mark(ids, f.del ? 'restore' : 'del')) {
      toast(f.del ? `${ids.length}문제를 되살렸어요.` : `${ids.length}문제를 지웠어요.`);
      setSel(null);
    }
  };
  const qt = useQText(info, !!f.q);
  const sol = useSol(info, showSol || !!detail);
  const c = useCart();
  const set = (k, v) => {
    setF((o) => ({ ...o, [k]: v }));
    setShown(PAGE);
  };
  const base = select(M, cur, scope, { ...f, stage: '', form: '', src: '*', q: '' }, null);
  // 1차(아이비 그래머 직접 만든 문제)가 기본. 1차가 없는 개념만 2차(자료실 재편성)를 바로 보여 줘요
  const hasOwn = base.some((q) => FIRST.has(q.src));
  const two = base.some((q) => !FIRST.has(q.src));
  const list = select(M, cur, scope, { ...f, own: f.own && hasOwn }, qt).sort(byStage);
  const opts = (key) => {
    const n = new Map();
    const pool = key !== 'src' && f.own && hasOwn && !f.src ? base.filter((q) => FIRST.has(q.src)) : base;
    for (const q of pool) for (const v of key === 'fs' ? q.fs : [q[key]]) n.set(v, (n.get(v) || 0) + 1);
    return [...n.entries()].sort(key === 'stage' ? (a, b) => stageRank(a[0]) - stageRank(b[0]) : (a, b) => b[1] - a[1]);
  };
  const inCart = new Set(c.ids);
  const visible = list.slice(0, shown);
  const left = list.filter((q) => !inCart.has(q.id));
  const addAll = () => {
    const n = addToCart(left.slice(0, 100).map((q) => q.id));
    if (n) toast(`${n}문항을 담았어요.`);
  };
  // 학습 순서로 담기 (11/28 원장님 '학습이 될 만한 구성으로'): 개념 확인 → 기본 연습 → 서술형 → 내신 실전 차례로,
  // 단계마다 정한 몫(20문항이면 4, 7, 5, 4)을 그 단계 안에서 고르게 골라요. 모자란 단계 몫은 다음 단계로 넘겨요
  const PLAN = [['step1', 0.2], ['step2', 0.35], ['step3', 0.25], ['advanced', 0.2]];
  const addPlan = () => {
    if (!left.length) return toast('담을 문제가 남지 않았어요.', 'err');
    const n = Math.min(pickN, left.length);
    const by = new Map(PLAN.map(([k]) => [k, []]));
    const etc = [];
    for (const q of left) (by.get(q.stage) || etc).push(q);
    if (etc.length) by.get('step2').push(...etc);
    const ids = [];
    let carry = 0;
    PLAN.forEach(([k, r], i) => {
      const pool = by.get(k);
      const want = i === PLAN.length - 1 ? n - ids.length : Math.round(n * r) + carry;
      const take = Math.min(want, pool.length);
      carry = want - take;
      for (let j = 0; j < take; j++) ids.push(pool[Math.floor((j * pool.length) / take)].id);
    });
    // 뒤 단계가 모자라 남은 몫은 앞 단계에서 더 채워요
    if (ids.length < n) {
      const got = new Set(ids);
      for (const q of left) if (ids.length < n && !got.has(q.id)) ids.push(q.id);
    }
    const k = addToCart(ids);
    if (k) toast(`${k}문항을 개념 확인부터 내신 실전까지 학습 순서로 담았어요.`);
  };
  const stages = opts('stage');
  return html`<div class="gr-ql">
    <div class="gr-filters">
      ${stages.length > 1 && html`<div class="gr-seg" role="group" aria-label="난이도">
        <button type="button" class=${!f.stage ? 'on' : ''} aria-pressed=${!f.stage} onClick=${() => set('stage', '')}>모든 단계</button>
        ${stages.map(([v, n]) => html`<button type="button" class=${f.stage === v ? 'on' : ''} aria-pressed=${f.stage === v} onClick=${() => set('stage', f.stage === v ? '' : v)}>${STAGES[v] || v}<small class="num">${n}</small></button>`)}
      </div>`}
      <select class="input sm" value=${f.form} onChange=${(e) => set('form', e.target.value)} aria-label="문제 형태">
        <option value="">모든 형태</option>${opts('fs').map(([v, n]) => html`<option value=${v}>${FORMATS[v] || v} (${n})</option>`)}
      </select>
      ${hasOwn && two && html`<label class="gr-tog" title="옛 자료실 문제를 아이비 그래머와 같은 모양의 글자 문제로 새로 쓴 추가 문제도 함께 보여요 (아이비 그래머와 겹치는 문제는 빼요)"><input type="checkbox" checked=${f.src === '*'} onChange=${(e) => set('src', e.target.checked ? '*' : '')} />추가 문제도</label>`}
      <label class="gr-tog"><input type="checkbox" checked=${showSol} onChange=${(e) => { setShowSol(e.target.checked); if (e.target.checked) g.needKeys(); }} />정답과 해설</label>
      <button type="button" class=${`btn ghost sm gr-morebtn ${more ? 'on' : ''}`} aria-expanded=${more} onClick=${() => setMore(!more)}><${Icon} name=${more ? 'chevronUp' : 'chevronDown'} size="sm" />더 보기</button>
    </div>
    ${more && html`<div class="gr-filters gr-more2">
      <div class="search-in gr-qsearch"><${Icon} name="search" size="sm" /><input class="input sm" value=${f.q} onInput=${(e) => set('q', e.target.value)} placeholder="영어 문장으로 찾기" aria-label="문제 찾기" /></div>
      <select class="input sm" value=${f.src} onChange=${(e) => set('src', e.target.value)} aria-label="자료">
        <option value="">${hasOwn ? '아이비 그래머 문제 (기본)' : '모든 자료'}</option>${hasOwn ? html`<option value="*">아이비 그래머와 추가 문제 모두</option>` : null}${opts('src').map(([v, n]) => html`<option value=${v}>${srcName(M, src, v)}만 (${n})</option>`)}
      </select>
      <label class="gr-tog" title=${scope.concept ? '이 개념과 같은 묶음의 다른 개념이 함께 나오는 문제도 보여요' : '다른 개념이 함께 나오는 문제, 단원 전체로 분류된 문제도 보여요'}><input type="checkbox" checked=${f.mixed} onChange=${(e) => set('mixed', e.target.checked)} />섞인 문제도</label>
      <label class="gr-tog"><input type="checkbox" checked=${f.fav} onChange=${(e) => set('fav', e.target.checked)} /><${Icon} name="star" size="sm" />좋은 문제만</label>
      <label class="gr-tog"><input type="checkbox" checked=${f.del} onChange=${(e) => set('del', e.target.checked)} /><${Icon} name="trash" size="sm" />지운 문제</label>
      ${list.length > 0 && (sel
        ? html`<${Btn} size="sm" kind="primary" icon=${f.del ? 'undo' : 'trash'} disabled=${!sel.size} onClick=${bulk}>${f.del ? `고른 ${sel.size}개 되살리기` : `고른 ${sel.size}개 지우기`}</${Btn}><${Btn} size="sm" kind="ghost" onClick=${() => setSel(null)}>그만</${Btn}>`
        : html`<${Btn} size="sm" kind="ghost" icon="checkCircle" onClick=${() => setSel(new Set())} title="이상한 문제를 여러 개 골라 한꺼번에 지워요">${f.del ? '골라서 되살리기' : '이상한 문제 골라서 지우기'}</${Btn}>`)}
    </div>`}
    <div class="gr-qbar">
      <b class="num">${list.length.toLocaleString()}</b><span>문항${f.q && !qt ? ' (영어 문장을 받는 중)' : ''}${inCart.size ? `, 그 가운데 ${(list.length - left.length).toLocaleString()}개 담음` : ''}</span>
      <span class="gr-sp"></span>
      ${!f.del && !sel && list.length > 0 && html`
        <div class="gr-pick"><select class="input sm" value=${pickN} onChange=${(e) => setPickN(Number(e.target.value))} aria-label="담을 문항 수">${[10, 15, 20, 25, 30, 40].map((n) => html`<option value=${n}>${n}문항</option>`)}</select>
          <${Btn} size="sm" kind="primary" icon="sparkles" onClick=${addPlan} title="개념 확인 → 기본 연습 → 서술형 → 내신 실전 차례로, 단계마다 고르게 골라 담아요">학습 순서로 담기</${Btn}></div>
        <${Btn} size="sm" icon="plus" onClick=${addAll} title="보이는 차례대로 100문항까지 담아요">모두 담기</${Btn}>`}
    </div>
    ${sel && html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>${f.del ? '되살릴' : '지울'} 문제를 눌러 골라요. 지운 문제는 목록과 새 문제지, 숙제에서 빠져요.</span></div>`}
    ${!list.length ? html`<div class="panel"><${Empty} icon="search" title=${f.del ? '지운 문제가 없어요' : '맞는 문제가 없어요'}>${f.del ? '' : hasOwn && two && f.src !== '*' ? '단계나 형태를 바꾸거나 추가 문제도를 켜 보세요.' : '단계나 형태를 바꿔 보세요.'}</${Empty}></div>`
      : html`<div class="gr-qgrid">${visible.map((q) => html`<${QCard} key=${q.id} g=${g} q=${q} on=${inCart.has(q.id)} sol=${showSol ? sol : null} picked=${sel ? sel.has(q.id) : null}
        onOpen=${() => (sel ? setSel((x) => { const n = new Set(x); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n; }) : setDetail(q))} />`)}</div>`}
    ${list.length > shown && html`<div class="gr-more"><${Btn} onClick=${() => setShown(shown + PAGE * 2)}>더 보기 (남은 ${(list.length - shown).toLocaleString()}문항)</${Btn}></div>`}
    ${detail && html`<${QDetail} g=${g} q=${detail} sol=${sol} onClose=${() => setDetail(null)} />`}
  </div>`;
}

function QCard({ g, q, on, sol, onOpen, picked = null }) {
  const { cur, mark } = g;
  const fav = isFav(cur, q);
  const del = isDel(cur, q);
  return html`<article class=${`gr-q ${on ? 'in' : ''} ${del ? 'del' : ''} ${q.w >= 900 ? 'wide' : ''} ${picked ? 'picked' : ''}`}>
    ${picked !== null && html`<span class=${`gr-pickbox ${picked ? 'on' : ''}`} aria-hidden="true">${picked && html`<${Icon} name="check" size="sm" />`}</span>`}
    <button type="button" class="gr-qimg" onClick=${onOpen} aria-label=${`문항 크게 보기 (원래 번호 ${q.pnum || '없음'})`}><${QPic} g=${g} q=${q} /></button>
    ${q.inst && html`<div class="gr-inst">${uline(q.inst)}</div>`}
    <div class="gr-qf"><div class="gr-qchips">
      ${FIRST.has(q.src) || q.src === 'IV2' ? null : html`<span class="chip" title="원래 번호">${q.pnum ? `${q.pnum}번` : '번호 없음'}</span>`}
      <span class="chip sky">${STAGES[q.stage] || q.stage}</span>
      ${q.fs.slice(0, 2).map((x) => html`<span class="chip">${FORMATS[x] || x}</span>`)}
      ${q.flags & 2 ? html`<span class="chip amber" title="여러 문제가 한 그림에 묶여 있을 수 있어요">묶음</span>` : null}
      ${g.txt && g.txt.has(q.id) && !FIRST.has(q.src) && q.src !== 'IV2' ? html`<span class="chip ivy" title="선생님이 글자로 고쳐 쓴 문제예요">고쳐 씀</span>` : null}
      </div><div class="gr-qact">
      <button type="button" class=${`btn ghost icon sm gr-fav ${fav ? 'on' : ''}`} title=${fav ? '좋은 문제 표시 빼기' : '좋은 문제로 표시'} aria-pressed=${fav} onClick=${() => mark([q.id], fav ? 'unfav' : 'fav')}><${Icon} name="star" /></button>
      ${del ? html`<button type="button" class="btn secondary sm" onClick=${() => mark([q.id], 'restore')}><${Icon} name="undo" />되살리기</button>`
        : html`<button type="button" class=${`btn sm ${on ? 'primary' : 'secondary'}`} aria-pressed=${on} onClick=${() => toggleCart(q.id)}><${Icon} name=${on ? 'check' : 'plus'} />${on ? '담았어요' : '담기'}</button>`}
    </div></div>
    ${sol && g.keys && html`<div class="gr-qkey"><${KeyView} e=${effKey(g.keys, q.id)} small /></div>`}
    ${sol && html`<${SolView} s=${sol[q.id]} q=${q} small />`}
  </article>`;
}

function SolView({ s, q, small }) {
  if (!s) return html`<div class="gr-sol none">해설 자료가 없어요.</div>`;
  const [st, h, w, ht, text, pre] = s;
  if (st === 'none') return html`<div class="gr-sol none"><b>원본 정답 미확인</b><span>원본에서 정답을 찾지 못했어요. 직접 확인이 필요해요.</span>${pre && pre.length ? html`<span class="gr-pre">문제에 적혀 있던 답: ${pre.join(', ')}</span>` : null}</div>`;
  return html`<div class=${`gr-sol ${st}`}>
    <b>${st === 'unit' ? '같은 단원 해설 참고' : '원본 해설'}</b>
    ${st === 'unit' && html`<span>정답 대신 같은 단원의 해설 쪽이에요. 원래 번호 ${q.pnum || ''}번을 찾아 보세요.</span>`}
    ${h ? html`<div class=${`gr-solimg ${small ? 'small' : ''}`}><${GImg} h=${h} cls="t" w=${w} ht=${ht} /></div>` : text ? html`<p class="gr-soltext">${text}</p>` : null}
  </div>`;
}

// 이상한 문제를 글자로 고쳐 쓰기: 그림이 잘렸거나 다른 것이 섞였을 때 선생님이 직접 쳐서 바꿔요
function TxtBox({ g, q }) {
  const saved = (g.txt && g.txt.get(q.id)) || '';
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setV(saved);
    setOpen(false);
  }, [q.id]);
  const save = async (body) => {
    setBusy(true);
    const ok = await g.saveTxt(q.id, body);
    setBusy(false);
    if (!ok) return;
    setOpen(false);
    if (!body.trim()) setV('');
    toast(body.trim() ? '고쳐 쓴 글로 바꿨어요.' : '원래 그림으로 되돌렸어요.');
  };
  if (!open)
    return html`<div class="gr-txtbar">
      <${Btn} size="sm" kind="secondary" icon="pencil" onClick=${() => setOpen(true)}>${saved ? '고쳐 쓴 글 다시 고치기' : '글자로 고쳐 쓰기'}</${Btn}>
      ${saved && html`<${Btn} size="sm" kind="ghost" icon="undo" disabled=${busy} onClick=${() => save('')}>원래 그림으로</${Btn}>`}
      <span class="faint">${saved ? '지금은 고쳐 쓴 글이 보여요. 원본 그림은 그대로 있어요.' : '그림이 잘렸거나 이상하면 문제를 직접 쳐서 바꿀 수 있어요.'}</span>
    </div>`;
  return html`<div class="gr-txtedit">
    ${saved && html`<div class="gr-dimg small"><${GImg} h=${q.img} w=${q.w} ht=${q.h} eager /></div>`}
    <${Field} label="문제를 글자로 써 주세요" hint="줄을 바꾸면 그대로 보여요. 저장하면 목록, 인쇄, 새로 내는 숙제에 그림 대신 이 글이 나와요. 정답은 아래에서 따로 고쳐요.">
      <textarea rows="7" value=${v} maxlength="3000" onInput=${(e) => setV(e.target.value)} placeholder=${'보기: 다음 빈칸에 알맞은 be동사를 쓰시오.\n(1) I ___ a student.\n(2) They ___ my friends.'}></textarea>
    </${Field}>
    <div class="gr-txtbar">
      <${Btn} size="sm" kind="primary" icon="check" disabled=${busy || !v.trim()} onClick=${() => save(v)}>저장</${Btn}>
      <${Btn} size="sm" kind="ghost" onClick=${() => { setV(saved); setOpen(false); }}>그만</${Btn}>
    </div>
  </div>`;
}

function QDetail({ g, q, sol: sol0, onClose }) {
  const { M, cur, mark, src } = g;
  const sol1 = useSol(g.info, !sol0);
  const sol = sol0 || sol1;
  const c = useCart();
  const on = c.ids.includes(q.id);
  const fav = isFav(cur, q);
  const del = isDel(cur, q);
  const unit = M.units.get(q.unit);
  const types = q.ts.map((t) => M.types.get(t) || M.lessons.get(t)).filter(Boolean);
  return html`<${Modal} title=${`문항 ${q.pnum ? `(원래 ${q.pnum}번)` : ''}${REBUILT.has(q.id) ? ' · 재구성 문항(원본 대조 전, 자동 선택에서 빠짐)' : ''}`} wide onClose=${onClose}
    footer=${html`
      <button type="button" class=${`btn ghost gr-fav ${fav ? 'on' : ''}`} onClick=${() => mark([q.id], fav ? 'unfav' : 'fav')}><${Icon} name="star" />${fav ? '좋은 문제' : '좋은 문제로 표시'}</button>
      ${del ? html`<${Btn} icon="undo" onClick=${() => mark([q.id], 'restore')}>되살리기</${Btn}>`
        : html`<${Btn} kind="ghost" icon="trash" onClick=${async () => { if (await confirmBox({ title: '이 문제를 지울까요?', body: '목록과 새 문제지에서 빠져요. 원본 자료는 그대로 있고, 지운 문제에서 언제든 되살릴 수 있어요.', ok: '지우기', danger: true })) { (await mark([q.id], 'del')) && onClose(); } }}>지우기</${Btn}>`}
      <span class="gr-sp"></span>
      ${!del && html`<${Btn} kind=${on ? 'secondary' : 'primary'} icon=${on ? 'check' : 'plus'} onClick=${() => toggleCart(q.id)}>${on ? '담았어요' : '담기'}</${Btn}>`}`}>
    <div class="gr-detail">
      <div class="gr-dimg"><${QPic} g=${g} q=${q} eager /></div>
      ${q.inst && html`<div class="gr-inst">${uline(q.inst)}</div>`}
      <${TxtBox} g=${g} q=${q} />
      <dl class="gr-meta">
        <dt>개념</dt><dd>${q.cs.map((x) => M.C.get(x)).filter(Boolean).map((x) => html`<a class="gr-chip" href=${`#/grammar/c/${x.id}`} onClick=${onClose}>${x.label}</a>`)}</dd>
        <dt>단계와 형태</dt><dd>${STAGES[q.stage] || q.stage}${q.fs.length ? `, ${q.fs.map((x) => FORMATS[x] || x).join(', ')}` : ''}</dd>
        <dt>자료</dt><dd>${srcName(M, src, q.src)}, ${q.page}쪽${q.pnum ? `, ${q.pnum}번` : ''}${unit ? `, ${unit.title}` : ''}</dd>
        ${types.length > 0 && html`<dt>유형</dt><dd>${types.map((t) => t.title).join(', ')}</dd>`}
        ${q.basis === 'mixed_unit_scope' && html`<dt>분류</dt><dd>단원 전체로 분류된 문제예요 (여러 세부 개념이 섞여 있을 수 있어요)</dd>`}
        ${q.flags & 1 ? html`<dt>찾기 글자</dt><dd class="faint">글자 읽기를 아직 확인하지 않았어요. 그림이 원본이에요.</dd>` : null}
      </dl>
      <div class="gr-dsol"><h4>정답 (선생님만 봐요)</h4><${KeyBox} g=${g} q=${q} /></div>
      <div class="gr-dsol"><h4>원본 해설</h4>${sol ? html`<${SolView} s=${sol[q.id]} q=${q} />` : html`<${Skel} h=${60} />`}</div>
    </div>
  </${Modal}>`;
}

// ------------------------------------------------------------ 개념 카드
function CardList({ g, cards, concept }) {
  const { M, src } = g;
  const [open, setOpen] = useState(null);
  if (!cards.length) return html`<div class="panel"><${Empty} icon="book" title="이 개념만 다룬 개념 카드가 없어요">위 개념이나 세부 개념에서 찾아보세요.</${Empty}></div>`;
  return html`<div class="gr-cards">${cards.map((k) => html`<button type="button" class="gr-card" onClick=${() => setOpen(k)}>
      <div class="gr-cimg"><${GImg} h=${k.img} w=${k.w} ht=${k.h} /></div>
      <div class="gr-ct"><b>${k.title}</b><span>${srcName(M, src, k.src)}, ${k.page}쪽</span></div>
    </button>`)}
    ${open && html`<${Modal} title=${open.title} wide onClose=${() => setOpen(null)}><div class="gr-detail"><div class="gr-dimg"><${GImg} h=${open.img} w=${open.w} ht=${open.h} eager /></div>
      <p class="faint" style="font-size:13px">${srcName(M, src, open.src)}, ${open.page}쪽. ${concept.label} 개념 정리를 인쇄할 때 이 카드가 들어가요.</p></div></${Modal}>`}
  </div>`;
}

// ------------------------------------------------------------ 담은 문제 막대와 문제지 만들기
// 담은 문제를 숙제로 내기: 문제지를 만들어 과제 내기 창을 열어요. 담은 문제가 모두 한 강이고 그 강의 강의가 완성됐으면 강의도 함께 골라 둬요
async function sendCart(g) {
  const { M } = g;
  const qids = cart.ids.filter((id) => canPickGrammarQuestion(id) && M.byId.has(id));
  if (!qids.length) throw new Error('담은 문제가 없어요.');
  const ls = [];
  for (const id of qids) {
    const l = M.byId.get(id).cs.map(lessonOfConcept).find(Boolean);
    if (l && !ls.includes(l)) ls.push(l);
  }
  const lecs = lecsMemo || (await api('/api/admin/gr/lecs').then((d) => (lecsMemo = d.lecs || [])).catch(() => []));
  const lec = ls.length === 1 ? lecs.find((x) => x.cid === ls[0].id && x.status === 'done') : null;
  const title = (cart.title || (ls.length ? (ls.length > 1 ? `${lessonName(ls[0])} 외 ${ls.length - 1}개 강 문제` : `${lessonName(ls[0])} 문제`) : '문법 문제')).slice(0, 80);
  const r = await api('/api/admin/gr/sets', { method: 'POST', body: { title, qids, opts: { minutes: 0, note: '' } } });
  setCart({ ids: [], title: '', edit: null, opts: null });
  const t = await import('../teacher.js');
  t.openAssign({ ...(lec ? { lectureId: lec.id } : {}), kind: 'gr', grSetIds: [r.id] });
  return { title, lec };
}

function CartDock({ g }) {
  const c = useCart();
  const [make, setMake] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!c.ids.length && !make) return null;
  const send = async () => {
    setBusy(true);
    try {
      const r = await sendCart(g);
      toast(`'${r.title}' 문제지를 만들었어요. 낼 반을 골라 주세요.${r.lec ? ' 이 강의 강의도 함께 골라 뒀어요.' : ''}`);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  // 문제지 만들기 창은 막대 밖에 둬요 (막대의 transform 안에 있으면 창이 막대 크기로 갇혀요)
  return html`${c.ids.length > 0 && html`<div class="gr-dock" role="region" aria-label="담은 문제">
    <div class="gr-dock-in">
      <span class="gr-dock-n"><b class="num">${c.ids.length}</b>문항 담음${c.edit ? ` (${c.title || '문제지'} 고치는 중)` : ''}</span>
      <span class="gr-sp"></span>
      <button type="button" class="btn ghost sm chalk-ghost" onClick=${async () => { if (await confirmBox({ title: '담은 문제를 모두 뺄까요?', body: '만든 문제지는 그대로 있어요.', ok: '모두 빼기' })) setCart({ ids: [], title: '', edit: null, opts: null }); }}>비우기</button>
      <button type="button" class="btn ghost sm chalk-ghost" onClick=${() => setMake(true)} title="차례를 정하고 문제지, 시험지, 정답지로 인쇄해요"><${Icon} name="printer" size="sm" />문제지로 인쇄</button>
      ${!c.edit && html`<button type="button" class="btn chalk sm" disabled=${busy} onClick=${send} title="문제지를 만들어 반에 숙제로 내요. 학생 앱에서 풀면 바로 채점돼요"><${Icon} name="send" size="sm" />${busy ? '만드는 중' : '숙제로 내기'}</button>`}
    </div>
  </div>`}${make && html`<${MakeSet} g=${g} onClose=${() => setMake(false)} />`}`;
}

function MakeSet({ g, onClose }) {
  const { M } = g;
  const c = useCart();
  // 기본 제목: 담은 문제가 한 강이면 '1권 2강 명사와 관사 문제', 여러 강이면 첫 강 이름 외 몇 강
  const autoTitle = (() => {
    const ls = [];
    for (const id of c.ids) {
      const q = M.byId.get(id);
      const l = q && q.cs.map(lessonOfConcept).find(Boolean);
      if (l && !ls.includes(l)) ls.push(l);
    }
    if (ls.length) return ls.length > 1 ? `${lessonName(ls[0])} 외 ${ls.length - 1}개 강 문제` : `${lessonName(ls[0])} 문제`;
    const q = M.byId.get(c.ids[0]);
    const k = q && q.cs.map((x) => M.C.get(x)).find(Boolean);
    return `${k ? k.label : '문법'} 문제`;
  })();
  const [title, setTitle] = useState(c.title || autoTitle);
  const [minutes, setMinutes] = useState((c.opts && c.opts.minutes) || 30);
  const [note, setNote] = useState((c.opts && c.opts.note) || '');
  const [busy, setBusy] = useState(false);
  const items = c.ids.map((id) => M.byId.get(id)).filter(Boolean);
  const lost = c.ids.length - items.length;
  const move = (i, d) => {
    const ids = c.ids.slice();
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setCart({ ids });
  };
  const shuffle = () => {
    const ids = c.ids.slice();
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setCart({ ids });
  };
  const byConcept = () => {
    const rank = new Map(M.cat.concepts.map((x, i) => [x.id, i]));
    const key = (q) => Math.min(...q.cs.map((x) => rank.get(x) ?? 9999), 9999);
    setCart({ ids: items.slice().sort((a, b) => key(a) - key(b) || a.i - b.i).map((q) => q.id) });
  };
  // 학교 시험 순서: 객관식(5지)이 앞, 서답형이 뒤. 같은 쪽 안에서는 개념 차례 (천일문그래머 CHAPTER TEST, 바푸문 STEP 3 짜임)
  const byExam = () => {
    const rank = new Map(M.cat.concepts.map((x, i) => [x.id, i]));
    const key = (q) => Math.min(...q.cs.map((x) => rank.get(x) ?? 9999), 9999);
    const mc = (q) => (q.fs.includes('multiple_choice') ? 0 : 1);
    setCart({ ids: items.slice().sort((a, b) => mc(a) - mc(b) || key(a) - key(b) || a.i - b.i).map((q) => q.id) });
  };
  const save = async (asNew) => {
    const editing = c.edit && !asNew;
    const qids = items.map((q) => q.id).filter((id) => editing || canPickGrammarQuestion(id));
    if (!qids.length) {
      toast('새 문제지에 담을 수 있는 문항을 골라 주세요.', 'err');
      return;
    }
    setBusy(true);
    try {
      const body = { title, qids, opts: { minutes: Number(minutes) || 0, note } };
      let id = c.edit;
      if (editing) await api(`/api/admin/gr/sets/${c.edit}`, { method: 'PUT', body });
      else id = (await api('/api/admin/gr/sets', { method: 'POST', body })).id;
      setCart({ ids: [], title: '', edit: null, opts: null });
      toast('문제지를 만들었어요. 인쇄 화면을 열게요.');
      window.open(`/gprint.html#${id}/paper`, '_blank', 'noopener');
      onClose();
      go('/grammar/sets');
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="문제지 만들기" wide onClose=${onClose}
    footer=${html`<span class="faint" style="font-size:13px">문제지, 시험지, 정답지, 개념 정리가 모두 이 차례를 써요.</span><span class="gr-sp"></span>
      ${c.edit && html`<${Btn} busy=${busy} onClick=${() => save(true)}>새 문제지로 저장</${Btn}>`}
      <${Btn} kind="primary" icon="printer" busy=${busy} disabled=${!items.length} onClick=${() => save(false)}>${c.edit ? '고친 대로 저장하고 인쇄' : '저장하고 인쇄'}</${Btn}>`}>
    <div class="gr-make">
      <div class="gr-make-f">
        <${Field} label="제목"><input class="input" value=${title} maxlength="80" onInput=${(e) => setTitle(e.target.value)} /></${Field}>
        <${Field} label="시험 시간 (분)" hint="시험지 머리에 나와요"><input class="input" type="number" min="0" max="300" value=${minutes} onInput=${(e) => setMinutes(e.target.value)} /></${Field}>
        <${Field} label="머리말 (고르기)" hint="예: 범위, 주의할 점"><input class="input" value=${note} maxlength="200" onInput=${(e) => setNote(e.target.value)} /></${Field}>
      </div>
      <div class="gr-make-bar"><b class="num">${items.length}</b>문항${lost ? html`<span class="chip rose">자료에서 사라진 문항 ${lost}개는 빠져요</span>` : null}<span class="gr-sp"></span>
        <${Btn} size="sm" icon="listOrdered" onClick=${() => setCart({ ids: items.slice().sort((a, b) => byStage(a, b)).map((q) => q.id) })} title="개념 확인 → 기본 연습 → 서술형 → 내신 실전">학습 순서로</${Btn}><${Btn} size="sm" icon="layers" onClick=${byConcept}>개념 차례로</${Btn}><${Btn} size="sm" icon="listOrdered" onClick=${byExam} title="객관식 5지 → 서답형 (학교 시험 순서)">시험 순서로</${Btn}><${Btn} size="sm" icon="sparkles" onClick=${shuffle}>섞기</${Btn}></div>
      <ol class="gr-order">${items.map((q, i) => html`<li key=${q.id}>
        <span class="gr-on num">${i + 1}</span>
        <div class="gr-othumb">${g.txt && g.txt.get(q.id) ? html`<div class="gr-typed sm">${typed(g.txt.get(q.id))}</div>` : html`<${GImg} h=${q.img} w=${q.w} ht=${q.h} />`}</div>
        <div class="gr-ometa"><b>${q.cs.map((x) => (M.C.get(x) || {}).label).filter(Boolean).slice(0, 2).join(', ')}</b><span>${STAGES[q.stage] || q.stage}${q.pnum ? `, 원래 ${q.pnum}번` : ''}</span></div>
        <div class="gr-oact">
          <button type="button" class="btn ghost icon sm" aria-label="위로" disabled=${i === 0} onClick=${() => move(i, -1)}><${Icon} name="chevronUp" /></button>
          <button type="button" class="btn ghost icon sm" aria-label="아래로" disabled=${i === items.length - 1} onClick=${() => move(i, 1)}><${Icon} name="chevronDown" /></button>
          <button type="button" class="btn ghost icon sm" aria-label="빼기" onClick=${() => setCart({ ids: c.ids.filter((x) => x !== q.id) })}><${Icon} name="x" /></button>
        </div>
      </li>`)}</ol>
    </div>
  </${Modal}>`;
}

// ------------------------------------------------------------ 정답 확인 (강의 → 문법 → 정답 확인)
const KEY_FILTERS = [['check', '확인 필요'], ['ai5', 'AI 다섯 번째 판정'], ['ai4', 'AI 네 번째 판정'], ['ai3', 'AI 셋 중 둘'], ['ai1', 'AI 한 번'], ['ai2', 'AI 두 번 같음'], ['src', '원본 해설에서'], ['mine', '선생님 확인과 고침'], ['none', '아직 없음'], ['all', '모두']];
const verNum = (v) => String(v || '0').split('.').map(Number).reduce((a, x, i) => a + (x || 0) * [1e6, 1e3, 1][i], 0);

function KeysStatus({ g }) {
  const { info } = g;
  const k = info.keys;
  const [budget, setBudget] = useState(info.keys_budget || 120000);
  const [busy, setBusy] = useState(false);
  const running = !!info.keys_want;
  const fresh = k && Date.now() / 1000 - k.at < 900;
  const act = async (path, body) => {
    setBusy(true);
    try {
      await api(path, { method: 'POST', body });
      await g.reloadInfo();
      toast(path.endsWith('start') ? '정답 만들기를 맡겼어요. 제작 엔진이 1분 안에 시작해요.' : '정답 만들기를 멈췄어요. 보낸 묶음의 결과는 마저 받아요.');
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const oldEngine = verNum((info.engine || {}).version) < 1011000;
  const pct = k && k.total ? Math.round((k.done / k.total) * 100) : 0;
  return html`<section class="panel gr-kstat">
    <div class="gr-kstat-h">
      <div><h3>정답 만들기</h3>
        <p class="faint">Claude Sonnet 이 모든 문항을 풀고(원본 해설이 있으면 해설에서), 원본 정답이 없는 문항은 한 번 더 따로 풀어요. 두 답이 다르면 Opus 가 가려요. 원본 정답과 AI 정답은 늘 따로 보이고, 선생님이 확인한 것이 가장 먼저예요.</p></div>
      ${info.owner && html`<div class="gr-kstat-a">
        ${running ? html`<${Btn} busy=${busy} icon="pause" onClick=${() => act('/api/admin/gr/keys/stop')}>멈추기</${Btn}>`
          : html`<select class="input sm" value=${budget} onChange=${(e) => setBudget(Number(e.target.value))} aria-label="쓸 돈 한도">${[80000, 120000, 160000, 200000].map((v) => html`<option value=${v}>한도 ${(v / 10000).toLocaleString()}만 원</option>`)}</select>
            <${Btn} kind="primary" busy=${busy} icon="sparkles" onClick=${() => act('/api/admin/gr/keys/start', { budget })}>${k && k.done ? '이어서 만들기' : '정답 만들기 시작'}</${Btn}>`}
      </div>`}
    </div>
    ${running && oldEngine ? html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>제작 엔진이 새 버전(1.11.0)으로 스스로 바뀌면 시작해요.</span></div>` : null}
    ${k ? html`<div class="gr-kprog">
        <div class="gr-kprog-l"><b class="num">${pct}%</b><span>${k.msg || ''}${k && !fresh && running ? ` (학원 PC 소식이 ${ago(k.at)} 끊겼어요)` : ''}</span></div>
        <${Bar} value=${pct} thin />
        <div class="gr-kcounts">${[['src', k.src], ['ai2', k.ai2], ['ai3', k.ai3], ['ai4', k.ai4], ['ai5', k.ai5], ['check', k.check], ['ai1', k.ai1], ['fail', k.fail]].filter(([, n]) => n).map(([t, n]) => html`<span class=${`chip ${KEY_TAG[t][1]}`}>${KEY_TAG[t][0]} ${n.toLocaleString()}</span>`)}
          <span class="faint">쓴 돈 ${(k.spent || 0).toLocaleString()}원${k.budget ? ` / 한도 ${k.budget.toLocaleString()}원` : ''}</span></div>
      </div>`
      : html`<p class="faint" style="margin:6px 0 0">${info.owner ? '아직 정답을 만들지 않았어요. 한도를 고르고 시작을 누르면 학원 PC 엔진이 Claude 에게 몰아서 맡겨요(문항 2만여 개에 약 7만 원).' : '원장님이 정답 만들기를 맡기면 여기서 확인할 수 있어요.'}</p>`}
  </section>`;
}

// 사진 문항을 글자로 새로 만들기 (원장님 12/4 '사진은 절대 안 된다. 전부 옮겨서 새로 만들어라', 엔진 1.13.0)
const RT_TAG = { ok: ['옮김', 'ivy'], ok2: ['다시 보고 옮김', 'ivy'], drop: ['뺌', ''], check: ['확인 필요', 'amber'] };
function RtStatus({ g }) {
  const { info } = g;
  const r = info.rt;
  const [budget, setBudget] = useState(info.rt_budget || 300000);
  const [limit, setLimit] = useState(info.rt_limit === 0 && info.rt_want ? 0 : info.rt_limit || 200);
  const [busy, setBusy] = useState(false);
  const running = !!info.rt_want;
  const fresh = r && Date.now() / 1000 - r.at < 900;
  const act = async (path, body) => {
    setBusy(true);
    try {
      await api(path, { method: 'POST', body });
      await g.reloadInfo();
      toast(path.endsWith('start') ? '글자로 새로 만들기를 맡겼어요. 제작 엔진이 1분 안에 시작해요.' : '글자로 새로 만들기를 멈췄어요. 보낸 묶음의 결과는 마저 받아요.');
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const oldEngine = verNum((info.engine || {}).version) < 1014003;
  const pct = r && r.total ? Math.round((r.done / r.total) * 100) : 0;
  return html`<section class="panel gr-kstat">
    <div class="gr-kstat-h">
      <div><h3>사진 문항을 글자로 새로 만들기</h3>
        <p class="faint">옛 자료실의 사진 문항을 보고 Claude Sonnet 이 같은 개념·난이도의 새 문항(새 예문, 발문, 보기, 정답, 해설)을 학교 시험에 나오는 모양(객관식은 5지선다, 서답형은 고쳐 쓰기·배열·영작·전환)으로 써요. 시중 교재 문장은 옮기지 않아요. 다른 Sonnet 이 글자만 보고 따로 풀어 정답이 같은지 보고, 답이 다르거나 모양이 어긋나거나 원래 문장을 옮겨 쓴 문항은 Opus 가 고쳐 써요. 같이 맞게 볼 다른 답은 따로 하나씩 판정해 틀린 것은 빼요. 공부가 안 되거나 글자로 옮길 수 없는 문항, 아이비 그래머와 겹치는 문항은 빼요. 남은 문항은 강마다 '추가 문제'로 붙어요. 화면과 인쇄물에는 글자 문항만 나가요.</p></div>
      ${info.owner && html`<div class="gr-kstat-a">
        ${running ? html`<${Btn} busy=${busy} icon="pause" onClick=${() => act('/api/admin/gr/rt/stop')}>멈추기</${Btn}>`
          : html`<select class="input sm" value=${limit} onChange=${(e) => setLimit(Number(e.target.value))} aria-label="얼마나">${[[200, '시험 200문항'], [2000, '2,000문항'], [0, '모든 문항']].map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>
            <select class="input sm" value=${budget} onChange=${(e) => setBudget(Number(e.target.value))} aria-label="쓸 돈 한도">${[50000, 150000, 300000, 500000].map((v) => html`<option value=${v}>한도 ${(v / 10000).toLocaleString()}만 원</option>`)}</select>
            <${Btn} kind="primary" busy=${busy} icon="sparkles" onClick=${() => act('/api/admin/gr/rt/start', { budget, limit })}>${r && r.done ? '이어서 만들기' : '시작'}</${Btn}>`}
      </div>`}
    </div>
    ${running && oldEngine ? html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>제작 엔진이 새 버전(1.14.3)으로 스스로 바뀐 뒤에 시작할 수 있어요.</span></div>` : null}
    ${r ? html`<div class="gr-kprog">
        <div class="gr-kprog-l"><b class="num">${pct}%</b><span>${r.msg || ''}${!fresh && running ? ` (학원 PC 소식이 ${ago(r.at)} 끊겼어요)` : ''}</span></div>
        <${Bar} value=${pct} thin />
        <div class="gr-kcounts">${['ok', 'ok2', 'drop', 'check'].filter((t) => r[t]).map((t) => html`<span class=${`chip ${RT_TAG[t][1]}`}>${RT_TAG[t][0]} ${r[t].toLocaleString()}</span>`)}
          <span class="faint">${r.limit ? `시험 ${r.limit.toLocaleString()}문항, ` : ''}쓴 돈 ${(r.spent || 0).toLocaleString()}원${r.budget ? ` / 한도 ${r.budget.toLocaleString()}원` : ''}</span></div>
      </div>`
      : html`<p class="faint" style="margin:6px 0 0">${info.owner ? '아직 시작하지 않았어요. 시험 200문항으로 먼저 돌려 보고 모든 문항(3만 4천여 개)으로 넓혀요.' : '원장님이 맡기면 여기서 확인할 수 있어요.'}</p>`}
  </section>`;
}

// qid: 학생이 알린 문항에서 넘어왔을 때 그 문항만 보여요 (#/grammar/keys/<문항 번호>)
function KeysPage({ g, qid = '' }) {
  const { M, cur } = g;
  useEffect(() => g.needKeys(), []);
  const [tag, setTag] = useState(qid ? 'all' : 'check');
  const [grp, setGrp] = useState('');
  const [find, setFind] = useState(qid);
  const [shown, setShown] = useState(20);
  const [open, setOpen] = useState(null);
  // 학생이 '문제나 정답이 이상해요'로 알린 문항 (0029): 문항 → 알림들. 맞아요나 고치기로 정답을 정하면 서버가 닫아서, 정답이 바뀔 때마다 다시 읽어요
  const [flags, setFlags] = useState(null);
  const [fbusy, setFbusy] = useState('');
  const first = useRef(true);
  const fixes = g.keys ? g.keys.fix : null;
  useEffect(() => {
    let alive = true;
    api('/api/admin/flags?kind=gr')
      .then((d) => {
        if (!alive) return;
        const m = new Map();
        for (const f of d.flags || []) m.set(f.qid, [...(m.get(f.qid) || []), f]);
        // 처음 열 때 알린 문항이 있으면 그것부터 보여요
        if (first.current && m.size && !qid) setTag('flag');
        first.current = false;
        setFlags(m);
      })
      .catch(() => alive && setFlags(new Map()));
    return () => {
      alive = false;
    };
  }, [fixes]);
  const seen = async (x) => {
    setFbusy(x.id);
    try {
      await api('/api/admin/flags/done', { method: 'POST', body: { ids: (flags.get(x.id) || []).map((f) => f.id), result: 'seen' } });
      setFlags((m) => {
        const n = new Map(m);
        n.delete(x.id);
        return n;
      });
      toast('살펴본 것으로 적었어요');
    } catch (e) {
      toastErr(e);
    }
    setFbusy('');
  };
  const tagOf = (x) => {
    const e = effKey(g.keys, x.id);
    return e ? e.tag : 'none';
  };
  const base = g.keys ? M.qs.filter((x) => !isDel(cur, x) && (!grp || x.cs.some((c) => M.groupOf.get(c) === grp))) : [];
  const n = {};
  for (const x of base) {
    const t = tagOf(x);
    n[t] = (n[t] || 0) + 1;
  }
  n.mine = (n.ok || 0) + (n.edit || 0);
  n.all = base.length;
  n.flag = flags ? base.filter((x) => flags.has(x.id)).length : 0;
  const needle = find.trim().toLowerCase();
  const list = base.filter((x) => {
    const t = tagOf(x);
    if (tag === 'flag') {
      if (!flags || !flags.has(x.id)) return false;
    } else if (tag === 'mine' ? !(t === 'ok' || t === 'edit') : tag !== 'all' && t !== tag) return false;
    return !needle || x.id.toLowerCase().includes(needle) || x.pnum === needle;
  });
  return html`<div class="gr-keys">
    <${RtStatus} g=${g} />
    <${KeysStatus} g=${g} />
    ${!g.keys ? html`<${Skel} h=${300} />` : html`
      <div class="gr-filters">
        <div class="pick-row">${[...(n.flag || tag === 'flag' ? [['flag', '학생이 알림']] : []), ...KEY_FILTERS].map(([t, label]) => html`<button type="button" class=${`pick ${tag === t ? 'on' : ''}`} aria-pressed=${tag === t} onClick=${() => { setTag(t); setShown(20); }}>${label}<small>${(n[t] || 0).toLocaleString()}</small></button>`)}</div>
        <select class="input sm" value=${grp} onChange=${(e) => { setGrp(e.target.value); setShown(20); }} aria-label="문법 묶음"><option value="">모든 묶음</option>${M.groups.map((x) => html`<option value=${x.id}>${x.label}</option>`)}</select>
        <div class="search-in gr-qsearch"><${Icon} name="search" size="sm" /><input class="input sm" value=${find} onInput=${(e) => setFind(e.target.value)} placeholder="문항 번호로 찾기" aria-label="문항 찾기" /></div>
      </div>
      ${!list.length ? html`<div class="panel"><${Empty} icon="checkCircle" title=${tag === 'check' ? '확인할 정답이 없어요' : tag === 'flag' ? '학생이 알린 문항을 모두 살펴봤어요' : '맞는 문항이 없어요'}>${tag === 'check' ? '엔진이 정답을 다 만들면 두 번 풀어도 갈린 문항이 여기 모여요.' : ''}</${Empty}></div>`
        : html`<div class="gr-klist">${list.slice(0, shown).map((x) => html`<article class="gr-kitem" key=${x.id}>
            <button type="button" class="gr-kimg" onClick=${() => setOpen(x)} aria-label="문항 크게 보기"><${GImg} h=${x.img} w=${x.w} ht=${x.h} /></button>
            <div class="gr-kbody">
              <div class="gr-kmeta"><b>${x.cs.map((c) => (M.C.get(c) || {}).label).filter(Boolean).slice(0, 2).join(', ')}</b><span>${STAGES[x.stage] || x.stage}${x.pnum ? `, 원래 ${x.pnum}번` : ''}</span></div>
              ${flags && flags.has(x.id) ? html`<div class="gr-kflag"><b><${Icon} name="alert" size="sm" />학생이 이상하다고 알렸어요</b>
                <ul>${flags.get(x.id).map((f) => html`<li><b>${f.name}</b>${f.no ? html`<span class="faint"> ${f.no}번으로 풀었어요</span>` : null}${f.note ? html`<span class="nt">${f.note}</span>` : html`<span class="faint">적은 말 없음</span>`}${f.given ? html`<span class="faint">낸 답: ${f.given}</span>` : null}</li>`)}</ul>
                <div class="gr-kflag-a"><span class="faint">아래에서 맞아요나 고치기를 누르면 이 알림은 닫혀요. 고쳤으면 반 → 문법의 그 문제지에서 '정답 새로 담기'를 눌러 다시 채점해요.</span>
                  <${Btn} size="sm" kind="ghost" icon="check" busy=${fbusy === x.id} onClick=${() => seen(x)}>살펴봤어요</${Btn}></div></div>` : null}
              <${KeyBox} g=${g} q=${x} />
            </div>
          </article>`)}</div>`}
      ${list.length > shown && html`<div class="gr-more"><${Btn} onClick=${() => setShown(shown + 20)}>더 보기 (남은 ${(list.length - shown).toLocaleString()}문항)</${Btn}></div>`}
      ${open && html`<${QDetail} g=${g} q=${open} sol=${null} onClose=${() => setOpen(null)} />`}`}
  </div>`;
}

// ------------------------------------------------------------ 만든 문제지
const DOCS = [['paper', '문제지'], ['exam', '시험지'], ['key', '정답지'], ['concepts', '개념 정리']];
function SetsPage({ g }) {
  const [sets, setSets] = useState(null);
  const [give, setGive] = useState(null);
  const load = () => api('/api/admin/gr/sets').then((d) => setSets(d.sets)).catch(toastErr);
  useEffect(() => {
    load();
  }, []);
  const edit = async (s) => {
    try {
      const d = await api(`/api/admin/gr/sets/${s.id}`);
      if (cart.ids.length && !(await confirmBox({ title: '담은 문제를 바꿀까요?', body: `지금 담은 ${cart.ids.length}문항 대신 '${s.title}' 문항을 담아요.`, ok: '바꾸기' }))) return;
      setCart({ ids: sameQids(d.set.qids), title: d.set.title, edit: d.set.id, opts: d.set.opts });
      toast('문항을 담았어요. 문법 지도에서 더 담거나 아래 막대에서 차례를 바꿔요.');
      go('/grammar');
    } catch (e) {
      toastErr(e);
    }
  };
  const del = async (s) => {
    if (!(await confirmBox({ title: `'${s.title}'을 지울까요?`, body: '문제지 목록에서만 지워요. 문항은 그대로 있어요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/gr/sets/${s.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      toastErr(e);
    }
  };
  if (!sets) return html`<${Skel} h=${300} />`;
  if (!sets.length) return html`<div class="panel"><${Empty} icon="printer" title="아직 만든 문제지가 없어요" action=${html`<a class="btn primary" href="#/grammar">문법 지도에서 담기</a>`}>개념에서 문제를 담고 아래 막대의 '차례 정하고 만들기'를 누르면 여기 모여요.</${Empty}></div>`;
  return html`<div class="gr-sets">${give && html`<${AssignSet} g=${g} set=${give} onClose=${() => setGive(null)} />`}${sets.map((s) => html`<article class="panel gr-set">
    <div class="gr-set-h"><b>${s.title}</b><span class="faint">${s.n}문항${s.opts.minutes ? `, ${s.opts.minutes}분` : ''}${s.by ? `, ${s.by}` : ''}, ${ago(s.updated_at)}</span></div>
    <div class="gr-set-a">${DOCS.map(([d, t]) => html`<a class="btn secondary sm" href=${`/gprint.html#${s.id}/${d}`} target="_blank" rel="noopener"><${Icon} name="printer" size="sm" />${t}</a>`)}
      <span class="gr-sp"></span>
      <button type="button" class="btn primary sm" onClick=${() => setGive(s)}><${Icon} name="send" size="sm" />반에 내기</button>
      <button type="button" class="btn ghost sm" onClick=${() => edit(s)}><${Icon} name="pencil" size="sm" />고치기</button>
      <button type="button" class="btn ghost icon sm" aria-label="지우기" onClick=${() => del(s)}><${Icon} name="trash" size="sm" /></button></div>
  </article>`)}</div>`;
}


// ------------------------------------------------------------ 반에 내기 (만든 문제지 → 반)
// 사이트는 큰 자료 파일을 풀 수 없어서, 선생님 화면이 문항마다 그림, 개념, 소문항 모양, 정답을 담아 보내요
export function snapFor(g, qids) {
  const out = {};
  for (const id of qids) {
    const q = g.M.byId.get(id);
    if (!q) continue;
    const e = effKey(g.keys, id);
    const t = g.txt && g.txt.get(id);
    // 원장님 12/4 '사진은 절대 안 된다': 그림 주소는 보내지 않아요 (목록에는 글자 문항만 있어요)
    out[id] = { img: '', w: q.w, h: q.h, cs: q.cs, inst: q.inst, ...(t ? { txt: t } : {}), key: e ? [e.tag, e.parts, e.work || ''] : null, parts: e ? e.parts.map((p) => [p[0], p[1]]) : [['', 'other']] };
  }
  return out;
}
const SURE = ['ok', 'edit', 'own', 'src', 'ai2', 'ai3', 'ai4', 'ai5'];
// 다시 풀 문제 모음 {개념: [문항]}: 문제지 문항의 개념마다, 그 개념만 다룬(섞이지 않은) 다른 문항 가운데 정답이 믿을 만한 것을
// 문제지 문항의 단계와 가까운 것부터 8개까지 (모두 240개까지). 자료실에서 지운 문항은 빼요
export function masteryPool(g, qids) {
  const { M } = g;
  const inSet = new Set(qids);
  const out = {};
  let total = 0;
  const concepts = [...new Set(qids.flatMap((q) => (M.byId.get(q) || { cs: [] }).cs))];
  for (const c of concepts) {
    if (total >= 240) break;
    const ranks = qids.map((q) => M.byId.get(q)).filter((q) => q && q.cs.includes(c)).map((q) => stageRank(q.stage)).sort((a, b) => a - b);
    const mid = ranks.length ? ranks[Math.floor(ranks.length / 2)] : 0;
    const cand = (M.byConcept.get(c) || []).filter((q) => !inSet.has(q.id) && !q.pcdel && !REBUILT.has(q.id) && M.pure(c, q.cs) && (() => {
      const e = effKey(g.keys, q.id);
      return e && SURE.includes(e.tag);
    })());
    cand.sort((a, b) => Math.abs(stageRank(a.stage) - mid) - Math.abs(stageRank(b.stage) - mid) || byStage(a, b));
    const pick = cand.slice(0, Math.min(8, 240 - total)).map((q) => q.id);
    if (pick.length) {
      out[c] = pick;
      total += pick.length;
    }
  }
  return Object.keys(out).length ? out : null;
}

// 과제 내기 창(teacher.js AssignModal)에서 쓰는 문법 자료: 화면 훅 없이 자료, 정답, 지운 문제 표시를 받아요.
// 큰 자료 파일은 해시 주소라 한 번 받으면 다시 받지 않고, 묶은 모양(buildModel)도 해시가 같으면 다시 만들지 않아요
let asgModel = null;
export async function assignData() {
  const info = await api('/api/admin/gr');
  if (!info.state) throw new Error('아직 문법 자료가 없어요. 강의 → 문법에서 영문법 자료실을 먼저 올려 주세요.');
  const f = info.state.files;
  const k = [...['cat', 'q', 'cards', 'qt'].map((n) => f[n].h), (f.rt || {}).h || ''].join(':');
  const [M, key, fix, cur] = await Promise.all([
    asgModel && asgModel.k === k ? asgModel.M
      : Promise.all([loadData('cat', f.cat.h), loadData('q', f.q.h), loadData('cards', f.cards.h), loadData('qt', f.qt.h), f.key ? loadData('key', f.key.h) : Promise.resolve({}), f.rt ? loadData('rt', f.rt.h) : Promise.resolve(null)]).then(([cat, q, cards, qt, key, rt]) => {
        asgModel = { k, M: buildModel(cat, withSecond(q, qt, key, rt), cards) };
        return asgModel.M;
      }),
    f.key ? loadData('key', f.key.h) : Promise.resolve(ownPatch('key', {})),
    api('/api/admin/gr/keyfix'),
    api('/api/admin/gr/cur').catch(() => ({ cur: [] })),
  ]);
  setBookRows(cur.book);
  return {
    M,
    keys: { key: key || {}, fix: new Map(fix.fix.map((r) => [r[0], { parts: r[1], work: r[2], kind: r[3], at: r[4], by: r[5] }])) },
    cur: new Map((cur.cur || []).map((r) => [r[0], [r[1], r[2]]])),
    txt: new Map(mergeTxt(cur.txt)),
  };
}

// 과제 내기 창에서 만든 문제지를 강의와 함께 낼 때: 문항마다 그림, 개념, 정답을 담아 보내요.
// body: { class_ids, due_at, only?, schools? } (받을 학생은 강의 과제와 같은 모양). onStep(글) 로 지금 하는 일을 알려요
export async function assignSets(sets, body, onStep = () => {}) {
  onStep('문법 자료를 불러오는 중');
  const g = await assignData();
  let n = 0;
  let out = 0;
  for (const s of sets) {
    onStep(`문법 문제지 내는 중 ${n + 1}/${sets.length}`);
    const d = await api(`/api/admin/gr/sets/${s.id}`);
    const all = sameQids(d.set.qids).filter((x) => g.M.byId.has(x));
    // 저장만 한 문제지에 있던 2·3지선다·정답 없는 문항은 내기 전에 빼요 (원장님 12/6: 5지선다와 서술형만)
    const qids = all.filter(canPickGrammarQuestion);
    out += all.length - qids.length;
    if (!qids.length) continue;
    // 숙달될 때까지 다시(11/11): 문제지 개념마다 같은 개념의 새 문제를 골라 둬요 (서버가 학생 점수가 기준 아래면 여기서 꺼내 다시 풀기를 내요)
    const pool = body.master ? masteryPool(g, qids) : null;
    const extra = pool ? [...new Set(Object.values(pool).flat())] : [];
    await api('/api/admin/gr/asg', { method: 'POST', body: { ...body, set_id: s.id, title: d.set.title, qids, mode: 'app', snap: snapFor(g, [...qids, ...extra]), ...(pool ? { pool } : {}) } });
    n++;
  }
  if (out) toast(`5지선다·서술형이 아닌 문항 ${out}개는 빼고 냈어요. 문제지를 열어 대신할 문항을 담을 수 있어요.`);
  return n;
}

// ------------------------------------------------------------ 개념으로 바로 만들기 (11/11 원장님 '문법도 숙제를 내줄 수 있어야 해')
// 과제 내기 창에서 문제지를 따로 만들지 않아도 개념만 고르면, 그 개념만 다룬 문제 가운데 학생 앱에서 바로 채점되는 것(정답이 믿을 만한 것)을
// 쉬운 단계부터 어려운 단계까지 고르게 골라 문제지를 만들어 내요. 만든 문제지는 강의 → 문법 → 만든 문제지에 남아요
const quickOk = (g, c, q) => !q.pcdel && !REBUILT.has(q.id) && !isDel(g.cur, q) && q.basis !== 'mixed_unit_scope' && g.M.pure(c, q.cs) && (() => {
  const e = effKey(g.keys, q.id);
  return !!e && SURE.includes(e.tag);
})();
export function quickPick(g, concepts, per, skip = null) {
  const out = [];
  const seen = new Set();
  for (const c of concepts) {
    const cand = (g.M.byConcept.get(c) || []).filter((q) => !seen.has(q.id) && !(skip && skip.has(q.id)) && quickOk(g, c, q)).sort(byStage);
    const n = Math.min(per, cand.length);
    for (let i = 0; i < n; i++) {
      const q = cand[Math.floor((i * cand.length) / n)];
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      out.push(q.id);
    }
  }
  return out.slice(0, 300);
}
const quickTitle = (M, concepts) => {
  const first = (M.C.get(concepts[0]) || {}).label || '문법';
  return concepts.length > 1 ? `${first} 외 ${concepts.length - 1}개 개념 숙제` : `${first} 숙제`;
};
// spec { concepts: [개념], per: 개념마다 문항 수, title }. 만든 문제지 { id, title, n } 을 돌려줘요 (assignSets 에 그대로 넘겨요)
export async function makeQuickSet(spec) {
  const g = await assignData();
  const qids = quickPick(g, spec.concepts || [], spec.per || 10);
  if (!qids.length) throw new Error('고른 개념에 학생 앱에서 바로 채점할 수 있는 문제가 없어요. 다른 개념을 골라 주세요.');
  const title = String(spec.title || '').trim().slice(0, 80) || quickTitle(g.M, spec.concepts);
  const r = await api('/api/admin/gr/sets', { method: 'POST', body: { title, qids, opts: { minutes: 0, note: '' } } });
  return { id: r.id, title, n: qids.length };
}
// ------------------------------------------------------------ 주간, 월간 평가 (11/11 원장님 '주간, 월간 평가로 기존의 숙제 단원을 시험볼 수 있게')
// 그 기간에 이 반에 숙제로 낸 문법 문제지(평가는 빼고)가 다룬 개념에서, 이 반에 한 번도 내지 않은 다른 문항을 골라 평가지를 만들어요.
// 고르는 기준은 '개념으로 바로 만들기'와 같아요 (그 개념만 다룬 문항, 바로 채점되는 것, 쉬운 단계부터 어려운 단계까지 고르게).
// 평가(gr_asg.eval)는 한 번만 풀고, 정답은 평가가 끝난 뒤에 보여요. from, to 는 초
export async function evalGrammarPlan(cid, from, to) {
  const g = await assignData();
  const d = await api(`/api/admin/gr/asg/marks?class_id=${cid}`);
  const sheets = d.list.map((x) => ({ ...x, q: JSON.parse(x.qids || '[]') }));
  const used = sheets.filter((x) => !x.eval && x.created_at >= from && x.created_at < to);
  const given = new Set(sheets.flatMap((x) => x.q));
  // 숙제 문항의 첫 개념(가장 자세한 개념)을 그 문항의 단원으로 봐요
  const cnt = new Map();
  for (const x of used) {
    for (const q of x.q) {
      const it = g.M.byId.get(q);
      const c = it && it.cs.find((k) => g.M.C.get(k));
      if (c) cnt.set(c, (cnt.get(c) || 0) + 1);
    }
  }
  const rank = new Map(g.M.cat.concepts.map((c, i) => [c.id, i]));
  const concepts = [...cnt.entries()]
    .map(([c, n]) => ({ c, label: (g.M.C.get(c) || {}).label || c, n, avail: (g.M.byConcept.get(c) || []).filter((q) => !given.has(q.id) && quickOk(g, c, q)).length }))
    .filter((x) => x.avail > 0)
    .sort((a, b) => (rank.get(a.c) ?? 1e9) - (rank.get(b.c) ?? 1e9))
    .slice(0, 20);
  return { g, given, concepts, sheets: used.length };
}
// 평가지를 만들어 그 반에 내요. per: 개념마다 문항 수 (모두 40문항까지). 낸 문항 수를 돌려줘요
export async function makeEvalGrammar(cid, plan, { per = 3, kind = 'week', title, due = 0 }) {
  const qids = quickPick(plan.g, plan.concepts.map((x) => x.c), per, plan.given).slice(0, 40);
  if (!qids.length) return 0;
  await api('/api/admin/gr/asg', { method: 'POST', body: { class_ids: [cid], title, qids, mode: 'app', due_at: due || 0, eval: kind, snap: snapFor(plan.g, qids) } });
  return qids.length;
}

const QUICK_PER = [[5, '5문항'], [10, '10문항'], [15, '15문항'], [20, '20문항']];
export function QuickPick({ spec, setSpec }) {
  const [g, setG] = useState(null);
  const [err, setErr] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const cntRef = useRef(null);
  useEffect(() => {
    assignData().then(setG).catch(setErr);
  }, []);
  if (err) return html`<div class="notice"><${Icon} name="info" /><div>${err.message}</div></div>`;
  if (!g) return html`<div class="hint" style="margin-bottom:8px">문법 자료를 불러오는 중이에요. 처음 한 번은 몇 초 걸려요.</div><${Skel} h=${200} />`;
  const { M } = g;
  // 개념마다 바로 채점되는 문제 수 (처음 한 번만 셈해요)
  if (!cntRef.current || cntRef.current.M !== M) {
    const m = new Map();
    for (const c of M.cat.concepts) m.set(c.id, (M.byConcept.get(c.id) || []).filter((x) => quickOk(g, c.id, x)).length);
    cntRef.current = { M, m };
  }
  const cnt = cntRef.current.m;
  const sel = spec.concepts || [];
  const set = (o) => setSpec({ ...spec, ...o });
  const flip = (id) => set({ concepts: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] });
  const hit = (c) => !q.trim() || matches(c.label, q);
  const per = spec.per || 10;
  const n = sel.reduce((t, c) => t + Math.min(per, cnt.get(c) || 0), 0);
  const row = (c, depth) => {
    const k = cnt.get(c.id) || 0;
    const on = sel.includes(c.id);
    return html`<label class=${`lp-row ${on ? 'on' : ''} ${depth ? 'grq-kid' : ''} ${k ? '' : 'off'}`} key=${c.id}><input type="checkbox" checked=${on} disabled=${!k && !on} onChange=${() => flip(c.id)} />
      <span class="lp-tx"><span class="lp-t">${c.label}</span></span><span class="lp-m num">${k ? `문제 ${k}개` : '바로 채점할 문제 없음'}</span></label>`;
  };
  // 11/28: 교재 차례(부 → 강 → 개념)로 골라요. 강을 고르면 그 강 개념이 모두 골라지고, 펴서 개념 하나씩도 골라요
  const lsel = (l) => {
    const ok = l.cs.filter((id) => (cnt.get(id) || 0) > 0);
    return { ok, all: ok.length > 0 && ok.every((id) => sel.includes(id)), some: ok.some((id) => sel.includes(id)) };
  };
  const flipL = (l) => {
    const { ok, all } = lsel(l);
    set({ concepts: all ? sel.filter((x) => !ok.includes(x)) : [...new Set([...sel, ...ok])] });
  };
  const lrow = (l) => {
    const st = lsel(l);
    const k = l.cs.reduce((t, id) => t + (cnt.get(id) || 0), 0);
    const cs = l.cs.map((id) => M.C.get(id)).filter(Boolean);
    const isOpen = open.has(`l:${l.id}`) || (q.trim() && cs.some(hit));
    return html`<div key=${l.id}>
      <div class=${`lp-row grq-l ${st.all ? 'on' : ''} ${k ? '' : 'off'}`}>
        <input type="checkbox" checked=${st.all} ref=${(el) => { if (el) el.indeterminate = st.some && !st.all; }} disabled=${!k} onChange=${() => flipL(l)} aria-label=${`${l.n}강 ${l.title} 고르기`} />
        <button type="button" class="grq-lt" onClick=${() => setOpen((o) => { const x = new Set(o); const key = `l:${l.id}`; x.has(key) ? x.delete(key) : x.add(key); return x; })} aria-expanded=${!!isOpen}>
          <span class="lp-tx"><span class="lp-t"><span class="faint num">${l.n}강</span> ${l.title}</span></span>${cs.length > 1 && html`<${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" />`}</button>
        <span class="lp-m num">${k ? `문제 ${k}개` : '문제 없음'}</span></div>
      ${isOpen && cs.length > 1 && cs.map((c) => row(c, 1))}</div>`;
  };
  return html`<div class="lec-pick grq">
    ${sel.length > 0 && html`<div class="pick-row grq-sel">${sel.map((id) => html`<button type="button" class="pick on" onClick=${() => flip(id)} title="빼기">${(M.C.get(id) || {}).label || id}<${Icon} name="x" size="sm" /></button>`)}</div>`}
    <div class="search-in"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="강, 개념 찾기 (예: 관계대명사, 현재완료)" aria-label="문법 강, 개념 찾기" /></div>
    <div class="lp-list">${M.groups.map((gr) => {
      const ls = LESSONS.filter((l) => groupIdOf(l) === gr.id);
      const shown = q.trim() ? ls.filter((l) => matches(l.title, q) || l.cs.some((id) => M.C.get(id) && hit(M.C.get(id)))) : ls;
      if (q.trim() && !shown.length) return null;
      const m = ls.filter((l) => lsel(l).some).length;
      const isOpen = !!q.trim() || open.has(gr.id) || (m > 0 && !open.has(`x:${gr.id}`));
      return html`<div class="lp-g" key=${gr.id}>
        <button type="button" class="lp-h grq-h" aria-expanded=${isOpen} onClick=${() => setOpen((o) => { const x = new Set(o); if (isOpen) { x.delete(gr.id); x.add(`x:${gr.id}`); } else { x.add(gr.id); x.delete(`x:${gr.id}`); } return x; })}>
          <${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" /><span class="ellipsis">${gr.label}</span><span class="faint num">${m ? `${m}개 강 고름` : `강 ${ls.length}개`}</span></button>
        ${isOpen && shown.map(lrow)}</div>`;
    })}</div>
    <div class="field" style="margin-top:12px"><label>개념마다 문항 수</label><${Seg} value=${per} onChange=${(v) => set({ per: v })} label="개념마다 문항 수" options=${QUICK_PER} /></div>
    <div class="field"><label>문제지 이름</label><input class="input" value=${spec.title || ''} maxlength="80" onInput=${(e) => set({ title: e.target.value })} placeholder=${sel.length ? quickTitle(M, sel) : '개념을 고르면 이름을 지어 드려요'} /></div>
    <div class="hint">${sel.length ? `개념 ${sel.length}개에서 ${n}문항을 쉬운 단계부터 어려운 단계까지 고르게 골라 문제지로 만들어 내요. ` : ''}그 개념만 다룬 문제 가운데 정답이 믿을 만해서 학생 앱에서 바로 채점되는 것만 골라요. 만든 문제지는 강의 → 문법 → 만든 문제지에 남아 인쇄도 할 수 있어요.</div>
  </div>`;
}

function AssignSet({ g, set, onClose }) {
  const [classes, setClasses] = useState(null);
  const [pick, setPick] = useState(() => new Set());
  const [mode, setMode] = useState('app');
  const [due, setDue] = useState(daysLater(7));
  const [noDue, setNoDue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qids, setQids] = useState(null);
  const [out, setOut] = useState(0);
  useEffect(() => {
    g.needKeys();
    api('/api/admin/classes').then((r) => setClasses((r.classes || []).filter((c) => !c.archived))).catch(toastErr);
    // 저장만 한 문제지를 낼 때도 5지선다·서술형만 (assignSets·인쇄와 같은 기준, GPT #866)
    api(`/api/admin/gr/sets/${set.id}`).then((d) => {
      const all = sameQids(d.set.qids).filter((q) => g.M.byId.has(q));
      const ok = all.filter(canPickGrammarQuestion);
      setOut(all.length - ok.length);
      setQids(ok);
    }).catch(toastErr);
  }, []);
  const ready = !!(g.keys && qids && classes);
  const sure = ready ? qids.filter((q) => {
    const e = effKey(g.keys, q);
    return e && SURE.includes(e.tag);
  }).length : 0;
  const send = async () => {
    if (!pick.size) return toast('낼 반을 골라 주세요.', 'err');
    if (!qids.length) return toast('낼 수 있는 문항이 없어요. 문제지를 열어 5지선다·서술형 문항을 담아 주세요.', 'err');
    setBusy(true);
    try {
      await api('/api/admin/gr/asg', { method: 'POST', body: { set_id: set.id, title: set.title, qids, class_ids: [...pick], mode, due_at: noDue ? 0 : endOfDay(due), snap: snapFor(g, qids) } });
      toast(`${pick.size}개 반에 냈어요.`);
      onClose();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title=${`반에 내기: ${set.title}`} onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>그만두기</${Btn}><${Btn} kind="primary" icon="send" busy=${busy} disabled=${!ready} onClick=${send}>내기</${Btn}>`}>
    ${!ready ? html`<${Skel} h=${160} />` : html`
      <div class="field"><label>푸는 방법</label><div class="pick-row">
        <button type="button" class=${`pick ${mode === 'app' ? 'on' : ''}`} onClick=${() => setMode('app')}><${Icon} name="phone" size="sm" />학생 앱에서 풀기</button>
        <button type="button" class=${`pick ${mode === 'paper' ? 'on' : ''}`} onClick=${() => setMode('paper')}><${Icon} name="printer" size="sm" />종이로 풀기</button></div>
        <div class="hint">${mode === 'app' ? '학생이 앱에서 답을 넣고 내면 바로 채점하고 정답과 근거를 보여요.' : '시험지를 인쇄해 풀게 하고, 반 → 문법에서 학생마다 틀린 번호를 넣으면 채점과 분석이 돼요.'}</div></div>
      <div class="field"><label>반</label><div class="pick-row">${classes.map((c) => html`<button type="button" class=${`pick ${pick.has(c.id) ? 'on' : ''}`} aria-pressed=${pick.has(c.id)}
        onClick=${() => setPick((p) => { const n = new Set(p); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })}><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span>${c.name}</button>`)}</div></div>
      ${mode === 'app' && html`<${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />`}
      ${out ? html`<div class="gr-sync"><${Icon} name="info" size="sm" /><span>5지선다·서술형이 아닌 문항 ${out}개는 빼고 ${qids.length}문항을 내요. 문제지를 열어 대신할 문항을 담을 수 있어요.</span></div>` : null}
      <div class=${`gr-sync ${sure < qids.length ? '' : 'ok'}`}><${Icon} name="info" size="sm" /><span>${qids.length}문항 가운데 자동 채점할 정답이 있는 문항 ${sure}개. ${sure < qids.length ? '정답이 없거나 확인이 필요한 문항은 선생님 확인으로 남아요. 정답이 채워지면 반 → 문법에서 정답 새로 담기를 눌러 다시 채점해요.' : ''}</span></div>`}
  </${Modal}>`;
}

// ------------------------------------------------------------ 반 → 문법: 낸 문제지, 결과, 종이 답 넣기, 개념별 정답률
export function ClassGrammar({ cls, openId = null }) {
  loadCss();
  const g = useGrammar();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(openId ? Number(openId) : null);
  const [view, setView] = useState('list');
  const [retest, setRetest] = useState(false);
  const load = () => api(`/api/admin/gr/asg?class_id=${cls.id}`).then(setList).catch(toastErr);
  useEffect(() => {
    load();
  }, [cls.id]);
  if (!g.info || !list) return html`<${Skel} h=${220} />`;
  if (!g.info.state) return html`<div class="panel"><${Empty} icon="book" title="아직 문법 자료가 없어요">강의 → 문법에서 영문법 자료실을 올리면 여기서 반에 낸 문법 문제를 봐요.</${Empty}></div>`;
  if (!g.M) return html`<${Skel} h=${220} />`;
  if (open) return html`<${AsgDetail} g=${g} id=${open} cls=${cls} onBack=${() => { setOpen(null); load(); }} />`;
  return html`<div class="gr gr-class">
    <div class="gr-ctop">
      <div class="seg" role="group" aria-label="보기"><button type="button" class=${view === 'list' ? 'on' : ''} onClick=${() => setView('list')}>낸 문제지</button><button type="button" class=${view === 'stats' ? 'on' : ''} onClick=${() => setView('stats')}>개념별 숙달도</button></div>
      <span class="gr-sp"></span>
      ${list.list.some((a) => a.done > 0) && html`<${Btn} size="sm" icon="rotate" onClick=${() => setRetest(true)} title="학생마다 틀린 문제만 모아 그 학생에게 다시 내요">틀린 문제 다시 내기</${Btn}>`}
      <a class="btn secondary sm" href="#/grammar/sets"><${Icon} name="send" size="sm" />만든 문제지에서 내기</a>
    </div>
    ${retest && html`<${RetestModal} g=${g} cls=${cls} onClose=${() => setRetest(false)} onDone=${() => { setRetest(false); load(); }} />`}
    ${view === 'stats' ? html`<${ClassStats} g=${g} cls=${cls} />`
      : !list.list.length ? html`<div class="panel"><${Empty} icon="send" title="아직 이 반에 낸 문법 문제지가 없어요" action=${html`<a class="btn primary" href="#/grammar/sets">만든 문제지에서 내기</a>`}>강의 → 문법 → 만든 문제지에서 '반에 내기'를 눌러요.</${Empty}></div>`
      : html`<div class="gr-alist">${list.list.map((a) => html`<button type="button" class="panel gr-arow" onClick=${() => setOpen(a.id)}>
          <div class="gr-arow-t"><b>${a.title}</b><span class="faint">${a.per ? `학생마다 틀린 문제, 학생 ${(a.only || []).length}명` : `${a.n}문항`}, ${a.mode === 'paper' ? '종이로 풀기' : '앱에서 풀기'}${a.per ? '' : a.schools ? `, ${a.schools.join(', ')} 학생` : a.only ? ', 고른 학생' : ''}${a.due_at ? `, ${(dueLabel(a.due_at) || {}).text || ''}` : ''}${a.closed ? ', 마감' : ''}</span></div>
          <div class="gr-arow-s"><span><b class="num">${a.done}</b>/${a.total != null ? a.total : list.students}명${a.mastery ? ' 숙달' : ''}</span>${a.avg !== null ? html`<span class="chip ivy">평균 ${a.avg}%</span>` : null}
            ${a.eval ? html`<span class="chip board">${EVAL_NAME[a.eval] || '평가'}</span>` : null}
            ${a.guess && a.guess.length > 0 ? html`<span class="chip rose" title=${`찍은 것 같은 답안: ${a.guess.join(', ')}. 문제지를 열면 문항마다 쓴 시간과 까닭이 보여요`}>찍기 의심 ${a.guess.length}명</span>` : null}
            ${a.mastery && html`<span class="chip sky" title=${`기준 ${a.mastery.master}% 아래면 틀린 문제와 그 개념의 새 문제로 다시 풀기를 저절로 내요 (3회차까지)`}>숙달 기준 ${a.mastery.master}%</span>`}
            ${a.mastery && a.mastery.working.length > 0 && html`<span class="chip amber" title=${a.mastery.working.join(', ')}>다시 푸는 중 ${a.mastery.working.length}명</span>`}
            ${a.mastery && a.mastery.stuck.length > 0 && html`<span class="chip rose" title=${a.mastery.stuck.join(', ')}>3회차까지 아직 ${a.mastery.stuck.length}명: ${a.mastery.stuck.slice(0, 3).join(', ')}${a.mastery.stuck.length > 3 ? ' 외' : ''}</span>`}</div>
        </button>`)}</div>`}
  </div>`;
}

// 찍기 구분 (서버 api_grammar_class.js guessCheck, 0028): 낸 답안의 표시를 글로. 학생 손을 거치지 않는 것만 봐요
// r 빨리 고른 문항, s 찍기 의심(빨리 골라 맞힘, 한 번호로 밀어 맞힘), same [번호, %], z 찍어도 나올 점수와의 차이, gap [고르기 맞음, 고르기 수, 쓰기 맞음, 쓰기 수]
const EVAL_NAME = { week: '주간 평가', month: '월간 평가' };
const fmtSecs = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)}시간 ${Math.round((sec % 3600) / 60)}분` : sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`);
function guessNotes(f) {
  if (!f) return [];
  const out = [];
  if (f.s && f.s.length) out.push([`찍기 의심 ${f.s.length}문항`, '읽기 어려울 만큼 빨리 골라 맞혔거나 한 번호로 밀어 맞힌 문항이에요. 숙달에서는 맞힌 것으로 치지 않아요', 'rose']);
  else if (f.r && f.r.length) out.push([`빨리 고른 ${f.r.length}문항`, '읽기 어려울 만큼 빨리 골랐지만 틀린 문항이에요', 'amber']);
  if (f.same) out.push([`한 번호로 ${f.same[1]}%`, `번호 고르기 답의 ${f.same[1]}%가 ${'①②③④⑤'[Number(f.same[0]) - 1] || f.same[0]}번이에요`, 'rose']);
  if (typeof f.z === 'number' && f.z < 1) out.push(['객관식 결과 확인', '고르는 문항의 점수가 낮아요. 틀린 답을 살펴보고 필요한 개념을 확인해 주세요', 'amber']);
  if (f.gap) out.push(['고르기만 맞힘', `고르는 문항은 ${f.gap[0]}/${f.gap[1]}, 쓰는 문항은 ${f.gap[2]}/${f.gap[3]} 맞혔어요. 쓰는 문항은 찍을 수 없어요`, 'amber']);
  return out;
}

const MARK = { 1: 'o', 0: 'x', '-1': 'q' };
function qState(marks) {
  if (!marks) return '';
  if (marks.includes(-1)) return 'q';
  return marks.every((x) => x === 1) ? 'o' : 'x';
}

function AsgDetail({ g, id, cls, onBack }) {
  const [d, setD] = useState(null);
  const [paper, setPaper] = useState({});
  const [busy, setBusy] = useState('');
  const [retest, setRetest] = useState(false);
  const load = () => api(`/api/admin/gr/asg/${id}`).then(setD).catch(toastErr);
  useEffect(() => {
    load();
    g.needKeys();
  }, [id]);
  if (!d) return html`<${Skel} h=${260} />`;
  const a = d.asg;
  const byUser = new Map(d.answers.map((r) => [r.user_id, r]));
  const done = d.answers.filter((r) => r.submitted_at);
  const qAcc = a.qids.map((q) => {
    let o = 0;
    let n = 0;
    for (const r of done) {
      const st = qState(r.marks[q]);
      if (st === 'o' || st === 'x') n++;
      if (st === 'o') o++;
    }
    return n ? Math.round((o / n) * 100) : null;
  });
  const refreshKeys = async () => {
    if (!g.keys) return toast('정답을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    setBusy('keys');
    try {
      const { snap, held } = keepOrder(a.snap, snapFor(g, a.qids));
      await api(`/api/admin/gr/asg/${id}`, { method: 'PUT', body: { snap } });
      const nos = held.map((q) => a.qids.indexOf(q) + 1).filter((x) => x > 0);
      toast(nos.length ? `정답을 다시 담고 다시 채점했어요. ${nos.join(', ')}번은 낸 뒤 보기 글이 바뀌어서 낼 때 정답 그대로 뒀어요. 직접 확인해 주세요.` : '지금 정답을 다시 담고 낸 답을 모두 다시 채점했어요.');
      load();
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const savePaper = async (uid) => {
    const txt = (paper[uid] || '').trim();
    const wrong = txt ? txt.split(/[^0-9]+/).map(Number).filter((x) => x >= 1 && x <= a.qids.length) : [];
    try {
      await api(`/api/admin/gr/asg/${id}/paper`, { method: 'POST', body: { user_id: uid, wrong } });
      setPaper((p) => ({ ...p, [uid]: undefined }));
      load();
    } catch (e) {
      toastErr(e);
    }
  };
  const cycle = async (uid, q, st) => {
    // 칸을 누르면: 자동 → 맞음 → 틀림 → 자동
    const r = byUser.get(uid);
    const t = r && r.answers && r.answers.t ? r.answers.t[q] : undefined;
    const v = t === undefined ? (st === 'o' ? 0 : 1) : t === 1 ? 0 : null;
    try {
      await api(`/api/admin/gr/asg/${id}/mark`, { method: 'POST', body: { user_id: uid, qid: q, v } });
      load();
    } catch (e) {
      toastErr(e);
    }
  };
  const close = async () => {
    await api(`/api/admin/gr/asg/${id}`, { method: 'PUT', body: { closed: !a.closed } }).catch(toastErr);
    load();
  };
  const del = async () => {
    if (!(await confirmBox({ title: `'${a.title}'을 이 반에서 지울까요?`, body: '학생 앱과 숙제 목록에서 사라져요. 학생들이 낸 답과 점수는 지우지 않고 학습 보고서와 반 분석(숙달도)에 남겨 둬요.', ok: '지우기', danger: true }))) return;
    await api(`/api/admin/gr/asg/${id}`, { method: 'DELETE' }).catch(toastErr);
    onBack();
  };
  return html`<div class="gr gr-asg">
    <div class="gr-ctop">
      <button type="button" class="btn ghost sm" onClick=${onBack}><${Icon} name="arrowLeft" size="sm" />낸 문제지</button>
      <div class="gr-asg-t"><b>${a.title}</b><span class="faint">${a.eval ? `${EVAL_NAME[a.eval] || '평가'}(한 번만 풀고, 정답은 마감 뒤에 보여요), ` : ''}${a.perq ? `학생마다 틀린 문제 (모두 ${a.n}문항)` : `${a.n}문항`}, ${a.mode === 'paper' ? '종이로 풀기' : '앱에서 풀기'}${a.due_at ? `, ${(dueLabel(a.due_at) || {}).text || ''}` : ''}${a.closed ? ', 마감' : ''}, 낸 학생 ${done.length}/${d.students.length}명</span></div>
      <span class="gr-sp"></span>
      ${a.set_id && html`<a class="btn secondary sm" href=${`/gprint.html#${a.set_id}/exam/a${a.id}`} target="_blank" rel="noopener"><${Icon} name="printer" size="sm" />인쇄</a>`}
      ${done.some((r) => Object.values(r.marks || {}).some((m) => qState(m) === 'x')) && html`<${Btn} size="sm" icon="rotate" onClick=${() => setRetest(true)} title="학생마다 이 문제지에서 틀린 문제만 모아 그 학생에게 다시 내요">틀린 문제 다시 내기</${Btn}>`}
      <${Btn} size="sm" busy=${busy === 'keys'} icon="refresh" onClick=${refreshKeys} title="정답 확인에서 고치거나 새로 만든 정답으로 다시 채점해요">정답 새로 담기</${Btn}>
      ${a.mode === 'app' && html`<${Btn} size="sm" kind="ghost" onClick=${close}>${a.closed ? '다시 열기' : '마감하기'}</${Btn}>`}
      <button type="button" class="btn ghost icon sm" aria-label="지우기" onClick=${del}><${Icon} name="trash" size="sm" /></button>
    </div>
    <p class="faint gr-help">채점 칸을 눌러 맞음, 틀림, 자동 채점을 바꿀 수 있어요. 노란 칸은 정답 확인이 필요한 문항이에요. 세모(△)는 아주 빠르게 골라 맞혔거나 같은 번호를 반복해 골라 확인이 필요한 문항이에요. 칸에서 풀이 시간과 이유를 볼 수 있어요.${a.perq ? ' 학생마다 자기가 틀린 문제만 풀어서, 그 학생이 받지 않은 문항은 빈칸이에요.' : ''}${a.mode === 'paper' ? ' 종이로 푼 학생은 틀린 번호를 쉼표나 띄어쓰기로 넣어요(다 맞으면 빈칸으로 저장).' : ''}</p>
    <div class="gr-grid-wrap"><table class="gr-grid">
      <thead><tr><th class="gr-gname">학생</th><th>점수</th><th title="답을 넣은 사이사이를 더한 시간이에요">푼 시간</th>${a.qids.map((q, i) => html`<th title=${(g.M.byId.get(q) || { cs: [] }).cs.map((c) => (g.M.C.get(c) || {}).label).join(', ')}>${i + 1}</th>`)}${a.mode === 'paper' ? html`<th class="gr-gpaper">틀린 번호</th>` : null}</tr></thead>
      <tbody>${d.students.map((s) => {
        const r = byUser.get(s.id);
        const sub = r && r.submitted_at;
        const mineQ = a.perq ? new Set(a.perq[String(s.id)] || []) : null; // 학생마다 다른 문항: 이 학생 문항만 칸
        const f = (sub && r.flags) || null;
        const sus = new Set((f && f.s) || []);
        const fast = new Set((f && f.r) || []);
        const tm = (sub && r.answers && r.answers.tm) || {};
        const notes = guessNotes(f);
        return html`<tr>
          <td class="gr-gname">${s.name}${s.school ? html`<small>${s.school}</small>` : null}${notes.length ? html`<div class="gr-gflags">${notes.map(([t, tip, tone]) => html`<span class=${`chip ${tone}`} title=${tip}>${t}</span>`)}</div>` : null}</td>
          <td class="num">${sub ? html`<b>${r.score}</b>/${r.total}${r.solid != null && r.solid < r.score ? html`<small class="gr-solid" title="찍기 의심 문항을 뺀 점수예요. 숙달은 이 점수로 봐요">확실 ${r.solid}</small>` : null}` : html`<span class="faint">-</span>`}</td>
          <td class="num gr-gsecs">${sub && r.secs ? fmtSecs(r.secs) : html`<span class="faint">-</span>`}</td>
          ${a.qids.map((q, i) => {
            if (mineQ && !mineQ.has(q)) return html`<td class="gr-c-none"></td>`;
            const st = sub ? qState(r.marks[q]) : '';
            const t = r && r.answers && r.answers.t && r.answers.t[q] !== undefined;
            const suspected = sus.has(q);
            const quick = fast.has(q);
            const g2 = suspected ? 'gr-c-s' : quick ? 'gr-c-r' : '';
            const details = [];
            if (tm[q]) details.push(`${tm[q]}초`);
            if (quick) details.push(suspected ? '아주 빠르게 골라 맞혔어요' : '아주 빠르게 골랐어요');
            else if (suspected) details.push(f.same ? '같은 번호를 반복해서 골랐는지 확인해 주세요' : '답을 고른 과정을 확인해 주세요');
            const stateText = { o: '맞음', x: '틀림', q: '확인 필요' }[st] || '채점 전';
            const tip = details.join(', ');
            const label = [`${s.name} ${i + 1}번`, stateText, ...details].join(', ');
            return html`<td class=${`gr-c-${st || 'n'} ${t ? 'gr-c-t' : ''} ${g2}`} title=${tip || undefined}>${sub ? html`<button type="button" onClick=${() => cycle(s.id, q, st)} aria-label=${label}>${st === 'o' ? (suspected ? '△' : '○') : st === 'x' ? '✕' : '?'}</button>` : ''}</td>`;
          })}
          ${a.mode === 'paper' ? html`<td class="gr-gpaper"><div class="gr-pin"><input class="input sm" value=${paper[s.id] !== undefined ? paper[s.id] : ''} placeholder=${sub ? '고치려면 다시 넣기' : '예: 3 7 12'} onInput=${(e) => setPaper((p) => ({ ...p, [s.id]: e.target.value }))} onKeyDown=${(e) => e.key === 'Enter' && savePaper(s.id)} />
            <button type="button" class="btn secondary sm" onClick=${() => savePaper(s.id)}>저장</button></div></td>` : null}
        </tr>`;
      })}
      <tr class="gr-gacc"><td class="gr-gname">정답률 %</td><td></td><td></td>${qAcc.map((v) => html`<td class=${v === null ? '' : v < 50 ? 'low' : v < 80 ? 'mid' : 'high'}>${v === null ? '' : `${v}`}</td>`)}${a.mode === 'paper' ? html`<td></td>` : null}</tr>
      </tbody></table></div>
    <${AsgConcepts} g=${g} a=${a} done=${done} />
    ${retest && html`<${RetestModal} g=${g} cls=${cls} asgId=${a.id} onClose=${() => setRetest(false)} onDone=${() => setRetest(false)} />`}
  </div>`;
}

// ------------------------------------------------------------ 틀린 문제 다시 내기 (오답 노트, 11/10)
// 학생마다 틀린 문제만 모아 문제지 하나로 내요(per_q: 학생마다 자기 문항만 보여요, 0025). 반 전체에서 열면 고른 기간의 문제지를 최근 것부터 보며
// 나중 문제지에서 맞힌 문항은 빼요. 자료실에서 지운 문제와 자료에 없는 문항도 빼요. 한 사람에 40문항까지 (최근에 틀린 것부터)
const RETEST_MAX = 40;
const RANGES = [[7, '최근 1주'], [14, '최근 2주'], [28, '최근 4주'], [0, '모두']];
const mdOf = (t) => `${new Date(t).getMonth() + 1}/${new Date(t).getDate()}`;
function RetestModal({ g, cls, asgId = null, onClose, onDone }) {
  const [d, setD] = useState(null);
  const [students, setStudents] = useState(null);
  const [days, setDays] = useState(14);
  const [off, setOff] = useState(() => new Set());
  const [title, setTitle] = useState(`틀린 문제 다시 풀기 ${mdOf(Date.now())}`);
  const [due, setDue] = useState(daysLater(3));
  const [noDue, setNoDue] = useState(false);
  const [step, setStep] = useState('');
  useEffect(() => {
    g.needKeys();
    api(`/api/admin/gr/asg/marks?class_id=${cls.id}`)
      .then((r) => setD({ list: r.list.map((x) => ({ ...x, q: JSON.parse(x.qids || '[]') })), mk: new Map(r.marks.map((m) => [`${m.asg_id}:${m.user_id}`, JSON.parse(m.marks || '{}')])) }))
      .catch(toastErr);
    api(`/api/admin/students?class_id=${cls.id}`).then((r) => setStudents(r.students || [])).catch(toastErr);
  }, [cls.id]);
  const ready = !!(d && students && g.keys);
  const since = Date.now() / 1000 - days * 86400;
  const sheets = d ? d.list.filter((x) => (asgId ? x.id === asgId : !days || x.created_at >= since)) : [];
  const wrongOf = (uid) => {
    const seen = new Set();
    const out = [];
    for (const sh of sheets) {
      const mk = d.mk.get(`${sh.id}:${uid}`);
      if (!mk) continue;
      for (const q of sh.q) {
        const st = qState(mk[q]);
        if (seen.has(q) || !st || st === 'q') continue;
        seen.add(q);
        const item = g.M.byId.get(q);
        if (st === 'x' && item && canPickGrammarQuestion(q) && !isDel(g.cur, item)) out.push(q);
      }
    }
    return out;
  };
  const rows = ready ? students.map((s) => ({ s, qids: wrongOf(s.id) })) : [];
  const send = rows.filter((r) => r.qids.length && !off.has(r.s.id));
  const flip = (id) => setOff((o) => {
    const n = new Set(o);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  // 문제지 하나에 학생마다 자기 문항(per). 문항이 모두 300개를 넘으면 학생을 나눠 문제지를 더 만들어요
  const go2 = async () => {
    if (!send.length) return toast('다시 낼 학생을 골라 주세요.', 'err');
    const name = title.trim() || '틀린 문제 다시 풀기';
    const packs = [];
    for (const r of send) {
      const qids = r.qids.slice(0, RETEST_MAX);
      let pk = packs.find((x) => new Set([...x.all, ...qids]).size <= 300);
      if (!pk) packs.push((pk = { all: new Set(), per: {}, ids: [] }));
      qids.forEach((q) => pk.all.add(q));
      pk.per[r.s.id] = qids;
      pk.ids.push(r.s.id);
    }
    const sent = [];
    try {
      for (let i = 0; i < packs.length; i++) {
        setStep(packs.length > 1 ? `내는 중 ${i + 1}/${packs.length}` : '내는 중');
        const pk = packs[i];
        // 문항 차례: 처음 넣은 차례(학생마다 최근에 틀린 것부터)
        const qids = [...pk.all];
        await api('/api/admin/gr/asg', { method: 'POST', body: { class_ids: [cls.id], per: pk.per, title: packs.length > 1 ? `${name} ${i + 1}` : name, qids, mode: 'app', due_at: noDue ? 0 : endOfDay(due), snap: snapFor(g, qids) } });
        sent.push(...pk.ids);
      }
      toast(`${sent.length}명에게 자기가 틀린 문제를 다시 냈어요. 학생 앱에 바로 보여요.`);
      setStep('');
      onDone();
    } catch (e) {
      toastErr(e);
      // 이미 낸 학생은 빼 두어요 (다시 누르면 남은 학생만 내요)
      setOff((o) => new Set([...o, ...sent]));
      setStep('');
    }
  };
  const one = asgId && sheets[0];
  return html`<${Modal} title="틀린 문제 다시 내기" onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>그만두기</${Btn}><${Btn} kind="primary" icon="send" busy=${!!step} disabled=${!ready || !send.length} onClick=${go2}>${step || `${send.length}명에게 내기`}</${Btn}>`}>
    ${!ready ? html`<${Skel} h=${200} />` : html`
      <p class="hint" style="margin-top:0">문제지 하나로 내고, 학생마다 자기가 틀린 문제만 앱에 나와요. 다시 풀면 바로 채점돼요.${one ? '' : ' 나중에 다시 풀어 맞힌 문제는 빼요.'} 한 사람에 ${RETEST_MAX}문항까지 담아요.</p>
      ${one ? html`<div class="field"><label>문제지</label><div class="faint">${one.title}</div></div>`
        : html`<div class="field"><label>어느 문제지에서</label><${Seg} value=${days} options=${RANGES} onChange=${setDays} label="기간" />
          <div class="hint">이 기간에 낸 문제지 ${sheets.length}개를 봐요.</div></div>`}
      <div class="field"><label>받을 학생</label><div class="lec-pick"><div class="lp-list lp-short">${rows.map((r) => {
        const on = r.qids.length > 0 && !off.has(r.s.id);
        return html`<label class=${`lp-row ${on ? 'on' : ''}`}><input type="checkbox" checked=${on} disabled=${!r.qids.length} onChange=${() => flip(r.s.id)} />
          <span class="lp-tx"><span class="lp-t">${r.s.name}${r.s.school ? html` <small class="faint">${r.s.school}</small>` : null}</span>
          <span class="lp-src">${r.qids.length ? `틀린 문제 ${r.qids.length}개${r.qids.length > RETEST_MAX ? `, 최근 ${RETEST_MAX}개만 담아요` : ''}` : '다시 낼 틀린 문제가 없어요'}</span></span></label>`;
      })}</div></div></div>
      <${Field} label="문제지 이름"><input class="input" value=${title} maxlength="60" onInput=${(e) => setTitle(e.target.value)} /></${Field}>
      <${DuePicker} due=${due} setDue=${setDue} noDue=${noDue} setNoDue=${setNoDue} />`}
  </${Modal}>`;
}

// 이 문제지의 개념별 정답률 (문항이 다룬 개념마다, 반 전체)
function AsgConcepts({ g, a, done }) {
  const rows = conceptRows(g.M, a.qids, a.snap, done.map((r) => r.marks));
  if (!rows.length) return null;
  return html`<section class="panel gr-cstat"><h4>개념별 정답률</h4>${rows.slice(0, 20).map((r) => html`<div class="gr-crow"><span>${r.label}</span><${Bar} value=${r.pct} thin tone=${r.pct < 50 ? 'rose' : ''} /><b class="num">${r.pct}%</b><small class="faint">${r.n}문항</small></div>`)}</section>`;
}

// 문제지를 냈을 때 담은 개념마다 맞힌 비율.
function conceptRows(M, qids, snap, marks) {
  const acc = new Map();
  for (const mk of marks) {
    for (const q of qids) {
      const s = qState(mk[q]);
      if (s !== 'o' && s !== 'x') continue;
      const tags = snap?.[q]?.cs ?? M.byId.get(q)?.cs;
      if (!Array.isArray(tags)) continue;
      for (const c of tags) {
        const x = acc.get(c) || { o: 0, n: 0 };
        x.n++;
        if (s === 'o') x.o++;
        acc.set(c, x);
      }
    }
  }
  return [...acc.entries()].map(([c, x]) => ({ id: c, label: (M.C.get(c) || {}).label || c, pct: Math.round((x.o / x.n) * 100), n: x.n })).filter((r) => r.n >= 1).sort((a, b) => a.pct - b.pct || b.n - a.n);
}

// ------------------------------------------------------------ 개념별 숙달도
function ClassStats({ g, cls }) {
  const [d, setD] = useState(null);
  const [who, setWho] = useState('');
  const [students, setStudents] = useState([]);
  useEffect(() => {
    api(`/api/admin/gr/asg/marks?class_id=${cls.id}&cs=1`).then(setD).catch(toastErr);
    api(`/api/admin/students?class_id=${cls.id}`).then((r) => setStudents(r.students || [])).catch(() => {});
  }, [cls.id]);
  if (!d) return html`<${Skel} h=${240} />`;
  const ev = eventsFromMarks(d.marks, d.qs);
  const doneQ = new Set(d.list.flatMap((x) => JSON.parse(x.qids || '[]')));
  const users = [...ev.keys()];
  const nameOf = (uid) => (students.find((s) => s.id === uid) || {}).name || `학생 ${uid}`;
  users.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko'));
  // 개념 차례는 문법 지도 차례 그대로
  const rank = new Map(g.M.cat.concepts.map((c, i) => [c.id, i]));
  const concepts = [...new Set(users.flatMap((u) => [...ev.get(u).keys()]))].filter((c) => g.M.C.get(c)).sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
  const label = (c) => (g.M.C.get(c) || {}).label || c;
  const lv = (u, c) => levelOf((ev.get(u) || new Map()).get(c) || []);
  const clinic = (ids, title) => {
    // 고른 개념마다 아직 안 낸 문항(그 개념만 다룬 것, 지우지 않은 것)을 4개씩 담아요
    const out = [];
    for (const c of ids) {
      const pool = (g.M.byConcept.get(c) || []).filter((q) => !doneQ.has(q.id) && !REBUILT.has(q.id) && !isDel(g.cur, q) && q.basis !== 'mixed_unit_scope' && g.M.pure(c, q.cs));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      out.push(...pool.slice(0, 4).map((q) => q.id));
    }
    if (!out.length) return toast('그 개념에 남은 문제가 없어요.', 'err');
    const n = addToCart(out);
    setCart({ title });
    toast(`개념 ${ids.length}개에서 ${n}문항을 담았어요. 문법 지도에서 차례를 정하고 만들어요.`);
    go('/grammar');
  };
  const legend = html`<div class="gr-lv-legend">${['firm', 'ok', 'check', 'work', 'weak', 'few'].map((k) => html`<span><i class=${`gr-lv ${k}`}>${LEVELS[k][1]}</i>${LEVELS[k][0]}</span>`)}
    <span class="faint">찍은 것 같은 문항(읽기 어려울 만큼 빨리 고른 것)은 맞힌 것으로 치지 않아요. 다른 날에도 맞혀야 완전 숙달이에요.</span></div>`;
  const pickWho = html`<div class="gr-filters"><select class="input sm" value=${who} onChange=${(e) => setWho(e.target.value)} aria-label="학생">
    <option value="">반 전체 (한눈에)</option>${users.map((u) => html`<option value=${u}>${nameOf(u)}</option>`)}</select>
    <span class="faint">낸 문제지 ${d.list.length}개로 개념마다 숙달을 봐요. 개념은 문항이 다룬 세부 개념마다 셈해요.</span></div>`;
  if (!concepts.length) return html`<div class="gr-cstats">${pickWho}<div class="panel"><${Empty} icon="chart" title="아직 셀 답이 없어요">학생들이 문제지를 내면 개념별 숙달도가 쌓여요.</${Empty}></div></div>`;
  // ---------------- 학생 한 명: 개념마다 한 줄 (약한 것부터)
  if (who) {
    const u = Number(who);
    const rows = concepts.map((c) => ({ c, ...lv(u, c) })).filter((r) => r.lv).sort((a, b) => LEVEL_ORDER.indexOf(a.lv) - LEVEL_ORDER.indexOf(b.lv) || a.pct - b.pct);
    const need = rows.filter((r) => ['weak', 'work', 'check'].includes(r.lv));
    const cnt = (k) => rows.filter((r) => r.lv === k).length;
    return html`<div class="gr-cstats">${pickWho}${legend}
      <section class="panel gr-weak" style="border-color:var(--line)"><div><b>${nameOf(u)}</b><span class="faint">완전 숙달 ${cnt('firm')}, 숙달 ${cnt('ok')}, 확인 필요 ${cnt('check')}, 연습 중 ${cnt('work')}, 취약 ${cnt('weak')}</span></div>
        ${need.length > 0 && html`<div class="gr-chips">${need.slice(0, 8).map((r) => html`<a class="gr-chip" href=${`#/grammar/c/${r.c}`}><i class=${`gr-lv ${r.lv}`}>${LEVELS[r.lv][1]}</i>${label(r.c)}</a>`)}</div>
          <${Btn} kind="primary" size="sm" icon="sparkles" onClick=${() => clinic(need.slice(0, 8).map((r) => r.c), `${nameOf(u)} 보충 문제`)}>약한 개념과 확인 필요한 개념으로 보충 문제지 담기</${Btn}>`}</section>
      <section class="panel gr-cstat">${rows.map((r) => html`<div class="gr-crow lv"><a href=${`#/grammar/c/${r.c}`}>${label(r.c)}</a>
        <span class=${`gr-lv-chip ${r.lv}`}>${LEVELS[r.lv][0]}</span><${Bar} value=${r.pct} thin tone=${r.pct < 50 ? 'rose' : ''} />
        <b class="num">${r.solid}/${r.n}</b><small class="faint">${r.why || (r.o > r.solid ? `맞힌 ${r.o}개 가운데 ${r.o - r.solid}개는 빨리 골랐어요` : '')}</small></div>`)}</section>
    </div>`;
  }
  // ---------------- 반 전체: 학생 × 개념 한눈에
  const classNeed = concepts.map((c) => ({ c, n: users.filter((u) => ['weak', 'work'].includes((lv(u, c) || {}).lv)).length, t: users.filter((u) => lv(u, c)).length })).filter((x) => x.n > 0 && x.n / x.t >= 0.4).sort((a, b) => b.n / b.t - a.n / a.t).slice(0, 6);
  return html`<div class="gr-cstats">${pickWho}${legend}
    ${classNeed.length > 0 && html`<section class="panel gr-weak"><div><b>반이 약한 개념</b><span class="faint">푼 학생의 40% 이상이 연습 중이거나 취약이에요</span></div>
      <div class="gr-chips">${classNeed.map((x) => html`<a class="gr-chip" href=${`#/grammar/c/${x.c}`}>${label(x.c)}<small class="num">${x.n}/${x.t}명</small></a>`)}</div>
      <${Btn} kind="primary" size="sm" icon="sparkles" onClick=${() => clinic(classNeed.map((x) => x.c), `${cls.name} 보충 문제`)}>보충 문제지 담기</${Btn}></section>`}
    <div class="gr-grid-wrap"><table class="gr-grid gr-lvgrid">
      <thead><tr><th class="gr-gname">학생</th><th title="숙달과 완전 숙달인 개념 수">숙달</th>${concepts.map((c) => html`<th title=${label(c)}><a href=${`#/grammar/c/${c}`}>${label(c)}</a></th>`)}</tr></thead>
      <tbody>${users.map((u) => {
        const ls = concepts.map((c) => lv(u, c));
        const got = ls.filter(Boolean);
        return html`<tr><td class="gr-gname"><button type="button" class="btn link" onClick=${() => setWho(String(u))}>${nameOf(u)}</button></td>
          <td class="num"><b>${got.filter((x) => x.lv === 'ok' || x.lv === 'firm').length}</b>/${got.length}</td>
          ${ls.map((x, i) => (x ? html`<td class=${`gr-lvc ${x.lv}`} title=${`${label(concepts[i])}: ${LEVELS[x.lv][0]}, 확실히 맞힌 ${x.solid}/${x.n}${x.why ? `. ${x.why}` : ''}`}>${LEVELS[x.lv][1]}</td>` : html`<td class="gr-lvc none"></td>`))}</tr>`;
      })}
      <tr class="gr-gacc"><td class="gr-gname">숙달한 학생</td><td></td>${concepts.map((c) => {
        const t = users.filter((u) => lv(u, c)).length;
        const k = users.filter((u) => ['ok', 'firm'].includes((lv(u, c) || {}).lv)).length;
        return html`<td class=${!t ? '' : k / t < 0.5 ? 'low' : k / t < 0.8 ? 'mid' : 'high'}>${t ? `${k}/${t}` : ''}</td>`;
      })}</tr></tbody></table></div>
    <p class="faint gr-help">학생 이름을 누르면 그 학생의 개념마다 까닭까지 보여요. 칸에 마우스를 올리면 맞힌 수와 까닭이 나와요.</p>
  </div>`;
}
