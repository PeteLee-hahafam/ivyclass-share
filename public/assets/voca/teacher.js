// 선생님 화면: 반 → 단어 탭 (현황, 단어장, 문장, 시험, 설정). 단어 체험판과 같은 화면이고 저장만 강의실 서버로 해요 (app.js)
import { html, useState, useRef, useEffect, Icon, Seg, Modal, Btn, Field, ChalkLine, Bar, toast, confirmBox, matchScore } from '../ui.js';
import * as core from './core.js';
import { LIBRARY, POS, isSent } from './library.js';
import { makePdf, pickClassItems, pickPersonalItems, pickMissItems, pickSentItems, itemsFromTest, viewOf, FONT_FILES } from './printpdf.js';
import { readPdf, looksScanned, renderPages, analyze, parseWordLines, canImages, isPdf, isImage, MAX_PAGES, MAX_IMAGE_PAGES } from './import.js';
import { ccIndex, ccLoad, ccRaw, ccCanAdd, groupLabel } from './cclib.js';
import { useTool } from './tools.js';
import { TOPIC_BOOKS, TOPIC_DRAFT, topicLoad, topicSetId, topicWhy } from './topic.js';
import { IVY_NAME, IVY_BOOKS, edition, isV2, v2Code, noBookEx, v2Books, swapPlan, applySwap } from './ivybook.js';
import { MockWordsForm } from './mockwords.js';
import { paperWho, paperTotal, paperKind, wrongNums, numsText, paperWrongKeys } from './paper.js';
import { SHELVES, SHELF, ASK, shelfOf, shelfName, metaName, metaLine, parseSentLines, parseLines } from './shelves.js';
import { readSheet, guessCols, toLines, MAX_ROWS } from './excel.js';

// 아이비 보카 2.0 판 표시 (ivybook.js)
const edChip = (s) => { const e = edition(s); return e === 'v2' ? html` <span class="chip ivy">2.0</span>` : e === 'old' ? html` <span class="chip amber" title="아이비 보카 2.0이 나오기 전 자료예요">옛 판</span>` : null; };
const KIND = { lecture: ['강의 자료', 'ivy'], day: ['기출 어휘', 'sky'], mock: ['모의고사 단어', 'sky'], mine: ['직접 넣음', 'amber'], cc: ['클래스카드', 'board'] };
export const TYPE_W = [['mix', '섞어서'], ['c', '의미만'], ['w', '스펠링만']];
export const TYPE_S = [['mix', '섞어서'], ['read', '해석'], ['write', '영작']];
const TYPE_LBL = { mix: '섞어서', c: '의미만', w: '스펠링만', read: '해석', write: '영작' };
const pct = (x) => `${Math.round((x || 0) * 100)}%`;
const lenOf = (set) => (isSent(set) ? (set.sents || []).length : (set.words || []).length);
const weekOf = (d) => `${d.getMonth() + 1}월 ${Math.ceil(d.getDate() / 7)}주`;
const fmtN = (n) => Number(n || 0).toLocaleString('ko-KR');
// 이름 차례: 숫자는 크기대로, 띄어쓰기는 무시 ('pt 1- 17강'이 'pt 1-2강' 뒤로)
const natural = (a, b) => String(a).replace(/\s+/g, '').localeCompare(String(b).replace(/\s+/g, ''), 'ko', { numeric: true });
const groupRank = (g) => (g === '최근 만든 세트' ? 0 : /^폴더 /.test(g) ? 1 : /^클래스 /.test(g) ? 2 : 3);
// 을/를 (이름 끝 글자에 받침이 있으면 '을')
function eul(w) {
  const ch = String(w || '').replace(/[^0-9A-Za-z가-힣]+$/, '').slice(-1);
  const c = ch.charCodeAt(0) - 0xac00;
  if (c >= 0 && c < 11172) return c % 28 ? '을' : '를';
  if (/[0136781lmnLMN]/.test(ch)) return '을';
  return '를';
}
// 반 현황은 학생 기록이나 단어장이 바뀔 때만 다시 계산해요 (단어가 수만 개면 한 번에 0.1초쯤 걸려요)
const ovMemo = { a: null, v: null };
function overviewOf(students, index, day, sindex) {
  const a = ovMemo.a;
  if (a && a.index === index && a.sindex === sindex && a.day === day && a.students.length === students.length && a.students.every((x, i) => x === students[i])) return ovMemo.v;
  ovMemo.a = { students, index, sindex, day };
  ovMemo.v = core.classOverview(students, index, day, sindex);
  return ovMemo.v;
}
// 세트 묶음: 클래스카드 세트는 클래스카드 폴더나 클래스별로, 나머지는 종류별로.
// 차례가 바뀌지 않게 '이어 붙은' 같은 묶음끼리만 한 덩어리로 봐요
const blockKey = (set) => (set.kind === 'cc' ? `cc:${set.g || ''}` : `k:${set.kind || ''}`);
function blockLabel(set) {
  if (set.kind === 'cc') { const { kind, name } = groupLabel(set.g); return { kind: kind || '클래스카드', name }; }
  return { kind: '', name: (KIND[set.kind] || ['자료'])[0] };
}
function blocksOf(list) {
  const out = [];
  const seen = {};
  list.forEach((x, i) => {
    const k = blockKey(x.set);
    const last = out[out.length - 1];
    if (last && last.k === k) { last.items.push({ x, i }); return; }
    seen[k] = (seen[k] || 0) + 1;
    out.push({ k, id: `${k}#${seen[k]}`, label: blockLabel(x.set), items: [{ x, i }] });
  });
  return out;
}
// 체크 상자의 '일부만 고름' 표시
const partly = (on) => (el) => { if (el) el.indeterminate = on; };
// 단어장을 넣을 때 그 단어장의 예문은 문장에 따로 넣어요 (단어 밑에 두면 잘 안 읽어서).
// 이미 문장에 다 있는 문장뿐이면 넣지 않아요. 같이 넣는 문장 세트(extra)도 있는 것으로 쳐요.
function addExamples(ctx, wordSets, ssets, extra = []) {
  const have = new Set(ctx.sindex.order);
  for (const s of extra) for (const x of s.sents || []) have.add(x.k || core.sentKey(x.en));
  const ids = new Set(ssets.map((x) => x.id));
  let n = 0;
  for (const s of wordSets) {
    const stored = (ctx.customSets || {})[s.id + core.EX];
    const e = stored && stored.sents && stored.sents.length ? stored : core.exampleSet(s);
    if (!e.sents.length || ids.has(e.id)) continue;
    const keys = e.sents.map((x) => x.k || core.sentKey(x.en));
    if (keys.every((k) => have.has(k))) continue;
    keys.forEach((k) => have.add(k));
    ssets.push({ id: e.id, on: true });
    ids.add(e.id);
    n += 1;
  }
  return n;
}

export function TeacherApp({ ctx, openId }) {
  const { index, sindex, students, tests, papers = [], day } = ctx;
  const [tab, setTab] = useState('now');
  const [stuOpen, setStuOpen] = useState(null);
  const [addOpen, setAddOpen] = useState(null);
  const [newTest, setNewTest] = useState(null);
  const [testOpen, setTestOpen] = useState(null);
  const [printOpen, setPrintOpen] = useState(null);
  const [paperOpen, setPaperOpen] = useState(null);
  const [newPaper, setNewPaper] = useState(false);
  // 오늘 화면 과제 판의 '반에서 보기'로 온 단어 시험은 시험 칸에서 바로 열어요 (11/11)
  useEffect(() => {
    if (openId && tests.some((t) => t.id === openId)) {
      setTab('tests');
      setTestOpen(openId);
    }
  }, [openId]);
  const ov = overviewOf(students, index, day, sindex);
  // 강의 단어: 반 학생 누구든 다 본 강의 수 (app.js lecPick)
  const lecN = ctx.lecSets ? ctx.lecSets.words.length : 0;
  return html`<div class="t-app voca-t">
    <div class="row voca-head" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <span class="faint" style="font-size:14px;flex:1;min-width:220px">학생 ${students.length}명, 단어 ${fmtN(index.order.length)}개, 문장 ${fmtN(sindex.order.length)}개${lecN ? ` (강의 ${lecN}개의 단어 포함)` : ''}. 학생은 학생 앱 단어 탭에서 날마다 새 단어와 복습을 해요.</span>
      <${Btn} icon="upload" onClick=${() => setAddOpen({ m: 'shelf', track: tab === 'ssets' ? 's' : 'w' })}>자료 넣기</${Btn}>
      <${Btn} icon="printer" onClick=${() => setPrintOpen({})}>시험지 인쇄</${Btn}>
      <${Btn} kind="primary" icon="clipboardCheck" onClick=${() => setNewTest({})}>시험 내기</${Btn}>
    </div>
    <div class="v-seg"><${Seg} value=${tab} onChange=${setTab} label="단어 화면" options=${[['now', '현황'], ['ivy', IVY_NAME], ['sets', `단어장`], ['ssets', `문장`], ['tests', `시험 ${tests.length + papers.length}`], ['set', '설정']]} /></div>
    ${tab === 'now' && html`<${Overview} ctx=${ctx} ov=${ov} openStu=${setStuOpen} testFrom=${(p) => setNewTest(p)} printFrom=${(keys) => setPrintOpen({ keys })} />`}
    ${tab === 'sets' && html`<${Sets} ctx=${ctx} track="w" openAdd=${(m) => setAddOpen({ m, track: 'w' })} goIvy=${() => setTab('ivy')} />`}
    ${tab === 'ssets' && html`<${Sets} ctx=${ctx} track="s" openAdd=${(m) => setAddOpen({ m, track: 's' })} />`}
    ${tab === 'ivy' && html`<${IvyBooks} ctx=${ctx} asTab goSets=${() => setTab('sets')} />`}
    ${tab === 'tests' && html`<${Tests} ctx=${ctx} open=${setTestOpen} openPaper=${setPaperOpen} make=${() => setNewTest({})} addPaper=${() => setNewPaper(true)} />`}
    ${tab === 'set' && html`<${Settings} ctx=${ctx} />`}
    ${stuOpen && html`<${StudentModal} ctx=${ctx} sid=${stuOpen} onClose=${() => setStuOpen(null)} onPrint=${(p) => { setStuOpen(null); setPrintOpen(p); }} onTest=${(p) => { setStuOpen(null); setNewTest(p); }} />`}
    ${addOpen && html`<${AddModal} ctx=${ctx} start=${addOpen.m} track=${addOpen.track} onClose=${() => setAddOpen(null)} />`}
    ${newTest && html`<${NewTestModal} ctx=${ctx} preset=${newTest} onClose=${() => setNewTest(null)} onMade=${() => { setNewTest(null); setTab('tests'); }} onPaper=${(p) => { setNewTest(null); setPrintOpen(p); }} />`}
    ${testOpen && tests.find((t) => t.id === testOpen) && html`<${TestModal} ctx=${ctx} test=${tests.find((t) => t.id === testOpen)} onClose=${() => setTestOpen(null)} onPrint=${(t) => { setTestOpen(null); setPrintOpen(t && t.per && t.ivy ? t : { test: t }); }} />`}
    ${printOpen && html`<${PrintModal} ctx=${ctx} preset=${printOpen} onClose=${() => setPrintOpen(null)} onSaved=${() => setTab('tests')} />`}
    ${paperOpen && papers.find((t) => t.id === paperOpen) && html`<${PaperModal} ctx=${ctx} paper=${papers.find((t) => t.id === paperOpen)} onClose=${() => setPaperOpen(null)}
      onRetest=${(p) => { setPaperOpen(null); setNewTest(p); }} onReprint=${(p) => { setPaperOpen(null); setPrintOpen(p); }} />`}
    ${newPaper && html`<${NewPaperModal} ctx=${ctx} onClose=${() => setNewPaper(false)} onMade=${(id) => { setNewPaper(false); setTab('tests'); setPaperOpen(id); }} />`}
  </div>`;
}

// ------------------------------------------------------------ 현황
function Overview({ ctx, ov, openStu, testFrom, printFrom }) {
  const { students, index, sindex } = ctx;
  const notYet = ov.rows.filter((r) => !r.sum.doneToday).map((r) => r.stu.name);
  const behind = ov.rows.filter((r) => r.sum.due >= 15);
  const openAll = ov.rows.reduce((a, r) => a + r.open, 0);
  const hasSent = sindex.order.length > 0;
  return html`
    <div class="v-stats">
      <div class="panel"><div class="l">오늘 단어를 한 학생</div><div class="n num">${ov.doneToday}<small> / ${students.length}</small></div>
        <div class="d">${notYet.length ? `${notYet.slice(0, 3).join(', ')}${notYet.length > 3 ? ` 외 ${notYet.length - 3}명` : ''}은 아직이에요` : '모두 했어요'}</div></div>
      <div class="panel"><div class="l">반 평균 기억률</div><div class="n num">${pct(ov.avgR)}</div><div class="d">지금 시험을 보면 맞힐 것으로 보이는 비율</div></div>
      <div class="panel"><div class="l">외운 단어 (한 명 평균)</div><div class="n num">${Math.round(ov.avgKnown)}<small>개</small></div><div class="d">기억함 이상, 단어장 ${index.order.length}개 가운데</div></div>
      <div class=${`panel ${openAll ? 'warn' : ''}`}><div class="l">아직 못 고친 오답</div><div class="n num">${openAll}<small>개</small></div>
        <div class="d">${openAll ? '틀린 뒤 아직 다시 맞히지 못한 단어, 반 전체' : '틀린 단어를 모두 다시 맞혔어요'}</div></div>
    </div>
    <div class="v-col">
      <div class="panel">
        <div class="panel-h"><h3>학생별 현황</h3><span class="count">이름을 누르면 자세히 보여요</span></div>
        <div class="v-tbl"><table class="t">
          <thead><tr><th>학생</th><th>오늘</th><th class="num">연속</th><th class="num">외운 단어</th>${hasSent && html`<th class="num">외운 문장</th>`}<th class="num">첫 시도 정답률</th><th class="num">남은 복습</th><th class="num">못 고친 오답</th></tr></thead>
          <tbody>${ov.rows.map(({ stu, sum, ssum, open }) => html`<tr class="click" key=${stu.sid} onClick=${() => openStu(stu.sid)}>
            <td style="font-weight:700;white-space:nowrap">${stu.name}${stu.virtual && html`<span class="ex">예시</span>`}</td>
            <td style="white-space:nowrap"><span class=${`chip ${sum.doneToday ? 'ivy' : ''}`}>단어 ${sum.doneToday ? '완료' : '아직'}</span>${hasSent && html` <span class=${`chip ${ssum.doneToday ? 'ivy' : ''}`}>문장 ${ssum.doneToday ? '완료' : '아직'}</span>`}</td>
            <td class="num">${sum.streak}일</td>
            <td class="num" style="font-weight:700">${sum.known}</td>
            ${hasSent && html`<td class="num">${ssum.known}</td>`}
            <td class=${`num ${sum.acc7 != null && sum.acc7 < 0.7 ? 'hot' : ''}`}>${sum.acc7 == null ? '기록 없음' : pct(sum.acc7)}</td>
            <td class=${`num ${sum.due >= 15 ? 'hot' : ''}`}>${sum.doneToday ? '끝' : `${sum.due}개`}</td>
            <td class=${`num ${open >= 5 ? 'hot' : ''}`}>${open ? `${open}개` : '없음'}</td>
          </tr>`)}</tbody>
        </table></div>
        <div style="padding:10px 20px 16px;font-size:12.5px;color:var(--muted)">첫 시도 정답률은 최근 7일 동안 오늘의 단어에서 처음 물었을 때 맞힌 비율이에요. 못 고친 오답은 오늘의 공부, 퀴즈, 시험에서 틀린 뒤 아직 다시 맞히지 못한 단어예요.${behind.length ? ` 복습이 15개 넘게 쌓인 학생: ${behind.map((r) => r.stu.name).join(', ')}.` : ''}</div>
      </div>
      <div class="panel">
        <div class="panel-h"><h3>반에서 자주 잊는 단어</h3><span class="count">최근 7일, 한 번이라도 틀린 학생 수</span></div>
        <div class="panel-b">
          ${ov.forgot.length ? html`<div class="v-forgot grid">${ov.forgot.map((f) => html`<div key=${f.key}>
              <div style="flex:1;min-width:0"><span class="w">${f.w.en}</span><span class="k">${f.w.ko}</span></div>
              <span class="mb"><i style=${`width:${Math.round((f.n / Math.max(1, students.length)) * 100)}%`}></i></span><span class="c">${f.n}명</span></div>`)}</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
              <${Btn} kind="primary" size="sm" onClick=${() => toast('결합하면 수업 화면에 이 단어로 5분 복습을 바로 띄워요')}>수업 시작 5분 복습 띄우기</${Btn}>
              <${Btn} size="sm" onClick=${() => testFrom({ keys: ov.forgot.map((f) => f.key) })}>이 단어로 시험 내기</${Btn}>
              <${Btn} size="sm" onClick=${() => testFrom({ scope: 'miss' })}>학생마다 틀린 단어로 시험 내기</${Btn}>
              <${Btn} size="sm" icon="printer" onClick=${() => printFrom(ov.forgot.map((f) => f.key))}>종이 시험지</${Btn}>
            </div>`
          : html`<div class="empty" style="padding:20px 0">아직 틀린 단어가 없어요.</div>`}
        </div>
      </div>
    </div>`;
}

// ------------------------------------------------------------ 예문 해석 만들기
// 클래스카드 예문 가운데 해석이 없는 것을 선생님이 고른 단어장만 Claude로 옮겨요.
// 만든 해석은 'X 예문' 문장 세트(sets/X~ex)로 저장하고 문장에 넣어요. 자동으로 만든 해석에는 표시를 남겨요.
const TR_BATCH = 40;
const TR_STOP = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'rate_limited', 'cancelled', 'session_expired', 'prompt_too_large'];
const TR_ERR = {
  not_granted: 'Claude 사용을 허락하지 않아서 멈췄어요',
  sampling_disabled: '이 계정에서는 Claude로 해석을 만들 수 없어요',
  not_declared: '이 화면에서는 Claude로 해석을 만들 수 없어요',
  capability_disabled: '이 화면에서는 Claude로 해석을 만들 수 없어요',
  capability_removed: '이 화면에서는 Claude로 해석을 만들 수 없어요',
  rate_limited: 'Claude를 잠시 쉬게 해야 해요. 조금 뒤에 이어서 해 주세요',
  session_expired: '다시 로그인한 뒤 이어서 해 주세요',
  prompt_too_large: '한 번에 보낼 문장이 너무 길어요',
  cancelled: '멈췄어요',
  nosample: '학원 PC 엔진에 Claude가 연결되어 있지 않아요. 엔진 설정을 확인해 주세요',
};
const hasKo = (t) => /[가-힣]/.test(t || '');
// 단어장 예문 가운데 해석이 없는 것 (같은 문장은 한 번만)
const untrCache = new WeakMap();
function untranslatedOf(set) {
  let r = untrCache.get(set);
  if (!r) {
    r = [];
    const seen = new Set();
    for (const w of (set && set.words) || []) {
      const en = String(w.sen || '').trim();
      if (!en || !/[A-Za-z]/.test(en) || hasKo(w.tr)) continue;
      const k = w.sk || core.sentKey(en);
      if (seen.has(k)) continue;
      seen.add(k);
      r.push({ k, en, w: w.en, m: w.ko || '' });
    }
    untrCache.set(set, r);
  }
  return r;
}
// 아직 해석을 만들지 않은 예문 (이미 만들어 저장한 것은 빼요)
function trLeft(ctx, set) {
  const all = untranslatedOf(set);
  if (!all.length) return all;
  const stored = (ctx.customSets || {})[set.id + core.EX];
  if (!stored) return all;
  const have = new Set((stored.sents || []).map((s) => s.k || core.sentKey(s.en)));
  return all.filter((x) => !have.has(x.k));
}
// 저장할 예문 세트: 단어 차례대로, 원래 있던 해석, 전에 만든 해석, 이번에 만든 해석
function buildExSet(base, prev, tr) {
  const old = new Map(((prev && prev.sents) || []).map((s) => [s.k || core.sentKey(s.en), s]));
  const sents = [];
  const seen = new Set();
  for (const w of base.words || []) {
    const en = String(w.sen || '').trim();
    if (!en || !/[A-Za-z]/.test(en)) continue;
    const k = w.sk || core.sentKey(en);
    if (seen.has(k)) continue;
    let ko = hasKo(w.tr) ? String(w.tr).trim() : '';
    let auto = false;
    if (!ko && old.has(k)) { ko = old.get(k).ko; auto = !!old.get(k).auto; }
    if (!ko && tr.has(k)) { ko = tr.get(k); auto = true; }
    if (!ko) continue;
    seen.add(k);
    const row = auto ? { en, ko, chunks: [], wrong: [], src: w.src || '', tag: '', auto: true } : { en, ko, chunks: [], wrong: [], src: w.src || '', tag: '' };
    sents.push(w.sk ? { ...row, k: w.sk } : row);
  }
  return {
    id: base.id + core.EX, track: 's', kind: base.kind, ex: base.id, auto: sents.some((s) => s.auto),
    name: `${base.name} 예문`, note: `단어장 '${base.name}'에 붙어 있던 예문`, g: base.g || '', u: base.u || '', sents,
  };
}
async function translateBatch(sample, part, signal) {
  const lines = part.map((x, i) => `${i + 1}. [${x.w}${x.m ? `: ${x.m}` : ''}] ${x.en}`).join('\n');
  const prompt = `영어 예문을 한국 고등학생이 보는 해석으로 옮겨 주세요.
- 학생이 영어 문장과 맞춰 볼 수 있게 직역에 가깝되 자연스러운 우리말로 써요.
- 문장 끝은 '-다'로 맺어요. (예: 그는 가끔 고향을 방문한다.)
- 대괄호 안은 그 문장에서 외우는 단어와 뜻이에요. 그 단어는 주어진 뜻에 맞게 옮기고, 대괄호 내용은 해석에 넣지 않아요.
- 설명, 번호, 영어 원문을 붙이지 말고 해석만 써요.
- 문장 ${part.length}개의 차례를 그대로 지켜서 JSON으로만 답해요: {"ko": ["1번 해석", "2번 해석", ...]}

${lines}`;
  const data = await sample.json(prompt, { signal, modelTier: 'default' });
  const arr = data && Array.isArray(data.ko) ? data.ko : Array.isArray(data) ? data : [];
  if (arr.length !== part.length) throw Object.assign(new Error('count'), { code: 'count' });
  // 번호, 대괄호 힌트가 섞여 나오면 떼고, 우리말이 없으면 못 받은 것으로 쳐요
  return arr.map((t) => { const s = String(t || '').trim().replace(/^\d+[.)]\s*/, '').replace(/^\[[^\]]*\]\s*/, ''); return hasKo(s) && !/[{}]/.test(s) ? s : ''; });
}

