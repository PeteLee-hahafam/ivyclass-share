// 아이비 그래머 학생 화면: 반에 낸 문법 문제지를 앱에서 풀어요(문항 그림을 보고 소문항마다 답 넣기) → 내면 바로 채점, 정답과 근거.
// 정답은 내기 전에는 받지 않아요. 선생님이 확인하는 중인 문항은 점수에서 빼고 '선생님 확인 중'으로 보여요.
// 쓰던 답은 이 휴대폰에 잠깐 기억해 둬요(앱을 껐다 켜도 이어서).
import { html, useState, useEffect, useRef, api, Icon, Btn, Empty, Skel, toast, toastErr, confirmBox, fmtDate } from '../ui.js';
import { useFocusGuard, FocusNote } from '../focusguard.js';
import { useFlags, FlagLine } from '../flag.js';
// 글자 문제의 밑줄 <u>...</u> (선생님 화면과 같아요)
const utext = (t) => String(t || '').split(/(<u>[\s\S]*?<\/u>)/).map((x) => (x.startsWith('<u>') ? html`<u>${x.slice(3, -4)}</u>` : x));

let cssDone = false;
function loadCss() {
  if (cssDone) return;
  cssDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = '/assets/grammar/gstudent.css';
  document.head.appendChild(l);
}

const CIRC = ['①', '②', '③', '④', '⑤'];
const draftKey = (id) => `ivy-gr-draft-${id}`;
const readDraft = (id) => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(id)) || 'null') || {};
  } catch {
    return {};
  }
};
const writeDraft = (id, v) => {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify(v));
  } catch {
    /* 기억 못 해도 괜찮아요 */
  }
};
const dropDraft = (id) => {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    /* 괜찮아요 */
  }
};

// 문항마다 푼 시간 (11/11, 찍기 구분): 답을 넣은 사이사이를 그 문항에 더해요(밀리초). 쓰던 답처럼 이 휴대폰에 잠깐 기억해요
const tmKey = (id) => `ivy-gr-tm-${id}`;
const readTm = (id) => {
  try {
    return JSON.parse(localStorage.getItem(tmKey(id)) || 'null') || {};
  } catch {
    return {};
  }
};
const writeTm = (id, v) => {
  try {
    if (v) localStorage.setItem(tmKey(id), JSON.stringify(v));
    else localStorage.removeItem(tmKey(id));
  } catch {
    /* 기억 못 해도 괜찮아요 */
  }
};
const EVAL = { week: '주간 평가', month: '월간 평가' };

function qState(marks) {
  if (!marks) return '';
  if (marks.includes(-1)) return 'q';
  return marks.every((x) => x === 1) ? 'o' : 'x';
}
const filled = (v) => Array.isArray(v) && v.some((x) => String(x || '').trim());

// 소문항 하나 답 넣기
function PartInput({ p, v, set, done }) {
  const [no, kind] = p;
  const label = no ? html`<span class="gs-pno">${no}</span>` : null;
  if (kind === 'choice' || kind === 'count') {
    const on = new Set(String(v || '').split(',').map((x) => x.trim()).filter(Boolean));
    const toggle = (c) => {
      const n = new Set(on);
      n.has(c) ? n.delete(c) : n.add(c);
      set(CIRC.filter((x) => n.has(x)).join(', '));
    };
    return html`<div class="gs-part">${label}<div class="gs-choice">${CIRC.map((c) => html`<button type="button" class=${on.has(c) ? 'on' : ''} disabled=${done} aria-pressed=${on.has(c)} onClick=${() => toggle(c)}>${c}</button>`)}</div></div>`;
  }
  if (kind === 'ox') {
    return html`<div class="gs-part">${label}<div class="gs-choice ox">${['O', 'X'].map((c) => html`<button type="button" class=${v === c ? 'on' : ''} disabled=${done} aria-pressed=${v === c} onClick=${() => set(v === c ? '' : c)}>${c}</button>`)}</div></div>`;
  }
  if (kind === 'sentence') {
    return html`<div class="gs-part">${label}<textarea class="input" rows="2" value=${v || ''} disabled=${done} placeholder="문장을 써요" autocapitalize="sentences" onInput=${(e) => set(e.target.value)}></textarea></div>`;
  }
  return html`<div class="gs-part">${label}<input class="input" value=${v || ''} disabled=${done} placeholder="답을 써요" autocapitalize="off" autocomplete="off" onInput=${(e) => set(e.target.value)} /></div>`;
}

