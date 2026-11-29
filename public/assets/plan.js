// 학생 레벨과 교재 (11/28 원장님 '레벨테스트 결과가 교재 배정과 학생 진도로'): 서버 src/api_plan.js
// - 학생 창(반 → 학생 → 이름)의 '레벨과 교재' 칸: 영역마다 출발 레벨과 교재를 선생님이 정해요. 레벨테스트 결과는 추천으로만 채워요.
// - 반 → 학생 표의 '레벨' 칸: 종합 레벨, 아직 안 정했으면 레벨테스트 상태
// - 문법 교재가 아이비 그래머마스터이면 '지금 강'을 보여요: 그 권에서 다 본 강 다음 강 (강의 다 보기 기준)
import { html, useState, useEffect, api, toast, toastErr, Btn, Icon, Skel, fmtDate } from './ui.js';
import { LESSONS, grLesson } from './grammar/book.js';

export const LV_SHORT = ['초1 전', '초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
export const lvShort = (lv) => (lv == null || Number.isNaN(+lv) ? '-' : LV_SHORT[Math.max(0, Math.min(12, Math.round(+lv)))]);
export const PLAN_AREAS = [['voc', '어휘'], ['gram', '문법'], ['read', '리딩'], ['listen', '듣기'], ['write', '라이팅']];
const LT_STATUS = { running: '레벨테스트 보는 중', scoring: '레벨테스트 채점 중', review: '레벨테스트 확인 전', done: '레벨테스트 봄' };

// 문법 교재 이름에서 아이비 그래머마스터 권 번호 ('아이비 그래머마스터 2권 (동사와 준동사)' → 2)
export const grVolOf = (book) => {
  const m = /그래머\s*마스터\s*(\d)\s*권/.exec(String(book || '')) || /아이비\s*그래머\s*(\d)\s*권/.exec(String(book || ''));
  return m ? Number(m[1]) : null;
};
// 그 권에서 지금 할 강: 다 본 문법 강의의 강을 빼고 차례로 첫 강. lectures 는 학생이 받은 강의 목록 (completed_at 이 있으면 다 봄)
export function nextLesson(vol, lectures) {
  if (!vol) return null;
  // 다른 권의 개념을 빌려 쓰는 강(1권 16강 접속사)도 그 권의 진도예요 (GPT PR664)
  const inVol = LESSONS.filter((l) => l.vol === vol).sort((a, b) => a.n - b.n);
  if (!inVol.length) return null;
  const done = new Set();
  for (const l of lectures || []) {
    if (!l.completed_at) continue;
    const ls = grLesson(l);
    if (ls && ls.vol === vol) done.add(ls.id);
  }
  const next = inVol.find((l) => !done.has(l.id));
  return { next, done: inVol.filter((l) => done.has(l.id)).length, total: inVol.length };
}

// 반 → 학생 표: 학생 번호마다 { plan, lt }
export function useClassPlans(cid, ver) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!cid) return undefined;
    let on = true;
    api(`/api/admin/plans?class_id=${cid}`).then((r) => on && setD(r)).catch(() => on && setD({ plans: {}, lt: {}, err: true }));
    return () => {
      on = false;
    };
  }, [cid, ver]);
  return d;
}
export function LevelCell({ d, sid }) {
  if (!d) return html`<span class="faint">…</span>`;
  const p = d.plans[sid];
  if (p && p.overall != null) return html`<span class="chip ivy" title=${PLAN_AREAS.filter(([k]) => p.areas && p.areas[k] && p.areas[k].lv != null).map(([k, t]) => `${t} ${lvShort(p.areas[k].lv)}`).join(', ')}>종합 ${lvShort(p.overall)}</span>`;
  const lt = d.lt[sid];
  if (lt && lt.status === 'done') return html`<span class="chip amber" title="레벨테스트 결과로 레벨과 교재를 정해 주세요">정하기 전</span>`;
  if (lt) return html`<span class="faint" style="font-size:12px">${LT_STATUS[lt.status] || ''}</span>`;
  return html`<span class="faint" style="font-size:12px">레벨테스트 전</span>`;
}

