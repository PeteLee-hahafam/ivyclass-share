// 아이비매니저 단어 일정 가져오기 (12/19 원장님 13:49 '매달 클래스별 영단어 스케줄', 15:53 '타이핑으로도 칠 수 있게 … 아이비클래스랑도 연동')
// 아이비매니저 → 단어 시험 → '아이비클래스 일정 내보내기' 파일(ivy-vocab-plan-v1, ivymanager #62)을 반 → 단어에서 가져와요.
// - 날짜마다 시험 하나 c<반>/tests/t-ivy-YYYYMMDD-<반>: 학생마다 자기 교재 범위 단어, 영어 쓰기, 기준 = 일정의 threshold(%), 그날부터 보여요(open)
// - 교재는 일정의 교재 이름(book_name)과 반 단어장 세트의 책 이름을 맞춰요. 결과로 보낼 교재 번호(book)는 일정 그대로 둬요
// - lo·hi 는 첫날 Day 와 끝날 Day 안의 1부터 세는 자리 (여러 Day 에 걸치면 lo > hi 일 수 있어요)
// - 맞지 않는 행(학생 연결 없음, 교재 없음·둘, Day 없음, 단어 수가 last-first+1 과 다름)은 넣지 않고 보여 드려요. 고친 뒤 같은 판으로 다시 가져와도 돼요
// - 더 낮은 revision 은 받지 않아요. 다시 확정해서 빠진 날짜의 아무도 안 푼 시험은 지워요. 푼 학생의 문항·기록·연결은 서버가 그대로 둬요 (api_ivyvocab.js)
// 결과는 원장님 반 → 내신의 '아이비매니저로 보내기'와 같은 서버 주소(kind=vocab)로 나가요 (설계 #1118 Claude 17:15, GPT 대조)
import { html, useState, Btn, Modal, toast, toastErr, api } from '../ui.js';
import * as core from './core.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const LINK = /^w[0-9a-f]{32}$/;
const isInt = (n, min = 1) => Number.isSafeInteger(n) && n >= min;
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
// app.js 의 dayOfDate 와 같은 셈 (2025-01-01 이 0)
const BASE = new Date('2025-01-01T12:00:00');
const dayOf = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round((new Date(y, m - 1, d, 12) - BASE) / 86400000); };
// 그날 끝(한국 시각 24시)의 초
const endOf = (s) => Date.parse(`${s}T00:00:00+09:00`) / 1000 + 86400;
export const ivyTestId = (date, cid) => `t-ivy-${date.replace(/-/g, '')}-${cid}`;

export function parsePlan(f, cid) {
  const bad = (why) => { throw new Error(`아이비매니저 일정 파일을 확인해 주세요 (${why}).`); };
  if (!f || f.format !== 'ivy-vocab-plan-v1') bad('형식');
  if (f.link_class !== cid) bad(`이 반 번호 ${cid} 가 아니라 ${f.link_class} 반 일정이에요`);
  if (!/^\d{4}-\d{2}$/.test(String(f.month)) || typeof f.cl !== 'string' || !f.cl.trim() || !isInt(f.revision)) bad('달, 반 이름, 판');
  if (!Number.isSafeInteger(f.threshold) || f.threshold < 0 || f.threshold > 100) bad('기준');
  if (!Array.isArray(f.rows) || !f.rows.length || f.rows.length > 5000) bad('행');
  const keys = new Set();
  const slots = new Set();
  for (const r of f.rows) {
    if (!r || !UUID.test(r.key) || keys.has(r.key)) bad('행 번호');
    keys.add(r.key);
    if (!validDate(r.date) || !r.date.startsWith(f.month) || !LINK.test(r.link) || typeof r.book !== 'string' || !r.book || typeof r.book_name !== 'string' || !r.book_name.trim()) bad('날짜, 학생, 교재');
    if (!isInt(r.first) || !isInt(r.last) || r.last < r.first || !isInt(r.day) || !isInt(r.dayEnd) || r.dayEnd < r.day || !isInt(r.lo) || !isInt(r.hi)) bad('범위');
    if (r.day === r.dayEnd && r.hi < r.lo) bad('범위');
    const slot = `${r.date}|${r.link}`;
    if (slots.has(slot)) bad('같은 날 같은 학생이 두 번');
    slots.add(slot);
  }
  return f;
}

