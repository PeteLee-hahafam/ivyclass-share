// 단어 공부 저장소: 강의실 서버(/api/voca/*)에 문서를 통째로 읽고 써요 (src/api_voca.js)
// 단어 체험판의 저장소(store.js)와 같은 일을 해요. 화면 코드(teacher.js, student.js)는 그대로예요
//   c<반>/lab, u<학생>, sets/<id>, c<반>/tests/<id>, fix/main
// - 쓰기는 화면을 먼저 바꾸고 조금 모았다가 보내요 (단어를 빨리 넘겨도 요청이 많지 않게)
// - 다른 기기, 다른 선생님, 학생이 바꾼 것은 가끔 물어봐서 받아요. 이 화면이 보낸 것은 다시 받지 않아요
// - 선생님 미리보기는 저장하지 않아요
import { api } from '../ui.js';
import { recordReview } from './core.js';

const STUDY_WINDOW_REFRESH_MS = 20 * 60 * 60 * 1000;
const KEEP_MAX = 60 * 1024; // 화면을 닫을 때 보낼 수 있는 크기 (keepalive)

function rebaseStudy(before, study, saved) {
  const next = { ...saved };
  for (const [field, value] of Object.entries(study)) {
    if (field === 'testSubmission' || field === 'quizReview' || field === 'quizHistory' ||
      (field === 'qlog' && saved.quizHistory) || value === before[field]) continue;
    if ((field === 'log' || field === 'slog') && Array.isArray(value)) {
      const oldLog = Array.isArray(before[field]) ? before[field] : [];
      const savedLog = Array.isArray(saved[field]) ? saved[field] : [];
      const previous = new Map(oldLog.map((entry) => [entry.day, entry]));
      const entries = new Map(savedLog.map((entry) => [entry.day, entry]));
      for (const entry of value) if (previous.get(entry.day) !== entry) entries.set(entry.day, entry);
      next[field] = [...entries.values()].sort((a, b) => a.day - b.day).slice(-60);
      continue;
    }
    if ((field === 'lastDone' || field === 'slastDone') && saved[field] > value) continue;
    if ((field === 'act' || field === 'streak') && saved.act > study.act) continue;
    if (field !== 'cards' && field !== 'scards') {
      next[field] = value;
      continue;
    }
    const cards = { ...saved[field] };
    for (const [key, card] of Object.entries(value || {})) {
      const old = before[field]?.[key];
      if (card === old) continue;
      if (cards[key] === old || JSON.stringify(cards[key]) === JSON.stringify(old)) {
        cards[key] = card;
        continue;
      }
      // 화면에서 이어 쓴 기록은 같은 배열 칸을 보존해요. 이번에 새로 푼 답만 시험 뒤에 다시 반영해요.
      const existing = new Set(old?.hist || []);
      for (const entry of card?.hist || []) {
        if (existing.has(entry)) continue;
        const [day, ok, kind, quiz] = entry;
        cards[key] = recordReview(cards[key], { day, ok: ok === 1, kind, mode: quiz === 'q' ? 'quiz' : 'study' });
      }
    }
    next[field] = cards;
  }
  return next;
}

