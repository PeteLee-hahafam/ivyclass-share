// 단어와 문장 자료 (기출 어휘, 강의 단어 견본). 자료 자체는 강의실 보관함(R2 voca/cc/library.json)에 있고
// 단어 화면을 열 때 setLibrary 로 채워요 (공개판에는 자료가 들어가지 않아요)
// 단어 하나: { en, pos(v n a ad phr), ko(짧은 뜻, 보기에 씀), kl(긴 뜻), f(75회 중 출현 회차), sen(기출 문장), src(출처), form(문장 속 꼴), tr(해석), syn, ant }
// kind: day(기출 어휘) | lecture(강의 자료) | mine(선생님이 넣은 자료)   track: 's' 문장 (없으면 단어장)
export const LIBRARY = [];
export function setLibrary(list) {
  if (Array.isArray(list)) LIBRARY.splice(0, LIBRARY.length, ...list);
}
export const isSent = (set) => !!set && set.track === 's';

export const POS = { v: '동사', n: '명사', a: '형용사', ad: '부사', phr: '숙어' };
