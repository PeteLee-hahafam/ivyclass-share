// 정답 새로 담기 (12/1): 이미 낸 숙제의 객관식은 학생이 고른 번호의 뜻이 바뀌지 않게 담아요.
// - 보기 글이 그대로이고 차례만 바뀌었으면: 학생에게 낸 지문·보기 차례를 그대로 두고, 새 정답(대표 답·같이 맞는 답)과 해설의 번호를
//   같은 보기 글을 찾아 낸 때 차례로 옮겨요. 정답을 고쳤거나 허용답이 늘어도 학생이 실제로 고른 보기 글로 다시 채점돼요.
// - 보기 차례가 같으면(지문만 고침): 새로 담아요.
// - 보기 글이 바뀌었거나 같은 글의 보기가 둘 이상이거나, 보기가 문장 안에 있어 줄로 나뉘지 않는데 지문이 바뀌어 하나하나 맞출 수 없으면: 낼 때 것을 그대로 두고(점수 그대로) held 로 알려요.
// 객관식이 아닌 문항은 지금 은행 것을 새로 담아요.
const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
const optLines = (t) => String(t || '').split(/\n|\s{3,}/).map((x) => x.trim()).filter((x) => /^[①-⑩]/.test(x));
const optText = (l) => l.slice(1).trim();
const stemOf = (t) => String(t || '').split(/\n|\s{3,}/).map((x) => x.trim()).filter((x) => x && !/^[①-⑩]/.test(x)).join('\n');
const remap = (s, map) => String(s ?? '').replace(/[①-⑩]/g, (c) => (map.has(c) ? map.get(c) : c));
const isChoice = (sn) => !!(sn && sn.key && Array.isArray(sn.key[1]) && sn.key[1].some((p) => p[1] === 'choice'));
export function keepOrder(old, fresh) {
  if (!old) return { snap: fresh, held: [] };
  const out = { ...fresh };
  const held = [];
  for (const [q, n] of Object.entries(fresh)) {
    const o = old[q];
    if (!o || !n || !isChoice(o)) continue;
    if (o.txt === n.txt && JSON.stringify(o.key) === JSON.stringify(n.key)) continue;
    const ol = optLines(o.txt).map(optText);
    const nl = optLines(n.txt).map(optText);
    const same = ol.length >= 2 && ol.length === nl.length && new Set(ol).size === ol.length && [...ol].sort().join('\n') === [...nl].sort().join('\n');
    if (!same) {
      // 보기 글을 하나하나 맞출 수 없어요: 낸 때 그대로 (선생님이 따로 봐야 할 문항)
      // 보기가 문장 안에 있어 줄로 나뉘지 않는 문항(①run, ②runs …)은 지문이 바뀌면 보기를 맞춰 볼 수 없어요
      if (ol.join('\n') !== nl.join('\n') || (ol.length < 2 && o.txt !== n.txt)) {
        out[q] = o;
        held.push(q);
      }
      continue;
    }
    if (ol.join('\n') === nl.join('\n')) continue; // 차례 같음: 새로 담아요
    if (stemOf(o.txt) !== stemOf(n.txt)) {
      // 지문도 바뀌고 차례도 바뀜: 낸 때 그대로
      out[q] = o;
      held.push(q);
      continue;
    }
    const map = new Map(nl.map((t, i) => [CIRC[i], CIRC[ol.indexOf(t)]]));
    const key = n.key && [n.key[0], n.key[1].map((p) => (p[1] === 'choice' ? [p[0], p[1], remap(p[2], map), (p[3] || []).map((a) => remap(a, map)), p[4]] : p)), remap(n.key[2] || '', map), ...n.key.slice(3)];
    out[q] = { ...n, txt: o.txt, ...(n.key ? { key } : {}) };
  }
  return { snap: out, held };
}