export function createStore({ cid, as, poll = 30000 }) {
  // 같은 페이지에서 보카 화면을 다시 열면 새 저장소는 순번을 다시 시작해요.
  const CLIENT = crypto.randomUUID().replace(/-/g, '');
  const preview = !!as;
  const state = { ready: false, live: !preview, empty: false, lab: null, students: {}, sets: {}, tests: {}, fix: null, roster: [], me: null, cid: null, focus: false, err: null };
  const subs = new Set();
  const pending = new Map(); // path → { data, t }
  const unconfirmed = new Map(); // 같은 학생의 먼저 보낸 문서는 확인하고 나서 다음 것을 보내요
  const inFlight = new Map();
  const sent = new Set();
  const versions = new Map();
  let testSave = null;
  let studySeq = 0;
  let studyWindow = null;
  let studyWindowRefreshAt = 0;
  let studyWindowError = '';
  let activeQuiz = null;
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
  const hasWrite = (path) => unconfirmed.has(path) || pending.has(path);
  const writePaths = () => new Set([...unconfirmed.keys(), ...pending.keys()]);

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

  function retainQuiz(data) {
    const local = state.students[state.me]?.qses;
    return local && local.runId === activeQuiz && local.runId !== data.qses?.runId ? { ...data, qses: local } : data;
  }

  async function acceptTestSummary(path, sent, response) {
    const me = state.me;
    if (!me || !path.startsWith(`c${state.cid}/tests/`)) return;
    const mine = sent.attempts?.[me];
    if (!mine) return;
    const payload = await response.json().catch(() => null);
    const { first, best } = payload?.attemptSummary || {};
    if (!Number.isInteger(first) || !Number.isInteger(best)) return;
    const test = state.tests[path.split('/').pop()];
    // 새 답을 냈거나 다른 기기의 답을 읽은 뒤에는 이전 요청의 응답으로 덮지 않아요.
    if (closed || test?.attempts?.[me] !== mine || (mine.first === first && mine.best === best)) return;
    apply(path, { ...test, attempts: { ...test.attempts, [me]: { ...mine, first, best } } });
    notify();
  }

  function setStudyWindow(value) {
    studyWindow = value || null;
    studyWindowRefreshAt = Date.now() + STUDY_WINDOW_REFRESH_MS;
  }

  async function windowForStudy() {
    if (studyWindow && Date.now() >= studyWindowRefreshAt) {
      const fresh = await api(`/api/voca/study-window?client=${CLIENT}`);
      if (!fresh.studyWindow) throw new Error('retry');
      setStudyWindow(fresh.studyWindow);
    }
    return studyWindow;
  }

  function retryStudy(path, original, server, keepalive) {
    const latest = pending.get(path);
    if (latest) clearTimeout(latest.t);
    const local = latest || original;
    const data = retainQuiz(rebaseStudy(original.before, local.data, server.data));
    const retries = (original.rebases || 0) + 1;
    const wait = retries >= 3;
    pending.set(path, { ...local, data, before: server.data, baseAt: server.at, studySeq: original.studySeq, studyWindow: original.studyWindow, rebases: wait ? 0 : retries,
      t: wait && !closed ? setTimeout(() => send(path), 5000) : null });
    if (!closed) {
      versions.set(path, Math.max(versions.get(path) || 0, server.at || 0));
      apply(path, data);
      notify();
      if (wait && !keepalive) reportErr('다른 화면과 저장이 겹쳤어요. 잠시 뒤 다시 저장할게요.');
    }
    if (!wait) return sendDocument(path, keepalive);
  }

  function acceptStudyReplay(path, server) {
    const latest = pending.get(path);
    const data = retainQuiz(latest?.before ? rebaseStudy(latest.before, latest.data, server.data) : server.data);
    if (latest) {
      latest.data = data;
      latest.before = server.data;
      latest.baseAt = server.at;
    }
    if (!closed) {
      apply(path, data);
      notify();
    }
  }

  async function sendDocument(path, keepalive) {
    const queue = unconfirmed.has(path) ? unconfirmed : pending;
    const p = queue.get(path);
    if (!p) return;
    clearTimeout(p.t);
    queue.delete(path);
    if (path === state.me && p.before && !p.studySeq) p.studySeq = ++studySeq;
    try {
      // 응답을 못 받은 요청은 같은 발행값으로만 다시 보내요.
      if (p.studySeq && p.studyWindow === undefined) p.studyWindow = await windowForStudy();
      const body = JSON.stringify({ path, data: p.data, quizStart: p.quizStart, quizBase: p.quizBase, studySeq: p.studySeq, studyAt: p.baseAt });
      const r = await fetch('/api/voca/doc', {
        method: 'PUT',
        credentials: 'same-origin',
        keepalive: !!keepalive && body.length < KEEP_MAX,
        headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT, 'X-Voca-Qlog': '1',
          ...(p.before && path === state.me ? { 'X-Voca-Study-Rebase': '1' } : {}),
          ...(p.studyWindow ? { 'X-Voca-Study-Window': p.studyWindow } : {}) },
        body,
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        if (r.status >= 500 || r.status === 0) throw new Error('retry');
        if (r.status === 410 && d.code === 'voca_study_window_expired' && p.studySeq && path === state.me) {
          // 접수를 확인할 수 없는 글을 새 발행값으로 다시 보내면 답을 두 번 기록할 수 있어요.
          studyWindowError = '이 화면에서 푼 답의 저장을 확인할 수 없어요. 단어 화면을 새로 열고 저장된 학습을 확인해 주세요.';
          clearTimeout(pending.get(path)?.t);
          unconfirmed.set(path, p);
          if (!closed) reportErr(studyWindowError);
          return;
        }
        if (r.status === 409 && p.studySeq && d.study?.data && path === state.me) return await retryStudy(path, p, d.study, keepalive);
        reportErr(d.error || '저장하지 못했어요. 잠시 뒤 다시 해 주세요.');
      } else {
        if (path === state.me) {
          const receipt = await r.json().catch(() => null);
          if (p.studySeq && !receipt?.ok) throw new Error('retry');
          if (Number.isSafeInteger(receipt?.at)) versions.set(path, Math.max(versions.get(path) || 0, receipt.at));
          const latest = pending.get(path);
          if (!receipt?.replay && latest?.before === p.data) latest.baseAt = receipt.at;
          if (receipt?.replay && receipt.study?.data) acceptStudyReplay(path, receipt.study);
          if (pending.has(path)) return await sendDocument(path, keepalive);
        } else await acceptTestSummary(path, p.data, r);
      }
    } catch {
      // 인터넷이 잠깐 끊겼으면 다시 보내요 (그사이 새로 바뀐 것이 있으면 그것을 보내요)
      if (!closed && (p.studySeq || !pending.has(path))) {
        const retry = p.studySeq ? unconfirmed : pending;
        retry.set(path, { ...p, t: setTimeout(() => send(path), 5000) });
      }
      if (!keepalive) reportErr('저장하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
  }
  function send(path, keepalive) {
    const student = /^u\d+$/.test(path);
    if (student && path === state.me && (testSave || studyWindowError)) return Promise.resolve();
    const previous = student && inFlight.get(path);
    if (previous) return previous.then(() => hasWrite(path) && send(path, keepalive));
    const task = sendDocument(path, keepalive).finally(() => {
      sent.delete(task);
      if (student) inFlight.delete(path);
    });
    sent.add(task);
    if (student) inFlight.set(path, task);
    return task;
  }
  function write(path, data, delay = 600, quiz = {}) {
    if (preview) return;
    const old = pending.get(path);
    if (old) clearTimeout(old.t);
    const quizStart = quiz.quizStart || (old?.quizStart === data?.qses?.runId ? old?.quizStart : undefined);
    pending.set(path, { ...quiz, before: old?.before || quiz.before, baseAt: old?.baseAt ?? quiz.baseAt,
      quizStart, data, t: setTimeout(() => send(path), delay) });
  }
  const flushAll = (keepalive) => writePaths().forEach((p) => send(p, keepalive));
  const onPageHide = () => {
    retryTest();
    flushAll(true);
  };
  const onHide = () => document.visibilityState === 'hidden' && onPageHide();
  const onBeforeUnload = (event) => {
    if (!testSave) return;
    event.preventDefault();
    event.returnValue = true;
  };

  async function changes() {
    if (closed || !state.ready || document.visibilityState !== 'visible') return;
    try {
      const d = await api(`/api/voca/changes?${qs()}&since=${at}`);
      let n = 0;
      for (const [path, x] of Object.entries(d.docs || {})) {
        if (x.src === CLIENT || (x.at && x.at < (versions.get(path) || 0))) continue;
        if (path === state.me && testSave) {
          if (x.at > (testSave.observed?.at || 0)) testSave.observed = x;
          continue;
        }
        if (hasWrite(path)) continue;
        apply(path, path === state.me ? retainQuiz(x.data) : x.data);
        if (x.at) versions.set(path, x.at);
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

  async function sendTest(active) {
    const { submission, before } = active;
    const { me } = state;
    const path = pathOf.test(submission.testId);
    const knownStudentAt = studyWindowError ? null : versions.get(me) || 0;
    const body = JSON.stringify({ ...submission, knownStudentAt });
    const res = await fetch('/api/voca/submit', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: new TextEncoder().encode(body).length < KEEP_MAX,
      headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT },
      body,
    });
    const result = await res.json().catch(() => null);
    if (!res.ok || !result?.ok) {
      // 이런 응답은 이 제출을 저장하기 전에 거절한 것이 확실해요.
      if ([400, 403, 404, 413].includes(res.status) || result?.code === 'voca_test_changed') {
        testSave = null;
        if (pending.has(me)) void send(me, closed);
      }
      throw new Error(result?.error || '시험을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    }
    const test = state.tests[submission.testId];
    if (test && result.attempt && result.testAt >= (versions.get(path) || 0)) {
      versions.set(path, result.testAt);
      apply(path, { ...test, attempts: { ...test.attempts, [me]: result.attempt } });
    }
    const study = studyWindowError ? null : pending.get(me);
    const observed = active.observed?.at > result.studentAt ? active.observed : null;
    const saved = observed?.data || result.student || {
      ...before, testSubmission: result.testSubmission, [result.field]: { ...before[result.field], ...result.cards },
    };
    const student = studyWindowError ? saved : retainQuiz(study ? rebaseStudy(before, study.data, saved) : saved);
    versions.set(me, observed?.at || result.studentAt);
    apply(me, student);
    testSave = null;
    if (study) {
      study.data = student;
      study.before = saved;
      study.baseAt = observed?.at || result.studentAt;
      void send(me, closed);
    }
    if (!closed) notify();
    return true;
  }

  async function submitTest(submission) {
    const { me } = state;
    if (preview || !me) return false;
    if (testSave && testSave.submission.submissionId !== submission.submissionId) await submitTest(testSave.submission);
    if (!testSave) {
      if (hasWrite(me) || inFlight.has(me)) await send(me);
      // 기한이 지난 공부는 새로 열어 확인해요. 이미 푼 시험은 서버에 따로 낼 수 있어요.
      if (hasWrite(me) && !studyWindowError) throw new Error('앞서 한 공부를 아직 저장하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.');
      if (testSave) return submitTest(submission);
      const before = state.students[me] || { sid: me, cards: {}, scards: {} };
      testSave = { submission, before, request: null };
    }
    const active = testSave;
    if (!active.request) {
      clearTimeout(active.timer);
      active.request = sendTest(active).catch((error) => {
        if (testSave === active && !closed) active.timer = setTimeout(retryTest, 5000);
        throw error;
      }).finally(() => { active.request = null; });
    }
    return active.request;
  }

  function retryTest() {
    if (testSave) return submitTest(testSave.submission).catch(() => {});
  }

  async function answerQuiz(attempt, localSession) {
    const { me } = state;
    if (preview || !me) return false;
    if (testSave) await submitTest(testSave.submission);
    if (hasWrite(me) || inFlight.has(me)) await send(me);
    if (hasWrite(me)) throw new Error(studyWindowError || '앞서 한 공부가 아직 저장되지 않았어요. 다시 눌러 주세요.');
    const body = JSON.stringify({ ...attempt, knownStudentAt: versions.get(me) || 0 });
    const res = await fetch('/api/voca/quiz-answer', {
      method: 'POST', credentials: 'same-origin', keepalive: new TextEncoder().encode(body).length < KEEP_MAX,
      headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT }, body,
    });
    const receipt = await res.json().catch(() => null);
    if (!res.ok || !receipt?.ok) throw new Error(receipt?.error || '답을 저장하지 못했어요. 다시 눌러 주세요.');
    const current = state.students[me];
    if (!closed && current && receipt.at >= (versions.get(me) || 0)) {
      const field = attempt.track === 's' ? 'scards' : 'cards';
      const next = retainQuiz(receipt.student || {
        ...current, quizReview: receipt.version,
        [field]: receipt.card ? { ...current[field], [attempt.key]: receipt.card } : current[field],
      });
      if (current.qses?.runId === attempt.quizId) {
        if (receipt.quiz) next.qses = receipt.quiz;
        else if (receipt.finished) next.qses = { ...current.qses, fin: true, fb: null, pos: current.qses.q.length };
        else if (!receipt.replay || receipt.correct === localSession.fb.ok) next.qses = localSession;
        else next.qses = { ...current.qses, picked: -1, fb: { ok: receipt.correct, elsewhere: true } };
      }
      versions.set(me, receipt.at);
      apply(me, next);
      notify();
    }
    return true;
  }

  async function finishQuiz(session, result) {
    const { me } = state;
    if (preview || !me) return false;
    if (testSave) await submitTest(testSave.submission);
    if (hasWrite(me) || inFlight.has(me)) await send(me);
    if (hasWrite(me)) throw new Error(studyWindowError || '앞서 한 답을 아직 저장하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.');

    const body = JSON.stringify({ quizId: session.runId, result, fromAnswers: session.answerLedger === true });
    const res = await fetch('/api/voca/quiz-finish', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: new TextEncoder().encode(body).length < KEEP_MAX,
      headers: { 'Content-Type': 'application/json', 'X-Ivy': '1', 'X-Voca-Client': CLIENT },
      body,
    });
    const receipt = await res.json().catch(() => null);
    if (!res.ok || !receipt?.ok || !Array.isArray(receipt.qlog)) {
      throw new Error(receipt?.error || '퀴즈를 저장하지 못했어요. 다시 눌러 주세요.');
    }
    const student = state.students[me];
    if (!closed && student) {
      const next = { ...student };
      if (receipt.at >= (versions.get(me) || 0)) {
        versions.set(me, receipt.at);
        next.qlog = receipt.qlog;
        next.quizHistory = true;
      }
      if (next.qses?.runId === session.runId) next.qses = session;
      apply(me, next);
      notify();
    }
    return true;
  }

  return {
    async init() {
      const d = await api(`/api/voca/state?${qs()}&studyClient=${CLIENT}`);
      setStudyWindow(d.studyWindow);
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
      for (const [path, version] of Object.entries(d.studentVersions || {})) versions.set(path, version);
      notify();
      if (!closed) {
        timer = setInterval(changes, poll);
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', onPageHide);
        window.addEventListener('online', retryTest);
        window.addEventListener('beforeunload', onBeforeUnload);
      }
    },
    // 아직 안 보낸 저장을 지금 보내고 끝나기를 기다려요 (과제 내기 창에서 자료를 넣고 돌아갈 때)
    async flush() {
      if (testSave) await submitTest(testSave.submission);
      const queued = [...writePaths()].map((path) => send(path));
      await Promise.all([...sent, ...queued]);
    },
    close() {
      closed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', retryTest);
      window.removeEventListener('beforeunload', onBeforeUnload);
      onPageHide();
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
    saveStudent(stu, startQuiz = false) {
      if (stu.sid === state.me && studyWindowError) {
        reportErr(studyWindowError);
        return;
      }
      const before = state.students[stu.sid] || { sid: stu.sid, cards: {}, scards: {} };
      const quizBase = before?.qses?.runId;
      state.students = { ...state.students, [stu.sid]: stu };
      notify();
      write(stu.sid, stu, 900, { before, baseAt: versions.get(stu.sid) || 0, quizBase, quizStart: startQuiz ? stu.qses?.runId : undefined });
    },
    pinQuiz(id) { activeQuiz = id; },
    answerQuiz,
    finishQuiz,
    submitTest,
    pendingTest(testId) {
      return testSave?.submission.testId === testId ? testSave.submission : null;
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
