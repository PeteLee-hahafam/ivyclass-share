// 선생님 한마디 초안 (IMPROVE 다음 할 일 6, 11/24): 보고서에 이미 보이는 숫자만으로 부모님께 드릴 말 초안을 만들어요.
// - 보고서 칸과 같은 기준(공부한 날, 과제, 평가, 단어 시험, 문법 개념)만 써요. 보고서에 없는 말은 지어내지 않아요.
// - 선생님이 고쳐 쓰는 초안이에요. 화면의 '숫자로 초안 만들기'는 한마디 칸이 비어 있을 때만 보여요.
// - 이 파일은 화면(DOM)을 쓰지 않아서 node 검사(scripts/check-report-draft.mjs)로 그대로 확인해요.
import { gradeName, KIND_SHORT } from '../listen/common.js';

const rate = (ok, total) => (total ? ok / total : null);
const pct = (x) => `${Math.round(x * 100)}%`;
export const REPORT_NOTE_LIMIT = 1200;

// 보고서 page.js 의 toneDays 와 같은 기준이에요 (월간 55%/35%, 주간 70%/40%)
function dayTone(n, per) {
  if (!n) return 'low';
  const r = n / Math.max(1, per.elapsed || per.days);
  return r >= (per.p === 'm' ? 0.55 : 0.7) ? 'great' : r >= (per.p === 'm' ? 0.35 : 0.4) ? 'good' : 'soso';
}
// 개념 이름 앞 두 개: 'A', 'B' 등
const names = (rows, max = 2) => rows.slice(0, max).map((r) => `'${r.label}'`).join(', ') + (rows.length > max ? ` 등` : '');

export function noteDraft(x, per) {
  const days = per.elapsed || per.days;
  const first = per.start;
  const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + days - 1);
  const monthDay = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const start = `${first.getFullYear()}년 ${monthDay(first)}`;
  const endYear = last.getFullYear() === first.getFullYear() ? '' : `${last.getFullYear()}년 `;
  const when = days === 1 ? start : `${start}~${endYear}${monthDay(last)}`;
  const span = `${days}일 가운데`;
  const out = [];
  // 1. 공부한 날
  const dt = dayTone(x.studyDays, per);
  if (dt === 'low') out.push(`${when}에는 강의실에서 공부한 기록이 없어요.`);
  else if (dt === 'great') out.push(`${when}에 ${span} ${x.studyDays}일을 공부하며 꾸준히 참여했어요.`);
  else if (dt === 'good') out.push(`${when}에 ${span} ${x.studyDays}일 공부했어요.`);
  else out.push(`${when}에 공부한 날이 ${span} ${x.studyDays}일이에요.`);
  // 2. 강의 과제
  const n = (x.asg || []).length;
  if (n) {
    if (x.asgDone === n) out.push(`강의 숙제 ${n}개를 모두 끝냈어요.`);
    else out.push(`강의 숙제 ${n}개 가운데 ${x.asgDone}개를 끝냈고, ${n - x.asgDone}개가 남아 있어요.`);
  }
  // 3. 평가 (주간, 월간)
  // 주간과 월간은 따로 말해요 (GPT PR607: 둘을 합친 숫자를 '월간 평가'라고 쓰던 것)
  const evs = (x.evals || []).filter((e) => e.total);
  const sumOf = (k) => evs.filter((e) => e.kind === k).reduce((a, e) => ({ ok: a.ok + e.ok, total: a.total + e.total }), { ok: 0, total: 0 });
  for (const [k, name] of [['week', '주간 평가'], ['month', '월간 평가']]) {
    const sm = sumOf(k);
    if (!sm.total) continue;
    const r = rate(sm.ok, sm.total);
    out.push(`${name}는 ${sm.total}문제 가운데 ${sm.ok}개를 맞혔어요 (${pct(r)}).${r >= 0.9 ? ' 아주 잘했어요.' : r < 0.55 ? ' 틀린 문제를 함께 다시 보겠습니다.' : ''}`);
  }
  // 4. 단어 시험
  if (x.v && x.vtest && x.vtest.total) {
    const r = rate(x.vtest.ok, x.vtest.total);
    out.push(`단어 시험 정답률은 ${pct(r)}예요.${r >= 0.9 ? ' 단어를 잘 익히고 있어요.' : r < 0.55 ? ' 틀린 단어를 다시 외우도록 챙기겠습니다.' : ''}`);
  }
  // 5. 문법 개념
  const g = x.gcon;
  if (g && g.good.length) out.push(`문법에서는 ${names(g.good)} 개념을 잘 이해하고 있어요.`);
  if (g && g.weak.length) out.push(`${names(g.weak)} 개념은 수업에서 더 연습하겠습니다.`);
  // 6. 마무리: 남은 과제나 공부한 날이 적으면 집에서의 도움을 부탁, 아니면 격려
  if ((n && x.asgDone < n) || dt === 'low' || dt === 'soso') out.push('학생 앱에서 남은 숙제와 복습을 매일 조금씩 할 수 있도록 집에서도 한 번씩 챙겨 주시면 감사하겠습니다.');
  else out.push('꾸준히 공부를 이어갈 수 있도록 응원하겠습니다.');
  return out.join(' ');
}

