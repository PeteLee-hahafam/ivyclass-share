// 아이비 리스닝 선생님 화면: 듣기 자료실(강의 → 듣기), 듣기 하나(파일, 정답, 대본), 자료 한꺼번에 넣기, 지문 듣기 만들기,
// 반 → 듣기(반에 내기와 결과), 녹음 확인 결과
import { html, useState, useEffect, useRef, api, Icon, Btn, Field, Seg, Empty, Skel, Modal, toast, toastErr, confirmBox, fmtDate, fmtBytes, go, useAsync, matches } from '../ui.js';
import { LEVEL, KIND, KIND_SHORT, MARKS, metaLine, fmtT, ansText, spName, gradeName , loadCss } from './common.js';
import { compareListenDraft, applyListenChoices } from './editmerge.js';

loadCss();

const STATUS = { ready: ['풀 수 있어요', 'ivy'], draft: ['만드는 중', 'amber'], hidden: ['숨겼어요', ''] };
const TASK = { listen_build: '문항 나누기', listen_tts: '음원 만들기', listen_fetch: 'EBS 음원 받기' };
const taskLine = (t) => {
  if (!t) return null;
  if (t.status === 'failed') return html`<span class="chip rose" title=${t.error || ''}>${TASK[t.kind]} 실패</span>`;
  if (t.status === 'running') return html`<span class="chip sky"><span class="dot pulse"></span>${TASK[t.kind]} ${t.progress || 0}%</span>`;
  return html`<span class="chip sky">${TASK[t.kind]} 차례 기다림</span>`;
};

// ------------------------------------------------------------ 올리기 (진행률이 보이게 XMLHttpRequest 로)
function putFile(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('X-Ivy', '1');
    x.setRequestHeader('Content-Type', file.type || (/\.mp3$/i.test(file.name) ? 'audio/mpeg' : /\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/octet-stream'));
    x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let d = {};
      try {
        d = JSON.parse(x.responseText || '{}');
      } catch {
        /* 빈 응답 */
      }
      if (x.status >= 200 && x.status < 300) resolve(d);
      else reject(new Error(d.error || '올리지 못했어요.'));
    };
    x.onerror = () => reject(new Error('인터넷 연결을 확인해 주세요.'));
    x.send(file);
  });
}
const audioDuration = (file) =>
  new Promise((resolve) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    const done = (v) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 10) / 10 : null);
    a.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    a.src = url;
  });
const fixType = (file) => {
  if (file.type) return file;
  const t = /\.mp3$/i.test(file.name) ? 'audio/mpeg' : /\.m4a$/i.test(file.name) ? 'audio/mp4' : /\.wav$/i.test(file.name) ? 'audio/wav' : /\.pdf$/i.test(file.name) ? 'application/pdf' : '';
  return t ? new File([file], file.name, { type: t }) : file;
};
async function uploadRole(id, role, file, onProgress) {
  const f = fixType(file);
  const dur = role === 'audio' ? await audioDuration(f) : null;
  return putFile(`/api/admin/listen/${id}/file?what=${role}${dur ? `&duration=${dur}` : ''}`, f, onProgress);
}

// ------------------------------------------------------------ 파일 이름 읽기: 학년, 해, 달, 시험 종류, 파일 역할
// 예: '2024년 3월 고1 모의고사 듣기.mp3', '2025학년도_고3_6월모평_영어_듣기대본.pdf', '고3-[2023-06] 평가원.pdf', '2024년 1회 중2 영어듣기능력평가.mp3'
// 듣기 찍기 구분 (0032): 처음 낼 때까지 앱에서 들은 음원이 이 비율(%) 아래면 반 표에 알려 줘요
const HEARD_LOW = 50;

