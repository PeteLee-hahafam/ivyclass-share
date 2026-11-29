// 아이비 리스닝 학생 화면: 듣기 탭(낸 듣기, 자료실), 풀기와 바로 채점, 대본, 받아쓰기, 따라읽기와 쉐도잉 녹음
import { html, useState, useEffect, useRef, api, Icon, Btn, Empty, Skel, Modal, toast, toastErr, confirmBox, fmtDate, dueLabel } from '../ui.js';
import { useFocusGuard, FocusNote, allowLeave } from '../focusguard.js';
import { useFlags, FlagLine } from '../flag.js';
import { LEVEL, KIND_SHORT, MARKS, metaLine, fmtT, wordDiff, normText, isMc, ansText, spName, isEmoji , loadCss } from './common.js';

loadCss();

const store = {
  get(k, d) {
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* 저장이 막힌 브라우저 */
    }
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* 그냥 둬요 */
    }
  },
};

// ------------------------------------------------------------ 음원 다루기: 전체 듣기, 문항이나 한 줄만 듣기, 빠르기
function useAudio(src, alt) {
  const ref = useRef(null);
  const seg = useRef(null);
  const raf = useRef(0);
  // 들은 곳 (초 단위 칸): 듣기 찍기 구분에 써요 (낼 때 음원을 얼마나 들었는지, 0032)
  const heard = useRef(new Set());
  const [st, setSt] = useState({ playing: false, t: 0, dur: 0, rate: 1, segOn: null });
  useEffect(() => {
    if (!src) return undefined;
    const a = new Audio();
    a.preload = 'metadata';
    a.src = src;
    ref.current = a;
    const upd = () => setSt((s) => ({ ...s, t: a.currentTime, dur: Number.isFinite(a.duration) ? a.duration : s.dur, playing: !a.paused }));
    const evs = ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange', 'ended', 'seeked'];
    evs.forEach((e) => a.addEventListener(e, upd));
    // 소리가 나는 동안 지나간 초만 세요 (멈춰 있거나 자리를 옮기는 중이거나 소리를 꺼 둔 때는 빼요)
    const hear = () => {
      if (!a.paused && !a.seeking && !a.muted) heard.current.add(Math.floor(a.currentTime));
    };
    a.addEventListener('timeupdate', hear);
    // 서울 CDN 음원이 안 열리면 한 번만 이 사이트 주소(alt)로 바꿔 받아요. 듣던 자리와 재생 중이었는지는 그대로 (cdn.js)
    const onErr = () => {
      if (!alt || a.dataset.alt) return;
      a.dataset.alt = '1';
      const t = a.currentTime;
      const wasPlaying = !a.paused;
      a.src = alt;
      a.load();
      a.addEventListener('loadedmetadata', () => {
        if (t > 0) a.currentTime = t;
        if (wasPlaying) a.play().catch(() => {});
      }, { once: true });
    };
    a.addEventListener('error', onErr);
    return () => {
      cancelAnimationFrame(raf.current);
      a.removeEventListener('error', onErr);
      a.removeEventListener('timeupdate', hear);
      evs.forEach((e) => a.removeEventListener(e, upd));
      a.pause();
      a.removeAttribute('src');
      a.load();
      ref.current = null;
    };
  }, [src, alt]);
  const watch = () => {
    cancelAnimationFrame(raf.current);
    const step = () => {
      const a = ref.current;
      const g = seg.current;
      if (!a || !g) return;
      if (a.currentTime >= g.e || a.ended) {
        a.pause();
        seg.current = null;
        setSt((s) => ({ ...s, segOn: null }));
        if (g.done) g.done();
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const at = (t, then) => {
    const a = ref.current;
    if (!a) return;
    if (a.readyState >= 1) {
      a.currentTime = t;
      then();
      return;
    }
    // 아직 음원 정보를 못 받았으면 소리를 끈 채 먼저 틀고, 정보가 오면 그 자리로 가요 (아이폰은 누른 순간에 틀어야 해요)
    a.muted = true;
    a.play().catch(() => {});
    a.addEventListener(
      'loadedmetadata',
      () => {
        a.currentTime = t;
        a.muted = false;
        then();
      },
      { once: true },
    );
  };
  // 듣던 구간을 끊으면 기다리던 쪽(따라읽기)에도 끝났다고 알려요
  const endSeg = () => {
    const g = seg.current;
    seg.current = null;
    cancelAnimationFrame(raf.current);
    if (g && g.done) g.done();
  };
  return {
    st,
    el: ref,
    // 이 화면을 연 뒤로 들은 시간 (초, 같은 곳을 다시 들어도 한 번만 세요)
    heardSecs: () => heard.current.size,
    play() {
      const a = ref.current;
      if (!a) return;
      endSeg();
      setSt((s) => ({ ...s, segOn: null }));
      a.play().catch(() => {});
    },
    pause() {
      const a = ref.current;
      endSeg();
      if (a) a.pause();
      setSt((s) => ({ ...s, segOn: null }));
    },
    seek(t) {
      at(Math.max(0, t), () => {});
    },
    // 한 구간만: s초부터 e초까지 듣고 멈춰요
    playSeg(s, e, key, done) {
      const a = ref.current;
      if (!a) return;
      endSeg();
      seg.current = { e, done };
      setSt((x) => ({ ...x, segOn: key || 'seg' }));
      at(Math.max(0, s - 0.05), () => {
        a.play().catch(() => {});
        watch();
      });
    },
    setRate(r) {
      const a = ref.current;
      if (a) a.playbackRate = r;
      setSt((s) => ({ ...s, rate: r }));
    },
  };
}

function AudioBar({ au, title, seekable = true }) {
  const { st } = au;
  const pct = st.dur ? Math.min(100, (st.t / st.dur) * 100) : 0;
  const onSeek = (e) => {
    if (!seekable || !st.dur) return;
    const r = e.currentTarget.getBoundingClientRect();
    au.seek(((e.clientX - r.left) / r.width) * st.dur);
  };
  const rates = [0.8, 1, 1.2];
  return html`<div class="lt-audio" role="group" aria-label="음원">
    <button class="lt-play" onClick=${() => (st.playing ? au.pause() : au.play())} aria-label=${st.playing ? '멈추기' : '듣기'}><${Icon} name=${st.playing ? 'pause' : 'play'} size="lg" /></button>
    <div class="lt-tl">
      <div class="lt-tt"><span class="ellipsis">${title || '듣기'}</span><span class="num">${fmtT(st.t)} / ${fmtT(st.dur)}</span></div>
      <div class=${`lt-bar ${seekable ? 'seek' : ''}`} onClick=${onSeek}><i style=${`width:${pct}%`}></i></div>
    </div>
    <button class="lt-rate num" onClick=${() => au.setRate(rates[(rates.indexOf(st.rate) + 1) % rates.length])} aria-label="빠르기">${st.rate}×</button>
  </div>`;
}

// 숙달 기준(선생님이 낸 듣기의 master %)을 넘었는지: 처음 세 번 안의 가장 높은 점수로 봐요 (11/11). 그때까지는 정답과 대본이 가려져 있어요
const TRIES = 3;
// 틀린 문항 받아쓰기 숙제를 끝냈는지 (서버 dictHwDone 과 같아요): 틀린 문항의 대본 줄을 80% 넘게
const DICT_PASS = 0.8;
const dictHwOk = (done, total, pass = DICT_PASS) => total !== null && total !== undefined && (total === 0 || (done || 0) / total >= pass);
export const listenMastered = (me, master) => !master || !(me && me.tries) || !me.total || ((me.best3 ?? me.best) / me.total) * 100 >= master;
const statusChip = (me, test) => {
  if (me && me.tries && test.master && !listenMastered(me, test.master)) {
    return me.tries >= TRIES ? html`<span class="chip num">세 번 풀었어요 (${me.best3 ?? me.best}/${me.total})</span>`
      : html`<span class="chip rose num">다시 풀기 (${me.best3 ?? me.best}/${me.total}, 기준 ${test.master}점)</span>`;
  }
  // 틀린 문항 받아쓰기 숙제: 처음에 틀린 문항이 있었고 받아쓰기를 아직 다 안 했으면 알려요
  if (me && me.tries && test.dict && me.first < me.total && !dictHwOk(me.dict && me.dict.wdone, me.dict ? me.dict.wtotal : null)) {
    return html`<span class="chip rose num">틀린 문항 받아쓰기${me.dict && me.dict.wtotal ? ` ${me.dict.wdone || 0}/${me.dict.wtotal}` : ''}</span>`;
  }
  if (me && me.tries) return html`<span class="chip ivy num">${me.first}/${me.total}${me.tries > 1 ? ` (최고 ${me.best})` : ''}${test.master ? ', 숙달' : ''}</span>`;
  if (test.kind === 'passage') return me && me.dict ? html`<span class="chip ivy num">받아쓰기 ${me.dict.done}/${me.dict.total}</span>` : html`<span class="chip">들어 보기</span>`;
  return html`<span class="chip amber">안 풀었어요</span>`;
};

// ------------------------------------------------------------ 듣기 탭
export function ListenHome({ q, nav, info, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [lv, setLv] = useState(store.get('ivy-listen-lv', ''));
  const [gr, setGr] = useState(store.get('ivy-listen-gr', 0));
  useEffect(() => {
    api(`/api/student/listen${q}`).then(setData).catch(setErr);
  }, [q]);
  const top = html`<header class="s-top"><div class="brand-s"><div class="mark">${info && info.logo_url ? html`<img src=${info.logo_url} alt="" />` : html`<${Icon} name="headphones" size="sm" />`}</div>듣기</div></header>`;
  if (err) return html`${top}<div class="s-body"><${Empty} icon="alert" title="듣기를 열 수 없어요">${err.message}</${Empty}></div>`;
  if (!data) return html`${top}<div class="s-body"><${Skel} h=${90} mb=${16} /><${Skel} h=${60} /><${Skel} h=${60} /></div>`;
  const levels = ['elem', 'mid', 'high'].filter((k) => data.library.some((t) => t.level === k));
  const level = levels.includes(lv) ? lv : levels.includes((data.assigned[0] || {}).level) ? data.assigned[0].level : levels[levels.length - 1] || 'high';
  const inLv = data.library.filter((t) => t.level === level);
  const grades = [...new Set(inLv.map((t) => t.grade).filter(Boolean))].sort();
  const grade = grades.includes(gr) ? gr : 0;
  const shown = inLv.filter((t) => !grade || t.grade === grade);
  const groups = [];
  for (const t of shown) {
    const k = t.kind === 'passage' ? '지문 듣기' : t.kind === 'made' ? '새로 만든 듣기' : t.kind === 'ebs' ? 'EBS 수능특강' : t.year ? `${t.year}년` : '그 밖의 듣기';
    let g = groups.find((x) => x[0] === k);
    if (!g) groups.push((g = [k, []]));
    g[1].push(t);
  }
  const redo = data.library.filter((t) => t.me && t.me.recs && t.me.recs.redo);
  const row = (t, due) => {
    const d = due ? dueLabel(t.due_at) : null;
    return html`<li class="click lt-li" onClick=${() => nav(`/listen/${t.id}`)}>
      <span class="lt-ic"><${Icon} name=${t.kind === 'passage' ? 'bookOpen' : 'headphones'} /></span>
      <span class="lt-tx"><b>${t.title}</b><small>${metaLine(t)}${d && d.text && !(t.me && t.me.tries) ? `, ${d.text}` : ''}</small></span>
      ${t.me && t.me.recs && t.me.recs.redo ? html`<span class="chip rose">다시 녹음</span>` : statusChip(t.me, t)}
    </li>`;
  };
  return html`${top}<div class="s-body">
    ${data.assigned.length > 0 && html`<div class="sec-h">선생님이 낸 듣기 <span class="num">${data.assigned.length}</span></div>
      <ul class="panel rows lt-list">${data.assigned.map((t) => row(t, true))}</ul>`}
    ${redo.length > 0 && html`<div class="resume warn" style="margin:14px 0 4px"><${Icon} name="mic" /><span>따라읽기에서 다시 녹음할 문장이 있어요. 듣기를 열고 따라읽기에서 다시 해 주세요.</span></div>`}
    <div class="sec-h" style="margin-top:22px">듣기 자료실 <span class="num">${data.library.length}</span></div>
    ${levels.length > 1 && html`<div class="pick-row" style="margin-bottom:8px">${levels.map((k) => html`<button class=${`pick ${level === k ? 'on' : ''}`} onClick=${() => { setLv(k); store.set('ivy-listen-lv', k); }}>${LEVEL[k]}</button>`)}</div>`}
    ${grades.length > 1 && html`<div class="pick-row" style="margin-bottom:12px"><button class=${`pick ${!grade ? 'on' : ''}`} onClick=${() => { setGr(0); store.set('ivy-listen-gr', 0); }}>모든 학년</button>
      ${grades.map((g) => html`<button class=${`pick ${grade === g ? 'on' : ''}`} onClick=${() => { setGr(g); store.set('ivy-listen-gr', g); }}>${g}학년</button>`)}</div>`}
    ${!shown.length ? html`<div class="panel"><${Empty} icon="headphones" title="아직 풀 수 있는 듣기가 없어요">선생님이 듣기를 넣으면 여기에 나와요.</${Empty}></div>`
      : groups.map(([k, ts]) => html`<div class="lt-gh">${k}</div><ul class="panel rows lt-list">${ts.map((t) => row(t))}</ul>`)}
    ${preview && html`<p class="faint" style="font-size:12.5px;margin-top:12px">미리보기에서는 푼 기록이 남지 않아요.</p>`}
  </div>`;
}

// ------------------------------------------------------------ 듣기 풀기
export function ListenTest({ id, q, nav, preview }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [ans, setAns] = useState([]);
  const [phase, setPhase] = useState('solve'); // solve | review
  const [tab, setTab] = useState('grade');
  const [busy, setBusy] = useState(false);
  const [showPaper, setShowPaper] = useState(false);
  // 문제 글 가리기: 음원만 듣고 ①~⑤ 만 고르기 (책을 보며 풀거나 듣기만으로 풀 때). 이 기기에 기억해요
  const [bare, setBareRaw] = useState(() => {
    try {
      return localStorage.getItem('ivy-lt-bare') === '1';
    } catch {
      return false;
    }
  });
  const setBare = (v) => {
    setBareRaw(v);
    try {
      localStorage.setItem('ivy-lt-bare', v ? '1' : '0');
    } catch {
      /* 기억 못 해도 괜찮아요 */
    }
  };
  const [last, setLast] = useState(null); // 방금 낸 결과
  const draftK = (d) => `ivy-listen-${id}-${d.test.updated_at}${preview ? '-pv' : ''}`;
  // 들은 시간: 풀다가 나갔다 와도 이어서 세요 (답을 고를 때마다 이 기기에 적어 둬요). heard0 은 전에 적어 둔 것
  const heardK = (d) => `${draftK(d)}-h`;
  const heard0 = useRef(0);
  const load = () =>
    api(`/api/student/listen/${id}${q}`)
      .then((d) => {
        setData(d);
        setErr(null);
        const quiz = d.test.quiz;
        if (!quiz) {
          setPhase('review');
          setTab('script');
        } else if (d.attempts.length && !store.get(draftK(d), null)) {
          setPhase('review');
          // 숙달 숙제에서 다시 푸는 중(locked)이면 가장 최근에 낸 채점을 보여요 (틀린 문항 다시 풀기가 그 채점을 따라요)
          setLast(d.locked ? d.attempts[d.attempts.length - 1] : d.attempts[0]);
        }
        setAns(store.get(draftK(d), null) || Array(d.qs.length).fill(null));
        heard0.current = Number(store.get(heardK(d), 0)) || 0;
      })
      .catch(setErr);
  useEffect(() => {
    load();
  }, [id]);
  const au = useAudio(data && data.files.audio, data && data.files.audio_alt);
  // '문제나 정답이 이상해요': 풀어서 낸 뒤 정답이 열렸을 때만 (선생님의 학생 화면 보기에서는 없어요)
  const canFlag = !!(data && data.attempts.length && !data.locked && !preview);
  const [flags, addFlag] = useFlags('listen', id, canFlag);
  const scrollTop = () => {
    window.scrollTo(0, 0);
    const scr = document.querySelector('.scr');
    if (scr) scr.scrollTop = 0;
  };
  const tryNo = data ? data.attempts.length + 1 : 1;
  const guard = useFocusGuard({
    on: !!(data && data.focus && phase === 'solve' && data.test.quiz),
    area: 'listen',
    ref: `${id}:${tryNo}`,
    label: '이 듣기',
    onLeave: () => au.pause(),
    getUndo: () => ({ answered: ans.filter((a) => a !== null && a !== '').length }),
    onReset: () => {
      au.pause();
      au.seek(0);
      const blank = Array(data.qs.length).fill(null);
      setAns(blank);
      store.set(draftK(data), blank);
      scrollTop();
    },
  });
  const back = () => nav('/listen');
  const top = html`<header class="s-top"><button class="vback" onClick=${back} aria-label="듣기 목록으로"><${Icon} name="chevronLeft" /></button>
    <div class="brand-s ellipsis">${data ? data.test.title : '듣기'}</div><span class="spacer"></span>
    ${data && phase === 'solve' && data.test.quiz && html`<span class="qz-count num">${ans.filter((a) => a !== null && a !== '').length}/${data.qs.length}</span>`}</header>`;
  if (err) return html`<div class="qz-page">${top}<div class="s-body"><${Empty} icon="alert" title="듣기를 열 수 없어요" action=${html`<${Btn} onClick=${back}>목록으로</${Btn}>`}>${err.message}</${Empty}></div></div>`;
  if (!data) return html`<div class="qz-page">${top}<div class="s-body"><${Skel} h=${64} mb=${16} /><${Skel} h=${120} /><${Skel} h=${120} /></div></div>`;
  const qs = data.qs;
  const heardNow = () => heard0.current + au.heardSecs();
  const set = (i, v) => {
    const next = ans.slice();
    next[i] = v;
    setAns(next);
    store.set(draftK(data), next);
    store.set(heardK(data), heardNow());
  };
  // 숙달 숙제에서 정답이 아직 가려져 있으면(locked) 맞힌 문항은 그대로 두고 틀린 문항만 다시 풀어요 (11/11)
  const lastA = data.attempts[data.attempts.length - 1];
  const keep = data.locked && lastA ? new Set(qs.map((_, i) => i).filter((i) => lastA.results[i] === 1)) : null;
  const mine = () => (keep ? ans.map((v, i) => (keep.has(i) ? lastA.answers[i] : v)) : ans);
  const submit = async () => {
    const out = mine();
    const left = qs.filter((qq, i) => qq.kind !== 'none' && (out[i] === null || out[i] === '')).length;
    const okGo = await confirmBox(
      left
        ? { title: `아직 안 고른 문항이 ${left}개 있어요`, body: '빈 문항은 틀린 것으로 채점돼요. 그래도 낼까요?', ok: '내고 채점하기' }
        : { title: '답을 내고 채점할까요?', body: data.test.master ? `바로 채점해요. 선생님 기준 ${data.test.master}점을 넘으면 정답과 대본이 열려요.` : '바로 점수와 정답, 대본을 볼 수 있어요.', ok: '내고 채점하기' },
    );
    if (!okGo) return;
    setBusy(true);
    try {
      // heard: 낼 때까지 앱에서 음원을 들은 시간(초), dur: 음원 길이. 선생님 반 표의 '음원 n%만 들음'에 써요
      const r = await api(`/api/student/listen/${id}/submit${q}`, { method: 'POST', body: { answers: out, updated_at: data.test.updated_at, heard: heardNow(), dur: au.st.dur || 0 } });
      store.del(draftK(data));
      store.del(heardK(data));
      heard0.current = -au.heardSecs(); // 다시 풀 때는 지금부터 들은 것만 세요
      au.pause();
      setData({ ...data, qs: r.qs, reveal: r.reveal !== false, locked: !!r.locked, stuck: !!r.stuck, ...(r.dict_hw ? { dict_hw: r.dict_hw } : {}), attempts: r.preview ? data.attempts : [...data.attempts, r.attempt] });
      setLast(r.attempt);
      setPhase('review');
      setTab('grade');
      if (r.preview) toast('미리보기라서 점수는 남지 않아요');
      scrollTop();
    } catch (e) {
      if (e && e.code === 'changed') load();
      toastErr(e);
    }
    setBusy(false);
  };
  const again = () => {
    const blank = keep ? qs.map((_, i) => (keep.has(i) ? lastA.answers[i] : null)) : Array(qs.length).fill(null);
    setAns(blank);
    store.set(draftK(data), blank);
    setPhase('solve');
    au.pause();
    au.seek(0);
    scrollTop();
  };

  // ---------------------------------------------------------------- 푸는 화면
  if (phase === 'solve') {
    const pages = data.files.pages || [];
    return html`<div class="qz-page lt-page">${top}
      <div class="lt-sticky"><${AudioBar} au=${au} title=${data.test.title} /></div>
      <div class="s-body">
        ${guard.on && html`<${FocusNote} text="문제를 푸는 동안 다른 앱이나 창으로 나가면 경고해요. 두 번째는 처음부터 다시 풀어요." />`}
        ${data.attempts.length > 0 && html`<div class="resume" style="margin-top:0;margin-bottom:12px"><${Icon} name="rotate" /><span>${keep
          ? `맞힌 ${keep.size}문항은 그대로 두고, 틀린 ${qs.length - keep.size}문항만 다시 풀어요. '이 문항 듣기'로 다시 들어 봐요.`
          : `다시 푸는 중이에요. 처음 낸 점수(${data.attempts[0].score}/${data.attempts[0].total})는 그대로 있어요.`}</span></div>`}
        ${pages.length > 0 && html`<button class="lt-paper-t" onClick=${() => setShowPaper(!showPaper)} aria-expanded=${showPaper}><${Icon} name="fileText" />문제지 ${showPaper ? '접기' : '보기'}<${Icon} name=${showPaper ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
          ${showPaper && html`<div class="lt-paper">${pages.map((p, i) => html`<img src=${p} alt=${`문제지 ${i + 1}쪽`} loading="lazy" />`)}</div>`}`}
        ${qs.some((qq) => qq.ask || qq.choices || qq.pic) && html`<button class="lt-paper-t" onClick=${() => setBare(!bare)} aria-pressed=${bare}><${Icon} name=${bare ? 'eye' : 'headphones'} />${bare ? '문제 글 보이기' : '문제 글 가리고 음원만으로 풀기'}</button>`}
        ${qs.map((qq, i) => (keep && keep.has(i) ? null : html`<${QCard} key=${qq.no} q=${qq} i=${i} v=${ans[i]} onPick=${(v) => set(i, v)} au=${au} files=${data.files} bare=${bare} />`))}
      </div>
      <div class="qz-bar"><span class="qz-left num">${keep ? `${ans.filter((a, i) => !keep.has(i) && a !== null && a !== '').length}/${qs.length - keep.size}` : `${ans.filter((a) => a !== null && a !== '').length}/${qs.length}`} 골랐어요</span><${Btn} kind="primary" busy=${busy} onClick=${submit}>내고 채점하기</${Btn}></div>
      ${guard.modal}
    </div>`;
  }

  // ---------------------------------------------------------------- 채점 뒤: 채점, 대본, 받아쓰기, 따라읽기
  // 숙달 숙제에서 정답이 가려져 있는 동안(locked)은 채점만 보여요. 대본, 받아쓰기, 따라읽기는 기준을 넘거나 세 번 풀면 열려요
  const tabs = data.locked ? [['grade', '채점']] : [...(data.test.quiz ? [['grade', '채점']] : []), ['script', '대본'], ['dict', '받아쓰기'], ['rec', '따라읽기']];
  const a = last || data.attempts[data.attempts.length - 1];
  return html`<div class="qz-page lt-page">${top}
    <div class="lt-sticky"><${AudioBar} au=${au} title=${data.test.title} />
      <div class="lt-tabs" role="tablist">${tabs.map(([k, t]) => html`<button role="tab" aria-selected=${tab === k} class=${tab === k ? 'on' : ''} onClick=${() => setTab(k)}>${t}</button>`)}</div></div>
    <div class="s-body">
      ${(tab === 'grade' || data.locked) && a && html`<${GradeView} data=${data} a=${a} au=${au} flag=${canFlag ? { ref: Number(id), mine: flags, add: addFlag } : null} toDict=${() => { setTab('dict'); scrollTop(); }} />`}
      ${tab === 'script' && !data.locked && html`<${ScriptView} data=${data} au=${au} />`}
      ${tab === 'dict' && !data.locked && html`<${DictView} data=${data} setData=${setData} au=${au} id=${id} q=${q} preview=${preview} />`}
      ${tab === 'rec' && !data.locked && html`<${RecView} data=${data} setData=${setData} au=${au} id=${id} q=${q} preview=${preview} />`}
    </div>
    ${data.test.quiz && html`<div class="qz-bar"><${Btn} block kind=${data.locked ? 'primary' : undefined} onClick=${again} icon="rotate">${data.locked ? `틀린 문항 다시 풀기 (${(data.tries_max || TRIES) - data.attempts.length}번 남음)` : '다시 풀기'}</${Btn}></div>`}
  </div>`;
}

// 문제지 쪽에서 이 문항 자리만 잘라서 보여 줘요 (중학 듣기평가의 그림 보기처럼 보기가 글이 아닐 때). box 는 쪽 크기에 대한 [왼쪽, 위, 오른쪽, 아래] 비율
function CropPic({ src, box }) {
  const [r, setR] = useState(null); // 쪽 가로 / 세로
  const [x0, y0, x1, y1] = box;
  const w = x1 - x0;
  const h = y1 - y0;
  if (!(w > 0.02 && h > 0.01)) return null;
  return html`<div class="lt-crop" style=${r ? `aspect-ratio:${(w * r) / h}` : 'min-height:120px'}>
    <img src=${src} alt="문제 그림" onLoad=${(e) => setR(e.target.naturalWidth / e.target.naturalHeight)} style=${r ? `width:${100 / w}%;left:${(-x0 / w) * 100}%;top:${(-y0 / h) * 100}%` : 'visibility:hidden'} />
  </div>`;
}

// 문항 하나: 다시 듣기, 발문, 보기(글, 그림, 번호만)
function QCard({ q, i, v, onPick, au, files, result, showAns, bare, hide, flag }) {
  const done = result !== undefined;
  const ok = result === 1;
  const segKey = `q${i}`;
  const playing = au.st.segOn === segKey;
  const replay = () => (playing ? au.pause() : au.playSeg(q.seg[0], q.seg[1], segKey));
  const n = q.choices ? q.choices.length : q.pics ? q.pics.length : 5;
  const isAns = (k) => (Array.isArray(q.ans) ? q.ans.includes(k) : q.ans === k);
  // hide: 정답을 아직 안 보여 주는 채점(숙달 숙제). 고른 답이 맞았는지만 보여요
  const optCls = (k) => (!done ? '' : hide ? (v === k ? (ok ? 'ok' : 'no') : 'dim') : isAns(k) ? 'ok' : v === k ? 'no' : 'dim');
  const pic = (p) => (isEmoji(p) ? html`<span class="lt-emoji">${p}</span>` : files && files.files && files.files[p] ? html`<img src=${files.files[p]} alt="" />` : html`<span>${p}</span>`);
  return html`<div class=${`qi lt-q ${done ? (ok ? 'is-ok' : 'is-no') : ''}`} id=${`lq${i}`}>
    <div class="qi-h"><span class="qn num">${q.no}</span>
      ${done && html`<span class=${`chip ${ok ? 'ivy' : 'rose'}`}>${ok ? '맞았어요' : v === null || v === undefined || v === '' ? '안 골랐어요' : '틀렸어요'}</span>`}
      <span class="spacer"></span>
      ${q.seg && html`<button class=${`btn ghost sm ${playing ? 'on' : ''}`} onClick=${replay}><${Icon} name=${playing ? 'pause' : 'volume'} size="sm" />${playing ? '멈추기' : '이 문항 듣기'}</button>`}</div>
    ${q.ask && !(bare && !done) && html`<p class="qs">${q.ask}</p>`}
    ${q.pic && !(bare && !done) && html`<div class="lt-pic">${pic(q.pic)}</div>`}
    ${!q.pic && q.page && q.box && files && files.pages && files.pages[q.page - 1] && !(bare && !done) && html`<${CropPic} src=${files.pages[q.page - 1]} box=${q.box} />`}
    ${isMc(q)
      ? (q.choices || q.pics) && !(bare && !done)
        ? html`<div class=${`qo ${q.pics ? 'lt-pics' : ''}`}>${Array.from({ length: n }, (_, k) => k + 1).map((k) => html`<button aria-pressed=${v === k} class=${optCls(k)} disabled=${done} onClick=${() => onPick(v === k ? null : k)}>
            <span class="c">${MARKS[k - 1]}</span>${q.pics ? pic(q.pics[k - 1]) : html`<span class=${/[A-Za-z]{3}/.test(q.choices[k - 1]) && !/[가-힣]/.test(q.choices[k - 1]) ? 'en' : ''}>${q.choices[k - 1]}</span>`}</button>`)}</div>`
        : html`<div class="lt-marks" role="group" aria-label=${`${q.no}번 답`}>${[1, 2, 3, 4, 5].map((k) => html`<button aria-pressed=${v === k} class=${optCls(k)} disabled=${done} onClick=${() => onPick(v === k ? null : k)}>${MARKS[k - 1]}</button>`)}</div>`
      : q.kind === 'sa'
        ? html`<div class="qsa"><input value=${v || ''} disabled=${done} placeholder="들은 말을 영어로 써요" onInput=${(e) => onPick(e.target.value)} autocomplete="off" autocapitalize="off" spellcheck=${false} /></div>`
        : null}
    ${done && showAns && html`<div class=${`qres ${ok ? 'ok' : 'no'}`}><div><span class="k">정답</span><span class="v">${ansText(q)}</span>${!isMc(q) && v ? html`<span class="faint"> (쓴 답: ${v})</span>` : null}</div></div>`}
    ${done && showAns && flag ? html`<${FlagLine} kind="listen" refId=${flag.ref} qid=${q.no} no=${q.no} given=${v === null || v === undefined ? '' : isMc(q) ? MARKS[v - 1] || String(v) : String(v)} flag=${flag.mine[String(q.no)]} onSent=${flag.add} />` : null}
  </div>`;
}

function GradeView({ data, a, au, flag, toDict }) {
  const first = data.attempts[0];
  const isFirst = a.try_no === 1 || data.attempts.length <= 1;
  const [only, setOnly] = useState(false);
  const qs = data.qs;
  const wrong = qs.filter((_, i) => a.results[i] !== 1).length;
  return html`<div class="card qz-score">
      <div class="faint" style="font-size:13px;font-weight:650">${isFirst ? '처음 낸 점수' : `${a.try_no}번째로 푼 점수 (연습)`}</div>
      <div class="qz-big num">${a.score}<small>/ ${a.total}</small></div>
      ${!isFirst && first && html`<div class="faint" style="font-size:13px;margin-top:6px">선생님께는 처음 낸 점수 ${first.score}/${first.total}이 보여요.</div>`}
      ${data.test.master && (() => {
        // 숙달 기준 (11/11): 처음 세 번 안에 기준을 넘으면 숙달. 그때까지는 정답과 대본을 가리고 틀린 번호만 알려 줘요
        const best = Math.max(...data.attempts.filter((x) => x.try_no <= TRIES).map((x) => (x.total ? (x.score / x.total) * 100 : 100)));
        return best >= data.test.master
          ? html`<div class="notice" style="margin-top:10px;font-size:13.5px"><${Icon} name="checkCircle" /><div>기준 ${data.test.master}점을 넘었어요. 이 듣기 숙제는 끝났어요. 대본과 받아쓰기, 따라읽기로 더 연습할 수 있어요.</div></div>`
          : data.locked ? html`<div class="notice amber" style="margin-top:10px;font-size:13.5px"><${Icon} name="rotate" /><div>선생님 기준은 ${data.test.master}점이에요. 정답과 대본은 기준을 넘으면 열려요. 틀린 문항을 '이 문항 듣기'로 다시 듣고, 아래 '틀린 문항 다시 풀기'를 눌러요.</div></div>`
          : html`<div class="notice amber" style="margin-top:10px;font-size:13.5px"><${Icon} name="info" /><div>세 번 풀었지만 기준 ${data.test.master}점 아래예요. 이제 정답과 대본을 보면서 틀린 문항을 다시 듣고, 받아쓰기로 마무리해요. 선생님과도 같이 봐요.</div></div>`;
      })()}
      ${data.dict_hw && !data.locked && data.dict_hw.total > 0 && (dictHwOk(data.dict_hw.done, data.dict_hw.total, data.dict_hw.pass)
        ? html`<div class="notice" style="margin-top:10px;font-size:13.5px"><${Icon} name="checkCircle" /><div>틀린 문항 받아쓰기까지 끝냈어요 (${data.dict_hw.done}/${data.dict_hw.total}줄).</div></div>`
        : html`<div class="notice amber" style="margin-top:10px;font-size:13.5px"><${Icon} name="headphones" /><div>아직 숙제가 남았어요. 틀린 문항을 다시 듣고 받아쓰기를 해야 끝나요 (지금 ${data.dict_hw.done}/${data.dict_hw.total}줄, ${Math.ceil(data.dict_hw.total * (data.dict_hw.pass || DICT_PASS))}줄 넘게 맞히면 끝).
            <div style="margin-top:8px"><${Btn} size="sm" kind="primary" icon="headphones" onClick=${toDict}>틀린 문항 받아쓰기 하러 가기</${Btn}></div></div></div>`)}
      ${wrong > 0 && html`<label class="qz-only"><input type="checkbox" checked=${only} onChange=${(e) => setOnly(e.target.checked)} />틀린 문항만 보기 (${wrong}개)</label>`}
    </div>
    <div class="qz-sec">${qs.map((qq, i) => (only && a.results[i] === 1 ? null : html`<div>
      <${QCard} q=${qq} i=${i} v=${a.answers[i]} onPick=${() => {}} au=${au} files=${data.files} result=${a.results[i] ?? 0} showAns=${!data.locked} hide=${!!data.locked} flag=${flag} />
      ${qq.script && html`<details class="lt-scr-d"><summary>${qq.no}번 대본 보기</summary><${Lines} q=${qq} qi=${i} au=${au} /></details>`}</div>`))}</div>`;
}

function Lines({ q, qi, au, ko = true }) {
  return html`<ol class="lt-lines">${q.script.map((l, k) => {
    const key = `l${qi}-${k}`;
    const on = au.st.segOn === key;
    return html`<li class=${on ? 'on' : ''}>
      ${l.t ? html`<button class="lt-lp" onClick=${() => (on ? au.pause() : au.playSeg(l.t[0], l.t[1], key))} aria-label="이 줄 듣기"><${Icon} name=${on ? 'pause' : 'play'} size="sm" /></button>` : html`<span class="lt-lp none"></span>`}
      <div class="lt-lt">${l.sp && html`<span class="lt-sp">${spName(l.sp)}</span>`}<span class="en">${l.en}</span>${ko && l.ko ? html`<span class="ko">${l.ko}</span>` : null}</div>
    </li>`;
  })}</ol>`;
}

function ScriptView({ data, au }) {
  const [ko, setKo] = useState(true);
  const hasKo = data.qs.some((qq) => (qq.script || []).some((l) => l.ko));
  const withScript = data.qs.filter((qq) => qq.script);
  if (!withScript.length) return html`<div class="card"><${Empty} icon="fileText" title="대본이 아직 없어요">선생님이 대본을 넣으면 여기에서 볼 수 있어요.</${Empty}></div>`;
  return html`${hasKo && html`<label class="qz-only" style="margin:0 0 12px"><input type="checkbox" checked=${ko} onChange=${(e) => setKo(e.target.checked)} />우리말 해석도 보기</label>`}
    ${data.qs.map((qq, i) => (qq.script ? html`<div class="qi lt-sq">
      <div class="qi-h"><span class="qn num">${data.test.kind === 'passage' ? i + 1 : qq.no}</span>${qq.seg && html`<button class="btn ghost sm" onClick=${() => au.playSeg(qq.seg[0], qq.seg[1], `q${i}`)}><${Icon} name="volume" size="sm" />전체 듣기</button>`}</div>
      <${Lines} q=${qq} qi=${i} au=${au} ko=${ko} /></div>` : null))}`;
}

// ------------------------------------------------------------ 받아쓰기: 한 줄 듣고 치면 서버가 맞는지 봐요
// 두 가지로 해요 (11/11): '빈칸 채우기'는 줄에서 중요한 낱말 몇 개만 비워 두고 그 낱말만 쳐요 (부분 받아쓰기. 휴대폰에서도 하기 쉽고, 듣기 이해에 도움이 된다는 연구가 있어요),
// '전체 받아쓰기'는 줄 전체를 쳐요. 빈칸으로 맞힌 줄도 받아쓰기를 한 줄로 세고, 기록에 빈칸으로 했다고 적어요 (c)
const CZ_STOP = new Set(("a an the and or but so to of in on at for with by from up out as if is are was were be been am do does did it its this that these those i you he she we they me him her us them my your his our their "
  + "not no yes have has had will would can could should may might just very than then there here what when where who how why which oh well okay ok um uh hmm hi hello hey please thanks thank sorry yeah sure wow ah aha huh "
  + "i'm it's don't that's you're i'll can't let's what's there's i've we're he's she's they're isn't didn't doesn't won't").split(' '));
const czHash = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
};
// 한 줄을 낱말로 나눠 비울 낱말을 골라요: [{ pre, core, post, blank }]. 줄마다 늘 같은 낱말이 비어요 (seed)
export function clozeLine(en, seed) {
  const ws = String(en || '').split(/\s+/).filter(Boolean).map((w) => {
    const m = /^([^A-Za-z0-9']*)(.*?)([^A-Za-z0-9']*)$/.exec(w) || [w, '', w, ''];
    return { pre: m[1], core: m[2], post: m[3], blank: false };
  });
  const good = (w) => /^[A-Za-z][A-Za-z'-]*$/.test(w.core) && w.core.length >= 3 && !CZ_STOP.has(w.core.toLowerCase());
  let cand = ws.map((w, i) => i).filter((i) => good(ws[i]));
  if (!cand.length) cand = ws.map((w, i) => i).filter((i) => /[A-Za-z0-9]/.test(ws[i].core));
  if (!cand.length) return ws;
  // 빈칸 수: 네 낱말에 하나쯤, 짧은 줄은 넷까지. 긴 혼잣말(한 줄이 통째로 한 문항인 담화)은 여섯, 여덟까지
  const cap = ws.length > 50 ? 8 : ws.length > 24 ? 6 : 4;
  const want = Math.max(1, Math.min(cap, Math.round(ws.length / 4)));
  // 긴 낱말(뜻이 실린 낱말)이 더 자주 비도록: 글자 수에 줄마다 다른 값(0~3)을 더해 큰 차례로
  const score = (i) => Math.min(8, ws[i].core.length) + (czHash(`${seed}:${i}:${ws[i].core}`) % 300) / 100;
  cand.sort((a, b) => score(b) - score(a));
  for (const i of cand.slice(0, want)) ws[i].blank = true;
  return ws;
}

function DictView({ data, setData, au, id, q, preview }) {
  const [typed, setTyped] = useState({});
  const [busyK, setBusyK] = useState('');
  const [hint, setHint] = useState({});
  // 빈칸 채우기(cz) 또는 전체 받아쓰기(full). 이 기기에 기억해요
  const [mode, setModeRaw] = useState(() => (store.get('ivy-lt-dmode', 'cz') === 'full' ? 'full' : 'cz'));
  const setMode = (v) => {
    setModeRaw(v);
    store.set('ivy-lt-dmode', v);
  };
  const [cz, setCz] = useState({}); // 빈칸에 친 것 { 줄: { 낱말 차례: 글 } }
  const [czBad, setCzBad] = useState({}); // 확인했는데 틀린 빈칸 { 줄: [낱말 차례] }
  // 틀린 문항 받아쓰기 숙제면 처음부터 틀린 문항만 보여요
  const [onlyWrong, setOnlyWrong] = useState(() => !!(data.dict_hw && data.dict_hw.total > 0));
  const dict = data.dict || { lines: {}, done: 0, total: 0 };
  const total = data.qs.reduce((t, qq) => t + (qq.script ? qq.script.length : 0), 0);
  const done = Object.values(dict.lines).filter((x) => x.ok).length;
  // 문제를 풀어서 틀린 문항 (처음 낸 답안 기준): 그 문항의 대본만 골라서 할 수 있어요
  const first = data.attempts && data.attempts[0];
  const wrongQ = first ? data.qs.map((_, i) => i).filter((i) => first.results[i] !== 1 && data.qs[i].script) : [];
  const save = async (key, line, t, extra = {}) => {
    if (preview) {
      const ok = normText(t) === normText(line.en);
      setData({ ...data, dict: { ...dict, lines: { ...dict.lines, [key]: { t, ok, ...extra } } } });
      return ok;
    }
    setBusyK(key);
    let ok = false;
    try {
      const r = await api(`/api/student/listen/${id}/dict${q}`, { method: 'PUT', body: { lines: { [key]: { t, ...extra } } } });
      setData({ ...data, dict: { lines: { ...dict.lines, ...r.lines }, done: r.done, total: r.total }, ...(data.dict_hw && r.dict_hw ? { dict_hw: r.dict_hw } : {}) });
      ok = !!(r.lines[key] && r.lines[key].ok);
    } catch (e) {
      toastErr(e);
    }
    setBusyK('');
    return ok;
  };
  const focusNext = (key) => {
    const next = document.querySelector(`[data-dk="${key}"]`)?.closest('li')?.nextElementSibling?.querySelector('input');
    if (next) next.focus();
  };
  const check = async (key, line) => {
    const t = (typed[key] ?? (dict.lines[key] || {}).t ?? '').trim();
    if (!t) return;
    if (await save(key, line, t)) focusNext(key);
  };
  // 빈칸 채우기: 빈칸에 친 낱말을 줄에 끼워 넣어 서버에 보내요 (서버는 줄 전체가 맞는지 봐요)
  const checkCz = async (key, line, ws) => {
    const mine = cz[key] || {};
    if (!ws.some((w, i) => w.blank && String(mine[i] || '').trim())) return;
    const bad = ws.map((w, i) => i).filter((i) => ws[i].blank && normText(mine[i] || '') !== normText(ws[i].core));
    setCzBad({ ...czBad, [key]: bad });
    const t = ws.map((w, i) => (w.blank ? `${w.pre}${String(mine[i] || '').trim() || '?'}${w.post}` : `${w.pre}${w.core}${w.post}`)).join(' ');
    if (await save(key, line, t, { c: 1 })) focusNext(key);
  };
  return html`<div class="card lt-dhead"><div><div class="faint" style="font-size:13px;font-weight:650">받아쓰기</div><div class="qz-mid num">${done}<small>/ ${total}줄</small></div></div>
      <div class="lt-dopt"><div class="seg" role="group" aria-label="받아쓰기 방법">
          <button type="button" class=${mode === 'cz' ? 'on' : ''} aria-pressed=${mode === 'cz'} onClick=${() => setMode('cz')}>빈칸 채우기</button>
          <button type="button" class=${mode === 'full' ? 'on' : ''} aria-pressed=${mode === 'full'} onClick=${() => setMode('full')}>전체 받아쓰기</button></div>
        <p class="faint" style="font-size:13px;margin:0">${mode === 'cz' ? '▶ 를 눌러 한 줄을 듣고 빈칸에 들은 낱말을 쳐요.' : '▶ 를 눌러 한 줄을 듣고 들은 대로 쳐요.'} 대소문자와 문장부호는 보지 않아요.</p>
        ${wrongQ.length > 0 && wrongQ.length < data.qs.filter((x) => x.script).length ? html`<label class="qz-only" style="margin:0"><input type="checkbox" checked=${onlyWrong} onChange=${(e) => setOnlyWrong(e.target.checked)} />틀린 문항만 (${wrongQ.length}개)</label>` : null}
        ${data.dict_hw && data.dict_hw.total > 0 ? html`<div class=${`notice ${dictHwOk(data.dict_hw.done, data.dict_hw.total, data.dict_hw.pass) ? '' : 'amber'}`} style="font-size:13.5px;margin:0"><${Icon} name=${dictHwOk(data.dict_hw.done, data.dict_hw.total, data.dict_hw.pass) ? 'checkCircle' : 'headphones'} /><div>${dictHwOk(data.dict_hw.done, data.dict_hw.total, data.dict_hw.pass)
          ? `숙제 끝. 틀린 문항 받아쓰기 ${data.dict_hw.done}/${data.dict_hw.total}줄을 했어요.`
          : `숙제: 틀린 문항 받아쓰기 ${data.dict_hw.done}/${data.dict_hw.total}줄. ${Math.ceil(data.dict_hw.total * (data.dict_hw.pass || DICT_PASS))}줄 넘게 맞히면 끝나요.`}</div></div>` : null}</div></div>
    ${data.qs.map((qq, qi) => (qq.script && !(onlyWrong && !wrongQ.includes(qi)) ? html`<div class="qi lt-dq"><div class="qi-h"><span class="qn num">${data.test.kind === 'passage' ? qi + 1 : qq.no}</span>
      <span class="faint" style="font-size:12.5px">${qq.script.filter((_, k) => (dict.lines[`${qi}-${k}`] || {}).ok).length}/${qq.script.length}</span></div>
      <ol class="lt-dl">${qq.script.map((l, k) => {
        const key = `${qi}-${k}`;
        const got = dict.lines[key];
        const on = au.st.segOn === `d${key}`;
        const val = typed[key] ?? (got && !got.c ? got.t : '');
        const diff = mode === 'full' && got && !got.ok && got.t && !got.c ? wordDiff(got.t, l.en) : null;
        const ws = mode === 'cz' && !(got && got.ok) ? clozeLine(l.en, `${id}-${key}`) : null;
        const bad = czBad[key] || [];
        const blanks = ws ? ws.map((w, i) => i).filter((i) => ws[i].blank) : [];
        return html`<li class=${got && got.ok ? 'ok' : ''}>
          <div class=${`lt-drow ${ws ? 'cz' : ''}`}>
            ${l.t ? html`<button class="lt-lp" onClick=${() => (on ? au.pause() : au.playSeg(l.t[0], l.t[1], `d${key}`))} aria-label="이 줄 듣기"><${Icon} name=${on ? 'pause' : 'play'} size="sm" /></button>`
              : qq.seg ? html`<button class="lt-lp" onClick=${() => au.playSeg(qq.seg[0], qq.seg[1], `q${qi}`)} aria-label="문항 듣기"><${Icon} name="volume" size="sm" /></button>` : html`<span class="lt-lp none"></span>`}
            ${l.sp && html`<span class="lt-sp">${spName(l.sp)}</span>`}
            ${got && got.ok ? html`<span class="lt-dok en">${l.en}</span><${Icon} name="checkCircle" cls="lt-okic" />`
              : ws ? html`<span class="lt-cz en" data-dk=${key}>${ws.map((w, i) => (w.blank
                  ? html`${w.pre}<input class=${`lt-czin ${bad.includes(i) ? 'bad' : ''}`} style=${`width:${Math.max(3, w.core.length) + 2}ch`} value=${(cz[key] || {})[i] || ''} aria-label="빈칸" autocomplete="off" autocapitalize="off" spellcheck=${false}
                      onInput=${(e) => { setCz({ ...cz, [key]: { ...(cz[key] || {}), [i]: e.target.value } }); if (bad.includes(i)) setCzBad({ ...czBad, [key]: bad.filter((x) => x !== i) }); }}
                      onKeyDown=${(e) => {
                        if (e.key !== 'Enter') return;
                        const nextIn = e.target.closest('.lt-cz').querySelectorAll('input')[blanks.indexOf(i) + 1];
                        if (nextIn) nextIn.focus();
                        else checkCz(key, l, ws);
                      }} />${w.post} `
                  : html`${w.pre}${w.core}${w.post} `))}</span>
                <${Btn} size="sm" busy=${busyK === key} onClick=${() => checkCz(key, l, ws)}>확인</${Btn}>`
              : html`<input class="lt-din" data-dk=${key} value=${val} placeholder="들은 대로 치고 Enter" autocomplete="off" autocapitalize="off" spellcheck=${false}
                  onInput=${(e) => setTyped({ ...typed, [key]: e.target.value })} onKeyDown=${(e) => e.key === 'Enter' && check(key, l)} />
                <${Btn} size="sm" busy=${busyK === key} onClick=${() => check(key, l)}>확인</${Btn}>`}
          </div>
          ${ws && bad.length > 0 ? html`<div class="lt-diff"><span class="x">빨간 빈칸을 다시 들어 봐요.</span>
            ${hint[key] ? html` <span class="o">${bad.map((i) => ws[i].core).join(', ')}</span>` : null}
            <button class="btn link sm" onClick=${() => setHint({ ...hint, [key]: !hint[key] })}>${hint[key] ? '가리기' : '정답 보기'}</button></div>` : null}
          ${diff && html`<div class="lt-diff">${diff.map((x) => html`<span class=${x.ok ? 'o' : 'x'}>${x.ok ? x.w : hint[key] ? x.w : '_'.repeat(Math.min(10, Math.max(2, x.w.replace(/[^A-Za-z']/g, '').length)))}</span> `)}
            <button class="btn link sm" onClick=${() => setHint({ ...hint, [key]: !hint[key] })}>${hint[key] ? '가리기' : '틀린 곳 보기'}</button></div>`}
        </li>`;
      })}</ol></div>` : null))}`;
}

// ------------------------------------------------------------ 따라읽기, 쉐도잉: 한 줄씩 녹음해서 선생님께 보내면 엔진이 확인해요
const pickMime = () => {
  const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  try {
    return list.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
  } catch {
    return '';
  }
};
function recordClip(stream, ms, stopRef) {
  return new Promise((resolve, reject) => {
    let rec;
    try {
      const mime = pickMime();
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch (e) {
      reject(e);
      return;
    }
    const parts = [];
    rec.ondataavailable = (e) => e.data && e.data.size && parts.push(e.data);
    rec.onstop = () => resolve(new Blob(parts, { type: (rec.mimeType || 'audio/webm').split(';')[0] }));
    rec.onerror = (e) => reject(e.error || e);
    rec.start();
    const timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), ms);
    stopRef.current = () => {
      clearTimeout(timer);
      if (rec.state !== 'inactive') rec.stop();
    };
  });
}
const REC_LABEL = { ok: '통과', redo: '다시 해요', wait: '확인 기다려요' };

function RecView({ data, setData, au, id, q, preview }) {
  const withScript = data.qs.map((qq, i) => [qq, i]).filter(([qq]) => qq.script);
  const [qi, setQi] = useState(withScript.length ? withScript[0][1] : -1);
  const [mode, setMode] = useState('follow');
  const [run, setRun] = useState(null); // {k, phase: 'listen'|'speak', until}
  const [clips, setClips] = useState({}); // i -> Blob
  const [busy, setBusy] = useState(false);
  const stopRef = useRef(null);
  const cancel = useRef(false);
  const streamRef = useRef(null);
  const recs = data.recs || [];
  const cur = recs.find((r) => r.qno === qi && r.mode === mode);
  const stOf = (k) => (cur ? (cur.lines.find((x) => x.i === k) || {}) : {});
  const qq = data.qs[qi];
  const canShadow = qq && qq.script && qq.script.every((l) => l.t);
  useEffect(() => {
    if (!canShadow && mode === 'shadow') setMode('follow');
  }, [qi]);
  // 확인을 기다리는 녹음이 있으면 가끔 결과를 물어봐요
  const waiting = recs.some((r) => r.status === 'queued');
  useEffect(() => {
    if (!waiting || preview) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      api(`/api/student/listen/${id}/recs${q}`).then((r) => setData((d) => ({ ...d, recs: r.recs }))).catch(() => {});
    }, 12000);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(
    () => () => {
      cancel.current = true;
      if (stopRef.current) stopRef.current();
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  if (qi < 0) return html`<div class="card"><${Empty} icon="mic" title="대본이 있어야 따라읽기를 할 수 있어요">선생님이 대본을 넣으면 따라 읽을 수 있어요.</${Empty}></div>`;
  if (!window.MediaRecorder || !navigator.mediaDevices) return html`<div class="card"><${Empty} icon="mic" title="이 브라우저는 녹음을 못 해요">휴대폰 앱이나 크롬, 사파리 최신 버전에서 열어 주세요.</${Empty}></div>`;
  const need = qq.script.map((_, k) => k).filter((k) => stOf(k).st !== 'ok');
  const playLine = (l) =>
    new Promise((resolve) => {
      if (!l.t) {
        resolve();
        return;
      }
      au.playSeg(l.t[0], l.t[1], 'rec', resolve);
    });
  const start = async (only) => {
    cancel.current = false;
    let stream;
    try {
      allowLeave(20000);
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
    } catch {
      toast('마이크를 쓸 수 있게 허락해 주세요. 휴대폰 설정에서 이 앱의 마이크를 켜면 돼요.', 'err');
      return;
    }
    const todo = only !== undefined ? [only] : need;
    const got = { ...clips };
    try {
      for (const k of todo) {
        if (cancel.current) break;
        const l = qq.script[k];
        const len = l.t ? l.t[1] - l.t[0] : Math.max(2.5, l.en.split(/\s+/).length * 0.5);
        if (mode === 'follow') {
          if (l.t) {
            setRun({ k, phase: 'listen' });
            await playLine(l);
            if (cancel.current) break;
          }
          const ms = Math.round((len * 1.6 + 1.5) * 1000);
          setRun({ k, phase: 'speak', ms, at: Date.now() });
          got[k] = await recordClip(stream, ms, stopRef);
        } else {
          const ms = Math.round((len + 0.9) * 1000);
          setRun({ k, phase: 'shadow', ms, at: Date.now() });
          const p = recordClip(stream, ms, stopRef);
          playLine(l);
          got[k] = await p;
          au.pause();
        }
        setClips({ ...got });
      }
    } catch {
      toast('녹음을 하지 못했어요. 다시 해 주세요.', 'err');
    }
    stream.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRun(null);
  };
  const stopNow = () => {
    if (stopRef.current) stopRef.current();
  };
  const stopAll = () => {
    cancel.current = true;
    stopNow();
    au.pause();
  };
  const send = async () => {
    const ks = Object.keys(clips).map(Number);
    if (!ks.length) return;
    if (preview) {
      toast('미리보기에서는 녹음을 보내지 않아요');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set('q', String(qi));
      fd.set('mode', mode);
      for (const k of ks) fd.set(`c${k}`, clips[k], `c${k}.${clips[k].type.includes('mp4') ? 'm4a' : 'webm'}`);
      const r = await api(`/api/student/listen/${id}/rec${q}`, { method: 'POST', body: fd, raw: true });
      setData((d) => ({ ...d, recs: [...(d.recs || []).filter((x) => !(x.qno === qi && x.mode === mode)), r.rec] }));
      setClips({});
      toast('녹음을 보냈어요. 확인이 끝나면 여기에서 결과를 볼 수 있어요');
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const playMine = (k) => {
    const b = clips[k];
    if (!b) return;
    const a = new Audio(URL.createObjectURL(b));
    a.play().catch(() => {});
  };
  const qName = (x) => (data.test.kind === 'passage' ? `${x + 1}` : `${data.qs[x].no}번`);
  return html`<div class="card lt-rhead">
      <div class="lt-rq">${withScript.length > 1 && html`<select class="input" value=${qi} onChange=${(e) => { setQi(Number(e.target.value)); setClips({}); }} disabled=${!!run} aria-label="문항">
        ${withScript.map(([x, i]) => {
          const r = recs.filter((y) => y.qno === i);
          const ok = r.some((y) => y.status === 'ok');
          const redo = r.some((y) => y.status === 'redo');
          return html`<option value=${i}>${qName(i)}${ok ? ' (통과)' : redo ? ' (다시)' : ''}</option>`;
        })}</select>`}
        <div class="seg" role="group" aria-label="방법">
          <button class=${mode === 'follow' ? 'on' : ''} disabled=${!!run} onClick=${() => { setMode('follow'); setClips({}); }}>따라읽기</button>
          <button class=${mode === 'shadow' ? 'on' : ''} disabled=${!!run || !canShadow} onClick=${() => { setMode('shadow'); setClips({}); }}>쉐도잉</button>
        </div></div>
      <p class="faint" style="font-size:13px;margin:8px 0 0">${mode === 'follow' ? '한 줄을 듣고, 들은 대로 따라 말해요. 말할 시간이 지나면 다음 줄로 가요. ' : '이어폰을 끼고, 들리는 소리를 바로 뒤따라 같이 말해요. '}보내면 엔진이 듣고 확인해요. 잘했으면 녹음은 지워지고, 아니면 다시 하라고 알려 줘요.</p>
    </div>
    <ol class="lt-rl">${qq.script.map((l, k) => {
      const s = stOf(k);
      const mine = clips[k];
      const active = run && run.k === k;
      return html`<li class=${`${active ? 'on' : ''} ${s.st || ''}`}>
        <div class="lt-lt">${l.sp && html`<span class="lt-sp">${spName(l.sp)}</span>`}<span class="en">${l.en}</span>
          ${s.st === 'redo' && s.heard ? html`<span class="lt-heard">들린 말: ${s.heard}</span>` : s.st === 'redo' && s.why === 'check_failed' ? html`<span class="lt-heard">확인하지 못했어요. 다시 녹음해 주세요.</span>` : null}
          ${active && html`<span class="lt-phase">${run.phase === 'listen' ? '듣는 중' : run.phase === 'shadow' ? '같이 말해요' : '따라 말해요'}${run.ms ? html`<i class="lt-cd" style=${`animation-duration:${run.ms}ms`}></i>` : null}</span>`}</div>
        <div class="lt-rs">
          ${s.st && html`<span class=${`chip ${s.st === 'ok' ? 'ivy' : s.st === 'redo' ? 'rose' : 'amber'}`}>${REC_LABEL[s.st]}${s.st === 'ok' && s.score ? ` ${s.score}점` : ''}</span>`}
          ${mine && !run && html`<button class="btn ghost sm icon" onClick=${() => playMine(k)} aria-label="내 녹음 듣기"><${Icon} name="play" size="sm" /></button>`}
          ${!run && s.st !== 'wait' && html`<button class="btn ghost sm" onClick=${() => start(k)}>${mine ? '다시' : '녹음'}</button>`}
        </div>
      </li>`;
    })}</ol>
    <div class="lt-rbar">
      ${run ? html`${run.phase !== 'listen' && html`<${Btn} onClick=${stopNow}>이 줄 끝</${Btn}>`}<${Btn} kind="ghost" onClick=${stopAll}>그만하기</${Btn}>`
        : Object.keys(clips).length
          ? html`<span class="faint num" style="font-size:13px">${Object.keys(clips).length}줄 녹음했어요</span><${Btn} kind="primary" icon="send" busy=${busy} onClick=${send}>선생님께 보내기</${Btn}>`
          : need.length
            ? html`<${Btn} kind="primary" icon="mic" onClick=${() => start()}>${cur && cur.status === 'redo' ? `다시 할 ${need.length}줄 녹음하기` : `${need.length}줄 녹음 시작`}</${Btn}>`
            : html`<span class="lt-alldone"><${Icon} name="checkCircle" />이 문항은 모두 통과했어요</span>`}
    </div>`;
}
