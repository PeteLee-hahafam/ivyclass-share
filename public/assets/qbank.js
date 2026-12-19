// 기출·변형 문제 모음 (11/24 원장님): 내신 기출·변형 문제 PDF 를 올리면 문항으로 나누고, 어느 모의고사 몇 번 지문인지 찾아 모아 둬요
// - 나누기: PDF 글자를 읽어 학원 PC 엔진(Claude)에게 문항 JSON 으로 나눠 달라고 해요 (스캔본은 글자가 없어서 못 해요)
// - 분류: 기출 문제 은행의 지문과 네 낱말씩 겹치는 정도를 이 화면에서 비교해요. 못 찾으면 '분류 안 됨'으로 두고 직접 골라요
// - 꺼내 쓰기: 시험 만들기의 '기출 번호 더하기'(MockPicker, MockPoolCard)
// 주소: #/exams/qbank
import { html, useState, useEffect, api, Icon, Btn, Field, Modal, Empty, Skel, toast, toastErr, confirmBox, fmtDate, go, useAsync } from './ui.js';
import { QuizItem, AREA, CIRC } from './quizview.js';
import { readPdf, looksScanned, isPdf } from './voca/import.js';
import { sample } from './voca/tools.js';

export const ORIGINS = [['school', '내신 기출'], ['variant', '변형 문제'], ['other', '기타']];
const ORIGIN_NAME = Object.fromEntries(ORIGINS);
const MAX_PAGES = 60;
const CHUNK = 6000;
const examLabel = (e) => (e.grade === 3 && e.month === 11 ? `${e.year + 1}학년도 수능` : `${e.year}년 고${e.grade} ${e.month}월`);
const noLabel = (it) => (it.no2 ? `${it.no}~${it.no2}` : `${it.no}`);
const areaName = (it) => (it.type === 'sa' ? '서술형' : AREA[it.area] || '객관식');
const hasAnswer = (d) => (d.type === 'mc' ? Number.isInteger(d.answer) : !!(d.answer && String(d.answer).trim()));

// ---------------------------------------------------------------- 기출 지문 모음과 비교
let indexP = null;
export function loadIndex() {
  if (!indexP) indexP = api('/api/admin/qbank/index').then((d) => buildIndex(d.items)).catch((e) => { indexP = null; throw e; });
  return indexP;
}
const words = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/\([a-e]\)|[①-⑤]|\([A-E]\)/g, ' ').replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function shingles(t) {
  const w = words(t);
  const out = new Set();
  for (let i = 0; i + 4 <= w.length; i++) out.add(hash(w.slice(i, i + 4).join(' ')));
  return out;
}
function buildIndex(items) {
  const inv = new Map();
  const byId = new Map();
  for (const it of items) {
    byId.set(it.id, it);
    for (const h of shingles(it.t)) {
      const l = inv.get(h);
      if (l) l.push(it.id);
      else inv.set(h, [it.id]);
    }
    delete it.t;
  }
  const exams = [];
  const seen = new Map();
  for (const it of items) {
    if (!seen.has(it.exam)) {
      const e = { exam: it.exam, grade: it.grade, year: it.year, month: it.month, items: [] };
      seen.set(it.exam, e);
      exams.push(e);
    }
    seen.get(it.exam).items.push(it);
  }
  return { inv, byId, exams };
}
// 글 하나의 후보: [{id, score(0~100)}] 많이 겹친 차례로 셋까지
export function classify(idx, text) {
  const sh = shingles(text);
  if (sh.size < 6) return [];
  const hits = new Map();
  for (const h of sh) for (const id of idx.inv.get(h) || []) hits.set(id, (hits.get(id) || 0) + 1);
  return [...hits.entries()].filter(([, n]) => n >= 4).map(([id, n]) => ({ id, score: Math.round((n / sh.size) * 100) })).sort((a, b) => b.score - a.score).slice(0, 3);
}
const MATCH_AT = 24;

