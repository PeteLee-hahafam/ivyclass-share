// 단어 공부 저장소: 강의실 서버(/api/voca/*)에 문서를 통째로 읽고 써요 (src/api_voca.js)
// 단어 체험판의 저장소(store.js)와 같은 일을 해요. 화면 코드(teacher.js, student.js)는 그대로예요
//   c<반>/lab, u<학생>, sets/<id>, c<반>/tests/<id>, fix/main
// - 쓰기는 화면을 먼저 바꾸고 조금 모았다가 보내요 (단어를 빨리 넘겨도 요청이 많지 않게)
// - 다른 기기, 다른 선생님, 학생이 바꾼 것은 가끔 물어봐서 받아요. 이 화면이 보낸 것은 다시 받지 않아요
// - 선생님 미리보기는 저장하지 않아요
import { api } from '../ui.js';

const CLIENT = `${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36)}`;
const KEEP_MAX = 60 * 1024; // 화면을 닫을 때 보낼 수 있는 크기 (keepalive)

export function createStore({ cid, as, poll = 30000 }) {
  const preview = !!as;
  const state = { ready: false, live: !preview, empty: false, lab: null, students: {}, sets: {}, tests: {}, fix: null, roster: [], me: null, cid: null, focus: false, err: null };
  const subs = new Set();
  const pending = new Map(); // path → { data, t }
  let at = 0;
  let timer = 0;
  let closed = false;
  let queued = false;
  let errFn = null;
  const qs = () => (as ? `as=${as}` : cid ? `class_id=${cid}` : '');
  const notify = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const snap = { ...state };
      subs.forEach((f) => f(snap));
    });
  };
  const reportErr = (m) => errFn && errFn(m);

  const pathOf = {
    lab: () => `c${state.cid}/lab`,
    test: (id) => `c${state.cid}/tests/${id}`,
    set: (id) => `sets/${id}`,
  };
  function apply(path, data) {
    if (path === `c${state.cid}/lab`) state.lab = data;
    else if (path === 'fix/main') state.fix = data;
    else if (path.startsWith('sets/')) state.sets = { ...state.sets, [path.slice(5)]: data };
    else if (path.startsWith(`c${state.cid}/tests/`)) state.tests = { ...state.tests, [path.split('/').pop()]: data };
    else if (/^u\d+$/.test(path)) state.students = { ...state.students, [path]: data };
  }

  async function send(path, keepalive) {
    const p = pending.get(path);
    if (!p) return;
    clearTimeout(p.t);
    pending.delete(path);
    const body = JSON.stringify({ path, data: p.data });
    try {
      const r = await fetch('/api/voca/doc', {
        method: 'PUT',
        credentials: 'same-origin',
        keepalive: !!keepalive && body.length < KEEP_MAX,
        headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT },
        body,
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        if (r.status >= 500 || r.status === 0) throw new Error('retry');
        reportErr(d.error || '저장하지 못했어요. 잠시 뒤 다시 해 주세요.');
      }
    } catch {
      // 인터넷이 잠깐 끊겼으면 다시 보내요 (그사이 새로 바뀐 것이 있으면 그것을 보내요)
      if (!pending.has(path) && !closed) {
        pending.set(path, { data: p.data, t: setTimeout(() => send(path), 5000) });
      }
      if (!keepalive) reportErr('저장하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
  }
  function write(path, data, delay = 600) {
    if (preview) return;
    const old = pending.get(path);
    if (old) clearTimeout(old.t);
    pending.set(path, { data, t: setTimeout(() => send(path), delay) });
  }
  const flushAll = (keepalive) => [...pending.keys()].forEach((p) => send(p, keepalive));
  const onHide = () => document.visibilityState === 'hidden' && flushAll(true);
  const onPageHide = () => flushAll(true);

  async function changes() {
    if (closed || !state.ready || document.visibilityState !== 'visible') return;
    try {
      const d = await api(`/api/voca/changes?${qs()}&since=${at}`);
      let n = 0;
      for (const [path, x] of Object.entries(d.docs || {})) {
        if (x.src === CLIENT || pending.has(path)) continue;
        apply(path, x.data);
        n++;
      }
      // 다른 곳에서 지운 단어장과 시험
      if (Array.isArray(d.alive)) {
        const alive = new Set(d.alive);
        const sets = Object.fromEntries(Object.entries(state.sets).filter(([id]) => alive.has(`sets/${id}`) || pending.has(`sets/${id}`)));
        const tests = Object.fromEntries(Object.entries(state.tests).filter(([id]) => alive.has(pathOf.test(id)) || pending.has(pathOf.test(id))));
        if (Object.keys(sets).length !== Object.keys(state.sets).length) {
          state.sets = sets;
          n++;
        }
        if (Object.keys(tests).length !== Object.keys(state.tests).length) {
          state.tests = tests;
          n++;
        }
      }
      at = Math.max(at, d.at || 0);
      if (n) notify();
    } catch {
      /* 다음에 다시 물어봐요 */
    }
  }

  return {
    async init() {
      const d = await api(`/api/voca/state?${qs()}`);
      Object.assign(state, {
        cid: d.cid,
        me: d.me,
        roster: d.roster || [],
        lab: d.lab,
        fix: d.fix,
        sets: d.sets || {},
        tests: d.tests || {},
        students: d.students || {},
        focus: !!d.focus,
        empty: !d.lab,
        ready: true,
      });
      at = d.at || 0;
      notify();
      if (!closed) {
        timer = setInterval(changes, poll);
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', onPageHide);
      }
    },
    // 아직 안 보낸 저장을 지금 보내고 끝나기를 기다려요 (과제 내기 창에서 자료를 넣고 돌아갈 때)
    flush: () => Promise.all([...pending.keys()].map((p) => send(p))),
    close() {
      closed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      flushAll(true);
    },
    refresh: changes,
    subscribe(fn) {
      subs.add(fn);
      fn({ ...state });
      return () => subs.delete(fn);
    },
    getState: () => state,
    onError(fn) {
      errFn = fn;
    },
    // ------------------------------------------------------------ 쓰기 (화면은 바로 바뀌고, 저장은 뒤에서)
    saveLab(patch) {
      state.lab = { ...(state.lab || {}), ...patch };
      state.empty = false;
      notify();
      write(pathOf.lab(), state.lab, 300);
    },
    saveStudent(stu) {
      state.students = { ...state.students, [stu.sid]: stu };
      notify();
      write(stu.sid, stu, 900);
    },
    // 학원 공통 고침 (세트 제목 바꾸기, 세트 지우기): 모든 반에 같이 적용돼요 (11/22)
    saveFix(fix) {
      state.fix = fix;
      notify();
      write('fix/main', fix, 300);
    },
    // 한 칸만 바꾸기 (11/22 GPT 검토 PR505): 세트 제목(setNames)이나 지운 세트(hidden)의 그 세트 칸만 데이터베이스가 바꿔요.
    // 다른 창에서 고친 것을 덮지 않아요. 저장이 끝나면 바뀐 문서를 받아 두고 true, 못 하면 되돌리고 오류를 던져요
    async patchFix(field, key, value, log) {
      if (preview) return false;
      const cur = state.fix || {};
      const m = { ...(cur[field] || {}) };
      if (value == null) delete m[key];
      else m[key] = value;
      state.fix = { ...cur, [field]: m, ...(log ? { log: [...(cur.log || []), log].slice(-300) } : {}) };
      notify();
      let d = {};
      let ok = false;
      try {
        const r = await fetch('/api/voca/fix', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT },
          body: JSON.stringify({ field, key, value, log }),
        });
        d = await r.json().catch(() => ({}));
        ok = r.ok && d.ok && d.data;
      } catch {
        d = { error: '저장하지 못했어요. 인터넷 연결을 확인해 주세요.' };
      }
      if (!ok) {
        state.fix = cur;
        notify();
        throw new Error(d.error || '저장하지 못했어요. 잠시 뒤 다시 해 주세요.');
      }
      state.fix = d.data;
      notify();
      return true;
    },
    saveSet(set) {
      state.sets = { ...state.sets, [set.id]: set };
      notify();
      write(pathOf.set(set.id), set, 300);
    },
    deleteSet(id) {
      const m = { ...state.sets };
      delete m[id];
      state.sets = m;
      notify();
      pending.delete(pathOf.set(id));
      if (!preview) api(`/api/voca/doc?path=${encodeURIComponent(pathOf.set(id))}`, { method: 'DELETE' }).catch(() => reportErr('지우지 못했어요. 다시 해 주세요.'));
    },
    saveTest(test) {
      state.tests = { ...state.tests, [test.id]: test };
      notify();
      // 학생은 자기 기록만 보내요 (서버도 그 칸만 바꿔요. 다른 학생 문항까지 든 큰 문서를 다시 올리지 않아요)
      write(pathOf.test(test.id), state.me ? { attempts: { [state.me]: (test.attempts || {})[state.me] } } : test, 300);
    },
    deleteTest(id) {
      const m = { ...state.tests };
      delete m[id];
      state.tests = m;
      notify();
      pending.delete(pathOf.test(id));
      if (!preview) api(`/api/voca/doc?path=${encodeURIComponent(pathOf.test(id))}`, { method: 'DELETE' }).catch(() => reportErr('지우지 못했어요. 다시 해 주세요.'));
    },
  };
}
