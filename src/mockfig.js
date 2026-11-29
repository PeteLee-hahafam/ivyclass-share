// 기출 도표 원그림 (11/25 GPT PR592 7157269174): 막대에 숫자가 인쇄되지 않은 도표는 글로 옮기면 값을 지어내게 돼요.
// 그런 문항은 원시험지에서 도표 부분(제목·범례·축·막대)만 잘라 낸 그림을 시험 문항에 붙여 학생 풀이 화면에 보여 줘요.
// 그림은 cloud/public/assets/charts/ 에 두고(사이트와 함께 올라가요, 운영 저장소 업로드 없음), 열쇠는 '은행 exam:번호'
// 원PDF 쪽·자른 범위와 정답 근거 대조: 검토_대기/기출은행_해석교정_Claude/38묶음/설명.md (GPT 통과 7157269174)
export const MOCK_FIGS = {
  'g2/2022-03_hak:25': { src: '/assets/charts/g2_2022-03_hak_25.png', w: 900, h: 560, alt: 'How People Commute in Five Countries 막대그래프 (미국·프랑스·호주·독일·네덜란드의 자가용·대중교통·자전거 비율)' },
  'g1/2023-11_hak:25': { src: '/assets/charts/g1_2023-11_hak_25.png', w: 860, h: 511, alt: 'Global Investment in Clean Energy and Fossil Fuels, 2018-2022 막대그래프 (단위 billion US dollars)' },
};
export const figOf = (exam, no) => MOCK_FIGS[`${exam}:${no}`] || null;

// 학생에게 보내는 문항(quiz.js publicQuiz·reviewQuiz)에 남기는 그림 정보: 사이트에 함께 올린 /assets/charts/*.png 만, 정해진 칸만
// (11/25 GPT PR618 7157504834: 학생 응답에서 fig 가 빠지던 것)
export function cleanFig(f) {
  if (!f || typeof f !== 'object' || typeof f.src !== 'string' || !/^\/assets\/charts\/[\w.-]+\.png$/.test(f.src)) return null;
  const n = (v) => (Number.isInteger(v) && v > 0 && v <= 4000 ? v : null);
  return { src: f.src, w: n(f.w), h: n(f.h), alt: typeof f.alt === 'string' ? f.alt.slice(0, 300) : '' };
}
