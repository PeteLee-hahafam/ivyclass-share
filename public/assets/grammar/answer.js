// 학생 제출과 오답 노트에서 같은 기준으로 정답을 비교해요.
export function normalizeGrammarAnswer(kind, value) {
  const raw = String(value ?? '');
  // ③④는 선택지 두 개예요. 숫자로 바꾸기 전에 선지 경계를 남겨요.
  const source = kind === 'choice' ? raw.replace(/[①-⑩]/gu, ' $& ') : raw;
  let text = source.normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
  if (kind === 'choice' || kind === 'count') {
    const numbers = [...new Set(text.match(/\d+/g) || [])].sort();
    return numbers.length ? numbers.join(',') : text.replace(/[^\p{L}\p{N}]+/gu, '');
  }
  if (kind === 'ox') {
    text = text.replace(/○/g, 'o').replace(/[×✕]/g, 'x');
    const mark = text.match(/[ox]/);
    return mark ? mark[0] : text.trim();
  }
  return text.replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
}
