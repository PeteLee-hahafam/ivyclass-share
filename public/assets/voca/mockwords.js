// 모의고사 단어 (11/24 원장님): 시험과 번호를 고르면 그 지문들의 단어로 단어장 하나를 만들어요 (자료 넣기 → 모의고사)
// - 번호마다 단어는 처음 고를 때 학원 PC 엔진(Claude)이 지문에서 뽑고, 사이트(mock_items.words)에 저장해 다음부터는 바로 써요
// - 몇 개로 정하지 않고 지문을 이해하고 시험에 대비하는 데 필요한 단어를 모두, 너무 쉬운(초등·중1 수준) 단어는 빼요
// - 넣은 뒤에는 '시험 내기'에서 이 단어장만 골라 문항 수를 정하고 학생 앱에 내거나 종이로 뽑아요
import { html, useState, useEffect, api, Icon, Btn, Field, toast } from '../ui.js';
import { POS } from './library.js';
import { sample } from './tools.js';

const examLabel = (e) => (e.grade === 3 && e.month === 11 ? `${e.year + 1}학년도 수능` : `${e.year}년 고${e.grade} ${e.month}월`);
const shortLabel = (e) => (e.grade === 3 && e.month === 11 ? `${e.year + 1} 수능` : `${e.year} 고${e.grade} ${e.month}월`);
const noLabel = (it) => (it.no2 ? `${it.no}~${it.no2}` : `${it.no}`);
const BATCH_CHARS = 3600;

const PROMPT = (list) => `아래는 고등학교 영어 모의고사 지문들이에요. 지문마다 학생이 외울 단어장을 만들어 주세요.
- 개수는 정해져 있지 않아요. 고등학생이 이 지문을 정확히 이해하고 내신·모의고사에 대비하는 데 필요한 단어와 숙어는 빠짐없이 모두 넣어요. 지문이 어려우면 많이, 쉬우면 적게.
- 너무 쉬운 단어(초등~중학교 1학년 수준: go, happy, school, friend, because 같은 것)는 빼요. 고유명사, 숫자도 빼요.
- 숙어·구동사(take part in, be likely to 등)는 한 덩어리로 넣고 pos 는 "phr".
- en: 사전에 실리는 기본형(동사 원형, 명사 단수). form: 지문에 실제로 나온 꼴. pos: v, n, a, ad, phr 중 하나.
- ko: 이 지문 문맥의 짧은 뜻(보기로 씀, 12자 안팎). kl: 자주 쓰는 다른 뜻까지 넣은 긴 뜻(쉼표로).
- sen: 그 단어가 나온 지문 문장 그대로. tr: 그 문장의 해석 (아래 해석이 있으면 그 해석에서 그 문장 부분을 그대로).
- 지문에 나온 차례대로.
답 모양: {"items": [{"id": 12, "words": [{"en": "", "pos": "", "ko": "", "kl": "", "form": "", "sen": "", "tr": ""}]}]}

${list.map((x) => `### id ${x.id} (${x.source})\n[지문]\n${x.text}\n[해석]\n${x.tr || '(없음)'}`).join('\n\n')}`;

// 뽑아 둔 단어가 없는 번호는 엔진에게 물어 뽑고 저장해요
async function ensureWords(ids, onStep) {
  const have = (await api(`/api/admin/mock-bank/words?ids=${ids.join(',')}`)).items;
  const missing = have.filter((x) => !x.words);
  if (missing.length) {
    const full = [];
    for (const x of missing) {
      const it = (await api(`/api/admin/mock-bank/${x.id}`)).item;
      full.push({ id: x.id, source: x.source, text: it.plain || it.passage, tr: it.translation || '' });
    }
    const batches = [];
    let cur = [];
    let len = 0;
    for (const x of full) {
      if (cur.length && len + x.text.length > BATCH_CHARS) { batches.push(cur); cur = []; len = 0; }
      cur.push(x);
      len += x.text.length;
    }
    if (cur.length) batches.push(cur);
    for (let i = 0; i < batches.length; i++) {
      onStep(`단어 뽑는 중 (${i + 1}/${batches.length}), 학원 PC 엔진이 Claude 에게 묻고 있어요`);
      const r = (await sample.json(PROMPT(batches[i]), { modelTier: 'default' })) || {};
      for (const got of Array.isArray(r.items) ? r.items : []) {
        const x = batches[i].find((b) => b.id === Number(got.id));
        if (!x || !Array.isArray(got.words) || !got.words.length) continue;
        try {
          await api(`/api/admin/mock-bank/${x.id}/words`, { method: 'PUT', body: { words: got.words } });
        } catch (e) { /* 이 번호는 다음에 다시 뽑아요 */ }
      }
    }
  }
  return (await api(`/api/admin/mock-bank/words?ids=${ids.join(',')}`)).items;
}

