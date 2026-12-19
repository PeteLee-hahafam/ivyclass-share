// 학교 내신 시험 (12/19 원장님): 서버 src/api_schoolexam.js
// - 학생 앱 '내 정보'의 '학교 시험' 칸(StudentSchoolExams): 중간·기말 점수와 틀린 문항을 넣어요. 넣은 것은 '선생님 확인 전'이에요. 초등은 칸이 안 보여요.
// - 선생님 반 → 내신 탭(ClassSchoolExams): 확인, 돌려보내기, 고치기, 대신 넣기. 원장님은 '아이비매니저로 보내기' 파일을 내려받아요.
import { html, useState, useEffect, api, toast, toastErr, Btn, Icon, Skel, Modal, Field, confirmBox } from './ui.js';

const STATUS = { student: '확인 전', confirmed: '확인됨', rejected: '다시 확인 필요' };
const WRONG_STATES = [['not_entered', '안 넣음'], ['none', '다 맞음'], ['listed', '틀린 번호 넣기']];
const termName = (r) => `${r.year}학년도 ${r.term}학기 ${r.kind}고사`;
const subjName = (s) => (String(s).startsWith('기타:') ? String(s).slice(3) : s);
const scoreText = (r) => (r.score === null ? '점수 안 넣음' : `${r.score}/${r.max}`);
const wrongText = (r) => (r.wrong_state === 'none' ? '다 맞음' : r.wrong_state === 'listed' ? `틀린 번호 ${r.wrong.join(', ')}` : '틀린 번호 안 넣음');
// '3, 7 12-14' → [3,7,12,13,14]
export function parseWrong(text) {
  const out = [];
  for (const part of String(text || '').split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d{1,3})(?:[-~](\d{1,3}))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const z = m[2] ? Number(m[2]) : a;
    if (z < a || z - a > 100) return null;
    for (let i = a; i <= z; i++) if (!out.includes(i)) out.push(i);
  }
  return out.sort((x, y) => x - y);
}

function ExamForm({ init, subjects, yearNow, lockKey, students, onSave, onClose, title, busy }) {
  const [f, setF] = useState(init);
  const [wtext, setWtext] = useState(init.wrong && init.wrong.length ? init.wrong.join(', ') : '');
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const isEtc = String(f.subject).startsWith('기타:');
  const save = () => {
    let wrong = null;
    if (f.wrong_state === 'listed') {
      wrong = parseWrong(wtext);
      if (!wrong || !wrong.length) return toastErr(new Error('틀린 번호를 3, 7, 12-14 처럼 적어 주세요.'));
    } else if (f.wrong_state === 'none') wrong = [];
    onSave({ ...f, wrong });
  };
  const years = [yearNow, yearNow - 1, yearNow - 2];
  return html`<${Modal} title=${title} onClose=${onClose} footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    ${lockKey ? html`<div class="hint" style="margin-bottom:8px">${termName(f)} ${subjName(f.subject)}</div>` : html`
      ${students && html`<${Field} label="학생"><select class="input" value=${String(f.user_id)} onChange=${(e) => set({ user_id: e.target.value })}>${students.map((s) => html`<option value=${String(s.id)}>${s.name}${s.grade ? ` (${s.grade})` : ''}</option>`)}</select></${Field}>`}
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <${Field} label="학년도"><select class="input" value=${String(f.year)} onChange=${(e) => set({ year: +e.target.value })}>${years.map((y) => html`<option value=${String(y)}>${y}학년도</option>`)}</select></${Field}>
        <${Field} label="학기"><select class="input" value=${String(f.term)} onChange=${(e) => set({ term: +e.target.value })}><option value="1">1학기</option><option value="2">2학기</option></select></${Field}>
        <${Field} label="시험"><select class="input" value=${f.kind} onChange=${(e) => set({ kind: e.target.value })}><option value="중간">중간고사</option><option value="기말">기말고사</option></select></${Field}>
      </div>
      <${Field} label="과목"><select class="input" value=${isEtc ? '기타' : f.subject} onChange=${(e) => set({ subject: e.target.value === '기타' ? '기타:' : e.target.value })}>${subjects.map((s) => html`<option value=${s}>${s}</option>`)}<option value="기타">그 밖의 과목</option></select></${Field}>
      ${isEtc && html`<${Field} label="과목 이름" hint="과목 이름만 적어요. 사람 이름이나 연락처는 적지 않아요."><input class="input" maxlength="20" value=${f.subject.slice(3)} onInput=${(e) => set({ subject: `기타:${e.target.value}` })} placeholder="예) 한국사" /></${Field}>`}`}
    <div class="row" style="gap:8px">
      <div style="flex:1"><${Field} label="점수 (100점 만점, 비우면 안 넣음)"><input class="input" inputmode="decimal" value=${f.score ?? ''} onInput=${(e) => set({ score: e.target.value === '' ? null : e.target.value })} placeholder="예) 87.5" /></${Field}></div>
      <div style="flex:1"><${Field} label="문항 수 (선택)"><input class="input" inputmode="numeric" value=${f.total_q ?? ''} onInput=${(e) => set({ total_q: e.target.value === '' ? null : e.target.value })} /></${Field}></div>
    </div>
    <${Field} label="틀린 문항"><div class="seg" role="group" aria-label="틀린 문항">${WRONG_STATES.map(([v, t]) => html`<button type="button" class=${f.wrong_state === v ? 'on' : ''} aria-pressed=${f.wrong_state === v} onClick=${() => set({ wrong_state: v })}>${t}</button>`)}</div></${Field}>
    ${f.wrong_state === 'listed' && html`<${Field} label="틀린 번호" hint="쉼표나 띄어쓰기로 나눠요. 이어진 번호는 12-14 처럼 적어도 돼요."><input class="input" inputmode="numeric" value=${wtext} onInput=${(e) => setWtext(e.target.value)} placeholder="예) 3, 7, 12-14" /></${Field}>`}
  </${Modal}>`;
}