// 바꾼 기록 한 줄: 앞 기록과 달라진 영역만 (처음이면 정한 것 모두). 영역마다 레벨과 교재 (GPT PR664: 교재만 바꾼 기록도 무엇이 바뀌었는지 보이게)
export function logLine(x, prev) {
  const a = (x && x.areas) || {};
  const b = (prev && prev.areas) || {};
  if (!Object.keys(a).length) return '지움';
  const one = (k, t) => `${t} ${lvShort(a[k].lv)}${a[k].book ? ` ${a[k].book}` : ''}`;
  const ch = PLAN_AREAS.filter(([k]) => a[k] && (!prev || !b[k] || b[k].lv !== a[k].lv || (b[k].book || '') !== (a[k].book || '')));
  const gone = prev ? PLAN_AREAS.filter(([k]) => b[k] && !a[k]).map(([, t]) => `${t} 뺌`) : [];
  const parts = [...ch.map(([k, t]) => one(k, t)), ...gone];
  return `${prev ? '' : '처음 정함: '}${parts.length ? parts.join(', ') : '바뀐 것 없음'} (종합 ${lvShort(x.overall)})`;
}
const empty = () => Object.fromEntries(PLAN_AREAS.map(([k]) => [k, { lv: '', book: '' }]));
const fromPlan = (p) => {
  const f = empty();
  for (const [k] of PLAN_AREAS) if (p && p.areas && p.areas[k]) f[k] = { lv: p.areas[k].lv == null ? '' : String(p.areas[k].lv), book: p.areas[k].book || '' };
  return f;
};