export function parseName(path) {
  const s = String(path || '').normalize('NFKC').replace(/[＿_]/g, ' ');
  const base = s.split('/').pop();
  const ext = (base.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
  let role = null;
  if (/^(mp3|m4a|wav|ogg|aac)$/i.test(ext)) role = 'audio';
  else if (/^pdf$/i.test(ext)) role = /대본|스크립트|script/i.test(base) ? 'script' : /정답|해설|답지|답안/.test(base) ? 'answer' : 'paper';
  let level = 'high';
  let grade = null;
  let m;
  if ((m = s.match(/중\s*([123])(?!\d)/))) {
    level = 'mid';
    grade = Number(m[1]);
  } else if ((m = s.match(/초\s*([3-6])(?!\d)/))) {
    level = 'elem';
    grade = Number(m[1]);
  } else if ((m = s.match(/고\s*([123])(?!\d)/))) grade = Number(m[1]);
  else if ((m = s.match(/([123])\s*학년/))) grade = Number(m[1]);
  if (!grade && /중학|중등/.test(s)) level = 'mid';
  if (/수능|대학수학능력시험/.test(s) && !grade && level === 'high') grade = 3;
  // 시험 종류
  let kind = 'hak';
  if (level === 'mid') kind = 'sido';
  else if (/평가원|모의평가|모평/.test(s)) kind = 'mo';
  else if (/수능|대학수학능력시험/.test(s)) kind = 'csat';
  // 해와 달: [2023-06], 2024년 3월, 2025학년도, 23년
  let year = null;
  let month = null;
  let ay = null;
  if ((m = s.match(/\[?(20\d\d)\s*[-.]\s*(\d{1,2})\]?/))) {
    year = Number(m[1]);
    month = Number(m[2]);
  }
  if ((m = s.match(/(20\d\d)\s*학년도/))) ay = Number(m[1]);
  if (!year && (m = s.match(/(20\d\d)\s*년?/))) year = Number(m[1]);
  if (!year && (m = s.match(/(?:^|[^\d])(\d\d)\s*년/))) year = 2000 + Number(m[1]);
  if (!month && (m = s.match(/(\d{1,2})\s*월/))) month = Number(m[1]);
  if (kind === 'csat' && month && month !== 11) kind = 'mo'; // '대학수학능력시험 6월 모의평가'
  if (kind === 'csat') month = 11;
  if (level === 'mid' && (m = s.match(/([12])\s*회/))) month = Number(m[1]);
  // 학년도: 고3 모의평가와 수능은 시험 본 해보다 한 해 뒤 (2025학년도 6월 모평 = 2024년 6월)
  if (ay) year = kind === 'mo' || kind === 'csat' || grade === 3 ? ay - 1 : ay;
  return { role, level, grade, year, month, kind, ext };
}
export function slugOf(t) {
  const p = t.level === 'mid' ? 'm' : t.level === 'elem' ? 'e' : 'h';
  return `${p}${t.grade || 0}-${t.year || 0}-${String(t.month || 0).padStart(2, '0')}${t.kind === 'mo' ? '-mo' : t.kind === 'csat' ? '-csat' : ''}`;
}
export function titleOf(t) {
  if (t.level === 'mid') return `${t.year}년 ${t.month ? `${t.month}회 ` : ''}중${t.grade || ''} 영어듣기능력평가`;
  const g = t.grade ? `고${t.grade} ` : '';
  if (t.kind === 'csat') return `${t.year}년 11월 수능 영어 듣기 (${t.year + 1}학년도)`;
  if (t.kind === 'mo') return `${t.year}년 ${t.month}월 ${g}모의평가 영어 듣기${t.grade === 3 ? ` (${t.year + 1}학년도)` : ''}`;
  return `${t.year}년 ${t.month}월 ${g}전국연합학력평가 영어 듣기`;
}
// 파일들을 시험마다 묶어요 (같은 학년, 해, 달, 종류). 모르는 것이 있으면 따로 둬요
export function groupFiles(files) {
  const groups = new Map();
  const skipped = [];
  for (const f of files) {
    const path = f.webkitRelativePath || f.name;
    const p = parseName(path);
    if (!p.role) {
      if (/\.(zip|hwp|hwpx|alz|egg)$/i.test(f.name)) skipped.push({ name: path, why: /\.zip|\.alz|\.egg/i.test(f.name) ? '압축 파일은 풀어서 넣어 주세요' : '한글 파일은 PDF로 바꿔서 넣어 주세요' });
      continue;
    }
    if (!p.year || !p.month || !p.grade) {
      skipped.push({ name: path, why: '파일 이름에서 학년, 해, 달을 찾지 못했어요' });
      continue;
    }
    const key = slugOf(p);
    let g = groups.get(key);
    if (!g) {
      g = { key, meta: { level: p.level, grade: p.grade, year: p.year, month: p.month, kind: p.kind }, files: {}, extra: [] };
      groups.set(key, g);
    }
    if (g.files[p.role]) g.extra.push(path);
    else g.files[p.role] = f;
  }
  const list = [...groups.values()].map((g) => ({ ...g, slug: g.key, title: titleOf(g.meta), on: !!g.files.audio }));
  list.sort((a, b) => a.meta.level.localeCompare(b.meta.level) || (a.meta.grade || 0) - (b.meta.grade || 0) || b.meta.year - a.meta.year || b.meta.month - a.meta.month);
  return { list, skipped };
}

// ------------------------------------------------------------ 듣기 자료실 (강의 → 듣기)
export function ListenLibrary() {
  const { data, loading, reload } = useAsync(() => api('/api/admin/listen'), []);
  const [lv, setLv] = useState('');
  const [st, setSt] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const tests = data ? data.tests : [];
  const busy = tests.some((t) => t.task && t.task.status !== 'failed');
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => reload(true), 15000);
    return () => clearInterval(t);
  }, [busy]);
  const shown = tests.filter((t) => (!lv || t.level === lv) && (!st || t.status === st) && (!q || matches(`${t.title} ${metaLine(t)}`, q)));
  const groups = [];
  for (const t of shown) {
    const k = `${LEVEL[t.level]}${t.grade ? ` ${t.grade}학년` : ''}`;
    let g = groups.find((x) => x[0] === k);
    if (!g) groups.push((g = [k, []]));
    g[1].push(t);
  }
  const count = (f) => tests.filter(f).length;
  // 만들어 둔 초등 듣기(elem.json, 3~6학년 12회)를 넣어요. 엔진이 무료 목소리로 음원을 만들면 학생에게 보여요
  const [seeding, setSeeding] = useState(false);
  const seedElem = async () => {
    setSeeding(true);
    try {
      const pk = await (await fetch('/assets/listen/elem.json')).json();
      let n = 0;
      for (const t of pk.tests) {
        const r = await api('/api/admin/listen', { method: 'POST', body: { ...t, reuse: true } });
        if (!r.reused) n++;
      }
      toast(n ? `초등 듣기 ${n}회를 넣었어요. 학원 PC 엔진이 음원을 만들면 학생에게 보여요` : '초등 듣기는 이미 다 들어 있어요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setSeeding(false);
  };
  return html`<div class="page">
    <div class="ph"><div><a class="crumb" href="#/lectures"><${Icon} name="chevronLeft" size="sm" />강의</a><h1>듣기 평가</h1>
      <div class="sub">학생 앱 듣기 탭에서 음원을 들으며 바로 풀고 채점해요. 채점한 뒤에는 대본, 받아쓰기, 따라읽기를 할 수 있어요.</div></div>
      <div class="actions">
        <div class="search-in"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="제목으로 찾기" aria-label="듣기 찾기" /></div>
        <${Btn} icon="bookOpen" onClick=${() => setModal('passage')}>지문 듣기 만들기</${Btn}>
        <${Btn} icon="plus" onClick=${() => setModal('new')}>새 듣기</${Btn}>
        <${Btn} kind="primary" icon="upload" onClick=${() => setModal('import')}>자료 한꺼번에 넣기</${Btn}>
      </div></div>
    <div class="pick-row" style="margin-bottom:10px">
      <button class=${`pick ${!lv ? 'on' : ''}`} onClick=${() => setLv('')}>전체<small>${tests.length}</small></button>
      ${['high', 'mid', 'elem'].map((k) => html`<button class=${`pick ${lv === k ? 'on' : ''}`} onClick=${() => setLv(k)}>${LEVEL[k]}<small>${count((t) => t.level === k)}</small></button>`)}
      ${data && !tests.some((t) => /^e\d-\d\d$/.test(t.slug || '')) && html`<${Btn} kind="ghost" size="sm" icon="plus" busy=${seeding} onClick=${seedElem}>만들어 둔 초등 듣기 12회 넣기</${Btn}>`}
    </div>
    <div class="tabs" role="tablist">${[['', '모두'], ['ready', '풀 수 있어요'], ['draft', '만드는 중'], ['hidden', '숨겼어요']].map(([k, t]) => html`<button role="tab" aria-selected=${st === k} class=${st === k ? 'on' : ''} onClick=${() => setSt(k)}>${t}<span class="n num">${k ? count((x) => x.status === k && (!lv || x.level === lv)) : count((x) => !lv || x.level === lv)}</span></button>`)}</div>
    ${loading && !data ? html`<${Skel} h=${60} /><${Skel} h=${60} /><${Skel} h=${60} />`
      : !shown.length ? html`<div class="panel"><${Empty} icon="headphones" title=${tests.length ? '맞는 듣기가 없어요' : '듣기가 아직 없어요'}
          action=${!tests.length && html`<${Btn} kind="primary" icon="upload" onClick=${() => setModal('import')}>자료 한꺼번에 넣기</${Btn}>`}>${tests.length ? '다른 조건으로 찾아보세요.' : '모의고사 듣기 mp3와 문제지 PDF가 든 폴더를 고르면, 시험마다 묶어서 넣고 엔진이 문항을 나눠요.'}</${Empty}></div>`
      : groups.map(([k, ts]) => html`<div class="lgroup-h"><h3>${k}</h3><span class="num">${ts.length}개</span></div>
        <ul class="panel rows lt-alist">${ts.map((t) => html`<li>
          <a class="lt-arow" href=${`#/listen/${t.id}`}><div class="lt-atx"><b>${t.title}</b><small>${metaLine(t)}${t.users ? `, ${t.users}명 풀었어요${t.avg !== null ? ` (평균 ${Math.round(t.avg * 100)}%)` : ''}` : ''}</small></div>
            <div class="lt-achips">${taskLine(t.task)}${t.classes.map((c) => html`<span class="chip"><span class="cls-dot" style=${c.color ? `background:${c.color}` : ''}></span>${c.name}</span>`)}
              <span class=${`chip ${STATUS[t.status][1]}`}>${STATUS[t.status][0]}</span></div></a></li>`)}</ul>`)}
    ${modal === 'import' && html`<${ImportModal} have=${tests} onClose=${() => setModal(null)} onDone=${() => reload(true)} />`}
    ${modal === 'new' && html`<${NewModal} onClose=${() => setModal(null)} />`}
    ${modal === 'passage' && html`<${PassageModal} made=${data ? data.passages || [] : []} onClose=${() => setModal(null)} onDone=${() => { setModal(null); reload(true); }} />`}
  </div>`;
}

// 새 듣기 (직접 만들기): 이름과 학년, 문항 수만 정하고 자세한 것은 듣기 화면에서
function NewModal({ onClose }) {
  const [f, setF] = useState({ title: '', level: 'high', grade: 1, year: new Date().getFullYear(), month: 3, kind: 'hak', n: 17 });
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const qs = Array.from({ length: Math.max(1, Math.min(40, Number(f.n) || 1)) }, (_, i) => ({ no: i + 1 }));
      const r = await api('/api/admin/listen', { method: 'POST', body: { ...f, title: f.title || titleOf(f), data: { qs } } });
      onClose();
      go(`/listen/${r.id}`);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return html`<${Modal} title="새 듣기" onClose=${onClose} footer=${html`<${Btn} kind="ghost" onClick=${onClose}>닫기</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${make}>만들기</${Btn}>`}>
    <div class="grid2">
      <${Field} label="학교"><select class="input" value=${f.level} onChange=${(e) => setF({ ...f, level: e.target.value, kind: e.target.value === 'mid' ? 'sido' : e.target.value === 'elem' ? 'made' : 'hak', n: e.target.value === 'mid' ? 20 : e.target.value === 'elem' ? 10 : 17 })}>${['high', 'mid', 'elem'].map((k) => html`<option value=${k}>${LEVEL[k]}</option>`)}</select></${Field}>
      <${Field} label="학년"><input class="input" type="number" min="1" max="6" value=${f.grade} onInput=${set('grade')} /></${Field}>
      <${Field} label="시험 종류"><select class="input" value=${f.kind} onChange=${set('kind')}>${Object.entries(KIND).filter(([k]) => k !== 'passage').map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select></${Field}>
      <${Field} label="문항 수"><input class="input" type="number" min="1" max="40" value=${f.n} onInput=${set('n')} /></${Field}>
      <${Field} label="해"><input class="input" type="number" value=${f.year} onInput=${set('year')} /></${Field}>
      <${Field} label=${f.level === 'mid' ? '회' : '달'}><input class="input" type="number" min="1" max="12" value=${f.month} onInput=${set('month')} /></${Field}>
    </div>
    <${Field} label="제목" hint="비워 두면 학년과 날짜로 지어요"><input class="input" value=${f.title} onInput=${set('title')} placeholder=${titleOf({ ...f, grade: Number(f.grade), year: Number(f.year), month: Number(f.month) })} /></${Field}>
  </${Modal}>`;
}

// ------------------------------------------------------------ 자료 한꺼번에 넣기: 폴더를 고르면 시험마다 묶어서 넣고 엔진에게 맡겨요
function ImportModal({ have, onClose, onDone }) {
  const [plan, setPlan] = useState(null);
  const [run, setRun] = useState(null); // {i, n, msg, pct, done:[], fail:[]}
  const dirRef = useRef(null);
  const fileRef = useRef(null);
  const bySlug = new Map(have.map((t) => [t.slug, t]));
  const pick = (files) => {
    const g = groupFiles([...files]);
    setPlan(g);
  };
  const start = async () => {
    const list = plan.list.filter((g) => g.on);
    const st = { i: 0, n: list.length, msg: '', pct: 0, done: [], fail: [] };
    setRun({ ...st });
    for (const g of list) {
      st.i++;
      st.msg = g.title;
      st.pct = 0;
      setRun({ ...st });
      try {
        const r = await api('/api/admin/listen', { method: 'POST', body: { ...g.meta, slug: g.slug, title: g.title, reuse: true } });
        const roles = ['audio', 'paper', 'script', 'answer'].filter((k) => g.files[k]);
        for (let k = 0; k < roles.length; k++) {
          await uploadRole(r.id, roles[k], g.files[roles[k]], (p) => {
            st.pct = Math.round(((k + p / 100) / roles.length) * 100);
            setRun({ ...st });
          });
        }
        if (g.files.audio) await api(`/api/admin/listen/${r.id}/build`, { method: 'POST', body: {} });
        st.done.push(g.title);
      } catch (e) {
        st.fail.push(`${g.title}: ${e.message}`);
      }
      setRun({ ...st });
    }
    st.msg = '';
    setRun({ ...st, end: true });
    onDone();
  };
  const toggle = (k) => setPlan({ ...plan, list: plan.list.map((g) => (g.key === k ? { ...g, on: !g.on } : g)) });
  const allOn = plan && plan.list.length && plan.list.every((g) => g.on);
  const ROLE = { audio: '음원', paper: '문제지', script: '대본', answer: '정답' };
  return html`<${Modal} wide title="듣기 자료 한꺼번에 넣기" onClose=${run && !run.end ? null : onClose}
    footer=${run ? html`${run.end ? html`<${Btn} kind="primary" onClick=${onClose}>닫기</${Btn}>` : html`<span class="faint num" style="margin-right:auto">${run.i}/${run.n} 넣는 중</span>`}`
      : plan ? html`<${Btn} kind="ghost" onClick=${() => setPlan(null)}>다시 고르기</${Btn}><${Btn} kind="primary" icon="upload" disabled=${!plan.list.some((g) => g.on)} onClick=${start}>${plan.list.filter((g) => g.on).length}개 넣기</${Btn}>` : null}>
    ${run ? html`<div class="lt-run">
        ${!run.end && html`<div><b>${run.msg}</b><div class="bar" style="margin-top:8px"><i style=${`width:${run.pct}%`}></i></div></div>`}
        ${run.end && html`<p><b>${run.done.length}개를 넣었어요.</b> 학원 PC 엔진이 음원을 받아 적어 문항을 나누고, 문제지에서 정답을 읽어요. 다 되면 저절로 학생에게 보여요.</p>`}
        ${run.fail.length > 0 && html`<div class="notice warn" style="margin-top:10px">${run.fail.map((x) => html`<div>${x}</div>`)}</div>`}
      </div>`
      : !plan ? html`<div class="lt-drop">
          <p>모의고사 듣기 mp3와 문제지 PDF가 든 폴더를 골라 주세요. 파일 이름에서 학년, 해, 달을 읽어 시험마다 묶어요.</p>
          <p class="faint" style="font-size:13px">예: 2024년 3월 고1 모의고사 듣기.mp3, 2025학년도 고3 6월 모평 듣기대본.pdf, 2024년 1회 중2 영어듣기능력평가.mp3</p>
          <div class="row" style="gap:8px;justify-content:center;margin-top:14px">
            <${Btn} kind="primary" icon="upload" onClick=${() => dirRef.current.click()}>폴더 고르기</${Btn}>
            <${Btn} onClick=${() => fileRef.current.click()}>파일 고르기</${Btn}>
          </div>
          <input type="file" ref=${dirRef} webkitdirectory multiple hidden onChange=${(e) => pick(e.target.files)} />
          <input type="file" ref=${fileRef} multiple accept=".mp3,.m4a,.wav,.pdf,audio/*,application/pdf" hidden onChange=${(e) => pick(e.target.files)} />
        </div>`
      : html`<div>
          ${!plan.list.length ? html`<${Empty} icon="headphones" title="넣을 듣기를 찾지 못했어요">파일 이름에 학년(고1), 해(2024년), 달(3월)이 들어 있어야 해요.</${Empty}>`
            : html`<label class="qz-only" style="margin:0 0 8px"><input type="checkbox" checked=${allOn} onChange=${(e) => setPlan({ ...plan, list: plan.list.map((g) => ({ ...g, on: e.target.checked && !!g.files.audio })) })} />모두 고르기</label>
            <ul class="lt-plan">${plan.list.map((g) => {
              const old = bySlug.get(g.slug);
              return html`<li class=${g.on ? 'on' : ''}><label><input type="checkbox" checked=${g.on} disabled=${!g.files.audio && !old} onChange=${() => toggle(g.key)} />
                <span class="lt-pt"><b>${g.title}</b><small>${['audio', 'paper', 'script', 'answer'].filter((k) => g.files[k]).map((k) => ROLE[k]).join(', ') || '파일 없음'}${!g.files.audio ? ', 음원이 없어요' : ''}${old ? ', 이미 있어서 파일만 바꿔요' : ''}</small></span></label></li>`;
            })}</ul>`}
          ${plan.skipped.length > 0 && html`<details class="lt-skip"><summary>넣지 않은 파일 ${plan.skipped.length}개</summary><ul>${plan.skipped.slice(0, 80).map((x) => html`<li><span>${x.name}</span><small>${x.why}</small></li>`)}</ul></details>`}
        </div>`}
  </${Modal}>`;
}

// ------------------------------------------------------------ 지문 듣기 만들기: 강의 지문을 엔진 목소리로 문장마다 읽어요
function PassageModal({ made = [], onClose, onDone }) {
  const { data } = useAsync(() => api('/api/admin/lectures'), []);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const have = new Set(made);
  const list = data ? (data.lectures || []).filter((l) => l.status === 'done' && (l.tool !== 'manual' || l.has_script)) : [];
  const shown = list.filter((l) => !q || matches(`${l.source || ''} ${l.title}`, q));
  const open = shown.filter((l) => !have.has(l.id));
  const allOn = open.length > 0 && open.every((l) => sel.has(l.id));
  const flip = (id) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  // 찾은 강의 가운데 아직 지문 듣기가 없는 것을 한꺼번에 골라요 (다시 누르면 풀어요)
  const flipAll = () => {
    const n = new Set(sel);
    open.forEach((l) => (allOn ? n.delete(l.id) : n.add(l.id)));
    setSel(n);
  };
  // 서버는 한 번에 30개씩 받아서, 많으면 30개씩 나눠 보내요
  const make = async () => {
    setBusy(true);
    const ids = [...sel];
    let madeN = 0;
    let skipped = 0;
    try {
      for (let i = 0; i < ids.length; i += 30) {
        if (ids.length > 30) setStep(`${Math.min(i + 30, ids.length)}/${ids.length}`);
        const r = await api('/api/admin/listen/from-lectures', { method: 'POST', body: { lecture_ids: ids.slice(i, i + 30) } });
        madeN += r.made.length;
        skipped += r.skipped || 0;
      }
      toast(madeN ? `지문 듣기 ${madeN}개를 만들었어요${skipped ? ` (${skipped}개는 이미 있거나 지문이 없어요)` : ''}. 엔진이 음원을 만들면 학생에게 보여요` : '새로 만들 지문이 없어요 (이미 만들었거나 지문이 없어요)');
      onDone();
    } catch (e) {
      if (madeN) toast(`지문 듣기 ${madeN}개는 만들었어요. 나머지는 다시 해 주세요`, 'err');
      toastErr(e);
    }
    setStep('');
    setBusy(false);
  };
  return html`<${Modal} wide title="지문 듣기 만들기" onClose=${onClose} footer=${html`<span class="faint num" style="margin-right:auto">${sel.size}개 골랐어요</span><${Btn} kind="primary" busy=${busy} disabled=${!sel.size} onClick=${make}>${step ? `만드는 중 ${step}` : '만들기'}</${Btn}>`}>
    <p style="margin-top:0">강의 지문을 학원 PC 엔진의 목소리로 문장마다 읽어서 듣기를 만들어요. 학생은 들으며 대본을 보고, 받아쓰기와 따라읽기, 쉐도잉을 해요.</p>
    <div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <div class="search-in" style="flex:1;min-width:180px"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="출처, 제목으로 찾기" /></div>
      ${data && html`<${Btn} kind="ghost" size="sm" icon=${allOn ? 'x' : 'check'} disabled=${!open.length} onClick=${flipAll}>${allOn ? '고른 것 풀기' : `아직 안 만든 ${open.length}개 모두 고르기`}</${Btn}>`}
    </div>
    ${!data ? html`<${Skel} h=${200} />` : !shown.length ? html`<${Empty} icon="bookOpen" title=${list.length ? '맞는 강의가 없어요' : '지문이 있는 강의가 없어요'}>${list.length ? '다른 말로 찾아보세요.' : '강의를 만들면 그 지문으로 지문 듣기를 만들 수 있어요.'}</${Empty}>`
      : html`<ul class="lt-plan">${shown.map((l) => {
          const done = have.has(l.id);
          return html`<li class=${sel.has(l.id) ? 'on' : ''}><label><input type="checkbox" checked=${sel.has(l.id)} disabled=${done} onChange=${() => flip(l.id)} />
            <span class="lt-pt"><b>${l.source || l.title}</b>${l.source && html`<small>${l.title}</small>`}</span>${done && html`<span class="chip ivy" style="margin-left:auto">만들었어요</span>`}</label></li>`;
        })}</ul>`}
  </${Modal}>`;
}

// ------------------------------------------------------------ 듣기 하나: 파일, 엔진, 정답과 문항
export function ListenDetail({ id }) {
  const { data, error, reload } = useAsync(() => api(`/api/admin/listen/${id}`), [id]);
  const [d, setD] = useState(null); // 고치는 중인 문항 자료
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(-1);
  const [busy, setBusy] = useState('');
  const [modal, setModal] = useState(null);
  const [up, setUp] = useState(null);
  const [write, setWrite] = useState('');
  const updating = useRef(false);
  const editVersion = useRef(0);
  const draft = useRef(null);
  const base = useRef(null);
  const [conflict, setConflict] = useState(null);
  const audioRef = useRef(null);
  const showDraft = (next) => {
    draft.current = next;
    setD(next);
  };
  useEffect(() => {
    if (data && !dirty) {
      base.current = { data: data.data, rev: data.rev };
      showDraft(data.data);
    }
  }, [data]);
  const task = data && data.task;
  const working = task && (task.status === 'queued' || task.status === 'running');
  useEffect(() => {
    if (!working) return undefined;
    const t = setInterval(() => reload(true), 8000);
    return () => clearInterval(t);
  }, [working]);
  if (error) return html`<div class="page"><div class="panel"><${Empty} icon="alert" title="듣기를 열 수 없어요" action=${html`<${Btn} onClick=${() => go('/listen')}>듣기 목록으로</${Btn}>`}>${error.message}</${Empty}></div></div>`;
  if (!data || !d) return html`<div class="page"><${Skel} h=${34} w="50%" mb=${16} /><${Skel} h=${140} /><${Skel} h=${300} /></div>`;
  const t = data.test;
  const qs = d.qs;
  const changeQuestions = (next) => {
    editVersion.current += 1;
    showDraft({ ...d, qs: next });
    setDirty(true);
  };
  const edit = (i, patch, lock) => {
    const next = qs.map((x, k) => (k === i ? { ...x, ...patch, lock: [...new Set([...(x.lock || []), ...(lock || [])])] } : x));
    changeQuestions(next);
  };
  const adopt = (next, latest) => {
    base.current = latest;
    showDraft(next);
    setDirty(true);
    setOpen(-1);
    setConflict(null);
    toast('수정 내용을 합쳤어요. 확인한 뒤 저장해 주세요.');
  };
  const save = async (status, withDraft = true) => {
    if (updating.current) return;
    updating.current = true;
    setWrite(status ? 'status' : 'save');
    const version = editVersion.current;
    try {
      const r = await api(`/api/admin/listen/${id}`, { method: 'PUT', body: { ...(withDraft ? { data: draft.current, base_rev: base.current?.rev } : {}), ...(status ? { status } : {}) } });
      if (withDraft && r.rev) base.current = { data: r.data, rev: r.rev };
      if (withDraft && editVersion.current !== version) {
        toast('먼저 고친 내용은 저장했어요. 그 뒤에 고친 내용이 남아 있어요.');
      } else if (withDraft) {
        setDirty(false);
        toast(r.status === 'ready' ? '저장했어요. 학생 앱에 보여요' : r.status === 'hidden' ? '저장했어요. 학생에게는 숨겨 둬요' : '저장했어요');
      } else {
        toast(status === 'ready' ? '학생 앱에 보여요' : '학생에게 숨겼어요');
      }
      await reload(true);
    } catch (e) {
      if (withDraft && e.code === 'stale' && e.details?.rev && base.current) {
        const result = compareListenDraft(base.current.data, draft.current, e.details.data);
        if (result.conflicts.length) setConflict({ result, latest: e.details });
        else adopt(result.data, e.details);
      } else {
        toastErr(e);
        if (e.code === 'stale') await reload(true);
      }
    } finally {
      updating.current = false;
      setWrite('');
    }
  };
  const setStatus = (status) => save(status, dirty);
  const upload = async (role, file) => {
    if (!file) return;
    setUp({ role, pct: 0 });
    try {
      await uploadRole(id, role, file, (p) => setUp({ role, pct: p }));
      toast('올렸어요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setUp(null);
  };
  const runTask = async (kind) => {
    setBusy(kind);
    try {
      const r = await api(`/api/admin/listen/${id}/${kind}`, { method: 'POST', body: { force: true } });
      toast(r.already ? '이미 엔진이 하고 있어요' : '학원 PC 엔진에게 맡겼어요');
      reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const remove = async () => {
    if (!(await confirmBox({ title: '이 듣기를 지울까요?', body: '음원과 문제지, 학생들이 푼 기록과 녹음 결과가 모두 지워져요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/listen/${id}`, { method: 'DELETE' });
      toast('지웠어요');
      go('/listen');
    } catch (e) {
      toastErr(e);
    }
  };
  const setN = (n) => {
    const k = Math.max(1, Math.min(40, Number(n) || 1));
    const next = Array.from({ length: k }, (_, i) => qs[i] || { no: i + 1 });
    changeQuestions(next);
  };
  const now = () => (audioRef.current ? Math.round(audioRef.current.currentTime * 10) / 10 : 0);
  const fileRow = (role, label, has, hint, accept) => html`<li class="lt-frow">
    <span class="lt-fic"><${Icon} name=${role === 'audio' ? 'audioLines' : 'fileText'} /></span>
    <span class="lt-ftx"><b>${label}</b><small>${has ? (role === 'audio' ? `${t.duration ? fmtT(t.duration) : ''}${t.audio_bytes ? `, ${fmtBytes(t.audio_bytes)}` : ''}` : '올렸어요') : hint}</small></span>
    ${up && up.role === role ? html`<span class="num faint">${up.pct}%</span>` : html`${has && role !== 'audio' && html`<a class="btn ghost sm" href=${role === 'paper' ? data.files.paper : data.files.files[role]} target="_blank" rel="noopener">열기</a>`}
      <label class="btn secondary sm">${has ? '바꾸기' : '올리기'}<input type="file" class="sr" accept=${accept} onChange=${(e) => upload(role, e.target.files[0])} /></label>`}
  </li>`;
  const needs = data.ready.ok ? null : data.ready.why;
  return html`<div class="page lt-detail">
    <div class="ph"><div style="min-width:0"><a class="crumb" href="#/listen"><${Icon} name="chevronLeft" size="sm" />듣기 평가</a>
      <h1>${t.title}</h1><div class="sub">${metaLine(t)}, ${KIND[t.kind]}</div></div>
      <div class="actions">
        <span class=${`chip ${STATUS[t.status][1]}`}>${STATUS[t.status][0]}</span>
        <${Btn} kind="ghost" size="sm" icon="pencil" onClick=${() => setModal('meta')}>정보 고치기</${Btn}>
        <a class="btn secondary sm" href=${`/lprint.html#${id}`} target="_blank" rel="noopener"><${Icon} name="printer" size="sm" />인쇄</a>
        ${t.status === 'ready' ? html`<${Btn} size="sm" busy=${write === 'status'} disabled=${!!write} onClick=${() => setStatus('hidden')}>학생에게 숨기기</${Btn}>`
          : html`<${Btn} size="sm" busy=${write === 'status'} disabled=${!!write || (!data.ready.ok && !dirty)} onClick=${() => setStatus('ready')}>학생에게 보이기</${Btn}>`}
        <${Btn} kind="ghost" size="sm" icon="trash" onClick=${remove} aria-label="지우기" />
      </div></div>
    ${needs && t.status === 'draft' && html`<div class="notice" style="margin-bottom:14px">아직 학생에게 보이지 않아요: ${needs}.</div>`}

    <div class="lt-grid">
      <section class="panel"><div class="panel-h"><h3>파일</h3></div>
        <ul class="rows">
          ${fileRow('audio', '음원', t.has_audio, 'mp3 파일을 올려 주세요', 'audio/*,.mp3,.m4a,.wav')}
          ${t.kind !== 'passage' && t.kind !== 'made' && html`${fileRow('paper', '문제지 PDF', t.has_paper, '학생 화면에 문제지 그림으로 보여요', 'application/pdf')}
            ${fileRow('script', '대본 PDF', !!(d.files && d.files.script), '있으면 엔진이 대본을 그대로 옮겨요', 'application/pdf')}
            ${fileRow('answer', '정답과 해설 PDF', !!(d.files && d.files.answer), '있으면 엔진이 정답을 읽어요', 'application/pdf')}`}
        </ul>
        ${t.has_audio && data.files.audio && html`<div class="panel-b" style="padding-top:0"><audio ref=${audioRef} controls preload="metadata" src=${data.files.audio} style="width:100%"></audio></div>`}
        <div class="panel-b lt-engine">
          ${task ? html`<div class="row" style="gap:8px;flex-wrap:wrap">${taskLine(task)}${task.msg && working ? html`<span class="faint" style="font-size:13px">${task.msg}</span>` : null}
            ${task.status === 'failed' && task.error ? html`<span class="faint" style="font-size:13px">${task.error}</span>` : null}</div>` : null}
          ${d.build && d.build.at ? html`<div class="faint" style="font-size:12.5px;margin-top:6px">엔진이 ${fmtDate(d.build.at, true)}에 만들었어요${d.build.msg ? `: ${d.build.msg}` : ''}</div>` : null}
          <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
            ${t.kind === 'passage' || t.kind === 'made'
              ? html`<${Btn} size="sm" icon="audioLines" busy=${busy === 'tts'} disabled=${working} onClick=${() => runTask('tts')}>${t.has_audio ? '음원 다시 만들기' : '음원 만들기'}</${Btn}>`
              : html`<${Btn} size="sm" icon="wand" busy=${busy === 'build'} disabled=${working || !t.has_audio} onClick=${() => runTask('build')}>${d.build && d.build.at ? '엔진에게 다시 맡기기' : '엔진에게 문항 나누기 맡기기'}</${Btn}>`}
          </div>
          <p class="faint" style="font-size:12.5px;margin:8px 0 0">${t.kind === 'passage' || t.kind === 'made' ? '대본을 학원 PC 엔진의 목소리로 읽어 음원을 만들어요.' : '엔진이 음원을 받아 적어 문항마다 시간을 나누고, 문제지와 대본 PDF에서 발문, 보기, 정답, 대본을 읽어 와요. 선생님이 고친 칸은 그대로 둬요.'}</p>
        </div>
      </section>

      <section class="panel"><div class="panel-h"><h3>정답</h3><span class="count num">${qs.length}문항</span><span class="spacer"></span>
          ${t.kind !== 'passage' && html`<label class="faint" style="font-size:13px;display:flex;gap:6px;align-items:center">문항 수 <input class="input sm" type="number" min="1" max="40" value=${qs.length} style="width:64px" onChange=${(e) => setN(e.target.value)} /></label>`}</div>
        <div class="panel-b">${t.kind === 'passage' ? html`<p class="faint" style="margin:0">지문 듣기는 정답이 없어요. 아래에서 문장을 고칠 수 있어요.</p>`
          : html`<div class="lt-keys">${qs.map((qq, i) => html`<div class=${`lt-key ${qq.ans === undefined ? 'miss' : ''}`}><span class="num">${qq.no}</span>
            <select value=${typeof qq.ans === 'number' ? String(qq.ans) : qq.ans === undefined ? '' : 'x'} onChange=${(e) => edit(i, { ans: e.target.value ? Number(e.target.value) : undefined }, ['ans'])} aria-label=${`${qq.no}번 정답`}>
              <option value="">?</option>${[1, 2, 3, 4, 5].map((k) => html`<option value=${String(k)}>${MARKS[k - 1]}</option>`)}${qq.ans !== undefined && typeof qq.ans !== 'number' ? html`<option value="x">${ansText(qq)}</option>` : null}</select></div>`)}</div>`}</div>
      </section>
    </div>

    <section class="panel" style="margin-top:18px"><div class="panel-h"><h3>문항과 대본</h3><span class="count">문항을 누르면 고칠 수 있어요</span></div>
      <ul class="rows lt-qrows">${qs.map((qq, i) => html`<li>
        <button class="lt-qh" onClick=${() => setOpen(open === i ? -1 : i)} aria-expanded=${open === i}>
          <span class="qn num">${qq.no}</span>
          <span class="lt-qsum"><b>${qq.ask || (t.kind === 'passage' ? '지문' : '발문 없음')}</b>
            <small>${[qq.seg ? `${fmtT(qq.seg[0])}~${fmtT(qq.seg[1])}` : '시간 없음', qq.script ? `대본 ${qq.script.length}줄` : '대본 없음', qq.ans !== undefined ? `정답 ${ansText(qq)}` : ''].filter(Boolean).join(', ')}</small></span>
          <${Icon} name=${open === i ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
        ${open === i && html`<${QEditor} q=${qq} i=${i} edit=${edit} now=${now} audioRef=${audioRef} passage=${t.kind === 'passage'} />`}
      </li>`)}</ul>
    </section>

    ${dirty && html`<div class="lt-savebar"><span>고친 내용이 있어요</span><${Btn} kind="ghost" disabled=${!!write} onClick=${() => { showDraft(base.current?.data || data.data); setOpen(-1); setDirty(false); reload(true); }}>되돌리기</${Btn}><${Btn} kind="primary" busy=${write === 'save'} disabled=${!!write} onClick=${() => save()}>저장</${Btn}></div>`}
    ${modal === 'meta' && html`<${MetaModal} t=${t} onClose=${() => setModal(null)} onDone=${() => { setModal(null); reload(true); }} />`}
    ${conflict && html`<${ListenEditConflict} result=${conflict.result} onClose=${() => setConflict(null)} onDone=${(next) => adopt(next, conflict.latest)} />`}
  </div>`;
}

const editFieldLabel = { ask: '발문', choices: '보기', ans: '정답', script: '대본과 해석', seg: '음원 구간', layout: '문항 구성', pics: '그림 보기', pic: '문제 그림', pts: '배점', page: '문제지 쪽', box: '그림 위치' };
const editValueLabel = (field, value) => {
  if (value === undefined || value === null || value === '') return '비어 있어요.';
  if (field === 'layout') return value.map((q) => `${q.no}번 ${q.ask || q.script?.[0]?.en || ''}`).join('\n') || '문항이 없어요.';
  if (field === 'script') return value.map((l) => [l.en, l.ko].filter(Boolean).join(' / ')).join('\n');
  return Array.isArray(value) ? value.join(', ') : String(value);
};

function ListenEditConflict({ result, onClose, onDone }) {
  const [picks, setPicks] = useState({});
  return html`<${Modal} wide title="같은 곳을 두 화면에서 고쳤어요" onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>닫기</${Btn}><${Btn} kind="primary" disabled=${Object.keys(picks).length !== result.conflicts.length}
      onClick=${() => onDone(applyListenChoices(result, picks))}>고른 내용 적용</${Btn}>`}>
    <p>반영할 내용을 한 가지씩 골라 주세요. 고른 뒤 저장할 수 있어요.</p>
    ${result.conflicts.map((c, i) => html`<section class="panel" style="margin:10px 0">
      <div class="panel-h"><h3>${c.no ? `${c.no}번 ` : ''}${editFieldLabel[c.field] || c.field}</h3></div>
      <div class="panel-b">
        ${c.field === 'layout' && html`<p class="faint">고른 쪽의 문항 전체를 적용해요.</p>`}
        <div class="grid2">
          ${[['mine', '내 수정', c.mine], ['theirs', '최신 자료', c.theirs]].map(([side, label, content]) => html`<div>
            <${Btn} kind=${picks[i] === side ? 'primary' : 'secondary'} aria-pressed=${picks[i] === side}
              onClick=${() => setPicks({ ...picks, [i]: side })}>${label}</${Btn}>
            <div style="white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0">${editValueLabel(c.field, content)}</div>
          </div>`)}
        </div>
      </div>
    </section>`)}
  </${Modal}>`;
}