// 영어 레벨 (레벨테스트, src/lt/core.js LT_LEVELS 와 같은 이름): 1 초1 … 12 고3
const LV_SHORT = ['', '초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
export const lvShort = (lv) => (lv == null || Number.isNaN(+lv) ? '-' : +lv <= 0 ? '초1 전' : LV_SHORT[Math.min(12, Math.round(+lv))]);
export const LT_AREAS = [['voc', '어휘'], ['gram', '문법'], ['read', '리딩'], ['listen', '듣기'], ['write', '라이팅']];
export const mdOf = (t) => { const d = new Date(t * 1000); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
// 지난 결과와 비교한 한 줄 (종합 레벨만). 같으면 '지난번과 같아요'
export function ltChange(cur, prev) {
  if (!cur || !prev || cur.overall == null || prev.overall == null) return '';
  const d = Math.round(cur.overall) - Math.round(prev.overall);
  return d > 0 ? `지난번(${mdOf(prev.at)} ${lvShort(prev.overall)})보다 ${d === 1 ? '한' : d === 2 ? '두' : d} 단계 올랐어요`
    : d < 0 ? `지난번(${mdOf(prev.at)} ${lvShort(prev.overall)})과 비교해 ${-d === 1 ? '한' : -d === 2 ? '두' : -d} 단계 아래예요`
    : `지난번(${mdOf(prev.at)})과 같은 레벨이에요`;
}
// 선생님이 정한 교재 (레벨과 교재, api_plan.js): [[영역 이름, 교재]] 교재를 정한 영역만
export const planBooks = (plan) => (plan && plan.areas ? LT_AREAS.filter(([k]) => plan.areas[k] && plan.areas[k].book).map(([k, t]) => [t, plan.areas[k].book]) : []);

// 틀린 문항 받아쓰기 숙제 (#843, 원장님 12/4 '보고서에 몇 년 몇 월 몇 번 문제를 어떻게 했다'): 문항마다 한 줄.
// 예: '2026년 10월 고1 학평 듣기 7번 틀림 → 근거 문장 2개 받아쓰기 끝 (다시 듣기 4번, 고쳐 쓰기 1번)'. 고른 답과 대본 원문은 넣지 않아요
const testName = (d) => (d.year && d.month && d.kind !== 'passage' ? `${d.year}년 ${d.month}월 ${gradeName(d)} ${KIND_SHORT[d.kind] || ''}`.replace(/\s+/g, ' ').trim() : d.title.replace(/영어 듣기( 평가)?$/, '').trim());
export function dictHwLines(rows) {
  const out = [];
  for (const d of rows || []) {
    for (const u of d.hwq || []) {
      const what = u.m === 'k' ? `근거 문장 ${u.need}개` : u.m === 'pick' ? `고른 문장 ${u.need}개` : null;
      const how = [u.plays ? `다시 듣기 ${u.plays}번` : '', u.fixes ? `고쳐 쓰기 ${u.fixes}번` : '', u.cz ? `빈칸 채우기로 ${u.cz}개` : ''].filter(Boolean).join(', ');
      if (u.m === 'line') out.push(`${testName(d)} 듣기 ${u.nos.join('·')}번 틀림 → 대본 받아쓰기 ${u.done}/${u.need}줄${u.done >= u.need ? ' 끝' : ''}`);
      else if (u.done >= u.need) out.push(`${testName(d)} 듣기 ${u.no}번 틀림 → ${what} 받아쓰기 끝${how ? ` (${how})` : ''}`);
      else out.push(`${testName(d)} 듣기 ${u.no}번 틀림 → ${what} 가운데 ${u.done}개 받아씀${how ? ` (${how})` : ''}`);
    }
  }
  return out;
}