// 학생 창의 '레벨과 교재' 칸
export function PlanCard({ sid, lectures }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(false);
  const [edit, setEdit] = useState(null); // 고치는 중이면 { form, why, lt_id }
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState(0);
  useEffect(() => {
    let on = true;
    setErr(false);
    api(`/api/admin/plans?user_id=${sid}`).then((r) => on && setD(r)).catch(() => on && setErr(true));
    return () => {
      on = false;
    };
  }, [sid, ver]);
  if (err) return html`<section class="plan-card"><div class="notice amber"><${Icon} name="alert" /><div>레벨과 교재를 읽지 못했어요. <button type="button" class="btn link" onClick=${() => setVer((v) => v + 1)}>다시 읽기</button></div></div></section>`;
  if (!d) return html`<${Skel} h=${90} />`;
  const p = d.plan;
  const save = async () => {
    setBusy(true);
    try {
      const areas = Object.fromEntries(PLAN_AREAS.map(([k]) => [k, { lv: edit.form[k].lv === '' ? null : Number(edit.form[k].lv), book: edit.form[k].book }]));
      await api(`/api/admin/plans/${sid}`, { method: 'PUT', body: { areas, why: edit.why, lt_id: edit.lt_id || null } });
      toast('레벨과 교재를 정했어요');
      setEdit(null);
      setVer((v) => v + 1);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const useSuggest = () => setEdit({ form: fromPlan(d.lt.suggest), why: `${fmtDate(d.lt.at)} 레벨테스트 결과로`, lt_id: d.lt.id });
  const ltLine = d.lt && d.lt.summary && d.lt.summary.overall
    ? html`<div class="faint" style="font-size:12.5px">${fmtDate(d.lt.at)} 레벨테스트: 종합 ${lvShort(d.lt.summary.overall.level)}, ${PLAN_AREAS.filter(([k]) => d.lt.summary.mods && d.lt.summary.mods[k] != null).map(([k, t]) => `${t} ${lvShort(d.lt.summary.mods[k])}`).join(', ')}</div>`
    : null;
  const pend = d.pending ? html`<div class="faint" style="font-size:12.5px">새 레벨테스트가 ${d.pending.status === 'running' ? '진행 중' : '채점 중이거나 확인 전'}이에요. 결과가 나오면 다시 정할 수 있어요.</div>` : null;

  if (edit) {
    const set = (k, patch) => setEdit((e) => ({ ...e, form: { ...e.form, [k]: { ...e.form[k], ...patch } } }));
    return html`<section class="plan-card">
      <div class="plan-h"><b>레벨과 교재 정하기</b><span class="faint">영역마다 따로 정해요. 비워 둔 영역은 정하지 않아요</span></div>
      ${ltLine}
      <div class="plan-form">${PLAN_AREAS.map(([k, t]) => {
        const books = d.books.filter((b) => b.skill === k);
        const lv = edit.form[k].lv;
        const fit = lv === '' ? [] : books.filter((b) => b.from <= Math.max(1, +lv) && +lv <= b.to).map((b) => b.name);
        const listId = `plan-b-${sid}-${k}`;
        return html`<div class="plan-row"><span class="plan-k">${t}</span>
          <select class="input sm" value=${lv} onChange=${(e) => { const v = e.target.value; const nb = v === '' ? '' : (books.find((b) => b.from <= Math.max(1, +v) && +v <= b.to) || {}).name || ''; set(k, { lv: v, ...(edit.form[k].book && !books.some((b) => b.name === edit.form[k].book) ? {} : { book: nb || edit.form[k].book }) }); }} aria-label=${`${t} 레벨`}>
            <option value="">안 정함</option>${LV_SHORT.map((n, i) => html`<option value=${String(i)}>${n}</option>`)}</select>
          <input class="input sm" list=${listId} value=${edit.form[k].book} onInput=${(e) => set(k, { book: e.target.value })} placeholder="교재" aria-label=${`${t} 교재`} />
          <datalist id=${listId}>${books.map((b) => html`<option value=${b.name}>${fit.includes(b.name) ? '이 레벨에 맞는 교재' : `${lvShort(b.from)}~${lvShort(b.to)}`}</option>`)}</datalist></div>`;
      })}</div>
      <input class="input sm" value=${edit.why} onInput=${(e) => setEdit((x) => ({ ...x, why: e.target.value }))} placeholder="정한 까닭 (선택): 예) 첫 수업에서 문장 쓰기를 더 쉬운 것부터" aria-label="정한 까닭" />
      <div class="row" style="gap:8px;justify-content:flex-end"><${Btn} size="sm" onClick=${() => setEdit(null)}>취소</${Btn}><${Btn} size="sm" kind="primary" busy=${busy} onClick=${save}>저장</${Btn}></div>
    </section>`;
  }

  const gvol = p && p.areas && p.areas.gram ? grVolOf(p.areas.gram.book) : null;
  const nl = gvol ? nextLesson(gvol, [...(lectures || []), ...(d.done || [])]) : null;
  return html`<section class="plan-card">
    <div class="plan-h"><b>레벨과 교재</b>${p ? html`<span class="faint">${fmtDate(p.updated_at)}${p.by_name ? ` ${p.by_name}` : ''} 정함</span>` : null}<span class="spacer"></span>
      ${d.lt && d.lt.suggest && html`<${Btn} size="sm" kind=${p ? 'ghost' : 'soft'} icon="sparkles" onClick=${useSuggest}>${p ? '레벨테스트 결과로 다시' : '레벨테스트 결과로 정하기'}</${Btn}>`}
      <${Btn} size="sm" kind="ghost" icon="pencil" onClick=${() => setEdit({ form: fromPlan(p), why: '', lt_id: p ? p.lt_id : null })}>${p ? '고치기' : '직접 정하기'}</${Btn}></div>
    ${p ? html`<div class="plan-list">
        <div class="plan-row"><span class="plan-k">종합</span><b>${lvShort(p.overall)}</b><span></span></div>
        ${PLAN_AREAS.filter(([k]) => p.areas[k]).map(([k, t]) => html`<div class="plan-row"><span class="plan-k">${t}</span><b>${lvShort(p.areas[k].lv)}</b><span class="ellipsis">${p.areas[k].book || html`<span class="faint">교재 안 정함</span>`}</span></div>`)}
      </div>
      ${nl && html`<div class="plan-next"><${Icon} name="bookOpen" size="sm" />${nl.next ? html`지금 할 강: <b>${gvol}권 ${nl.next.n}강 ${nl.next.title}</b> <span class="faint">(${nl.total}강 가운데 ${nl.done}강 다 봄)</span> <a class="btn link" href=${`#/grammar/l/${nl.next.id}`}>강 화면</a>` : html`<b>${gvol}권 ${nl.total}강을 모두 봤어요</b>`}</div>`}`
      : html`<div class="faint" style="font-size:13px">${d.lt && d.lt.suggest ? '레벨테스트 결과가 있어요. 결과로 정하거나 직접 정해 주세요.' : '아직 정하지 않았어요. 레벨테스트를 보면 결과로 정할 수 있어요.'}</div>`}
    ${ltLine}${pend}
    ${d.log.length > 1 && html`<details class="plan-log"><summary>바꾼 기록 ${d.log.length}개</summary><ul>${d.log.map((x, i) => html`<li><span class="num">${fmtDate(x.at)}</span> ${x.by_name || ''}: ${logLine(x, d.log[i + 1])}${x.why ? html` <span class="faint">(${x.why})</span>` : ''}</li>`)}</ul></details>`}
  </section>`;
}