function QEditor({ q, i, edit, now, audioRef, passage }) {
  const toText = (lines) => (lines || []).map((l) => `${l.sp ? `${l.sp}: ` : ''}${l.en}`).join('\n');
  const [scr, setScr] = useState(toText(q.script));
  const [ko, setKo] = useState((q.script || []).map((l) => l.ko || '').join('\n'));
  const applyScript = (text, koText) => {
    const kos = koText.split('\n');
    const lines = text
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x, k) => {
        const m = /^([A-Za-z]{1,8}|남|여)\s*:\s*(.+)$/.exec(x);
        const sp = m ? ({ 남: 'M', 여: 'W' }[m[1]] || m[1]) : '';
        const en = m ? m[2] : x;
        const old = (q.script || [])[k];
        return { ...(sp ? { sp } : {}), en, ...(kos[k] && kos[k].trim() ? { ko: kos[k].trim() } : {}), ...(old && old.t && old.en === en ? { t: old.t } : {}), ...(old && old.s && old.en === en ? { s: old.s } : {}) }; // 같은 글이면 엔진이 나눈 문장(#843)도 그대로
      });
    edit(i, { script: lines.length ? lines : undefined }, ['script']);
  };
  const playSeg = () => {
    const a = audioRef.current;
    if (!a || !q.seg) return;
    a.currentTime = q.seg[0];
    a.play();
  };
  const choices = q.choices || ['', '', '', '', ''];
  return html`<div class="lt-qed">
    ${!passage && html`<${Field} label="발문"><input class="input" value=${q.ask || ''} onInput=${(e) => edit(i, { ask: e.target.value || undefined }, ['ask'])} placeholder="다음을 듣고, ..." /></${Field}>
      <${Field} label="보기" hint="비워 두면 학생 화면에 번호(①~⑤)만 보여요. 문제지 그림과 같이 써요">
        <div class="lt-chs">${[0, 1, 2, 3, 4].map((k) => html`<div><span>${MARKS[k]}</span><input class="input" value=${choices[k] || ''} onInput=${(e) => {
          const c = [...choices];
          c[k] = e.target.value;
          edit(i, { choices: c.some((x) => x.trim()) ? c : undefined }, ['choices']);
        }} /></div>`)}</div></${Field}>`}
    <${Field} label="음원 구간" hint="음원을 틀어 두고 시작과 끝에서 단추를 눌러요">
      <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
        <input class="input sm" type="number" step="0.1" style="width:90px" value=${q.seg ? q.seg[0] : ''} onInput=${(e) => edit(i, { seg: [Number(e.target.value) || 0, q.seg ? q.seg[1] : (Number(e.target.value) || 0) + 30] }, ['seg'])} aria-label="시작 초" />
        <span>~</span>
        <input class="input sm" type="number" step="0.1" style="width:90px" value=${q.seg ? q.seg[1] : ''} onInput=${(e) => edit(i, { seg: [q.seg ? q.seg[0] : 0, Number(e.target.value) || 0] }, ['seg'])} aria-label="끝 초" />
        <${Btn} size="sm" kind="ghost" onClick=${() => edit(i, { seg: [now(), q.seg ? Math.max(q.seg[1], now() + 1) : now() + 30] }, ['seg'])}>지금을 시작으로</${Btn}>
        <${Btn} size="sm" kind="ghost" onClick=${() => edit(i, { seg: [q.seg ? q.seg[0] : 0, now()] }, ['seg'])}>지금을 끝으로</${Btn}>
        ${q.seg && html`<${Btn} size="sm" kind="ghost" icon="play" onClick=${playSeg}>구간 듣기</${Btn}>`}
      </div></${Field}>
    <div class="grid2">
      <${Field} label="대본" hint="한 줄에 한 말씩. 말한 사람은 앞에 M: W: 를 붙여요"><textarea class="input lt-ta" rows="8" value=${scr} onInput=${(e) => setScr(e.target.value)} onBlur=${() => applyScript(scr, ko)}></textarea></${Field}>
      <${Field} label="우리말 해석" hint="대본과 같은 줄에 (없으면 비워 둬요)"><textarea class="input lt-ta" rows="8" value=${ko} onInput=${(e) => setKo(e.target.value)} onBlur=${() => applyScript(scr, ko)}></textarea></${Field}>
    </div>
  </div>`;
}

