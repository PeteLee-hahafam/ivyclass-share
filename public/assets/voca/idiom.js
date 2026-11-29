// 숙어와 구동사 사이트 단어책 (설계 PR599 v2, 11/24): 600표현 자료를 단어 공부가 쓰는 세트 모양으로 바꿔요.
// - 아직 반·학생 화면에 붙이지 않았어요. 학생에게 보일지는 원장님이 정하실 때까지 선생님만 읽어요 (/api/admin/idiom).
// - 열쇠: 'idm:' + 영구 ID (idm-g001 ...). 영어 철자로 열쇠를 만들지 않아서, 같은 표현이 두 단원에 있어도 기록이 섞이지 않고
//   다른 단어장의 같은 철자 낱말(예: 클래스카드 세트의 'look for')과도 기록이 섞이지 않아요.
// - blank:false 인 예문은 빈칸 자리를 두지 않아요 (core.buildIndex). form 이 비어 있어도 표제어로 되돌려 빈칸을 만들지 않아요.
// - 세트 종류는 kind:'book' (읽기 전용). 세트 이름에 'Day' 를 쓰지 않아서 core.bookDay 의 책 Day 묶음과 겹치지 않아요.
export const IDM_KEY = 'idm:';
export const idiomKey = (id) => IDM_KEY + id;
export const isIdiomKey = (k) => String(k || '').startsWith(IDM_KEY);
const pad = (n) => String(n).padStart(2, '0');
export const idiomSetId = (u) => 'idm-u' + pad(u);

// sha: 학생 파일 sha256 (서버 ?info=1 의 student.sha). 세트에 실어 두면 buildIndex → makeTest 가 시험에 판을 남겨요
export function idiomSets(data, sha = '') {
  if (!data || !Array.isArray(data.units)) return [];
  return data.units.map((u) => ({
    ...(sha ? { idiomSha: sha } : {}),
    id: idiomSetId(u.u),
    kind: 'book',
    readonly: true,
    name: `숙어와 구동사 ${pad(u.u)}단원`,
    note: u.topic || '',
    ver: data.ver || '',
    words: (u.items || []).map((it) => ({
      k: idiomKey(it.id),
      id: it.id,
      en: it.en,
      pos: '',
      ko: it.ko,
      kl: it.ko,
      f: 0,
      sen: it.sen || '',
      tr: it.tr || '',
      src: it.src || '',
      // 빈칸 가능한 예문만 form 을 넘겨요. 빈칸을 낼 수 없는 예문은 blank:false 로 표시해요.
      form: it.blank ? it.form : '',
      blank: !!it.blank,
      cue: it.cue || '',
      syn: [],
      ant: [],
    })),
  }));
}

// 선생님 화면에서만 불러요 (/api/admin/idiom). 실패하면 이유를 그대로 돌려줘서 화면이 '불러오기 실패'를 숨기지 않게 해요.
// 받은 자료는 sha 별로만 기억해요 (GPT 7122807025: 성공한 Promise 를 영구히 두면 새 판을 올린 뒤에도 옛 자료가 남아요).
// 화면은 먼저 ?info=1 로 지금 판의 sha 를 받고 그 sha 로 불러요. 받는 사이 판이 바뀌면(X-Idiom-Sha 가 다르면) 'changed' 로 실패해요.
const cache = new Map();
export function idiomInfo() {
  return fetch('/api/admin/idiom?info=1', { credentials: 'same-origin', cache: 'no-store' })
    .then((r) => { if (!r.ok) throw new Error('http_' + r.status); return r.json(); });
}
export function idiomFetch(f, sha) {
  const key = f + ':' + sha;
  if (!sha) return Promise.reject(new Error('not_uploaded'));
  if (!cache.has(key)) {
    cache.set(key, fetch(`/api/admin/idiom?f=${f}`, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(r.status === 404 ? 'not_uploaded' : 'http_' + r.status);
        if ((r.headers.get('X-Idiom-Sha') || '') !== sha) throw new Error('changed');
        return r.json();
      })
      .catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key);
}
export const idiomForget = () => cache.clear();