// ---------------------------------------------------------------- PDF → 문항
// 문항 시작 줄에서 자르기 ('[1~3]', '12.', '12)')
function chunks(text) {
  const out = [];
  let rest = text;
  while (rest.length > CHUNK) {
    const head = rest.slice(0, CHUNK);
    const re = /\n\s*(\[\s*\d{1,2}\s*[~∼-]\s*\d{1,2}\s*\]|\d{1,2}\s*[.)．])/g;
    let cut = -1;
    let m;
    while ((m = re.exec(head))) if (m.index > CHUNK * 0.4) cut = m.index;
    if (cut < 0) cut = head.lastIndexOf('\n') > CHUNK * 0.5 ? head.lastIndexOf('\n') : CHUNK;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.trim()) out.push(rest);
  return out;
}
const PROMPT = (part, i, n) => `아래는 고등학교 영어 시험지(내신 기출 또는 변형 문제) PDF 에서 뽑은 글자예요 (${n}조각 중 ${i + 1}번째). 문항으로 나눠 주세요.
- 지문(영어 글)은 passages 에 한 번만 넣고, 문항의 p 에 그 차례(0부터)를 써요. 여러 문항이 같은 지문을 쓰면 같은 p 를 써요.
- 이 조각 맨 앞 문항이 앞 조각의 지문을 쓰면 p 는 -1, 지문이 없는 문항(어휘·문법 단독 문항)은 p 는 null.
- 지문은 시험지에 찍힌 그대로 옮겨요. (A), (a), ①~⑤ 표시, 빈칸(____)도 그대로. 줄바꿈 하이픈과 쪽 번호, 머리글은 빼요.
- q: 발문(한국어 물음). extra: 그 문항에만 붙은 글(<보기>, 주어진 문장, 요약문 등), 없으면 "".
- type: 객관식 "mc", 서술형 "sa". 객관식 choices 는 보기 글만 (번호 기호 빼고) 차례대로. 보기가 지문 안의 ①~⑤ 자리면 ["①","②","③","④","⑤"].
- answer: 시험지에 정답이 있으면 객관식은 1~5 번호, 서술형은 답 글. 없으면 null. 해설이 있으면 why 에 짧게.
- area: purpose, gist, topic, title, detail, refer, grammar, vocab, meaning, blank, order, insert, irrelevant, summary, infer, translate, content 중 하나.
- 서술형 kind: word(단어 쓰기), form(형태 바꾸기), blank(빈칸 채우기), refer(가리키는 말) 중 하나.
- 정답표(빠른 정답)가 보이면 answers 에 {"문항 번호": "정답"} 으로 모두 넣어요.
- no: 시험지의 문항 번호(숫자).
답 모양: {"passages": ["..."], "items": [{"no": 1, "p": 0, "q": "...", "extra": "", "type": "mc", "choices": ["..."], "answer": 3, "area": "blank", "kind": null, "why": ""}], "answers": {}}

--- 시험지 글 ---
${part}`;

