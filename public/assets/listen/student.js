// 아이비 리스닝 학생 화면: 듣기 탭(낸 듣기, 자료실), 풀기와 바로 채점, 대본, 받아쓰기, 따라읽기와 쉐도잉 녹음
import { html, useState, useEffect, useRef, api, Icon, Btn, Empty, Skel, Modal, toast, toastErr, confirmBox, fmtDate, dueLabel } from '../ui.js';
import { useFocusGuard, FocusNote, allowLeave } from '../focusguard.js';
import { useFlags, FlagLine } from '../flag.js';
import { LEVEL, KIND_SHORT, MARKS, metaLine, fmtT, wordDiff, normText, listenPunctuation, isMc, ansText, spName, isEmoji , loadCss, sentsOf, sentKey, keyOk, pickedOf, unitKeys } from './common.js';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));  // iOS 15.3 이하 Safari 에는 randomUUID 가 없어요

loadCss();

const store = {
  get(k, d) {
    if (!k) return d;
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    if (!k) return;
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* 저장이 막힌 브라우저 */
    }
  },
  del(k) {
    if (!k) return;
    try {
      localStorage.removeItem(k);
    } catch {
      /* 그냥 둬요 */
    }
  },
};

// ------------------------------------------------------------ 음원 다루기: 전체 듣기, 문항이나 한 줄만 듣기, 빠르기
export function useAudio(src, alt, heard, refetch = null) {
  const ref = useRef(null);
  const seg = useRef(null);
  const raf = useRef(0);
  const afterMetadata = useRef(null);
  const rateRef = useRef(1); // 대체 주소·다시 받기로 음원이 바뀌어도 고른 빠르기를 그대로 (GPT #771)
  const [st, setSt] = useState({ playing: false, t: 0, dur: 0, rate: 1, segOn: null, err: false });
  // 시험으로 푸는 동안(채점 전)에는 뒤로 돌리기 없음 (형님 12/8 18:42, RULES). heard.current.far = 가장 멀리 들은 곳(초)
  const locked = () => !!(heard && heard.current && heard.current.lock);
  const far = () => (locked() ? heard.current.far || 0 : 0);
  useEffect(() => {
    if (!src) return undefined;
    const a = new Audio();
    a.preload = 'metadata';
    a.defaultPlaybackRate = rateRef.current;
    a.src = src;
    a.playbackRate = rateRef.current;
    setSt((s) => ({ ...s, t: 0, dur: 0, err: false, playing: false, segOn: null }));
    ref.current = a;
    // 주소를 바꾸면(src) 브라우저가 빠르기를 기본값으로 되돌려요. 음원 정보를 받을 때마다 고른 빠르기를 다시 넣어요
    const keepRate = () => {
      if (a.playbackRate !== rateRef.current) a.playbackRate = rateRef.current;
    };
    a.addEventListener('loadedmetadata', keepRate);
    const upd = () => setSt((s) => ({ ...s, t: a.currentTime, dur: Number.isFinite(a.duration) ? a.duration : 0, playing: !a.paused }));
    const evs = ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange', 'emptied', 'ended', 'seeked'];
    evs.forEach((e) => a.addEventListener(e, upd));
    const onMetadata = () => {
      const run = afterMetadata.current;
      afterMetadata.current = null;
      if (run) run();
    };
    a.addEventListener('loadedmetadata', onMetadata);
    // 소리가 나는 동안 지나간 초만 세요 (멈춰 있거나 자리를 옮기는 중이거나 소리를 꺼 둔 때는 빼요)
    const hear = () => {
      if (!a.paused && !a.seeking && !a.muted) heard.current?.seconds.add(Math.floor(a.currentTime));
      if (locked() && !a.seeking && a.currentTime > heard.current.far) {
        const before = Math.floor(heard.current.far);
        heard.current.far = a.currentTime;
        if (Math.floor(a.currentTime) > before && heard.current.save) heard.current.save(a.currentTime);
      }
    };
    a.addEventListener('timeupdate', hear);
    // 어떤 길로든(잠금 화면·이어폰 단추·다 들은 뒤 다시 재생) 들은 곳보다 뒤로 가면 들은 곳으로 되돌려요
    const noBack = () => {
      if (locked() && a.currentTime < far() - BACK_TOL) a.currentTime = far();
    };
    a.addEventListener('seeking', noBack);
    a.addEventListener('loadedmetadata', noBack);
    // 서울 CDN 음원이 안 열리면 한 번만 이 사이트 주소(alt)로 바꿔 받아요. 듣던 자리와 재생 중이었는지는 그대로 (cdn.js)
    const onErr = () => {
      if (!a.getAttribute('src')) return;
      if (!alt || a.dataset.alt) {
        // 두 주소가 모두 안 열리면(또는 대체 주소가 없으면) 막대에 알리고, 기다리던 구간(따라읽기)에는 실패로 끝났다고 알려요 (#765)
        const g = seg.current;
        seg.current = null;
        afterMetadata.current = null;
        cancelAnimationFrame(raf.current);
        a.muted = false;
        setSt((s) => ({ ...s, playing: false, segOn: null, err: true }));
        if (g && g.done) g.done('fail');
        return;
      }
      a.dataset.alt = '1';
      const t = a.currentTime;
      const wasPlaying = !a.paused;
      // 대기 중인 구간이 있으면 대체 음원에서도 그 구간 시작점을 써요.
      if (!afterMetadata.current) {
        afterMetadata.current = () => {
          if (t > 0) a.currentTime = t;
          if (wasPlaying) a.play().catch(() => {});
        };
      }
      setSt((s) => ({ ...s, dur: 0 }));
      a.src = alt;
      a.load();
    };
    a.addEventListener('error', onErr);
    return () => {
      endSeg();
      a.removeEventListener('loadedmetadata', onMetadata);
      a.removeEventListener('loadedmetadata', keepRate);
      a.removeEventListener('error', onErr);
      a.removeEventListener('timeupdate', hear);
      a.removeEventListener('seeking', noBack);
      a.removeEventListener('loadedmetadata', noBack);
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
    const move = () => {
      a.currentTime = t;
      if (then) then();
    };
    if (a.readyState >= 1) {
      move();
      return;
    }
    afterMetadata.current = () => {
      a.muted = false;
      move();
    };
    // 아이폰은 사용자가 누른 순간 재생을 시작해야 해요. 위치만 옮길 때는 소리를 틀지 않아요.
    if (then) {
      a.muted = true;
      a.play().catch(() => {});
    }
  };
  // 듣던 구간을 끊으면 기다리던 쪽(따라읽기)에도 끝났다고 알려요
  const endSeg = () => {
    const g = seg.current;
    seg.current = null;
    afterMetadata.current = null;
    cancelAnimationFrame(raf.current);
    if (g && g.done) g.done();
  };
  return {
    st,
    el: ref,
    locked,
    far,
    // 음원 주소만 다시 받아요 (고른 답·풀이 상태는 그대로). 서명 주소는 12시간 뒤 만료되므로 서버에서 새 주소를 받아요 (GPT #771).
    // 새 주소가 오면 위 effect 가 새 음원을 만들고, 주소가 같거나 받지 못하면 지금 주소로 처음부터 다시 받아요
    async retry() {
      const a = ref.current;
      if (!a || !src) return;
      endSeg();
      setSt((s) => ({ ...s, t: 0, dur: 0, err: false, segOn: null, playing: false }));
      let changed = false;
      if (refetch) changed = await refetch().catch(() => false);
      if (changed || ref.current !== a) return;
      delete a.dataset.alt;
      a.src = src;
      a.load();
    },
    play() {
      const a = ref.current;
      if (!a) return;
      // 시험 중에 끝까지 들었으면 처음부터 다시 틀지 않아요
      if (locked() && (a.ended || (Number.isFinite(a.duration) && far() >= a.duration - BACK_TOL))) return;
      endSeg();
      setSt((s) => ({ ...s, segOn: null }));
      a.muted = false;
      a.play().catch(() => {});
    },
    pause() {
      const a = ref.current;
      endSeg();
      if (a) {
        a.pause();
        a.muted = false;
      }
      setSt((s) => ({ ...s, segOn: null }));
    },
    seek(t) {
      at(Math.max(0, t, far()));
    },
    // 한 구간만: s초부터 e초까지 듣고 멈춰요
    playSeg(s, e, key, done) {
      const a = ref.current;
      if (!a) return;
      endSeg();
      if (st.err) {
        if (done) done('fail');
        return;
      }
      // 시험 중에는 들은 곳부터만 (이미 지나간 구간은 다시 듣지 않아요)
      const from = Math.max(0, s - 0.05, far());
      if (from >= e - 0.1) {
        if (done) done('passed');
        return;
      }
      seg.current = { e, done };
      setSt((x) => ({ ...x, segOn: key || 'seg' }));
      at(from, () => {
        a.play().catch(() => {});
        watch();
      });
    },
    setRate(r) {
      const a = ref.current;
      rateRef.current = r;
      if (a) {
        a.defaultPlaybackRate = r;
        a.playbackRate = r;
      }
      setSt((s) => ({ ...s, rate: r }));
    },
  };
}

function AudioBar({ au, title, seekable = true }) {
  const { st } = au;
  const lock = au.locked();
  const duration = Number.isFinite(st.dur) && st.dur > 0 ? st.dur : 0;
  const position = Math.max(0, Math.min(duration, st.t || 0));
  const pct = duration ? position / duration * 100 : 0;
  const time = fmtT(position);
  const total = fmtT(duration);
  const rates = [0.8, 1, 1.2];
  if (st.err) return html`<div class="lt-audio" role="group" aria-label="음원">
    <div class="lt-tl" role="alert"><div class="lt-tt"><span class="ellipsis">${title || '듣기'}</span></div>
      <div style="font-size:13.5px;color:var(--rose,#b42318);margin-top:4px">음원을 받지 못했어요. 인터넷 연결을 확인하고 다시 받아 주세요. 고른 답은 그대로 남아 있어요.</div></div>
    <button class="btn secondary sm" onClick=${() => au.retry()}><${Icon} name="refresh" size="sm" />다시 받기</button>
  </div>`;
  const heardAll = lock && !st.playing && duration > 0 && au.far() >= duration - BACK_TOL;
  return html`<div class="lt-audio" role="group" aria-label="음원">
    <button class="lt-play" disabled=${heardAll} onClick=${() => (st.playing ? au.pause() : au.play())} aria-label=${heardAll ? '끝까지 들었어요' : st.playing ? '멈추기' : '듣기'}><${Icon} name=${heardAll ? 'checkCircle' : st.playing ? 'pause' : 'play'} size="lg" /></button>
    <div class="lt-tl">
      <div class="lt-tt"><span class="ellipsis">${title || '듣기'}</span><span class="num">${time} / ${total}</span></div>
      ${seekable && !lock && duration ? html`<input type="range" class="lt-seek" min="0" max=${duration} step="any" value=${position}
        aria-label="음원 재생 위치" aria-valuetext=${`${time}, 전체 ${total}`} style=${`--seek-progress:${pct}%`}
        onInput=${(e) => au.seek(e.currentTarget.valueAsNumber)} />`
        : html`<div class="lt-bar" aria-hidden="true"><i style=${`width:${pct}%`}></i></div>`}
    </div>
    <button class="lt-rate num" onClick=${() => au.setRate(rates[(rates.indexOf(st.rate) + 1) % rates.length])} aria-label="빠르기">${st.rate}×</button>
  </div>`;
}

// 시험 중 뒤로 돌리기 막기에서 봐주는 틈(초): 구간 시작 0.05초 당김, 음원 바꿀 때 위치 오차
const BACK_TOL = 0.6;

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
  if (me && me.tries && test.dict && me.first < me.total && !dictHwOk(me.dict && me.dict.wdone, me.dict ? me.dict.wtotal : null, (me.dict && me.dict.wpass) || DICT_PASS)) {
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
    return html`<li class="lt-li"><button type="button" class="lt-li-action" onClick=${() => nav(`/listen/${t.id}`)}>
      <span class="lt-ic"><${Icon} name=${t.kind === 'passage' ? 'bookOpen' : 'headphones'} /></span>
      <span class="lt-tx"><b>${t.title}</b><small>${metaLine(t)}${d && d.text && !(t.me && t.me.tries) ? `, ${d.text}` : ''}</small></span>
      ${t.me && t.me.recs && t.me.recs.redo ? html`<span class="chip rose">다시 녹음</span>` : statusChip(t.me, t)}
    </button></li>`;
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
export function ListenTest({ id, q, nav, uid, preview }) {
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
  const keepsDraft = !preview && Number.isSafeInteger(uid) && uid > 0;
  const draftK = (d) => keepsDraft ? `ivy-listen-u${uid}-${id}-${d.test.updated_at}` : null;
  const submitting = useRef(false);
  const [pending, setPending] = useState(null);
  const receiptKey = (d) => keepsDraft ? `${draftK(d)}-rid` : null;
  const readReceipt = (d, draft) => {
    const key = receiptKey(d);
    if (!key) return null;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      if (raw.startsWith('{')) {
        const saved = JSON.parse(raw);
        return typeof saved.rid === 'string' && Array.isArray(saved.answers) ? saved : null;
      }
      // 이전 화면은 번호만 기억했어요. 그때의 초안으로 결과를 이어 받아요.
      return {
        rid: raw, answers: draft || Array(d.qs.length).fill(null), updated_at: d.test.updated_at,
        heard: Number(store.get(heardK(d), 0)) || 0, dur: 0,
      };
    } catch { return null; }
  };
  const rememberReceipt = (d, body) => {
    setPending(body);
    setAns(body.answers);
    const key = receiptKey(d);
    try { if (key) sessionStorage.setItem(key, JSON.stringify(body)); } catch { /* 같은 화면에서는 낸 답을 계속 기억해요. */ }
  };
  const clearReceipt = (d) => {
    setPending(null);
    const key = receiptKey(d);
    try { if (key) sessionStorage.removeItem(key); } catch { /* 저장소를 열지 못해도 풀이를 이어가요. */ }
  };
  // 기기에는 이전처럼 들은 초의 합계만 저장해요. 재생 위치는 이번 풀이 동안만 기억해요.
  const heardK = (d) => keepsDraft ? `${draftK(d)}-h` : null;
  // 시험 중 가장 멀리 들은 곳(초). 새로 고쳐도 그 자리부터 이어 들어요(뒤로 돌리기 막기, 12/8)
  const farK = (d) => keepsDraft ? `${draftK(d)}-far` : null;
  const heard = useRef(null); // 채점을 마치면 비워서 결과 화면의 복습 재생은 세지 않아요.
  const startHearing = (d, previous = 0, farAt = 0) => {
    heard.current = { previous, seconds: new Set(), lock: true, far: farAt, save: (t) => store.set(farK(d), Math.floor(t)) };
  };
  const heardNow = () => heard.current.previous + heard.current.seconds.size;
  const load = () =>
    api(`/api/student/listen/${id}${q}`)
      .then((d) => {
        setData(d);
        setErr(null);
        const quiz = d.test.quiz;
        const draft = store.get(draftK(d), null);
        const receipt = quiz ? readReceipt(d, draft) : null;
        setPending(receipt);
        heard.current = null;
        if (!quiz) {
          setPhase('review');
          setTab('script');
        } else if (d.attempts.length && !draft && !receipt) {
          setPhase('review');
          // 숙달 숙제에서 다시 푸는 중(locked)이면 가장 최근에 낸 채점을 보여요 (틀린 문항 다시 풀기가 그 채점을 따라요)
          setLast(d.locked ? d.attempts[d.attempts.length - 1] : d.attempts[0]);
        } else {
          startHearing(d, Number(store.get(heardK(d), 0)) || 0, Math.max(0, Number(store.get(farK(d), 0)) || 0));
          setPhase('solve');
        }
        setAns(receipt?.answers || draft || Array(d.qs.length).fill(null));
      })
      .catch(setErr);
  useEffect(() => {
    load();
  }, [id]);
  // 다시 받기: 학생용 듣기 API에서 음원 주소만 새로 받아 바꿔요. 고른 답·단계·대본은 그대로예요. 주소가 바뀌었으면 true
  const refetchAudio = () =>
    api(`/api/student/listen/${id}${q}`).then((d) => {
      const f = (d && d.files) || {};
      const cur = (data && data.files) || {};
      if (!f.audio || (f.audio === cur.audio && (f.audio_alt || null) === (cur.audio_alt || null))) return false;
      setData((x) => (x ? { ...x, files: { ...x.files, audio: f.audio, audio_alt: f.audio_alt || null } } : x));
      return true;
    });
  const au = useAudio(data && data.files.audio, data && data.files.audio_alt, heard, refetchAudio);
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
    on: !!(data && data.focus && phase === 'solve' && data.test.quiz && !pending),
    area: 'listen',
    ref: `${id}:${tryNo}`,
    label: '이 듣기',
    onLeave: () => au.pause(),
    getUndo: () => ({ answered: ans.filter((a) => a !== null && a !== '').length }),
    onReset: () => {
      au.pause();
      // 처음부터 다시 푸는 벌칙이라 음원도 처음부터 (새 시험)
      if (heard.current) heard.current.far = 0;
      store.del(farK(data));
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
  const set = (i, v) => {
    if (pending || busy) return;
    const next = ans.slice();
    next[i] = v;
    setAns(next);
    store.set(draftK(data), next);
    store.set(heardK(data), heardNow());
  };
  // 숙달 숙제에서 정답이 아직 가려져 있으면(locked) 맞힌 문항은 그대로 두고 틀린 문항만 다시 풀어요 (11/11)
  const lastA = data.attempts[data.attempts.length - 1];
  const keep = !pending && data.locked && lastA ? new Set(qs.map((_, i) => i).filter((i) => lastA.results[i] === 1)) : null;
  const mine = () => (keep ? ans.map((v, i) => (keep.has(i) ? lastA.answers[i] : v)) : ans);
  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      let body = pending;
      if (!body) {
        const answers = mine();
        const left = qs.filter((qq, i) => qq.kind !== 'none' && (answers[i] === null || answers[i] === '')).length;
        const okGo = await confirmBox(
          left
            ? { title: `아직 안 고른 문항이 ${left}개 있어요`, body: '빈 문항은 틀린 것으로 채점돼요. 그래도 낼까요?', ok: '내고 채점하기' }
            : { title: '답을 내고 채점할까요?', body: data.test.master ? `바로 채점해요. 선생님 기준 ${data.test.master}점을 넘으면 정답과 대본이 열려요.` : '바로 점수와 정답, 대본을 볼 수 있어요.', ok: '내고 채점하기' },
        );
        if (!okGo) return;
        // 들은 시간과 낸 답을 한 번만 담아요. 응답을 못 받으면 이 답의 결과를 이어 받아요.
        body = { answers, updated_at: data.test.updated_at, heard: heardNow(), dur: au.st.dur || 0, rid: preview ? undefined : uuid() };
        if (!preview) rememberReceipt(data, body);
      }
      setBusy(true);
      const r = await api(`/api/student/listen/${id}/submit${q}`, { method: 'POST', body });
      if (!r?.attempt || !Array.isArray(r.qs)) throw new Error('결과를 받지 못했어요. 제출 결과를 다시 확인해 주세요.');
      clearReceipt(data);
      store.del(draftK(data));
      store.del(heardK(data));
      store.del(farK(data));
      heard.current = null;
      au.pause();
      setData((current) => ({ ...current, qs: r.qs, reveal: r.reveal !== false, locked: !!r.locked, stuck: !!r.stuck, ...(r.dict_hw ? { dict_hw: r.dict_hw } : {}), attempts: r.preview || current.attempts.some((a) => a.id === r.attempt.id) ? current.attempts : [...current.attempts, r.attempt] }));
      setLast(r.attempt);
      setPhase('review');
      setTab('grade');
      if (r.preview) toast('미리보기라서 점수는 남지 않아요');
      scrollTop();
    } catch (e) {
      if (e?.code === 'changed') {
        clearReceipt(data);
        load();
      } else if (e?.code === 'bad_rid') clearReceipt(data);
      toastErr(e);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const again = () => {
    clearReceipt(data);
    const blank = keep ? qs.map((_, i) => (keep.has(i) ? lastA.answers[i] : null)) : Array(qs.length).fill(null);
    setAns(blank);
    store.set(draftK(data), blank);
    store.del(farK(data));
    startHearing(data);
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
        ${!pending && html`<div class="notice" role="note" style="margin:0 0 12px;font-size:13.5px"><${Icon} name="headphones" /><div>시험이라 음원을 뒤로 돌릴 수 없어요. 지나간 곳은 다시 듣지 못하니 잘 들어요. 다시 듣기는 채점 뒤에 할 수 있어요.</div></div>`}
        ${pending && html`<div class="notice amber" role="status" style="margin:0 0 12px"><${Icon} name="info" /><div>${busy ? '낸 답의 결과를 확인하고 있어요.' : '낸 답을 그대로 두었어요. 아래에서 제출 결과를 다시 확인해 주세요.'}</div></div>`}
        ${!pending && data.attempts.length > 0 && html`<div class="resume" style="margin-top:0;margin-bottom:12px"><${Icon} name="rotate" /><span>${keep
          ? `맞힌 ${keep.size}문항은 그대로 두고, 틀린 ${qs.length - keep.size}문항만 다시 풀어요. 음원은 처음부터 다시 들을 수 있고, '이 문항 듣기'로 그 문항까지 넘어갈 수 있어요.`
          : `다시 푸는 중이에요. 처음 낸 점수(${data.attempts[0].score}/${data.attempts[0].total})는 그대로 있어요.`}</span></div>`}
        ${pages.length > 0 && html`<button class="lt-paper-t" onClick=${() => setShowPaper(!showPaper)} aria-expanded=${showPaper}><${Icon} name="fileText" />문제지 ${showPaper ? '접기' : '보기'}<${Icon} name=${showPaper ? 'chevronUp' : 'chevronDown'} size="sm" /></button>
          ${showPaper && html`<div class="lt-paper">${pages.map((p, i) => html`<img src=${p} alt=${`문제지 ${i + 1}쪽`} loading="lazy" />`)}</div>`}`}
        ${qs.some((qq) => qq.ask || qq.choices || qq.pic) && html`<button class="lt-paper-t" onClick=${() => setBare(!bare)} aria-pressed=${bare}><${Icon} name=${bare ? 'eye' : 'headphones'} />${bare ? '문제 글 보이기' : '문제 글 가리고 음원만으로 풀기'}</button>`}
        ${qs.map((qq, i) => (keep && keep.has(i) ? null : html`<${QCard} key=${qq.no} q=${qq} i=${i} v=${ans[i]} onPick=${(v) => set(i, v)} au=${au} files=${data.files} bare=${bare} answerLocked=${!!pending || busy} />`))}
      </div>
      <div class="qz-bar"><span class="qz-left num">${keep ? `${ans.filter((a, i) => !keep.has(i) && a !== null && a !== '').length}/${qs.length - keep.size}` : `${ans.filter((a) => a !== null && a !== '').length}/${qs.length}`} 골랐어요</span><${Btn} kind="primary" busy=${busy} onClick=${submit}>${pending ? '제출 결과 다시 확인' : '내고 채점하기'}</${Btn}></div>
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
function QCard({ q, i, v, onPick, au, files, result, showAns, bare, hide, flag, answerLocked }) {
  const done = result !== undefined;
  const ok = result === 1;
  const segKey = `q${i}`;
  const playing = au.st.segOn === segKey;
  // 시험 중(채점 전)에는 이미 지나간 문항을 다시 듣지 않아요. 듣던 문항은 들은 곳부터 이어 들어요
  const passed = !!(q.seg && au.locked() && au.far() >= q.seg[1] - BACK_TOL);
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
      ${q.seg && html`<button class=${`btn ghost sm ${playing ? 'on' : ''}`} disabled=${passed && !playing} onClick=${replay}><${Icon} name=${playing ? 'pause' : 'volume'} size="sm" />${playing ? '멈추기' : passed ? '지나간 문항' : '이 문항 듣기'}</button>`}</div>
    ${q.ask && !(bare && !done) && html`<p class="qs">${q.ask}</p>`}
    ${q.pic && !(bare && !done) && html`<div class="lt-pic">${pic(q.pic)}</div>`}
    ${!q.pic && q.page && q.box && files && files.pages && files.pages[q.page - 1] && !(bare && !done) && html`<${CropPic} src=${files.pages[q.page - 1]} box=${q.box} />`}
    ${isMc(q)
      ? (q.choices || q.pics) && !(bare && !done)
        ? html`<div class=${`qo ${q.pics ? 'lt-pics' : ''}`}>${Array.from({ length: n }, (_, k) => k + 1).map((k) => html`<button aria-pressed=${v === k} class=${optCls(k)} disabled=${done || answerLocked} onClick=${() => onPick(v === k ? null : k)}>
            <span class="c">${MARKS[k - 1]}</span>${q.pics ? pic(q.pics[k - 1]) : html`<span class=${/[A-Za-z]{3}/.test(q.choices[k - 1]) && !/[가-힣]/.test(q.choices[k - 1]) ? 'en' : ''}>${q.choices[k - 1]}</span>`}</button>`)}</div>`
        : html`<div class="lt-marks" role="group" aria-label=${`${q.no}번 답`}>${[1, 2, 3, 4, 5].map((k) => html`<button aria-pressed=${v === k} class=${optCls(k)} disabled=${done || answerLocked} onClick=${() => onPick(v === k ? null : k)}>${MARKS[k - 1]}</button>`)}</div>`
      : q.kind === 'sa'
        ? html`<div class="qsa"><input value=${v || ''} disabled=${done || answerLocked} placeholder="들은 말을 영어로 써요" onInput=${(e) => onPick(e.target.value)} autocomplete="off" autocapitalize="off" spellcheck=${false} /></div>`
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
        ? html`<div class="notice" style="margin-top:10px;font-size:13.5px"><${Icon} name="checkCircle" /><div>틀린 문항 받아쓰기까지 끝냈어요 (${hwLabel(data.dict_hw)}).</div></div>`
        : html`<div class="notice amber" style="margin-top:10px;font-size:13.5px"><${Icon} name="headphones" /><div>아직 숙제가 남았어요. ${data.dict_hw.pass === 1 ? '틀린 문항의 정답 근거 문장을 한 문장씩 다시 듣고 받아써야 끝나요' : '틀린 문항을 다시 듣고 받아쓰기를 해야 끝나요'} (지금 ${hwLabel(data.dict_hw)}, ${hwLeft(data.dict_hw)})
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
  const original = String(en || '').match(/\S+/g) || [];
  const marked = listenPunctuation(en).match(/\S+/g) || [];
  const ws = marked.map((w, i) => {
    const [, pre, core] = /^([^A-Za-z0-9']*)(.*?)([^A-Za-z0-9']*)$/.exec(w);
    const end = pre.length + core.length;
    return { pre: original[i].slice(0, pre.length), core: original[i].slice(pre.length, end), post: original[i].slice(end), blank: false };
  });
  const good = (w) => /^[A-Za-z][A-Za-z'’‘`-]*$/.test(w.core) && w.core.length >= 3 && !CZ_STOP.has(normText(w.core));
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

// 받아쓰기 숙제 (#843, 원장님 12/4): 틀린 문항마다 정답 근거 문장(없으면 학생이 고른 문장)을 문장 하나씩 듣고 받아써요.
// 문장으로 나뉜 줄(엔진이 s 를 넣은 줄)은 문장마다 듣기·쓰기·확인, 아직 안 나뉜 줄은 지금처럼 한 줄씩이에요
const unitDone = (u, picks, ok) => u.m !== 'line' && unitKeys(u, picks).length === u.need && unitKeys(u, picks).every(ok);
export const hwLabel = (h) => (h.pass === 1 ? `${h.done}/${h.total}` : `${h.done}/${h.total}줄`);
const hwLeft = (h) => (h.pass === 1 ? '모두 맞히면 끝나요.' : `${Math.ceil(h.total * (h.pass || DICT_PASS))}줄 이상 맞히면 끝나요.`);

function DictView({ data, setData, au, id, q, preview }) {
  const [typed, setTyped] = useState({});
  const [busyK, setBusyK] = useState('');
  const [waitingK, setWaitingK] = useState('');
  const saving = useRef(false);
  const plays = useRef({}); // 확인하기 전까지 그 줄·문장을 다시 들은 횟수 (보고서 '다시 듣기 몇 번')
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
  // 숙제 (서버가 처음 낸 답안으로 정해 둔 것). units 가 없으면(예전 숙제, 정답을 가리는 동안) 줄 숙제로 보여요
  const hw = data.dict_hw;
  const units = (hw && hw.units) || [];
  const picks = (hw && hw.picks) || {};
  // 대본을 고친 뒤에도 이미 낸 숙제의 줄과 공용 대본 연결을 이어서 써요
  const snap = (hw && hw.snap) || {};
  const scripts = data.qs.map((qq) => [...(qq.script || [])]);
  for (const key of Object.keys(snap)) {
    const [qi, k] = key.split('-').map(Number);
    const lines = scripts[qi];
    if (lines && !lines[k]) lines[k] = snap[key];
  }
  const frozenOwners = new Map(units.map((u) => [u.q, Number((u.keys || u.cand)[0].split('-')[0])]));
  const ownerOf = (i) => {
    if (frozenOwners.has(i)) return frozenOwners.get(i);
    const qq = data.qs[i];
    if (qq.script) return i;
    const o = qq.from ? data.qs.findIndex((x) => x.no === qq.from) : -1;
    return o >= 0 && data.qs[o].script ? o : -1;
  };
  // 문제를 풀어서 틀린 문항 (처음 낸 답안 기준): 그 문항의 대본만 골라서 할 수 있어요
  const first = data.attempts && data.attempts[0];
  const wrongIdx = first ? data.qs.map((_, i) => i).filter((i) => first.results[i] !== 1 && ownerOf(i) >= 0) : [];
  const wrongQ = [...new Set(wrongIdx.map(ownerOf))];
  const okK = (k) => keyOk(dict.lines, k, data.qs, snap);
  const must = new Set(); // 숙제인 문장 (근거 문장, 고른 문장)
  for (const u of units) if (u.m !== 'line') for (const k of unitKeys(u, picks)) must.add(k);
  const linePool = new Set(units.filter((u) => u.m === 'line').flatMap((u) => u.keys)); // 줄째로 하는 숙제 줄
  // 화면에 그릴 줄: 숙제로 찍어 둔 줄이면 그 모습, 아니면 지금 대본
  // 예전 숙제(배포 전에 센 줄 숙제, units 없음)는 틀린 문항 줄을 줄째로 해야 끝나요 (GPT #847)
  const legacyLines = !!(hw && hw.total > 0 && !hw.units);
  const viewOf = (qi, k, l) => {
    const sn = snap[`${qi}-${k}`];
    if (sn) return { en: sn.en, t: sn.t, ss: linePool.has(`${qi}-${k}`) ? null : sn.s || null };
    return { en: l.en, t: l.t, ss: legacyLines && wrongQ.includes(qi) ? null : sentsOf(l) };
  };
  const lineDone = (qi, k, l) => {
    const v = viewOf(qi, k, l);
    return okK(`${qi}-${k}`) || (!!v.ss && v.ss.length > 0 && v.ss.every((x, j) => okK(sentKey(qi, k, j))));
  };
  const doneByQ = scripts.map((lines, qi) => lines.filter((l, k) => lineDone(qi, k, l)).length);
  const total = scripts.reduce((sum, lines) => sum + lines.length, 0);
  const done = doneByQ.reduce((sum, n) => sum + n, 0);
  const save = async (key, line, t, extra = {}) => {
    const p = plays.current[key] || 0;
    if (preview) {
      const ok = normText(t) === normText(line.en);
      setData((current) => ({ ...current, dict: { ...current.dict, lines: { ...current.dict?.lines, [key]: { t, ok, ...extra } } } }));
      return ok;
    }
    saving.current = true;
    setBusyK(key);
    try {
      const r = await api(`/api/student/listen/${id}/dict${q}`, { method: 'PUT', body: { lines: { [key]: { t, ...extra, ...(p ? { p } : {}) } } } });
      plays.current[key] = 0;
      setData((current) => ({ ...current, dict: { lines: { ...current.dict?.lines, ...r.lines }, done: r.done, total: r.total }, ...(current.dict_hw && r.dict_hw ? { dict_hw: r.dict_hw } : {}) }));
      return !!r.lines[key]?.ok;
    } catch (e) {
      toastErr(e);
      return false;
    } finally {
      saving.current = false;
      setBusyK('');
    }
  };
  // 숙제로 받아쓸 문장 고르기 (근거 문장이 아직 없는 시험)
  const pick = async (u, key, on) => {
    const cur = pickedOf(u, picks);
    const next = on ? [...cur, key].slice(0, u.need) : cur.filter((k) => k !== key);
    if (preview) {
      setData((current) => ({ ...current, dict_hw: { ...current.dict_hw, picks: { ...picks, [u.q]: next } } }));
      return;
    }
    setBusyK(`p${key}`);
    try {
      const r = await api(`/api/student/listen/${id}/dict${q}`, { method: 'PUT', body: { lines: {}, picks: { [u.q]: next } } });
      if (r.dict_hw) setData((current) => ({ ...current, dict_hw: r.dict_hw }));
    } catch (e) {
      toastErr(e);
    } finally {
      setBusyK('');
    }
  };
  const focusNext = (key) => {
    const row = document.querySelector(`[data-dk="${key}"]`);
    const active = document.activeElement;
    if (!row || (active !== document.body && !row.contains(active))) return;
    const all = [...document.querySelectorAll('[data-dk]')];
    for (const next of all.slice(all.indexOf(row) + 1)) {
      const input = next.querySelector('input');
      if (input) {
        input.focus();
        return;
      }
    }
  };
  const canCheck = (key) => {
    if (saving.current) {
      setWaitingK(key);
      return false;
    }
    setWaitingK('');
    return true;
  };
  const check = async (key, line) => {
    const t = (typed[key] ?? (dict.lines[key] || {}).t ?? '').trim();
    if (!t || !canCheck(key)) return;
    if (await save(key, line, t)) focusNext(key);
  };
  // 빈칸 채우기: 빈칸에 친 낱말을 줄에 끼워 넣어 서버에 보내요 (서버는 줄 전체가 맞는지 봐요)
  const checkCz = async (key, line, ws) => {
    const mine = cz[key] || {};
    if (!ws.some((w, i) => w.blank && String(mine[i] || '').trim()) || !canCheck(key)) return;
    const bad = ws.map((w, i) => i).filter((i) => ws[i].blank && normText(mine[i] || '') !== normText(ws[i].core));
    setCzBad({ ...czBad, [key]: bad });
    const t = ws.map((w, i) => (w.blank ? `${w.pre}${String(mine[i] || '').trim() || '?'}${w.post}` : `${w.pre}${w.core}${w.post}`)).join(' ');
    if (await save(key, line, t, { c: 1 })) focusNext(key);
  };
  const play = (key, tt) => {
    if (au.st.segOn === `d${key}`) return au.pause();
    plays.current[key] = (plays.current[key] || 0) + 1;
    return au.playSeg(tt[0], tt[1], `d${key}`);
  };
  // 한 칸(줄 또는 문장): 듣기 ▶ → 쓰기 → 확인 → 틀린 곳 보고 다시 듣기
  const row = (key, text, tt, segQ, qi, tag, sp) => {
    // 맞은 기록이라도 글이 바뀐 자리면(예전 문장 경계) 다시 해야 해요
    const rec = dict.lines[key];
    const got = okK(key) ? { ...(rec || {}), ok: true } : rec && rec.ok ? { ...rec, ok: false } : rec;
    const on = au.st.segOn === `d${key}`;
    const line = { en: text };
    const val = typed[key] ?? (got && !got.c ? got.t : '');
    const diff = mode === 'full' && got && !got.ok && got.t && !got.c ? wordDiff(got.t, text) : null;
    const ws = mode === 'cz' && !(got && got.ok) ? clozeLine(text, `${id}-${key}`) : null;
    const bad = czBad[key] || [];
    const blanks = ws ? ws.map((w, i) => i).filter((i) => ws[i].blank) : [];
    return html`<li class=${`${got && got.ok ? 'ok' : ''} ${must.has(key) ? 'must' : ''}`} data-dk=${key}>
      ${tag}
      <div class=${`lt-drow ${ws ? 'cz' : ''}`}>
        ${tt ? html`<button class="lt-lp" onClick=${() => play(key, tt)} aria-label="이 문장 듣기"><${Icon} name=${on ? 'pause' : 'play'} size="sm" /></button>`
          : segQ && segQ.seg ? html`<button class="lt-lp" onClick=${() => au.playSeg(segQ.seg[0], segQ.seg[1], `q${qi}`)} aria-label="문항 듣기"><${Icon} name="volume" size="sm" /></button>` : html`<span class="lt-lp none"></span>`}
        ${sp && html`<span class="lt-sp">${spName(sp)}</span>`}
        ${got && got.ok ? html`<span class="lt-dok en">${text}</span><${Icon} name="checkCircle" cls="lt-okic" />`
          : ws ? html`<span class="lt-cz en">${ws.map((w, i) => (w.blank
              ? html`${w.pre}<input class=${`lt-czin ${bad.includes(i) ? 'bad' : ''}`} style=${`width:${Math.max(3, w.core.length) + 2}ch`} value=${(cz[key] || {})[i] || ''} aria-label="빈칸" autocomplete="off" autocapitalize="off" spellcheck=${false}
                  onInput=${(e) => { setCz({ ...cz, [key]: { ...(cz[key] || {}), [i]: e.target.value } }); if (bad.includes(i)) setCzBad({ ...czBad, [key]: bad.filter((x) => x !== i) }); }}
                  onKeyDown=${(e) => {
                    if (e.key !== 'Enter') return;
                    const nextIn = e.target.closest('.lt-cz').querySelectorAll('input')[blanks.indexOf(i) + 1];
                    if (nextIn) nextIn.focus();
                    else checkCz(key, line, ws);
                  }} />${w.post} `
              : html`${w.pre}${w.core}${w.post} `))}</span>
            <${Btn} size="sm" busy=${busyK === key} disabled=${!!busyK} onClick=${() => checkCz(key, line, ws)}>확인</${Btn}>`
          : html`<input class="lt-din" value=${val} placeholder="들은 대로 치고 Enter" autocomplete="off" autocapitalize="off" spellcheck=${false}
              onInput=${(e) => setTyped({ ...typed, [key]: e.target.value })} onKeyDown=${(e) => e.key === 'Enter' && check(key, line)} />
            <${Btn} size="sm" busy=${busyK === key} disabled=${!!busyK} onClick=${() => check(key, line)}>확인</${Btn}>`}
      </div>
      <div role="status">${waitingK === key ? html`<p class="faint" style="margin:6px 0 0;font-size:13px">${busyK ? '다른 줄을 저장하고 있어요. 잠시 뒤 다시 Enter를 눌러 주세요.' : '이제 Enter로 이 줄을 확인할 수 있어요.'}</p>` : null}</div>
      ${ws && bad.length > 0 ? html`<div class="lt-diff"><span class="x">빨간 빈칸을 다시 들어 봐요.</span>
        ${hint[key] ? html` <span class="o">${bad.map((i) => ws[i].core).join(', ')}</span>` : null}
        <button class="btn link sm" onClick=${() => setHint({ ...hint, [key]: !hint[key] })}>${hint[key] ? '가리기' : '정답 보기'}</button></div>` : null}
      ${diff && html`<div class="lt-diff">${diff.map((x) => html`<span class=${x.ok ? 'o' : 'x'}>${x.ok ? x.w : hint[key] ? x.w : '_'.repeat(Math.min(10, Math.max(2, x.w.replace(/[^A-Za-z']/g, '').length)))}</span> `)}
        <button class="btn link sm" onClick=${() => setHint({ ...hint, [key]: !hint[key] })}>${hint[key] ? '가리기' : '틀린 곳 보기'}</button></div>`}
    </li>`;
  };
  // 문장 옆 표시: 문항마다 따로(16·17번이 대본을 같이 쓰면 같은 문장에 둘 다). 근거 문장은 'N번 숙제', 고를 수 있으면 'N번 숙제로 고르기'·'빼기'
  const tagOf = (key) => {
    const tags = [];
    for (const u of units) {
      const no = data.qs[u.q].no;
      if (u.m === 'k' && u.keys.includes(key)) tags.push(html`<span>${no}번 숙제</span>`);
      if (u.m !== 'pick' || !u.cand.includes(key)) continue;
      const mine = pickedOf(u, picks);
      if (mine.includes(key)) tags.push(html`<span>${no}번 숙제${okK(key) ? null : html` <button class="btn link" disabled=${!!busyK} onClick=${() => pick(u, key, false)}>빼기</button>`}</span>`);
      else if (mine.length < u.need) tags.push(html`<button class="btn link" disabled=${!!busyK} onClick=${() => pick(u, key, true)}>${no}번 숙제로 고르기</button>`);
    }
    return tags.length ? html`<span class=${`lt-must ${must.has(key) ? '' : 'lt-must-pick'}`}>${tags.map((x, i) => html`${i ? ' · ' : ''}${x}`)}</span>` : null;
  };
  // 숙제를 다 한 문항: 정답·내 답·근거 해석을 보여 줘 왜 틀렸는지 확인해요 (정답을 가리는 동안은 서버가 units 를 안 보내요)
  const after = (u) => {
    const qq = data.qs[u.q];
    const o = ownerOf(u.q);
    const keys = unitKeys(u, picks);
    const lis = [...new Set(keys.map((k) => +k.split('-')[1]))];
    const mine = first ? first.answers[u.q] : null;
    return html`<div class="lt-after"><b>${qq.no}번</b> 숙제 끝.
      ${qq.ans !== undefined ? html` 정답 <b>${ansText(qq)}</b>` : null}${mine !== null && mine !== undefined && mine !== '' ? html`, 처음 고른 답 ${isMc(qq) ? MARKS[mine - 1] || mine : mine}` : html`, 처음에 안 골랐어요`}
      ${u.m === 'k' && o >= 0 ? lis.map((li) => {
        const l = data.qs[o].script?.[li];
        const sn = snap[`${o}-${li}`];
        return l && l.ko && (!sn || sn.en === l.en) ? html`<div class="ko">근거: ${l.ko}</div>` : null;
      }) : null}</div>`;
  };
  const scriptQs = scripts.map((_, qi) => qi).filter((qi) => scripts[qi].length);
  const shownQ = onlyWrong ? scriptQs.filter((qi) => wrongQ.includes(qi)) : scriptQs;
  const hwOk = hw && dictHwOk(hw.done, hw.total, hw.pass);
  return html`<div class="card lt-dhead"><div><div class="faint" style="font-size:13px;font-weight:650">받아쓰기</div><div class="qz-mid num">${done}<small>/ ${total}줄</small></div></div>
      <div class="lt-dopt"><div class="seg" role="group" aria-label="받아쓰기 방법">
          <button type="button" class=${mode === 'cz' ? 'on' : ''} aria-pressed=${mode === 'cz'} onClick=${() => setMode('cz')}>빈칸 채우기</button>
          <button type="button" class=${mode === 'full' ? 'on' : ''} aria-pressed=${mode === 'full'} onClick=${() => setMode('full')}>전체 받아쓰기</button></div>
        <p class="faint" style="font-size:13px;margin:0">${mode === 'cz' ? '▶ 를 눌러 한 문장을 듣고 빈칸에 들은 낱말을 쳐요.' : '▶ 를 눌러 한 문장을 듣고 들은 대로 쳐요.'} 틀리면 틀린 곳을 보고 다시 들어요. 대소문자와 문장부호는 보지 않아요.</p>
        ${wrongQ.length > 0 && wrongQ.length < scriptQs.length ? html`<label class="qz-only" style="margin:0"><input type="checkbox" checked=${onlyWrong} onChange=${(e) => setOnlyWrong(e.target.checked)} />틀린 문항만 (${wrongIdx.length}개)</label>` : null}
        ${hw && hw.total > 0 ? html`<div class=${`notice ${hwOk ? '' : 'amber'}`} style="font-size:13.5px;margin:0"><${Icon} name=${hwOk ? 'checkCircle' : 'headphones'} /><div>${hwOk
          ? `숙제 끝. 틀린 문항 받아쓰기를 다 했어요 (${hwLabel(hw)}).`
          : `숙제: 틀린 문항 받아쓰기 ${hwLabel(hw)}. ${hwLeft(hw)}`}
          ${units.some((u) => u.m !== 'line') ? html`<ul class="lt-hwu">${units.filter((u) => u.m !== 'line').map((u) => {
            const ks = unitKeys(u, picks);
            const n = ks.filter(okK).length;
            return html`<li>${data.qs[u.q].no}번: ${u.m === 'k' ? `정답 근거 문장 ${u.need}개` : ks.length < u.need ? `받아쓸 문장 ${u.need}개를 골라요 (${ks.length}개 골랐어요)` : `고른 문장 ${u.need}개`} — ${n}/${u.need}</li>`;
          })}${(() => {
            // 아직 문장으로 안 나뉜 문항: 예전처럼 대본 줄의 80%
            const ls = units.filter((u) => u.m === 'line');
            if (!ls.length) return null;
            const keys = [...new Set(ls.flatMap((u) => u.keys))];
            const need = Math.ceil(keys.length * DICT_PASS - 1e-9);
            return html`<li>${ls.map((u) => data.qs[u.q].no).join('·')}번: 대본 ${keys.length}줄 가운데 ${need}줄 — ${Math.min(need, keys.filter(okK).length)}/${need}</li>`;
          })()}</ul>` : null}</div></div>` : null}</div></div>
    ${shownQ.map((qi) => {
      const qq = data.qs[qi];
      const sharers = data.qs.map((x, i) => i).filter((i) => i !== qi && ownerOf(i) === qi).map((i) => data.qs[i].no);
      const myUnits = units.filter((u) => u.m !== 'line' && ownerOf(u.q) === qi);
      return html`<div class="qi lt-dq"><div class="qi-h"><span class="qn num">${data.test.kind === 'passage' ? qi + 1 : [qq.no, ...sharers].join('·')}</span>
      <span class="faint" style="font-size:12.5px">${doneByQ[qi]}/${scripts[qi].length}</span></div>
      <ol class="lt-dl">${scripts[qi].map((l, k) => {
        const v = viewOf(qi, k, l);
        if (!v.ss) return row(`${qi}-${k}`, v.en, v.t, qq, qi, null, l.sp);
        return html`<li class="lt-dsent">${l.sp && html`<span class="lt-sp">${spName(l.sp)}</span>`}<ol class="lt-dl">${v.ss.map((x, j) => {
          const key = sentKey(qi, k, j);
          return row(key, x.en, x.t, qq, qi, tagOf(key));
        })}</ol></li>`;
      })}</ol>
      ${myUnits.filter((u) => unitDone(u, picks, okK)).map(after)}</div>`;
    })}`;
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
    let failed = false;
    try {
      for (const k of todo) {
        if (cancel.current) break;
        const l = qq.script[k];
        const len = l.t ? l.t[1] - l.t[0] : Math.max(2.5, l.en.split(/\s+/).length * 0.5);
        if (mode === 'follow') {
          if (l.t) {
            setRun({ k, phase: 'listen' });
            if ((await playLine(l)) === 'fail') { failed = true; break; }
            if (cancel.current) break;
          }
          const ms = Math.round((len * 1.6 + 1.5) * 1000);
          setRun({ k, phase: 'speak', ms, at: Date.now() });
          got[k] = await recordClip(stream, ms, stopRef);
        } else {
          const ms = Math.round((len + 0.9) * 1000);
          setRun({ k, phase: 'shadow', ms, at: Date.now() });
          const p = recordClip(stream, ms, stopRef);
          let lost = false;
          playLine(l).then((r) => {
            if (r === 'fail') { lost = true; if (stopRef.current) stopRef.current(); }
          });
          const clip = await p;
          au.pause();
          // 음원이 끊긴 쉐도잉 녹음은 남기지 않아요
          if (lost) { failed = true; break; }
          got[k] = clip;
        }
        setClips({ ...got });
      }
    } catch {
      toast('녹음을 하지 못했어요. 다시 해 주세요.', 'err');
    }
    if (failed) toast('음원을 받지 못해서 멈췄어요. 위의 음원 막대에서 다시 받은 뒤 이어서 해 주세요.', 'err');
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