// 학생 파일과 교사용 파일이 같은 판에서 나온 짝인지 봐요 (GPT PR601: ID·개수만으로는 내용을 고친 다른 판끼리도 짝으로 보였어요).
// 1) 생성기 v3 가 교사용 파일에 넣은 student_sha 가 지금 학생 파일 sha(서버가 바이트로 계산)와 같아야 해요. 이것이 판 짝의 근거예요.
// 2) 그 위에 단원 수, 회상 정답 수 = 표현 수, 연습·기출 ID 가 그 단원 학생 표현인지도 봐요 (회상 정답 차례는 책 문항 번호 차례라 표현 차례와 비교하지 않아요).
export function idiomPair(student, teacher, studentSha) {
  const out = [];
  const pair = teacher && teacher.student_sha;
  if (!pair) out.push('교사용 파일에 짝 학생 판 표시(student_sha)가 없어요');
  else if (pair !== studentSha) out.push('교사용 파일이 지금 학생 파일과 다른 판에서 만들어졌어요');
  const su = (student && student.units) || [];
  const tu = (teacher && teacher.units) || [];
  if (su.length !== tu.length) out.push(`단원 수가 달라요 (학생 ${su.length}, 교사용 ${tu.length})`);
  for (let i = 0; i < Math.min(su.length, tu.length); i++) {
    const s = su[i];
    const t = tu[i];
    if (s.u !== t.u) { out.push(`${i + 1}번째 단원 번호가 달라요`); continue; }
    const ids = new Set((s.items || []).map((x) => x.id));
    if ((t.recall || []).length !== ids.size) out.push(`${s.u}단원 회상 정답 수가 표현 수와 달라요`);
    const strange = [...(t.practice || []), ...(t.exam || [])].map((x) => x.id).filter((id) => !ids.has(id));
    if (strange.length) out.push(`${s.u}단원 교사용 문항 ID 가 학생 표현에 없어요: ${strange.slice(0, 3).join(', ')}`);
  }
  return out;
}
// 미리보기 칸 상태 (검사 check-idiom.mjs 가 그대로 읽어요)
export function idiomView({ info, loading, error, closed, student, teacher }) {
  const ss = info && info.files && info.files.student ? info.files.student.sha : '';
  if (error) return 'error';
  if (!info || loading) return 'loading';
  const has = info.files || {};
  if (!has.student && !has.teacher) return 'empty';
  if (!has.student || !has.teacher) return 'partial';
  if (closed) return 'closed';
  if (!student || !teacher) return 'loading';
  return idiomPair(student, teacher, ss).length ? 'mismatch' : 'ready';
}

