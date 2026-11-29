// 숙어와 구동사 사이트 단어책 — 선생님 미리보기 (설계 stage3 B단계, 11/24). 강의 화면의 '교재 PDF' 아래에 있어요.
// - 읽기만 해요. 반 설정·학생 기록·DB 는 건드리지 않아요. 학생 화면에는 아직 안 나와요 (원장님 결정 전).
// - 먼저 지금 판의 sha 를 받고(?info=1), 펼칠 때 그 sha 로 학생·교사용 파일을 받아요. 하나만 있거나 짝이 맞지 않으면 섞어 보이지 않고 이유를 보여요.
// - 원장님 계정에는 두 파일 올리기 칸이 보여요. 서버가 모양을 검사하고, 걸리면 예전 판이 그대로 남아요.
import { html, useState, useEffect, Btn, api, toast, toastErr } from './ui.js';
import { idiomInfo, idiomFetch, idiomForget, idiomPair, idiomView } from './voca/idiom.js';
import { findAt } from './voca/core.js';

const pad = (n) => String(n).padStart(2, '0');
const ERR = { not_uploaded: '아직 올린 자료가 없어요.', changed: '받는 사이에 새 판이 올라왔어요. 다시 불러와 주세요.' };
// 평소에는 쉬운 말만 보여요. 오류 코드(http_500 등)는 접힌 '진단 정보'에만 둬요.
const errText = (e) => ERR[e && e.message] || '잠시 뒤 다시 불러와 주세요.';
const Diag = ({ lines }) => html`<details class="faint" style="font-size:12px"><summary>진단 정보</summary>${lines.filter(Boolean).map((x) => html`<div>${x}</div>`)}</details>`;

function Sen({ it }) {
  const at = it.blank ? findAt(it.sen, it.form) : -1;
  if (at < 0) return html`<span>${it.sen}</span>`;
  return html`<span>${it.sen.slice(0, at)}<u><b>${it.sen.slice(at, at + it.form.length)}</b></u>${it.sen.slice(at + it.form.length)}</span>`;
}

