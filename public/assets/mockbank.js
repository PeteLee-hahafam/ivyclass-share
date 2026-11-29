// 기출 문제 은행 (11/23 원장님 '지문을 올리지 않아도 모의고사는 번호만 누르면 강의부터 워크북, 문제까지')
// 새 강의 화면 모의고사 자료실에서 시험과 번호를 고르면 그 문항으로 강의를 만들어요.
// - 강의 방식은 따로 골라요 (11/23 원장님 '내신 강의와 모의고사 강의는 접근법이 달라 같은 지문이라도 강의가 달라야 해'):
//   모의고사 풀이(hs_mock): 발문·선택지·정답·해설을 함께 넣어 시간 안에 푸는 순서로
//   내신 대비(hs_naesin): 지문과 해석만 넣어 내용 정리, 어법, 어휘, 변형·서술형으로
// - 번호마다 이미 만든 강의를 종류별로 보여 주고, 만들기 전에 같은 종류의 같은 지문이 있으면 한 번 더 물어요
import { html, useState, useEffect, useRef, api, Icon, Btn, Seg, toast, toastErr, confirmBox, fmtDate, go, emit } from './ui.js';

// 내신 대비 원문(plain)에서 문장을 뺀 문항(25번 도표의 틀린 선택지 문장, 35번 무관한 문장)은 원래 해석에 뺀 문장의 우리말이 남아 있어요.
// 그 해석을 강의 입력으로 넣지 않아요 (엔진이 복원문으로 새로 풀어요). 원래 해석 자료는 은행에 그대로 둬요 (GPT PR592 검수 7119299625, 7119415541)
export const DROPS_SENTENCE = new Set([25, 35]);
export function lectureTr(it, kind) {
  if (kind === 'hs_naesin' && it && it.plain && DROPS_SENTENCE.has(Number(it.no)) && !it.no2) return '';
  return (it && it.translation) || '';
}

const WAYS = [['hs_mock', '모의고사 풀이'], ['hs_naesin', '내신 대비'], ['both', '둘 다']];
const WAY_DESC = {
  hs_mock: '시험 보듯 시간 안에 푸는 강의예요. 발문에서 찾을 것, 근거 문장, 정답, 오답 지우기 순서로 가요. 문제·선택지·정답·해설을 함께 넣어요.',
  hs_naesin: '학교 시험용으로 지문을 공부하는 강의예요. 내용 정리, 문장별 해석, 어법, 어휘와 동의어·반의어, 변형과 서술형 순서로 가요. 지문과 해석만 넣어요.',
  both: '같은 지문으로 두 강의를 따로 만들어요. 풀이 강의와 내신 대비 강의는 내용이 서로 달라요.',
};
const KIND_SHORT = { hs_mock: '풀이', hs_naesin: '내신' };
const KIND_LONG = { hs_mock: '모의고사 풀이', hs_naesin: '내신 대비', hs_text: '내용 정리', hs_variant: '수능형 변형', ms_naesin: '중등 내신 대비', ms_text: '중등 내용 정리', ms_dialogue: '대화문', gr_concept: '문법 개념', gr_problems: '문법 문제 풀이' };
// 시험 이름은 위 모의고사 고르기와 같은 꼴로 짧게: '2023년 고2 11월', 수능은 '2027학년도 수능' (11/24 원장님)
const examLabel = (e) => (e.grade === 3 && e.month === 11 ? `${e.year + 1}학년도 수능` : `${e.year}년 고${e.grade} ${e.month}월`);
const noLabel = (it) => (it.no2 ? `${it.no}~${it.no2}` : `${it.no}`);

