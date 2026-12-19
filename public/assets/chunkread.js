// 끊어 읽기 연습 (학생, 0031): 강의를 다 본 뒤 그 지문의 문장을 끊어 읽기 덩어리로 나눠 덩어리마다 뜻을 맞춰요.
// - 문장마다 영어 덩어리 아래 칸에 우리말 뜻 조각을 골라 놓고 '확인'. 틀린 조각은 돌아오고, 세 번 틀리면 정답을 채워 줘요
// - 덩어리가 다섯 개를 넘는 긴 문장은 둘 셋으로 나눠서 해요. 덩어리가 넷 이하면 다른 문장의 뜻 하나가 섞여 있어요 (우리말만 보고 맞추지 못하게)
// - 채점은 여기서 하고, 끝나면 문장마다 잘못 놓은 횟수와 걸린 시간만 보내요 (/api/student/lectures/:id/chunks, src/api_chunks.js)
// 주소: #/chunks/강의번호. 강의 화면의 '끊어 읽기 연습' 칸(ChunkEntry)과 홈의 복습 칸에서 들어와요
import { html, useState, useEffect, useRef, api, Icon, Btn, Empty, Skel, toast, toastErr } from './ui.js';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));  // iOS 15.3 이하 Safari 에는 randomUUID 가 없어요

const PART = 5;
const REVEAL_AFTER = 3;

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

// 덩어리 n개를 화면 단위로 나눠요: 다섯 개까지는 한 화면, 넘으면 고르게 둘 셋으로 ([시작, 끝) 목록)
export function partsOf(n) {
  const k = Math.max(1, Math.ceil(n / PART));
  const out = [];
  let at = 0;
  for (let i = 0; i < k; i++) {
    const size = Math.ceil((n - at) / (k - i));
    out.push([at, at + size]);
    at += size;
  }
  return out;
}

// 한 화면의 뜻 조각: 그 덩어리들의 뜻에, 덩어리가 넷 이하면 다른 문장의 뜻 하나를 섞어요. seed 가 같으면 늘 같은 차례
export function tilesOf(sent, [a, b], all, seed) {
  const real = sent.chunks.slice(a, b).map((c) => c.ko);
  const tiles = real.map((ko) => ({ ko }));
  if (b - a <= 4) {
    const pool = [];
    for (const s of all) {
      if (s === sent) continue;
      for (const c of s.chunks) if (!real.includes(c.ko) && !pool.includes(c.ko)) pool.push(c.ko);
    }
    if (pool.length) {
      // 길이가 비슷한 것 가운데서 골라요 (너무 티 나지 않게)
      const avg = real.reduce((t, k) => t + k.length, 0) / real.length;
      const near = pool.sort((x, y) => Math.abs(x.length - avg) - Math.abs(y.length - avg) || (x < y ? -1 : 1)).slice(0, 6);
      tiles.push({ ko: near[hash(`${seed}:x`) % near.length], extra: true });
    }
  }
  const out = tiles.map((t, i) => ({ ...t, id: i, k: hash(`${seed}:${i}:${t.ko}`) })).sort((x, y) => x.k - y.k);
  // 섞었는데 정답 차례 그대로면 첫 조각을 맨 뒤로 보내요
  const reals = out.filter((t) => !t.extra);
  if (reals.length > 1 && reals.every((t, i) => t.ko === real[i])) out.push(out.splice(out.indexOf(reals[0]), 1)[0]);
  return out;
}

