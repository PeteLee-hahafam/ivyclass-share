// 강의 자료실: 교과서 강의, 모의고사 강의(학년, 연도, 시험 달로 나눠요), 부교재 강의(EBS 교재 같은 부교재, 11/10), 문법 강의, 구문 강의, 그 밖의 강의
// 강의는 지문이 나온 자료로 모아요 (11/10 원장님): 교과서 지문은 교과서, 모의고사 지문은 모의고사, 부교재 지문은 부교재.
// 강의 종류(내용 정리, 내신 대비, 문제 풀이)와는 따로예요. 모의고사 지문으로 만든 내신 대비 강의도 모의고사 자료실에 있어요.
// 선생님 화면(teacher.js)과 학생 화면(student.js)이 같이 써요. 자료실 id 'naesin' 은 예전 이름(교과서 내신대비 강의) 그대로예요.
// 자료실을 정하지 않은 예전 강의는 출처 글자를 읽어서 모의고사면 모의고사, EBS 교재면 부교재, 교과서면 교과서, 아니면 그 밖의 강의로 봐요.
export const SHELVES = [['naesin', '교과서 강의'], ['mock', '모의고사 강의'], ['sub', '부교재 강의'], ['grammar', '문법 강의'], ['syntax', '구문 강의'], ['other', '그 밖의 강의']];
export const SHELF_NAME = Object.fromEntries(SHELVES);
export const SHELF_SHORT = [['naesin', '교과서'], ['mock', '모의고사'], ['sub', '부교재'], ['grammar', '문법'], ['syntax', '구문'], ['other', '그 밖의']];
// 출처 글자로 부교재(EBS 교재), 교과서 강의인지 보기
const SUB_WORD = /EBS|수능\s*특강|수능\s*완성|수특|수완|올림포스|부교재/i;
const NAESIN_WORD = /교과서|본문|내신|lesson|단원|\d\s?과(?![가-힣])|천재|동아|비상|능률|ybm|지학사|미래엔|금성/i;

// 학년마다 고를 수 있는 모의고사 달 (고3 11월은 수능). 원장님이 정한 대로(11/10): 고1·고2 3, 6, 9, 10, 11월, 고3 3, 4, 6, 9, 10월과 수능
// 여기에 없는 달(예전 고3 7월)도 그 달 강의가 있으면 강의 목록 표에 칸이 생겨요
// 고3 학평: 2023년까지 4월, 2024년부터 5월에 봐요. 7월 학평도 있어요 (기출 은행 시험 목록과 맞춤)
export const MOCK_MONTHS = { 1: [3, 6, 9, 10, 11], 2: [3, 6, 9, 10, 11], 3: [3, 4, 5, 6, 7, 9, 10, 11] };
export const monthName = (grade, month) => (grade === 3 && month === 11 ? '수능' : `${month}월`);

// 출처 글자에서 모의고사 정보 읽기: '2025 고1 9월 모의고사 31번', '24년 고2 3월 학평 41~42번', '2026학년도 수능 20번', '2024 6월 모평 31번'
// 연도는 시험을 본 해예요 (2026학년도 수능과 모의평가는 2025년에 봐요)
const MOCK_WORD = /모의고사|모의평가|모평|학력평가|학평|수능|전국연합|평가원|교육청/;
const NOT_MOCK = /수능\s*특강|수능\s*완성|수특|수완|EBS/i;
export function parseMock(src) {
  const t = String(src || '').replace(/\s+/g, ' ').trim();
  if (!t || NOT_MOCK.test(t)) return null;
  let m;
  let year = null;
  if ((m = t.match(/((?:19|20)\d{2})\s*학년도/))) year = Number(m[1]) - 1;
  else if ((m = t.match(/((?:19|20)\d{2})(?=\s*(?:년|\.|\/|-|\s|$))/))) year = Number(m[1]);
  else if ((m = t.match(/(?:^|[^\d])['’‘]?(\d{2})\s*년/) || t.match(/['’‘](\d{2})(?!\d)/))) year = 2000 + Number(m[1]);
  let grade = null;
  if ((m = t.match(/고\s*([123])(?!\d)|고등(?:학교)?\s*([123])\s*학년/))) grade = Number(m[1] || m[2]);
  else if (/수능|모의평가|모평|평가원/.test(t)) grade = 3;
  let month = null;
  if (/수능/.test(t)) month = 11;
  else if ((m = t.match(/(?:^|[^\d])(1[0-2]|0?[1-9])\s*월/) || t.match(/(?:19|20)\d{2}\s*[./-]\s*(1[0-2]|0?[1-9])(?!\d)/))) month = Number(m[1]);
  let no = null;
  let no2 = null;
  if ((m = t.match(/(?:^|[^\d])(\d{1,2})\s*[~∼〜\-–]\s*(\d{1,2})\s*번/))) {
    no = Number(m[1]);
    no2 = Number(m[2]) > no ? Number(m[2]) : null;
  } else if ((m = t.match(/(?:^|[^\d])(\d{1,2})\s*번/))) no = Number(m[1]);
  const isMock = MOCK_WORD.test(t) ? !!(year || grade || month) : !!(year && grade && month);
  if (!isMock) return null;
  return { year, grade, month, no, no2 };
}

