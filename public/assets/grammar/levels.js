// 개념별 숙달도 단계 (11/11 원장님 '매쓰홀릭처럼 숙달된 건 잘됐는지 구분할 수 있게'): 선생님 화면(반 → 문법), 학습 보고서, 학생 화면이 같은 기준을 써요.
// 학생마다, 개념마다 맞힌 비율만이 아니라 '믿을 만한 숙달인지'를 다섯 단계로 나눠요. 찍기 의심 문항(0028)은 맞힌 것으로 치지 않아요.
//  - 완전 숙달(firm): 숙달이고, 서로 다른 날에 맞혔어요 (며칠 뒤에도 기억해요)
//  - 숙달(ok): 4문항 이상, 확실히 맞힌 비율 80% 이상, 최근 세 문항을 모두 맞혔고, 쓰는 문항을 맞혔거나 고르는 문항을 6개 넘게 풀었어요
//  - 확인 필요(check): 맞힌 비율은 80% 이상이지만 근거가 약해요 (문항이 적음, 고르는 문항으로만 맞힘, 빨리 고른 문항, 최근에 틀림)
//  - 연습 중(work): 50% 이상, 취약(weak): 50% 아래, 문항 적음(few): 한 문항뿐
export const LEVELS = { firm: ['완전 숙달', '●'], ok: ['숙달', '○'], check: ['확인 필요', '△'], work: ['연습 중', '−'], weak: ['취약', '✕'], few: ['문항 적음', '◦'] };
export const LEVEL_ORDER = ['weak', 'work', 'check', 'few', 'ok', 'firm'];
export const PICK_KINDS = ['choice', 'ox', 'count'];

// ev: 한 학생이 한 개념에서 푼 기록 [{ok, solid, pick, day}] (낸 차례대로).
// ok 맞힘, solid 찍기 의심이 아닌 맞힘, pick 고르기만 하는 문항인지(모르면 null), day 낸 날(한국 날짜 번호)
export function levelOf(ev) {
  const n = ev.length;
  if (!n) return null;
  const o = ev.filter((e) => e.ok).length;
  const solid = ev.filter((e) => e.solid).length;
  const prod = ev.filter((e) => e.solid && e.pick === false).length;
  const pickN = ev.filter((e) => e.pick !== false).length;
  const days = new Set(ev.filter((e) => e.solid).map((e) => e.day)).size;
  const lastOk = ev.slice(-3).every((e) => e.solid);
  const out = { n, o, solid, days, pct: Math.round((solid / n) * 100), why: '' };
  if (n < 2) return { ...out, lv: 'few', why: '한 문항만 풀었어요' };
  if (solid / n >= 0.8 && n >= 4 && lastOk && (prod > 0 || pickN >= 6)) return { ...out, lv: days >= 2 ? 'firm' : 'ok', why: days >= 2 ? `서로 다른 ${days}일에 맞혔어요` : '하루에 맞혔어요. 다른 날 한 번 더 맞히면 완전 숙달이에요' };
  if (o / n >= 0.8) {
    const why = [n < 4 ? `문항이 적어요(${n}문항)` : '', solid < o ? `읽기 어려울 만큼 빨리 고른 문항 ${o - solid}개` : '', prod === 0 && pickN < 6 ? '고르는 문항으로만 맞혔어요' : '', !lastOk ? '최근에 틀렸어요' : ''].filter(Boolean);
    return { ...out, lv: 'check', why: `맞혔지만 근거가 약해요: ${why.join(', ')}` };
  }
  return { ...out, lv: o / n >= 0.5 ? 'work' : 'weak', why: '' };
}

// 한 문항의 채점 [1, 0, ..] → 'o' 맞음, 'x' 틀림, '' 아직 (선생님이 볼 것이 남았거나 안 풂)
export const markState = (m) => (!Array.isArray(m) || !m.length || m.includes(-1) ? '' : m.every((x) => x === 1) ? 'o' : 'x');

// 서버가 준 반 기록(/api/admin/gr/asg/marks?cs=1 의 marks, qs)으로 학생 → 개념 → 푼 기록을 만들어요 (문법 자료를 받지 않아도 돼요).
// 기록마다 at(낸 때)도 넣어요. until 이 있으면 그 전에 낸 것만
export function eventsFromMarks(marks, qs, until = 0) {
  const Q = new Map();
  for (const r of qs || []) {
    let cs = [];
    try {
      cs = JSON.parse(r.cs || '[]') || [];
    } catch {
      /* 개념을 모르는 문항 */
    }
    if (Array.isArray(r.variants)) {
      const byAssignment = new Map();
      for (const variant of r.variants) {
        const item = { cs: variant.cs || [], pick: variant.pick == null ? null : !!variant.pick };
        for (const id of variant.assignments) byAssignment.set(id, item);
      }
      Q.set(r.qid, { byAssignment });
    } else {
      Q.set(r.qid, { cs: Array.isArray(cs) ? cs : [], pick: r.pick == null ? null : !!r.pick });
    }
  }
  const out = new Map();
  const rows = (marks || []).filter((r) => r.submitted_at && (!until || r.submitted_at < until)).sort((a, b) => a.submitted_at - b.submitted_at);
  for (const r of rows) {
    let mk = {};
    let f = null;
    try {
      mk = JSON.parse(r.marks || '{}') || {};
      f = r.flags ? JSON.parse(r.flags) : null;
    } catch {
      continue;
    }
    const sus = new Set((f && f.s) || []);
    const day = Math.floor((r.submitted_at + 9 * 3600) / 86400);
    if (!out.has(r.user_id)) out.set(r.user_id, new Map());
    const m = out.get(r.user_id);
    for (const q of Object.keys(mk)) {
      const st = markState(mk[q]);
      const meta = Q.get(q);
      const item = meta?.byAssignment ? meta.byAssignment.get(r.asg_id) : meta;
      if (!st || !item) continue;
      for (const c of item.cs) {
        if (!m.has(c)) m.set(c, []);
        m.get(c).push({ ok: st === 'o', solid: st === 'o' && !sus.has(q), pick: item.pick, day, at: r.submitted_at });
      }
    }
  }
  return out;
}