const toIdx = (a, n) => {
  const s = String(a ?? '').trim();
  if (!s) return null;
  const c = '①②③④⑤'.indexOf(s.charAt(0));
  if (c >= 0) return c < n ? c : null;
  const k = parseInt(s, 10);
  return k >= 1 && k <= n ? k - 1 : null;
};
async function splitPdf(file, onStep) {
  onStep('PDF 글자를 읽는 중');
  const { pages, total } = await readPdf(file, MAX_PAGES);
  if (looksScanned(pages)) throw new Error('글자를 읽을 수 없는 PDF 예요 (스캔본). 한글이나 워드에서 PDF 로 저장한 파일을 올려 주세요.');
  const parts = chunks(pages.join('\n\n'));
  const out = [];
  const answers = {};
  let lastPassage = '';
  const broken = [];
  for (let i = 0; i < parts.length; i++) {
    onStep(`문항으로 나누는 중 (${i + 1}/${parts.length}), 학원 PC 엔진이 Claude 에게 묻고 있어요`);
    const r = (await sample.json(PROMPT(parts[i], i, parts.length), { modelTier: 'default' })) || {};
    const ps = Array.isArray(r.passages) ? r.passages.map((p) => String(p || '').trim()) : [];
    for (const x of Array.isArray(r.items) ? r.items : []) {
      if (!x || !x.q) continue;
      const passage = x.p === -1 ? lastPassage : Number.isInteger(x.p) && ps[x.p] ? ps[x.p] : '';
      const extra = String(x.extra || '').trim();
      const type = x.type === 'sa' ? 'sa' : 'mc';
      const choices = type === 'mc' ? (Array.isArray(x.choices) ? x.choices.map((c) => String(c || '').trim()) : []) : [];
      // 빈 보기가 있으면 정답 번호가 밀릴 수 있어서 그 문항만 빼고 알려요 (GPT PR581: 빈 보기를 지우면 다른 보기가 정답이 돼요)
      if (choices.some((c) => !c)) { broken.push(x.no || '?'); continue; }
      const d = { type, area: AREA[x.area] ? x.area : 'content', q: String(x.q).trim(), text: [extra, passage].filter(Boolean).join('\n\n') };
      if (type === 'mc') Object.assign(d, { choices: choices.length >= 2 ? choices : CIRC.slice(0, 5), answer: toIdx(x.answer, choices.length >= 2 ? choices.length : 5) });
      else Object.assign(d, { kind: ['word', 'form', 'blank', 'refer'].includes(x.kind) ? x.kind : 'word', answer: x.answer == null ? '' : String(x.answer).trim() });
      if (x.why) d.why = String(x.why).trim();
      out.push({ no: parseInt(x.no, 10) || null, passage, data: d });
    }
    if (ps.length) lastPassage = ps[ps.length - 1];
    if (r.answers && typeof r.answers === 'object') Object.assign(answers, r.answers);
  }
  // 정답표로 빈 정답 채우기
  for (const q of out) {
    const a = q.no != null ? answers[q.no] ?? answers[String(q.no)] : null;
    if (a == null || hasAnswer(q.data)) continue;
    if (q.data.type === 'mc') q.data.answer = toIdx(a, q.data.choices.length);
    else q.data.answer = String(a).trim();
  }
  return { items: out, total, read: pages.length, broken };
}

// ---------------------------------------------------------------- 기출 번호 고르기 (한 칸)
function MockSlot({ idx, value, cands, onChange }) {
  const [manual, setManual] = useState(false);
  const cur = value ? idx.byId.get(value) : null;
  const [exam, setExam] = useState(cur ? cur.exam : '');
  const opts = [...(cands || [])];
  if (value && !opts.some((c) => c.id === value)) opts.unshift({ id: value });
  const pick = (v) => {
    if (v === 'manual') return setManual(true);
    setManual(false);
    onChange(v ? Number(v) : null);
  };
  const ex = idx.exams.find((e) => e.exam === exam);
  return html`<div class="qb-slot">
    <select class="input sm" value=${manual ? 'manual' : value || ''} onChange=${(e) => pick(e.target.value)} aria-label="어느 기출 번호인지">
      ${opts.map((c) => { const it = idx.byId.get(c.id); return it && html`<option value=${c.id}>${it.source}${c.score != null ? ` (${c.score}% 겹침)` : ''}</option>`; })}
      <option value="">분류 안 됨</option>
      <option value="manual">다른 번호 고르기…</option>
    </select>
    ${manual && html`<select class="input sm" value=${exam} onChange=${(e) => setExam(e.target.value)} aria-label="시험">
        <option value="">시험 고르기</option>${idx.exams.map((e) => html`<option value=${e.exam}>${examLabel(e)}</option>`)}</select>
      ${ex && html`<select class="input sm" value="" onChange=${(e) => { if (e.target.value) { onChange(Number(e.target.value)); setManual(false); } }} aria-label="번호">
        <option value="">번호</option>${ex.items.map((it) => html`<option value=${it.id}>${noLabel(it)}번</option>`)}</select>`}`}
  </div>`;
}