const blank = (yearNow) => ({ year: yearNow, term: 1, kind: '중간', subject: '영어', score: null, max: 100, total_q: null, wrong_state: 'not_entered', wrong: null });

// 학생 앱 '내 정보' 칸
export function StudentSchoolExams({ preview }) {
  const [d, setD] = useState(null);
  const [ver, setVer] = useState(0);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (preview) return;
    let on = true;
    api('/api/student/school-exams').then((r) => on && setD(r)).catch(() => {});
    return () => {
      on = false;
    };
  }, [preview, ver]);
  if (preview || !d || d.elementary) return null;
  const save = async (f) => {
    setBusy(true);
    try {
      await api('/api/student/school-exams', { method: 'PUT', body: f });
      toast('넣었어요. 선생님이 확인하면 확인됨으로 바뀌어요');
      setForm(null);
      setVer((v) => v + 1);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const del = async (r) => {
    if (!(await confirmBox({ title: `${termName(r)} ${subjName(r.subject)} 기록을 지울까요?`, ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/student/school-exams/${r.id}`, { method: 'DELETE' });
      setVer((v) => v + 1);
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<div class="card pad stack">
    <div class="row" style="align-items:center"><div style="font-weight:800;flex:1">학교 시험</div><${Btn} size="sm" kind="primary" icon="plus" onClick=${() => setForm(blank(d.year_now))}>성적 넣기</${Btn}></div>
    <div class="muted" style="font-size:13.5px">중간고사, 기말고사 점수와 틀린 문항 번호를 넣어요. 선생님이 확인한 뒤 상담 자료에 들어가요.</div>
    ${d.rows.length ? d.rows.map((r) => html`<div class="row" style="gap:8px;align-items:center;border-top:1px solid var(--line);padding-top:8px">
        <div style="flex:1;min-width:0"><div style="font-weight:700">${termName(r)} ${subjName(r.subject)} <span class="faint" style="font-weight:600">${STATUS[r.status]}</span></div>
          <div class="faint" style="font-size:13px">${scoreText(r)}, ${wrongText(r)}</div></div>
        <button type="button" class="btn link" onClick=${() => setForm({ ...r })}>고치기</button>${r.status !== 'confirmed' && html`<button type="button" class="btn link" onClick=${() => del(r)}>지우기</button>`}
      </div>`) : html`<div class="faint" style="font-size:13.5px">아직 넣은 성적이 없어요.</div>`}
    ${form && html`<${ExamForm} init=${form} subjects=${d.subjects} yearNow=${d.year_now} lockKey=${!!form.id} busy=${busy} title=${form.id ? '성적 고치기' : '학교 시험 성적 넣기'} onSave=${save} onClose=${() => setForm(null)} />`}
  </div>`;
}

// 선생님 반 → 내신 탭
export function ClassSchoolExams({ cls }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(false);
  const [ver, setVer] = useState(0);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [only, setOnly] = useState('student');
  useEffect(() => {
    let on = true;
    setErr(false);
    api(`/api/admin/school-exams?class_id=${cls.id}`).then((r) => on && setD(r)).catch(() => on && setErr(true));
    return () => {
      on = false;
    };
  }, [cls.id, ver]);
  if (err) return html`<div class="notice amber"><${Icon} name="alert" /><div>내신 기록을 읽지 못했어요. <button type="button" class="btn link" onClick=${() => setVer((v) => v + 1)}>다시 읽기</button></div></div>`;
  if (!d) return html`<${Skel} h=${120} />`;
  const reload = () => {
    setForm(null);
    setVer((v) => v + 1);
  };
  const setStatus = async (r, status) => {
    try {
      await api(`/api/admin/school-exams/${r.id}`, { method: 'PUT', body: { status, rev: r.rev } });
    } catch (e) {
      toastErr(e);
    }
    reload();
  };
  const confirmAll = async () => {
    const list = d.rows.filter((r) => r.status === 'student');
    if (!list.length || !(await confirmBox({ title: `확인 전 기록 ${list.length}개를 모두 확인할까요?`, body: '점수와 틀린 번호를 한 번 훑어본 뒤 눌러 주세요.', ok: '모두 확인' }))) return;
    let stale = 0;
    for (const r of list) {
      try {
        await api(`/api/admin/school-exams/${r.id}`, { method: 'PUT', body: { status: 'confirmed', rev: r.rev } });
      } catch (e) {
        if (e && e.code === 'stale') stale++;
        else toastErr(e);
      }
    }
    if (stale) toast(`그사이 학생이 고친 기록 ${stale}개는 확인하지 않았어요. 다시 보고 확인해 주세요`, 'err');
    reload();
  };
  const save = async (f) => {
    setBusy(true);
    try {
      if (f.id) await api(`/api/admin/school-exams/${f.id}`, { method: 'PUT', body: { score: f.score, total_q: f.total_q, wrong_state: f.wrong_state, wrong: f.wrong, status: 'confirmed', rev: f.rev } });
      else await api('/api/admin/school-exams', { method: 'POST', body: { ...f, user_id: +f.user_id } });
      toast('저장했어요');
      reload();
    } catch (e) {
      toastErr(e);
      if (e && e.code === 'stale') reload();
    }
    setBusy(false);
  };
  const del = async (r) => {
    if (!(await confirmBox({ title: `${r.name} ${termName(r)} ${subjName(r.subject)} 기록을 지울까요?`, ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/school-exams/${r.id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      toastErr(e);
    }
  };
  const exportFile = async () => {
    try {
      const r = await api('/api/admin/manager-export?kind=exams&since=0');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(r)], { type: 'application/json' }));
      a.download = `ivy-manager-exams-${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(`아이비매니저로 보낼 파일을 받았어요 (${r.rows.length}개)`);
    } catch (e) {
      toastErr(e);
    }
  };
  const studs = d.students.filter((s) => !s.elementary);
  const rows = d.rows.filter((r) => only === 'all' || r.status === only);
  const pend = d.rows.filter((r) => r.status === 'student').length;
  return html`<div>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <div class="seg" role="group" aria-label="보기">${[['student', `확인 전 ${pend}`], ['confirmed', '확인됨'], ['rejected', '다시 확인 필요'], ['all', '모두']].map(([v, t]) => html`<button type="button" class=${only === v ? 'on' : ''} aria-pressed=${only === v} onClick=${() => setOnly(v)}>${t}</button>`)}</div>
      <span class="spacer" style="flex:1"></span>
      ${pend > 0 && html`<${Btn} size="sm" onClick=${confirmAll}>확인 전 모두 확인</${Btn}>`}
      ${studs.length > 0 && html`<${Btn} size="sm" kind="primary" icon="plus" onClick=${() => setForm({ ...blank(d.year_now), user_id: String(studs[0].id) })}>대신 넣기</${Btn}>`}
      ${d.owner && html`<${Btn} size="sm" kind="ghost" icon="download" onClick=${exportFile}>아이비매니저로 보내기</${Btn}>`}
    </div>
    ${studs.length < d.students.length && html`<div class="hint" style="margin-bottom:8px">초등 학생 ${d.students.length - studs.length}명은 학교 시험을 넣지 않아요 (학원 주간평가, 월말평가는 아이비매니저에서 봐요).</div>`}
    ${rows.length ? html`<div class="card" style="padding:4px 12px"><table class="t"><thead><tr><th>학생</th><th>시험</th><th>과목</th><th>점수</th><th>틀린 문항</th><th>상태</th><th></th></tr></thead><tbody>
      ${rows.map((r) => html`<tr><td>${r.name}</td><td>${termName(r)}</td><td>${subjName(r.subject)}</td><td class="num">${scoreText(r)}</td><td>${wrongText(r)}${r.total_q ? html` <span class="faint">/ ${r.total_q}문항</span>` : ''}</td><td>${STATUS[r.status]}${r.by_kind === 'teacher' ? html` <span class="faint">(선생님)</span>` : ''}</td>
        <td style="white-space:nowrap">${r.status !== 'confirmed' && html`<button type="button" class="btn link" onClick=${() => setStatus(r, 'confirmed')}>확인</button> `}${r.status === 'student' && html`<button type="button" class="btn link" onClick=${() => setStatus(r, 'rejected')}>돌려보내기</button> `}<button type="button" class="btn link" onClick=${() => setForm({ ...r })}>고치기</button> <button type="button" class="btn link" onClick=${() => del(r)}>지우기</button></td></tr>`)}
      </tbody></table></div>` : html`<div class="card" style="padding:12px 16px"><div class="faint">${only === 'student' ? '확인할 기록이 없어요.' : '기록이 없어요.'} 학생이 앱 '내 정보 → 학교 시험'에서 넣으면 여기에 보여요.</div></div>`}
    ${form && html`<${ExamForm} init=${form} subjects=${d.subjects} yearNow=${d.year_now} lockKey=${!!form.id} students=${form.id ? null : studs} busy=${busy} title=${form.id ? `${form.name} 성적 고치기 (저장하면 확인됨)` : '대신 넣기 (저장하면 확인됨)'} onSave=${(f) => save({ ...f, id: form.id })} onClose=${() => setForm(null)} />`}
  </div>`;
}