function TranslateModal({ ctx, sets, onClose }) {
  const [plan] = useState(() => {
    const jobs = sets.map((s) => ({ s, left: trLeft(ctx, s) })).filter((j) => j.left.length);
    const uniq = new Map();
    for (const j of jobs) for (const x of j.left) if (!uniq.has(x.k)) uniq.set(x.k, x);
    return { jobs, list: [...uniq.values()], stored: { ...(ctx.customSets || {}) } };
  });
  const [step, setStep] = useState('ask');
  const [done, setDone] = useState(0);
  const [res, setRes] = useState(null);
  const ctl = useRef(null);
  const { jobs, list } = plan;
  const calls = Math.ceil(list.length / TR_BATCH);
  const occ = jobs.reduce((a, j) => a + j.left.length, 0);

  const run = async () => {
    let sample = null;
    try { sample = await useTool('sample'); } catch (e) { sample = null; }
    if (!sample) { setRes({ err: 'nosample', made: 0, sets: 0, failed: 0 }); setStep('done'); return; }
    setStep('run');
    const ac = new AbortController();
    ctl.current = ac;
    const tr = new Map();
    const savedN = new Map();
    const addIds = [];
    let failed = 0;
    let err = null;
    // 다 된 세트는 그때그때 저장해요 (멈추거나 끊겨도 만든 해석이 남게)
    const saveSets = (final) => {
      for (const j of jobs) {
        const got = j.left.filter((x) => tr.has(x.k)).length;
        if (!got || savedN.get(j.s.id) === got || (!final && got < j.left.length)) continue;
        savedN.set(j.s.id, got);
        const id = j.s.id + core.EX;
        const set = buildExSet(j.s, plan.stored[id], tr);
        plan.stored[id] = set;
        ctx.saveSet(set);
        if (!addIds.includes(id)) addIds.push(id);
      }
    };
    const one = async (part) => {
      try {
        const got = await translateBatch(sample, part, ac.signal);
        part.forEach((x, i) => { if (got[i]) tr.set(x.k, got[i]); else failed += 1; });
      } catch (e) {
        if (e && TR_STOP.includes(e.code)) throw e;
        if (e && e.code === 'count' && part.length > 1) {
          const h = Math.ceil(part.length / 2);
          await one(part.slice(0, h));
          await one(part.slice(h));
          return;
        }
        failed += part.length;
      }
    };
    for (let i = 0; i < list.length; i += TR_BATCH) {
      if (ac.signal.aborted) { err = 'cancelled'; break; }
      try { await one(list.slice(i, i + TR_BATCH)); }
      catch (e) { err = e.code || 'cancelled'; break; }
      setDone(Math.min(list.length, i + TR_BATCH));
      saveSets(false);
    }
    saveSets(true);
    if (addIds.length) {
      const L = (ctx.getLab && ctx.getLab()) || ctx.lab;
      const have = new Set((L.ssets || []).map((x) => x.id));
      const fresh = addIds.filter((id) => !have.has(id)).map((id) => ({ id, on: true }));
      if (fresh.length) ctx.saveLab({ ssets: [...(L.ssets || []), ...fresh] });
    }
    setRes({ err, made: tr.size, sets: addIds.length, failed });
    setStep('done');
  };
  const stop = () => { if (ctl.current) ctl.current.abort(); };

  let body;
  let footer = null;
  if (step === 'ask') {
    body = list.length
      ? html`<div class="v-tr">
          <p>단어장 ${fmtN(jobs.length)}개에 해석 없는 예문이 ${fmtN(occ)}개 있어요${occ !== list.length ? ` (같은 문장을 빼면 ${fmtN(list.length)}개)` : ''}. Claude가 해석을 만들어서 단어장마다 '예문' 세트로 문장에 넣어요.</p>
          <ul>
            <li>문장 ${TR_BATCH}개씩 ${fmtN(calls)}번 나눠서 부탁해요. 선생님 계정의 Claude 사용량을 써요.</li>
            <li>${calls > 10 ? '몇십 분 걸릴 수 있어요. ' : ''}중간에 멈춰도 끝난 단어장의 해석은 저장돼요.</li>
            <li>자동으로 만든 해석에는 '자동 해석' 표시가 붙어요. 문장의 보기에서 확인할 수 있어요.</li>
          </ul>
        </div>`
      : html`<div class="empty" style="padding:20px 0">고른 단어장에는 해석이 없는 예문이 없어요.</div>`;
    footer = html`<button class="btn secondary" onClick=${onClose}>취소</button>${list.length > 0 && html`<button class="btn primary" onClick=${run}><${Icon} name="sparkles" />해석 만들기</button>`}`;
  } else if (step === 'run') {
    body = html`<div class="v-tr" role="status">
      <div class="v-tr-n"><b class="num">${fmtN(done)}</b> / ${fmtN(list.length)}문장</div>
      <${Bar} value=${list.length ? done / list.length : 0} />
      <p class="faint">Claude가 해석을 만들고 있어요. 이 창을 닫지 말아 주세요.</p>
    </div>`;
    footer = html`<button class="btn secondary" onClick=${stop}>그만하기</button>`;
  } else {
    const r = res || {};
    body = html`<div class="v-tr">
      ${r.err && r.err !== 'cancelled' && html`<div class="notice amber" style="margin-bottom:12px"><${Icon} name="info" /><div>${TR_ERR[r.err] || '해석을 만들다가 멈췄어요. 잠시 뒤 이어서 해 주세요'}</div></div>`}
      <p>${r.made ? `해석 ${fmtN(r.made)}개를 만들어 예문 세트 ${fmtN(r.sets)}개를 문장에 넣었어요.` : '만든 해석이 없어요.'}${r.failed ? ` ${fmtN(r.failed)}문장은 해석을 받지 못했어요. 다시 누르면 남은 것만 만들어요.` : ''}${r.err === 'cancelled' ? ' 멈춘 뒤 남은 예문은 다시 누르면 이어서 만들어요.' : ''}</p>
      ${r.made > 0 && html`<p class="faint">문장에서 '… 예문' 세트의 보기를 누르면 해석을 확인할 수 있어요.</p>`}
    </div>`;
    footer = html`<button class="btn primary" onClick=${onClose}>확인</button>`;
  }
  return html`<${Modal} title="예문 해석 만들기" onClose=${step === 'run' ? null : onClose} footer=${footer}>${body}</${Modal}>`;
}

// ------------------------------------------------------------ 단어장, 문장
// 세트가 많으면(클래스카드 자료를 통째로 넣은 경우) 이어 붙은 같은 묶음끼리 접어서 보여 줘요.
// 여러 세트를 골라 한 번에 지우거나 끄고 켤 수 있어요. 찾기나 정리 상태로 거르면 맞는 세트만 늘어놓아요.
const BIG_LIST = 30;
const FLAT_MAX = 200;
const ST_LBL = { d: '중복', c: '합본', v: '보기만' };
const ST_CHIP = { d: 'rose', c: 'amber', v: '' };
const stOf = (set) => (set && set.kind === 'cc' ? set.st || 'k' : 'k');

function Sets({ ctx, track, openAdd, goIvy = null }) {
  const { lab, allSets, index, sindex } = ctx;
  const field = track === 's' ? 'ssets' : 'sets';
  const mine = lab[field] || [];
  const list = mine.map((x) => ({ ...x, set: allSets[x.id] })).filter((x) => x.set);
  const [peek, setPeek] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [stf0, setStf] = useState('all');
  const [openB, setOpenB] = useState(() => new Set());
  const [trOpen, setTrOpen] = useState(null);
  const trN = (set) => (track === 'w' ? trLeft(ctx, set).length : 0);
  const noun = track === 's' ? '문장' : '단어';
  const daily = track === 's' ? lab.dailyNewSent ?? 2 : lab.dailyNew;
  const bySet = track === 'w' && lab.pace === 'set';
  const onN = list.filter((x) => x.on).length;
  const total = list.filter((x) => x.on).reduce((a, x) => a + lenOf(x.set), 0);
  // 강의 단어(app.js lecPick)는 단어장 밖이라 빼고 세요
  const ix = track === 's' ? sindex : index;
  const real = ix.order.filter((k) => { const x = ix.map.get(k); return !x || !x.from || x.from.some((f) => f.kind !== 'lecture'); }).length;
  const stCnt = { d: 0, c: 0 };
  for (const x of list) { const s = stOf(x.set); if (s in stCnt) stCnt[s] += 1; }
  // 거르던 상태의 세트를 다 지우면 다시 '모든 세트'로
  const stf = (stf0 === 'd' && !stCnt.d) || (stf0 === 'c' && !stCnt.c) ? 'all' : stf0;
  // 자료 칸으로 거르기 (11/25): 교과서 단어, 구문책 문장 … 클래스카드에서 옮긴 옛 자료는 한 칸에 모아요
  const [shf0, setShf] = useState('all');
  const shCnt = {};
  for (const x of list) { const k = shelfOf(x.set); shCnt[k] = (shCnt[k] || 0) + 1; }
  const shKeys = [...SHELVES.map((t) => t.id), 'cc'].filter((k) => shCnt[k]);
  const shf = shf0 !== 'all' && !shCnt[shf0] ? 'all' : shf0;
  const qq = q.trim();
  const filtering = !!qq || stf !== 'all' || shf !== 'all';
  const shown = filtering ? list.filter((x) => (stf === 'all' || stOf(x.set) === stf) && (shf === 'all' || shelfOf(x.set) === shf) && (!qq || matchScore(x.set.name, qq) > 0 || matchScore(x.set.note || '', qq) > 0 || matchScore(metaLine(x.set), qq) > 0)) : list;
  const picked = list.filter((x) => sel.has(x.id));
  const latest = () => ((ctx.getLab && ctx.getLab()) || lab)[field] || [];
  const save = (arr) => ctx.saveLab({ [field]: arr });
  const flip = (ids, v) => setSel((s) => { const n = new Set(s); for (const id of ids) { if (v) n.add(id); else n.delete(id); } return n; });
  const swap = (a, b) => {
    const s = latest().slice();
    const i = s.findIndex((y) => y.id === a);
    const j = s.findIndex((y) => y.id === b);
    if (i < 0 || j < 0) return;
    [s[i], s[j]] = [s[j], s[i]];
    save(s);
  };
  // 묶음째 옮기기: 바로 앞(뒤) 묶음과 자리를 바꿔요
  const moveBlock = (blocks, bi, d) => {
    const j = bi + d;
    if (j < 0 || j >= blocks.length) return;
    const A = blocks[Math.min(bi, j)];
    const B = blocks[Math.max(bi, j)];
    const aIds = new Set(A.items.map((t) => t.x.id));
    const bIds = new Set(B.items.map((t) => t.x.id));
    const s = latest();
    const start = s.findIndex((y) => aIds.has(y.id));
    if (start < 0) return;
    const rest = s.filter((y) => !aIds.has(y.id) && !bIds.has(y.id));
    const before = s.slice(0, start).filter((y) => !aIds.has(y.id) && !bIds.has(y.id)).length;
    rest.splice(before, 0, ...s.filter((y) => bIds.has(y.id)), ...s.filter((y) => aIds.has(y.id)));
    save(rest);
  };
  const toggleOn = (id) => save(latest().map((x) => (x.id === id ? { ...x, on: !x.on } : x)));
  const [nameOf, setNameOf] = useState(null);   // 제목을 바꿀 세트
  const [delOf, setDelOf] = useState(null);     // 지울 세트
  const del = (x) => setDelOf(x);
  const bulkOn = (v) => {
    const ids = new Set(picked.map((x) => x.id));
    save(latest().map((y) => (ids.has(y.id) ? { ...y, on: v } : y)));
    toast(`세트 ${fmtN(ids.size)}개를 ${v ? '켰어요' : '껐어요'}`);
  };
  const bulkDel = async () => {
    const ids = new Set(picked.map((x) => x.id));
    const nMine = picked.filter((x) => (x.set.kind === 'mine' || x.set.kind === 'mock') && !x.set.ex).length;
    const nCc = picked.filter((x) => x.set.kind === 'cc').length;
    // 고른 것 지우기는 '이 반에서 빼기'예요 (11/22 GPT 재검수 voca119): 다른 반과 원래 자료는 그대로, 이미 낸 시험의 낱말은 남겨요.
    // 학원 전체에서 지우는 것은 세트 줄의 지우기 단추에서 하나씩 해요
    const body = `고른 세트 ${fmtN(ids.size)}개를 이 반 ${core.shelf(noun)}에서 빼요. 다른 반과 원래 자료는 그대로이고, 이미 낸 시험은 그대로 풀 수 있어요. 학생들이 외운 기록도 남아요.${nCc ? ' 클래스카드 세트는 클래스카드 자료에서 다시 넣을 수 있어요.' : ''}${nMine ? ` 직접 넣은 세트 ${nMine}개도 지워지지 않아요. 학원 전체에서 지우려면 세트 줄의 지우기 단추를 쓰세요.` : ''}`;
    if (!(await confirmBox({ title: `세트 ${fmtN(ids.size)}개를 이 반에서 뺄까요?`, body, ok: '빼기', danger: true }))) return;
    ctx.saveLab({ [field]: latest().filter((y) => !ids.has(y.id)), ...keepFor([...ids]) });
    setSel(new Set());
    toast(`세트 ${fmtN(ids.size)}개를 이 반에서 뺐어요`);
  };
  // 옛 판 VOCA MASTER 세트를 같은 권, 같은 Day의 아이비 보카 2.0 세트로 바꿔요 (차례와 켜기 상태는 그대로)
  // 판은 원래 목록의 세트 번호로 정해요. 선생님이 이름을 바꾼 세트도 알아봐요 (GPT PR609).
  const [ccMeta, setCcMeta] = useState(null);
  const hasCc = track === 'w' && list.some((x) => x.set.kind === 'cc');
  useEffect(() => {
    if (!hasCc || ccMeta) return undefined;
    let on = true;
    ccIndex().then((d) => on && setCcMeta(new Map(d.sets.map((m) => [m.id, m])))).catch(() => {});
    return () => { on = false; };
  }, [hasCc]);
  const metaOf = (id) => (ccMeta && ccMeta.get(id)) || allSets[id];
  const oldN = track === 'w' ? list.filter((x) => edition(metaOf(x.id)) === 'old').length : 0;
  const [swapBusy, setSwapBusy] = useState(false);
  const swapOld = async () => {
    if (swapBusy) return;
    setSwapBusy(true);
    try {
      const idx = await ccIndex();
      const byId = new Map(idx.sets.map((m) => [m.id, m]));
      const hidden = (ctx.fix && ctx.fix.hidden) || {};
      const books = v2Books(idx.sets.filter((m) => !hidden[m.id]));   // 지운 2.0 세트로는 바꾸지 않아요
      const plan = swapPlan(latest(), (id) => byId.get(id) || allSets[id], books);
      const n = plan.swaps.length + plan.drop.length;
      if (!n) { toast('바꿀 2.0 세트가 없어요'); return; }
      // 책 예문이 아직 없는 권(VETERAN 1)으로 바꾸는 것이 있으면 그 권의 옛 예문은 그대로 둔다고 알려요
      const noEx = [...new Set([...plan.swaps.map((x) => x.to), ...plan.drop.map((d) => d.into)].map(v2Code).filter(noBookEx))];
      const exLine = noEx.length ? `옛 판에 붙어 있던 예문은 2.0 예문으로 바뀌어요. 다만 책에 예문이 없는 ${noEx.map((c) => (IVY_BOOKS.find(([k]) => k === c) || [c, c])[1]).join(', ')}은 옛 예문을 그대로 둬요.` : '옛 판에 붙어 있던 예문도 2.0 예문으로 바뀌어요.';
      const body = `같은 권, 같은 Day의 ${IVY_NAME} 세트로 바꿔요. 단어장 차례와 켜기 상태는 그대로예요. ${exLine} 학생 기록은 단어마다 남아 있어서 같은 단어는 이어서 나와요.${plan.drop.length ? ` 같은 Day의 2.0 세트가 이미 있는 옛 판 ${fmtN(plan.drop.length)}개는 빼고, 둘 중 하나라도 켜져 있었으면 2.0을 켜요.` : ''}`;
      if (!(await confirmBox({ title: `옛 판 세트 ${fmtN(n)}개를 2.0으로 바꿀까요?`, body, ok: '2.0으로 바꾸기' }))) return;
      const targets = [...new Set([...plan.swaps.map((x) => x.to), ...plan.drop.map((d) => d.into)])];
      const got = new Map((await Promise.all(targets.map((id) => ccLoad(byId.get(id))))).map((x) => [x.id, x]));
      const L = (ctx.getLab && ctx.getLab()) || lab;
      const have = new Set(ctx.sindex.order);
      const exOf = (id) => { const st = (ctx.customSets || {})[id + core.EX]; return st && st.sents && st.sents.length ? st : core.exampleSet(got.get(id)); };
      const r = applySwap(L.sets || [], L.ssets || [], plan, {
        EX: core.EX,
        hasEx: (id) => exOf(id).sents.length > 0,
        fresh: (id) => exOf(id).sents.some((x) => !have.has(x.k || core.sentKey(x.en))),
        custom: (exId) => !!(ctx.customSets || {})[exId],
      });
      ctx.saveLab({ sets: r.sets, ssets: r.ssets });
      setSel(new Set());
      toast(`옛 판 세트 ${fmtN(n)}개를 ${IVY_NAME}으로 바꿨어요${r.kept.length ? `. 선생님이 해석을 만든 옛 예문 ${fmtN(r.kept.length)}개는 문장에 그대로 두었어요 (새로 넣는 2.0 예문은 꺼 두어요)` : ''}${r.keptAuto.length ? `. 2.0 예문이 아직 없어서 옛 예문 ${fmtN(r.keptAuto.length)}개는 문장에 그대로 두었어요` : ''}`);
    } catch (e) {
      toast(`${IVY_NAME}을 불러오지 못했어요. 잠시 뒤 다시 해 주세요`, 'err');
    } finally {
      setSwapBusy(false);
    }
  };
  const toggleB = (id) => setOpenB((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const peekBox = (x) => (isSent(x.set)
    ? html`<${SentPeek} ctx=${ctx} set=${x.set} />`
    : html`<div class="v-peek"><div class="pw">${x.set.words.slice(0, 120).map((w, j) => html`<span key=${j}><b class="serif">${w.en}</b> ${w.ko}</span>`)}</div></div>`);
  const row = (x, nav, inBlock) => {
    const [kl, kc] = x.set.shelf && SHELF[x.set.shelf] ? [shelfName(x.set.shelf), 'sky'] : x.set.kind === 'cc' && shelfOf(x.set) === 'ivy' ? ['아이비 보카', 'board'] : KIND[x.set.kind] || ['', ''];
    const st = stOf(x.set);
    const meta = inBlock && x.set.kind === 'cc' ? (x.set.u ? `${x.set.u} 선생님` : '') : metaLine(x.set) || x.set.note || '';
    const on = sel.has(x.id);
    return html`<div key=${x.id}>
      <div class=${`rowi ${x.on ? '' : 'off'} ${on ? 'picked' : ''}`}>
        <input type="checkbox" class="v-pickbox" checked=${on} onChange=${() => flip([x.id], !on)} aria-label=${`${x.set.name} 고르기`} />
        ${nav && html`<div class="ord"><button onClick=${() => swap(x.id, nav.up)} disabled=${!nav.up} aria-label="위로"><${Icon} name="chevronUp" size="sm" /></button><button onClick=${() => swap(x.id, nav.down)} disabled=${!nav.down} aria-label="아래로"><${Icon} name="chevronDown" size="sm" /></button></div>`}
        <div class="tx">
          <div class="nm">${x.set.name} <span class=${`chip ${kc}`} style="margin-left:4px">${kl}</span>${edChip(metaOf(x.id))}${x.set.ex && html` <span class="chip sky">예문</span>`}${x.set.auto && html` <span class="chip amber">자동 해석</span>`}${st !== 'k' && html` <span class=${`chip ${ST_CHIP[st]}`}>${ST_LBL[st]}</span>`}</div>
          <div class="meta">${fmtN(lenOf(x.set))}개${meta ? `, ${meta}` : ''}</div>
          ${trN(x.set) > 0 && html`<div class="v-trneed">해석 없는 예문 ${fmtN(trN(x.set))}개 <button type="button" class="v-link" onClick=${() => setTrOpen([x.set])}>해석 만들기</button></div>`}
          ${st !== 'k' && x.set.why && html`<div class="why">${x.set.why}</div>`}
        </div>
        <div class="acts">
          <button class="btn ghost sm" onClick=${() => setPeek(peek === x.id ? null : x.id)} aria-expanded=${peek === x.id}>${peek === x.id ? '접기' : '보기'}</button>
          <label class="v-tog"><input type="checkbox" checked=${x.on} onChange=${() => toggleOn(x.id)} />켜기</label>
          ${!x.set.ex && (x.set.kind === 'cc' || x.set.kind === 'mine' || x.set.kind === 'mock') && html`<button class="btn ghost icon sm" onClick=${() => setNameOf(x)} aria-label=${`${x.set.name} 이름 바꾸기`} title="이름 바꾸기"><${Icon} name="pencil" size="sm" /></button>`}
          <button class="btn ghost icon sm" onClick=${() => del(x)} aria-label=${`${x.set.name} 지우기`} title="지우기"><${Icon} name="trash" size="sm" /></button>
        </div>
      </div>
      ${peek === x.id && peekBox(x)}
    </div>`;
  };
  const navOf = (arr, j) => ({ up: j > 0 ? arr[j - 1].id : null, down: j < arr.length - 1 ? arr[j + 1].id : null });
  const block = (b, bi, blocks) => {
    const ids = b.items.map((t) => t.x.id);
    const nSel = ids.filter((id) => sel.has(id)).length;
    const off = b.items.filter((t) => !t.x.on).length;
    const nst = { d: 0, c: 0 };
    for (const t of b.items) { const s = stOf(t.x.set); if (s in nst) nst[s] += 1; }
    const ntr = b.items.reduce((a, t) => a + trN(t.x.set), 0);
    const isOpen = openB.has(b.id);
    const xs = b.items.map((t) => t.x);
    return html`<div class=${`v-blk ${isOpen ? 'open' : ''}`} key=${b.id}>
      <div class="v-blk-h">
        <input type="checkbox" class="v-pickbox" checked=${nSel === ids.length} ref=${partly(nSel > 0 && nSel < ids.length)} onChange=${() => flip(ids, nSel !== ids.length)} aria-label=${`${b.label.name} 묶음 모두 고르기`} />
        <button type="button" class="v-blk-t" aria-expanded=${isOpen} onClick=${() => toggleB(b.id)}>
          <${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" />
          ${b.label.kind && html`<span class="v-cc-k">${b.label.kind}</span>`}<span class="v-blk-n">${b.label.name}</span>
          <span class="v-blk-c num">${fmtN(ids.length)}개${nst.d ? `, 중복 ${fmtN(nst.d)}` : ''}${nst.c ? `, 합본 ${fmtN(nst.c)}` : ''}${off ? `, 꺼 둠 ${fmtN(off)}` : ''}${ntr ? `, 해석 없는 예문 ${fmtN(ntr)}` : ''}${nSel ? `, 고름 ${fmtN(nSel)}` : ''}</span>
        </button>
        <div class="ord"><button onClick=${() => moveBlock(blocks, bi, -1)} disabled=${bi === 0} aria-label="묶음 위로"><${Icon} name="chevronUp" size="sm" /></button><button onClick=${() => moveBlock(blocks, bi, 1)} disabled=${bi === blocks.length - 1} aria-label="묶음 아래로"><${Icon} name="chevronDown" size="sm" /></button></div>
      </div>
      ${isOpen && html`<div class="v-blk-b">${xs.map((x, j) => row(x, navOf(xs, j), true))}</div>`}
    </div>`;
  };

  let body;
  if (!list.length) {
    body = html`<div class="empty" style="padding:20px">아직 ${core.shelf(noun)}이 없어요. 위의 '자료 넣기'에서 ${track === 'w' ? '아이비 보카, 교과서 단어, 모의고사 단어' : '교과서 본문, 구문책, 영작 교재 문장'}처럼 자료 칸을 고르고 직접 입력, 엑셀, PDF·사진으로 넣어요.</div>`;
  } else if (filtering) {
    body = shown.length
      ? html`${shown.slice(0, FLAT_MAX).map((x) => row(x, null, false))}${shown.length > FLAT_MAX && html`<div class="v-more">앞의 ${FLAT_MAX}개만 보여요. 위의 '모두 고르기'는 맞는 세트 ${fmtN(shown.length)}개 전부를 골라요.</div>`}`
      : html`<div class="empty" style="padding:20px">맞는 세트가 없어요.</div>`;
  } else if (list.length <= BIG_LIST) {
    body = list.map((x, j) => row(x, navOf(list, j), false));
  } else {
    const blocks = blocksOf(list);
    body = html`<div class="v-blk-note">같은 폴더나 클래스에서 온 세트끼리 묶었어요. 묶음을 누르면 세트가 보이고, 왼쪽 상자로 묶음째 고를 수 있어요.</div>${blocks.map((b, bi) => block(b, bi, blocks))}`;
  }
  const allShown = shown.length > 0 && shown.every((x) => sel.has(x.id));
  const someShown = shown.some((x) => sel.has(x.id));

  // 반에서 빼기 전에 (11/22 GPT 재검수 PR505): 이 반에 이미 낸 시험이 이 세트에만 있는 낱말을 쓰면, 그 낱말을 반 설정(keep, skeep)에 남겨요.
  // 세트를 다시 읽지 못해도 예전 시험을 풀고 채점할 수 있어요. 찾아보기에만 쓰고 새로 배우거나 복습에는 넣지 않아요
  const keepFor = (gone) => {   // gone: 빼는 세트 번호 하나나 여러 개 (모두 빠질 때 마지막 출처가 사라지는 낱말만)
    const ids = new Set([].concat(gone));
    const sent = field === 'ssets';
    const idx = sent ? ctx.sindex : ctx.index;
    const kf = sent ? 'skeep' : 'keep';
    const out = { ...((((ctx.getLab && ctx.getLab()) || lab)[kf]) || {}) };
    let n = 0;
    for (const t of ctx.tests || []) {
      if ((t.track === 's') !== sent) continue;
      for (const it of [...(t.items || []), ...Object.values(t.per || {}).flat()]) {
        if (!it || out[it.k] || (t.snap && t.snap[it.k])) continue;
        const x = idx.map.get(it.k);
        if (!x || !x.from || !x.from.length || !x.from.every((f) => ids.has(f.id))) continue;
        out[it.k] = sent ? { en: x.en, ko: x.ko, chunks: x.chunks, wrong: x.wrong, words: x.words } : { en: x.en, pos: x.pos, ko: x.ko, kl: x.kl };
        n++;
      }
    }
    return n ? { [kf]: out } : {};
  };
  const outOne = (x) => { ctx.saveLab({ [field]: latest().filter((y) => y.id !== x.id), ...keepFor(x.id) }); flip([x.id], false); };
  return html`<div class="panel v-sets">
      ${nameOf && html`<${SetNameModal} ctx=${ctx} set=${nameOf.set} onClose=${() => setNameOf(null)} />`}
      ${delOf && html`<${SetDelModal} ctx=${ctx} x=${delOf} noun=${noun} onOut=${outOne} onClose=${() => setDelOf(null)} />`}
      <div class="panel-h"><h3>${core.shelf(noun)} 차례</h3><span class="count">켜 둔 것 ${fmtN(onN)}개${onN !== list.length ? ` (전체 ${fmtN(list.length)}개)` : ''}</span><span class="spacer"></span>
        <span class="v-sets-add">${track === 'w' && html`<${Btn} size="sm" icon="bookOpen" onClick=${() => (goIvy ? goIvy() : openAdd('ivy'))}>${IVY_NAME}</${Btn}>`}<${Btn} size="sm" kind="primary" icon="plus" onClick=${() => openAdd('shelf')}>자료 넣기</${Btn}></span></div>
      ${shKeys.length > 1 && html`<div class="v-shelfchips" role="group" aria-label="자료 칸으로 거르기">
        <button type="button" class=${shf === 'all' ? 'on' : ''} aria-pressed=${shf === 'all'} onClick=${() => setShf('all')}>전체 <span class="num">${fmtN(list.length)}</span></button>
        ${shKeys.map((k) => html`<button type="button" key=${k} class=${`${shf === k ? 'on' : ''} ${k === 'cc' ? 'old' : ''}`} aria-pressed=${shf === k} onClick=${() => setShf(k)}>${shelfName(k)} <span class="num">${fmtN(shCnt[k])}</span></button>`)}
      </div>`}
      ${list.length > 1 && html`<div class="v-sets-tools">
        <label class="v-tog v-allbox"><input type="checkbox" checked=${allShown} ref=${partly(someShown && !allShown)} onChange=${() => flip(shown.map((x) => x.id), !allShown)} />${filtering ? `맞는 세트 ${fmtN(shown.length)}개 모두 고르기` : `모두 고르기 (${fmtN(list.length)}개)`}</label>
        ${list.length > 8 && html`<label class="v-cc-q"><${Icon} name="search" size="sm" /><input class="input sm" type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="세트나 폴더 이름으로 찾기" aria-label=${`${core.shelf(noun)} 찾기`} /></label>`}
        ${stCnt.d + stCnt.c > 0 && html`<select class="input sm v-cc-who" value=${stf} onChange=${(e) => setStf(e.target.value)} aria-label="정리 상태로 거르기">
          <option value="all">모든 세트</option>
          <option value="k">남긴 세트만 (${fmtN(list.length - stCnt.d - stCnt.c)}개)</option>
          ${stCnt.d > 0 && html`<option value="d">중복이라 뺐던 세트만 (${fmtN(stCnt.d)}개)</option>`}
          ${stCnt.c > 0 && html`<option value="c">합본이라 뺐던 세트만 (${fmtN(stCnt.c)}개)</option>`}
        </select>`}
      </div>`}
      ${oldN > 0 && html`<div class="notice amber v-old2"><${Icon} name="info" /><div style="flex:1">옛 판 VOCA MASTER 세트가 ${fmtN(oldN)}개 있어요. ${IVY_NAME}이 뜻과 예문을 고친 판이라 바꿔 쓰는 게 좋아요.</div><${Btn} size="sm" kind="primary" busy=${swapBusy} onClick=${swapOld}>2.0으로 바꾸기</${Btn}></div>`}
      <div class="v-sets-body">${body}</div>
      ${picked.length > 0 && html`<div class="v-selbar" role="region" aria-label="고른 세트">
        <b>세트 ${fmtN(picked.length)}개를 골랐어요</b><span class="sp"></span>
        <${Btn} size="sm" onClick=${() => bulkOn(false)}>끄기</${Btn}>
        <${Btn} size="sm" onClick=${() => bulkOn(true)}>켜기</${Btn}>
        ${track === 'w' && picked.some((x) => trN(x.set) > 0) && html`<${Btn} size="sm" icon="sparkles" onClick=${() => setTrOpen(picked.filter((x) => trN(x.set) > 0).map((x) => x.set))}>예문 해석 만들기</${Btn}>`}
        <${Btn} size="sm" kind="danger" icon="trash" onClick=${bulkDel}>이 반에서 빼기</${Btn}>
        <${Btn} size="sm" kind="ghost" onClick=${() => setSel(new Set())}>고르기 풀기</${Btn}>
      </div>`}
      ${trOpen && html`<${TranslateModal} ctx=${ctx} sets=${trOpen} onClose=${() => setTrOpen(null)} />`}
      <div style="padding:10px 20px 16px;font-size:13px;color:var(--ink-2);border-top:1px solid var(--line-2)">켜 둔 ${core.shelf(noun)}의 ${noun}${core.josa(noun, '을', '를')} 위에서부터 차례로, ${bySet ? '하루에 세트(DAY) 하나씩 통째로' : `하루 ${daily}개씩`} 새 ${noun}${core.josa(noun, '으로', '로')} 내요. 여러 ${core.shelf(noun)}에 겹친 ${noun}${core.josa(noun, '은', '는')} 하나로 합쳐요 (${noun} ${fmtN(total)}개 중 ${fmtN(total - real)}개 겹침, 실제 ${fmtN(real)}개).</div>
    </div>`;
}

// 문장 세트 보기: 저장해 둔 세트(자동으로 만든 예문 해석, 직접 넣은 문장)는 해석을 그 자리에서 고칠 수 있어요.
// 고친 해석과 '모두 확인했어요'를 누른 해석은 '자동' 표시가 빠져요.
const PEEK_MAX = 300;
const noAuto = ({ auto, ...s }) => s;
function SentPeek({ ctx, set }) {
  const [edit, setEdit] = useState(-1);
  const [val, setVal] = useState('');
  const stored = !!(ctx.customSets || {})[set.id];
  const sents = set.sents || [];
  const nAuto = sents.filter((s) => s.auto).length;
  const put = (next) => ctx.saveSet({ ...set, sents: next, auto: next.some((s) => s.auto) });
  const save = (i) => {
    const ko = val.replace(/\s+/g, ' ').trim();
    if (!/[가-힣]/.test(ko)) { toast('우리말 해석을 써 주세요', 'err'); return; }
    put(sents.map((s, j) => (j === i ? noAuto({ ...s, ko }) : s)));
    setEdit(-1);
    toast('해석을 고쳤어요');
  };
  const confirmAll = () => {
    put(sents.map(noAuto));
    toast(`자동 해석 ${fmtN(nAuto)}개를 확인한 것으로 표시했어요`);
  };
  return html`<div class="v-peek">
    ${stored && nAuto > 0 && html`<div class="v-peek-h">자동으로 만든 해석이 ${fmtN(nAuto)}개 있어요. 이상한 것은 '고치기'로 고치고, 다 읽었으면 <button type="button" class="v-link" onClick=${confirmAll}>모두 확인했어요</button>를 눌러 주세요.</div>`}
    ${sents.slice(0, PEEK_MAX).map((s, j) => html`<div key=${j} class="ps">
      <div class="serif">${s.en}</div>
      ${edit === j
        ? html`<div class="v-edit"><textarea class="input" rows="2" value=${val} onInput=${(e) => setVal(e.target.value)} aria-label="해석 고치기"></textarea>
            <div class="v-edit-b"><button type="button" class="btn primary sm" onClick=${() => save(j)}>저장</button><button type="button" class="btn ghost sm" onClick=${() => setEdit(-1)}>취소</button></div></div>`
        : html`<div class="k">${s.ko}${s.auto && html` <span class="v-auto">자동</span>`}${stored && html` <button type="button" class="v-link sm" onClick=${() => { setEdit(j); setVal(s.ko); }}>고치기</button>`}</div>`}
    </div>`)}
    ${sents.length > PEEK_MAX && html`<div class="v-more" style="padding:8px 0 0">앞의 ${PEEK_MAX}개만 보여요 (전체 ${fmtN(sents.length)}개)</div>`}
  </div>`;
}

// 시험, 시험지 범위 고르기: 세트가 적으면 그대로 늘어놓고, 많으면 묶음별로 접고 찾기와 모두 고르기를 붙여요
export function SetPicker({ sets, pick, setPick, noun }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(() => new Set());
  if (!sets.length) return html`<div class="v-checks" style="margin-top:10px"><span style="font-size:13.5px;color:var(--muted)">켜 둔 ${core.shelf(noun)}이 없어요.</span></div>`;
  const flip = (ids, v) => setPick((s) => { const n = new Set(s); for (const id of ids) { if (v) n.add(id); else n.delete(id); } return n; });
  const box = (s) => html`<label class="v-tog" key=${s.id}><input type="checkbox" checked=${pick.has(s.id)} onChange=${() => flip([s.id], !pick.has(s.id))} />${s.name} (${fmtN(lenOf(s))})</label>`;
  if (sets.length <= 12) return html`<div class="v-checks" style="margin-top:10px">${sets.map(box)}</div>`;
  const qq = q.trim();
  const shown = qq ? sets.filter((s) => matchScore(s.name, qq) > 0 || matchScore(s.note || '', qq) > 0) : sets;
  const nPick = sets.filter((s) => pick.has(s.id)).length;
  const toggle = (id) => setOpen((o) => { const m = new Set(o); if (m.has(id)) m.delete(id); else m.add(id); return m; });
  let list;
  if (qq) {
    list = shown.length
      ? html`<div class="v-checks">${shown.slice(0, 100).map(box)}</div>${shown.length > 100 && html`<div class="v-more">앞의 100개만 보여요</div>`}`
      : html`<div class="v-more">맞는 세트가 없어요</div>`;
  } else {
    list = blocksOf(sets.map((s) => ({ id: s.id, set: s }))).map((b) => {
      const ids = b.items.map((t) => t.x.id);
      const n = ids.filter((id) => pick.has(id)).length;
      const isOpen = open.has(b.id);
      return html`<div class="v-spick-b" key=${b.id}>
        <div class="v-blk-h">
          <input type="checkbox" class="v-pickbox" checked=${n === ids.length} ref=${partly(n > 0 && n < ids.length)} onChange=${() => flip(ids, n !== ids.length)} aria-label=${`${b.label.name} 모두 고르기`} />
          <button type="button" class="v-blk-t" aria-expanded=${isOpen} onClick=${() => toggle(b.id)}>
            <${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" />${b.label.kind && html`<span class="v-cc-k">${b.label.kind}</span>`}<span class="v-blk-n">${b.label.name}</span><span class="v-blk-c num">${fmtN(n)}/${fmtN(ids.length)}</span>
          </button>
        </div>
        ${isOpen && html`<div class="v-checks v-spick-in">${b.items.map((t) => box(t.x.set))}</div>`}
      </div>`;
    });
  }
  return html`<div class="v-spick">
    <div class="v-spick-top">
      <label class="v-cc-q"><${Icon} name="search" size="sm" /><input class="input sm" type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="세트나 폴더 이름으로 찾기" aria-label="범위 세트 찾기" /></label>
      <span class="v-spick-n num">${fmtN(nPick)}개 고름 (전체 ${fmtN(sets.length)}개)</span>
      <button type="button" class="btn ghost sm" onClick=${() => flip(shown.map((s) => s.id), true)}>${qq ? '찾은 것 모두 고르기' : '모두 고르기'}</button>
      <button type="button" class="btn ghost sm" onClick=${() => flip(shown.map((s) => s.id), false)}>${qq ? '찾은 것 모두 빼기' : '모두 빼기'}</button>
    </div>
    <div class="v-spick-list">${list}</div>
  </div>`;
}

// 자료 넣기 (11/25 개편): 먼저 '무슨 자료냐'(칸)를 고르고 → 칸에 필요한 것(학년, 출판사, 단원 …)을 적고 → 넣는 방법(직접 입력, 엑셀, PDF·사진)을 골라요.
// 클래스카드 옛 자료와 기출·강의 견본은 아래 '다른 곳에서 가져오기'로 옮겼어요. start 를 주면(숙어 넣기 등) 예전 화면 그대로 열어요.
export function AddModal({ ctx, start, track = 'w', onClose, title, note = null }) {
  const { lab } = ctx;
  const [mode, setMode] = useState(start || 'shelf');
  const [fromShelf, setFromShelf] = useState(false);
  const have = new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => x.id));
  const lib = LIBRARY.filter((s) => !have.has(s.id));
  const add = (s) => {
    const L = (ctx.getLab && ctx.getLab()) || lab;
    if (isSent(s)) {
      ctx.saveLab({ ssets: [...(L.ssets || []), { id: s.id, on: true }] });
      toast(`'${s.name}'${eul(s.name)} 문장 끝에 넣었어요`);
      return;
    }
    const ssets = (L.ssets || []).slice();
    const nx = addExamples(ctx, [s], ssets);
    ctx.saveLab({ sets: [...(L.sets || []), { id: s.id, on: true }], ...(nx ? { ssets } : {}) });
    toast(`'${s.name}'${eul(s.name)} 단어장 끝에 넣었어요${nx ? '. 예문은 문장에 따로 넣었어요' : ''}`);
  };
  const group = (title, arr) => arr.length > 0 && html`<div class="v-lib-h">${title}</div>${arr.map((s) => { const [kl, kc] = KIND[s.kind]; return html`<div class="v-lib" key=${s.id}>
    <div style="flex:1;min-width:0"><div style="font-weight:700">${s.name} <span class=${`chip ${kc}`} style="margin-left:4px">${kl}</span></div><div style="font-size:13px;color:var(--muted)">${lenOf(s)}개, ${s.note}</div></div>
    <${Btn} size="sm" kind="primary" icon="plus" onClick=${() => add(s)}>넣기</${Btn}></div>`; })}`;
  const goMode = (m) => { setFromShelf(true); setMode(m); };
  const top = mode === 'shelf' ? null
    : fromShelf ? html`<div class="v-shelf-head"><button type="button" class="v-link" onClick=${() => { setFromShelf(false); setMode('shelf'); }}>← 자료 칸으로</button><b>${mode === 'cc' ? '클래스카드 옛 자료' : '기출, 강의 견본'}</b></div>`
      : html`<div class="v-addseg"><${Seg} value=${mode} onChange=${setMode} full label="넣는 방법" options=${[['ivy', IVY_NAME], ['mock', '모의고사'], ['file', 'PDF, 사진, 글'], ['cc', '클래스카드'], ['lib', '기출, 강의'], ['paste', '붙여 넣기']]} /></div>`;
  return html`<${Modal} title=${title || '자료 넣기'} onClose=${onClose} wide>${note}
    ${top}
    ${mode === 'shelf' && html`<${ShelfFlow} ctx=${ctx} track=${track} onDone=${onClose} goMode=${goMode} />`}
    ${mode === 'mock' && html`<${MockWordsForm} ctx=${ctx} onDone=${onClose} addExamples=${addExamples} />`}
    ${mode === 'file' && html`<${ImportForm} ctx=${ctx} onDone=${onClose} />`}
    ${mode === 'ivy' && html`<${IvyBooks} ctx=${ctx} />`}
    ${mode === 'cc' && html`<${CcLibrary} ctx=${ctx} />`}
    ${mode === 'lib' && html`<div style="margin-top:10px">
        ${lib.length ? html`${group('단어장', lib.filter((s) => !isSent(s)))}${group('문장', lib.filter(isSent))}` : html`<div class="empty" style="padding:20px 0">견본 자료는 다 넣었어요.</div>`}
        <div class="notice" style="margin-top:14px"><${Icon} name="info" /><div>반에 낸 강의를 다 본 학생에게는 그 강의의 단어와 문장이 다음 날 자동으로 들어가요. 선생님이 따로 넣지 않아도 돼요.</div></div>
      </div>`}
    ${mode === 'paste' && html`<${PasteForm} ctx=${ctx} onDone=${onClose} />`}
  </${Modal}>`;
}

