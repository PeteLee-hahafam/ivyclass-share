// 확인 문제: 강의를 듣고 푸는 문제 (1.2.0 엔진부터 객관식 25문항, 예전에 만든 문제는 객관식 20 + 서술형 5). 학원 PC 엔진이 만들고 사이트가 채점해요.
// lectures.quiz 에는 정답까지 들어 있어요. 학생에게는 publicQuiz 로 정답을 빼고 보내고, 낸 뒤에만 정답과 해설을 보여 줘요.
import { str, int, now, safeParse, HttpError } from './util.js';
import { cleanFig } from './mockfig.js';

export const QUIZ_AREAS = ['vocab', 'grammar', 'translate', 'content', 'variant'];
export const SA_KINDS = ['word', 'fix', 'form', 'blank', 'refer'];
export const MARKS = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ'];

// 채점 결과 값: 1 맞음, 0 틀림 (자동) / 2 맞음, 3 틀림 (선생님이 바꿈)
export const isOk = (r) => r === 1 || r === 2;

export function readQuiz(raw) {
  const q = safeParse(raw, null);
  return q && Array.isArray(q.items) && q.items.length ? q : null;
}

// 엔진이 보낸 문제를 정리해요. 모양이 틀린 문항은 빼요.
export function cleanQuiz(x) {
  const o = x && typeof x === 'object' ? x : {};
  const list = Array.isArray(o.items) ? o.items.slice(0, 40) : [];
  const mc = [];
  const sa = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const base = {
      area: QUIZ_AREAS.includes(it.area) ? it.area : 'content',
      q: str(it.q, 400),
      text: str(it.text, 1500),
      why: str(it.why, 600),
      ref: str(it.ref, 60),
    };
    if (!base.q) continue;
    if (it.type === 'mc') {
      const choices = (Array.isArray(it.choices) ? it.choices : []).slice(0, 5).map((c) => str(c, 240)).filter(Boolean);
      const answer = int(it.answer, -1);
      if (choices.length < 4 || answer < 0 || answer >= choices.length) continue;
      mc.push({ type: 'mc', ...base, choices, answer });
    } else if (it.type === 'sa') {
      const answer = str(it.answer, 120);
      if (!answer) continue;
      const kind = SA_KINDS.includes(it.kind) ? it.kind : 'word';
      const item = {
        type: 'sa',
        kind,
        ...base,
        answer,
        accept: (Array.isArray(it.accept) ? it.accept : []).slice(0, 8).map((a) => str(a, 120)).filter(Boolean),
        hint: str(it.hint, 120),
      };
      if (kind === 'fix') {
        if (!MARKS.includes(it.mark)) continue; // 고칠 곳 기호가 없으면 채점할 수 없어요
        item.mark = it.mark;
      }
      sa.push(item);
    }
  }
  const items = [...mc, ...sa].map((it, i) => ({ no: i + 1, ...it }));
  return { v: 1, ver: now(), made_by: str(o.generated_by, 60), items };
}

export function quizInfo(q) {
  if (!q) return null;
  return { ver: q.ver, n: q.items.length, mc: q.items.filter((x) => x.type === 'mc').length, sa: q.items.filter((x) => x.type === 'sa').length };
}

// 학생이 풀 때 보는 문제 (정답, 허용 답, 해설 없이)
export function publicQuiz(q) {
  return {
    ver: q.ver,
    items: q.items.map((it) => {
      const o = { no: it.no, type: it.type, area: it.area, q: it.q, text: it.text };
      const fig = cleanFig(it.fig); // 기출 도표 원그림 (mockfig.js). 정답·해설·출처는 제출 전에 그대로 감춰요
      if (fig) o.fig = fig;
      if (it.type === 'mc') o.choices = it.choices;
      else {
        o.kind = it.kind;
        o.hint = it.hint;
      }
      return o;
    }),
  };
}