function AnswerSlot({ d, onChange }) {
  if (d.type === 'mc') {
    return html`<select class=${`input sm ${hasAnswer(d) ? '' : 'qb-need'}`} value=${Number.isInteger(d.answer) ? d.answer : ''} aria-label="정답"
      onChange=${(e) => onChange({ ...d, answer: e.target.value === '' ? null : Number(e.target.value) })}>
      <option value="">정답 없음</option>${d.choices.map((c, k) => html`<option value=${k}>정답 ${CIRC[k] || k + 1}</option>`)}</select>`;
  }
  return html`<input class=${`input sm ${hasAnswer(d) ? '' : 'qb-need'}`} value=${d.answer || ''} placeholder="서술형 정답" aria-label="서술형 정답"
    onChange=${(e) => onChange({ ...d, answer: e.target.value })} />`;
}

// 문항 한 줄 (나눈 직후 확인, 묶음 보기에서 같이 써요)
function QRow({ i, d, idx, mock, cands, onMock, onData, extra, checked, onCheck }) {
  const [open, setOpen] = useState(false);
  return html`<li class=${`pq ${checked === false ? 'qb-off' : ''}`}>
    <div class="pq-row">
      <div class="pq-h">${onCheck && html`<input type="checkbox" checked=${checked} onChange=${onCheck} aria-label="저장할 문항" />`}
        <span class="pq-n num">${i}</span>
        <span class="pq-b"><span class="pq-q"><span class="chip">${areaName(d)}</span>${!hasAnswer(d) && html`<span class="chip rose">정답 없음</span>`}<span class="pq-s">${d.q}</span></span>
          <span class="pq-c ellipsis">${(d.text || '').slice(0, 140)}</span></span></div>
      <button class="btn ghost icon sm" aria-label="문제 자세히 보기" aria-expanded=${open} onClick=${() => setOpen(!open)}><${Icon} name=${open ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
    </div>
    <div class="qb-ctl"><${MockSlot} idx=${idx} value=${mock} cands=${cands} onChange=${onMock} /><${AnswerSlot} d=${d} onChange=${onData} />${extra}</div>
    ${open && html`<div class="pq-full"><${QuizItem} it=${{ ...d, answer: hasAnswer(d) ? d.answer : d.type === 'mc' ? -1 : '' }} i=${i - 1} mode="key" /></div>`}
  </li>`;
}