const TRACK_LBL = { w: '단어', s: '문장', ws: '단어·문장' };
const HOWS = [['type', '직접 입력'], ['xl', '엑셀'], ['file', 'PDF·사진']];
function ShelfFlow({ ctx, track, onDone, goMode }) {
  const [sid, setSid] = useState(null);
  const [meta, setMeta] = useState({});
  const [tr, setTr] = useState('w');
  const [how, setHow] = useState('type');
  const [xl, setXl] = useState(null);   // 엑셀에서 읽은 것 { lines: '영어<탭>뜻' 줄, left: 못 읽은 뒷줄 수 }
  const sh = sid && SHELF[sid];
  if (!sh) {
    return html`<div class="v-shelfpick">
      <div class="v-shelf-q">어떤 자료를 넣을까요?</div>
      <div class="v-shelves">${SHELVES.map((s) => html`<button type="button" class="v-shelf" key=${s.id}
          onClick=${() => { setSid(s.id); setTr(s.track === 'ws' ? track : s.track); setMeta({}); setXl(null); setHow('type'); }}>
        <b>${s.name}</b><span class="d">${s.desc}</span><span class="t">${TRACK_LBL[s.track]}</span></button>`)}
        <button type="button" class="v-shelf" key="cc" onClick=${() => goMode('cc')}><b>클래스카드 옛 자료</b><span class="d">클래스카드에서 옮긴 학원 세트 (폴더·클래스별)</span><span class="t">단어·문장</span></button></div>
      <div class="v-shelf-more">다른 곳에서 가져오기: <button type="button" class="v-link" onClick=${() => goMode('cc')}>클래스카드 옛 자료</button> · <button type="button" class="v-link" onClick=${() => goMode('lib')}>기출, 강의 견본</button></div>
    </div>`;
  }
  const head = html`<div class="v-shelf-head"><button type="button" class="v-link" onClick=${() => setSid(null)}>← 자료 칸 다시 고르기</button><b>${sh.name}</b></div>`;
  if (sh.how === 'book') return html`${head}<${IvyBooks} ctx=${ctx} />`;
  if (sh.how === 'mock') return html`${head}<${MockWordsForm} ctx=${ctx} onDone=${onDone} addExamples=${addExamples} />`;
  const noun = tr === 's' ? '문장' : '단어';
  const both = sh.track === 'ws';
  const defName = metaName(sid, meta, both ? noun : '');
  const names = { w: metaName(sid, meta, both ? '단어' : ''), s: metaName(sid, meta, both ? '문장' : '') };
  const put = { shelf: sid, meta: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v)) };
  return html`${head}
    <div class="v-shelf-meta">${(sh.ask || []).map((k) => html`<${Field} key=${k} label=${ASK[k].label}><input id=${`sm-${k}`} aria-label=${ASK[k].label} value=${meta[k] || ''} placeholder=${ASK[k].ph} onInput=${(e) => setMeta((m) => ({ ...m, [k]: e.target.value }))} /></${Field}>`)}</div>
    <div class="v-shelf-how">
      ${both && how !== 'file' && html`<${Seg} value=${tr} onChange=${(v) => { setTr(v); setXl(null); }} label="넣을 것" options=${[['w', '단어'], ['s', '문장']]} />`}
      <${Seg} value=${how} onChange=${(v) => { setHow(v); setXl(null); }} label="넣는 방법" options=${HOWS} />
    </div>
    ${how === 'type' && html`<${PasteForm} key=${`t-${sid}-${tr}`} ctx=${ctx} onDone=${onDone} track=${tr} put=${put} defName=${defName} />`}
    ${how === 'xl' && (xl == null
      ? html`<${ExcelPick} noun=${noun} onLines=${setXl} />`
      : html`<div class="v-shelf-xl"><span>엑셀에서 ${fmtN(xl.lines.split('\n').filter(Boolean).length)}줄을 읽었어요. 아래에서 고치고 저장하세요.</span><button type="button" class="v-link" onClick=${() => setXl(null)}>다른 파일</button></div>
        ${xl.left > 0 && html`<div class="notice amber" style="margin-top:8px"><${Icon} name="info" /><div>시트 뒤쪽 ${fmtN(xl.left)}줄은 읽지 않았어요 (한 번에 ${fmtN(MAX_ROWS)}줄까지). 저장한 뒤 나머지를 따로 올려 주세요.</div></div>`}
        <${PasteForm} key=${`x-${sid}-${tr}-${xl.lines.length}`} ctx=${ctx} onDone=${onDone} track=${tr} put=${put} defName=${defName} init=${xl.lines} />`)}
    ${how === 'file' && html`<${ImportForm} key=${`f-${sid}`} ctx=${ctx} onDone=${onDone} put=${put} names=${names} want=${sh.track} />`}`;
}

// 엑셀(xlsx, csv)을 읽어 영어 칸과 뜻(해석) 칸을 고르게 해요. 고른 줄은 붙여 넣기 화면으로 넘겨요
const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);
function ExcelPick({ noun, onLines }) {
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [cols, setCols] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fname, setFname] = useState('');
  const pick = async (f) => {
    if (!f) return;
    setBusy(true);
    setFname(f.name);
    try {
      const r = await readSheet(f);
      if (!r.rows.length) { toast('파일에 읽을 줄이 없어요', 'err'); setRows(null); return; }
      setRows(r.rows);
      setTotal(r.total);
      setCols(guessCols(r.rows));
    } catch (e) {
      const c = e && e.code;
      toast(c === 'xls' ? '옛 엑셀(.xls)은 읽지 못해요. 엑셀에서 다른 이름으로 저장 → xlsx 로 바꿔 올려 주세요'
        : c === 'type' ? '엑셀(xlsx)이나 csv 파일을 골라 주세요'
          : c === 'big' ? '파일이 10MB보다 커요. 시트를 나눠서 올려 주세요'
            : c === 'nozip' ? '이 브라우저는 엑셀을 풀지 못해요. 크롬이나 엣지로 열거나 csv 로 저장해 올려 주세요'
              : '파일을 읽지 못했어요. 엑셀에서 xlsx 로 다시 저장해 보세요', 'err');
      setRows(null);
    } finally { setBusy(false); }
  };
  const sampleOf = (i) => { const r = rows.slice(cols.head).find((x) => (x[i] || '').trim()); return r ? String(r[i]).slice(0, 18) : ''; };
  const opts = (none) => html`${none && html`<option value="-1">없음 (뜻은 나중에)</option>`}${Array.from({ length: cols.n }, (_, i) => html`<option value=${i} key=${i}>${colName(i)}열${sampleOf(i) ? ` (${sampleOf(i)})` : ''}</option>`)}`;
  const body = rows && cols ? rows.slice(cols.head).filter((r) => (r[cols.en] || '').trim()) : [];
  return html`<div style="margin-top:12px">
    <label class="v-drop" for="xlfile">
      <${Icon} name="upload" size="lg" />
      <span class="dt">${busy ? '읽는 중이에요' : fname || '엑셀 파일을 고르세요'}</span>
      <span class="dd">${fname ? '다른 파일을 고르려면 다시 누르세요' : `xlsx, csv. 첫 시트에서 영어 칸과 ${noun === '문장' ? '해석' : '뜻'} 칸을 찾아요 (옛 .xls 는 xlsx 로 저장해 주세요)`}</span>
      <input id="xlfile" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange=${(e) => pick((e.target.files || [])[0])} />
    </label>
    ${rows && cols && html`<div class="v-xl-cols">
        <${Field} label=${`영어 ${noun}`}><select id="xl-en" class="input" aria-label=${`영어 ${noun} 칸`} value=${cols.en} onChange=${(e) => setCols({ ...cols, en: +e.target.value })}>${opts(false)}</select></${Field}>
        <${Field} label=${noun === '문장' ? '해석' : '뜻'}><select id="xl-ko" class="input" aria-label=${noun === '문장' ? '해석 칸' : '뜻 칸'} value=${cols.ko} onChange=${(e) => setCols({ ...cols, ko: +e.target.value })}>${opts(true)}</select></${Field}>
        <label class="v-tog"><input type="checkbox" checked=${cols.head === 1} onChange=${() => setCols({ ...cols, head: cols.head ? 0 : 1 })} />첫 줄은 제목줄</label>
      </div>
      <div class="v-prev"><table class="t"><thead><tr><th>영어</th><th>${noun === '문장' ? '해석' : '뜻'}</th></tr></thead><tbody>
        ${body.slice(0, 6).map((r, i) => html`<tr key=${i}><td class="serif">${r[cols.en]}</td><td>${cols.ko >= 0 ? r[cols.ko] : ''}</td></tr>`)}
      </tbody></table></div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:10px"><span style="flex:1;font-size:13px;color:var(--muted)">${fmtN(body.length)}줄${body.length > 6 ? ' (앞 6줄만 보여요)' : ''}</span>
        <${Btn} size="sm" kind="primary" disabled=${!body.length} onClick=${() => onLines({ lines: toLines(rows, cols), left: Math.max(0, total - rows.length) })}>이 줄로 가져오기</${Btn}></div>
      ${total > rows.length && html`<div class="notice amber" style="margin-top:10px"><${Icon} name="info" /><div>시트에 글자가 있는 줄이 ${fmtN(total)}줄인데, 앞 ${fmtN(MAX_ROWS)}줄만 읽었어요. 뒤의 ${fmtN(total - rows.length)}줄은 시트를 나눠서 한 번 더 올려 주세요.</div></div>`}`}
  </div>`;
}

// ------------------------------------------------------------ 클래스카드에서 옮긴 학원 자료
// 세트 3,960개를 폴더와 클래스 묶음으로 보여 주고, 고른 세트를 단어장, 문장 끝에 넣어요
const CC_SHOW = 60;
let fixIdx = { idx: null, fix: null, sets: null };
function fixedIndex(idx, fix) {
  if (!fix) return idx.sets;
  if (fixIdx.idx === idx && fixIdx.fix === fix) return fixIdx.sets;
  const gone = fix.hidden || {};
  const sets = idx.sets.filter((s) => !gone[s.id]).map((s) => {
    const name = core.fixName(s, fix);
    const g = core.fixText(s.g, fix);
    const why = s.why ? core.fixText(s.why, fix) : s.why;
    return name === s.name && g === s.g && why === s.why ? s : { ...s, name, g, why, raw: s };
  });
  fixIdx = { idx, fix, sets };
  return sets;
}

// 고른 클래스카드 세트를 단어장·문장 끝에 넣어요 (클래스카드 자료와 아이비 보카 2.0 목록이 함께 써요)
async function ccAddMany(ctx, todo) {
  const lab = ctx.lab;
  try {
    const got = await Promise.all(todo.map((m) => ccLoad(m.raw || m)));
    const L = (ctx.getLab && ctx.getLab()) || lab;
    const sets = (L.sets || []).slice();
    const ssets = (L.ssets || []).slice();
    const ids = new Set([...sets, ...ssets].map((x) => x.id));
    let nw = 0;
    let ns = 0;
    let empty = 0;
    const newWords = [];
    for (const s of got) {
      if (ids.has(s.id)) continue;
      const sent = isSent(s);
      if (!(sent ? s.sents : s.words).length) { empty += 1; continue; }
      (sent ? ssets : sets).push({ id: s.id, on: true });
      ids.add(s.id);
      if (sent) ns += 1; else { nw += 1; newWords.push(s); }
    }
    const nx = addExamples(ctx, newWords, ssets, got.filter(isSent));
    if (nw || ns || nx) ctx.saveLab({ ...(nw ? { sets } : {}), ...(ns || nx ? { ssets } : {}) });
    const exNote = nx ? (nx === 1 && got.length === 1 ? '. 예문은 문장에 따로 넣었어요' : `. 예문 세트 ${fmtN(nx)}개는 문장에 따로 넣었어요`) : '';
    if (got.length === 1) {
      toast(nw || ns ? `'${got[0].name}'${eul(got[0].name)} ${ns ? '문장' : '단어장'} 끝에 넣었어요${exNote}` : '넣을 카드가 없는 세트예요', nw || ns ? 'ok' : 'err');
    } else {
      const where = [nw && `단어장 ${fmtN(nw)}개`, ns && `문장 ${fmtN(ns)}개`].filter(Boolean).join(', ');
      toast(`세트 ${fmtN(nw + ns)}개를 넣었어요${where ? ` (${where})` : ''}${exNote}${empty ? `. 카드가 없는 세트 ${empty}개는 뺐어요` : ''}`);
    }
  } catch (e) {
    toast('클래스카드 자료를 불러오지 못했어요. 잠시 뒤 다시 해 주세요', 'err');
  }
}