// ---------------------------------------------------------------- 반 단어장에서 숙어 단원 세트 읽기 (설계 stage3 C-1)
// 반 설정에 켜진(on:true) idm-u01~60 세트가 있으면 학생 파일 하나(600표현)를 받아 60세트로 바꿔요. 서버 labHasIdiom 과 같은 규칙이에요.
// 선생님(원장님 미리보기 포함)은 /api/admin/idiom, 학생은 /api/voca/idiom (원장님 결정 전에는 서버가 닫아 둬서 404 not_open).
// 받은 결과는 '범위'(선생님/학생 + 반)마다 따로 두고, 화면에 들어올 때마다 판과 권한을 다시 확인해요 (GPT PR604):
//  - 선생님: ?info=1 로 지금 판 sha 를 보고, 같으면 다시 받지 않아요.
//  - 학생: 서버에 If-None-Match(sha)로 물어요. 권한이 없으면 403 이라 예전 결과를 쓰지 않고 지워요. 판이 같으면 304.
//  - 범위마다 요청 번호(gen)를 두어, 늦게 온 옛 요청이 새 결과를 덮지 않아요 ('stale').
export const IDM_SET = /^idm-u(0[1-9]|[1-5][0-9]|60)$/;
export const labIdiomIds = (lab) => [...new Set(((lab && lab.sets) || []).filter((x) => x && x.on === true && typeof x.id === 'string' && IDM_SET.test(x.id)).map((x) => x.id))];
export const idiomScope = (admin, cid) => `${admin ? 'a' : 's'}:${cid || ''}`;
const scopes = new Map();
export const idiomScopeState = (scope) => scopes.get(scope) || null;
export const idiomForgetScopes = () => scopes.clear();
// 실패 원인 → 쉬운 말 (학생·선생님 공통)
export function idiomWhy(code) {
  if (code === 'not_open') return '학생 화면에는 아직 열리지 않았어요.';
  if (code === 'not_uploaded' || code === 'not_found') return '숙어 자료를 아직 올리지 않았어요.';
  if (code === 'not_assigned') return '우리 반에 숙어 단원이 켜져 있지 않아요.';
  if (code === 'changed') return '받는 사이에 새 판이 올라왔어요. 다시 불러와 주세요.';
  if (code === 'http_401' || code === 'login_required') return '다시 로그인해 주세요.';
  return '인터넷 연결을 확인하고 다시 해 주세요.';
}
// 같은 범위를 여러 화면이 동시에 읽으면 진행 중인 요청 하나를 함께 써요 (GPT PR604 r2: 먼저 시작한 화면이 끝없이 기다리던 것).
// force(다시 불러오기)는 새 요청을 시작하고, 앞서 기다리던 화면도 그 새 결과를 받아요.
export function idiomLoadForLab({ admin, scope, force = false }) {
  const cur = scopes.get(scope) || { gen: 0 };
  if (!force && cur.p) return cur.p;
  const gen = (cur.gen || 0) + 1;
  const mine = () => { const now = scopes.get(scope); return !!now && now.gen === gen; };
  // 이 요청이 더 새 요청에 밀렸으면, 새 요청의 결과를 기다려 돌려줘요 (오류도 새 요청의 오류)
  const follow = () => { const now = scopes.get(scope); if (now && now.p) return now.p; if (now && now.sets) return { sha: now.sha, sets: now.sets }; if (now && now.err) throw now.err; throw Object.assign(new Error('stale'), { stale: true }); };
  const p = (async () => {
    let sha;
    let data;
    try {
      if (admin) {
        const info = await idiomInfo();
        sha = info.files && info.files.student ? info.files.student.sha : '';
        if (!sha) throw new Error('not_uploaded');
        if (!(cur.sha === sha && cur.sets)) data = await idiomFetch('student', sha);
      } else {
        const r = await fetch('/api/voca/idiom', { credentials: 'same-origin', cache: 'no-store', headers: cur.sha && cur.sets ? { 'If-None-Match': `"${cur.sha}"` } : {} });
        if (r.status === 304 && cur.sets) sha = cur.sha;
        else {
          if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.code || 'http_' + r.status); }
          sha = r.headers.get('X-Idiom-Sha') || '';
          data = await r.json();
        }
      }
    } catch (e) {
      if (!mine()) return follow();
      scopes.set(scope, { gen, err: e }); // 실패하면 그 범위의 예전 결과를 지워요 (권한이 없어졌는데 남아 있지 않게). 기다리던 화면도 이 오류를 받아요
      throw e;
    }
    if (!mine()) return follow();
    const sets = data ? Object.fromEntries(idiomSets(data, sha).map((s) => [s.id, s])) : cur.sets;
    scopes.set(scope, { gen, sha, sets });
    return { sha, sets };
  })();
  scopes.set(scope, { ...cur, gen, p });
  const clear = () => { const now = scopes.get(scope); if (now && now.p === p) { const { p: _p, ...rest } = now; scopes.set(scope, rest); } };
  p.then(clear, clear);
  return p;
}