// 권 코드: 단계 첫 글자와 권 번호 전체 (BASIC 10 은 b10, BASIC 1 과 다름). 단계 이름이 없으면 ''
const LEVEL = /(STARTER|BASIC|ADVANCED|VETERAN)\s*(\d{1,2})(?!\d)/i;
export const codeOf = (name) => { const m = LEVEL.exec(String(name || '')); return m ? (m[1][0] + Number(m[2])).toLowerCase() : ''; };
// 반 단어장에서 책 이름 → Day → 세트에 적힌 차례 그대로의 단어 열쇠 (GPT #1213: 전체 단어장의 중복 뺀 차례를 쓰지 않아요)
// 열쇠를 못 구하거나 단어장 색인에 없는 자리는 null 로 두고, 그 자리가 범위에 들면 보류해요
export function bookWords(ctx) {
  const sets = (ctx.lab.sets || []).filter((x) => x.on).map((x) => ctx.allSets[x.id]).filter(Boolean);
  const books = core.booksOf(sets);
  return books.map((b) => {
    const days = new Map();
    const dup = new Set();
    for (const d of b.days) {
      if (days.has(d.day)) dup.add(d.day);
      const set = ctx.allSets[d.id];
      days.set(d.day, ((set && set.words) || []).map((w) => { const k = w && (w.k || core.keyOf(w.en)); return k && ctx.index.map.has(k) ? k : null; }));
    }
    return { book: b.book, code: codeOf(b.book), days, dup };
  });
}