// ------------------------------------------------------------ 아이비 보카 2.0 (학원이 만든 단어장, 기본으로 쓰는 자료)
// 권을 고르고 책 전체를 넣거나 Day를 골라 넣어요. 넣는 일은 클래스카드 자료와 같아요 (ccAddMany).
function IvyBooks({ ctx, asTab = false, goSets = null }) {
  const { lab, allSets } = ctx;
  const [pick, setPick] = useState(() => new Set());
  const [idx, setIdx] = useState(null);
  const [err, setErr] = useState(false);
  const [tries, setTries] = useState(0);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    let on = true;
    setErr(false);
    ccIndex().then((d) => on && setIdx(d)).catch(() => on && setErr(true));
    return () => { on = false; };
  }, [tries]);
  if (err) {
    return html`<div class="empty" style="padding:28px 0"><div class="et">${IVY_NAME}을 불러오지 못했어요</div><div style="font-size:14px">인터넷 연결을 확인하고 다시 해 주세요.</div>
      <div style="margin-top:14px"><${Btn} size="sm" icon="refresh" onClick=${() => setTries((n) => n + 1)}>다시 불러오기</${Btn}></div></div>`;
  }
  if (!idx) return html`<div class="v-busy" role="status"><span class="spin" aria-hidden="true"></span><div style="font-weight:700">${IVY_NAME}을 불러오는 중이에요</div></div>`;
  // 학원 전체에서 지운 세트(fix.hidden)는 권 목록과 넣기에서 빼요 (GPT PR505 재검수: 지운 Day 를 다시 넣으면 넣었다고 하고도 단어장에 안 보이던 것)
  const gone = (ctx.fix && ctx.fix.hidden) || {};
  const books = v2Books(idx.sets.filter((m) => !gone[m.id]));
  const mine = lab.sets || [];
  const have = new Set([...mine, ...(lab.ssets || [])].map((x) => x.id));
  const byId = new Map(idx.sets.map((m) => [m.id, m]));
  const oldN = mine.filter((x) => edition(byId.get(x.id) || allSets[x.id]) === 'old').length;
  const add = async (list, key, label) => {
    if (busy) return;
    const todo = list.filter((s) => !have.has(s.id));
    if (!todo.length) return;
    if (todo.length > 1 && !(await confirmBox({ title: `${label} Day ${fmtN(todo.length)}개를 넣을까요?`, body: `단어장 끝에 Day 차례로 들어가요. 하루에 새로 나오는 단어 수는 설정 그대로예요. 책에 실린 예문은 문장에 따로 들어가요.`, ok: '넣기' }))) return;
    setBusy(key);
    await ccAddMany(ctx, todo);
    setBusy(null);
    setPick((p) => { const n = new Set(p); for (const s of todo) n.delete(s.id); return n; });
  };
  const flip = (ids, v) => setPick((p) => { const n = new Set(p); for (const id of ids) { if (v) n.add(id); else n.delete(id); } return n; });
  const body = html`<div class="v-ivy">
    <div class="v-cc-sum">학원이 만든 단어장이에요. 고친 뜻과 책에 실린 예문이 함께 들어가요. 권마다 책 전체를 한 번에 넣거나, 'Day 고르기'에서 여러 Day를 골라 한꺼번에 넣을 수 있어요. 넣은 Day는 초록색이에요.</div>
    ${oldN > 0 && html`<div class="notice amber" style="margin-top:10px"><${Icon} name="info" /><div style="flex:1">이 반 단어장에 옛 판 VOCA MASTER 세트가 ${fmtN(oldN)}개 있어요. 단어장 탭의 '2.0으로 바꾸기'를 누르면 같은 Day의 2.0 세트로 바뀌어요.</div>${goSets && html`<${Btn} size="sm" onClick=${goSets}>단어장 탭으로</${Btn}>`}</div>`}
    ${IVY_BOOKS.map(([code, label]) => {
      const arr = books[code] || [];
      const title = `${IVY_NAME} ${label}`;
      if (!arr.length) return html`<div class="v-ivy-book off" key=${code}><div class="v-ivy-h"><b>${title}</b><span class="faint">준비 중이에요</span></div></div>`;
      const inN = arr.filter((s) => have.has(s.id)).length;
      const isOpen = open === code;
      return html`<div class="v-ivy-book" key=${code}>
        <div class="v-ivy-h">
          <b>${title}</b>
          <span class="num faint">Day ${fmtN(arr.length)}개${inN ? `, ${fmtN(inN)}개 넣음` : ''}</span>
          ${noBookEx(code) && (code === 'v1'
            ? html`<span class="chip sky" title="VETERAN 1 본책은 예문 대신 어원 분해를 실어요. 단어 카드에 책의 어원, 설명, 보탤 뜻·표현이 나와요">어원 분해</span>`
            : html`<span class="chip amber" title="단어와 뜻은 2.0 확정본이에요. 책 예문이 사이트에 연결되면 저절로 들어가요">책 예문 준비 중</span>`)}
          <button type="button" class="btn ghost sm" aria-expanded=${isOpen} onClick=${() => setOpen(isOpen ? null : code)}>${isOpen ? '접기' : 'Day 고르기'}</button>
          ${inN < arr.length
            ? html`<${Btn} size="sm" kind="primary" icon="plus" busy=${busy === code} disabled=${!!busy && busy !== code} onClick=${() => add(arr, code, title)}>${inN ? `남은 Day ${fmtN(arr.length - inN)}개 넣기` : '책 전체 넣기'}</${Btn}>`
            : html`<span class="v-cc-in"><${Icon} name="check" size="sm" />다 넣었어요</span>`}
        </div>
        ${isOpen && (() => {
          const rest = arr.filter((s) => !have.has(s.id));
          const picked = rest.filter((s) => pick.has(s.id));
          const all = rest.length > 0 && picked.length === rest.length;
          return html`<div class="v-ivy-pickbar">
              <label class="v-tog"><input type="checkbox" checked=${all} ref=${partly(picked.length > 0 && !all)} disabled=${!rest.length} onChange=${() => flip(rest.map((s) => s.id), !all)} />남은 Day 모두 고르기</label>
              <span class="sp"></span>
              <${Btn} size="sm" kind="primary" icon="plus" busy=${busy === `p-${code}`} disabled=${!picked.length || (!!busy && busy !== `p-${code}`)} onClick=${() => add(picked, `p-${code}`, title)}>${picked.length ? `고른 Day ${fmtN(picked.length)}개 넣기` : 'Day를 골라 주세요'}</${Btn}>
            </div>
            <div class="v-ivy-days">${arr.map((s) => {
              const inIt = have.has(s.id);
              const on = pick.has(s.id);
              return html`<button type="button" key=${s.id} class=${`v-ivy-day ${inIt ? 'in' : on ? 'on' : ''}`} disabled=${inIt || !!busy} aria-pressed=${inIt ? undefined : on} title=${inIt ? `${s.name} (넣었어요)` : s.name} aria-label=${inIt ? `Day ${s.day} 넣었어요` : `Day ${s.day} 고르기`} onClick=${() => flip([s.id], !on)}>${inIt ? html`<${Icon} name="check" size="sm" /> ` : ''}Day ${s.day}</button>`;
            })}</div>`;
        })()}
      </div>`;
    })}
    <${TopicBooks} ctx=${ctx} />
  </div>`;
  if (!asTab) return body;
  return html`<div class="panel v-ivy-tab"><div class="panel-h"><h3>${IVY_NAME}</h3><span class="count">학원 단어장, 이 반에 넣은 Day ${fmtN(mine.filter((x) => isV2(x.id)).length)}개</span></div><div style="padding:0 20px 20px">${body}</div></div>`;
}

// 준비 중인 권 미리 보기 (12/12): 단원을 고르면 그 단원 카드(낱말·뜻·예문)와 책 문항(떠올리기 빈칸, 선택형)을 읽기만 해요
function TopicPreview({ units, sets, b }) {
  const [u, setU] = useState(units[0] ? units[0].u : 0);
  const set = sets[topicSetId(b, u)];
  const words = (set && set.words) || [];
  const recs = words.flatMap((w) => (w.rec || []).filter((r) => r.u === u).map((r) => ({ ...r, en: w.en })));
  recs.sort((a, c) => a.q - c.q);
  const qn = (n) => '①②③④⑤⑥⑦⑧⑨⑩⑪⑫'[n - 1] || n;
  return html`<div class="v-ivy-pickbar" style="flex-wrap:wrap;gap:6px">
      <label class="faint" for=${`tp-pv-${b}`}>단원</label>
      <select id=${`tp-pv-${b}`} value=${u} onChange=${(e) => setU(Number(e.target.value))}>${units.map((x) => html`<option key=${x.u} value=${x.u}>${String(x.u).padStart(2, '0')} ${x.topic || ''}</option>`)}</select>
    </div>
    <div style="padding:6px 4px 10px;font-size:14px;line-height:1.55">
      ${words.filter((w) => !w.rev && !w.mq).map((w) => html`<div key=${w.k} style="margin:8px 0"><b class="en">${w.en}</b> ${w.ko}${w.ant && w.ant.length ? html` <span class="faint">↔ ${w.ant.join(', ')}</span>` : ''}${w.syn && w.syn.length && b !== 'syn' ? html` <span class="faint">= ${w.syn.join(', ')}</span>` : ''}
        ${w.sen && html`<div class="faint en" style="font-size:13px">${w.sen}</div>`}</div>`)}
      ${words.filter((w) => w.mq).map((w) => html`<div key=${w.k} style="margin:10px 0"><div><b>${w.mq.ask}</b></div><div class="en">${core.markSegs(w.mq.stem, w.mq.marks).map((g, i) => (g.b ? html`<b key=${i}>${g.t}</b>` : g.t))}</div>
        <ol style="margin:4px 0 0 18px">${w.mq.opts.map((o, i) => html`<li key=${i} class="en" style=${i === w.mq.ans ? 'font-weight:700' : ''}>${o}${i === w.mq.ans ? ' (정답)' : ''}</li>`)}</ol>
        ${w.mq.why && html`<div class="faint" style="font-size:13px">${w.mq.why}</div>`}${w.mq.why2 && html`<div class="faint" style="font-size:13px;margin-top:2px">${w.mq.why2}</div>`}</div>`)}
      ${recs.length > 0 && html`<div style="margin-top:12px"><b>덮고 떠올리기</b>${recs.map((r) => html`<div key=${r.q} class="en" style="margin:6px 0">${qn(r.q)} ${r.sen} <span class="faint">→ ${r.ans}</span></div>`)}</div>`}
    </div>`;
}
// 증보 편과 MASTER (12/2, topic.js): 권마다 '책 전체 넣기'와 '단원 고르기'. 넣은 단원은 반 단어장(lab.sets)에 번호만 남고
// 카드는 /api/voca/topic 에서 읽어요. 본책 Day 세트와 똑같이 오늘의 단어, 퀴즈, 시험, 숙제에 쓰여요
function TopicBooks({ ctx }) {
  const { lab } = ctx;
  const [info, setInfo] = useState({});
  const [open, setOpen] = useState(null);
  const [pick, setPick] = useState(() => new Set());
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    let on = true;
    for (const [b] of TOPIC_BOOKS) {
      topicLoad(b).then((r) => on && setInfo((x) => ({ ...x, [b]: { units: r.units, sets: r.sets } }))).catch((e) => on && setInfo((x) => ({ ...x, [b]: { err: e } })));
    }
    return () => { on = false; };
  }, []);
  const have = new Set((lab.sets || []).map((x) => x.id));
  const add = async (ids, key, label) => {
    const todo = ids.filter((id) => !have.has(id));
    if (!todo.length || busy) return;
    if (todo.length > 1 && !(await confirmBox({ title: `${label} 단원 ${fmtN(todo.length)}개를 넣을까요?`, body: '단어장 끝에 단원 차례로 들어가요. 하루에 새로 나오는 단어 수는 설정 그대로예요.', ok: '넣기' }))) return;
    setBusy(key);
    const L = (ctx.getLab && ctx.getLab()) || lab;
    const sets = (L.sets || []).slice();
    const ids2 = new Set(sets.map((x) => x.id));
    for (const id of todo) if (!ids2.has(id)) sets.push({ id, on: true });
    ctx.saveLab({ sets });
    toast(todo.length === 1 ? `${label} 단원을 단어장 끝에 넣었어요` : `${label} 단원 ${fmtN(todo.length)}개를 넣었어요`);
    setBusy(null);
    setPick((p) => { const n = new Set(p); for (const id of todo) n.delete(id); return n; });
  };
  return html`<div class="v-ivy-sub"><div class="v-cc-sum" style="margin-top:18px"><b>증보 편과 MASTER</b> 책 단원 그대로예요. 낱말 기록은 본책 Day와 따로 남아요.</div>
    ${TOPIC_BOOKS.map(([b, label]) => {
      const it = info[b];
      const title = `${IVY_NAME} ${label}`;
      if (!it) return html`<div class="v-ivy-book off" key=${b}><div class="v-ivy-h"><b>${title}</b><span class="faint">불러오는 중이에요</span></div></div>`;
      if (it.err) return html`<div class="v-ivy-book off" key=${b}><div class="v-ivy-h"><b>${title}</b><span class="faint">${topicWhy(it.err.message)}</span></div></div>`;
      const ids = it.units.map((u) => topicSetId(b, u.u));
      const inN = ids.filter((id) => have.has(id)).length;
      const isOpen = open === b;
      if (TOPIC_DRAFT.has(b)) {
        // 준비 중인 권 (12/12): 반에 넣는 단추는 막고, 원장님이 정하실 수 있게 단원 내용을 미리 볼 수 있어요
        return html`<div class="v-ivy-book v-topic-draft" key=${b}><div class="v-ivy-h"><b>${title}</b><span class="num faint">단원 ${fmtN(ids.length)}개, 낱말 ${fmtN(it.units.reduce((a, u) => a + u.n, 0))}개</span><span class="faint">준비 중이에요. 원장님이 정하시면 반에 넣을 수 있어요.</span>
          <button type="button" class="btn ghost sm" aria-expanded=${isOpen} onClick=${() => setOpen(isOpen ? null : b)}>${isOpen ? '접기' : '미리 보기'}</button></div>
          ${isOpen && html`<${TopicPreview} units=${it.units} sets=${it.sets || {}} b=${b} />`}</div>`;
      }
      return html`<div class="v-ivy-book" key=${b}>
        <div class="v-ivy-h">
          <b>${title}</b>
          <span class="num faint">단원 ${fmtN(ids.length)}개, 낱말 ${fmtN(it.units.reduce((a, u) => a + u.n, 0))}개${inN ? `, ${fmtN(inN)}개 넣음` : ''}</span>
          <button type="button" class="btn ghost sm" aria-expanded=${isOpen} onClick=${() => setOpen(isOpen ? null : b)}>${isOpen ? '접기' : '단원 고르기'}</button>
          ${inN < ids.length
            ? html`<${Btn} size="sm" kind="primary" icon="plus" busy=${busy === b} disabled=${!!busy && busy !== b} onClick=${() => add(ids, b, title)}>${inN ? `남은 단원 ${fmtN(ids.length - inN)}개 넣기` : '책 전체 넣기'}</${Btn}>`
            : html`<span class="v-cc-in"><${Icon} name="check" size="sm" />다 넣었어요</span>`}
        </div>
        ${isOpen && (() => {
          const rest = ids.filter((id) => !have.has(id));
          const picked = rest.filter((id) => pick.has(id));
          return html`<div class="v-ivy-pickbar">
              <span class="sp"></span>
              <${Btn} size="sm" kind="primary" icon="plus" busy=${busy === `p-${b}`} disabled=${!picked.length || (!!busy && busy !== `p-${b}`)} onClick=${() => add(picked, `p-${b}`, title)}>${picked.length ? `고른 단원 ${fmtN(picked.length)}개 넣기` : '단원을 골라 주세요'}</${Btn}>
            </div>
            <div class="v-ivy-days">${it.units.map((u) => {
              const id = topicSetId(b, u.u);
              const inIt = have.has(id);
              const on = pick.has(id);
              return html`<button type="button" key=${id} class=${`v-ivy-day ${inIt ? 'in' : on ? 'on' : ''}`} disabled=${inIt || !!busy} aria-pressed=${inIt ? undefined : on} title=${`${String(u.u).padStart(2, '0')}단원 ${u.topic}`}
                onClick=${() => setPick((p) => { const n = new Set(p); if (on) n.delete(id); else n.add(id); return n; })}>${inIt ? html`<${Icon} name="check" size="sm" /> ` : ''}${String(u.u).padStart(2, '0')}단원</button>`;
            })}</div>`;
        })()}
      </div>`;
    })}
  </div>`;
}

function CcLibrary({ ctx }) {
  const { lab } = ctx;
  const [idx, setIdx] = useState(null);
  const [err, setErr] = useState(false);
  const [tries, setTries] = useState(0);
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [stf, setStf] = useState('all');
  const [who, setWho] = useState('all');
  const [open, setOpen] = useState([]);
  const [peek, setPeek] = useState(null);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    let on = true;
    setErr(false);
    ccIndex().then((d) => on && setIdx(d)).catch(() => on && setErr(true));
    return () => { on = false; };
  }, [tries]);
  if (err) {
    return html`<div class="empty" style="padding:28px 0"><div class="et">클래스카드 자료를 불러오지 못했어요</div><div style="font-size:14px">인터넷 연결을 확인하고 다시 해 주세요.</div>
      <div style="margin-top:14px"><${Btn} size="sm" icon="refresh" onClick=${() => setTries((n) => n + 1)}>다시 불러오기</${Btn}></div></div>`;
  }
  if (!idx) return html`<div class="v-busy" role="status"><span class="spin" aria-hidden="true"></span><div style="font-weight:700">클래스카드 자료를 불러오는 중이에요</div></div>`;

  const sm = idx.summary || {};
  const isets = fixedIndex(idx, ctx.fix);
  const whoName = (u) => (u ? `${u} 선생님` : idx.owner ? `${idx.owner} 선생님` : '내가 만든 세트');
  const have = new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => x.id));
  const byUser = {};
  const bySt = {};
  for (const s of isets) { byUser[s.u] = (byUser[s.u] || 0) + 1; bySt[s.st || 'k'] = (bySt[s.st || 'k'] || 0) + 1; }
  const users = Object.entries(byUser).sort((a, b) => (a[0] ? 1 : 0) - (b[0] ? 1 : 0) || b[1] - a[1]);
  const pass = (s) => (type === 'all' || s.t === type) && (stf === 'all' || (s.st || 'k') === stf) && (who === 'all' || (who === 'me' ? !s.u : s.u === who));
  const sortSets = (a, b) => natural(a.name, b.name) || (a.t === b.t ? 0 : a.t === 'w' ? -1 : 1);
  const addable = (s) => ccCanAdd(s) && !have.has(s.id) && edition(s.raw || s) !== 'old';

  const add = async (list, key) => {
    if (busy) return;
    const todo = list.filter(addable);
    if (!todo.length) return;
    setBusy(key || todo[0].id);
    await ccAddMany(ctx, todo);
    setBusy(null);
  };
  const addAll = async (key, rest) => {
    if (rest.length > 20) {
      const nw = rest.filter((s) => s.t === 'w').length;
      const ns = rest.length - nw;
      const parts = [nw && `단어 세트 ${fmtN(nw)}개`, ns && `문장 세트 ${fmtN(ns)}개`].filter(Boolean).join(', ');
      const dest = nw && ns ? '단어장과 문장' : nw ? '단어장' : '문장';
      if (!(await confirmBox({ title: `세트 ${fmtN(rest.length)}개를 모두 넣을까요?`, body: `${parts}가 ${dest} 끝에 차례로 들어가요. 하루에 새로 나오는 수는 설정 그대로예요. 넣은 뒤에 단어장, 문장에서 골라 지울 수 있어요.`, ok: '모두 넣기' }))) return;
    }
    add(rest, key);
  };
  const toggle = (g) => setOpen((o) => (o.includes(g) ? o.filter((x) => x !== g) : [...o, g]));

  const row = (s, showWhere) => {
    const st = s.st || 'k';
    return html`<div class="v-cc-item" key=${s.id}>
      <div class="v-cc-row">
        <div style="flex:1;min-width:0">
          <div class="v-cc-nm">${s.name}${edChip(s.raw || s)}</div>
          <div class="v-cc-meta"><span class=${`chip ${s.t === 's' ? 'ivy' : s.t === 'w' ? 'sky' : ''}`}>${s.t === 's' ? '문장' : s.t === 'w' ? '단어' : '보기만'}</span>${st === 'd' || st === 'c' ? html`<span class=${`chip ${ST_CHIP[st]}`}>${ST_LBL[st]}</span>` : null}<span class="num">${fmtN(s.n)}개</span>${s.u && html`<span class="chip amber">${s.u} 선생님</span>`}${showWhere && html`<span class="v-cc-w">${groupLabel(s.g).name}</span>`}</div>
          ${s.why && html`<div class="v-cc-why">${s.why}</div>`}
          ${edition(s.raw || s) === 'old' && html`<div class="v-cc-why">${IVY_NAME}이 고친 판이라 옛 판은 넣지 않아요. '${IVY_NAME}' 칸에서 같은 책을 넣어 주세요.</div>`}
          ${s.x > 0 && html`<div class="v-cc-why">예문 ${fmtN(s.x)}개는 넣을 때 문장에 따로 들어가요</div>`}
          ${s.y > 0 && html`<div class="v-cc-why">해석 없는 예문 ${fmtN(s.y)}개는 넣은 뒤 단어장에서 해석을 만들 수 있어요</div>`}
        </div>
        <button type="button" class="btn ghost sm" onClick=${() => setPeek(peek === s.id ? null : s.id)} aria-expanded=${peek === s.id}>${peek === s.id ? '접기' : '보기'}</button>
        ${!ccCanAdd(s) ? null : have.has(s.id) ? html`<span class="v-cc-in"><${Icon} name="check" size="sm" />넣었어요</span>` : edition(s.raw || s) === 'old' ? null
          : html`<${Btn} size="sm" kind="primary" icon="plus" busy=${busy === s.id} disabled=${!!busy && busy !== s.id} onClick=${() => add([s])}>넣기</${Btn}>`}
      </div>
      ${peek === s.id && html`<${CcPeek} meta=${s} />`}
    </div>`;
  };

  let body;
  const qq = q.trim();
  if (qq) {
    const hits = [];
    for (const s of isets) {
      if (!pass(s)) continue;
      const sc = Math.max(matchScore(s.name, qq), matchScore(groupLabel(s.g).name, qq) ? 1 : 0);
      if (sc) hits.push([sc, s]);
    }
    hits.sort((a, b) => b[0] - a[0] || sortSets(a[1], b[1]));
    const rest = hits.map(([, s]) => s).filter(addable);
    body = hits.length
      ? html`<div class="v-cc-allbar"><span>찾은 세트 ${fmtN(hits.length)}개${hits.length > CC_SHOW ? `, 앞의 ${CC_SHOW}개만 보여요` : ''}</span>
          ${rest.length > 1 && html`<${Btn} size="sm" icon="plus" busy=${busy === 'hits'} disabled=${!!busy && busy !== 'hits'} onClick=${() => addAll('hits', rest)}>찾은 세트 ${fmtN(rest.length)}개 모두 넣기</${Btn}>`}</div>
        <div class="v-cc-list">${hits.slice(0, CC_SHOW).map(([, s]) => row(s, true))}</div>`
      : html`<div class="empty" style="padding:24px 0">'${qq}'에 맞는 세트가 없어요.</div>`;
  } else {
    const groups = new Map();
    for (const s of isets) {
      if (!pass(s)) continue;
      if (!groups.has(s.g)) groups.set(s.g, []);
      groups.get(s.g).push(s);
    }
    const glist = [...groups.entries()].sort((a, b) => groupRank(a[0]) - groupRank(b[0]) || natural(a[0], b[0]));
    const restAll = glist.flatMap(([, arr]) => arr.slice().sort(sortSets)).filter(addable);
    body = glist.length
      ? html`<div class="v-cc-allbar"><span>묶음 ${fmtN(glist.length)}개, 누르면 세트가 보여요</span>
          ${restAll.length > 1 && html`<${Btn} size="sm" icon="plus" busy=${busy === '*'} disabled=${!!busy && busy !== '*'} onClick=${() => addAll('*', restAll)}>남은 세트 ${fmtN(restAll.length)}개 모두 넣기</${Btn}>`}</div>
        <div class="v-cc-groups">${glist.map(([g, arr]) => {
          const isOpen = open.includes(g);
          const { kind, name } = groupLabel(g);
          const rest = arr.filter(addable).sort(sortSets);
          const inN = arr.filter((s) => have.has(s.id)).length;
          return html`<div class=${`v-cc-grp ${isOpen ? 'open' : ''}`} key=${g}>
            <button type="button" class="v-cc-gh" aria-expanded=${isOpen} onClick=${() => toggle(g)}>
              <${Icon} name=${isOpen ? 'chevronDown' : 'chevronRight'} size="sm" />
              ${kind && html`<span class="v-cc-k">${kind}</span>`}<span class="v-cc-gn">${name}</span>
              <span class="v-cc-gc num">${fmtN(arr.length)}개${inN ? `, ${fmtN(inN)}개 넣음` : ''}</span>
            </button>
            ${isOpen && html`<div class="v-cc-body">
              ${rest.length > 1 && html`<div class="v-cc-all"><${Btn} size="sm" icon="plus" busy=${busy === g} disabled=${!!busy && busy !== g} onClick=${() => addAll(g, rest)}>남은 세트 ${fmtN(rest.length)}개 모두 넣기</${Btn}></div>`}
              ${arr.slice().sort(sortSets).map((s) => row(s, false))}
            </div>`}
          </div>`;
        })}</div>`
      : html`<div class="empty" style="padding:24px 0">고른 조건에 맞는 세트가 없어요.</div>`;
  }

  return html`<div class="v-cc">
    <div class="v-cc-sum">클래스카드에서 읽어 온 세트 ${fmtN(sm.total_sets || isets.length)}개를 모두 보여 줘요. 정리하면서 남긴 세트 ${fmtN(bySt.k || 0)}개, 중복이라 뺐던 세트 ${fmtN(bySt.d || 0)}개, 합본이라 뺐던 세트 ${fmtN(bySt.c || 0)}개는 넣을 수 있고, 드릴, 용어, 국어 자료 ${fmtN(bySt.v || 0)}개는 단어, 문장 카드로 바꿀 수 없어서 보기만 돼요. 세트마다 뺀 이유가 적혀 있어요.</div>
    <div class="v-cc-bar">
      <label class="v-cc-q"><${Icon} name="search" size="sm" /><input class="input sm" type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="세트 이름이나 폴더 이름으로 찾기" aria-label="세트 찾기" /></label>
      <${Seg} value=${type} onChange=${setType} label="세트 종류" options=${[['all', '전체'], ['w', '단어'], ['s', '문장']]} />
      <select class="input sm v-cc-who" value=${stf} onChange=${(e) => setStf(e.target.value)} aria-label="정리 상태">
        <option value="all">모든 세트 (${fmtN(isets.length)}개)</option>
        <option value="k">남긴 세트 (${fmtN(bySt.k || 0)}개)</option>
        <option value="d">중복이라 뺐던 세트 (${fmtN(bySt.d || 0)}개)</option>
        <option value="c">합본이라 뺐던 세트 (${fmtN(bySt.c || 0)}개)</option>
        <option value="v">보기만 되는 세트 (${fmtN(bySt.v || 0)}개)</option>
      </select>
      <select class="input sm v-cc-who" value=${who} onChange=${(e) => setWho(e.target.value)} aria-label="만든 선생님">
        <option value="all">모든 선생님</option>
        ${users.map(([u, n]) => html`<option value=${u || 'me'} key=${u || 'me'}>${whoName(u)} (${fmtN(n)}개)</option>`)}
      </select>
    </div>
    ${body}
  </div>`;
}