// ---------------------------------------------------------------- 문제 모음 화면
export function QBankPage() {
  const [idx, setIdx] = useState(null);
  const [idxErr, setIdxErr] = useState('');
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('school');
  const [step, setStep] = useState('');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const sets = useAsync(() => api('/api/admin/qbank/sets'), [tick]);
  const [openSet, setOpenSet] = useState(null);
  const setKey = (s) => `${s.origin}\u0000${s.set_name}`;
  useEffect(() => {
    loadIndex().then(setIdx).catch((e) => setIdxErr(e.message || '기출 지문을 불러오지 못했어요'));
  }, []);

  const pickFile = (f) => {
    if (!f) return;
    if (!isPdf(f)) return toast(/\.hwpx?$/i.test(f.name) ? '한글 파일은 한글에서 PDF 로 저장해서 올려 주세요' : 'PDF 파일을 올려 주세요', 'err');
    setFile(f);
    if (!name) setName(f.name.replace(/\.pdf$/i, '').slice(0, 80));
  };
  const run = async () => {
    setBusy(true);
    setRows(null);
    try {
      const ix = idx || (await loadIndex());
      const r = await splitPdf(file, setStep);
      if (!r.items.length) throw new Error('문항을 찾지 못했어요. 시험지 PDF 가 맞는지 확인해 주세요.');
      setRows(r.items.map((x) => {
        const cands = classify(ix, x.passage || x.data.text);
        const top = cands[0];
        return { ...x, cands, mock: top && top.score >= MATCH_AT ? top.id : null, score: top ? top.score : 0, on: true };
      }));
      if (r.broken.length) toast(`${r.broken.join(', ')}번은 보기를 다 읽지 못해 뺐어요. 원본을 보고 다시 올리거나 시험 만들 때 따로 넣어 주세요`, 'err');
      if (r.total > r.read) toast(`앞 ${r.read}쪽만 읽었어요. 나머지는 PDF 를 나눠서 올려 주세요`, 'err');
    } catch (e) {
      toastErr(e);
    }
    setStep('');
    setBusy(false);
  };
  const patch = (i, p) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const save = async () => {
    const list = rows.filter((r) => r.on);
    setBusy(true);
    try {
      let saved = 0;
      for (let i = 0; i < list.length; i += 100) {
        const part = list.slice(i, i + 100).map((r) => ({ mock_id: r.mock, no: r.no, score: r.mock ? (r.cands.find((c) => c.id === r.mock) || {}).score || 0 : 0, data: r.data }));
        const res = await api('/api/admin/qbank/items', { method: 'POST', body: { set_name: name.trim(), origin, items: part } });
        saved += res.saved;
      }
      toast(`${saved}문항을 모았어요`);
      setRows(null);
      setFile(null);
      setName('');
      setOpenSet(`${origin}\u0000${name.trim()}`);
      setTick(tick + 1);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const on = rows ? rows.filter((r) => r.on) : [];
  const sorted = on.filter((r) => r.mock).length;
  const noAns = on.filter((r) => !hasAnswer(r.data)).length;
  const list = sets.data ? sets.data.sets : [];

  return html`<div class="page">
    <button class="crumb" onClick=${() => go('/exams')}><${Icon} name="chevronLeft" size="sm" />시험</button>
    <div class="ph"><div><h1>기출·변형 문제 모음</h1><div class="sub">내신 기출이나 변형 문제 PDF 를 올리면 문항으로 나눠, 어느 모의고사 몇 번 지문인지 찾아 모아 둬요. 시험 만들기에서 '기출 번호 더하기'로 번호마다 꺼내 써요.</div></div></div>
    ${idxErr && html`<div class="notice rose" style="margin-bottom:16px"><${Icon} name="alert" /><div>${idxErr}</div></div>`}
    <section class="panel"><div class="panel-h"><h2>문제 넣기</h2></div>
      <div class="panel-b stack">
        <div class="qb-up">
          <label class="btn soft"><${Icon} name="upload" />${file ? file.name : 'PDF 고르기'}<input type="file" accept="application/pdf,.pdf,.hwp,.hwpx" class="sr" onChange=${(e) => pickFile(e.target.files[0])} /></label>
          <${Field} label="묶음 이름"><input value=${name} maxlength="80" placeholder="예: ○○고 1학년 1학기 중간" onInput=${(e) => setName(e.target.value)} /></${Field}>
          <${Field} label="종류"><select value=${origin} onChange=${(e) => setOrigin(e.target.value)}>${ORIGINS.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select></${Field}>
        </div>
        <p class="faint" style="margin:0;font-size:12.5px">한글(HWP) 파일은 한글에서 'PDF 로 저장'한 뒤 올려 주세요. 스캔한 PDF 는 글자가 없어 나눌 수 없어요. 나누기는 학원 PC 엔진이 Claude 에게 물어서 해요 (10쪽에 1~3분쯤).</p>
        <div class="row" style="gap:8px"><${Btn} kind="primary" icon="sparkles" busy=${busy && !rows} disabled=${!file || !name.trim() || busy} onClick=${run}>문항으로 나누고 분류하기</${Btn}>
          ${step && html`<span class="muted" style="font-size:13.5px">${step}</span>`}</div>
      </div></section>

    ${rows && idx && html`<section class="panel" style="margin-top:18px"><div class="panel-h"><h2>나눈 문항 확인</h2><span class="count num">${rows.length}문항</span></div>
      <div class="panel-b stack sm">
        <p class="muted" style="margin:0;font-size:13.5px">기출 번호를 찾은 문항 <b class="num">${sorted}</b>개, 못 찾은 문항 <b class="num">${on.length - sorted}</b>개${noAns ? html`, 정답이 없는 문항 <b class="num">${noAns}</b>개` : ''}. 틀린 번호는 고쳐 주세요. 정답이 없는 문항은 모아 두지만 시험에는 못 담아요.</p>
        <ul class="pool-list">${rows.map((r, i) => html`<${QRow} key=${i} i=${r.no || i + 1} d=${r.data} idx=${idx} mock=${r.mock} cands=${r.cands}
          checked=${r.on} onCheck=${() => patch(i, { on: !r.on })} onMock=${(v) => patch(i, { mock: v })} onData=${(d) => patch(i, { data: d })} />`)}</ul>
        <div class="row" style="gap:8px;justify-content:flex-end"><${Btn} onClick=${() => setRows(null)}>취소</${Btn}>
          <${Btn} kind="primary" icon="check" busy=${busy} disabled=${!on.length} onClick=${save}>${on.length}문항 모으기</${Btn}></div>
      </div></section>`}

    <section class="panel" style="margin-top:18px"><div class="panel-h"><h2>모아 둔 문제</h2>${list.length > 0 && html`<span class="count num">${list.reduce((s, x) => s + x.n, 0)}문항</span>`}</div>
      ${sets.loading && !sets.data ? html`<div class="panel-b"><${Skel} h=${60} /></div>`
        : list.length ? html`<ul class="rows">${list.map((s) => html`<li class="qb-set">
            <div class="row click" style="gap:8px" onClick=${() => setOpenSet(openSet === setKey(s) ? null : setKey(s))}>
              <${Icon} name=${openSet === setKey(s) ? 'chevronUp' : 'chevronDown'} size="sm" />
              <b class="ellipsis" style="min-width:0">${s.set_name}</b><span class="chip">${ORIGIN_NAME[s.origin] || s.origin}</span>
              <span class="spacer"></span><span class="faint num" style="font-size:13px">${s.n}문항${s.unsorted ? `, 분류 안 됨 ${s.unsorted}` : ''}, ${fmtDate(s.created_at)}</span></div>
            ${openSet === setKey(s) && idx && html`<${SetItems} set=${s.set_name} origin=${s.origin} idx=${idx} onGone=${() => { setOpenSet(null); setTick(tick + 1); }} onChange=${() => setTick(tick + 1)} />`}</li>`)}</ul>`
        : html`<div class="panel-b"><${Empty} icon="clipboardCheck" title="아직 모아 둔 문제가 없어요">위에서 내신 기출이나 변형 문제 PDF 를 올려 주세요.</${Empty}></div>`}
    </section>
  </div>`;
}

function SetItems({ set, origin, idx, onGone, onChange }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    api(`/api/admin/qbank/items?set=${encodeURIComponent(set)}&origin=${encodeURIComponent(origin)}`).then((d) => setItems(d.items)).catch(toastErr);
  }, [set, origin]);
  const put = async (it, body) => {
    try {
      const r = await api(`/api/admin/qbank/items/${it.qb_id}`, { method: 'PUT', body });
      setItems(items.map((x) => (x.qb_id === it.qb_id ? r.item : x)));
      if ('mock_id' in body) onChange();
    } catch (e) {
      toastErr(e);
    }
  };
  const del = async (it) => {
    try {
      await api(`/api/admin/qbank/items/${it.qb_id}`, { method: 'DELETE' });
      setItems(items.filter((x) => x.qb_id !== it.qb_id));
      onChange();
    } catch (e) {
      toastErr(e);
    }
  };
  const dropSet = async () => {
    if (!(await confirmBox({ title: '묶음 지우기', body: `'${set}'의 ${items.length}문항을 모두 지울까요? 이미 만든 시험에 담긴 문제는 그대로 남아요.`, ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/qbank/sets?set=${encodeURIComponent(set)}&origin=${encodeURIComponent(origin)}`, { method: 'DELETE' });
      toast('묶음을 지웠어요');
      onGone();
    } catch (e) {
      toastErr(e);
    }
  };
  if (!items) return html`<div style="padding:10px 0"><${Skel} h=${40} /></div>`;
  const dataOf = ({ qb_id, set_name, origin, mock_id, no, score, source, no_answer, ...d }) => d; // eslint-disable-line no-unused-vars
  return html`<div class="qb-items">
    <ul class="pool-list">${items.map((it, i) => html`<${QRow} key=${it.qb_id} i=${it.no || i + 1} d=${dataOf(it)} idx=${idx} mock=${it.mock_id}
      cands=${it.mock_id ? [] : classify(idx, it.text)} onMock=${(v) => put(it, { mock_id: v })} onData=${(d) => put(it, { data: d })}
      extra=${html`<button class="btn ghost icon sm" aria-label="문항 지우기" title="문항 지우기" onClick=${() => del(it)}><${Icon} name="trash" size="sm" /></button>`} />`)}</ul>
    <div class="row" style="justify-content:flex-end"><${Btn} size="sm" kind="danger" icon="trash" onClick=${dropSet}>묶음 지우기</${Btn}></div>
  </div>`;
}

// ---------------------------------------------------------------- 시험 만들기: 기출 번호 고르기
export function MockPicker({ chosen, onClose, onDone }) {
  const { data } = useAsync(() => api('/api/admin/mock-bank'), []);
  const [exam, setExam] = useState('');
  const [got, setGot] = useState(null);
  const items = got && got.exam === exam ? got.items : null; // 늦게 온 다른 시험의 번호는 보이지 않게 (GPT PR581 지적)
  const [pick, setPick] = useState([]);
  const exams = data ? data.exams : [];
  useEffect(() => {
    if (!exam && exams.length) setExam(exams[0].exam);
  }, [exams.length]);
  useEffect(() => {
    const e = exams.find((x) => x.exam === exam);
    if (!e) return;
    let live = true;
    api(`/api/admin/mock-bank?grade=${e.grade}&year=${e.year}&month=${e.month}`).then((d) => live && setGot({ exam: e.exam, items: d.items })).catch((err) => live && toastErr(err));
    return () => { live = false; };
  }, [exam]);
  const toggle = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  return html`<${Modal} title="기출 번호 고르기" onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>취소</${Btn}><span class="spacer"></span><${Btn} kind="primary" icon="plus" disabled=${!pick.length} onClick=${() => onDone(pick)}>${pick.length ? `${pick.length}개 번호 더하기` : '번호 더하기'}</${Btn}>`}>
    <div class="stack">
      <p class="muted" style="margin:0;font-size:13.5px">시험에 나오는 모의고사 번호를 골라요. 번호마다 원래 기출 문제, 모아 둔 내신 기출·변형 문제, 그 번호로 만든 강의의 문제를 담을 수 있어요. 번호 아래 숫자는 모아 둔 문제 수예요.</p>
      ${!data ? html`<${Skel} h=${36} />` : !exams.length ? html`<div class="notice amber"><${Icon} name="alert" /><div>기출 문제 은행이 비어 있어요. 새 강의 화면의 '기출 문제 은행'에서 자료를 먼저 넣어 주세요.</div></div>`
        : html`<select class="input" value=${exam} onChange=${(e) => setExam(e.target.value)} aria-label="시험">${exams.map((e) => html`<option value=${e.exam}>${examLabel(e)}</option>`)}</select>`}
      ${exam && !items ? html`<${Skel} h=${140} />` : items && html`<div class="mbk-nos">${items.map((it) => {
        const had = chosen.includes(it.id);
        const on = had || pick.includes(it.id);
        return html`<button type="button" class=${`mq2 ${on ? 'on' : ''} ${had ? 'off' : ''}`} disabled=${had} aria-pressed=${on} onClick=${() => toggle(it.id)}>
          <b class="num">${noLabel(it)}</b><small>${it.qn ? `${it.qn}문제` : ''}</small></button>`;
      })}</div>`}
    </div></${Modal}>`;
}

// 기출 번호 하나에서 꺼낼 문제
export const mockEntry = (p, it) => ({ key: `m:${p.mock.id}:${it.mock_no}`, pick: { k: 'mock', id: p.mock.id, n: it.mock_no }, item: it, l: 0, mk: p.mock.id, t: p.mock.source, src: 'mock', ord: it.mock_no });
export const qbEntry = (p, it) => ({ key: `u:${it.qb_id}`, pick: { k: 'qb', id: it.qb_id }, item: it, l: 0, mk: p.mock.id, t: p.mock.source, src: 'qb', ord: 1000 + it.qb_id });

export function MockPoolCard({ pool, keys, onToggle, onAdd, onRemove, onDrop, onLectures, lecs }) {
  const [open, setOpen] = useState(() => new Set());
  if (!pool) return html`<section class="panel"><div class="panel-b"><${Skel} h=${24} w="50%" /><${Skel} h=${80} /></div></section>`;
  if (pool.error) return html`<section class="panel"><div class="panel-b"><div class="notice rose"><${Icon} name="alert" /><div>그 기출 번호를 찾을 수 없어요.</div>
    <button class="btn ghost sm" onClick=${onDrop}>빼기</button></div></div></section>`;
  const p = pool;
  const all = [...p.original.map((it) => ({ e: mockEntry(p, it), tag: '기출 원문제', ok: Number.isInteger(it.answer) })),
    ...p.items.map((it) => ({ e: qbEntry(p, it), tag: `${ORIGIN_NAME[it.origin] || ''}, ${it.set_name}`, ok: !it.no_answer }))];
  const can = all.filter((x) => x.ok).map((x) => x.e);
  const allOn = can.length > 0 && can.every((e) => keys.has(e.key));
  const more = (p.lectures || []).filter((l) => !lecs.includes(l.id));
  const flip = (k) => {
    const n = new Set(open);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setOpen(n);
  };
  return html`<section class="panel pool">
    <div class="panel-h"><h2 class="ellipsis" style="min-width:0">${p.mock.source}</h2><span class="chip">기출 번호</span><span class="spacer"></span>
      <button class="btn ghost icon sm" aria-label="번호 빼기" title="번호 빼기" onClick=${onDrop}><${Icon} name="x" size="sm" /></button></div>
    <div class="panel-b stack sm">
      <div class="pool-tools">
        ${more.length > 0 && html`<button class="btn soft sm" onClick=${() => onLectures(more.map((l) => l.id))}><${Icon} name="plus" size="sm" />이 번호로 만든 강의 ${more.length}개의 문제도 보기</button>`}
        <span class="spacer"></span>
        ${can.length > 0 && html`<button class="btn ghost sm" onClick=${() => (allOn ? onRemove(new Set(can.map((e) => e.key))) : onAdd(can))}>${allOn ? `${can.length}개 모두 빼기` : `${can.length}개 모두 고르기`}</button>`}
      </div>
      <ul class="pool-list">${all.map(({ e, tag, ok }, i) => {
        const it = e.item;
        const on = keys.has(e.key);
        return html`<li class=${`pq ${on ? 'on' : ''}`}>
          <div class="pq-row">
            <label class="pq-h"><input type="checkbox" checked=${on} disabled=${!ok && !on} onChange=${() => onToggle(e)} />
              <span class="pq-n num">${i + 1}</span>
              <span class="pq-b"><span class="pq-q"><span class="chip">${areaName(it)}</span><span class=${`chip ${e.src === 'mock' ? 'ivy' : ''}`}>${tag}</span>${!ok && html`<span class="chip rose">정답 없음</span>`}<span class="pq-s">${it.q}</span></span></span></label>
            <button class="btn ghost icon sm" aria-label="문제 자세히 보기" aria-expanded=${open.has(e.key)} onClick=${() => flip(e.key)}><${Icon} name=${open.has(e.key) ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
          </div>
          ${open.has(e.key) && html`<div class="pq-full"><${QuizItem} it=${ok ? it : { ...it, answer: it.type === 'mc' ? -1 : '' }} i=${i} mode="key" /></div>`}</li>`;
      })}</ul>
      ${p.items.length === 0 && html`<p class="faint" style="margin:0;font-size:12.5px">이 번호로 모아 둔 내신 기출·변형 문제는 아직 없어요. <a href="#/exams/qbank">문제 모음</a>에서 PDF 를 올리면 여기에 붙어요.</p>`}
    </div></section>`;
}