// 강의 화면의 끊어 읽기 연습 칸. chunk: {n, stat}
export function ChunkEntry({ id, chunk, completed, nav }) {
  if (!chunk) return null;
  const st = chunk.stat;
  return html`<div class="card qz-entry">
    <div class="row between" style="gap:12px">
      <div style="min-width:0"><div class="label"><${Icon} name="scissors" size="sm" /> 끊어 읽기 연습</div>
        <div style="font-weight:700;margin-top:2px">${chunk.n}문장, 덩어리마다 뜻 맞추기</div>
        <div class="faint" style="font-size:12.5px">${st && st.runs ? `${st.runs}번 했어요. ${st.total}문장 가운데 ${st.clean}문장을 한 번에 맞혔어요.` : completed ? '이 지문을 끊어 읽으며 덩어리마다 뜻을 맞춰 봐요.' : '강의를 다 보면 할 수 있어요.'}</div></div>
      <${Btn} kind="secondary" size="sm" icon="scissors" disabled=${!completed} onClick=${() => nav(`/chunks/${id}`)}>${st && st.runs ? '또 하기' : '하기'}</${Btn}>
    </div>
    <div class="row between ck-second" style="gap:12px">
      <div style="min-width:0"><div style="font-weight:700">본문 빈칸 쓰기</div>
        <div class="faint" style="font-size:12.5px">${chunk.cz && chunk.cz.runs ? `${chunk.cz.runs}번 했어요. ${chunk.cz.total}문장 가운데 ${chunk.cz.clean}문장을 다 맞혔어요.` : '해석을 보고 가려진 낱말을 채워 써요. 내신 본문 암기에 좋아요.'}</div></div>
      <${Btn} kind="secondary" size="sm" icon="pencil" disabled=${!completed} onClick=${() => nav(`/chunks/${id}?m=cz`)}>${chunk.cz && chunk.cz.runs ? '또 하기' : '하기'}</${Btn}>
    </div>
    <div class="row between ck-second" style="gap:12px">
      <div style="min-width:0"><div style="font-weight:700">영작 배열</div>
        <div class="faint" style="font-size:12.5px">${chunk.ord && chunk.ord.runs ? `${chunk.ord.runs}번 했어요. ${chunk.ord.total}문장 가운데 ${chunk.ord.clean}문장을 한 번에 맞혔어요.` : '해석을 보고 영어 덩어리를 차례대로 놓아 문장을 만들어요.'}</div></div>
      <${Btn} kind="secondary" size="sm" icon="listOrdered" disabled=${!completed} onClick=${() => nav(`/chunks/${id}?m=ord`)}>${chunk.ord && chunk.ord.runs ? '또 하기' : '하기'}</${Btn}>
    </div></div>`;
}

