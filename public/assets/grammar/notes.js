// 형님 교재 자료는 공개판에 넣지 않아요. 사이트가 로그인한 사람에게 학원 열쇠로 받은 자료를 이 주소로 줘요 (src/share.js PROTECT).
// 열쇠가 없으면 이 빈 파일이 그대로 쓰여요. 손으로 고치지 마세요 (share/publish.mjs 가 만들어요)

export const NOTES = {};
export const noteText = (id) => (NOTES[id] || []).map(([h, ls]) => `[${h}]\n${ls.join('\n')}`).join('\n\n');