// 이미 만든 강의 확인: items [{title, source, passage, kind}] → 확인 창에서 '새로 만들기'를 누르면 true
// 12개씩 나눠 모두 묻고, 확인이 끝나지 않으면 생성을 멈춰요. 같은 종류의 강의만 알려요 (풀이와 내신 대비는 다른 강의)
export async function dupCheck(items) {
  const hits = [];
  const seen = new Set();
  const unavailable = () => { toast('이미 만든 강의를 확인하지 못했어요. 잠시 후 다시 눌러 주세요.'); return false; };
  for (let i = 0; i < items.length; i += 12) {
    const chunk = items.slice(i, i + 12);
    let r;
    try {
      r = await api('/api/admin/lectures/similar', { method: 'POST', body: { items: chunk } });
    } catch {
      return unavailable();
    }
    if (!r || !Array.isArray(r.items) || r.items.length !== chunk.length
      || !r.items.every((list) => Array.isArray(list) && list.every((h) => h && typeof h === 'object' && h.id != null))) return unavailable();
    for (const list of r.items) for (const h of list || []) if (!seen.has(h.id)) { seen.add(h.id); hits.push(h); }
  }
  if (!hits.length) return true;
  const lines = hits.slice(0, 5).map((h) => `· ${KIND_LONG[h.kind] ? `[${KIND_LONG[h.kind]}] ` : ''}「${h.title || '제목 없음'}」${h.source ? ` (${h.source})` : ''}${h.created_at ? `, ${fmtDate(h.created_at)}` : ''}: ${h.why}`).join('\n');
  return confirmBox({ title: '이미 만든 강의가 있어요', body: `${lines}${hits.length > 5 ? `\n외 ${hits.length - 5}개` : ''}\n\n같은 종류의 강의예요. 그래도 새로 만들까요?`, ok: '새로 만들기' });
}

// 자료 파일 넣기 (ivy_mock_bank.json): 150문항씩 나눠 보내요
function Importer({ onDone }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const data = JSON.parse(await file.text());
      const items = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
      if (!items || !items.length) throw new Error('기출 자료 파일이 아니에요. ivy_mock_bank.json 을 골라 주세요.');
      let saved = 0;
      for (let i = 0; i < items.length; i += 150) {
        setMsg(`넣는 중 ${Math.min(i + 150, items.length)}/${items.length}`);
        const r = await api('/api/admin/mock-bank/import', { method: 'POST', body: { items: items.slice(i, i + 150) } });
        saved += r.saved || 0;
      }
      setMsg('');
      toast(`기출 ${saved}문항을 넣었어요`);
      onDone();
    } catch (e) {
      setMsg('');
      toastErr(e);
    }
    setBusy(false);
  };
  return html`<label class="btn secondary sm" style="cursor:pointer">${busy ? html`<${Icon} name="refresh" cls="spin" />` : html`<${Icon} name="upload" />`}${msg || '기출 자료 파일 넣기'}
    <input type="file" accept=".json,application/json" class="sr" disabled=${busy} onChange=${(e) => load(e.target.files[0])} /></label>`;
}