export function MockWordsForm({ ctx, onDone, addExamples }) {
  const [exams, setExams] = useState(null);
  const [exam, setExam] = useState('');
  const [got, setGot] = useState(null);
  const items = got && got.exam === exam ? got.items : null; // 늦게 온 다른 시험의 번호는 버려요 (A 시험 단어가 B 이름으로 들어가지 않게)
  const [pick, setPick] = useState([]);
  const [msg, setMsg] = useState('');
  const [words, setWords] = useState(null);
  const [name, setName] = useState('');
  const [runEx, setRunEx] = useState(null);
  useEffect(() => {
    api('/api/admin/mock-bank').then((d) => { setExams(d.exams); if (d.exams[0]) setExam(d.exams[0].exam); }).catch((e) => toast(e.message, 'err'));
  }, []);
  const ex = exams && exams.find((x) => x.exam === exam);
  useEffect(() => {
    if (!ex) return;
    setPick([]);
    let live = true;
    api(`/api/admin/mock-bank?grade=${ex.grade}&year=${ex.year}&month=${ex.month}`).then((d) => live && setGot({ exam: ex.exam, items: d.items })).catch((e) => live && toast(e.message, 'err'));
    return () => { live = false; };
  }, [exam]);
  const toggle = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  const chosen = items ? items.filter((it) => pick.includes(it.id)) : [];

  const run = async () => {
    const exNow = ex;
    setMsg('뽑아 둔 단어를 찾는 중');
    try {
      const got = await ensureWords(chosen.map((x) => x.id), setMsg);
      const miss = got.filter((x) => !x.words);
      const out = [];
      const seen = new Map();
      for (const it of chosen) {
        const g = got.find((x) => x.id === it.id);
        for (const w of (g && g.words) || []) {
          const k = w.en.toLowerCase();
          if (seen.has(k)) { const o = out[seen.get(k)]; if (!o.nos.includes(noLabel(it))) o.nos.push(noLabel(it)); continue; }
          seen.set(k, out.length);
          out.push({ ...w, on: true, src: g.source, nos: [noLabel(it)] });
        }
      }
      if (!out.length) throw new Error('단어를 뽑지 못했어요. 학원 PC 엔진이 켜져 있는지 확인하고 다시 해 주세요.');
      setWords(out);
      setName(`${shortLabel(exNow)} ${chosen.map(noLabel).join('·')}번 단어`.slice(0, 80));
      setRunEx(exNow);
      if (miss.length) toast(`${miss.map((x) => `${noLabel(x)}번`).join(', ')}은 단어를 뽑지 못했어요. 다시 해 보세요`, 'err');
    } catch (e) {
      toast(e.message || String(e), 'err');
    }
    setMsg('');
  };
  const save = () => {
    const W = words.filter((w) => w.on).map(({ on, nos, ...w }) => ({ en: w.en, pos: w.pos || '', ko: w.ko, kl: w.kl || w.ko, f: 0, sen: w.sen || '', tr: w.tr || '', form: w.form || w.en, src: `${w.src.replace(/\s*\d+(~\d+)?번$/, '')} ${nos.join('·')}번`, syn: [], ant: [] }));
    if (!W.length) { toast('넣을 단어를 골라 주세요', 'err'); return; }
    const id = 'mock-' + Date.now().toString(36);
    const set = { id, kind: 'mock', name: name.trim() || '모의고사 단어', note: `${examLabel(runEx || ex)} ${chosen.map(noLabel).join(', ')}번`, words: W };
    ctx.saveSet(set);
    const ssets = [...(ctx.lab.ssets || [])];
    const nx = addExamples(ctx, [set], ssets);
    ctx.saveLab({ sets: [...(ctx.lab.sets || []), { id, on: true }], ...(nx ? { ssets } : {}) });
    toast(`단어 ${W.length}개를 단어장 끝에 넣었어요. '시험 내기'에서 이 단어장을 골라 시험을 내요`);
    onDone();
  };

  if (msg) return html`<div class="v-busy" role="status"><span class="spin" aria-hidden="true"></span><div style="font-weight:700">${msg}</div>
    <div style="font-size:13px;color:var(--muted)">처음 고른 번호는 지문 서너 개에 30초~1분쯤 걸려요. 한 번 뽑은 번호는 다음부터 바로 나와요.</div></div>`;
  if (words) {
    const n = words.filter((w) => w.on).length;
    return html`<div style="margin-top:14px">
      <${Field} label="단어장 이름"><input value=${name} maxlength="80" onInput=${(e) => setName(e.target.value)} /></${Field}>
      <div class="hint" style="margin:6px 0 10px">지문을 이해하는 데 필요한 단어를 모두 뽑았어요 (너무 쉬운 단어는 뺐어요). 빼고 싶은 단어는 체크를 풀어 주세요.</div>
      <div class="v-prev tall"><table class="t"><thead><tr><th style="width:36px"><span class="sr">넣기</span></th><th>단어</th><th>뜻</th><th>번호</th></tr></thead><tbody>
        ${words.map((w, i) => html`<tr key=${w.en} class=${w.on ? '' : 'off'}>
          <td><input type="checkbox" checked=${w.on} aria-label=${`${w.en} 넣기`} onChange=${() => setWords(words.map((x, k) => (k === i ? { ...x, on: !x.on } : x)))} /></td>
          <td style="white-space:nowrap"><span class="serif" style="font-weight:600">${w.en}</span> <span class="faint" style="font-size:12px">${POS[w.pos] || ''}</span></td>
          <td>${w.ko}</td><td class="faint" style="white-space:nowrap;font-size:12.5px">${w.nos.join(', ')}</td></tr>`)}</tbody></table></div>
      <div class="row" style="gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn secondary" onClick=${() => setWords(null)}>번호 다시 고르기</button>
        <${Btn} kind="primary" icon="plus" onClick=${save}>단어 ${n}개 넣기</${Btn}></div>
    </div>`;
  }
  return html`<div style="margin-top:14px" class="stack">
    ${!exams ? html`<div class="faint">불러오는 중…</div>` : !exams.length ? html`<div class="notice amber"><${Icon} name="alert" /><div>기출 문제 은행이 비어 있어요. 새 강의 화면의 '기출 문제 은행'에서 자료를 먼저 넣어 주세요.</div></div>` : html`
      <${Field} label="시험"><select value=${exam} onChange=${(e) => setExam(e.target.value)}>${exams.map((e) => html`<option value=${e.exam}>${examLabel(e)}</option>`)}</select></${Field}>
      <div class="field"><label>번호 (여러 개 골라요)</label>
        ${!items ? html`<div class="faint">불러오는 중…</div>` : html`<div class="mbk-nos">${items.map((it) => {
          const on = pick.includes(it.id);
          return html`<button type="button" class=${`mq2 ${on ? 'on' : ''}`} aria-pressed=${on} onClick=${() => toggle(it.id)}><b class="num">${noLabel(it)}</b><small>${it.has_words ? '단어 있음' : ''}</small></button>`;
        })}</div>`}
        <div class="hint">'단어 있음'은 이미 뽑아 둔 번호예요. 나머지는 학원 PC 엔진이 지문에서 뽑아요.</div></div>
      <div class="row" style="justify-content:flex-end"><${Btn} kind="primary" icon="sparkles" disabled=${!chosen.length} onClick=${run}>${chosen.length ? `${chosen.length}개 번호 단어 보기` : '번호를 골라 주세요'}</${Btn}></div>`}
  </div>`;
}