// ------------------------------------------------------------ 본문 빈칸 쓰기 (0033): 문장에서 중요한 낱말을 가리고 우리말 해석을 보며 채워 써요
const CZ_STOP = new Set('about above after again against also although among because been before being below between both could does doing down during each even ever from further have having here into itself just more most much must only other over same shall should some such than that their theirs them then there these they this those through under until upon very were what when where which while whom whose will with within without would your yours yourself'.split(' '));
const coreOf = (w) => w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
const sameWord = (a, b) => coreOf(String(a || '')).toLowerCase() === coreOf(b).toLowerCase();
// 가릴 낱말 고르기: 네 글자 넘는 내용어에서 긴 낱말을 먼저, 다섯 낱말에 하나쯤 (많아도 넷). seed 가 같으면 늘 같아요
export function blanksOf(en, seed) {
  const ws = en.split(/\s+/).filter(Boolean);
  const cand = ws.map((w, i) => ({ i, c: coreOf(w) })).filter((x) => /^[A-Za-z][A-Za-z'-]{3,}$/.test(x.c) && !CZ_STOP.has(x.c.toLowerCase()));
  const want = Math.max(1, Math.min(4, Math.round(ws.length / 5)));
  const pick = cand.sort((a, b) => Math.min(9, b.c.length) + (hash(`${seed}:${b.i}:${b.c}`) % 300) / 100 - (Math.min(9, a.c.length) + (hash(`${seed}:${a.i}:${a.c}`) % 300) / 100)).slice(0, want).map((x) => x.i);
  return { ws, blanks: new Set(pick) };
}

function useChunkSave(run, id, q, mode, setFin) {
  const [retrying, setRetrying] = useState(false);
  const save = async (final) => {
    const r = run.current;
    const rows = Object.entries(r.res).map(([n, x]) => ({ n: Number(n), miss: x.miss, ms: x.ms }));
    if (!rows.length || r.saved) return null;
    // 결과 화면에서 다시 보내도 같은 답과 같은 저장 번호를 써요.
    r.submission ||= { mode, rows, submission: uuid() };
    r.saved = true;
    try {
      const out = await api(`/api/student/lectures/${id}/chunks${q}`, { method: 'POST', body: r.submission });
      if (out?.ok !== true || !Number.isInteger(out.now?.total) || !Number.isInteger(out.now?.clean)) {
        throw new Error('연습 기록이 저장됐는지 확인하지 못했어요.');
      }
      if (final && out.preview) toast('미리보기라서 기록은 남지 않아요');
      return out;
    } catch (e) {
      r.saved = false;
      if (final) toastErr(e);
      return null;
    }
  };
  const retry = async () => {
    setRetrying(true);
    try {
      const out = await save(true);
      if (out) setFin(out);
    } finally {
      setRetrying(false);
    }
  };
  return { save, retry, retrying };
}

function ChunkSaveReceipt({ fin, retry, retrying }) {
  if (fin.preview || fin.ok) return html`<div class="faint" style="margin:8px 0" role="status">${fin.preview ? '미리보기라서 저장하지 않았어요.' : '연습 기록을 저장했어요.'}</div>`;
  return html`<div class="notice amber" style="margin:8px 0">
    <${Icon} name="info" />
    <div>
      <div role="status">기록이 저장됐는지 확인하지 못했어요. 같은 답을 다시 보낼 수 있어요.</div>
      <${Btn} kind="secondary" size="sm" busy=${retrying} onClick=${retry}>다시 저장</${Btn}>
    </div>
  </div>`;
}

export function StudentCloze({ id, q = '', nav, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [si, setSi] = useState(0);
  const [val, setVal] = useState({});
  const [mark, setMark] = useState(null); // {낱말 자리: 맞았는지}
  const [shown, setShown] = useState(false);
  const [fin, setFin] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = useRef({ res: {}, miss: 0, tries: 0, t0: Date.now(), saved: false });
  useEffect(() => {
    api(`/api/student/lectures/${id}/chunks${q}`).then(setData).catch(setErr);
  }, [id]);
  const { save, retry, retrying } = useChunkSave(run, id, q, 'cz', setFin);
  const back = async () => {
    if (!fin) await save(false);
    nav(`/watch/${id}`);
  };
  const top = (right) => html`<header class="s-top"><button class="vback" onClick=${back} aria-label="강의로"><${Icon} name="chevronLeft" /></button><div class="brand-s">본문 빈칸 쓰기</div><span class="spacer"></span>${right}</header>`;
  if (err) return html`<div class="qz-page">${top()}<div class="s-body"><${Empty} icon="alert" title="빈칸 쓰기를 열 수 없어요" action=${html`<${Btn} onClick=${() => nav(`/watch/${id}`)}>강의로</${Btn}>`}>${err.message}</${Empty}></div></div>`;
  if (!data) return html`<div class="qz-page">${top()}<div class="s-body"><${Skel} h=${70} mb=${16} /><${Skel} h=${260} /></div></div>`;
  const sents = data.sents.filter((s) => s.ko);
  if (fin) {
    const missed = sents.filter((s) => run.current.res[s.n] && run.current.res[s.n].miss > 0);
    return html`<div class="qz-page ck-page">${top()}
      <div class="s-body">
        <div class="card qz-score"><div class="row" style="gap:16px;align-items:center">
          <div class="qz-big num">${fin.now.clean}<small>/${fin.now.total}</small></div>
          <div style="flex:1;min-width:0"><b>${fin.now.clean === fin.now.total ? '모든 문장을 다 맞혔어요!' : fin.now.clean >= fin.now.total * 0.7 ? '본문을 잘 기억하고 있어요' : '틀린 문장을 아래에서 다시 읽어 봐요'}</b>
            <div class="faint" style="font-size:12.5px">빈칸을 한 번에 다 맞힌 문장 수예요.</div></div></div></div>
        <${ChunkSaveReceipt} fin=${fin} retry=${retry} retrying=${retrying} />
        ${missed.length > 0 && html`<div class="sec-h">다시 읽어 볼 문장</div>
          ${missed.map((s) => html`<div class="card ck-rev"><div class="ck-en" style="color:var(--ink)">${s.en}</div><div class="ck-ko"><b>해석</b>${s.ko}</div></div>`)}`}
      </div>
      <div class="qz-bar"><${Btn} block kind="primary" onClick=${() => nav(`/watch/${id}`)}>강의로 돌아가기</${Btn}></div>
    </div>`;
  }
  const sent = sents[si];
  if (!sent) return html`<div class="qz-page">${top()}<div class="s-body"><${Empty} icon="alert" title="연습할 문장이 없어요" /></div></div>`;
  const { ws, blanks } = blanksOf(sent.en, `${id}:${sent.n}`);
  const idx = [...blanks].sort((a, b) => a - b);
  const done = !!mark && idx.every((i) => mark[i]);
  const full = idx.every((i) => String(val[i] || '').trim());
  const last = si === sents.length - 1;
  const check = () => {
    const r = run.current;
    const m = Object.fromEntries(idx.map((i) => [i, sameWord(val[i], ws[i])]));
    const wrong = idx.filter((i) => !m[i]).length;
    r.miss += wrong;
    r.tries += 1;
    if (wrong && r.tries >= 2) {
      // 두 번 틀리면 정답을 채워 줘요 (다 맞힌 문장으로는 세지 않아요)
      setVal(Object.fromEntries(idx.map((i) => [i, coreOf(ws[i])])));
      setMark(Object.fromEntries(idx.map((i) => [i, true])));
      setShown(true);
      return;
    }
    setMark(m);
  };
  const go = async () => {
    const r = run.current;
    r.res[sent.n] = { miss: r.miss, ms: Date.now() - r.t0 };
    r.miss = 0;
    r.tries = 0;
    r.t0 = Date.now();
    setVal({});
    setMark(null);
    setShown(false);
    if (!last) {
      setSi(si + 1);
      window.scrollTo(0, 0);
      return;
    }
    setBusy(true);
    const out = await save(true);
    setBusy(false);
    const rows = Object.values(r.res);
    setFin(out || { now: { total: rows.length, clean: rows.filter((x) => x.miss === 0).length } });
    window.scrollTo(0, 0);
  };
  return html`<div class="qz-page ck-page">${top(html`<span class="ck-n num">${si + 1} / ${sents.length}</span>`)}
    <div class="s-body">
      <div class="ck-prog"><i style=${`width:${Math.round(((si + (done ? 1 : 0)) / sents.length) * 100)}%`}></i></div>
      <div class="ck-ko" style="margin-top:0"><b>해석</b>${sent.ko}</div>
      <div class="cz-en">${ws.map((w, i) => {
        if (!blanks.has(i)) return html`<span>${w} </span>`;
        const c = coreOf(w);
        const [pre, post] = [w.slice(0, w.indexOf(c)), w.slice(w.indexOf(c) + c.length)];
        const st = mark ? (mark[i] ? 'ok' : 'bad') : '';
        return html`<span class="cz-w">${pre}<input class=${`cz-in ${st}`} style=${`width:${Math.max(4, c.length + 1)}ch`} value=${val[i] || ''} disabled=${done || (mark && mark[i])} aria-label=${`빈칸 ${idx.indexOf(i) + 1}`}
          autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" onInput=${(e) => { setVal({ ...val, [i]: e.target.value }); if (mark && !mark[i]) setMark({ ...mark, [i]: undefined }); }} />${post} </span>`;
      })}</div>
      ${done && shown && html`<div class="ck-note">두 번 틀려서 정답을 채워 놓았어요. 문장을 소리 내어 한 번 읽어 봐요.</div>`}
    </div>
    <div class="ck-foot"><div class="qz-bar">${done
      ? html`<${Btn} block kind="primary" busy=${busy} onClick=${go}>${last ? '결과 보기' : '다음 문장'}</${Btn}>`
      : html`<span class="qz-left">${mark ? '빨간 칸을 다시 써 봐요' : `빈칸 ${idx.length}개를 채워요`}</span><${Btn} kind="primary" icon="check" disabled=${!full} onClick=${check}>확인</${Btn}>`}</div></div>
  </div>`;
}

export function StudentChunks({ id, q = '', nav, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  // order: 이번에 풀 문장들 (data.sents 안의 차례). null 이면 아직 고르기 전
  const [order, setOrder] = useState(null);
  const [si, setSi] = useState(0);
  const [pi, setPi] = useState(0);
  const [slots, setSlots] = useState([]);
  const [locked, setLocked] = useState([]);
  const [bad, setBad] = useState([]);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(false);
  const [fin, setFin] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = useRef({ res: {}, miss: 0, tries: 0, t0: 0, saved: false, round: 0 });
  useEffect(() => {
    api(`/api/student/lectures/${id}/chunks${q}`).then(setData).catch(setErr);
  }, [id]);

  const sents = data ? data.sents : [];
  const sent = order && sents[order[si]];
  const parts = sent ? partsOf(sent.chunks.length) : [];
  const part = parts[pi] || [0, 0];
  const size = part[1] - part[0];
  const tiles = sent ? tilesOf(sent, part, sents, `${id}:${sent.n}:${pi}:${run.current.round}`) : [];

  const openPart = (n) => {
    setSlots(Array(n).fill(null));
    setLocked(Array(n).fill(false));
    setBad(Array(n).fill(false));
    setActive(0);
    setShown(false);
    run.current.tries = 0;
  };
  const start = (list) => {
    run.current = { res: {}, miss: 0, tries: 0, t0: Date.now(), saved: false, round: run.current.round + 1 };
    setFin(null);
    setOrder(list);
    setSi(0);
    setPi(0);
    openPart(partsOf(sents[list[0]].chunks.length)[0][1]);
    window.scrollTo(0, 0);
  };
  // 처음 하는 학생은 고르는 화면 없이 바로 시작해요
  useEffect(() => {
    if (data && !order && data.sents.length && !(data.stat && data.stat.runs)) start(data.sents.map((_, i) => i));
  }, [data]);

  const { save, retry, retrying } = useChunkSave(run, id, q, '', setFin);
  const back = async () => {
    // 하다가 나가도 끝낸 문장까지는 남겨요
    if (order && !fin) await save(false);
    nav(`/watch/${id}`);
  };
  const top = (right) => html`<header class="s-top"><button class="vback" onClick=${back} aria-label="강의로"><${Icon} name="chevronLeft" /></button><div class="brand-s">끊어 읽기 연습</div><span class="spacer"></span>${right}</header>`;

  if (err) return html`<div class="qz-page">${top()}<div class="s-body"><${Empty} icon="alert" title="끊어 읽기 연습을 열 수 없어요" action=${html`<${Btn} onClick=${() => nav(`/watch/${id}`)}>강의로</${Btn}>`}>${err.message}</${Empty}></div></div>`;
  // (처음 하는 학생은 위의 useEffect 가 바로 시작해요. 그 사이 한 번은 빈 화면)
  if (!data || (!order && !(data.stat && data.stat.runs))) return html`<div class="qz-page">${top()}<div class="s-body"><${Skel} h=${70} mb=${16} /><${Skel} h=${260} /></div></div>`;
  const name = data.lecture.source || data.lecture.title;
  // 아직 한 번에 못 맞힌 문장 (안 풀어 본 문장도). st: 서버가 준 지금까지의 기록
  const todoOf = (st) => sents.map((s, i) => (st.done.includes(s.n) ? -1 : i)).filter((i) => i >= 0);

  // ------------------------------------------------ 결과
  if (fin) {
    const st = fin.stat;
    const missed = order.map((i) => sents[i]).filter((s) => run.current.res[s.n] && run.current.res[s.n].miss > 0);
    const left = st ? todoOf(st) : missed.map((s) => sents.indexOf(s));
    return html`<div class="qz-page ck-page">${top()}
      <div class="s-body">
        <div class="card qz-score"><div class="row" style="gap:16px;align-items:center">
          <div class="qz-big num">${fin.now.clean}<small>/${fin.now.total}</small></div>
          <div style="flex:1;min-width:0"><b>${fin.now.clean === fin.now.total ? '모든 문장을 한 번에 맞혔어요!' : fin.now.clean >= fin.now.total * 0.7 ? '잘 끊어 읽고 있어요' : '틀린 문장을 아래에서 다시 읽어 봐요'}</b>
            <div class="faint" style="font-size:12.5px">한 번에 맞힌 문장 수예요.${st && st.runs > 1 ? ` 지금까지 ${sents.length}문장 가운데 ${st.clean}문장을 한 번에 맞혀 봤어요.` : ''}</div></div></div></div>
        <${ChunkSaveReceipt} fin=${fin} retry=${retry} retrying=${retrying} />
        ${missed.length > 0 && html`<div class="sec-h">다시 읽어 볼 문장</div>
          ${missed.map((s) => html`<div class="card ck-rev">
            <div class="ck-rev-list">${s.chunks.map((c) => html`<div><span class="en">${c.en}</span><span class="ko">${c.ko}</span></div>`)}</div>
            ${s.ko && html`<div class="ck-ko"><b>자연스러운 해석</b>${s.ko}</div>`}</div>`)}`}
      </div>
      <div class="qz-bar">${left.length > 0 ? html`<${Btn} onClick=${() => nav(`/watch/${id}`)}>강의로</${Btn}><${Btn} kind="primary" icon="rotate" onClick=${() => start(left)}>${left.length < sents.length ? `못 맞힌 ${left.length}문장만 다시` : '처음부터 다시'}</${Btn}>`
        : html`<${Btn} block kind="primary" onClick=${() => nav(`/watch/${id}`)}>강의로 돌아가기</${Btn}>`}</div>
    </div>`;
  }

  // ------------------------------------------------ 시작 (전에 한 적이 있을 때만: 처음부터 할지, 못 맞힌 문장만 할지)
  if (!order) {
    const st = data.stat;
    const left = todoOf(st);
    // '못 맞힌 문장만'은 일부만 남았을 때만 보여요 (다 남았으면 '처음부터'와 같아요)
    const some = left.length > 0 && left.length < sents.length;
    return html`<div class="qz-page ck-page">${top()}
      <div class="s-body">
        <p class="qz-lead">${name}</p>
        <div class="card qz-score"><div class="row" style="gap:16px;align-items:center">
          <div class="qz-big num">${st.clean}<small>/${sents.length}</small></div>
          <div style="flex:1;min-width:0"><b>${st.clean >= sents.length ? '모든 문장을 한 번에 맞혀 봤어요' : '한 번에 맞혀 본 문장'}</b>
            <div class="faint" style="font-size:12.5px">${st.runs}번 연습했어요.${st.total < sents.length ? ` 아직 안 풀어 본 문장이 ${sents.length - st.total}개 있어요.` : ''}</div></div></div></div>
        <div class="stack" style="margin-top:14px">
          ${some ? html`<${Btn} block kind="primary" icon="rotate" onClick=${() => start(left)}>못 맞힌 ${left.length}문장만 다시</${Btn}>` : null}
          <${Btn} block kind=${some ? 'secondary' : 'primary'} icon="scissors" onClick=${() => start(sents.map((_, i) => i))}>처음부터 다시 (${sents.length}문장)</${Btn}>
        </div>
      </div></div>`;
  }

  // ------------------------------------------------ 풀기
  const placed = new Set(slots.filter((x) => x !== null));
  const partDone = locked.length > 0 && locked.every(Boolean);
  const lastPart = pi === parts.length - 1;
  const lastSent = si === order.length - 1;
  const firstEmpty = (arr, from = 0) => {
    for (let k = 0; k < arr.length; k++) {
      const i = (from + k) % arr.length;
      if (arr[i] === null) return i;
    }
    return -1;
  };
  const put = (tid) => {
    if (partDone) return;
    const at = slots[active] === null && !locked[active] ? active : firstEmpty(slots);
    if (at < 0) return;
    const next = slots.slice();
    next[at] = tid;
    setSlots(next);
    setBad(bad.map((x, i) => (i === at ? false : x)));
    const nx = firstEmpty(next, at + 1);
    if (nx >= 0) setActive(nx);
  };
  const tapSlot = (i) => {
    if (locked[i]) return;
    if (slots[i] !== null) setSlots(slots.map((x, k) => (k === i ? null : x)));
    setActive(i);
  };
  const check = () => {
    const r = run.current;
    const koOf = (tid) => (tiles.find((t) => t.id === tid) || {}).ko;
    const ok = slots.map((tid, i) => locked[i] || koOf(tid) === sent.chunks[part[0] + i].ko);
    const wrong = ok.filter((x) => !x).length;
    r.miss += wrong;
    r.tries += 1;
    if (!wrong) {
      setLocked(ok);
      setBad(ok.map(() => false));
      return;
    }
    if (r.tries >= REVEAL_AFTER) {
      // 세 번 틀리면 정답을 채워 줘요 (한 번에 맞힌 문장으로는 세지 않아요)
      const used = new Set();
      const fill = sent.chunks.slice(part[0], part[1]).map((c) => {
        const t = tiles.find((x) => x.ko === c.ko && !used.has(x.id));
        if (t) used.add(t.id);
        return t ? t.id : null;
      });
      setSlots(fill);
      setLocked(fill.map(() => true));
      setBad(fill.map(() => false));
      setShown(true);
      return;
    }
    const next = slots.map((tid, i) => (ok[i] ? tid : null));
    setSlots(next);
    setLocked(ok);
    setBad(ok.map((x) => !x));
    setActive(Math.max(0, firstEmpty(next)));
  };
  const go = async () => {
    const r = run.current;
    if (!lastPart) {
      setPi(pi + 1);
      openPart(parts[pi + 1][1] - parts[pi + 1][0]);
      return;
    }
    r.res[sent.n] = { miss: r.miss, ms: Date.now() - r.t0 };
    r.miss = 0;
    r.t0 = Date.now();
    if (!lastSent) {
      setSi(si + 1);
      setPi(0);
      openPart(partsOf(sents[order[si + 1]].chunks.length)[0][1]);
      window.scrollTo(0, 0);
      return;
    }
    setBusy(true);
    const out = await save(true);
    setBusy(false);
    const rows = Object.values(r.res);
    setFin(out || { stat: null, now: { total: rows.length, clean: rows.filter((x) => x.miss === 0).length } });
    window.scrollTo(0, 0);
  };
  const full = slots.every((x, i) => x !== null || locked[i]);
  return html`<div class="qz-page ck-page">${top(html`<span class="ck-n num">${si + 1} / ${order.length}</span>`)}
    <div class="s-body">
      <div class="ck-prog"><i style=${`width:${Math.round(((si + (partDone && lastPart ? 1 : 0)) / order.length) * 100)}%`}></i></div>
      <div class="ck-en ck-en-chunks" lang="en">${sent.chunks.map((c, i) => html`<span class=${i >= part[0] && i < part[1] ? 'on' : ''}>${c.en}${i < sent.chunks.length - 1 ? ' ' : ''}</span>`)}</div>
      ${parts.length > 1 && html`<div class="ck-part">긴 문장이라 ${parts.length}번에 나눠서 해요 (${pi + 1}/${parts.length})</div>`}
      <div class="ck-rows">${sent.chunks.slice(part[0], part[1]).map((c, i) => {
        const t = tiles.find((x) => x.id === slots[i]);
        return html`<div class=${`ck-row ${locked[i] ? 'ok' : ''} ${bad[i] ? 'bad' : ''}`}>
          <div class="ck-c">${c.en}</div>
          <button type="button" class=${`ck-slot ${t ? 'has' : ''} ${!locked[i] && active === i && !t ? 'on' : ''}`} disabled=${locked[i]} onClick=${() => tapSlot(i)} aria-label=${t ? `${t.ko}, 눌러서 빼기` : '뜻을 놓을 자리'}>
            ${t ? t.ko : bad[i] ? '다시 골라 봐요' : '뜻을 골라 놓아요'}${locked[i] && html`<${Icon} name="check" size="sm" />`}</button>
        </div>`;
      })}</div>
      ${partDone && shown && html`<div class="ck-note">세 번 틀려서 정답을 채워 놓았어요. 영어 덩어리와 뜻을 같이 읽어 봐요.</div>`}
      ${partDone && lastPart && sent.ko && html`<div class="ck-ko"><b>자연스러운 해석</b>${sent.ko}</div>`}
    </div>
    <div class="ck-foot">
      ${!partDone && html`<div class="ck-tray">${tiles.map((t) => html`<button type="button" class="ck-tile" disabled=${placed.has(t.id)} onClick=${() => put(t.id)}>${t.ko}</button>`)}</div>`}
      <div class="qz-bar">${partDone
        ? html`<${Btn} block kind="primary" busy=${busy} onClick=${go}>${!lastPart ? '이어서' : lastSent ? '결과 보기' : '다음 문장'}</${Btn}>`
        : html`<span class="qz-left">${size <= 4 && tiles.length > size ? '뜻 하나는 다른 문장 것이에요' : '덩어리마다 뜻을 골라 놓아요'}</span><${Btn} kind="primary" icon="check" disabled=${!full} onClick=${check}>확인</${Btn}>`}</div>
    </div>
  </div>`;
}

// ------------------------------------------------------------ 영작 배열 (0034): 우리말 해석을 보고 영어 덩어리를 차례대로 놓아요 (내신 서술형의 어순 배열)
export function StudentOrder({ id, q = '', nav, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [si, setSi] = useState(0);
  const [sel, setSel] = useState([]); // 놓은 덩어리 번호들
  const [done, setDone] = useState(false);
  const [bad, setBad] = useState(false);
  const [shown, setShown] = useState(false);
  const [fin, setFin] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = useRef({ res: {}, miss: 0, tries: 0, t0: Date.now(), saved: false });
  useEffect(() => {
    api(`/api/student/lectures/${id}/chunks${q}`).then(setData).catch(setErr);
  }, [id]);
  const { save, retry, retrying } = useChunkSave(run, id, q, 'ord', setFin);
  const back = async () => {
    if (!fin) await save(false);
    nav(`/watch/${id}`);
  };
  const top = (right) => html`<header class="s-top"><button class="vback" onClick=${back} aria-label="강의로"><${Icon} name="chevronLeft" /></button><div class="brand-s">영작 배열</div><span class="spacer"></span>${right}</header>`;
  if (err) return html`<div class="qz-page">${top()}<div class="s-body"><${Empty} icon="alert" title="영작 배열을 열 수 없어요" action=${html`<${Btn} onClick=${() => nav(`/watch/${id}`)}>강의로</${Btn}>`}>${err.message}</${Empty}></div></div>`;
  if (!data) return html`<div class="qz-page">${top()}<div class="s-body"><${Skel} h=${70} mb=${16} /><${Skel} h=${260} /></div></div>`;
  // 덩어리가 셋 넘는 문장만 (둘이면 놓을 것이 없어요)
  const sents = data.sents.filter((s) => s.ko && s.chunks.length >= 3);
  if (fin) {
    const missed = sents.filter((s) => run.current.res[s.n] && run.current.res[s.n].miss > 0);
    return html`<div class="qz-page ck-page">${top()}
      <div class="s-body">
        <div class="card qz-score"><div class="row" style="gap:16px;align-items:center">
          <div class="qz-big num">${fin.now.clean}<small>/${fin.now.total}</small></div>
          <div style="flex:1;min-width:0"><b>${fin.now.clean === fin.now.total ? '모든 문장을 한 번에 만들었어요!' : fin.now.clean >= fin.now.total * 0.7 ? '문장을 잘 만들고 있어요' : '틀린 문장을 아래에서 다시 읽어 봐요'}</b>
            <div class="faint" style="font-size:12.5px">한 번에 맞게 놓은 문장 수예요.</div></div></div></div>
        <${ChunkSaveReceipt} fin=${fin} retry=${retry} retrying=${retrying} />
        ${missed.length > 0 && html`<div class="sec-h">다시 읽어 볼 문장</div>
          ${missed.map((s) => html`<div class="card ck-rev"><div class="ck-en ck-en-chunks" lang="en">${s.chunks.map((c, i) => html`<span class="on">${c.en}${i < s.chunks.length - 1 ? ' ' : ''}</span>`)}</div><div class="ck-ko"><b>해석</b>${s.ko}</div></div>`)}`}
      </div>
      <div class="qz-bar"><${Btn} block kind="primary" onClick=${() => nav(`/watch/${id}`)}>강의로 돌아가기</${Btn}></div>
    </div>`;
  }
  const sent = sents[si];
  if (!sent) return html`<div class="qz-page">${top()}<div class="s-body"><${Empty} icon="alert" title="연습할 문장이 없어요" /></div></div>`;
  const n = sent.chunks.length;
  // 조각 차례: 늘 같게 섞고, 정답 차례 그대로면 첫 조각을 뒤로
  const order = sent.chunks.map((_, i) => i).sort((a, b) => hash(`${id}:${sent.n}:o:${a}`) - hash(`${id}:${sent.n}:o:${b}`));
  if (order.every((v, i) => v === i)) order.push(order.shift());
  const last = si === sents.length - 1;
  const same = (a, b) => sent.chunks[a].en === sent.chunks[b].en;
  const check = () => {
    const r = run.current;
    const ok = sel.every((v, i) => same(v, i));
    r.tries += 1;
    if (ok) {
      setDone(true);
      setBad(false);
      return;
    }
    r.miss += 1;
    if (r.tries >= 2) {
      setSel(sent.chunks.map((_, i) => i));
      setDone(true);
      setShown(true);
      setBad(false);
      return;
    }
    // 앞에서부터 맞은 곳까지만 남겨요
    let k = 0;
    while (k < sel.length && same(sel[k], k)) k++;
    setSel(sel.slice(0, k));
    setBad(true);
  };
  const go = async () => {
    const r = run.current;
    r.res[sent.n] = { miss: r.miss, ms: Date.now() - r.t0 };
    r.miss = 0;
    r.tries = 0;
    r.t0 = Date.now();
    setSel([]);
    setDone(false);
    setShown(false);
    setBad(false);
    if (!last) {
      setSi(si + 1);
      window.scrollTo(0, 0);
      return;
    }
    setBusy(true);
    const out = await save(true);
    setBusy(false);
    const rows = Object.values(r.res);
    setFin(out || { now: { total: rows.length, clean: rows.filter((x) => x.miss === 0).length } });
    window.scrollTo(0, 0);
  };
  return html`<div class="qz-page ck-page">${top(html`<span class="ck-n num">${si + 1} / ${sents.length}</span>`)}
    <div class="s-body">
      <div class="ck-prog"><i style=${`width:${Math.round(((si + (done ? 1 : 0)) / sents.length) * 100)}%`}></i></div>
      <div class="ck-ko" style="margin-top:0"><b>해석</b>${sent.ko}</div>
      <div class=${`od-ans ${done ? 'ok' : ''} ${bad ? 'bad' : ''}`}>${sel.length ? sel.map((v, i) => html`<button type="button" class="od-tile on" disabled=${done} onClick=${() => { setSel(sel.slice(0, i)); setBad(false); }}>${sent.chunks[v].en}</button>`) : html`<span class="od-ph">아래 조각을 차례대로 눌러요</span>`}</div>
      ${bad && html`<div class="ck-note">맞은 곳까지만 남겼어요. 이어서 다시 놓아 봐요.</div>`}
      ${done && shown && html`<div class="ck-note">두 번 틀려서 정답을 놓아 두었어요. 문장을 소리 내어 한 번 읽어 봐요.</div>`}
    </div>
    <div class="ck-foot">
      ${!done && html`<div class="ck-tray">${order.map((v) => html`<button type="button" class="ck-tile od-en" disabled=${sel.includes(v)} onClick=${() => { setSel([...sel, v]); setBad(false); }}>${sent.chunks[v].en}</button>`)}</div>`}
      <div class="qz-bar">${done
        ? html`<${Btn} block kind="primary" busy=${busy} onClick=${go}>${last ? '결과 보기' : '다음 문장'}</${Btn}>`
        : html`<span class="qz-left">${sel.length}/${n} 놓았어요</span><${Btn} kind="primary" icon="check" disabled=${sel.length < n} onClick=${check}>확인</${Btn}>`}</div>
    </div>
  </div>`;
}