function Upload({ onDone }) {
  const [busy, setBusy] = useState('');
  const put = async (f, file) => {
    if (!file) return;
    setBusy(f);
    try {
      const r = await api(`/api/admin/idiom?f=${f}`, { method: 'PUT', body: file, raw: true, headers: { 'Content-Type': 'application/json' } });
      toast(`올렸어요 (sha ${r.sha.slice(0, 8)})`);
      onDone();
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  return html`<div class="stack sm" style="border-top:1px solid var(--line);padding-top:12px;margin-top:10px">
    <div class="label">자료 올리기 (원장님만) · 잘못된 파일이면 거절하고 예전 판을 그대로 둬요</div>
    ${[['student', '학생용 idiom.json'], ['teacher', '교사용 idiom-teacher.json']].map(([f, label]) => html`<label class="row wrap" style="gap:8px;font-size:13.5px">
      <span style="width:170px">${label}</span><input type="file" accept="application/json,.json" disabled=${!!busy} onChange=${(e) => put(f, e.target.files[0])} />
      ${busy === f && html`<span class="faint">올리는 중…</span>`}</label>`)}
  </div>`;
}

function Unit({ s, t, guide }) {
  const [more, setMore] = useState(false);
  return html`<div class="stack sm">
    <div class="faint" style="font-size:13px">${pad(s.u)}단원 · ${s.topic || ''}</div>
    <ol style="margin:0;padding-left:22px">${s.items.map((it) => html`<li key=${it.id} style="padding:6px 0;border-bottom:1px solid var(--line)">
      <div><b>${it.en}</b> <span class="muted">${it.ko}</span> ${!it.blank && html`<span class="tag" title="예문에서 표현이 떨어져 있거나 모양이 바뀌어 빈칸 문제로 내지 않아요">빈칸 없음</span>`}</div>
      <div style="font-size:13.5px"><${Sen} it=${it} /></div>
      <div class="faint" style="font-size:13px">${it.tr}${it.src ? ` · ${it.src}` : ''}</div>
</li>`)}</ol>
    <div><${Btn} kind="ghost" size="sm" icon=${more ? 'x' : 'plus'} onClick=${() => setMore(!more)}>${more ? '교사용 접기' : '교사용 정답·채점 기준 보기'}</${Btn}></div>
    ${more && html`<div class="stack sm" style="font-size:13.5px">
      <div style="border-left:3px solid var(--line);padding-left:10px"><b>공통 채점 원칙</b><div class="muted" style="white-space:pre-line">${guide}</div></div>
      <div><b>뜻 보고 표현 쓰기 정답</b> ${t.recall.map((x, i) => `${pad(i + 1)} ${x}`).join(' · ')}</div>
      <div><b>표현 넣기</b><ol style="margin:4px 0;padding-left:22px">${t.practice.map((p) => html`<li key=${p.n}>${p.sen} <span class="muted">— ${p.a}</span><div class="faint">${p.clue}</div></li>`)}</ol></div>
      <div><b>한 문장 쓰기</b> ${t.writing.task}<div class="faint">학생 스스로 확인: ${t.writing.check} · 쓸 표현 범위: ${t.writing.scope}</div><div class="faint">목표 표현 ${t.writing.target} · 예시 ${t.writing.example} (예시는 하나의 답이에요. 유일한 정답이 아니에요)</div><div class="faint">허용 기준: ${t.writing.criteria}</div></div>
      <${Diag} lines=${s.items.map((it) => `${it.id} ${it.en}`)} />
      ${t.exam.length > 0 && html`<div><b>기출 문맥</b><ul style="margin:4px 0;padding-left:22px">${t.exam.map((e) => html`<li key=${e.id + e.src}>${e.en} <span class="faint">${e.src}</span><div class="faint">${e.clue}</div></li>`)}</ul></div>`}
    </div>`}
  </div>`;
}

export function IdiomPanel() {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ student: null, teacher: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [u, setU] = useState(1);
  const [up, setUp] = useState(false);
  const [gen, setGen] = useState(0); // 새로고침·다시 불러오기마다 늘려서, 판(sha)이 같아도 두 파일을 다시 받아요 (GPT PR601)
  const loadInfo = async () => {
    setError(null);
    setLoading(true);
    try { setInfo(await idiomInfo()); } catch (e) { setError(e); }
    setLoading(false);
  };
  useEffect(() => { loadInfo(); }, []);
  // 펼쳤을 때만 두 파일을 받아요. 판(sha)이 바뀌면 다시 받아요.
  const ss = info && info.files && info.files.student ? info.files.student.sha : '';
  const ts = info && info.files && info.files.teacher ? info.files.teacher.sha : '';
  useEffect(() => {
    if (!open || !ss || !ts) return undefined;
    let on = true; // 이 요청 세대가 지나가면(판·gen 이 바뀌면) 늦게 온 결과와 오류는 버려요
    setLoading(true);
    setError(null);
    setData({ student: null, teacher: null });
    Promise.all([idiomFetch('student', ss), idiomFetch('teacher', ts)])
      .then(([student, teacher]) => on && setData({ student, teacher }))
      .catch((e) => on && setError(e))
      .finally(() => on && setLoading(false));
    return () => { on = false; };
  }, [open, ss, ts, gen]);
  // 새로고침: 판 정보(info)를 먼저 비워요. 그러면 새 판 sha 를 받기 전에는 파일을 요청하지 않아요
  // (GPT PR601 r2: 늦게 온 info 앞에서 옛 sha 로 파일을 받다 'changed' 오류가 남아 새 자료를 덮던 경합).
  const reload = () => { idiomForget(); setInfo(null); setError(null); setData({ student: null, teacher: null }); setGen((g) => g + 1); loadInfo(); };
  // 접혀 있을 때는 두 파일을 받지 않아요. 판 정보만으로 상태를 정하고, 펼친 뒤에 받은 두 파일로 짝을 봐요.
  const view = idiomView({ info, loading: !info && loading, error, closed: !open, ...data });
  const owner = !!(info && info.owner);
  const head = html`<div class="panel-h" style="flex-wrap:wrap;row-gap:6px"><h2 style="white-space:nowrap">숙어와 구동사 단어책</h2><span class="tag" style="white-space:nowrap">선생님 미리보기</span><span class="spacer"></span>
    ${owner && html`<${Btn} kind="ghost" size="sm" icon=${up ? 'x' : 'upload'} onClick=${() => setUp(!up)}>${up ? '닫기' : '자료 올리기'}</${Btn}>`}
    <${Btn} kind="ghost" size="sm" icon="refresh" onClick=${reload} title="새 판 확인">새로고침</${Btn}></div>`;
  const shell = (body) => html`<section class="panel" style="margin-top:18px">${head}<div class="panel-b">${body}${owner && up && html`<${Upload} onDone=${() => { setUp(false); reload(); }} />`}</div></section>`;
  if (view === 'error') return shell(html`<div class="row wrap" style="gap:10px;font-size:13.5px"><span class="muted">숙어 자료를 불러오지 못했어요. ${errText(error)}</span><${Btn} kind="ghost" size="sm" icon="refresh" onClick=${reload}>다시 불러오기</${Btn}></div><${Diag} lines=${[error && error.message]} />`);
  if (view === 'loading' && !info) return shell(html`<div class="faint" style="font-size:13.5px">숙어 자료 판을 확인하는 중이에요.</div>`);
  if (view === 'empty') return shell(html`<div class="faint" style="font-size:13.5px">아직 올린 숙어 자료가 없어요. 학생에게는 보이지 않아요.</div>`);
  if (view === 'partial') return shell(html`<div class="muted" style="font-size:13.5px">${info.files.student ? '교사용' : '학생용'} 파일이 아직 없어요. 두 파일이 모두 있어야 미리 볼 수 있어요 (한 파일만으로 섞어 보이지 않아요).</div>`);
  const ver = html`<div class="faint" style="font-size:12.5px">학생용 ${info.files.student.ver} · 교사용 ${info.files.teacher.ver} · 학생 화면에는 아직 안 나와요</div>
    <${Diag} lines=${[`학생용 sha ${ss}`, `교사용 sha ${ts}`, `교사용 짝 학생 sha ${info.files.teacher.pair || '(없음)'}`]} />`;
  if (view === 'closed') return shell(html`<div class="stack sm">${ver}<div><${Btn} kind="secondary" size="sm" icon="book" onClick=${() => setOpen(true)}>60단원 미리 보기</${Btn}></div></div>`);
  if (view === 'loading') return shell(html`<div class="stack sm">${ver}<div class="faint" style="font-size:13.5px">600표현을 불러오는 중이에요.</div></div>`);
  if (view === 'mismatch') {
    const p = idiomPair(data.student, data.teacher, ss);
    return shell(html`<div class="stack sm">${ver}<div class="muted" style="font-size:13.5px">학생용과 교사용 파일의 판이 맞지 않아 보여 드리지 않아요. 같은 생성기 실행에서 나온 두 파일을 함께 올려 주세요.</div><ul class="faint" style="font-size:13px">${p.slice(0, 5).map((x) => html`<li>${x}</li>`)}</ul></div>`);
  }
  const s = data.student.units[u - 1];
  const t = data.teacher.units[u - 1];
  return shell(html`<div class="stack sm">${ver}
    <div class="row wrap" style="gap:8px"><select class="input" style="width:auto" value=${u} onChange=${(e) => setU(+e.target.value)} aria-label="단원">
      ${data.student.units.map((x) => html`<option value=${x.u}>${pad(x.u)}단원 · ${x.topic || ''}</option>`)}</select>
      <${Btn} kind="ghost" size="sm" disabled=${u <= 1} onClick=${() => setU(u - 1)}>이전</${Btn}><${Btn} kind="ghost" size="sm" disabled=${u >= 60} onClick=${() => setU(u + 1)}>다음</${Btn}>
      <${Btn} kind="ghost" size="sm" icon="x" onClick=${() => setOpen(false)}>접기</${Btn}></div>
    <${Unit} key=${u} s=${s} t=${t} guide=${data.teacher.guide} /></div>`);
}
