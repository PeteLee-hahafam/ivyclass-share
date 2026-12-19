// 해마다 1월 1일(한국 시각)에 학년을 하나씩 올려요 (11/24 원장님 '매년 1월 1일이면 자동으로 학년이 올라가도록, 고2는 고3')
// - 반 이름의 학년: 초1 → … → 초6 → 중1 → 중2 → 중3 → 고1 → 고2 → 고3. 고3 반은 '고3 졸업(2026)'처럼 이름만 바꾸고 그대로 둬요 (지우거나 닫지 않아요)
//   반 이름에 학년이 둘 이상('중1·중2 통합반', '중1·2', '중1~3')이면 어느 쪽으로 올릴지 몰라서 그대로 둬요 (12/18 Claude: '중2·중2'가 되던 것)
// - 학생의 학년 칸: '1학년' → '2학년', '2학년' → '3학년'. '3학년'은 중학교인지 고등학교인지 몰라서 그대로 둬요
//   학교 칸이 초등학교('가좌초', '가좌초등학교', '가좌초5')면 1~5학년도 올려요. '고2'·'중3'·'초6'처럼 적은 학년 칸은 반 이름과 같은 차례로 올려요 (12/18)
// - 학생의 학교 칸 끝에 붙은 학년 숫자('가좌고2' → '가좌고3', '가좌초5' → '가좌초6'. 고3·중3·초6 은 학교가 바뀌어서 그대로)
// - 한 해에 한 번만 해요 (settings.grade_rolled_year). 처음 켜질 때는 올리지 않고 올해로 적어 두기만 해요 (11월에 켜자마자 올라가지 않게)
// - 무엇을 바꿨는지 settings.grade_roll_last 에 남겨요 (되돌릴 때 봐요)
const NEXT = { 초1: '초2', 초2: '초3', 초3: '초4', 초4: '초5', 초5: '초6', 초6: '중1', 중1: '중2', 중2: '중3', 중3: '고1', 고1: '고2', 고2: '고3' };
const LEVEL = /(초|중|고)\s*([1-6])(?!\d)/g;

export function kstYear(ms) {
  return new Date(ms + 9 * 3600 * 1000).getUTCFullYear();
}

export function nextClassName(name, year) {
  const s = String(name || '');
  if (/졸업/.test(s)) return null;
  const all = [...s.matchAll(LEVEL)].filter((x) => x[1] === '초' || Number(x[2]) <= 3);
  if (all.length !== 1) return null;
  const m = all[0];
  // '중1·2', '중1, 2', '중1~3', '고1-2반' 처럼 학교급 없이 학년만 이어 쓴 통합반도 그대로 둬요 (GPT #1173: '중2·2'가 되던 것). '고1 2반'은 반 번호라 올려요
  if (/^\s*[·ㆍ,\/~\-–]\s*[1-6](?!\d)/.test(s.slice(m.index + m[0].length))) return null;
  const key = `${m[1]}${m[2]}`;
  const to = NEXT[key] || (key === '고3' ? `고3 졸업(${year - 1})` : null);
  return to ? s.slice(0, m.index) + to + s.slice(m.index + m[0].length) : null;
}

const isElem = (school) => /초(등학교)?\s*[1-6]?\s*$/.test(String(school || ''));