function MetaModal({ t, onClose, onDone }) {
  const [f, setF] = useState({ title: t.title, level: t.level, grade: t.grade || '', year: t.year || '', month: t.month || '', kind: t.kind, slug: t.slug || '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/listen/${t.id}`, { method: 'PUT', body: { ...f, grade: Number(f.grade) || null, year: Number(f.year) || null, month: Number(f.month) || null } });
      toast('고쳤어요');
      onDone();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} title="듣기 정보" onClose=${onClose} footer=${html`<${Btn} kind="ghost" onClick=${onClose}>닫기</${Btn}><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    <${Field} label="제목"><input class="input" value=${f.title} onInput=${set('title')} /></${Field}>
    <div class="grid2">
      <${Field} label="학교"><select class="input" value=${f.level} onChange=${set('level')}>${['high', 'mid', 'elem'].map((k) => html`<option value=${k}>${LEVEL[k]}</option>`)}</select></${Field}>
      <${Field} label="학년"><input class="input" type="number" value=${f.grade} onInput=${set('grade')} /></${Field}>
      <${Field} label="해"><input class="input" type="number" value=${f.year} onInput=${set('year')} /></${Field}>
      <${Field} label=${f.level === 'mid' ? '회' : '달'}><input class="input" type="number" value=${f.month} onInput=${set('month')} /></${Field}>
      <${Field} label="시험 종류"><select class="input" value=${f.kind} onChange=${set('kind')}>${Object.entries(KIND).map(([k, x]) => html`<option value=${k}>${x}</option>`)}</select></${Field}>
      <${Field} label="자료 이름" hint="파일과 짝을 짓는 이름이에요"><input class="input" value=${f.slug} onInput=${set('slug')} /></${Field}>
    </div>
  </${Modal}>`;
}

// ------------------------------------------------------------ 반 → 듣기: 이 반에 낸 듣기와 학생 결과
export function ClassListen({ cls }) {
  const { data, loading, reload } = useAsync(() => api(`/api/admin/listen/class/${cls.id}`), [cls.id]);
  const [modal, setModal] = useState(null);
  const tests = data ? data.tests : [];
  const students = data ? data.students : [];
  const unassign = async (tt) => {
    if (!(await confirmBox({ title: `${tt.title}을(를) 이 반에서 뺄까요?`, body: '학생 앱 숙제 목록에서 빠져요. 풀이 기록은 이 반의 듣기 결과에 남아요.', ok: '빼기' }))) return;
    try {
      await api('/api/admin/listen/unassign', { method: 'POST', body: { class_id: cls.id, test_id: tt.id } });
      reload(true);
    } catch (e) {
      toastErr(e);
    }
  };
  return html`<div>
    <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap"><span class="faint" style="font-size:14px">반에 낸 듣기는 학생 앱 듣기 탭 맨 위에 나와요. 처음 낸 점수가 여기에 보여요.</span><span class="spacer" style="flex:1"></span>
      <${Btn} icon="mic" onClick=${() => setModal({ k: 'recs' })}>녹음 확인 결과</${Btn}>
      <${Btn} icon="calendar" onClick=${() => setModal({ k: 'plan' })} title="고른 회차를 정한 요일마다 한 회차씩 자동으로 내요">자동 예약</${Btn}>
      <${Btn} kind="primary" icon="send" onClick=${() => setModal({ k: 'assign' })}>듣기 내기</${Btn}></div>
    ${loading && !data ? html`<${Skel} h=${200} />`
      : !tests.length ? html`<div class="panel"><${Empty} icon="headphones" title="이 반에 낸 듣기가 없어요" action=${html`<${Btn} kind="primary" icon="send" onClick=${() => setModal({ k: 'assign' })}>듣기 내기</${Btn}>`}>듣기 자료실에서 골라 이 반에 낼 수 있어요.</${Empty}></div>`
      : html`<div class="panel lt-tablewrap"><table class="lt-table">
          <thead><tr><th>학생</th>${tests.map((tt) => html`<th><div class="lt-th"><a href=${`#/listen/${tt.id}`} title=${tt.title}>${tt.title}</a>
            <small>${tt.kind === 'passage' ? '지문 듣기' : `${tt.n}문항`}${tt.free ? ', 풀이 기록만 있어요' : ''}${tt.due_at ? `, ${fmtDate(tt.due_at)}까지` : ''}${tt.to && !tt.free ? `, ${tt.to.length}명에게만` : ''}${tt.master ? `, 숙달 ${tt.master}점` : ''}${tt.dict ? ', 틀린 문항 받아쓰기까지' : ''}</small>
            <span class="lt-thb">${tt.kind !== 'passage' && html`<button class="btn ghost sm" onClick=${() => setModal({ k: 'detail', t: tt })}>문항별</button>`}${!tt.free && html`<button class="btn ghost sm" onClick=${() => unassign(tt)}>빼기</button>`}</span></div></th>`)}</tr></thead>
          <tbody>${students.map((s) => html`<tr><th>${s.name}</th>${tests.map((tt) => {
            const c = (data.cells[s.id] || {})[tt.id];
            // 고른 학생에게만 낸 듣기를 받지 않은 학생 (11/11)
            if (tt.to && !tt.to.includes(s.id) && !c) return html`<td class="lt-empty">${tt.free ? '안 풀었어요' : '안 받음'}</td>`;
            const none = tt.kind === 'passage' ? '아직 안 했어요' : '안 풀었어요';
            if (!c) return html`<td class="lt-empty">${none}</td>`;
            // 숙달 기준이 있으면 처음 세 번 안의 가장 높은 점수로 숙달했는지 (11/11). 그때까지 학생에게는 정답과 대본이 가려져 있어요
            const mOk = tt.master && c.tries && c.total ? ((c.best3 ?? c.best) / c.total) * 100 >= tt.master : null;
            return html`<td>${c.tries ? html`<b class="num">${c.first}/${c.total}</b>${c.tries > 1 ? html`<small class="num"> 최고 ${c.best}</small>` : null}${mOk === true ? html`<div class="lt-cell-s">숙달</div>` : mOk === false ? html`<div class="lt-cell-s redo">${c.tries >= 3 ? '세 번 풀었지만 기준 아래' : `기준 ${tt.master}점까지 다시 (${c.tries}번 풀었어요)`}</div>` : null}` : tt.kind === 'passage' ? null : html`<span class="faint">${none}</span>`}
              ${c.tries && c.heard !== undefined && c.heard < HEARD_LOW ? html`<div class="lt-cell-s redo num" title="처음 낼 때까지 앱에서 음원을 이만큼만 들었어요. 듣지 않고 골랐을 수 있어요. 교실에서 같이 들었거나 책의 음원으로 들었으면 낮게 나와요">음원 ${c.heard}%만 들음</div>` : null}
              ${c.dw?.[1] > 0 || (tt.dict && c.tries && c.first < c.total) ? (c.dw && (c.dw[1] === 0 || c.dw[0] / c.dw[1] >= (c.dw[2] || data.dict_pass || 0.8))
                ? html`<div class="lt-cell-s num">틀린 문항 받아쓰기 끝${c.dw[1] ? ` (${c.dw[0]}/${c.dw[1]})` : ''}</div>`
                : html`<div class="lt-cell-s redo num" title=${c.dw && c.dw[2] === 1 ? '틀린 문항마다 정답 근거 문장(없으면 학생이 고른 문장)을 받아써서 맞혀야 숙제가 끝나요' : '처음에 틀린 문항의 대본을 받아쓰기로 80% 넘게 맞혀야 숙제가 끝나요'}>틀린 문항 받아쓰기 ${c.dw ? `${c.dw[0]}/${c.dw[1]}` : '아직'}</div>`) : null}
              ${c.dict ? html`<div class="lt-cell-s num" title=${c.dict[2] ? `맞힌 ${c.dict[0]}줄 가운데 ${c.dict[2]}줄은 빈칸 채우기로 했어요` : ''}>받아쓰기 ${c.dict[0]}/${c.dict[1]}${c.dict[2] ? ` (빈칸 ${c.dict[2]})` : ''}</div>` : null}
              ${c.rec ? html`<div class=${`lt-cell-s ${c.rec.redo ? 'redo' : ''}`}>따라읽기 ${c.rec.ok}/${c.rec.n}${c.rec.redo ? `, 다시 ${c.rec.redo}` : ''}${c.rec.wait ? `, 확인 중 ${c.rec.wait}` : ''}</div>` : null}</td>`;
          })}</tr>`)}</tbody></table></div>`}
    ${modal && modal.k === 'assign' && html`<${AssignModal} cls=${cls} given=${tests.filter((x) => !x.free).map((x) => x.id)} onClose=${() => setModal(null)} onDone=${() => { setModal(null); reload(true); }} />`}
    ${modal && modal.k === 'plan' && html`<${PlanModal} cls=${cls} given=${tests.filter((x) => !x.free).map((x) => x.id)} onClose=${() => { setModal(null); reload(true); }} />`}
    ${modal && modal.k === 'recs' && html`<${RecsModal} cls=${cls} onClose=${() => setModal(null)} />`}
    ${modal && modal.k === 'detail' && html`<${ResultModal} cls=${cls} t=${modal.t} onClose=${() => setModal(null)} />`}
  </div>`;
}

// 자동 예약 (11/12 원장님: 회차별로 주고 자동으로 계속 예약): 고른 회차를 제목 차례대로, 정한 요일과 시각에 한 회차씩 내요.
// 사이트가 10분마다 살펴서 때가 된 회차를 내요. 이미 이 반에 낸 회차는 건너뛰어요
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const byTitle = (a, b) => String(a.title).localeCompare(String(b.title), 'ko', { numeric: true });
const whenLbl = (sec) => {
  const d = new Date(sec * 1000);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]}) ${d.getHours()}시`;
};
function PlanModal({ cls, given, onClose }) {
  const lib = useAsync(() => api('/api/admin/listen'), []);
  const plans = useAsync(() => api(`/api/admin/listen/plans?class_id=${cls.id}`), [cls.id]);
  const [lv, setLv] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [days, setDays] = useState(new Set([1]));
  const [hour, setHour] = useState(16);
  const [dueDays, setDueDays] = useState(7);
  const [start, setStart] = useState('');
  const [dict, setDict] = useState(true); // 틀린 문항은 받아쓰기까지 (0038)
  const [busy, setBusy] = useState(false);
  const list = lib.data ? lib.data.tests.filter((t) => t.status === 'ready' && !given.includes(t.id)).sort(byTitle) : [];
  const shown = list.filter((t) => (!lv || t.level === lv) && (!q || matches(t.title, q)));
  const order = list.filter((t) => sel.has(t.id));
  const flip = (set, v, put) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    put(n);
  };
  const allOn = shown.length > 0 && shown.every((t) => sel.has(t.id));
  const pickAll = () => {
    const n = new Set(sel);
    for (const t of shown) if (allOn) n.delete(t.id); else n.add(t.id);
    setSel(n);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api('/api/admin/listen/plans', { method: 'POST', body: { class_id: cls.id, test_ids: order.map((t) => t.id), days: [...days], hour, due_days: dueDays, start, dict: dict ? 1 : 0 } });
      toast(`예약했어요. 첫 회차는 ${whenLbl(r.next_at)}에 나가요`);
      setSel(new Set());
      plans.reload(true);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const stop = async (p) => {
    if (!(await confirmBox({ title: '이 예약을 멈출까요?', body: '이미 낸 회차는 그대로 두고, 남은 회차만 내지 않아요.', ok: '멈추기' }))) return;
    try {
      await api(`/api/admin/listen/plans/${p.id}`, { method: 'DELETE' });
      plans.reload(true);
    } catch (e) {
      toastErr(e);
    }
  };
  const live = plans.data ? plans.data.plans.filter((p) => p.active) : [];
  const dayLbl = [...days].sort().map((d) => WD[d]).join(', ');
  return html`<${Modal} wide title=${`${cls.name} 듣기 자동 예약`} onClose=${onClose}
    footer=${html`<span class="faint" style="margin-right:auto;font-size:13.5px">${order.length && days.size ? `${order.length}회차를 ${dayLbl}요일 ${hour}시마다 한 회차씩 내요. 마감은 낸 날부터 ${dueDays}일 뒤예요.` : '낼 회차와 요일을 골라 주세요.'}</span>
      <${Btn} kind="primary" icon="calendar" busy=${busy} disabled=${!order.length || !days.size} onClick=${save}>예약하기</${Btn}>`}>
    ${live.length > 0 && html`<div class="lt-plans">${live.map((p) => html`<div class="lt-planrow"><div><b>${p.pos}/${p.n}회차 냈어요</b>
        <small>${p.days.map((d) => WD[d]).join(', ')}요일 ${p.hour}시, 마감 ${p.due_days}일 뒤${p.dict ? ', 틀린 문항 받아쓰기까지' : ''}${p.next_at ? `. 다음: ${whenLbl(p.next_at)}${p.next_title ? ` ${p.next_title}` : ''}` : ''}</small></div>
        <${Btn} size="sm" kind="ghost" onClick=${() => stop(p)}>멈추기</${Btn}></div>`)}</div>`}
    <div class="row" style="gap:10px;margin-bottom:10px;flex-wrap:wrap;align-items:center">
      <div class="lt-wd" role="group" aria-label="내는 요일">${WD.map((w, i) => html`<button type="button" class=${days.has(i) ? 'on' : ''} aria-pressed=${days.has(i)} onClick=${() => flip(days, i, setDays)}>${w}</button>`)}</div>
      <label class="faint" style="display:flex;gap:6px;align-items:center;font-size:13.5px">시각 <select class="input sm" value=${hour} onChange=${(e) => setHour(Number(e.target.value))}>${[7, 9, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((h) => html`<option value=${h}>${h}시</option>`)}</select></label>
      <label class="faint" style="display:flex;gap:6px;align-items:center;font-size:13.5px">마감 <select class="input sm" value=${dueDays} onChange=${(e) => setDueDays(Number(e.target.value))}>${[1, 2, 3, 5, 7, 10, 14].map((d) => html`<option value=${d}>${d}일 뒤</option>`)}</select></label>
      <label class="faint" style="display:flex;gap:6px;align-items:center;font-size:13.5px">시작일 <input class="input sm" type="date" value=${start} onInput=${(e) => setStart(e.target.value)} title="비워 두면 오늘부터예요" /></label>
      <label class="faint" style="display:flex;gap:6px;align-items:center;font-size:13.5px" title="처음에 틀린 문항의 대본을 받아쓰기로 80% 넘게 맞혀야 숙제가 끝나요"><input type="checkbox" checked=${dict} onChange=${(e) => setDict(e.target.checked)} />틀린 문항은 받아쓰기까지</label>
    </div>
    <div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <${Seg} value=${lv} onChange=${setLv} label="학교" options=${[['', '전체'], ['high', '고등'], ['mid', '중등'], ['elem', '초등']]} />
      <div class="search-in" style="flex:1;min-width:160px"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="제목으로 찾기 (예: 고1 2025)" /></div>
      <${Btn} size="sm" disabled=${!shown.length} onClick=${pickAll}>${allOn ? '보이는 것 모두 빼기' : '보이는 것 모두 고르기'}</${Btn}>
    </div>
    ${!lib.data ? html`<${Skel} h=${200} />` : !shown.length ? html`<${Empty} icon="headphones" title="예약할 수 있는 듣기가 없어요">'풀 수 있어요'인 듣기 가운데 이 반에 아직 안 낸 것만 예약할 수 있어요.</${Empty}>`
      : html`<ul class="lt-plan">${shown.map((t) => { const no = order.findIndex((x) => x.id === t.id); return html`<li class=${no >= 0 ? 'on' : ''}><label><input type="checkbox" checked=${no >= 0} onChange=${() => flip(sel, t.id, setSel)} />
        <span class="lt-pt"><b>${t.title}</b><small>${metaLine(t)}</small></span>${no >= 0 && html`<span class="chip ivy num">${no + 1}번째</span>`}</label></li>`; })}</ul>`}
  </${Modal}>`;
}

function AssignModal({ cls, given, onClose, onDone }) {
  const { data } = useAsync(() => api('/api/admin/listen'), []);
  const [lv, setLv] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [due, setDue] = useState('');
  const [dict, setDict] = useState(true); // 틀린 문항은 받아쓰기까지 (0038)
  const [busy, setBusy] = useState(false);
  const list = data ? data.tests.filter((t) => t.status === 'ready' && !given.includes(t.id)) : [];
  const shown = list.filter((t) => (!lv || t.level === lv) && (!q || matches(t.title, q)));
  const flip = (id) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const send = async () => {
    setBusy(true);
    try {
      const dueAt = due ? Math.floor(new Date(`${due}T23:59:00`).getTime() / 1000) : null;
      await api('/api/admin/listen/assign', { method: 'POST', body: { class_id: cls.id, test_ids: [...sel], due_at: dueAt, dict: dict ? 1 : 0 } });
      toast(`${cls.name}에 듣기 ${sel.size}개를 냈어요`);
      onDone();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<${Modal} wide title=${`${cls.name}에 듣기 내기`} onClose=${onClose}
    footer=${html`<label class="faint" style="display:flex;gap:6px;align-items:center;margin-right:auto;font-size:13.5px">마감 <input class="input sm" type="date" value=${due} onInput=${(e) => setDue(e.target.value)} /></label>
      <label class="faint" style="display:flex;gap:6px;align-items:center;font-size:13.5px" title="처음에 틀린 문항의 대본을 받아쓰기로 80% 넘게 맞혀야 숙제가 끝나요"><input type="checkbox" checked=${dict} onChange=${(e) => setDict(e.target.checked)} />틀린 문항은 받아쓰기까지</label>
      <${Btn} kind="primary" busy=${busy} disabled=${!sel.size} onClick=${send}>${sel.size ? `${sel.size}개 내기` : '내기'}</${Btn}>`}>
    <div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <${Seg} value=${lv} onChange=${setLv} label="학교" options=${[['', '전체'], ['high', '고등'], ['mid', '중등'], ['elem', '초등']]} />
      <div class="search-in" style="flex:1;min-width:160px"><${Icon} name="search" size="sm" /><input class="input" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="제목으로 찾기" /></div>
    </div>
    ${!data ? html`<${Skel} h=${200} />` : !shown.length ? html`<${Empty} icon="headphones" title="낼 수 있는 듣기가 없어요">듣기 자료실에서 '풀 수 있어요'가 된 듣기만 낼 수 있어요.</${Empty}>`
      : html`<ul class="lt-plan">${shown.map((t) => html`<li class=${sel.has(t.id) ? 'on' : ''}><label><input type="checkbox" checked=${sel.has(t.id)} onChange=${() => flip(t.id)} />
        <span class="lt-pt"><b>${t.title}</b><small>${metaLine(t)}</small></span></label></li>`)}</ul>`}
  </${Modal}>`;
}

function ResultModal({ cls, t, onClose }) {
  const { data } = useAsync(() => api(`/api/admin/listen/${t.id}/results?class_id=${cls.id}`), [t.id]);
  return html`<${Modal} wide title=${`${t.title} 문항별 결과`} onClose=${onClose}>
    ${!data ? html`<${Skel} h=${200} />` : !data.rows.length ? html`<${Empty} icon="chart" title="아직 푼 학생이 없어요" />`
      : html`<div class="lt-tablewrap"><table class="lt-table small"><thead><tr><th>학생</th><th>점수</th>${data.qs.map((qq) => html`<th class="num">${qq.no}</th>`)}</tr></thead>
        <tbody>${data.rows.map((r) => html`<tr><th>${r.name}</th><td class="num"><b>${r.score}/${r.total}</b></td>${data.qs.map((qq, i) => html`<td class=${`num ${r.results[i] === 1 ? 'ok' : 'no'}`}>${r.results[i] === 1 ? '○' : r.answers[i] === null || r.answers[i] === undefined ? '·' : typeof r.answers[i] === 'number' ? MARKS[r.answers[i] - 1] : '×'}</td>`)}</tr>`)}
        <tr class="lt-rate"><th>맞힌 학생</th><td></td>${data.right.map((n) => html`<td class="num">${Math.round((n / data.rows.length) * 100)}%</td>`)}</tr>
        <tr class="lt-rate"><th>정답</th><td></td>${data.qs.map((qq) => html`<td>${ansText(qq)}</td>`)}</tr></tbody></table></div>`}
  </${Modal}>`;
}

function RecsModal({ cls, onClose }) {
  const { data } = useAsync(() => api(`/api/admin/listen/recs?class_id=${cls.id}`), [cls.id]);
  const ST = { ok: ['통과', 'ivy'], redo: ['다시', 'rose'], queued: ['확인 기다림', 'amber'] };
  return html`<${Modal} wide title="따라읽기, 쉐도잉 녹음 확인 결과" onClose=${onClose}>
    <p class="faint" style="margin-top:0;font-size:13.5px">학원 PC 엔진이 녹음을 받아 적어 대본과 비교해요. 통과한 녹음은 확인한 뒤 지우고, 아니면 학생에게 다시 하라고 알려요.</p>
    ${!data ? html`<${Skel} h=${200} />` : !data.recs.length ? html`<${Empty} icon="mic" title="아직 보낸 녹음이 없어요" />`
      : html`<ul class="lt-recs">${data.recs.map((r) => html`<li><details><summary><b>${r.name}</b><span>${r.title} ${r.qno}번 ${r.mode === 'shadow' ? '쉐도잉' : '따라읽기'}</span>
          <span class=${`chip ${ST[r.status][1]}`}>${ST[r.status][0]}</span><small class="faint">${fmtDate(r.updated_at, true)}</small></summary>
          <ol>${r.lines.map((x) => html`<li class=${x.st}><span class="en">${x.en}</span>${x.st !== 'wait' ? html`<small>${x.score !== null ? `${x.score}점` : ''}${x.heard ? `, 들린 말: ${x.heard}` : ''}</small>` : html`<small>확인 기다림</small>`}</li>`)}</ol></details></li>`)}</ul>`}
  </${Modal}>`;
}
