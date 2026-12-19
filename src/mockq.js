// 기출 문제 은행 (11/24): 기출 문항(mock_items) 하나를 시험 문항으로 나눠요. 41~42, 43~45 같은 묶음은 문항마다 따로
// 기출 문항(mock_items) → 시험 문항 모양 [{type:'mc', area, q, text, choices, answer, why}]
import { figOf } from './mockfig.js';
const CIRC = '①②③④⑤';
const AREA_OF = [
  [/목적/, 'purpose'], [/심경|분위기/, 'infer'], [/주장/, 'gist'], [/요지/, 'gist'], [/주제/, 'topic'], [/제목/, 'title'],
  [/도표|일치|안내문/, 'detail'], [/어법/, 'grammar'], [/낱말|어휘/, 'vocab'], [/밑줄 친.*의미/, 'meaning'], [/가리키는|지칭|다른 것은/, 'refer'],
  [/요약/, 'summary'], [/빈칸/, 'blank'], [/순서/, 'order'], [/들어가기에|위치/, 'insert'], [/관계 ?없는|무관/, 'irrelevant'], [/추론|이유/, 'infer'],
];
export const areaOf = (s) => (AREA_OF.find(([re]) => re.test(s || '')) || [null, 'content'])[1];
// 정답 글 '②' 또는 '41 ⑤, 42 ⑤'
function answersOf(s) {
  const out = {};
  const pairs = [...String(s || '').matchAll(/(\d{1,2})\s*([①-⑤])/g)];
  if (pairs.length) for (const [, n, c] of pairs) out[+n] = CIRC.indexOf(c);
  else { const c = String(s || '').match(/[①-⑤]/); if (c) out[0] = CIRC.indexOf(c[0]); }
  return out;
}
export function mockQuestions(m) {
  const lines = String(m.question || '').split('\n');
  const qs = [];
  let cur = null;
  const head = /^(\d{1,2})\.\s*(.*)$/;
  for (const raw of lines) {
    const ln = raw.trim();
    const h = ln.match(head);
    if (h && +h[1] >= m.no && +h[1] <= (m.no2 || m.no)) { cur = { no: +h[1], q: h[2], extra: [], choices: [] }; qs.push(cur); continue; }
    if (!cur) continue;
    if (/^[①-⑤]/.test(ln)) {
      for (const part of ln.split(/(?=[①-⑤])/)) { const t = part.slice(1).trim(); cur.choices.push(t); }
      continue;
    }
    if (cur.choices.length && ln) { cur.choices[cur.choices.length - 1] += ` ${ln}`; continue; }
    cur.extra.push(raw);
  }
  const ans = answersOf(m.answer);
  const fig = figOf(m.exam, m.no); // 숫자 없는 도표 원그림 (mockfig.js)
  return qs.map((x) => {
    const extra = x.extra.join('\n').trim();
    const text = [extra && !m.no2 ? extra : '', m.passage, extra && m.no2 ? extra : ''].filter(Boolean).join('\n\n');
    const choices = x.choices.length === 5 ? x.choices.map((c) => c || CIRC[x.choices.indexOf(c)]) : CIRC.split('');
    const a = ans[x.no] ?? ans[0];
    return { no: x.no, type: 'mc', area: areaOf(x.q), q: x.q.replace(/\s+/g, ' ').trim(), text, choices, answer: Number.isInteger(a) && a >= 0 ? a : null, ref: m.ref || '', ...(fig ? { fig } : {}) };
  });
}