export function GrammarSolve({ id, q = '', nav, preview }) {
  loadCss();
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [ans, setAns] = useState(() => readDraft(id));
  const [busy, setBusy] = useState(false);
  const [redo, setRedo] = useState(false);
  const [mast, setMast] = useState(null);
  const load = () =>
    api(`/api/student/gr/${id}${q}`)
      .then((x) => {
        setD(x);
        setErr(null);
      })
      .catch(setErr);
  useEffect(() => {
    load();
  }, [id]);
  // 문항마다 푼 시간: last 는 마지막으로 답을 넣은 때 (화면이 가려진 동안은 빼요)
  const tmr = useRef(null);
  if (!tmr.current) tmr.current = { last: 0, tm: readTm(id), hid: 0 };
  useEffect(() => {
    if (!preview) {
      writeDraft(id, ans);
      writeTm(id, tmr.current.tm);
    }
  }, [ans]);
  useEffect(() => {
    const onVis = () => {
      const t = tmr.current;
      if (document.visibilityState === 'hidden') t.hid = performance.now();
      else if (t.hid) {
        if (t.last) t.last += performance.now() - t.hid;
        t.hid = 0;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  // 딴 짓 경고(11/11): 앱에서 푸는 동안 다른 앱이나 창으로 나가면 경고, 두 번째는 쓰던 답을 비우고 처음부터
  const solving = !!(d && d.asg.mode === 'app' && !d.asg.closed && !(d.me && d.me.submitted_at && !redo));
  const guard = useFocusGuard({
    on: !!(d && d.focus && solving && !preview),
    area: 'grammar',
    ref: `${id}:${d && d.me && d.me.submitted_at ? (d.me.tries || 1) + 1 : 1}`,
    label: '이 문제지',
    getUndo: () => ({ answered: Object.values(ans).filter(filled).length }),
    onReset: () => {
      setAns({});
      dropDraft(id);
      tmr.current.tm = {};
      tmr.current.last = performance.now();
      window.scrollTo(0, 0);
      const scr = document.querySelector('.scr');
      if (scr) scr.scrollTop = 0;
    },
  });
  // 푸는 화면이 열린 때부터 시간을 재요 (다시 풀기를 누르면 새로)
  useEffect(() => {
    if (solving) tmr.current.last = performance.now();
  }, [solving]);
  // '문제나 정답이 이상해요': 낸 뒤 정답이 보일 때만 (평가가 안 끝났거나 선생님의 학생 화면 보기에서는 없어요)
  const canFlag = !!(d && d.me && d.me.submitted_at && !redo && !d.hide && !preview);
  const [flags, addFlag] = useFlags('gr', id, canFlag);
  if (err && !d) return html`<div class="gs-top"><button class="btn ghost icon" onClick=${() => nav('/')} aria-label="뒤로"><${Icon} name="arrowLeft" /></button><b>문법 문제</b></div><div class="s-body"><${Empty} icon="alert" title="열지 못했어요">${err.message}</${Empty}></div>`;
  if (!d) return html`<div class="s-body" style="padding-top:24px"><${Skel} h=${60} mb=${16} /><${Skel} h=${220} /><${Skel} h=${220} /></div>`;
  const a = d.asg;
  const me = d.me;
  const submitted = !!(me && me.submitted_at) && !redo;
  const showAns = submitted ? me.answers || {} : ans;
  const n = d.qs.length;
  const answered = d.qs.filter((x) => filled(ans[x.qid])).length;
  const setPart = (qid, i, v) => {
    const t = tmr.current;
    const at = performance.now();
    if (t.last) t.tm[qid] = (t.tm[qid] || 0) + Math.min(300000, Math.max(0, at - t.last));
    t.last = at;
    setAns((o) => {
      const cur = Array.isArray(o[qid]) ? o[qid].slice() : [];
      cur[i] = v;
      return { ...o, [qid]: cur };
    });
  };
  const submit = async () => {
    if (answered < n && !(await confirmBox({ title: `${n - answered}문항을 비워 두고 낼까요?`, body: '빈 문항은 틀린 것으로 채점해요.', ok: '내기' }))) return;
    if (a.eval && answered >= n && !(await confirmBox({ title: '평가를 낼까요?', body: '한 번만 낼 수 있어요. 내고 나면 고칠 수 없어요.', ok: '내기' }))) return;
    setBusy(true);
    try {
      const tm = Object.fromEntries(Object.entries(tmr.current.tm).map(([k, ms]) => [k, Math.round(ms / 100) / 10]));
      const r = await api(`/api/student/gr/${id}${q}`, { method: 'POST', body: { answers: ans, tm } });
      tmr.current.tm = {};
      writeTm(id, null);
      setMast(r.mastery || null);
      if (r.preview) {
        toast(`미리보기 채점: ${r.score}/${r.total}`);
        setD({ ...d, me: { answers: ans, marks: r.marks, score: r.score, total: r.total, submitted_at: Math.floor(Date.now() / 1000), tries: 1 }, keys: r.keys });
      } else if (r.practice) {
        // 숙달 숙제를 정답을 본 뒤 다시 푼 것은 연습이에요 (기록은 처음 낸 점수 그대로)
        dropDraft(id);
        setD({ ...d, me: { ...d.me, answers: ans, marks: r.marks, score: r.score, total: r.total, practice: [d.me.score, d.me.total] }, keys: r.keys });
      } else {
        dropDraft(id);
        await load();
      }
      setRedo(false);
      window.scrollTo(0, 0);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  // 평가(주간, 월간): 끝나기 전에는 점수만 보여요 (문항마다 채점과 정답은 평가가 끝난 뒤에)
  const hide = !!d.hide && submitted;
  const pending = submitted && !hide ? d.qs.filter((x) => qState(me.marks[x.qid]) === 'q').length : 0;
  // 숙달 숙제 (11/11): 낸 뒤 서버가 알려 준 결과 (기준을 넘었는지, 다시 풀기 회차가 생겼는지)
  const mastNote = submitted && mast ? (mast.mastered
    ? html`<div class="notice" style="margin-top:12px"><${Icon} name="checkCircle" /><div>기준 ${mast.master}점을 넘었어요. 이 문법은 숙달했어요!</div></div>`
    : mast.next ? html`<div class="notice amber" style="margin-top:12px"><${Icon} name="rotate" /><div>선생님 기준은 ${mast.master}점이에요. ${mast.sus ? `문제를 읽기 어려울 만큼 빨리 고른 문항 ${mast.sus}개는 맞힌 것으로 치지 않았어요. 문제를 끝까지 읽고 풀어요. ` : ''}틀린 문제와 같은 개념의 새 문제로 다시 풀기 ${mast.next_round}회차를 만들었어요${mast.n ? ` (${mast.n}문항)` : ''}.
        <div style="margin-top:8px"><${Btn} size="sm" kind="primary" icon="arrowRight" onClick=${() => nav(`/grammar/${mast.next}`)}>다시 풀기 시작</${Btn}></div></div></div>`
    : mast.last ? html`<div class="notice amber" style="margin-top:12px"><${Icon} name="info" /><div>3회차까지 풀었어요. 틀린 문제는 오답 노트에서 다시 보고, 선생님께 물어봐요.</div></div>` : null) : null;
  return html`<div class="gs">
    <div class="gs-top">
      <button class="btn ghost icon" onClick=${() => nav('/')} aria-label="뒤로"><${Icon} name="arrowLeft" /></button>
      <div class="gs-tt"><b>${a.title}</b><span>${a.eval ? `${EVAL[a.eval] || '평가'}, ` : ''}${n}문항${a.due_at && !submitted ? `, ${fmtDate(a.due_at)}까지` : ''}</span></div>
      ${!submitted && html`<span class="gs-cnt num">${answered}/${n}</span>`}
    </div>
    <div class="s-body gs-body">
      ${submitted && html`<section class="gs-score">
        <div><b class="num">${me.score}</b><span>/${me.total}</span></div>
        <p>${me.total ? `100점으로 치면 ${Math.round((me.score / me.total) * 100)}점이에요.` : ''}${pending ? ` 선생님이 확인하는 문항 ${pending}개는 아직 점수에 넣지 않았어요.` : ''}${me.practice ? ` 연습으로 다시 푼 점수예요. 기록에는 처음 낸 점수(${me.practice[0]}/${me.practice[1]})가 남아요.` : me.tries > 1 && !a.master ? ` 다시 푼 점수예요 (처음 ${me.first_score}개).` : ''}</p>
        ${a.mode === 'app' && !a.closed && !a.eval && html`<${Btn} size="sm" icon="refresh" onClick=${() => { setAns({}); tmr.current.tm = {}; setRedo(true); window.scrollTo(0, 0); }}>${a.master ? '연습으로 다시 풀기' : '다시 풀기'}</${Btn}>`}
        ${a.master && !me.practice ? html`<p class="faint" style="font-size:12.5px;margin:6px 0 0">숙달은 처음 낸 점수로 봐요. 같은 문제지를 다시 푸는 것은 연습이에요.</p>` : null}
      </section>${mastNote}`}
      ${hide && html`<div class="notice" style="margin-top:12px"><${Icon} name="info" /><div>평가가 끝나면 문항마다 채점과 정답을 여기서 볼 수 있어요.</div></div>`}
      ${a.eval && !submitted && html`<div class="notice" style="margin-bottom:12px"><${Icon} name="info" /><div>${EVAL[a.eval] || '평가'}예요. 한 번만 낼 수 있고, 정답은 평가가 끝난 뒤에 볼 수 있어요.</div></div>`}
      ${a.mode === 'paper' && !submitted && html`<div class="notice amber"><${Icon} name="info" /><div>이 문제지는 종이로 풀어요. 선생님이 채점하면 여기에 결과가 나와요.</div></div>`}
      ${guard.on && html`<${FocusNote} text="문제를 푸는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 풀어요." />`}
      ${d.qs.map((x, i) => {
        const st = submitted ? qState(me.marks[x.qid]) : '';
        const k = submitted && d.keys ? d.keys[x.qid] : null;
        const mine = showAns[x.qid] || [];
        return html`<article class=${`gs-q ${st ? `gs-${st}` : ''}`} id=${`q${i + 1}`}>
          <div class="gs-qh"><span class="gs-qn num">${i + 1}</span>${st && html`<span class=${`gs-mark ${st}`}>${st === 'o' ? '맞았어요' : st === 'x' ? '틀렸어요' : '선생님 확인 중'}</span>`}</div>
          ${x.inst && html`<div class="gs-inst">${x.inst}</div>`}
          <div class="gs-img">${x.txt ? html`<div class="gs-typed">${utext(x.txt)}</div>` : x.img ? html`<img src=${`/media/gr/i/${x.img}`} alt=${`${i + 1}번 문제`} loading=${i < 3 ? 'eager' : 'lazy'} width=${x.w || undefined} height=${x.h || undefined} />` : html`<div class="gs-noimg">문제 그림을 준비하는 중이에요</div>`}</div>
          ${a.mode === 'app' || submitted ? html`<div class="gs-parts">${x.parts.map((p, j) => html`<${PartInput} p=${p} v=${mine[j]} done=${submitted} set=${(v) => setPart(x.qid, j, v)} />`)}</div>` : null}
          ${submitted && !hide && (k && k.sure ? html`<div class="gs-key"><b>정답</b><span>${k.parts.map((p) => `${p[0] ? `${p[0]} ` : ''}${p[2]}${p[4] ? ` (${p[4]})` : ''}`).join(' / ')}</span>${k.work ? html`<p>${k.work}</p>` : null}</div>`
            : html`<div class="gs-key wait"><span>정답은 선생님이 확인하고 있어요.</span></div>`)}
          ${canFlag && k && k.sure ? html`<${FlagLine} kind="gr" refId=${a.id} qid=${x.qid} no=${i + 1} given=${mine.filter((v) => v != null && String(v).trim()).join(' / ')} flag=${flags[x.qid]} onSent=${addFlag} />` : null}
        </article>`;
      })}
      ${!submitted && a.mode === 'app' && html`<div class="gs-bar"><${Btn} kind="primary" block busy=${busy} disabled=${a.closed && !preview} onClick=${submit}>${a.closed ? '마감됐어요' : `내고 채점하기 (${answered}/${n})`}</${Btn}></div>`}
    </div>
    ${guard.modal}
  </div>`;
}


// ------------------------------------------------------------ 오답 노트 (11/10)
// 채점된 문제지(앱, 종이)에서 틀린 문항만 모아요 (틀린 것이 있는 최근 문제지 12개). 내 답, 정답과 근거를 보고 그 자리에서 다시 풀어 봐요.
// 다시 푼 것은 이 휴대폰에서만 맞았는지 보여 주고(점수에 넣지 않아요), '다 알았어요'로 숨겨요. 선생님이 틀린 문제로 다시 내면 그 문제지는 점수에 들어가요.
// 정답이 아직 확인되지 않은 문항은 정답 없이 '선생님이 확인하고 있어요'로만 보여요
const CIRC_N = '①②③④⑤⑥⑦⑧⑨⑩';
function normAns(kind, v) {
  let t = [...String(v ?? '')].map((ch) => { const i = CIRC_N.indexOf(ch); return i >= 0 ? String(i + 1) : ch; }).join('');
  t = t.normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
  if (kind === 'choice' || kind === 'count') {
    const d = [...new Set(t.match(/\d+/g) || [])].sort();
    return d.length ? d.join(',') : t.replace(/[^\p{L}\p{N}]+/gu, '');
  }
  if (kind === 'ox') {
    t = t.replace(/○/g, 'o').replace(/[×✕]/g, 'x');
    const m = t.match(/[ox]/);
    return m ? m[0] : t.trim();
  }
  return t.replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
}
const partOk = (kp, given) => !!String(given || '').trim() && new Set([normAns(kp[1], kp[2]), ...(kp[3] || []).map((a) => normAns(kp[1], a))]).has(normAns(kp[1], given));
const KNOWN = 'ivy-gr-known';
const readKnown = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KNOWN) || '[]'));
  } catch {
    return new Set();
  }
};

function WrongItem({ it, known, setKnown }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState([]);
  const [res, setRes] = useState(null);
  const k = it.key;
  const sure = !!(k && k.sure);
  const check = () => setRes(k.parts.map((kp, i) => partOk(kp, v[i])));
  const mine = (it.mine || []).filter((x) => String(x || '').trim()).join(' / ');
  return html`<article class=${`gs-q gs-x ${known ? 'gs-known' : ''}`}>
    <div class="gs-qh"><span class="gs-qn num">${it.no}</span><span class="gs-mark x">틀렸어요</span><span class="gs-from">${it.title}</span></div>
    ${it.inst && html`<div class="gs-inst">${it.inst}</div>`}
    <div class="gs-img">${it.txt ? html`<div class="gs-typed">${utext(it.txt)}</div>` : it.img ? html`<img src=${`/media/gr/i/${it.img}`} alt="문제" loading="lazy" width=${it.w || undefined} height=${it.h || undefined} />` : html`<div class="gs-noimg">문제 그림이 없어요</div>`}</div>
    <div class="gs-mine"><b>내 답</b><span>${mine || (it.paper ? '종이에 썼어요' : '비워 둠')}</span></div>
    ${sure ? html`<div class="gs-key"><b>정답</b><span>${k.parts.map((p) => `${p[0] ? `${p[0]} ` : ''}${p[2]}${p[4] ? ` (${p[4]})` : ''}`).join(' / ')}</span>${k.work ? html`<p>${k.work}</p>` : null}</div>`
      : html`<div class="gs-key wait"><span>정답은 선생님이 확인하고 있어요.</span></div>`}
    ${open && sure ? html`<div class="gs-retry">
        <div class="gs-parts">${it.parts.map((p, j) => html`<${PartInput} p=${p} v=${v[j]} done=${false} set=${(x) => { setRes(null); setV((o) => { const n = o.slice(); n[j] = x; return n; }); }} />`)}</div>
        ${res && html`<div class=${`gs-rres ${res.every(Boolean) ? 'ok' : 'no'}`}>${res.every(Boolean) ? '맞았어요. 이제 알겠지요?' : '아직 틀렸어요. 정답과 근거를 다시 읽어 봐요.'}</div>`}
        <div class="row" style="gap:8px"><${Btn} size="sm" kind="primary" onClick=${check}>확인</${Btn}><${Btn} size="sm" onClick=${() => { setOpen(false); setRes(null); }}>닫기</${Btn}></div>
      </div>`
      : html`<div class="row" style="gap:8px">${sure && html`<${Btn} size="sm" icon="refresh" onClick=${() => { setOpen(true); setV([]); }}>다시 풀어 보기</${Btn}>`}
        <${Btn} size="sm" kind="ghost" icon=${known ? 'undo' : 'check'} onClick=${() => setKnown(!known)}>${known ? '다시 보기' : '다 알았어요'}</${Btn}></div>`}
  </article>`;
}

// 개념 이름의 가운뎃점은 쉼표로 보여요
const dotless = (s) => String(s || '').replace(/\s*·\s*/g, ', ');
// 문항의 개념 중 가장 자세한 것 (다른 개념의 위 개념이 아닌 것). 이름표 L = {id: [이름, 위 개념 id]}
const mainConcept = (cs, L) => {
  const have = (cs || []).filter((c) => L[c]);
  if (!have.length) return '';
  const ups = new Set(have.map((c) => L[c][1]).filter(Boolean));
  return have.find((c) => !ups.has(c)) || have[0];
};

export function WrongNote({ q = '', nav }) {
  loadCss();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [known, setKnownSet] = useState(readKnown);
  const [showKnown, setShowKnown] = useState(false);
  const [pick, setPick] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      const l = await api(`/api/student/gr${q}`);
      // 최근에 낸 문제지 16개를 최근 것부터 봐요. 같은 문항은 가장 최근 결과로만 (나중에 맞혔으면 빼요)
      const done = (l.list || []).filter((a) => a.me && a.me.submitted_at).sort((a, b) => b.me.submitted_at - a.me.submitted_at).slice(0, 16);
      const ds = [];
      for (let i = 0; i < done.length; i += 4) ds.push(...(await Promise.all(done.slice(i, i + 4).map((a) => api(`/api/student/gr/${a.id}${q}`).catch(() => null)))));
      const seen = new Set();
      const out = [];
      const L = {};
      ds.forEach((d) => d && Object.assign(L, d.cl || {}));
      ds.forEach((d) => {
        if (!d || !d.me) return;
        d.qs.forEach((x, j) => {
          const st = qState(d.me.marks[x.qid]);
          if (seen.has(x.qid) || (st !== 'o' && st !== 'x')) return;
          seen.add(x.qid);
          if (st !== 'x') return;
          const c = mainConcept(x.cs, L);
          out.push({ id: `${d.asg.id}:${x.qid}`, no: j + 1, title: d.asg.title, at: d.me.submitted_at, img: x.img, txt: x.txt, w: x.w, h: x.h, inst: x.inst, parts: x.parts, mine: (d.me.answers || {})[x.qid] || [], key: (d.keys || {})[x.qid] || null, paper: d.me.src === 'paper', c, cl: c ? dotless(L[c][0]) : '' });
        });
      });
      if (alive) setItems(out);
    })().catch((e) => alive && setErr(e));
    return () => {
      alive = false;
    };
  }, []);
  const setKnown = (id, on) => {
    const n = new Set(known);
    on ? n.add(id) : n.delete(id);
    setKnownSet(n);
    try {
      localStorage.setItem(KNOWN, JSON.stringify([...n].slice(-500)));
    } catch {
      /* 기억 못 해도 괜찮아요 */
    }
  };
  const top = html`<div class="gs-top"><button class="btn ghost icon" onClick=${() => nav('/')} aria-label="뒤로"><${Icon} name="arrowLeft" /></button><div class="gs-tt"><b>문법 오답 노트</b><span>틀린 문제를 모아 다시 봐요</span></div></div>`;
  if (err) return html`${top}<div class="s-body"><${Empty} icon="alert" title="열지 못했어요">${err.message}</${Empty}></div>`;
  if (!items) return html`${top}<div class="s-body" style="padding-top:16px"><${Skel} h=${220} mb=${12} /><${Skel} h=${220} /></div>`;
  const shown = items.filter((x) => showKnown || !known.has(x.id));
  const hidden = items.length - items.filter((x) => !known.has(x.id)).length;
  // 개념별로 묶어요: 많이 틀린 개념부터, 개념을 모르는 문항은 맨 뒤 '그 밖의 문제'
  const groups = [];
  const byC = new Map();
  for (const it of shown) {
    if (!byC.has(it.c)) {
      byC.set(it.c, { c: it.c, label: it.cl || '그 밖의 문제', list: [] });
      groups.push(byC.get(it.c));
    }
    byC.get(it.c).list.push(it);
  }
  groups.sort((a, b) => !a.c - !b.c || b.list.length - a.list.length || a.label.localeCompare(b.label, 'ko'));
  const named = groups.some((g) => g.c);
  const cur = pick && byC.has(pick) ? pick : '';
  const item = (it) => html`<${WrongItem} key=${it.id} it=${it} known=${known.has(it.id)} setKnown=${(on) => setKnown(it.id, on)} />`;
  return html`<div class="gs">${top}
    <div class="s-body gs-body">
      ${!items.length ? html`<${Empty} icon="checkCircle" title="틀린 문제가 없어요">앱에서 푼 문법 문제지에서 틀린 문제가 생기면 여기에 모여요.</${Empty}>` : html`
        <div class="gs-wn-h"><span>틀린 문제 <b class="num">${items.length - hidden}</b>개${hidden ? `, 다 안 문제 ${hidden}개` : ''}</span>
          ${hidden > 0 && html`<button class="btn link" onClick=${() => setShowKnown(!showKnown)}>${showKnown ? '다 안 문제 숨기기' : '다 안 문제도 보기'}</button>`}</div>
        ${named && shown.length > 0 && html`<div class="gs-cchips" role="tablist" aria-label="개념 고르기">
          <button type="button" role="tab" class=${`gs-cchip ${cur ? '' : 'on'}`} aria-selected=${!cur} onClick=${() => setPick('')}>모든 개념 <b class="num">${shown.length}</b></button>
          ${groups.map((g) => html`<button type="button" role="tab" class=${`gs-cchip ${cur === g.c ? 'on' : ''}`} aria-selected=${cur === g.c} onClick=${() => setPick(g.c)}>${g.label} <b class="num">${g.list.length}</b></button>`)}
        </div>`}
        ${!shown.length ? html`<${Empty} icon="trophy" title="틀린 문제를 모두 알았어요">'다 안 문제도 보기'로 다시 볼 수 있어요.</${Empty}>`
          : !named ? shown.map(item)
          : cur ? byC.get(cur).list.map(item)
          : groups.map((g) => html`<section class="gs-cg" key=${g.c || 'etc'}><h3 class="gs-cg-h"><span>${g.label}</span><small class="num">${g.list.length}문제</small></h3>${g.list.map(item)}</section>`)}`}
    </div>
  </div>`;
}
