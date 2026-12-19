import { normalizeGrammarAnswer } from './answer.js';

// 정답이 없거나 합의한 형식에 어긋난 문항은 새 문제지와 스스로 연습에서 빼요.
// 이미 만든 문제지는 저장된 문항 번호로 계속 읽어요.
// 원장님 12/6: 문법 문제는 5지선다와 서술형만. 사진 글에서 뽑아 만든 2·3지선다(own.js cleanMc)는 own.js 가 여기에 넣어요.
// 새 문제지·담기·스스로 연습·저장만 한 문제지를 낼 때 빠지고, 이미 낸 숙제는 그때 담은 대로 다시 인쇄·채점돼요 (GPT #855)
// NOPICK 은 withSecond 가 다시 짤 때마다 비우고 다시 채워요(같은 ID 가 정상 문항으로 새로 쓰이면 다시 고를 수 있게, GPT #866).
// NOPICK_BANK 는 직접·내신·교재 은행을 처음 읽을 때 채워요.
export const NOPICK = new Set();
export const NOPICK_BANK = new Set();
// 새 원고는 실제 개념 하나를 담아요. 여러 개념이 담긴 이전 원고는 종전 판정을 써요.
export function ownCid(question) {
  const concepts = question[2];
  if (!Array.isArray(concepts) || !concepts.length) return '';
  if (concepts.length === 1) return concepts[0];
  const number = parseInt(String(question[0]).slice(-3), 10) || 1;
  return concepts[(number - 1) % concepts.length];
}
const CIRC5 = ['①', '②', '③', '④', '⑤'];
function requiresMultipleChoices(part) {
  if (part?.[1] !== 'choice') return false;
  const key = normalizeGrammarAnswer('choice', part[2]);
  if (!/^[1-5](?:,[1-5])+$/.test(key)) return false;
  const alternates = Array.isArray(part[3]) ? part[3] : [];
  return !alternates.some((alt) => /^[1-5]$/.test(normalizeGrammarAnswer('choice', alt)));
}
// 선택형(choice) 답 칸이 있으면 실제 보기가 ①~⑤ 다섯이어야 해요. 서술형은 그대로 (GPT #866 재검: 번호가 글 어디든 나오기만 하면 통과하던 것을 고침)
// - 줄 처음 ①부터 시작하는 마지막 보기 묶음이 있으면 그 묶음의 번호가 정확히 ①②③④⑤ 이고 보기마다 글이 있어야 해요.
// - 그런 묶음이 없으면(지문 속 다섯 밑줄, [공통 보기] 한 줄) 글 전체에서 ①~⑤ 가 한 번씩, ⑥ 이상은 없어야 해요.
const FIVE = '①②③④⑤';
export function fiveChoiceOk(txt, kp) {
  // 답 칸마다 한 번호를 골라요. 여러 보기의 조합을 나타내는 보기 하나는 사용할 수 있어요.
  if ((kp || []).some((p) => p?.[1] === 'ox' || requiresMultipleChoices(p))) return false;
  if (!(kp || []).some((p) => p && p[1] === 'choice')) return true;
  // 소문항 (1)(2) 표지를 답 칸 번호 차례대로 찾아요. '(2024)' 같은 괄호 숫자는 답 칸 번호와 달라 건너뛰어요 (GPT #866 재검)
  const t0 = String(txt || '');
  const nos = (kp || []).map((p) => String((p && p[0]) || ''));
  if (kp.length > 1 && nos.every((n) => /^\(\d+\)$/.test(n))) {
    const at = [];
    let from = 0;
    for (const n of nos) {
      const re = new RegExp(`(?:^|\\s)${n.replace(/[()]/g, '\\$&')}\\s`, 'g');
      re.lastIndex = from;
      const m = re.exec(t0);
      if (!m) { at.length = 0; break; }
      at.push(m.index);
      from = m.index + m[0].length;
    }
    if (at.length === nos.length) {
      const pre = t0.slice(0, at[0]);
      const blocks = at.map((x, i) => t0.slice(x, i + 1 < at.length ? at[i + 1] : t0.length));
      const has = (b) => /[①-⑳]/u.test(b);
      // 공통 보기 한 벌: (1) 앞에 보기가 있거나 [보기]·공통 보기 표시가 있을 때만 보기 없는 소문항이 빌려 써요
      const shared = has(pre) ? pre : (/\[보기\]|<보기>|공통 ?보기/.test(t0) ? t0.slice(t0.search(/\[보기\]|<보기>|공통 ?보기/)) : null);
      return kp.every((p, i) => !p || p[1] !== 'choice'
        || (has(blocks[i]) ? fiveBlock(blocks[i].replace(/^\s*\(\d+\)/, '')) : shared !== null && fiveBlock(shared)));
    }
  }
  return fiveBlock(txt);
}
function fiveBlock(txt) {
  const t = String(txt || '').trimEnd();
  const lines = t.split(/\r?\n/);
  const start = lines.findLastIndex((line) => /^\s*①/.test(line));
  if (start >= 0) {
    const block = lines.slice(start).join('\n');
    if ((block.match(/[①-⑳]/gu) || []).join('') !== FIVE) return false;
    return block.split(/[①-⑤]/u).slice(1).every((c) => c.replace(/<\/?u>/g, '').trim());
  }
  const all = (t.match(/[①-⑳]/gu) || []).join('');
  return all === FIVE;
}
export const canPickGrammarQuestion = (id) => id !== 'kc1-0011' && !NOPICK.has(id) && !NOPICK_BANK.has(id);