// 일정 → 쓸 시험과 지울 시험. map: { link: 학생 번호 }, existing: { 시험 id: { at, data } }
export function buildPlan(ctx, plan, map, existing, cid) {
  const books = bookWords(ctx);
  const held = [];
  const hold = (r, why) => held.push({ date: r.date, book: r.book_name, why, link: r.link });
  const heldDates = () => new Set(held.map((h) => h.date));
  const byDate = new Map();
  for (const r of plan.rows) {
    const uid = map[r.link];
    if (!uid) { hold(r, '학생 연결 없음'); continue; }
    const code = codeOf(r.book_name);
    const cand = books.filter((b) => norm(b.book) === norm(r.book_name) || (code && b.code === code));
    if (cand.length !== 1) { hold(r, cand.length ? '반 단어장에 같은 교재가 둘' : '반 단어장에 교재 없음'); continue; }
    const b = cand[0];
    const keys = [];
    let why = '';
    for (let d = r.day; d <= r.dayEnd && !why; d++) {
      if (!b.days.has(d)) why = `Day ${d} 없음`;
      else if (b.dup.has(d)) why = `Day ${d} 세트가 둘`;
      else {
        const w = b.days.get(d);
        const from = d === r.day ? r.lo - 1 : 0;
        const to = d === r.dayEnd ? r.hi : w.length;
        if (from >= w.length || to > w.length || to <= from) why = `Day ${d} 단어 수가 달라요`;
        else if (w.slice(from, to).some((k) => !k)) why = `Day ${d} 에 읽을 수 없는 단어`;
        else keys.push(...w.slice(from, to));
      }
    }
    if (!why && keys.length !== r.last - r.first + 1) why = '단어 수가 일정과 달라요';
    if (!why && new Set(keys).size !== keys.length) why = '범위에 같은 단어가 두 번';
    if (why) { hold(r, why); continue; }
    if (!byDate.has(r.date)) byDate.set(r.date, { per: {}, refs: {} });
    const g = byDate.get(r.date);
    g.per[`u${uid}`] = keys;
    g.refs[`u${uid}`] = { key: r.key, book: r.book, first: r.first, last: r.last };
  }
  const mine = Object.entries(existing).filter(([, v]) => v.data && v.data.ivy && v.data.ivy.month === plan.month && v.data.ivy.cl === plan.cl);
  const hd = heldDates();
  const newer = mine.find(([, v]) => v.data.ivy.revision > plan.revision);
  if (newer) return { low: newer[1].data.ivy.revision, held, writes: [], deletes: [], keep: [] };
  const writes = [];
  const deletes = [];
  const keep = [];
  for (const [date, g] of byDate) {
    const id = ivyTestId(date, cid);
    const ex = existing[id];
    if (ex && (!ex.data || !ex.data.ivy)) { keep.push({ date, why: '같은 번호의 다른 시험이 있어요' }); continue; }
    // 같은 날 다른 반 이름·다른 달의 일정 시험은 덮지 않아요 (GPT #1213)
    if (ex && (ex.data.ivy.cl !== plan.cl || ex.data.ivy.month !== plan.month)) { keep.push({ date, why: `같은 날 '${ex.data.ivy.cl}' 일정 시험이 있어서 넣지 않아요` }); continue; }
    // 그날 보류된 행이 있으면 새 판에 없는 학생의 기존 배정은 그대로 둬요 (그 학생이 보류됐을 수 있어서)
    // 기존 문항 객체를 그대로 옮겨요 (열쇠로 다시 만들면 지금 색인에 없는 단어가 빠져요, GPT #1213 재검)
    const carried = {};
    if (ex && hd.has(date)) {
      for (const [sid, ref] of Object.entries(ex.data.ivy.refs || {})) {
        if (g.refs[sid] || !(ex.data.per || {})[sid]) continue;
        carried[sid] = { ref, items: ex.data.per[sid] };
      }
    }
    const n = Math.max(1, ...Object.values(g.per).map((ks) => ks.length));
    const t = core.makeTest({ id, name: `${plan.cl} 단어 ${+date.slice(5, 7)}/${+date.slice(8)}`, day: dayOf(date), keys: [], n, type: 'w', index: ctx.index, track: 'w', per: g.per });
    for (const [sid, c] of Object.entries(carried)) {
      t.per[sid] = c.items;
      g.refs[sid] = c.ref;
    }
    t.scope = 'ivy';
    if (plan.threshold) t.master = plan.threshold;
    t.open = date;
    t.due = endOf(date);
    t.ivy = { month: plan.month, cl: plan.cl, revision: plan.revision, refs: g.refs };
    // 같은 판이고 범위가 같으면 다시 쓰지 않아요 (문항 차례가 바뀌지 않게)
    if (ex && ex.data.ivy.revision === plan.revision && JSON.stringify(ex.data.ivy.refs) === JSON.stringify(g.refs)) continue;
    writes.push({ id, data: t, base: ex ? ex.at : null, date, n: Object.keys(g.per).length, tried: ex ? new Set([...Object.keys(ex.data.attempts || {}), ...(ex.marked || [])]).size : 0 });
  }
  // 보류된 행이 하나라도 있으면 기존 날짜는 지우지 않아요 (날짜를 옮긴 학생이 보류됐을 수 있어서)
  for (const [id, v] of held.length ? [] : mine) {
    const date = v.data.open;
    if (byDate.has(date)) continue;
    const tried = new Set([...Object.keys(v.data.attempts || {}), ...(v.marked || [])]).size;
    // 행이 전부 보류된 날은 그대로 두고, 다시 확정해서 빠진 날만 지워요
    if (plan.rows.some((r) => r.date === date)) continue;
    if (tried) keep.push({ date, why: `일정에서 빠졌지만 ${tried}명이 이미 풀어서 남겨요` });
    else deletes.push({ id, base: v.at, date });
  }
  return { held, writes, deletes, keep, low: 0 };
}