export function nextGrade(g, school) {
  const t = String(g || '');
  const lv = t.match(/^\s*(초|중|고)\s*([1-6])\s*(학년)?\s*$/);
  if (lv && (lv[1] === '초' || Number(lv[2]) <= 3)) {
    const to = NEXT[`${lv[1]}${lv[2]}`];
    return to ? (lv[3] ? `${to}학년` : to) : null;
  }
  const m = t.match(/^\s*([1-5])\s*학년\s*$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n <= 2 || isElem(school) ? `${n + 1}학년` : null;
}

export function nextSchool(s) {
  const t = String(s || '');
  const m = t.match(/^(.*(?:중|고))([12])$/) || t.match(/^(.*초)([1-5])$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : null;
}

// 중간에 끊겨도 두 번 오르지 않게 (GPT PR578 지적, 11/24):
// 1) 바꿀 것과 원래 값을 settings.grade_roll_plan 에 먼저 적어요 (이미 있으면 그 계획을 그대로 써요. 동시에 두 번 돌아도 같은 계획)
// 2) 한 줄씩 '지금 값이 원래 값과 같을 때만' 바꿔요. 다시 돌려도 이미 바뀐 줄은 건너뛰어요
// 3) 완료 연도 확인과 계획 설치를 SQL 한 문장으로 묶어요. 늦은 조회 응답으로 새 계획을 다시 만들지 않아요
// 4) 변경·완료 기록도 현재 진행 중인 계획일 때만. 완료 계획은 보존하고 다음 해에 조건부로 교체해요
const doneYear = "CAST(COALESCE((SELECT value FROM settings WHERE key = 'grade_rolled_year'), '0') AS INTEGER)";
const activePlan = `EXISTS (SELECT 1 FROM settings WHERE key = 'grade_roll_plan' AND json_extract(value, '$.year') = ?) AND ${doneYear} < ?`;
const finishKV = (env, key, value, year) => env.DB.prepare(`INSERT INTO settings (key, value) SELECT ?, ? WHERE ${activePlan} ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value, year, year);

async function makePlan(env, year, ms) {
  const { results: classes } = await env.DB.prepare('SELECT id, name FROM classes WHERE archived = 0').all();
  const { results: students } = await env.DB.prepare("SELECT id, grade, school FROM users WHERE role = 'student' AND active = 1").all();
  const plan = { year, at: Math.floor(ms / 1000), classes: [], users: [] };
  for (const c of classes) {
    const to = nextClassName(c.name, year);
    if (to && to !== c.name) plan.classes.push([c.id, c.name, to]);
  }
  for (const u of students) {
    const g = nextGrade(u.grade, u.school);
    const sc = nextSchool(u.school);
    if (g || sc) plan.users.push([u.id, u.grade, g || u.grade, u.school, sc || u.school]);
  }
  return plan;
}

export async function rollGrades(env, ms) {
  const year = kstYear(ms);
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'grade_rolled_year'").first();
  const done = row ? Number(row.value) : 0;
  if (!done) {
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('grade_rolled_year', ?) ON CONFLICT(key) DO NOTHING").bind(String(year)).run();
    return { rolled: false, first: true };
  }
  if (done >= year) return { rolled: false };
  // 계획: 끝내지 못한 계획이 있으면 그것부터 (새로 만들면 이미 바뀐 값에서 또 올라가요)
  let planRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'grade_roll_plan'").first();
  let plan = planRow ? JSON.parse(planRow.value) : null;
  if (!plan || !(plan.year > done)) {
    const fresh = await makePlan(env, year, ms);
    // 이미 끝낸 같은 해에는 새 계획을 놓지 않고, 진행 중인 다른 계획도 덮지 않아요.
    await env.DB.prepare(`INSERT INTO settings (key, value)
      SELECT 'grade_roll_plan', ? WHERE ${doneYear} < ?
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
      WHERE json_extract(settings.value, '$.year') <= ${doneYear}`).bind(JSON.stringify(fresh), year).run();
    planRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'grade_roll_plan'").first();
    if (!planRow) return { rolled: false };
    plan = JSON.parse(planRow.value);
  }
  if (!(plan.year > done)) return { rolled: false };
  const stmts = [];
  for (const [id, from, to] of plan.classes) stmts.push(env.DB.prepare(`UPDATE classes SET name = ? WHERE id = ? AND name = ? AND ${activePlan}`).bind(to, id, from, plan.year, plan.year));
  for (const [id, g0, g1, s0, s1] of plan.users) {
    stmts.push(env.DB.prepare(`UPDATE users SET grade = ?, school = ? WHERE id = ? AND grade IS ? AND school IS ? AND ${activePlan}`).bind(g1, s1, id, g0, s0, plan.year, plan.year));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  const result = await env.DB.batch([
    // 같은 transaction 안에서 기록을 먼저 적고 완료 연도를 마지막에 올려요.
    finishKV(env, 'grade_roll_last', JSON.stringify(plan), plan.year),
    finishKV(env, 'grade_rolled_year', String(plan.year), plan.year),
  ]);
  if (!result[1].meta.changes) return { rolled: false };
  return { rolled: true, year: plan.year, classes: plan.classes.length, users: plan.users.length };
}