// ---------------------------------------------------------------- 본문이 딸리지 않은 서술형 (12/15 학생 신고)
// "본문에서 찾아 쓰시오"인데 문항의 text 에 답이 될 말이 없으면 학생은 풀 수 없어요.
// 그런 문항에는 강의 지문에서 답이 들어 있는 문장 하나를 ctx 로 딸려 보내요.
// 붙이지 않는 때 (GPT #1143): ① 그 문장이 문항 자체를 되돌려 놓을 때(원문에 빈칸만 뚫은 문항) ② 같은 묶음의 다른 문항이 그 문장을 바꿔서 낸 때(어법 고치기, 형태 바꾸기, 빈칸: 답이 보임)
const PASSAGE_KINDS = ['word', 'blank', 'refer'];
const plainEn = (t) => ` ${String(t ?? '').normalize('NFKC').toLowerCase().replace(/[‘’`´]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim()} `;
const toks = (t) => plainEn(t).trim().split(' ').filter(Boolean);
const okWords = (it) => [...new Set([it.answer, ...(it.accept || [])].map((x) => plainEn(x).trim()).filter(Boolean).flatMap((x) => [x, x.replace(/^(the|a|an) /, '')]))].filter(Boolean);
const holds = (text, words) => {
  const t = plainEn(text);
  return words.some((w) => t.includes(` ${w} `));
};
// 문장의 낱말 가운데 text 에도 있는 비율
const overlap = (sent, text) => {
  const a = toks(sent);
  const b = new Set(toks(text));
  return a.length ? a.filter((w) => b.has(w)).length / a.length : 0;
};
// 서술형 문항의 text 를 정답으로 되돌린 글: 형태 바꾸기 ( fly ) → flies, 빈칸 _____ → 답, 어법 고치기 ⓒ__was__ → 고친 말
const restored = (x) => {
  const t = String(x.text || '');
  if (x.type !== 'sa' || !x.answer) return t;
  if (x.kind === 'form') return t.replace(/\(\s*[^()]{1,40}\s*\)/, ` ${x.answer} `);
  if (x.kind === 'blank') return t.replace(/_{3,}/, ` ${x.answer} `);
  if (x.kind === 'fix' && x.mark) return t.replace(new RegExp(`${x.mark}\\s*__[^_]+__`), ` ${x.answer} `).replace(/__/g, '').replace(/[ⓐ-ⓔ]/g, ' ');
  return t;
};
const SAYS_FIND = /(위\s*글|윗글|본문|지문)[^.?!]*(찾아|찾으|골라|고르)/;

export function needsPassage(it) {
  if (!it || it.type !== 'sa' || !PASSAGE_KINDS.includes(it.kind)) return false;
  const words = okWords(it);
  if (!words.length || holds(it.text, words)) return false;
  if (it.kind !== 'blank') return true;
  // 빈칸은 글에서 찾아 쓰라고 한 것만 (문맥으로 채우거나 형태를 바꿔 쓰는 빈칸은 본문이 없어도 돼요)
  const say = `${it.q || ''} ${it.hint || ''}`;
  // '알맞은 형태로', '형태를 바꿔'는 형태 바꾸기라서 빼고, '형태를 바꾸지 말고', '형태 그대로'는 찾아 쓰기예요
  return SAYS_FIND.test(say) && !/알맞은\s*형태|형태(로|를)?\s*(바꿔|바꾸어|고쳐)/.test(say);
}

export function lectureSentences(l) {
  const sc = safeParse(l && l.script, null);
  const ss = sc && Array.isArray(sc.sentences) ? sc.sentences.map((x) => str(x && x.en, 2000)).filter(Boolean) : [];
  if (ss.length) return ss;
  const p = String((l && l.passage) || '').replace(/\s+/g, ' ').trim();
  return p ? (p.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || []).map((x) => x.trim()).filter(Boolean) : [];
}

// 붙일 문장 고르기.
// why: '' 붙임 / 'none' 쓸 수 있는 근거 범위(지문, 빈칸은 ref 문장)에 답이 없음 / 'self' 원문에 빈칸만 뚫은 문항(그 문장을 보여 주면 베껴 쓰기) / 'clash' 다른 문항의 답을 가릴 수 없음
// how(붙였을 때): 'plain' 문장 그대로 / 'masked' 다른 문항이 묻는 낱말을 ▢▢▢ 로 가림
// self·none·clash 는 화면에서 메울 수 없어서 선생님이 봐야 하는 문항이에요 (GPT #1146: 앞뒤 문장만 주는 것은 근거가 되지 않음)
export const CTX_MASK = '▢▢▢';
const shownText = (x) => String(x.text || '').replace(/__/g, '').replace(/[①-⑤ⓐ-ⓔ]/g, ' ');
// 다른 문항 x 가 이 문장에서 감춘 것. null: 부딪치지 않음(관계없거나 문장을 그대로 실음)
// words: 문장 낱말 가운데 x 의 글에 없는 것, span: x 의 정답 낱말들(자리를 아는 서술형: 빈칸·형태·어법 고치기)
function hiddenBy(en, x) {
  if (!x || !x.text) return null;
  const shown = shownText(x);
  if (plainEn(shown).includes(plainEn(en))) return null;
  // 관계있는 문장인가: x 를 정답으로 되돌린 글에 이 문장이 있거나, 되돌린 글의 한 문장(세 낱말 이상)이 이 문장의 일부이거나, 낱말이 70% 넘게 겹치거나
  const back = restored(x);
  const partOf = (back.match(/[^.!?]+/g) || []).some((r) => toks(r).length >= 3 && plainEn(en).includes(plainEn(r)));
  if (!plainEn(back).includes(plainEn(en)) && !partOf && overlap(en, x.text) < 0.7) return null;
  // (A) [ who / which ] 처럼 고르게 한 곳은 보이는 낱말로 치지 않아요
  const vis = new Set(toks(shown.replace(/\[[^\]]*\/[^\]]*\]|\([^)]*\/[^)]*\)/g, ' ')));
  const span = x.type === 'sa' && ['blank', 'form', 'fix'].includes(x.kind) ? toks(x.answer) : [];
  return { words: toks(en).filter((w) => !vis.has(w)), span };
}

export function pickPassage(it, sents, others = []) {
  const words = okWords(it);
  const all = sents.map((en, i) => (holds(en, words) ? i : -1)).filter((i) => i >= 0);
  if (!all.length) return { ctx: '', why: 'none' };
  // ref 가 문장 번호를 적었고 그 안에 답이 있으면 그 문장만 봐요. 같은 낱말이 든 다른 문장은 근거가 아니에요 (GPT #1144·#1146)
  const m = /(\d+)(?:\s*[~-]\s*(\d+))?\s*번/.exec(String(it.ref || ''));
  const inRef = m ? all.filter((i) => i >= int(m[1]) - 1 && i <= int(m[2] || m[1]) - 1) : [];
  // 본문에서 찾아 쓰는 빈칸인데 문장 번호를 적어 놓고 그 문장에 답이 없으면: 다른 문장으로 넘어가지 않아요 (근거와 답이 어긋난 문항, GPT #1146)
  // 가리키는 말은 대상이 앞 문장에 있는 것이 보통이고 단어 쓰기는 ref 가 느슨해서, 이 제한은 빈칸에만 둬요
  if (m && !inRef.length && it.kind === 'blank') return { ctx: '', why: 'none' };
  const hits = inRef.length ? inRef : all;
  const own = String(it.text || '');
  const mine = new Set(words.flatMap((w) => w.split(' ')));
  // 원문에 빈칸만 뚫은 문항 (낱말 차례까지 같은 것만. 차례를 바꿔 쓴 요약문은 찾아 쓰기 문항이에요)
  const filled = /_{3,}/.test(own) ? plainEn(own.replace(/_{3,}/g, ` ${it.answer} `)) : '';
  const self = (en) => !!filled && (filled.includes(plainEn(en)) || plainEn(en).includes(filled));
  // 원문 빈칸이면 같은 낱말이 든 다른 문장으로 넘어가지 않아요
  if (all.some((i) => self(sents[i]))) return { ctx: '', why: 'self' };
  // 이 문장을 보여 줄 수 있나: 다른 문항이 바꿔 낸 문장이면 그 문항이 묻는 낱말을 낱말마다 가려요.
  // 못 보여 주는 때 (null): 가릴 것을 못 찾음, 내 답을 가려야 함, 가린 낱말이 문장의 40% 를 넘음
  const view = (en) => {
    // 찾기와 가리기를 같은 글자로 해요 (ﬂ 같은 합자, 굽은 따옴표)
    const base = String(en).normalize('NFKC').replace(/[‘’`´]/g, "'");
    const parts = [...base.matchAll(/[A-Za-z0-9']+/g)].map((t) => ({ w: t[0].toLowerCase(), at: t.index, len: t[0].length }));
    const hide = new Array(parts.length).fill(false);
    for (const x of others) {
      if (x === it) continue;
      const h = hiddenBy(en, x);
      if (!h) continue;
      let n = 0;
      // 정답 자리를 아는 문항(빈칸·형태·어법 고치기): 정답 구간을 통째로 가려요 (x 의 다른 곳에 같은 낱말이 있어도 새지 않게)
      for (let k = 0; h.span.length && k + h.span.length <= parts.length; k++) {
        if (h.span.every((w, j) => parts[k + j].w === w)) {
          h.span.forEach((_, j) => { hide[k + j] = true; });
          n++;
        }
      }
      // 구간을 못 찾았거나 자리를 모르는 문항(객관식 등): x 의 글에 없는 낱말을 모두 가려요
      if (!n) {
        parts.forEach((t, k) => {
          if (h.words.includes(t.w)) { hide[k] = true; n++; }
        });
      }
      if (!n) return null;
    }
    const count = hide.filter(Boolean).length;
    if (!count) return { text: en, masked: 0 };
    if (parts.some((t, k) => hide[k] && mine.has(t.w))) return null;
    if (count > parts.length * 0.4) return null;
    let out = '';
    let pos = 0;
    parts.forEach((t, k) => {
      if (!hide[k]) return;
      out += base.slice(pos, t.at) + CTX_MASK;
      pos = t.at + t.len;
    });
    return { text: out + base.slice(pos), masked: count };
  };
  const cands = hits.map((i) => ({ i, v: view(sents[i]) })).filter((c) => c.v);
  if (!cands.length) return { ctx: '', why: 'clash' };
  // 가리지 않아도 되는 문장 먼저. 그 안에서 (가리키는 말) 대명사 문장 바로 앞쪽 → 첫 문장
  const pool = cands.some((c) => !c.v.masked) ? cands.filter((c) => !c.v.masked) : cands;
  let c;
  if (it.kind === 'refer' && own) {
    const at = sents.map((en, i) => [overlap(en, own), i]).sort((x, y) => y[0] - x[0])[0];
    if (at && at[0] >= 0.7) c = [...pool].reverse().find((x) => x.i <= at[1]);
  }
  c = c || pool[0];
  return { ctx: c.v.text, why: '', how: c.v.masked ? 'masked' : 'plain' };
}
export const passageFor = (it, sents, others) => pickPassage(it, sents, others).ctx;

// pubItems: 학생에게 보낼 문항(items 와 차례가 같음), items: 정답이 든 원래 문항(한 묶음 전체), lidOf: 문항 → 강의 번호
export async function attachPassages(env, pubItems, items, lidOf) {
  const need = [];
  items.forEach((it, i) => {
    const lid = needsPassage(it) ? int(lidOf(it)) : 0;
    if (lid) need.push([i, lid]);
  });
  if (!need.length) return pubItems;
  const ids = [...new Set(need.map((x) => x[1]))];
  const sents = new Map();
  // 강의가 많은 시험도 빠짐없이: 50개씩 나눠 읽어요
  for (let k = 0; k < ids.length; k += 50) {
    const part = ids.slice(k, k + 50);
    const { results } = await env.DB.prepare(`SELECT id, script, passage FROM lectures WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
    for (const l of results) sents.set(l.id, lectureSentences(l));
  }
  for (const [i, lid] of need) {
    const p = pickPassage(items[i], sents.get(lid) || [], items);
    if (p.ctx && pubItems[i]) pubItems[i].ctx = p.ctx;
  }
  return pubItems;
}

// 서술형 답 비교: 대소문자, 앞뒤 따옴표·마침표, 띄어쓰기 차이는 봐줘요
export function normAns(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'(\[]+|["')\].,!?;:]+$/g, '')
    .trim();
}

function fixText(t) {
  // "was → were", "ⓒ were" 처럼 써도 고친 말만 봐요
  let s = String(t ?? '');
  const arrow = s.search(/→|->|=>/);
  if (arrow >= 0) s = s.slice(arrow).replace(/^(→|->|=>)/, '');
  return s.replace(/^[ⓐⓑⓒⓓⓔ]\s*/, '');
}

// 학생이 낸 답을 문항 모양에 맞게 정리해요
export function cleanAnswer(it, a) {
  if (it.type === 'mc') {
    const n = int(a, -1);
    return n >= 0 && n < it.choices.length ? n : null;
  }
  if (it.kind === 'fix') {
    const o = a && typeof a === 'object' ? a : { m: '', t: a };
    const m = MARKS.includes(o.m) ? o.m : '';
    const t = str(o.t, 120);
    return m || t ? { m, t } : null;
  }
  const t = str(a, 120);
  return t || null;
}

// 본문에서 찾아 쓰는 답(단어, 빈칸, 가리키는 말)은 앞의 관사(the, a, an) 차이도 봐줘요
const noArticle = (s) => s.replace(/^(the|a|an) /, '');

export function autoGrade(it, a) {
  if (a === null || a === undefined) return 0;
  if (it.type === 'mc') return a === it.answer ? 1 : 0;
  const ok = new Set([it.answer, ...(it.accept || [])].map(normAns).filter(Boolean));
  if (it.kind === 'fix') return a.m === it.mark && ok.has(normAns(fixText(a.t))) ? 1 : 0;
  const mine = normAns(a);
  if (ok.has(mine)) return 1;
  if (['word', 'blank', 'refer'].includes(it.kind) && [...ok].some((x) => noArticle(x) === noArticle(mine))) return 1;
  return 0;
}

export function gradeAll(q, answers) {
  const list = Array.isArray(answers) ? answers : [];
  const clean = q.items.map((it, i) => cleanAnswer(it, list[i]));
  const results = q.items.map((it, i) => autoGrade(it, clean[i]));
  return { answers: clean, results, score: results.filter(isOk).length, total: q.items.length };
}

// 낸 뒤에 보는 문제: 정답과 해설까지
export function reviewQuiz(q) {
  return {
    ver: q.ver,
    items: q.items.map(({ no, type, area, kind, q: qq, text, choices, answer, accept, mark, hint, why, ref, fig }) => {
      const f = cleanFig(fig);
      return { no, type, area, kind, q: qq, text, choices, answer, accept, mark, hint, why, ref, ...(f ? { fig: f } : {}) };
    }),
  };
}

export function attemptOut(r) {
  if (!r) return null;
  return {
    id: r.id,
    score: r.score,
    total: r.total,
    created_at: r.created_at,
    answers: safeParse(r.answers, []),
    results: safeParse(r.results, []),
  };
}

// 학생 답안 저장 (확인 문제 quiz, 숙제 hw): 채점에 쓴 문제가 저장하는 순간에도 그대로일 때만 넣어요 (11/25 GPT PR614).
// 선생님이 알린 문항 창에서 정답을 고친 사이에 낸 답안이 옛 정답으로 남지 않게, 문제가 바뀌었으면 새 문제로 다시 채점해요.
// T: {table, col, ver}. raw: 읽어 둔 lectures 칸 글자. 돌려주는 것: 실제로 채점에 쓴 문제
export async function saveAttempt(env, T, uid, id, raw, answers) {
  for (let k = 0; k < 4; k++) {
    const q = readQuiz(raw);
    const g = gradeAll(q, answers);
    const t = now();
    const r = await env.DB.prepare(
      `INSERT INTO ${T.table} (user_id, lecture_id, ${T.ver}, answers, results, score, total, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT ${T.col} FROM lectures WHERE id = ?) = ?
       ON CONFLICT(user_id, lecture_id, ${T.ver}) DO NOTHING`,
    )
      .bind(uid, id, q.ver, JSON.stringify(g.answers), JSON.stringify(g.results), g.score, g.total, t, t, id, raw)
      .run();
    if (r && r.meta && r.meta.changes) return q;
    const cur = await env.DB.prepare(`SELECT ${T.col} AS q FROM lectures WHERE id = ?`).bind(id).first();
    // 문제는 그대로인데 안 들어갔으면 이미 낸 답안이 있는 것 (그대로 돌려줘요)
    if (!cur || cur.q === raw) return q;
    const nq = readQuiz(cur.q);
    if (!nq || nq.ver !== q.ver) throw new HttpError(409, '선생님이 문제를 새로 바꿨어요. 화면을 새로 고쳐서 다시 풀어 주세요.', 'quiz_changed');
    raw = cur.q;
  }
  throw new HttpError(409, '선생님이 정답을 고치는 중이에요. 잠시 뒤 다시 내 주세요.');
}

// 답안 한 칸만 바꾸기 (선생님이 맞음·틀림으로 정하거나 자동 채점으로 되돌릴 때). 칸 하나만 json_set 으로 바꾸고 점수는 그 칸의 차이만큼만 고쳐요.
// 같은 답안의 다른 칸을 동시에 바꿔도 서로 덮지 않아요. 문제 번호가 그대로이고, 문항이 읽은 내용(item) 그대로일 때만 바꿔요. 못 바꾸면 null
export async function setCell(env, T, aid, ver, i, val, item) {
  const p = `$[${i}]`;
  const r = await env.DB.prepare(
    `UPDATE ${T.table} SET results = json_set(results, ?, ?), score = score + ? - (CASE WHEN json_extract(results, ?) IN (1, 2) THEN 1 ELSE 0 END), updated_at = ?
      WHERE id = ? AND ${T.ver} = ?
        AND EXISTS (SELECT 1 FROM lectures l WHERE l.id = ${T.table}.lecture_id AND json_extract(l.${T.col}, '$.ver') = ? AND json_extract(l.${T.col}, ?) = json(?))`,
  )
    .bind(p, val, isOk(val) ? 1 : 0, p, now(), aid, ver, ver, `$.items[${i}]`, JSON.stringify(item))
    .run();
  if (!(r && r.meta && r.meta.changes)) return null;
  const row = await env.DB.prepare(`SELECT results, score FROM ${T.table} WHERE id = ?`).bind(aid).first();
  return { results: safeParse(row.results, []) || [], score: row.score };
}
