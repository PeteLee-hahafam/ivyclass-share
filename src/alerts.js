// 안 끝낸 숙제 경고: 학생 앱을 열 때 띄우는 경고 창과 휴대폰 앱 알림이 같은 기준과 글을 써요.
// 끝냄은 선생님 과제 화면과 같아요: 강의를 시청 기준만큼 보고, 숙제가 있으면 숙제까지 낸 것 (확인 문제는 점수 참고만)
// 경고할 것: 마감이 지났거나(late) 하루 반 안에 마감인 과제 중 아직 안 끝낸 것. 마감이 없는 과제와 선생님이 목록에서 지운 과제는 빼요

const DAY = 86400;
const KST = 9 * 3600;
// 곧 마감: 오후 6시 알림이 다음 날 밤 마감('내일까지예요')까지 알려 주도록 하루 반
export const SOON = 36 * 3600;
// 매일 앱 알림은 마감이 지나고 일주일까지만 보내요 (경고 창은 끝낼 때까지 계속 보여요)
export const PUSH_LATE_DAYS = 7;

const kstDay = (ts) => Math.floor((ts + KST) / DAY);

// '마감이 어제였어요', '오늘까지예요', '11월 3일까지예요'
export function dueText(due, t) {
  const d = kstDay(due) - kstDay(t);
  if (due < t) return d === 0 ? '마감 시간이 지났어요' : d === -1 ? '마감이 어제였어요' : `마감이 ${-d}일 지났어요`;
  if (d === 0) return '오늘까지예요';
  if (d === 1) return '내일까지예요';
  const k = new Date((due + KST) * 1000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일까지예요`;
}

// 아직 할 것: '강의를 42%까지 봤어요', '숙제를 아직 안 냈어요'
export function needText(a) {
  if (a.watch && a.hw) return a.percent > 0 ? `강의를 ${a.percent}%까지 봤고 숙제도 내야 해요` : '강의를 아직 안 봤고 숙제도 내야 해요';
  if (a.watch) return a.percent > 0 ? `강의를 ${a.percent}%까지 봤어요` : '강의를 아직 안 봤어요';
  return '숙제를 아직 안 냈어요';
}

// 학생 한 명의 강의 목록(api_student.js studentLectures)에서 경고할 과제를 마감 차례로 골라요
export function alertsOf(lectures, t) {
  const out = [];
  for (const l of lectures || []) {
    if (!l.due_at || l.closed) continue;
    const watch = !l.completed_at;
    const hw = l.hw_n > 0 && l.hw_score === null;
    if (!watch && !hw) continue;
    if (l.due_at - t > SOON) continue;
    const a = { id: l.id, title: l.title, source: l.source || '', due_at: l.due_at, late: l.due_at < t, watch, hw, percent: l.percent || 0 };
    a.due_text = dueText(l.due_at, t);
    a.need_text = needText(a);
    out.push(a);
  }
  return out.sort((a, b) => a.due_at - b.due_at);
}

// 매일 앱 알림에 넣을 것: 곧 마감이거나, 마감이 지난 지 일주일 안
export const pushable = (list, t) => list.filter((a) => !a.late || t - a.due_at < PUSH_LATE_DAYS * DAY);

// 눌렀을 때 열 화면: 강의를 다 봤으면 숙제, 아니면 강의. 문법, 듣기, 단어 시험, 시험은 그 화면(homework.js otherAlerts 의 url)
const openUrl = (a) => a.url || (a.watch ? `/#/watch/${a.id}` : `/#/hw/${a.id}`);

// 매일 앱 알림 (학생 휴대폰에 카톡처럼 떠요). voc: 오늘의 단어도 아직 안 했으면 한 줄 더해요
export function pushMessage(list, voc = false) {
  const a = list[0];
  const more = voc ? ' 오늘의 단어도 남았어요.' : '';
  if (list.length === 1) {
    return { title: a.late ? '마감이 지난 숙제가 있어요' : '숙제 마감이 다가와요', body: `「${a.title}」 ${a.due_text}. ${a.need_text}.${more}`, url: openUrl(a), tag: 'hw' };
  }
  const late = list.filter((x) => x.late).length;
  const head = list.slice(0, 2).map((x) => `「${x.title}」 ${x.due_text}.`).join(' ');
  return {
    title: late ? `마감이 지난 숙제가 ${late}개 있어요` : `마감이 다가오는 숙제가 ${list.length}개 있어요`,
    body: `${head}${list.length > 2 ? ` 그 밖에 ${list.length - 2}개가 더 남았어요.` : ''}${more} 지금 끝내 볼까요?`,
    url: '/#/',
    tag: 'hw',
  };
}

// 숙제는 없고 오늘의 단어(아이비 보카마스터)만 남았을 때
export const vocaMessage = () => ({ title: '오늘의 단어가 남았어요', body: '오늘 배울 단어와 복습할 단어가 기다려요. 지금 해 볼까요?', url: '/#/voca', tag: 'voca' });

// 선생님이 과제 화면에서 보내는 알림 (마감 전이어도 보내요)
// row: 선생님 과제 현황의 안 끝낸 학생 한 줄 (api_admin.js classStats), hasHw: 이 강의에 숙제가 있는지
export function teacherMessage(lec, due, row, hasHw, t) {
  const a = { id: lec.id, watch: !row.watched, hw: hasHw && !row.hw, percent: row.percent || 0 };
  const when = due ? dueText(due, t) : '마감은 따로 없어요';
  return { title: '선생님이 보낸 숙제 알림', body: `「${lec.title}」 ${when}. ${needText(a)}.`, url: openUrl(a), tag: `hw-${lec.id}` };
}