export function IvyPlanImport({ ctx, cid }) {
  const [busy, setBusy] = useState(false);
  const [pv, setPv] = useState(null);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 3e6) throw new Error('3MB 이하의 일정 파일을 골라 주세요.');
      const plan = parsePlan(JSON.parse(await file.text()), cid);
      const links = [...new Set(plan.rows.map((r) => r.link))];
      const { map } = await api('/api/admin/manager-links', { method: 'POST', body: { class_id: cid, links } });
      const { tests } = await api(`/api/admin/ivy-vocab/tests?class_id=${cid}`);
      const res = buildPlan(ctx, plan, map, tests, cid);
      if (res.low) throw new Error(`이미 더 새 판(${res.low})의 일정이 들어 있어요. 아이비매니저에서 최신 일정을 내보내 주세요.`);
      setPv({ plan, ...res });
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const apply = async () => {
    setBusy(true);
    try {
      const all = [...pv.writes.map((w) => ({ w })), ...pv.deletes.map((d) => ({ d }))];
      let conflict = 0;
      let done = 0;
      for (let i = 0; i < all.length; i += 20) {
        const part = all.slice(i, i + 20);
        const r = await api('/api/admin/ivy-vocab/tests', { method: 'POST', body: {
          class_id: cid,
          writes: part.filter((x) => x.w).map(({ w }) => ({ id: w.id, data: w.data, base: w.base })),
          deletes: part.filter((x) => x.d).map(({ d }) => ({ id: d.id, base: d.base })),
        } });
        for (const x of r.results) if (x.st === 'conflict' || x.st === 'not_ivy') conflict++; else done++;
      }
      toast(conflict ? `${done}개 넣었어요. ${conflict}개는 그사이 바뀌어서 넣지 않았어요. 다시 가져와 주세요` : `일정 시험 ${done}개를 넣었어요`, conflict ? 'err' : 'ok');
      setPv(null);
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<div class="row" style="gap:8px;align-items:center;margin:0 0 10px">
    <label class="btn secondary sm" style="cursor:pointer">${busy ? '읽는 중…' : '아이비매니저 일정 가져오기'}<input type="file" accept=".json,application/json" hidden disabled=${busy} onChange=${(e) => { pick(e.target.files[0]); e.target.value = ''; }} /></label>
    <span class="faint" style="font-size:12.5px">원장님만, 아이비매니저 단어 시험에서 내보낸 파일</span>
    ${pv && html`<${Modal} title=${`${pv.plan.month} ${pv.plan.cl} 일정 (판 ${pv.plan.revision})`} onClose=${() => setPv(null)} wide footer=${html`<button class="btn secondary" onClick=${() => setPv(null)}>취소</button><${Btn} kind="primary" busy=${busy} disabled=${!pv.writes.length && !pv.deletes.length} onClick=${apply}>넣기</${Btn}>`}>
      <div class="stack">
        <div>새로 쓰거나 바꿀 날 <b>${pv.writes.length}</b>개, 지울 날 <b>${pv.deletes.length}</b>개${pv.writes.some((w) => w.tried) ? html`. 이미 푼 학생의 문항과 기록은 그대로 둬요` : ''}.</div>
        ${pv.writes.length > 0 && html`<div class="faint" style="font-size:13px">${pv.writes.map((w) => `${w.date.slice(5)} ${w.n}명`).join(', ')}</div>`}
        ${pv.deletes.length > 0 && html`<div class="faint" style="font-size:13px">지움: ${pv.deletes.map((d) => d.date.slice(5)).join(', ')}</div>`}
        ${pv.keep.length > 0 && html`<div class="notice amber"><div>${pv.keep.map((k) => html`<div>${k.date.slice(5)}: ${k.why}</div>`)}</div></div>`}
        ${pv.held.length > 0 && html`<div class="notice amber"><div><b>넣지 않는 행 ${pv.held.length}개</b> (아이비매니저나 반 단어장을 고친 뒤 같은 파일로 다시 가져오면 돼요)
          ${[...new Set(pv.held.map((h) => `${h.book}: ${h.why}`))].slice(0, 8).map((t) => html`<div>${t} (${pv.held.filter((h) => `${h.book}: ${h.why}` === t).length}행)</div>`)}</div></div>`}
      </div>
    </${Modal}>`}
  </div>`;
}
