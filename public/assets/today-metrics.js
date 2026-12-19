import { html, useState, useRef, Icon, StatusChip, fmtDate } from './ui.js';
import { grLectureName } from './grammar/book.js';

// 오늘 화면에서 받은 자료를 그대로 펼쳐요. 합계에 포함된 과제만 반별로 더해요.
export function TodayMetrics({ live, recent, working, workingCount, lateCount = 0, jobNotice, engineOn, openAssignments, openRecent, openLectures }) {
  const [selected, setSelected] = useState(null);
  const buttons = useRef({});
  const byClass = new Map();
  let total = 0;
  let done = 0;
  for (const a of live) {
    const st = a.stats || {};
    const key = a.class_id ?? a.class_name;
    const row = byClass.get(key) || { name: a.class_name || '반 미지정', total: 0, done: 0 };
    row.total += st.total || 0;
    row.done += st.done || 0;
    total += st.total || 0;
    done += st.done || 0;
    byClass.set(key, row);
  }
  const dayMs = 86_400_000;
  const koreaOffsetMs = 9 * 3_600_000;
  const koreaMidnight = Math.floor((Date.now() + koreaOffsetMs) / dayMs) * dayMs - koreaOffsetMs;
  const viewers = new Map();
  for (const r of recent) {
    const key = r.user_id ?? JSON.stringify([r.class_id ?? r.class_name, r.student]);
    if (r.updated_at * 1000 >= koreaMidnight && !viewers.has(key)) viewers.set(key, r);
  }
  let completionHint = live.length ? '배정 대상 학생이 없어요' : '진행 중인 숙제가 없어요';
  if (total) completionHint = `전체 ${total}건 중 ${done}건 완료, 남은 ${total - done}건`;
  const tiles = [
    { id: 'active', label: '진행 중인 숙제', value: `${live.length}개`, hint: lateCount ? `마감 지난 숙제 ${lateCount}개` : '마감 지난 숙제 없음', heading: '진행 중인 숙제와 마감일', empty: '진행 중인 숙제가 없어요.', more: '숙제 목록 보기', open: openAssignments },
    { id: 'completion', label: '숙제 완료', value: total ? `${Math.round(100 * done / total)}%` : '—', hint: completionHint, amber: total > 0 && done / total < 0.5, heading: '반별 숙제 완료 현황', empty: '확인할 숙제가 없어요.', more: '숙제 목록 보기', open: openAssignments },
    { id: 'viewers', label: '오늘 본 학생', value: `${viewers.size}명`, hint: '한국 날짜, 최근 시청 기록 10건 기준', heading: '최근 기록에서 오늘 강의를 본 학생', empty: '최근 기록에 오늘 시청한 학생이 없어요.', more: '최근 시청 보기', open: openRecent },
    { id: 'working', label: '만드는 강의', value: `${workingCount}개`, hint: jobNotice || (engineOn ? '엔진이 켜져 있어요' : '엔진 꺼짐'), amber: !!jobNotice, heading: '제작 중인 강의', empty: workingCount ? '최근 제작 목록에 표시된 강의가 없어요.' : '지금 만드는 강의가 없어요.', more: '강의 전체 보기', open: openLectures },
  ];
  const current = tiles.find((t) => t.id === selected);
  const close = () => { setSelected(null); buttons.current[selected]?.focus(); };
  const closeOnEscape = (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  };
  let rows = [];
  let note = '';
  if (selected === 'active') {
    rows = live.map((a) => ({ key: a.id, title: grLectureName(a), sub: a.class_name, value: a.due_at ? `${fmtDate(a.due_at)}까지` : '마감 없음' }));
  } else if (selected === 'completion') {
    rows = Array.from(byClass, ([key, r]) => ({ key, title: r.name, sub: `총 ${r.total}건`, value: r.total ? `완료 ${r.done}건, 남은 ${r.total - r.done}건` : '배정 대상 학생 없음' }));
  } else if (selected === 'viewers') {
    note = '최근 시청 기록 10건에서 학생마다 마지막으로 본 강의를 보여 줘요.';
    rows = Array.from(viewers, ([key, r]) => ({ key, title: r.student, sub: [r.class_name, grLectureName(r)].filter(Boolean).join(', '), value: `${r.percent}% 시청` }));
  } else if (selected === 'working') {
    if (workingCount > working.length) note = `전체 ${workingCount}개 중 최근 제작 목록에 있는 ${working.length}개를 보여 줘요.`;
    rows = working.map((j) => ({ key: j.id, title: grLectureName(j), sub: j.source && j.source !== j.title ? j.title : '', value: html`<${StatusChip} status=${j.status} />` }));
  }
  return html`<div class="td2-kpis">
    ${tiles.map((t) => html`<button type="button" key=${t.id} ref=${(el) => { buttons.current[t.id] = el; }}
      class=${`td2-kpi ${t.amber ? 'amber' : ''}`} aria-expanded=${selected === t.id} aria-controls="td2-metric-detail"
      onClick=${() => setSelected(selected === t.id ? null : t.id)}
      onKeyDown=${selected === t.id ? closeOnEscape : undefined}>
      <span class="k">${t.label}<${Icon} name=${selected === t.id ? 'chevronUp' : 'chevronDown'} size="sm" /></span>
      <b class="v num">${t.value}</b><span class="s">${t.hint}</span>
    </button>`)}
  </div>
  <section class="td2-metric-detail" id="td2-metric-detail" hidden=${!current} aria-labelledby="td2-metric-heading" onKeyDown=${closeOnEscape}>
    ${current && html`<div class="td2-metric-head"><h2 id="td2-metric-heading" aria-live="polite">${current.heading}</h2><button class="btn ghost sm" onClick=${close}>닫기</button></div>
      ${note && html`<p>${note}</p>`}
      ${rows.length ? html`<ul>${rows.map((r) => html`<li key=${r.key}><span><b>${r.title}</b><small>${r.sub}</small></span><span class="num">${r.value}</span></li>`)}</ul>` : html`<p>${current.empty}</p>`}
      ${current.open && html`<button type="button" class="btn link" onClick=${() => { setSelected(null); current.open(current.id); }}>${current.more}<${Icon} name="chevronRight" size="sm" /></button>`}`}
  </section>`;
}