// grade: 지금 고른 학년, way0: 새 강의에서 고른 종류, base: 새 강의 칸의 설정(시간, 말투 등), onFill(item, kind): 한 문항을 위 칸에 채우기
export function MockBankPanel({ grade, year, month, way0, base, onFill }) {
  const [exams, setExams] = useState(null);
  const [exam, setExam] = useState('');
  const [itemList, setItemList] = useState(null);
  const itemRequest = useRef(0);
  const items = itemList && itemList.exam === exam ? itemList.items : null;
  const [sel, setSel] = useState(() => new Set());
  const [way, setWay] = useState(way0 === 'hs_mock' ? 'hs_mock' : 'hs_naesin');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  const loadExams = () => api('/api/admin/mock-bank').then((r) => setExams(r.exams || [])).catch(() => setExams([]));
  useEffect(() => { loadExams(); }, []);
  useEffect(() => { if (way0 === 'hs_mock' || way0 === 'hs_naesin') setWay((w) => (w === 'both' ? w : way0)); }, [way0]);
  const mine = (exams || []).filter((e) => e.grade === grade);
  useEffect(() => {
    if (!mine.length) { setExam(''); return; }
    if (!mine.some((e) => e.exam === exam)) setExam(mine[0].exam);
  }, [grade, exams]);
  // 위 모의고사 고르기에서 고른 시험이 은행에 있으면 그 시험으로
  useEffect(() => {
    const hit = mine.find((e) => e.year === year && e.month === month);
    if (hit) setExam(hit.exam);
  }, [grade, year, month, exams]);
  const cur = mine.find((e) => e.exam === exam);
  const loadItems = () => {
    const request = ++itemRequest.current;
    setItemList(null);
    if (!cur) return;
    const key = exam;
    api(`/api/admin/mock-bank?grade=${cur.grade}&year=${cur.year}&month=${cur.month}`).then((r) => {
      if (request === itemRequest.current) setItemList({ exam: key, items: r.items || [] });
    }).catch((e) => {
      if (request !== itemRequest.current) return;
      setItemList({ exam: key, items: [] });
      toastErr(e);
    });
  };
  useEffect(() => { setSel(new Set()); loadItems(); return () => { itemRequest.current++; }; }, [exam]);
  if (!exams) return null;
  const kinds = way === 'both' ? ['hs_mock', 'hs_naesin'] : [way];
  // 고른 방식으로 이미 만든 강의가 있으면 그 방식은 다시 만들지 않아요. 고른 방식이 모두 만들어져 있으면 번호를 누를 수 없어요
  // (11/24 원장님: 만들어져 있으면 내가 지우지 않는 한 눌리지 않게). 강의를 지우면 다시 고를 수 있어요
  const madeIn = (it, k) => !!(it.made && it.made[k] && it.made[k].length);
  const todo = (it) => kinds.filter((k) => !madeIn(it, k));
  const toggle = (it) => { if (!todo(it).length) return; setSel((s) => { const n = new Set(s); n.has(it.id) ? n.delete(it.id) : n.add(it.id); return n; }); };
  const picked = (items || []).filter((it) => sel.has(it.id) && todo(it).length);
  const planN = picked.reduce((a, it) => a + todo(it).length, 0);
  const fill = async () => {
    const it = picked[0];
    const kind = it && todo(it)[0];
    if (!kind) return;
    setBusy('fill');
    try {
      const r = await api(`/api/admin/mock-bank/${it.id}`);
      if (kind === 'hs_naesin' && !r.item.plain) throw new Error('내신 대비용 원문이 아직 없어요. 새 기출 자료 파일(ivy_mock_bank.json)을 한 번 더 넣어 주세요.');
      onFill(r.item, kind);
      toast(`${KIND_LONG[kind]} 방식으로 위 칸을 채웠어요. 확인하고 만들어 주세요.`);
    } catch (e) {
      toastErr(e);
    }
    setBusy('');
  };
  const make = async () => {
    setBusy('make');
    try {
      const full = [];
      for (const it of picked) full.push((await api(`/api/admin/mock-bank/${it.id}`)).item);
      const plan = [];
      for (const it of full) for (const k of todo(picked.find((p) => p.id === it.id) || it)) plan.push({ it, k });
      if (plan.some(({ it, k }) => k === 'hs_naesin' && !it.plain)) {
        toast('내신 대비용 원문이 아직 없는 문항이 있어요. 새 기출 자료 파일(ivy_mock_bank.json)을 아래 \'기출 자료 파일 넣기\'로 한 번 더 넣어 주세요.', 'err');
        setBusy('');
        return;
      }
      const ok = await dupCheck(plan.map(({ it, k }) => ({ title: '', source: it.source, passage: k === 'hs_naesin' && it.plain ? it.plain : it.passage, kind: k })));
      if (!ok) { setBusy(''); return; }
      if (plan.length > 3 && !(await confirmBox({ title: `강의 ${plan.length}개를 만들까요?`, body: `${examLabel(cur)} ${full.map(noLabel).join(', ')}번\n${kinds.map((k) => WAYS.find((w) => w[0] === k)[1]).join(', ')} (이미 만든 방식은 빼요)\n\n제작 엔진이 차례로 만들어요.`, ok: '만들기' }))) { setBusy(''); return; }
      let n = 0;
      for (const { it, k } of plan) {
        const mock = { year: it.year, grade: it.grade, month: it.month, no: it.no, ...(it.no2 ? { no2: it.no2 } : {}) };
        const options = {
          ...base, kind: k, shelf: 'mock', level: `high${it.grade}`, mock, bank: it.id,
          ...(k === 'hs_mock' ? { question: it.question || '', answer: it.answer || '', ...(it.ref ? { ref: it.ref } : {}) } : {}),
        };
        // 내신 대비는 문제 표시 없는 원문(plain), 모의고사 풀이는 문제 그대로(passage)
        const text = k === 'hs_naesin' && it.plain ? it.plain : it.passage;
        await api('/api/admin/lectures', { method: 'POST', body: { title: '', source: it.source, passage: text, translation: lectureTr(it, k), tool: 'passage', options } });
        n++;
      }
      toast(`강의 ${n}개를 만들도록 요청했어요`);
      emit('ivy:changed');
      go('/lectures');
    } catch (e) {
      toastErr(e);
      loadItems();
    }
    setBusy('');
  };
  const head = html`<button type="button" class="mbk-head" aria-expanded=${open} onClick=${() => setOpen(!open)}>
    <${Icon} name="library" size="sm" /><span><b>기출 문제 은행</b>${exams.length ? html`<span class="faint"> · 시험 ${exams.length}회</span>` : null}</span><span class="faint" style="margin-left:auto">${open ? '접기' : '번호만 골라 만들기'}</span></button>`;
  if (!open) return html`<div class="opt-g mbk">${head}</div>`;
  return html`<div class="opt-g mbk">${head}
    ${!exams.length ? html`<div class="faint" style="font-size:13px;margin:8px 0">기출 자료가 아직 없어요. 받은 기출 자료 파일(ivy_mock_bank.json)을 넣으면 학평·모평·수능 18~45번이 번호별로 들어가요.</div><${Importer} onDone=${loadExams} />`
    : !mine.length ? html`<div class="faint" style="font-size:13px;margin-top:8px">고${grade} 기출 자료가 없어요. 위에서 학년을 바꿔 보세요.</div>`
    : html`
      <select class="input" style="margin-top:8px" value=${exam} onChange=${(e) => setExam(e.target.value)} aria-label="기출 시험">${mine.map((e) => html`<option value=${e.exam}>${examLabel(e)} (${e.n}문항)</option>`)}</select>
      <div class="label" style="margin-top:12px">강의 방식</div>
      <${Seg} full value=${way} onChange=${setWay} options=${WAYS} label="강의 방식" />
      <div class="faint" style="font-size:12.5px;margin-top:6px">${WAY_DESC[way]}</div>
      <div class="label" style="margin-top:12px;display:flex;align-items:center">번호
        <span style="margin-left:auto;display:flex;gap:6px"><button type="button" class="btn ghost sm" onClick=${() => setSel(new Set((items || []).filter((x) => todo(x).length).map((x) => x.id)))}>전체</button><button type="button" class="btn ghost sm" disabled=${!sel.size} onClick=${() => setSel(new Set())}>해제</button></span></div>
      ${!items ? html`<div class="faint" style="font-size:13px">불러오는 중…</div>` : html`<div class="mbk-nos" role="group" aria-label="문항 번호">${items.map((it) => {
        const left = todo(it);
        const off = !left.length;
        const has = Object.keys(it.made || {}).filter((k) => KIND_SHORT[k]);
        const tip = [it.type, ...Object.entries(it.made || {}).map(([k, v]) => `${KIND_LONG[k] || k} 강의 있음: ${v.map((l) => `「${l.title}」`).join(', ')}`), off ? '이미 만든 강의예요. 강의를 지우면 다시 고를 수 있어요.' : ''].filter(Boolean).join('\n');
        return html`<button type="button" class=${`mq2 ${sel.has(it.id) && !off ? 'on' : ''} ${off ? 'off' : has.length ? 'part' : ''}`} disabled=${off} aria-pressed=${sel.has(it.id) && !off} title=${tip} onClick=${() => toggle(it)}>
          <b class="num">${noLabel(it)}</b><small>${has.length ? has.map((k) => KIND_SHORT[k]).join('·') : ' '}</small></button>`;
      })}</div>
      <div class="faint" style="font-size:12px;margin-top:6px">아래 작은 글씨 '풀이', '내신'은 그 방식으로 이미 만든 강의가 있다는 뜻이에요. 고른 방식으로 이미 만든 번호는 흐리게 바뀌고 누를 수 없어요. 강의를 지우면 다시 고를 수 있어요.</div>`}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <${Btn} kind="primary" icon="sparkles" busy=${busy === 'make'} disabled=${!picked.length || !!busy} onClick=${make}>${picked.length ? `고른 ${picked.length}문항으로 강의 ${planN}개 만들기` : '번호를 골라 주세요'}</${Btn}>
        ${picked.length === 1 ? html`<${Btn} icon="pencil" busy=${busy === 'fill'} disabled=${!!busy} onClick=${fill}>위 칸에 채워서 고치고 만들기</${Btn}>` : null}
      </div>
      <div style="margin-top:10px"><${Importer} onDone=${() => { loadExams(); loadItems(); }} /></div>`}
  </div>`;
}