// 클래스카드 세트 카드 미리 보기 (넣기 전에, 뺐던 세트와 보기만 되는 세트도)
function CcPeek({ meta }) {
  const [it, setIt] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let on = true;
    ccRaw(meta).then((x) => on && setIt(x || { t: meta.t, b: [] })).catch(() => on && setErr(true));
    return () => { on = false; };
  }, [meta.id]);
  if (err) return html`<div class="v-peek cc">카드를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.</div>`;
  if (!it) return html`<div class="v-peek cc">카드를 불러오는 중이에요</div>`;
  const rows = it.b.slice(0, 80);
  const more = Math.max(meta.n || 0, it.b.length) - rows.length;
  let inner;
  if (it.t === 'w') inner = html`<div class="pw">${rows.map((b, j) => html`<span key=${j}><b class="serif">${b[0]}</b> ${b[1]}</span>`)}</div>`;
  else if (it.t === 's') inner = rows.map((b, j) => html`<div key=${j} class="ps"><div class="serif">${b[0]}</div><div class="k">${b[1]}</div></div>`);
  else inner = rows.map((b, j) => html`<div key=${j} class="ps">${b[0] && html`<div style="font-weight:650">${b[0]}</div>`}${b[1] && html`<div>${b[1]}</div>`}${b[2] && html`<div class="k">${b[2]}</div>`}</div>`);
  return html`<div class="v-peek cc">${rows.length ? inner : html`<div class="k">카드에 적힌 내용이 없어요.</div>`}${more > 0 && html`<div class="v-more">앞의 ${rows.length}개만 보여요 (전체 ${fmtN(rows.length + more)}개)</div>`}</div>`;
}