// 강의의 모의고사 정보: 새 강의에서 고른 것(options.mock)이 먼저, 없으면 출처 글자에서.
// 다만 출처에 연도와 달이 다 적혀 있는데 고른 것과 다르면 출처를 따라요 (선생님이 보고 고치는 것은 출처라서. 11/10)
// 출처에 학년이 없으면 강의 학년(고1~고3)으로 채워요
export function mockOf(l) {
  const m = l && l.options && l.options.mock;
  let out = m && typeof m === 'object' && (m.year || m.grade || m.month)
    ? { year: m.year || null, grade: m.grade || null, month: m.month || null, no: m.no || null, no2: m.no2 || null }
    : parseMock(l && l.source);
  if (out && m && typeof m === 'object') {
    const p = parseMock(l && l.source);
    if (p && p.year && p.month && (p.year !== out.year || p.month !== out.month || (p.grade && p.grade !== out.grade))) {
      out = { ...out, year: p.year, month: p.month, grade: p.grade || out.grade, ...(p.no ? { no: p.no, no2: p.no2 } : {}) };
    }
  }
  const lv = l && l.options && /^high([123])$/.exec(l.options.level || '');
  if (out && !out.grade && lv) out.grade = Number(lv[1]);
  return out;
}

// 강의 자료실 (선생님 목록은 options.shelf, 학생 목록은 shelf 로 와요)
export function shelfOf(l) {
  const s = (l && l.options && l.options.shelf) || (l && l.shelf);
  if (SHELF_NAME[s]) return s;
  if (parseMock(l && l.source)) return 'mock';
  const src = (l && l.source) || '';
  return SUB_WORD.test(src) ? 'sub' : NAESIN_WORD.test(src) ? 'naesin' : 'other';
}

// 강의 종류 꼬리표 (11/30 원장님 '모의고사 풀이 강의인지 모의고사 지문의 내신 강의인지 강의 제작 후에 구분이 가게'):
// 같은 지문으로 문제 풀이 강의와 내신 대비 강의를 따로 만들 수 있는 자료실(모의고사, 부교재)에서만 이름 앞에 [풀이]·[내신]을 붙여요.
// 이름을 쓰는 모든 곳(선생님 목록, 과제, 학생 앱, 학습 보고서)이 같은 꼬리표를 써요. 종류는 options.kind, 목록 자료는 kind(보고서는 lkind)로 와요
export const KIND_TAG = { hs_mock: '풀이', hs_naesin: '내신', hs_text: '내신', hs_variant: '변형', ms_naesin: '내신', ms_text: '내신' };
const optsOf = (l) => {
  const o = l && l.options;
  if (o && typeof o === 'object') return o;
  try {
    return o ? JSON.parse(o) || {} : {};
  } catch {
    return {};
  }
};
export const KIND_TAG_CLS = { 풀이: 's', 내신: 'n', 변형: 'v' };   // 색 칸 (styles.css .kd)
export const lecKindOf = (l) => optsOf(l).kind || (l && (l.kind || l.lkind)) || '';
export function lecKindTag(l) {
  const t = KIND_TAG[lecKindOf(l)];
  if (!t) return '';
  const sh = shelfOf({ ...l, options: optsOf(l) });
  return sh === 'mock' || sh === 'sub' ? t : '';
}
// 꼬리표의 긴 이름 (마우스를 올리면 보여요): 모의고사는 '모의고사 풀이 강의', 부교재는 '문제 풀이 강의'
export const kindTagTitle = (l) => {
  const t = lecKindTag(l);
  return t === '풀이' ? `${shelfOf({ ...l, options: optsOf(l) }) === 'mock' ? '모의고사' : '문제'} 풀이 강의` : t === '내신' ? '지문으로 만든 내신 대비 강의' : t === '변형' ? '수능형 변형 강의' : '';
};

export const noText = (m) => (m && m.no ? (m.no2 ? `${m.no}~${m.no2}번` : `${m.no}번`) : '');
// '31', '31번', '41~42', '41-42번' → { no, no2 }
export function parseNo(text) {
  const m = String(text || '').match(/(\d{1,2})(?:\s*[~∼〜\-–]\s*(\d{1,2}))?/);
  if (!m) return { no: null, no2: null };
  const no = Number(m[1]);
  const no2 = m[2] && Number(m[2]) > no ? Number(m[2]) : null;
  return no >= 1 && no <= 50 ? { no, no2: no2 && no2 <= 50 ? no2 : null } : { no: null, no2: null };
}

// 시험 이름: '2025년 고1 9월 모의고사', 수능은 '2026학년도 수능'
export function examName(m) {
  if (!m) return '';
  if (m.grade === 3 && m.month === 11) return m.year ? `${m.year + 1}학년도 수능` : '수능';
  return [m.year && `${m.year}년`, m.grade && `고${m.grade}`, m.month && `${m.month}월`, '모의고사'].filter(Boolean).join(' ');
}
// 출처로 쓰는 글: '2025년 고1 9월 모의고사 31번', '2026학년도 수능 31번' (11/10부터 연도에 '년'을 붙여요)
export function mockSource(m) {
  if (!m) return '';
  const no = noText(m);
  if (m.grade === 3 && m.month === 11) return [m.year ? `${m.year + 1}학년도 수능` : '수능', no].filter(Boolean).join(' ');
  return [m.year && `${m.year}년`, m.grade && `고${m.grade}`, m.month && `${m.month}월`, '모의고사', no].filter(Boolean).join(' ');
}
// 두 모의고사 정보가 같은 시험, 같은 문항인지 (출처 글자를 고른 대로 바꿔도 되는지 볼 때)
export const sameMock = (a, b) => !!a && !!b && ['year', 'grade', 'month', 'no', 'no2'].every((k) => (a[k] || null) === (b[k] || null));