// ------------------------------------------------------------ PDF, 사진, 글에서 뽑기
const ERR = {
  not_granted: '자동 분석을 허락하지 않았어요. 단어는 붙여 넣기로 넣을 수 있어요',
  sampling_disabled: '이 계정에서는 자동 분석을 쓸 수 없어요',
  rate_limited: '잠시 뒤 다시 눌러 주세요',
  session_expired: '다시 로그인한 뒤 해 주세요',
  images_unavailable: '이 화면에서는 그림을 읽을 수 없어요. 글자가 있는 PDF나 글로 넣어 주세요',
  image_rejected: '사진을 읽지 못했어요. 다른 사진으로 해 주세요',
  prompt_too_large: '자료가 너무 길어요. 나눠서 올려 주세요',
  scan: '글자가 없는 PDF예요. 이 화면에서는 그림을 읽을 수 없어요',
  nosample: '학원 PC 엔진에 Claude가 연결되어 있지 않아요. 단어는 붙여 넣기로 넣어 주세요',
  empty: '자료에서 글자를 찾지 못했어요',
  load: 'PDF를 열지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요',
};
// put: 자료 칸에서 왔을 때 세트에 남길 { shelf, meta }, names: 기본 이름 { w, s }, want: 칸이 받는 것 ('w', 's', 'ws')
function ImportForm({ ctx, onDone, put = null, names = null, want = 'ws' }) {
  const { index, sindex } = ctx;
  const [src, setSrc] = useState('file');
  const [files, setFiles] = useState([]);
  const [text, setText] = useState('');
  const [step, setStep] = useState('pick');
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState('');
  const [words, setWords] = useState([]);
  const [sents, setSents] = useState([]);
  const [wName, setWName] = useState('');
  const [sName, setSName] = useState('');
  const [view, setView] = useState('w');
  const ctl = useRef(null);
  const ready = src === 'file' ? files.length > 0 : text.trim().length > 20;

  const run = async () => {
    let sample = null;
    try { sample = await useTool('sample'); } catch (e) { sample = null; }
    setStep('busy');
    setMsg('자료를 읽는 중이에요');
    setNote('');
    try {
      let body = '', images = [], base = '붙여 넣은 자료', extra = '';
      if (src === 'text') body = text;
      else {
        const pdf = files.find(isPdf);
        base = (pdf || files[0]).name.replace(/\.[^.]+$/, '').slice(0, 30);
        if (pdf) {
          const r = await readPdf(pdf);
          if (r.total > MAX_PAGES) extra = `PDF ${r.total}쪽 가운데 앞 ${MAX_PAGES}쪽을 읽었어요. `;
          if (looksScanned(r.pages)) {
            if (!sample || !(await canImages(sample))) throw Object.assign(new Error('scan'), { code: 'scan' });
            setMsg('글자가 없는 PDF라서 쪽을 그림으로 바꾸는 중이에요');
            images = await renderPages(r.doc, MAX_IMAGE_PAGES);
            if (r.total > MAX_IMAGE_PAGES) extra = `글자가 없는 PDF라서 앞 ${MAX_IMAGE_PAGES}쪽을 그림으로 읽었어요. `;
          } else body = r.pages.join('\n\n');
        } else {
          images = files.filter(isImage).slice(0, MAX_IMAGE_PAGES);
          if (!sample || !(await canImages(sample))) throw Object.assign(new Error('images'), { code: 'images_unavailable' });
        }
      }
      let got;
      if (!sample) {
        const ws = parseWordLines(body);
        if (!ws.length) throw Object.assign(new Error('nosample'), { code: 'nosample' });
        got = { words: ws, sents: [] };
        extra += '이 화면에서는 자동 분석을 쓸 수 없어서 단어와 뜻이 나란히 적힌 줄만 읽었어요. ';
      } else {
        ctl.current = new AbortController();
        setMsg('단어와 문장을 고르고 뜻과 해석을 붙이는 중이에요');
        got = await analyze({ sample, text: body, images, signal: ctl.current.signal, onStep: (i, n) => setMsg(n > 1 ? `단어와 문장을 고르는 중이에요 (${i}/${n}묶음)` : '단어와 문장을 고르고 뜻과 해석을 붙이는 중이에요') });
        if (got.failed) extra += `${got.jobs}묶음 가운데 ${got.failed}묶음은 분석하지 못했어요. 다시 넣으면 채울 수 있어요. `;
      }
      if (!got.words.length && !got.sents.length) throw Object.assign(new Error('empty'), { code: 'empty' });
      // 문장 칸이면 뽑은 단어는 꺼 두고, 단어 칸이면 문장을 꺼 둬요 (선생님이 다시 켤 수 있어요)
      setWords(got.words.map((w) => ({ ...w, on: want !== 's', dup: index.map.has(core.keyOf(w.en)) })));
      setSents(got.sents.map((s) => ({ ...s, on: want !== 'w', dup: sindex.map.has(core.sentKey(s.en)) })));
      setWName((names && names.w) || `${base} 단어`);
      setSName((names && names.s) || `${base} 문장`);
      setView(want === 's' ? (got.sents.length ? 's' : 'w') : got.words.length ? 'w' : 's');
      setNote(extra.trim());
      setStep('review');
    } catch (e) {
      setStep('pick');
      if (e && e.code === 'cancelled') return;
      toast(ERR[e && e.code] || '분석이 끝나지 않았어요. 다시 눌러 주세요', 'err');
    }
  };
  const stop = () => { if (ctl.current) ctl.current.abort(); };
  const setW = (i, patch) => setWords((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const setS = (i, patch) => setSents((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const nW = words.filter((w) => w.on && w.ko.trim()).length;
  const nS = sents.filter((s) => s.on && s.ko.trim()).length;
  const save = () => {
    const W = words.filter((w) => w.on && w.ko.trim()).map(({ on, dup, ...w }) => ({ ...w, ko: w.ko.trim(), kl: w.ko.trim() }));
    const S = sents.filter((s) => s.on && s.ko.trim()).map(({ on, dup, ...s }) => ({ ...s, ko: s.ko.trim() }));
    if (!W.length && !S.length) { toast('넣을 것을 골라 주세요', 'err'); return; }
    const stamp = Date.now().toString(36);
    const patch = {};
    const ssets = [...(ctx.lab.ssets || [])];
    if (S.length) {
      const id = 'mine-s-' + stamp;
      ctx.saveSet({ id, track: 's', kind: 'mine', ...(put || {}), name: sName.trim() || '올린 자료 문장', note: '올린 자료에서 뽑음', sents: S });
      ssets.push({ id, on: true });
      patch.ssets = ssets;
    }
    let nx = 0;
    if (W.length) {
      const set = { id: 'mine-' + stamp, kind: 'mine', ...(put || {}), name: wName.trim() || '올린 자료 단어', note: '올린 자료에서 뽑음', words: W };
      ctx.saveSet(set);
      patch.sets = [...ctx.lab.sets, { id: set.id, on: true }];
      nx = addExamples(ctx, [set], ssets, S.length ? [{ sents: S }] : []);
      if (nx) patch.ssets = ssets;
    }
    ctx.saveLab(patch);
    toast(`단어 ${W.length}개, 문장 ${S.length}개를 넣었어요${nx ? '. 단어에 붙은 예문은 문장에 따로 넣었어요' : ''}`);
    onDone();
  };

  if (step === 'busy') return html`<div class="v-busy" role="status"><span class="spin" aria-hidden="true"></span><div style="font-weight:700">${msg}</div>
    <div style="font-size:13px;color:var(--muted)">자료 길이에 따라 30초에서 2분쯤 걸려요.</div>
    <button class="btn secondary sm" onClick=${stop}>그만하기</button></div>`;

  if (step === 'review') return html`<div style="margin-top:14px">
    ${note && html`<div class="notice amber" style="margin-bottom:12px"><${Icon} name="info" /><div>${note}</div></div>`}
    <${Seg} value=${view} onChange=${setView} label="뽑은 것" options=${[['w', `단어 ${words.length}`], ['s', `문장 ${sents.length}`]]} />
    ${view === 'w' && html`<div style="margin-top:12px">
      <${Field} label="단어장 이름"><input id="iwname" value=${wName} onInput=${(e) => setWName(e.target.value)} /></${Field}>
      ${words.length ? html`<div class="v-prev tall"><table class="t"><thead><tr><th style="width:36px"><span class="sr">넣기</span></th><th>단어</th><th>뜻</th></tr></thead><tbody>
        ${words.map((w, i) => html`<tr key=${w.en} class=${w.on ? '' : 'off'}>
          <td><input type="checkbox" checked=${w.on} aria-label=${`${w.en} 넣기`} onChange=${() => setW(i, { on: !w.on })} /></td>
          <td style="white-space:nowrap"><span class="serif" style="font-weight:600">${w.en}</span> <span class="faint" style="font-size:12px">${POS[w.pos] || ''}</span>
            ${w.dup && html`<div style="font-size:11.5px;color:var(--muted)">이미 단어장에 있어요</div>`}${w.sen && html`<div style="font-size:11.5px;color:var(--green)">예문은 문장으로</div>`}</td>
          <td><input aria-label=${`${w.en} 뜻`} value=${w.ko} placeholder="뜻을 써 주세요" onInput=${(e) => setW(i, { ko: e.target.value })} /></td></tr>`)}
      </tbody></table></div>` : html`<div class="empty" style="padding:16px 0">뽑은 단어가 없어요.</div>`}
    </div>`}
    ${view === 's' && html`<div style="margin-top:12px">
      <${Field} label="문장 세트 이름"><input id="isname" value=${sName} onInput=${(e) => setSName(e.target.value)} /></${Field}>
      ${sents.length ? html`<div class="v-prev tall">${sents.map((s, i) => html`<div class=${`v-sprev ${s.on ? '' : 'off'}`} key=${i}>
          <input type="checkbox" checked=${s.on} aria-label=${`${i + 1}번 문장 넣기`} onChange=${() => setS(i, { on: !s.on })} />
          <div style="flex:1;min-width:0">
            <div class="serif" style="font-size:14px;line-height:1.5">${s.en}</div>
            <textarea aria-label=${`${i + 1}번 문장 해석`} rows="2" value=${s.ko} placeholder="해석을 써 주세요" onInput=${(e) => setS(i, { ko: e.target.value })}></textarea>
            <div style="font-size:11.5px;color:var(--muted)">${s.chunks.length ? `끊어 읽기 ${s.chunks.length}덩어리` : '끊어 읽기는 쉼표에서 자동으로 나눠요'}${s.wrong.length ? `, 틀린 해석 보기 ${s.wrong.length}개` : ''}${s.dup ? ', 이미 문장에 있어요' : ''}</div>
          </div></div>`)}</div>` : html`<div class="empty" style="padding:16px 0">뽑은 문장이 없어요.</div>`}
    </div>`}
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:14px">
      <span style="flex:1;font-size:13px;color:var(--muted)">단어 ${nW}개, 문장 ${nS}개를 넣어요. 뜻이나 해석이 빈 것은 빼요.</span>
      <button class="btn ghost sm" onClick=${() => setStep('pick')}>다시 고르기</button>
      <${Btn} kind="primary" onClick=${save}>단어장과 문장에 넣기</${Btn}>
    </div>
  </div>`;

  return html`<div style="margin-top:14px">
    <${Seg} value=${src} onChange=${setSrc} label="자료 종류" options=${[['file', 'PDF나 사진'], ['text', '글 붙여 넣기']]} />
    ${src === 'file' ? html`<label class="v-drop" for="ifile">
        <${Icon} name="upload" size="lg" />
        <span class="dt">${files.length ? files.map((f) => f.name).join(', ') : 'PDF나 사진을 고르세요'}</span>
        <span class="dd">${files.length ? '다른 파일을 고르려면 다시 누르세요' : '단어장, 지문, 수업 자료 모두 돼요. 사진은 여러 장 골라도 돼요'}</span>
        <input id="ifile" type="file" accept="application/pdf,image/*" multiple onChange=${(e) => setFiles([...(e.target.files || [])])} />
      </label>`
      : html`<div class="field" style="margin-top:12px"><label for="itext">자료 글</label><textarea id="itext" class="v-ta" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="지문, 단어 목록, 수업 자료의 글을 붙여 넣으세요"></textarea></div>`}
    <ul class="v-info" style="margin-top:12px">
      <li>단어장이면 목록 그대로, 지문이면 외울 단어와 문장을 골라요.</li>
      <li>단어에는 뜻과 예문을, 문장에는 해석, 끊어 읽기 덩어리, 그럴듯하게 틀린 해석 보기를 붙여요.</li>
      <li>넣기 전에 한 번 보여 드려요. 뜻과 해석을 고치거나 뺄 수 있어요.</li>
      <li>PDF는 앞 ${MAX_PAGES}쪽까지 읽어요. 글자가 없는 스캔본과 사진은 ${MAX_IMAGE_PAGES}쪽까지 그림으로 읽어요.</li>
    </ul>
    <div style="display:flex;justify-content:flex-end;margin-top:12px"><${Btn} kind="primary" icon="sparkles" disabled=${!ready} onClick=${run}>분석해서 뽑기</${Btn}></div>
  </div>`;
}


// 직접 입력 (단어 또는 문장). track 's' 이면 문장 세트로 저장해요. put: 자료 칸 { shelf, meta }, init: 엑셀에서 읽은 줄
function PasteForm({ ctx, onDone, track = 'w', put = null, defName = null, init = '' }) {
  const sent = track === 's';
  const noun = sent ? '문장' : '단어';
  const mine = Object.values(ctx.customSets).filter((s) => isSent(s) === sent).length;
  const [name0, setName] = useState(null);   // 손대기 전에는 칸에 적은 것으로 이름을 지어요
  const name = name0 ?? (defName || `직접 넣은 ${noun} ${mine + 1}`);
  const parse = sent ? parseSentLines : parseLines;
  const [text, setText] = useState(init);
  const [rows, setRows] = useState(() => parse(init));
  const [busy, setBusy] = useState(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const keyOf = sent ? core.sentKey : core.keyOf;
  const [skipped, setSkipped] = useState(() => parse(init).skipped || []);
  const skippedRef = useRef(skipped);
  skippedRef.current = skipped;   // 뜻 채우기를 기다리는 동안 더한 '읽지 못한 줄'도 지금 것을 써요 (GPT PR623 7162438252)
  // 글을 고쳐 다시 읽을 때 아직 고르지 않은 '다른 뜻(alt)'은 이어서 남겨요 (GPT PR623 7161953929)
  const read = (t) => {
    const prev = new Map(rowsRef.current.map((r) => [keyOf(r.en), r]));
    const got = parse(t);
    setText(t);
    setSkipped(got.skipped || []);
    setRows(got.map((r) => { const p = prev.get(keyOf(r.en)); const alt = [...new Set([...(r.alt || []), ...((p && p.alt) || [])])].filter((a) => a && a !== r.ko); return alt.length ? { ...r, alt } : r; }));
  };
  // 표에서 고치거나 뺀 것은 위 글에도 바로 옮겨요 (글을 다시 고쳐도 표에서 한 일이 살아 있게)
  // 읽지 못한 줄은 지우지 않고 글 끝에 그대로 둬요 (선생님이 보고 고칠 수 있게)
  const put2 = (next) => {
    const t = [...next.map((r) => (r.ko ? `${r.en}\t${r.ko.replace(/\s*\n\s*/g, ' ')}` : r.en)), ...skippedRef.current.map((x) => x.line)].join('\n');
    setRows(next);
    setText(t);
    setSkipped(parse(t).skipped || []);
  };
  const setKo = (i, v) => put2(rows.map((x, j) => (j === i ? { ...x, ko: v } : x)));
  const drop = (i) => put2(rows.filter((_, j) => j !== i));
  const pick = (i, a) => put2(rows.map((x, j) => (j === i ? { ...x, ko: a, alt: [...(x.alt || []).filter((y) => y !== a), x.ko].filter(Boolean) } : x)));
  const empty = rows.filter((r) => !r.ko).length;
  const fill = async () => {
    const need = rows.filter((r) => !r.ko).map((r) => r.en);
    if (!need.length) return;
    setBusy(true);
    try {
      const sample = await useTool('sample');
      if (!sample) { toast(`학원 PC 엔진에 Claude가 연결되어 있지 않아요. ${sent ? '해석' : '뜻'}을 직접 써 주세요`, 'err'); return; }
      const prompt = sent
        ? `한국 중고등학생이 공부할 영어 문장이에요. 문장마다 자연스러운 우리말 해석을 붙여 주세요.\n- JSON 배열로만 답하세요. 예: [{"en":"원래 문장 그대로","ko":"해석"}]\n- en 은 받은 문장을 한 글자도 바꾸지 말고 그대로\n- ko 는 교과서 해석처럼 정확하고 자연스럽게\n\n문장:\n${need.join('\n')}`
        : `한국 고등학생이 외울 영어 단어장이에요. 아래 영어 단어(또는 숙어)마다 품사와 짧은 우리말 뜻을 붙여 주세요.\n` +
          `- JSON 배열로만 답하세요. 예: [{"en":"allocate","pos":"v","ko":"배분하다, 할당하다"}]\n- pos 는 v, n, a, ad, phr 가운데 하나\n- ko 는 수능과 모의고사에서 쓰이는 뜻으로 두 개까지, 15자 안쪽\n\n단어:\n${need.join('\n')}`;
      const data = await sample.json(prompt, { modelTier: sent ? 'default' : 'quick' });
      const keyOf = sent ? core.sentKey : core.keyOf;
      const got = new Map((Array.isArray(data) ? data : []).filter((x) => x && x.en).map((x) => [keyOf(String(x.en)), x]));
      // 기다리는 동안 선생님이 고치거나 더한 줄은 그대로 두고, 지금도 빈 칸만 채워요 (GPT PR623)
      put2(rowsRef.current.map((x) => { const g = got.get(keyOf(x.en)); return !x.ko && g ? { ...x, ko: String(g.ko || '').trim(), ...(sent ? {} : { pos: POS[g.pos] ? g.pos : '' }) } : x; }));
      toast(`${sent ? '해석' : '뜻'}을 채웠어요. 고칠 것은 바로 고치세요`);
    } catch (e) {
      const code = e && e.code;
      const what = sent ? '해석' : '뜻';
      toast(code === 'not_granted' ? `${what} 채우기를 허락하지 않았어요. ${what}을 직접 써 주세요` : code === 'rate_limited' ? '잠시 뒤 다시 눌러 주세요' : `${what}을 채우지 못했어요. 직접 써 주세요`, 'err');
    } finally { setBusy(false); }
  };
  const note = put && put.meta ? Object.values(put.meta).join(' · ') : '';
  const save = () => {
    const stamp = Date.now().toString(36);
    const L = (ctx.getLab && ctx.getLab()) || ctx.lab;
    if (sent) {
      const sents = rows.filter((r) => r.ko).map((r) => ({ en: r.en, ko: r.ko.trim(), chunks: [], wrong: [], src: '', tag: '' }));
      if (!sents.length) { toast('해석이 있는 문장이 없어요', 'err'); return; }
      const id = 'mine-s-' + stamp;
      ctx.saveSet({ id, track: 's', kind: 'mine', ...(put || {}), name: name.trim() || '직접 넣은 문장', note: note || '선생님이 넣음', sents });
      ctx.saveLab({ ssets: [...(L.ssets || []), { id, on: true }] });
      toast(`문장 ${sents.length}개를 문장 끝에 넣었어요`);
      onDone();
      return;
    }
    const words = rows.filter((r) => r.ko).map((r) => ({ en: r.en, pos: r.pos || (/\s/.test(r.en) ? 'phr' : ''), ko: r.ko, kl: r.ko, f: 0, sen: '', src: '', form: r.en, tr: '', syn: [], ant: [] }));
    if (!words.length) { toast('뜻이 있는 단어가 없어요', 'err'); return; }
    const id = 'mine-' + stamp;
    ctx.saveSet({ id, kind: 'mine', ...(put || {}), name: name.trim() || '직접 넣은 단어', note: note || '선생님이 붙여 넣음', words });
    ctx.saveLab({ sets: [...(L.sets || []), { id, on: true }] });
    toast(`${words.length}개를 단어장 끝에 넣었어요`);
    onDone();
  };
  const ph = sent
    ? 'Tom and Sora are in the same class.\t톰과 소라는 같은 반이다.\nThey like to play soccer after school.\n그들은 방과 후에 축구하는 것을 좋아한다.'
    : 'allocate 배분하다\nscarcity 부족, 희소성\nprosperity\naccording to ~에 따르면';
  return html`<div class="v-paste" style="margin-top:14px">
    <${Field} label=${sent ? '문장 세트 이름' : '단어장 이름'}><input id="pname" aria-label=${sent ? '문장 세트 이름' : '단어장 이름'} value=${name} onInput=${(e) => setName(e.target.value)} /></${Field}>
    <div class="field" style="margin-top:12px"><label for="ptext">${sent ? "문장 (한 줄에 '영어 문장 [탭] 해석', 또는 영어 줄 아래에 해석 줄)" : "단어 (한 줄에 하나, '단어 뜻' 또는 단어만)"}</label>
      <textarea id="ptext" value=${text} onInput=${(e) => read(e.target.value)} placeholder=${ph}></textarea>
      <div class="hint">${sent ? '해석이 없으면 아래 버튼으로 채울 수 있어요. 엑셀에서 두 칸(문장, 해석)을 복사해 붙여 넣어도 돼요.' : '엑셀에서 두 칸(단어, 뜻)을 복사해 붙여 넣어도 돼요. 클래스카드에서 쓰던 세트도 이렇게 옮겨요.'}</div></div>
    ${skipped.length > 0 && html`<div class="notice amber" style="margin-top:10px"><${Icon} name="info" /><div>읽지 못한 줄 ${skipped.length}개는 넣지 않아요: ${skipped.slice(0, 5).map((x) => `${x.n}번째 줄 '${x.line.slice(0, 30)}'`).join(', ')}${skipped.length > 5 ? ' …' : ''}. ${sent ? "영어 문장 [탭] 해석, 또는 영어 줄 아래 해석 줄" : "영어 단어 [탭] 뜻"} 꼴로 고쳐 주세요.</div></div>`}
    ${rows.length > 0 && html`<div class="v-prev"><table class="t"><thead><tr><th>${noun}</th><th>${sent ? '해석' : '뜻'}</th><th style="width:36px"><span class="sr">빼기</span></th></tr></thead><tbody>
      ${rows.map((r, i) => html`<tr key=${r.en}><td class=${sent ? 'serif v-sent-en' : 'serif'} style=${sent ? '' : 'white-space:nowrap'}>${r.en}</td>
        <td>${sent ? html`<textarea rows="2" aria-label=${`${i + 1}번 문장 해석`} value=${r.ko} placeholder="해석" onInput=${(e) => setKo(i, e.target.value)}></textarea>` : html`<input aria-label=${`${r.en} 뜻`} value=${r.ko} placeholder="뜻" onInput=${(e) => setKo(i, e.target.value)} />`}
          ${(r.alt || []).filter((a) => a !== r.ko).map((a, j) => html`<div class="v-alt" key=${j}>같은 ${noun}에 다른 ${sent ? '해석' : '뜻'}도 있었어요: <b>${a}</b> <button type="button" class="v-link sm" onClick=${() => pick(i, a)}>이걸로</button></div>`)}</td>
        <td><button type="button" class="btn ghost icon sm" aria-label=${`${i + 1}번 빼기`} onClick=${() => drop(i)}><${Icon} name="x" size="sm" /></button></td></tr>`)}
    </tbody></table></div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px">
      <span style="font-size:13px;color:var(--muted);flex:1">${rows.length}개${empty ? `, ${sent ? '해석' : '뜻'} 없는 ${noun} ${empty}개 (저장할 때 빠져요)` : ''}</span>
      ${empty > 0 && html`<${Btn} size="sm" icon="sparkles" busy=${busy} onClick=${fill}>${sent ? '해석' : '뜻'} 채우기</${Btn}>`}
      <${Btn} size="sm" kind="primary" onClick=${save}>${sent ? '문장으로 저장' : '단어장으로 저장'}</${Btn}>
    </div>`}
  </div>`;
}

// ------------------------------------------------------------ 시험
function Tests({ ctx, open, openPaper, make, addPaper }) {
  const { tests, papers = [], students, dateLbl, index, sindex } = ctx;
  const all = [...tests, ...papers].sort((a, b) => b.day - a.day || String(b.id).localeCompare(String(a.id)));
  return html`<div class="panel">
    <div class="panel-h"><h3>시험</h3><span class="count">앱 시험은 학생 홈에 바로 나타나요. 종이 시험은 틀린 번호를 넣어요</span><span class="spacer"></span>
      <${Btn} size="sm" icon="penLine" onClick=${addPaper}>종이 시험 기록 넣기</${Btn}><${Btn} size="sm" kind="primary" icon="plus" onClick=${make}>시험 내기</${Btn}></div>
    ${all.length ? html`<ul class="rows" style="list-style:none;margin:0">${all.map((t) => {
        if (t.paper) {
          const who = paperWho(t, students).length;
          const ms = Object.values(t.marks || {});
          const avg = ms.length ? ms.reduce((a, x) => a + (x.total - x.n) / Math.max(1, x.total), 0) / ms.length : null;
          return html`<li class="click" key=${t.id} onClick=${() => openPaper(t.id)} style="display:flex;align-items:center;gap:12px">
            <span class="se-ic"><${Icon} name="printer" /></span>
            <div style="flex:1;min-width:0"><div style="font-weight:700">${t.name}</div><div style="font-size:13px;color:var(--muted)">${dateLbl(t.day)}, 종이 시험, ${t.track === 's' ? '문장' : '단어'}, ${paperKind(t)}</div></div>
            <span class=${`chip ${ms.length ? '' : 'amber'}`}>${ms.length ? `${ms.length}/${who}명 채점` : '채점 전'}</span>
            ${avg != null && html`<span class="chip ivy num">평균 ${Math.round(avg * 100)}점</span>`}
          </li>`;
        }
        const atts = Object.values(t.attempts || {});
        const avg = atts.length ? atts.reduce((a, x) => a + x.score / Math.max(1, x.total), 0) / atts.length : null;
        const who = t.per ? Object.keys(t.per).length : students.length;
        const n = t.per ? Object.values(t.per).reduce((a, v) => a + v.length, 0) / Math.max(1, Object.keys(t.per).length) : t.items.length;
        return html`<li class="click" key=${t.id} onClick=${() => open(t.id)} style="display:flex;align-items:center;gap:12px">
          <span class="se-ic"><${Icon} name="clipboardCheck" /></span>
          <div style="flex:1;min-width:0"><div style="font-weight:700">${t.name}</div><div style="font-size:13px;color:var(--muted)">${dateLbl(t.day)}, ${t.track === 's' ? '문장' : '단어'}, ${core.perMiss(t) ? `학생마다 틀린 것 (평균 ${Math.round(n)}문항)` : t.per ? `${Math.round(n)}문항, ${who}명에게만` : `${t.items.length}문항`}, ${TYPE_LBL[t.type] || ''}</div></div>
          <span class="chip">${atts.length}/${who}명 응시</span>
          ${avg != null && html`<span class="chip ivy num">평균 ${Math.round(avg * 100)}점</span>`}
          ${atts.some((x) => x.fl && x.fl.s && x.fl.s.length) && html`<span class="chip rose" title="읽을 수 없을 만큼 빨리 연달아 고르거나 보기 한 자리만 눌러서 맞힌 답이 있는 학생 수예요. 눌러서 누구인지 봐요">찍기 의심 ${atts.filter((x) => x.fl && x.fl.s && x.fl.s.length).length}명</span>`}
        </li>`; })}</ul>`
      : html`<div class="empty">아직 낸 시험이 없어요. '시험 내기'로 단어장이나 학생마다 틀린 단어에서 문제를 뽑아요. 종이로 본 시험은 '종이 시험 기록 넣기'로 틀린 개수를 넣으면 보고서에 들어가요.</div>`}
  </div>`;
}

// ------------------------------------------------------------ 종이 시험 (11/10)
// 시험지를 인쇄하면 문제 차례를 기록해 두고(sheet: 반 전체 같은 시험지, sheets: 학생마다), 채점한 뒤 학생마다 틀린 번호를 넣어요.
// 직접 넣는 기록(count: 문항 수만)은 틀린 개수만 넣어요. 넣은 것은 학습 보고서에 들어가고, 틀린 단어만 모아 다시 낼 수 있어요
function PaperModal({ ctx, paper, onClose, onRetest, onReprint }) {
  const { students, index, sindex, dateLbl } = ctx;
  const idx = paper.track === 's' ? sindex : index;
  const noun = paper.track === 's' ? '문장' : '단어';
  const who = paperWho(paper, students);
  const canNum = !!(paper.sheet || paper.sheets);
  const [rows, setRows] = useState(() => Object.fromEntries(who.map((s) => {
    const mk = (paper.marks || {})[s.sid];
    return [s.sid, { nums: mk && mk.wrong ? numsText(mk.wrong) : '', n: mk ? String(mk.n) : '' }];
  })));
  const [dirty, setDirty] = useState(false);
  const setNums = (sid, txt) => {
    setDirty(true);
    setRows((r) => ({ ...r, [sid]: { nums: txt, n: txt.trim() ? String(wrongNums(txt, paperTotal(paper, sid)).length) : '' } }));
  };
  const setN = (sid, v) => {
    setDirty(true);
    setRows((r) => ({ ...r, [sid]: { nums: '', n: String(v).replace(/[^0-9]/g, '').slice(0, 3) } }));
  };
  const marksNow = () => {
    const marks = {};
    for (const s of who) {
      const r = rows[s.sid];
      if (!r || (r.n === '' && !r.nums.trim())) continue;
      const total = paperTotal(paper, s.sid);
      const nums = canNum ? wrongNums(r.nums, total) : [];
      const n = nums.length ? nums.length : Math.min(total, Number(r.n) || 0);
      const old = (paper.marks || {})[s.sid];
      marks[s.sid] = { n, total, wrong: nums.length ? nums : n === 0 && canNum ? [] : null, day: old && old.day != null ? old.day : ctx.day };
    }
    return marks;
  };
  const save = (quiet) => {
    const next = { ...paper, marks: marksNow() };
    ctx.saveTest(next);
    setDirty(false);
    if (!quiet) toast('채점을 저장했어요. 보고서에 들어가요');
    return next;
  };
  const del = async () => {
    if (!(await confirmBox({ title: '이 종이 시험 기록을 지울까요?', body: '넣은 채점도 같이 지워져서 보고서에서 빠져요.', ok: '지우기', danger: true }))) return;
    ctx.deleteTest(paper.id);
    onClose();
  };
  const cur = { ...paper, marks: marksNow() };
  const per = {};
  for (const s of who) { const ks = paperWrongKeys(cur, s.sid).filter((k) => idx.map.has(k)); if (ks.length) per[s.sid] = ks; }
  const perN = Object.values(per).reduce((a, v) => a + v.length, 0);
  const done = Object.keys(cur.marks).length;
  const retest = (how) => {
    save(true);
    const name = `${paper.name} 틀린 ${noun} 다시 보기`;
    if (how === 'app') onRetest({ per, track: paper.track || 'w', name });
    else onReprint({ per, track: paper.track || 'w', title: name });
  };
  // 창을 닫아도 넣은 것은 저장해요
  const close = () => {
    if (dirty) save();
    onClose();
  };
  return html`<${Modal} title=${paper.name} onClose=${close} wide footer=${html`<button class="btn danger" onClick=${del}>기록 지우기</button><span class="spacer" style="flex:1"></span>
      ${perN > 0 && html`<button class="btn secondary" onClick=${() => retest('paper')}><${Icon} name="printer" />틀린 ${noun} 시험지</button><button class="btn secondary" onClick=${() => retest('app')}><${Icon} name="clipboardCheck" />틀린 ${noun} 앱 시험</button>`}
      <button class="btn primary" onClick=${() => { save(); onClose(); }}>저장</button>`}>
    <div style="font-size:13.5px;color:var(--muted);margin-bottom:10px">${dateLbl(paper.day)}, 종이 시험, ${noun}, ${paperKind(paper)}. ${canNum
      ? `채점한 시험지를 보고 학생마다 틀린 번호를 넣어요 (예: 3, 7, 12~14). 번호를 넣으면 틀린 ${noun}${core.josa(noun, '을', '를')} 모아 다시 낼 수 있어요. 번호 없이 틀린 개수만 넣어도 돼요.`
      : '학생마다 틀린 개수를 넣어요. 안 본 학생은 비워 두세요.'}</div>
    <div class="table-wrap v-mtbl"><table class="t v-paper-t">
      <thead><tr><th>학생</th><th class="num">문항</th>${canNum && html`<th>틀린 번호</th>`}<th class="num">틀린 개수</th><th class="num">점수</th>${canNum && html`<th>틀린 ${noun}</th>`}</tr></thead>
      <tbody>${who.map((s) => {
        const r = rows[s.sid] || { nums: '', n: '' };
        const total = paperTotal(paper, s.sid);
        const n = r.nums.trim() ? wrongNums(r.nums, total).length : r.n === '' ? null : Math.min(total, Number(r.n) || 0);
        const ks = paperWrongKeys(cur, s.sid);
        const its = (paper.sheets ? paper.sheets[s.sid] : paper.sheet) || [];
        const enOf = (k) => { const it = its.find((x) => x.k === k); const v = it ? viewOf(it, idx) : idx.map.get(k); return (v || { en: k }).en; };
        return html`<tr key=${s.sid}>
          <td style="font-weight:700;white-space:nowrap">${s.name}${s.virtual && html`<span class="ex">예시</span>`}</td>
          <td class="num">${total}</td>
          ${canNum && html`<td><input class="input sm v-nums" value=${r.nums} onInput=${(e) => setNums(s.sid, e.target.value)} placeholder="예: 3, 7, 12" aria-label=${`${s.name} 틀린 번호`} /></td>`}
          <td class="num"><input class="input sm v-cnt" inputmode="numeric" value=${r.n} onInput=${(e) => setN(s.sid, e.target.value)} placeholder="-" aria-label=${`${s.name} 틀린 개수`} /></td>
          <td class="num" style="white-space:nowrap">${n == null ? html`<span class="faint">안 넣음</span>` : html`<b>${total - n}</b> / ${total}`}</td>
          ${canNum && html`<td class="v-wk">${ks.length ? ks.slice(0, 6).map(enOf).join(', ') + (ks.length > 6 ? ` 외 ${ks.length - 6}개` : '') : ''}</td>`}
        </tr>`; })}</tbody>
    </table></div>
    <div class="hint" style="margin-top:8px">${done}/${who.length}명 넣음.${perN ? ` 틀린 ${noun} ${perN}개를 학생마다 모아 다시 낼 수 있어요.` : ''}</div>
  </${Modal}>`;
}

// 종이 시험 기록 넣기: 이 화면에서 인쇄하지 않은 시험 (교재 단어 시험 같은 것). 문항 수만 정하고 학생마다 틀린 개수를 넣어요
function NewPaperModal({ ctx, onClose, onMade }) {
  const { day, dateObj, dayOf } = ctx;
  const [name, setName] = useState(`${weekOf(dateObj(day))} 종이 단어 시험`);
  const [date, setDate] = useState(() => { const d = dateObj(day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [count, setCount] = useState('20');
  const [track, setTrack] = useState('w');
  const make = () => {
    const n = Math.max(1, Math.min(300, Number(count) || 0));
    const d = new Date(`${date}T12:00:00`);
    const dd = dayOf && !Number.isNaN(d.getTime()) ? dayOf(d) : day;
    const id = 'p-' + Date.now().toString(36);
    ctx.saveTest({ id, paper: true, src: 'manual', name: name.trim() || '종이 단어 시험', day: dd, track, count: n, items: [], attempts: {}, marks: {} });
    toast('종이 시험 기록을 만들었어요. 학생마다 틀린 개수를 넣어 주세요');
    onMade(id);
  };
  return html`<${Modal} title="종이 시험 기록 넣기" onClose=${onClose} footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button><button class="btn primary" onClick=${make}>만들기</button>`}>
    <div class="stack">
      <div class="hint" style="margin-top:0">이 화면에서 인쇄하지 않은 종이 시험(교재 단어 시험, 받아쓰기)을 기록해요. 학생마다 틀린 개수를 넣으면 학습 보고서에 들어가요. 여기서 인쇄한 시험지는 시험 목록에 저절로 들어가 있어요.</div>
      <div class="field"><label>무엇을</label><${Seg} value=${track} onChange=${setTrack} label="무엇을" options=${[['w', '단어'], ['s', '문장']]} /></div>
      <${Field} label="시험 이름"><input value=${name} onInput=${(e) => setName(e.target.value)} /></${Field}>
      <div class="row" style="gap:12px;flex-wrap:wrap">
        <${Field} label="본 날"><input type="date" value=${date} onInput=${(e) => setDate(e.target.value)} /></${Field}>
        <${Field} label="문항 수"><input inputmode="numeric" value=${count} onInput=${(e) => setCount(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))} style="max-width:120px" /></${Field}>
      </div>
    </div>
  </${Modal}>`;
}

function NewTestModal({ ctx, preset, onClose, onMade, onPaper }) {
  const { lab, allSets, index, sindex, day, dateObj, students } = ctx;
  const week = weekOf(dateObj(day));
  const [track, setTrackRaw] = useState(preset.track || 'w');
  const [scope, setScopeRaw] = useState(preset.per ? 'per' : preset.keys ? 'keys' : preset.scope || 'sets');
  const idx = track === 's' ? sindex : index;
  const noun = track === 's' ? '문장' : '단어';
  const only = preset.sid ? students.filter((s) => s.sid === preset.sid) : students;
  const defName = (tr, sc) => (sc === 'per' ? preset.name || `틀린 ${tr === 's' ? '문장' : '단어'} 다시 보기` : sc === 'keys' ? '자주 잊는 단어 다시 보기' : sc === 'miss' ? `${preset.sid && only[0] ? `${only[0].name} ` : `${week} `}틀린 ${tr === 's' ? '문장' : '단어'} 다시 보기` : `${week} ${tr === 's' ? '문장' : '단어'} 시험`);
  const [name, setNameRaw] = useState(() => defName(preset.track || 'w', preset.per ? 'per' : preset.keys ? 'keys' : preset.scope || 'sets'));
  const [edited, setEdited] = useState(false);
  const setName = (v) => { setNameRaw(v); setEdited(true); };
  const setTrack = (t) => { setTrackRaw(t); setType('mix'); setN(t === 's' ? 5 : 10); if (!edited) setNameRaw(defName(t, scope)); };
  const setScope = (s) => { setScopeRaw(s); if (!edited) setNameRaw(defName(track, s)); };
  const list = ((track === 's' ? lab.ssets : lab.sets) || []).filter((x) => x.on && allSets[x.id]);
  const [pick, setPick] = useState(() => new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => x.id)));
  const [n, setN] = useState(preset.keys ? Math.min(10, preset.keys.length) : track === 's' ? 5 : 10);
  const [type, setType] = useState('mix');
  // 고른 세트에 든 단어 (모은 단어마다 어느 세트에서 왔는지 적혀 있어서 그걸로 골라요)
  const keys = scope === 'keys' ? preset.keys : idx.order.filter((k) => idx.map.get(k).from.some((f) => pick.has(f.id)));
  const missOf = (s) => core.wrongStats(core.cardsOf(s, track), idx, day);
  const per = {};
  if (scope === 'miss') for (const s of only) { const ks = missOf(s).map((x) => x.k); if (ks.length) per[s.sid] = ks; }
  if (scope === 'per') for (const [sid, ks] of Object.entries(preset.per || {})) if (ks.length) per[sid] = ks;
  const make = () => {
    if (scope === 'per') {
      if (!Object.keys(per).length) { toast(`틀린 ${noun}${core.josa(noun, '이', '가')} 있는 학생이 없어요`, 'err'); return; }
      const t = core.makeTest({ id: 't-' + Date.now().toString(36), name: name.trim() || `틀린 ${noun} 다시 보기`, day, n: 60, type, index: idx, track, per });
      ctx.saveTest(t);
      toast(`학생 ${Object.keys(t.per).length}명에게 종이 시험에서 틀린 ${noun}${core.josa(noun, '으로', '로')} 시험을 냈어요`);
      onMade();
      return;
    }
    if (scope === 'miss' && !Object.keys(per).length) { toast(`틀린 ${noun}${core.josa(noun, '이', '가')} 있는 학생이 없어요`, 'err'); return; }
    if (scope !== 'miss' && !keys.length) { toast('범위를 골라 주세요', 'err'); return; }
    const t = core.makeTest({ id: 't-' + Date.now().toString(36), name: name.trim() || `${noun} 시험`, day, keys, n, type, index: idx, track, per: scope === 'miss' ? per : null });
    ctx.saveTest(t);
    toast(scope === 'miss' ? `학생 ${Object.keys(t.per).length}명에게 자기가 틀린 ${noun}${core.josa(noun, '으로', '로')} 시험을 냈어요` : '시험을 냈어요. 학생 홈에 바로 나타나요');
    onMade();
  };
  const paper = () => {
    if (scope === 'per') { onPaper({ track, per, title: name.trim() }); return; }
    if (scope === 'miss') { onPaper({ track, kind: 'miss', sid: preset.sid, title: name.trim(), n }); return; }
    if (!keys.length) { toast('범위를 골라 주세요', 'err'); return; }
    onPaper({ track, keys, title: name.trim() || `${noun} 시험`, n: Math.min(n, keys.length) });
  };
  const nOpts = track === 's' ? [[3, '3'], [5, '5'], [8, '8'], [10, '10']] : [[5, '5'], [10, '10'], [20, '20'], [30, '30']];
  return html`<${Modal} title="시험 내기" onClose=${onClose} footer=${html`<button class="btn ghost" onClick=${paper}><${Icon} name="printer" />종이로만 뽑기</button><span style="flex:1"></span><button class="btn secondary" onClick=${onClose}>취소</button><button class="btn primary" onClick=${make}>학생 앱에 내기</button>`}>
    ${scope !== 'keys' && scope !== 'per' && html`<div class="field" style="margin-bottom:14px"><label>무엇을</label><${Seg} value=${track} onChange=${setTrack} label="무엇을" options=${[['w', '단어'], ['s', '문장']]} /></div>`}
    <${Field} label="시험 이름"><input id="tname" value=${name} onInput=${(e) => setName(e.target.value)} /></${Field}>
    <div class="field" style="margin-top:14px"><label>범위</label>
      ${scope === 'per' ? html`<div style="font-size:14px;color:var(--ink-2)">종이 시험에서 틀린 ${noun}, 학생 ${Object.keys(per).length}명 (모두 ${Object.values(per).reduce((a, v) => a + v.length, 0)}개). 학생마다 자기가 틀린 것만 나와요.</div>`
        : scope === 'keys' ? html`<div style="font-size:14px;color:var(--ink-2)">반에서 자주 잊는 단어 ${preset.keys.length}개</div>`
        : html`<${Seg} value=${scope} onChange=${setScope} label="범위" options=${[['sets', `${core.shelf(noun)}에서`], ['miss', preset.sid ? `${only[0] ? only[0].name : ''}이 틀린 ${noun}` : `학생마다 틀린 ${noun}`]]} />`}
      ${scope === 'sets' && html`<${SetPicker} sets=${list.map((x) => allSets[x.id])} pick=${pick} setPick=${setPick} noun=${noun} />
        <div class="hint">고른 범위의 ${noun} ${fmtN(keys.length)}개 가운데 무작위로 뽑아요. 학생마다 같은 문제가 나가요.</div>`}
      ${scope === 'miss' && html`<div class="v-miss-list">${only.map((s) => { const ws = missOf(s); const open = ws.filter((x) => !x.fixed).length; return html`<div key=${s.sid} class=${ws.length ? '' : 'off'}>
          <span style="font-weight:700">${s.name}${s.virtual ? ' (예시)' : ''}</span><span class="sp"></span>
          ${ws.length ? html`<span>틀린 ${noun} ${ws.length}개</span><span class=${`chip ${open ? 'rose' : 'ivy'}`}>${open ? `아직 ${open}` : '다 고침'}</span>` : html`<span class="faint">틀린 것 없음, 빼요</span>`}</div>`; })}</div>
        <div class="hint">학생마다 자기가 틀린 ${noun}${core.josa(noun, '으로', '로')}만 문제를 만들어요. 아직 못 고친 것, 많이 틀린 것부터 넣어요. 결과는 학생별 오답 기록에 쌓여요.</div>`}
    </div>
    ${scope !== 'per' && html`<div class="field" style="margin-top:14px"><label>${scope === 'miss' ? '한 사람당 문항 수 (많아야)' : '문항 수'}</label>
      <div class="v-ncount"><${Seg} value=${n} onChange=${setN} label="문항 수" options=${nOpts} /><input class="input sm num" type="number" min="1" max="100" aria-label="문항 수 직접 넣기" value=${n} onInput=${(e) => { const v = parseInt(e.target.value, 10); if (v >= 1) setN(Math.min(100, v)); }} /><span class="faint" style="font-size:13px">개</span></div>
      ${scope === 'sets' && keys.length > 0 && n > keys.length && html`<div class="hint">범위에 ${noun}${core.josa(noun, '이', '가')} ${fmtN(keys.length)}개라 ${fmtN(keys.length)}문항만 나가요.</div>`}</div>`}
    <div class="field" style="margin-top:14px"><label>방식</label><${Seg} value=${type} onChange=${setType} label="방식" options=${track === 's' ? TYPE_S : TYPE_W} />
      <div class="hint">${track === 's'
        ? (type === 'read' ? '영어 문장을 보고 알맞은 해석을 골라요.' : type === 'write' ? '우리말을 보고 덩어리를 차례대로 놓아 문장을 만들어요.' : '해석 고르기와 덩어리 배열을 번갈아 내요.')
        : (type === 'c' ? '뜻 고르기와 영어 고르기로 뜻만 물어요.' : type === 'w' ? '우리말을 보고 영어를 써요. 철자까지 맞아야 해요.' : '뜻 고르기와 영어 쓰기를 번갈아 내요.')}</div></div>
  </${Modal}>`;
}

// 시험 결과의 찍기 의심 표시 (학생이 낸 답안의 fl: {r 빨리 고른 문항, s 찍기 의심 문항, same [자리, 비율]})
const secsLbl = (n) => (n >= 60 ? `${Math.floor(n / 60)}분 ${n % 60}초` : `${n}초`);
function guessChip(a) {
  const fl = a && a.fl;
  if (!fl || !fl.s || !fl.s.length) return null;
  const why = [fl.r && fl.r.length ? `읽을 수 없을 만큼 빨리 연달아 고른 답 ${fl.r.length}개` : '', fl.same ? `${fl.same[0]}번 자리 보기를 ${fl.same[1]}% 골랐어요` : ''].filter(Boolean).join(', ');
  return html` <span class="chip rose" style="margin-left:6px" title=${`${why}. 의심 문항을 빼면 ${a.solid ?? a.score}/${a.total}`}>찍기 의심 ${fl.s.length}</span>`;
}

function TestModal({ ctx, test, onClose, onPrint }) {
  const { students, index, sindex, dateLbl } = ctx;
  const track = test.track || 'w';
  const idx = track === 's' ? sindex : index;
  const stat = new Map();
  for (const [sid, a] of Object.entries(test.attempts || {})) {
    const g = core.gradeTest(test, a.answers, idx, sid);
    for (const r of g.res) { const s = stat.get(r.k) || { ok: 0, n: 0 }; s.n++; if (r.ok) s.ok++; stat.set(r.k, s); }
  }
  // 숙어 문항은 시험에 담긴 사본의 글로 보여요 (설계 stage3 6-1)
  const snapOf = new Map();
  for (const it of [...(test.items || []), ...Object.values(test.per || {}).flat()]) if (core.isIdmKey(it.k) && !snapOf.has(it.k)) snapOf.set(it.k, core.itemView(it, idx));
  const badN = core.checkIdiomTest(test).length;
  const rows = [...stat.entries()].map(([k, s]) => ({ k, ...s, x: core.isIdmKey(k) ? snapOf.get(k) || null : idx.map.get(k) })).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n);
  // 찍기 구분 (core.guessTest): 걸린 시간과 찍기 의심 문항 수
  const atts = Object.values(test.attempts || {});
  const anySecs = atts.some((a) => a && a.secs > 0);
  const anyGuess = atts.some((a) => a && a.fl && a.fl.s && a.fl.s.length);
  const del = async () => {
    if (!(await confirmBox({
      title: '시험을 목록에서 뺄까요?',
      body: '학생은 이 시험을 더 풀 수 없어요. 이미 낸 답과 점수는 보관해요. 점수는 학습 보고서에서 볼 수 있어요.',
      ok: '목록에서 빼기',
      danger: true,
    }))) return;
    ctx.deleteTest(test.id);
    onClose();
  };
  // 아이비매니저 일정 시험(ivyplan.js): 틀린 단어 종이 재시험과 안 푼 학생 종이 시험 (12/19 원장님 15:53 '틀린건 종이로 보는 시스템')
  // 뽑은 시험지는 종이 기록(p-…)에 ivy: { test, kind } 로 이어져, 채점을 넣으면 아이비매니저 단어 결과에 합쳐져요 (api_ivyvocab.js)
  const ivyPaper = (kind) => {
    const per = {};
    for (const s of students) {
      const a = (test.attempts || {})[s.sid];
      const mine = core.itemsFor(test, s.sid);
      if (!mine.length) continue;
      // 재시험 단어는 마지막 앱 시험에서 틀린 단어예요 (앱 기록에는 마지막 답만 있어요). 종이 재시험을 채점하면 그 뒤 앱 재시험보다 종이가 결과에 쓰여요
      if (kind === 'retry' && a) {
        const ks = core.gradeTest(test, a.answers, idx, s.sid).res.filter((r) => !r.ok).map((r) => r.k);
        if (ks.length) per[s.sid] = ks;
      } else if (kind === 'first' && !a) per[s.sid] = mine.map((it) => it.k);
    }
    if (!Object.keys(per).length) { toast(kind === 'retry' ? '틀린 단어가 있는 학생이 없어요' : '안 푼 학생이 없어요'); return; }
    // 학생마다 그때의 범위(key·book·first·last)를 종이 기록에 고정해요. 일정이 바뀌면 그 종이 기록은 결과에 합치지 않고 보류해요 (GPT #1214)
    const refs = Object.fromEntries(Object.keys(per).map((sid) => [sid, (test.ivy.refs || {})[sid]]).filter(([, r]) => r));
    onPrint({ per, track: 'w', ivy: { test: test.id, kind, refs }, title: `${test.name}${kind === 'retry' ? ' 틀린 단어' : ''}`, subLabel: kind === 'retry' ? '앱 시험에서 틀린 단어' : '오늘 범위' });
  };
  return html`<${Modal} title=${test.name} onClose=${onClose} wide footer=${html`<button class="btn danger" onClick=${del}>목록에서 빼기</button><span class="spacer" style="flex:1"></span>${test.ivy && html`<button class="btn secondary" onClick=${() => ivyPaper('retry')}><${Icon} name="printer" />틀린 단어 종이 재시험</button><button class="btn secondary" onClick=${() => ivyPaper('first')}><${Icon} name="printer" />안 푼 학생 종이 시험</button>`}${!test.per && html`<button class="btn secondary" disabled=${badN > 0} title=${badN > 0 ? '숙어 문항 자료가 불완전해서 시험지를 만들 수 없어요' : ''} onClick=${() => onPrint(test)}><${Icon} name="printer" />종이 시험지</button>`}<button class="btn primary" onClick=${onClose}>닫기</button>`}>
    <div style="font-size:13.5px;color:var(--muted);margin-bottom:10px">${dateLbl(test.day)}에 냄, ${track === 's' ? '문장' : '단어'}, ${core.perMiss(test) ? '학생마다 자기가 틀린 것' : test.per ? `${(Object.values(test.per)[0] || []).length}문항, 고른 학생에게만` : `${test.items.length}문항`}, ${TYPE_LBL[test.type] || ''}. 틀린 것은 학생마다 다음 날 복습에 들어가고 오답 기록에 남아요.</div>
    ${badN > 0 && html`<div class="notice amber" style="margin-bottom:10px"><${Icon} name="info" /><div>이 시험의 숙어 문항 자료가 불완전해요 (${badN}곳). 학생은 이 시험을 낼 수 없어요. 시험을 지우고 다시 내 주세요.</div></div>`}
    <div class="v-two">
      <div class="main"><div class="table-wrap"><table class="t">
        <thead><tr><th>학생</th>${test.per && html`<th class="num">문항</th>`}<th class="num">점수</th>${anySecs && html`<th class="num">걸린 시간</th>`}<th>낸 날</th></tr></thead>
        <tbody>${students.map((s) => { const a = (test.attempts || {})[s.sid]; const mine = core.itemsFor(test, s.sid).length; return html`<tr key=${s.sid}><td style="font-weight:700">${s.name}${s.virtual && html`<span class="ex">예시</span>`}</td>
          ${test.per && html`<td class="num">${mine || html`<span class="faint">없음</span>`}</td>`}
          <td class="num">${a ? html`<b>${a.score}</b> / ${a.total}${guessChip(a)}` : html`<span class="faint">${mine ? '안 풀었어요' : '대상 아님'}</span>`}</td>
          ${anySecs && html`<td class="num">${a && a.secs ? secsLbl(a.secs) : ''}</td>`}<td>${a ? dateLbl(a.day) : ''}</td></tr>`; })}</tbody>
      </table></div>
      ${anyGuess && html`<p class="faint" style="font-size:12.5px;margin:8px 2px 0">'찍기 의심'은 읽을 수 없을 만큼 빨리 연달아 골라서 맞힌 문항과, 보기 한 자리만 계속 눌러서 맞힌 문항이에요. 학생에게 묻지 않고 드러난 것만 봐요. 점수는 그대로 두었어요.</p>`}</div>
      <div class="side"><div style="font-weight:750;font-size:14px;margin-bottom:6px">${track === 's' ? '문장별' : '단어별'} 맞힌 비율${test.per ? ' (푼 학생만)' : ''}</div>
        ${rows.length ? html`<div class="v-forgot">${rows.slice(0, 30).map((r) => html`<div key=${r.k}>
          <div style="flex:1;min-width:0">${track === 's' ? html`<span class="w v-clamp" style="font-size:13.5px">${r.x ? r.x.en : ''}</span>` : html`<span class="w">${r.x ? r.x.en : r.k}</span><span class="k">${r.x ? r.x.ko : ''}</span>`}</div>
          <span class="mb"><i style=${`width:${Math.round((r.ok / r.n) * 100)}%;background:var(--green)`}></i></span><span class="c" style="color:var(--green);width:58px">${r.ok}/${r.n}명</span></div>`)}</div>`
          : html`<div class="empty" style="padding:16px 0">아직 푼 학생이 없어요.</div>`}
      </div>
    </div>
  </${Modal}>`;
}

// ------------------------------------------------------------ 설정
// 학생별 책 (11/14 원장님 '학생마다 단어장이 다르다'): Day 로 묶인 책이 둘 넘게 켜져 있을 때 학생마다 책을 정해요
function BookPanel({ ctx }) {
  const { lab, students, allSets } = ctx;
  const books = core.booksOf((lab.sets || []).filter((x) => x.on).map((x) => allSets[x.id]).filter(Boolean));
  if (books.length < 2) return null;
  const cur = lab.books || {};
  const names = new Set(books.map((b) => b.book));
  const save = (nb, msg) => { ctx.saveLab({ books: nb }); toast(msg); };
  const setOne = (s, b) => { const nb = { ...cur }; if (b) nb[s.sid] = b; else delete nb[s.sid]; save(nb, b ? `${s.name} 학생의 책을 ${b}(으)로 정했어요` : `${s.name} 학생의 책을 비웠어요`); };
  const setAll = (b) => { if (!b) return; save(Object.fromEntries(students.map((s) => [s.sid, b])), `모든 학생의 책을 ${b}(으)로 정했어요`); };
  const none = students.filter((s) => !names.has(cur[s.sid])).length;
  const opts = (v) => html`<option value="">정하지 않음</option>${books.map((b) => html`<option value=${b.book} selected=${v === b.book}>${b.book} (Day ${b.days.length}개)</option>`)}`;
  return html`<div class="panel">
    <div class="panel-h"><h3>학생별 책</h3></div>
    <div class="panel-b">
      <p class="v-set-d">학생마다 배울 책을 정해요. 책을 정한 학생은 오늘의 단어에서 자기 책의 Day만 차례로 배우고, 숙제 내기의 '책의 Day로' 내는 시험도 자기 책에서 나와요.${none ? ` 아직 정하지 않은 학생이 ${none}명 있어요. 정하지 않으면 켜 둔 단어장을 모두 차례로 배워요.` : ''}</p>
      <div class="v-set-row"><span class="lb">모두 같은 책으로</span><select class="input sm" style="width:auto;max-width:100%" onChange=${(e) => { setAll(e.target.value); e.target.value = ''; }} aria-label="모두 같은 책으로"><option value="">고르기</option>${books.map((b) => html`<option value=${b.book}>${b.book}</option>`)}</select></div>
      ${students.map((s) => html`<div class="v-set-row" key=${s.sid}><span class="lb">${s.name}</span><select class="input sm" style="width:auto;max-width:100%" value=${names.has(cur[s.sid]) ? cur[s.sid] : ''} onChange=${(e) => setOne(s, e.target.value)} aria-label=${`${s.name} 학생의 책`}>${opts(cur[s.sid])}</select></div>`)}
    </div>
  </div>`;
}

function Settings({ ctx }) {
  const { lab } = ctx;
  const wm = lab.wordMode || 'mix', sm = lab.sentMode || 'mix';
  const set = (patch, msg) => { ctx.saveLab(patch); toast(msg); };
  return html`<div class="v-two">
    <div class="main" style="display:flex;flex-direction:column;gap:16px">
      <div class="panel">
        <div class="panel-h"><h3>단어</h3></div>
        <div class="panel-b">
          <div class="v-set-row"><span class="lb">방식</span><${Seg} value=${wm} onChange=${(v) => set({ wordMode: v }, `단어 방식을 '${TYPE_LBL[v === 'mean' ? 'c' : v === 'spell' ? 'w' : 'mix']}'로 바꿨어요`)} label="단어 방식" options=${core.WORD_MODES} /></div>
          <p class="v-set-d">${core.MODE_STEPS[wm]}</p>
          <div class="v-set-row"><span class="lb">새 단어 진도</span><${Seg} value=${lab.pace || 'count'} onChange=${(v) => set({ pace: v }, v === 'set' ? '하루에 단어장 세트(DAY) 하나씩 배워요' : `하루 새 단어 ${lab.dailyNew}개씩 배워요`)} label="새 단어 진도" options=${core.PACES} /></div>
          ${(lab.pace || 'count') === 'set'
            ? html`<p class="v-set-d">하루에 단어장의 다음 세트(DAY) 하나를 통째로 배워요. Word Master처럼 DAY마다 40개면 하루 40개예요. 복습이 쌓여도 진도를 줄이지 않아요. 강의 단어는 세트를 밀어내지 않고 하루 ${core.LEC_EXTRA}개까지 더해요. 학생이 하루를 빠지면 다음 날 빠진 세트부터 이어서 해요.</p>`
            : html`<div class="v-set-row"><span class="lb">하루 새 단어</span><${Seg} value=${lab.dailyNew} onChange=${(v) => set({ dailyNew: v }, `하루 새 단어를 ${v}개로 바꿨어요`)} label="하루 새 단어" options=${[...new Set([5, 10, 20, 30, 40, lab.dailyNew])].filter(Boolean).sort((a, b) => a - b).map((n) => [n, `${n}개`])} /></div>
          <p class="v-set-d">처음 한 달은 5개로 시작하고, 익숙해지면 10개를 권해요. 복습이 30개 넘게 쌓인 학생은 새 단어를 절반으로 줄이고, 50개가 넘으면 새 단어 없이 복습만 해요.</p>`}
        </div>
      </div>
      <${BookPanel} ctx=${ctx} />
      <div class="panel">
        <div class="panel-h"><h3>문장</h3></div>
        <div class="panel-b">
          <div class="v-set-row"><span class="lb">방식</span><${Seg} value=${sm} onChange=${(v) => set({ sentMode: v }, `문장 방식을 '${TYPE_LBL[v]}'로 바꿨어요`)} label="문장 방식" options=${core.SENT_MODES} /></div>
          <p class="v-set-d">${core.MODE_STEPS[sm === 'mix' ? 'smix' : sm]}</p>
          <div class="v-set-row"><span class="lb">하루 새 문장</span><${Seg} value=${lab.dailyNewSent ?? 2} onChange=${(v) => set({ dailyNewSent: v }, v ? `하루 새 문장을 ${v}개로 바꿨어요` : '새 문장을 내지 않아요. 배운 문장 복습은 계속해요')} label="하루 새 문장" options=${[[0, '안 냄'], [1, '1개'], [2, '2개'], [3, '3개'], [5, '5개']]} /></div>
          <p class="v-set-d">강의 지문의 문장을 하루 두 개씩 권해요. 문장은 단어보다 오래 걸려서, 단어 공부를 끝낸 뒤에 이어서 하게 해요.</p>
        </div>
      </div>
      <div class="panel">
        <div class="panel-h"><h3>이렇게 돌아가요</h3></div>
        <div class="panel-b"><ul class="v-info">
          <li>맞힐 때마다 복습 간격이 1일, 3일, 8일, 3주로 늘어나요. 잊을 때쯤 다시 꺼내게 해요.</li>
          <li>틀린 것은 그 자리에서 세 문제 뒤에 한 단계 쉬운 문제로 다시 나오고, 맞혀야 그날 공부가 끝나요. 다음 날에도 또 나와요.</li>
          <li>날을 달리해 맞힐수록 문제가 어려워져요. 반 설정의 방식에 따라 문제 종류가 정해져요.</li>
          <li>'안다'고 스스로 누르는 단계가 없어요. 늘 학생이 직접 꺼내서 답하게 해요.</li>
          <li>학생은 퀴즈 탭에서 더 연습할 수 있어요. 퀴즈에서 틀린 것은 다음 날 복습에 들어가고, 맞힌 것은 복습할 때가 됐을 때만 복습으로 쳐요.</li>
          <li>오늘의 공부, 퀴즈, 시험에서 틀린 것은 학생별 오답 기록에 쌓여요. 다시 맞히면 '다시 맞힘'으로 바뀌어요.</li>
        </ul></div>
      </div>
    </div>
    <div class="side" style="display:flex;flex-direction:column;gap:16px"><div class="panel">
      <div class="panel-h"><h3>강의실과 함께 써요</h3></div>
      <div class="panel-b"><ul class="v-info">
        <li>반에 낸 강의를 다 본 학생에게 그 강의의 단어와 문장이 다음 날 자동으로 들어가요. 새로 배울 것 맨 앞에 와요.</li>
        <li>저녁에 오늘의 단어를 안 한 학생에게 휴대폰 알림이 가요. 숙제 알림과 같은 시각이에요.</li>
        <li>시험지는 '시험지 인쇄'에서 PDF로 받아 뽑아요. 종이로 본 시험의 틀린 수도 넣을 수 있어요.</li>
        <li>PDF와 사진 분석, 붙여 넣은 단어의 뜻과 예문은 학원 PC 제작 엔진이 채워요.</li>
        <li>학생 계정과 반은 강의실 것을 그대로 써요.</li>
      </ul></div>
    </div>
    <${FixPanel} fix=${ctx.fix} ctx=${ctx} />
    </div>
  </div>`;
}

// 자료 고침 기록: Claude에게 부탁해서 한꺼번에 바꾼 것 (저장소 fix/main)
function FixPanel({ fix, ctx }) {
  const gone = Object.entries((fix && fix.hidden) || {});
  const back = (id) => {
    const nm = (fix.hidden && fix.hidden[id] && fix.hidden[id].name) || id;
    ctx.patchFix('hidden', id, null, { at: new Date().toISOString().slice(0, 10), what: `세트 되살리기: '${nm}'` })
      .then(() => toast(`'${nm}'${eul(nm)} 되살렸어요. 다시 넣으면 학생 앱에 나와요`))
      .catch((e) => toast(e.message || '되살리지 못했어요.', 'err'));
  };
  const log = ((fix && fix.log) || []).slice().reverse();
  const nW = fix && fix.words ? Object.keys(fix.words).length : 0;
  const nS = fix && fix.sents ? Object.keys(fix.sents).length : 0;
  const nN = fix && fix.setNames ? Object.keys(fix.setNames).length : 0;
  return html`<div class="panel">
    <div class="panel-h"><h3>자료 고침</h3>${log.length > 0 && html`<span class="count">${fmtN(log.length)}건</span>`}</div>
    <div class="panel-b">
      ${log.length ? html`<ul class="v-info">${log.map((l, i) => html`<li key=${i}>${l.at ? `${l.at}, ` : ''}${l.what}${l.n ? ` (${fmtN(l.n)}개)` : ''}</li>`)}</ul>` : html`<p class="v-set-d" style="margin-top:0">아직 고친 것이 없어요.</p>`}
      ${(nW || nS || nN) > 0 && html`<p class="v-set-d">지금 적용 중: ${[nN && `세트 제목 ${fmtN(nN)}개`, nW && `단어 ${fmtN(nW)}개`, nS && `문장 ${fmtN(nS)}개`].filter(Boolean).join(', ')}</p>`}
      <p class="v-set-d">Claude에게 '하이클래스를 아이비에듀로 바꿔 줘', '이 단어 뜻을 고쳐 줘'처럼 부탁하면 여기에 적고, 그 제목이나 단어, 문장이 들어 있는 세트 전부에 한꺼번에 적용해요. 원래 자료는 그대로 두고 고친 것만 위에 얹어요.</p>
      ${gone.length > 0 && html`<div class="v-set-d" style="margin-top:10px"><b>지운 세트 ${fmtN(gone.length)}개</b> (학원 전체에서 뺀 세트예요. 되살리면 다시 넣을 수 있어요)<ul class="v-info">${gone.map(([id, g]) => html`<li key=${id}>${(g && g.name) || id}${g && g.at ? `, ${g.at}` : ''} <button type="button" class="v-link" onClick=${() => back(id)}>되살리기</button></li>`)}</ul></div>`}
    </div>
  </div>`;
}

// ------------------------------------------------------------ 학생 자세히
function StudentModal({ ctx, sid, onClose, onPrint, onTest }) {
  const { students, index, sindex, day, rel, dateLbl } = ctx;
  const stu = students.find((s) => s.sid === sid);
  const ww = stu ? core.wrongStats(stu.cards || {}, index, day) : [];
  const sw = stu ? core.wrongStats(stu.scards || {}, sindex, day) : [];
  const [tab, setTab] = useState(ww.length || sw.length ? 'miss' : 'w');
  if (!stu) return null;
  const sum = core.summary(stu, index, day);
  const ssum = core.summary(stu, sindex, day, 's');
  const cards = stu.cards || {}, scards = stu.scards || {};
  const keys = index.order.filter((k) => cards[k] && cards[k].s > 0).sort((a, b) => core.dueOf(cards[a]) - core.dueOf(cards[b]));
  const skeys = sindex.order.filter((k) => scards[k] && scards[k].s > 0).sort((a, b) => core.dueOf(scards[a]) - core.dueOf(scards[b]));
  const srcTxt = (s) => [s.d && `오늘 공부 ${s.d}`, s.q && `퀴즈 ${s.q}`, s.t && `시험 ${s.t}`].filter(Boolean).join(', ');
  const quizN = (stu.qlog || []).filter((l) => l.day > day - 7).length;
  const missRows = (list, idx, track) => list.map((x) => { const it = idx.map.get(x.k); return html`<tr key=${x.k}>
    <td style="min-width:180px">${track === 's' ? html`<span class="serif v-clamp" style="font-size:13.5px">${it.en}</span>` : html`<span class="serif" style="font-weight:600">${it.en}</span>`}
      <div style="font-size:12.5px;color:var(--muted)" class=${track === 's' ? 'v-clamp' : ''}>${it.ko}</div></td>
    <td class="num" style="white-space:nowrap">${x.n}번</td><td style="white-space:nowrap">${dateLbl(x.last)}</td><td style="font-size:12.5px;color:var(--muted);white-space:nowrap">${srcTxt(x.src)}</td>
    <td style="white-space:nowrap"><span class=${`chip ${x.fixed ? 'ivy' : 'rose'}`}>${x.fixed ? '다시 맞힘' : '아직'}</span></td></tr>`; });
  return html`<${Modal} title=${`${stu.name}${stu.virtual ? ' (예시 학생)' : ''}`} onClose=${onClose} wide footer=${html`<button class="btn secondary" onClick=${onClose}>닫기</button>${ctx.switchTo && html`<button class="btn primary" onClick=${() => { onClose(); ctx.switchTo(sid); }}><${Icon} name="eye" />이 학생 화면으로 보기</button>`}`}>
    <div class="v-stats five" style="grid-template-columns:repeat(auto-fit,minmax(112px,1fr))">
      <div class="panel"><div class="l">오늘</div><div class="n" style="font-size:18px">${sum.doneToday ? '단어 완료' : `복습 ${sum.due}개`}</div></div>
      <div class="panel"><div class="l">연속 학습</div><div class="n num" style="font-size:20px">${sum.streak}일</div></div>
      <div class="panel"><div class="l">외운 단어</div><div class="n num" style="font-size:20px">${sum.known}<small> 문장 ${ssum.known}</small></div></div>
      <div class="panel"><div class="l">첫 시도 정답률</div><div class="n num" style="font-size:20px">${sum.acc7 == null ? '기록 없음' : pct(sum.acc7)}</div></div>
      <div class="panel"><div class="l">최근 7일 퀴즈</div><div class="n num" style="font-size:20px">${quizN}번</div></div>
    </div>
    <${Seg} value=${tab} onChange=${setTab} label="기록 고르기" options=${[['miss', `오답 기록 ${ww.length + sw.length}`], ['w', `단어 ${keys.length}`], ['s', `문장 ${skeys.length}`]]} />
    ${tab === 'miss' && html`<div style="margin-top:12px">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px">
        <span style="flex:1;font-size:13px;color:var(--ink-2)">틀린 단어 ${ww.length}개 가운데 다시 맞힌 것 ${ww.filter((x) => x.fixed).length}개, 아직 ${ww.filter((x) => !x.fixed).length}개${sw.length ? `. 틀린 문장 ${sw.length}개` : ''}</span>
        ${ww.length > 0 && html`<${Btn} size="sm" kind="primary" icon="clipboardCheck" onClick=${() => onTest({ scope: 'miss', sid, track: 'w' })}>틀린 단어로 시험 내기</${Btn}>`}
        ${ww.length > 0 && html`<${Btn} size="sm" icon="printer" onClick=${() => onPrint({ kind: 'miss', sid, track: 'w' })}>종이 시험지</${Btn}>`}
        ${sw.length > 0 && html`<${Btn} size="sm" onClick=${() => onTest({ scope: 'miss', sid, track: 's' })}>틀린 문장으로 시험 내기</${Btn}>`}
      </div>
      ${ww.length || sw.length ? html`<div class="table-wrap v-mtbl"><table class="t">
        <thead><tr><th>틀린 것</th><th class="num">틀린 횟수</th><th>마지막으로 틀린 날</th><th>어디서</th><th>지금</th></tr></thead>
        <tbody>${missRows(ww, index, 'w')}${missRows(sw, sindex, 's')}</tbody></table></div>`
        : html`<div class="empty" style="padding:16px 0">아직 틀린 것이 없어요.</div>`}
    </div>`}
    ${tab === 'w' && html`<div style="margin-top:12px">
      ${keys.length > 0 && html`<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><${Btn} size="sm" icon="printer" onClick=${() => onPrint({ sid, kind: 'each', track: 'w' })}>이 학생 단어 시험지</${Btn}></div>`}
      <div class="table-wrap v-mtbl"><table class="t">
        <thead><tr><th>단어</th><th>뜻</th><th>단계</th><th class="num">기억 확률</th><th>다음 복습</th></tr></thead>
        <tbody>${keys.map((k) => { const c = cards[k], sg = core.stageOf(c), du = core.dueOf(c); return html`<tr key=${k}>
          <td class="serif" style="font-weight:600">${index.map.get(k).en}</td><td style="color:var(--muted)">${index.map.get(k).ko}</td>
          <td><span class=${`chip sc${sg}`}>${core.STAGES[sg]}</span></td><td class="num">${pct(core.ret(c, day))}</td>
          <td class=${du <= day ? 'hot' : ''}>${du <= day ? '오늘' : rel(du - day)}</td></tr>`; })}</tbody>
      </table></div>
      ${!keys.length && html`<div class="empty" style="padding:16px 0">아직 배운 단어가 없어요.</div>`}
    </div>`}
    ${tab === 's' && html`<div style="margin-top:12px">
      <div class="table-wrap v-mtbl"><table class="t">
        <thead><tr><th>문장</th><th>단계</th><th class="num">기억 확률</th><th>다음 복습</th></tr></thead>
        <tbody>${skeys.map((k) => { const c = scards[k], sg = core.stageOf(c), du = core.dueOf(c); return html`<tr key=${k}>
          <td><span class="serif v-clamp" style="font-size:13.5px">${sindex.map.get(k).en}</span></td>
          <td><span class=${`chip sc${sg}`}>${core.STAGES[sg]}</span></td><td class="num">${pct(core.ret(c, day))}</td>
          <td class=${du <= day ? 'hot' : ''}>${du <= day ? '오늘' : rel(du - day)}</td></tr>`; })}</tbody>
      </table></div>
      ${!skeys.length && html`<div class="empty" style="padding:16px 0">아직 배운 문장이 없어요.</div>`}
    </div>`}
  </${Modal}>`;
}

// ------------------------------------------------------------ 시험지 인쇄 (PDF)
// 시험지는 PDF를 만들어 내려받게 해요 (휴대폰에서도 바로 프린터로 보낼 수 있어요)
let tools = null;
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error('script'));
    document.head.appendChild(s);
  });
}
function pdfTools() {
  if (!tools) {
    tools = (async () => {
      if (!window.PDFLib) await loadScript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
      if (!window.fontkit) await loadScript('https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js');
      const fontBytes = {};
      for (const [k, p] of Object.entries(FONT_FILES)) {
        const r = await fetch(p);
        if (!r.ok) throw new Error('font');
        fontBytes[k] = new Uint8Array(await r.arrayBuffer());
      }
      return { PDFLib: window.PDFLib, fontkit: window.fontkit, fontBytes };
    })().catch((e) => { tools = null; throw e; });
  }
  return tools;
}
const strHash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

// 시험지 종류마다 한 줄 설명 (11/22 원장님 '메뉴도 짤려서 나와')
const KIND_DESC = { class: '반 학생 모두 같은 문제를 받아요. 아래에서 범위를 골라요.', each: '학생마다 복습할 때가 된 단어로 한 장씩 만들어요.', miss: '학생마다 자기가 틀린 것만 모아 한 장씩 만들어요.' };
function PrintModal({ ctx, preset, onClose, onSaved }) {
  const { lab, allSets, index, sindex, day, dateObj, dateLbl, students } = ctx;
  const week = weekOf(dateObj(day));
  const fixedTest = preset.test || null;
  const [track, setTrackRaw] = useState(fixedTest ? fixedTest.track || 'w' : preset.track || 'w');
  const idx = track === 's' ? sindex : index;
  const noun = track === 's' ? '문장' : '단어';
  const startKind = fixedTest ? 'test' : preset.per ? 'per' : preset.kind || (preset.sid ? 'each' : 'class');
  const [kind, setKindRaw] = useState(startKind);
  const defTitle = (k, tr) => {
    const nn = tr === 's' ? '문장' : '단어';
    if (fixedTest) return fixedTest.name;
    if (preset.title) return preset.title;
    if (preset.per) return `틀린 ${nn} 다시 보기`;
    if (preset.keys) return '자주 잊는 단어 다시 보기';
    return k === 'each' ? `내 ${nn} 시험` : k === 'miss' ? `틀린 ${nn} 다시 보기` : `${week} ${nn} 시험`;
  };
  const [title, setTitleRaw] = useState(() => defTitle(startKind, track));
  const [edited, setEdited] = useState(false);
  const setTitle = (v) => { setTitleRaw(v); setEdited(true); };
  const setKind = (k) => { setKindRaw(k); if (!edited) setTitleRaw(defTitle(k, track)); };
  const setTrack = (t) => { setTrackRaw(t); const k = t === 's' && kind === 'each' ? 'class' : kind; setKindRaw(k); setN(t === 's' ? 6 : 20); setMode('mix'); if (!edited) setTitleRaw(defTitle(k, t)); };
  const list = ((track === 's' ? lab.ssets : lab.sets) || []).filter((x) => x.on && allSets[x.id]);
  const [pick, setPick] = useState(() => new Set([...(lab.sets || []), ...(lab.ssets || [])].map((x) => x.id)));
  const learnedOf = (s) => idx.order.filter((k) => core.cardsOf(s, track)[k] && core.cardsOf(s, track)[k].s > 0).length;
  const missOf = (s) => core.wrongStats(core.cardsOf(s, track), idx, day).length;
  const [who, setWho] = useState(() => new Set(preset.sid ? [preset.sid] : preset.per ? Object.keys(preset.per) : students.map((s) => s.sid)));
  // 인쇄한 시험지는 종이 시험으로 기록해요 (채점한 뒤 틀린 번호를 넣으면 보고서에 들어가고 틀린 것만 다시 낼 수 있어요)
  const [keep, setKeep] = useState(true);
  const [n, setN] = useState(preset.n || (preset.keys ? Math.min(10, preset.keys.length) : track === 's' ? 6 : 20));
  const [mode, setMode] = useState('mix');
  const [hint, setHint] = useState(false);
  const [key, setKey] = useState(true);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const [busy, setBusy] = useState(false);

  const keys = preset.keys || idx.order.filter((k) => idx.map.get(k).from.some((f) => pick.has(f.id)));
  const sub = (cnt, extra) => `${dateLbl(day)}, ${cnt}문항${extra ? `, ${extra}` : ''}`;
  let sheets = [];
  const skipped = [];
  let lost = 0; // 인쇄에서 빠진 숙어 문항 (사본 없음)
  const base = { className: lab.className, index: idx, track };
  if (kind === 'test' && fixedTest) {
    // 숙어 문항은 시험에 담긴 사본으로 인쇄해요 (설계 stage3 6-1). 숙어 사본이 하나라도 불완전하면 문항을 빼지 않고 인쇄 자체를 막아요
    // ('학생 앱 시험과 같은 문제'라면서 번호를 당기지 않게, GPT PR603)
    lost = core.checkIdiomTest(fixedTest).length;
    const items = lost ? [] : itemsFromTest(fixedTest).filter((it) => !!viewOf(it, idx));
    // 막혔거나 문항이 하나도 없으면 시험지를 만들지 않아요 (빈 시험지 한 장이 남아 'PDF로 받기'가 켜지던 것, GPT PR603 7125646122)
    sheets = items.length ? [{ ...base, title, sub: sub(items.length, '학생 앱 시험과 같은 문제'), items }] : [];
  } else if (kind === 'per') {
    // 종이 시험에서 틀린 것 (학생마다 받은 단어)
    for (const s of students) {
      const ks = (preset.per[s.sid] || []).filter((k) => idx.map.has(k));
      if (!who.has(s.sid) || !ks.length) continue;
      const items = track === 's' ? pickSentItems({ keys: ks, index: idx, n: ks.length, mode, seed: seed + strHash(s.sid) }) : pickClassItems({ keys: ks, index: idx, n: ks.length, mode, seed: seed + strHash(s.sid) });
      sheets.push({ ...base, title, sub: sub(items.length, preset.subLabel || `내가 틀린 ${noun}`), student: s.name, sid: s.sid, items });
    }
  } else if (kind === 'each' || kind === 'miss') {
    for (const s of students) {
      if (!who.has(s.sid)) continue;
      const items = kind === 'miss'
        ? pickMissItems({ stu: s, index: idx, day, n, mode, seed: seed + strHash(s.sid), track })
        : pickPersonalItems({ stu: s, index: idx, day, n, mode, seed: seed + strHash(s.sid) });
      if (!items.length) { skipped.push(s.name); continue; }
      sheets.push({ ...base, title, sub: sub(items.length, kind === 'miss' ? `내가 틀린 ${noun}` : '복습할 때가 된 단어와 자주 틀린 단어'), student: s.name, sid: s.sid, items });
    }
  } else {
    const items = track === 's' ? pickSentItems({ keys, index: idx, n: Math.min(n, keys.length), mode, seed }) : pickClassItems({ keys, index: idx, n: Math.min(n, keys.length), mode, seed });
    if (items.length) sheets = [{ ...base, title, sub: sub(items.length), items }];
  }
  const total = sheets.reduce((a, s) => a + s.items.length, 0);

  const make = async () => {
    if (lost) { toast('숙어 문항 자료가 불완전해서 시험지를 만들 수 없어요', 'err'); return; }
    if (!sheets.length || !total) { toast('시험지에 넣을 문제가 없어요', 'err'); return; }
    setBusy(true);
    try {
      const t = await pdfTools();
      const bytes = await makePdf({ ...t, sheets: sheets.map((s) => ({ ...s, title: title.trim() || `${noun} 시험` })), academy: ctx.academy || '아이비클래스', key, hint });
      const dl = await useTool('downloads');
      if (!dl) { toast('이 화면에서는 파일을 받을 수 없어요', 'err'); return; }
      const fname = `${(title.trim() || `${noun} 시험`).replace(/[\\/:*?"<>|]/g, ' ')}${sheets.length > 1 ? ` (학생별 ${sheets.length}장)` : ''}.pdf`;
      try {
        await dl.save({ filename: fname, data: bytes });
        if (keep) {
          // 문제 차례 그대로 기록 (번호 = 시험지 번호)
          // 인쇄한 문항을 그대로 남겨요 (차례·개수가 시험지 번호와 같게). 숙어 문항은 사본(snap)도 같이 남겨 색인이 없어도 보이게 해요 (GPT PR603)
          // 시험지에 들어간 문항은 이미 viewOf 로 글이 있는 것만이라, 여기서 다시 거르지 않아요
          const strip = (s) => s.items.map((it) => ({ k: it.k, t: it.t, ...(it.snap ? { snap: it.snap } : {}) }));
          const each = sheets.some((s) => s.sid);
          ctx.saveTest({
            id: 'p-' + Date.now().toString(36), paper: true, src: 'print', name: title.trim() || `${noun} 시험`, day, track, mode, ...(preset.ivy ? { ivy: preset.ivy } : {}),
            ...(each ? { sheets: Object.fromEntries(sheets.filter((s) => s.sid).map((s) => [s.sid, strip(s)])) } : { sheet: strip(sheets[0]) }),
            items: [], attempts: {}, marks: {},
          });
          toast('PDF를 받았어요. 채점한 뒤 시험 탭에서 틀린 번호를 넣어 주세요');
          if (onSaved) onSaved();
        } else toast('PDF를 받았어요. 열어서 인쇄하세요');
        onClose();
      } catch (e) {
        const c = e && e.code;
        if (c === 'declined') toast('받기를 취소했어요');
        else if (c === 'rate_limited') toast('잠시 뒤 다시 눌러 주세요', 'err');
        else toast('PDF를 받지 못했어요. 다시 해 주세요', 'err');
      }
    } catch (e) {
      toast('PDF를 만들지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요', 'err');
    } finally { setBusy(false); }
  };

  const toggle = (setter, id) => setter((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const first = sheets[0];
  const kinds = track === 's' ? [['class', '반 전체 같은 시험지'], ['miss', '학생마다 틀린 문장']] : [['class', '반 전체 같은 시험지'], ['each', '학생마다 복습할 단어'], ['miss', '학생마다 틀린 단어']];
  const nOpts = track === 's' ? [[4, '4'], [6, '6'], [8, '8'], [10, '10']] : [[10, '10'], [16, '16'], [20, '20'], [30, '30']];
  const modes = track === 's' ? [['mix', '섞어서'], ['tr', '해석'], ['wr', '영작']] : [['mix', '섞어서'], ['mean', '의미만'], ['word', '스펠링만']];
  const showHint = track === 's' ? (kind === 'test' || mode !== 'tr') : (kind !== 'test' ? mode !== 'mean' : fixedTest.items.some((i) => i.t === 'w'));
  return html`<${Modal} title="시험지 인쇄" onClose=${onClose} wide footer=${html`
      <span style="flex:1;font-size:12.5px;color:var(--muted)">${sheets.length ? `시험지 ${sheets.length}장${sheets.length > 1 && sheets.every((s) => s.student) ? ` (${sheets.slice(0, 3).map((s) => `${s.student} ${s.items.length}문항`).join(', ')}${sheets.length > 3 ? ` 외 ${sheets.length - 3}명` : ''})` : `, ${total}문항`}${key ? ', 정답 포함' : ''}` : '넣을 문제가 없어요'}</span>
      <button class="btn secondary" onClick=${onClose}>취소</button>
      <${Btn} kind="primary" icon="printer" busy=${busy} disabled=${!sheets.length || !total || lost > 0} onClick=${make}>PDF로 받기</${Btn}>`}>
    <div class="v-print">
      <div class="v-print-opts">
        ${!fixedTest && !preset.keys && !preset.per && html`<${Seg} value=${track} onChange=${setTrack} full label="무엇을" options=${[['w', '단어 시험지'], ['s', '문장 시험지']]} />`}
        ${!fixedTest && !preset.per && (preset.keys ? html`<${Seg} value=${kind} onChange=${setKind} full label="시험지 종류" options=${[['class', '고른 단어']]} />`
          : html`<div class="field"><label>시험지 종류</label><div class="v-kinds" role="radiogroup" aria-label="시험지 종류">${kinds.map(([k, t]) => html`<button type="button" role="radio" aria-checked=${kind === k} class=${`v-kind ${kind === k ? 'on' : ''}`} onClick=${() => setKind(k)}><b>${t}</b><small>${KIND_DESC[k]}</small></button>`)}</div></div>`)}
        ${kind === 'per' && html`<div class="field"><label>범위</label><div style="font-size:14px;color:var(--ink-2)">종이 시험에서 틀린 ${noun}, 학생마다 한 장씩 (${students.filter((s) => (preset.per[s.sid] || []).length).map((s) => `${s.name} ${preset.per[s.sid].length}개`).join(', ')})</div></div>`}
        <${Field} label="시험지 제목"><input id="ptitle" value=${title} onInput=${(e) => setTitle(e.target.value)} /></${Field}>
        ${kind === 'class' && !preset.keys && html`<div class="field"><label>범위</label><${SetPicker} sets=${list.map((x) => allSets[x.id])} pick=${pick} setPick=${setPick} noun=${noun} /></div>`}
        ${kind === 'class' && preset.keys && html`<div class="field"><label>범위</label><div style="font-size:14px;color:var(--ink-2)">고른 단어 ${preset.keys.length}개</div></div>`}
        ${(kind === 'each' || kind === 'miss') && html`<div class="field"><label>학생</label><div class="v-checks">${students.map((s) => { const c = kind === 'miss' ? missOf(s) : learnedOf(s); return html`<label class="v-tog" key=${s.sid} style=${c ? '' : 'opacity:.5'}><input type="checkbox" disabled=${!c} checked=${who.has(s.sid) && c > 0} onChange=${() => toggle(setWho, s.sid)} />${s.name}${s.virtual ? ' (예시)' : ''} <span class="faint" style="font-weight:600">${c ? `${kind === 'miss' ? '틀린' : '배운'} ${noun} ${c}개` : kind === 'miss' ? '틀린 것 없음' : '아직 배운 단어 없음'}</span></label>`; })}</div>
          <div class="hint">${kind === 'miss' ? `학생마다 자기가 틀린 ${noun}만 골라 한 장씩 만들어요. 아직 못 고친 것, 많이 틀린 것부터 넣어요.` : '학생마다 복습할 때가 된 단어, 자주 틀린 단어, 기억이 약한 단어 차례로 골라서 한 장씩 만들어요.'} 이름은 미리 찍혀요.</div></div>`}
        ${kind !== 'test' && html`
          ${kind !== 'per' && html`<div class="field"><label>문항 수${kind === 'miss' ? ' (많아야)' : ''}</label><${Seg} value=${n} onChange=${setN} label="문항 수" options=${nOpts} /></div>`}
          <div class="field"><label>방식</label><${Seg} value=${mode} onChange=${setMode} label="방식" options=${modes} />
            <div class="hint">${track === 's' ? (mode === 'tr' ? '영어 문장을 보고 해석을 써요.' : mode === 'wr' ? '우리말을 보고 영어 문장을 써요.' : '해석 쓰기와 영작을 번갈아 내요.') : (mode === 'mean' ? '영어를 보고 뜻을 써요.' : mode === 'word' ? '우리말을 보고 영어를 써요.' : '뜻 쓰기와 영어 쓰기를 번갈아 내요.')}</div></div>`}
        <div class="v-checks" style="margin-top:4px">
          ${showHint && html`<label class="v-tog"><input type="checkbox" checked=${hint} onChange=${() => setHint(!hint)} />${track === 's' ? '영작에 덩어리 보기 넣기 (차례는 섞어요)' : '영어 쓰기에 첫 글자 적어 주기'}</label>`}
          <label class="v-tog"><input type="checkbox" checked=${key} onChange=${() => setKey(!key)} />정답지 넣기 (맨 뒤 쪽)</label>
          <label class="v-tog"><input type="checkbox" checked=${keep} onChange=${() => setKeep(!keep)} />종이 시험으로 기록하기 (채점한 뒤 틀린 번호를 넣으면 보고서에 들어가요)</label>
        </div>
        ${kind !== 'test' && html`<button class="btn ghost sm" style="align-self:flex-start" onClick=${() => setSeed(Math.floor(Math.random() * 1e6))}><${Icon} name="refresh" size="sm" />문제 다시 뽑기</button>`}
        ${lost > 0 && html`<div class="notice amber"><${Icon} name="info" /><div>이 시험의 숙어 문항 자료가 불완전해서(${lost}곳) 시험지를 만들 수 없어요. 시험을 지우고 다시 내 주세요.</div></div>`}
        ${skipped.length > 0 && html`<div class="notice amber"><${Icon} name="info" /><div>${skipped.join(', ')}은 ${kind === 'miss' ? `틀린 ${noun}${core.josa(noun, '이', '가')}` : '배운 단어가'} 없어서 뺐어요.</div></div>`}
      </div>
      <div class="v-print-prev">
        <div class="v-prev-label">미리 보기${sheets.length > 1 ? `, ${sheets.length}장 가운데 첫 장` : ''}</div>
        ${first ? html`<${PaperPreview} sheet=${{ ...first, title: title.trim() || `${noun} 시험` }} hint=${hint} />` : html`<div class="empty">범위나 학생을 골라 주세요.</div>`}
        <div style="margin-top:8px;font-size:12.5px;color:var(--muted);line-height:1.5">PDF로 받아서 인쇄해요. 휴대폰에서 받으면 바로 프린터로 보낼 수 있어요.</div>
      </div>
    </div>
  </${Modal}>`;
}

function PaperPreview({ sheet, hint }) {
  const idx = sheet.index;
  return html`<div class="v-paper" aria-label="시험지 미리 보기">
    <div class="pp-top"><div class="pp-ac">${sheet.className}</div>
      <div class="pp-row"><div style="min-width:0"><div class="pp-t">${sheet.title}</div><div class="pp-s">${sheet.sub}</div></div>
        <div class="pp-boxes"><span>이름 <b>${sheet.student || ''}</b></span><span>점수 <i>/ ${sheet.items.length}</i></span></div></div></div>
    ${sheet.track === 's' ? html`<div class="pp-sec"><b>A</b> 문장</div>
      ${sheet.items.slice(0, 4).map((it, i) => { const x = idx.map.get(it.k); if (!x) return null; return html`<div class="pp-sn" key=${i}>
        <span class="pp-n">${i + 1}</span><div style="flex:1;min-width:0">
          <div class=${it.t === 'tr' ? 'pp-se' : 'pp-sk'}>${it.t === 'tr' ? x.en : x.ko}</div>
          ${it.t === 'wr' && hint && html`<div class="pp-hint">${it.hint.join('  /  ')}</div>`}
          <div class="pp-rule"></div><div class="pp-rule"></div></div></div>`; })}`
    : html`<div class="pp-sec"><b>A</b> 단어</div>
      <div class="pp-grid">${sheet.items.slice(0, 12).map((it, i) => { const w = viewOf(it, idx); if (!w) return null; return html`<div class="pp-it" key=${i}>
        <span class="pp-n">${i + 1}</span>
        ${it.t === 'mq' ? html`<span class="pp-ko">${(w.mq && w.mq.ask) || w.ko}</span><span class="pp-en">${w.mq ? core.markSegs(w.mq.stem, w.mq.marks).map((g, i) => (g.b ? html`<b key=${i}>${g.t}</b>` : g.t)) : ''}</span>` : it.t === 'mean' || it.t === 'choice' ? html`<span class="pp-en">${w.en}</span>` : html`<span class="pp-ko">${w.ko}</span>`}
        ${it.t === 'choice' || it.t === 'rchoice' || it.t === 'mq' ? html`<span class="pp-opts">${it.opts.map((o, j) => `${'①②③④'[j]} ${o.t}`).join('  ')}</span>` : html`<span class="pp-line">${it.t === 'word' && hint ? w.en.charAt(0) : ''}</span>`}
      </div>`; })}</div>`}
    <div class="pp-fade"></div>
  </div>`;
}
export { PrintModal as _PrintModalForCheck, TestModal as _TestModalForCheck }; // 검사(check 브라우저)용

// ------------------------------------------------------------ 세트 자체의 이름 바꾸기 (11/22 원장님 '단어 세트 자체를 이름을 변경하거나 삭제할 수 있도록')
// 학원 공통 고침(fix/main)의 setNames 에 적어요. 이 세트를 넣은 모든 반에서 바뀌고, 원래 자료와 학생 기록은 그대로예요.
// 책(아이비 보카마스터) 세트는 이름을 바꿔도 책 QR, 책 묶음, 책 뜻은 원래 이름으로 찾아요.
export function SetNameModal({ ctx, set, onClose }) {
  const orig = set.orig || set.name;
  const [v, setV] = useState(set.name);
  const changed = v.trim() !== set.name;
  const [busy, setBusy] = useState(false);
  const save = async (name) => {
    const at = new Date().toISOString().slice(0, 10);
    const keep = name && name !== orig ? name : null;
    setBusy(true);
    try {
      await ctx.patchFix('setNames', set.id, keep, { at, what: `세트 제목: '${orig}' → '${name || orig}'` });
      toast(keep ? `이름을 '${name}'(으)로 바꿨어요. 이 세트를 넣은 모든 반에서 바뀌어요` : '원래 이름으로 되돌렸어요');
      onClose();
    } catch (e) {
      toast(e.message || '저장하지 못했어요.', 'err');
      setBusy(false);
    }
  };
  const book = core.bookDay(orig);
  return html`<${Modal} title="세트 이름 바꾸기" onClose=${onClose} footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button>
      ${orig !== set.name && html`<button class="btn ghost" disabled=${busy} onClick=${() => save('')}>원래 이름으로</button>`}
      <button class="btn primary" disabled=${busy || !v.trim() || !changed} onClick=${() => save(v.trim().slice(0, 120))}>${busy ? '저장하는 중' : '바꾸기'}</button>`}>
    <${Field} label="새 이름"><input value=${v} onInput=${(e) => setV(e.target.value)} maxlength="120" autofocus /></${Field}>
    <p class="v-set-d">이 세트를 넣은 <b>모든 반</b>에서 새 이름으로 보여요. 단어와 학생 기록은 그대로예요.</p>
    <p class="v-set-d faint">원래 이름: ${orig}${book ? '. 책의 QR 은 이름을 바꿔도 그대로 열려요.' : ''}</p>
  </${Modal}>`;
}

// 지우기: '이 반에서만 빼기'와 '세트 지우기(모든 반)'를 나눠요 (11/22). 어느 쪽이든 학생이 외운 기록은 남아요.
export function SetDelModal({ ctx, x, noun, onOut, onClose }) {
  const s = x.set;
  const global = !s.ex && (s.kind === 'cc' || s.kind === 'mine' || s.kind === 'mock');
  const out = () => { onOut(x); toast(`'${s.name}'${eul(s.name)} 이 반에서 뺐어요`); onClose(); };
  const kill = async () => {
    if (!(await confirmBox({ title: '세트를 지울까요?', body: `'${s.name}'${eul(s.name)} 학원 전체에서 지워요. 이 세트를 넣은 다른 반에서도 사라지고, 새로 넣을 수도 없어요. 이미 낸 시험은 그대로 풀 수 있고, 학생이 외운 기록도 남아요. 설정의 자료 고침에서 되살릴 수 있어요.`, ok: '지우기', danger: true }))) return;
    // 직접 넣은 세트도 자료는 남기고 숨겨요 (11/22 GPT 검토 PR505): 예전에 낸 시험이 그 세트의 낱말을 찾을 수 있게, 되살릴 수도 있게
    const at = new Date().toISOString().slice(0, 10);
    try {
      await ctx.patchFix('hidden', s.id, { name: s.name, at }, { at, what: `세트 지우기: '${s.name}'` });
    } catch (e) {
      toast(e.message || '지우지 못했어요.', 'err');
      return;
    }
    onOut(x);
    toast(`'${s.name}'${eul(s.name)} 지웠어요`);
    onClose();
  };
  return html`<${Modal} title=${`${core.shelf(noun)} 세트 지우기`} onClose=${onClose} footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button>`}>
    <p style="margin:0 0 12px">'${s.name}'</p>
    <div class="stack" style="gap:8px">
      <button type="button" class="btn secondary" style="justify-content:flex-start;height:auto;padding:12px 14px;text-align:left" onClick=${out}><div><b>이 반에서만 빼기</b><div class="v-set-d" style="margin:2px 0 0">다른 반과 원래 자료는 그대로예요. 나중에 다시 넣을 수 있어요.</div></div></button>
      ${global && html`<button type="button" class="btn secondary" style="justify-content:flex-start;height:auto;padding:12px 14px;text-align:left;color:var(--rose,#b42318)" onClick=${kill}><div><b>세트 지우기 (모든 반)</b><div class="v-set-d" style="margin:2px 0 0">학원 전체에서 이 세트를 없애요. 학생이 외운 기록은 남아요.</div></div></button>`}
    </div>
  </${Modal}>`;
}
