// 교재 PDF (11/24 형님 "책으로도 만들어"): 강의 화면 아래에서 확정된 책 PDF 를 보고 내려받아요. 올리기·바꾸기·지우기는 원장님만.
import { html, useState, Icon, Btn, api, toast, toastErr, confirmBox, useAsync } from './ui.js';

const KINDS = ['본책', '교사용 정답', '워크북', '기타'];
const mb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const fileUrl = (id, dl) => `/api/admin/books/file?id=${encodeURIComponent(id)}${dl ? '&dl=1' : ''}`;

function Upload({ onDone }) {
  const [f, setF] = useState({ id: '', title: '', kind: '교사용 정답', ver: '', pages: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!file) return toast('PDF 파일을 골라 주세요.', 'err');
    setBusy(true);
    try {
      const qs = new URLSearchParams({ id: f.id.trim(), title: f.title.trim(), kind: f.kind, ver: f.ver.trim(), pages: String(f.pages || '') });
      await api(`/api/admin/books?${qs}`, { method: 'PUT', body: file, raw: true, headers: { 'Content-Type': 'application/pdf' } });
      toast('올렸어요');
      setFile(null);
      onDone();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return html`<div class="stack sm" style="border-top:1px solid var(--line);padding-top:12px;margin-top:6px">
    <div class="label">PDF 올리기 (원장님만) · 같은 영문 이름으로 올리면 그 판을 바꿔요</div>
    <div class="row wrap" style="gap:8px">
      <input class="input" style="width:150px" placeholder="영문 이름 예: idiom-teacher" value=${f.id} onInput=${set('id')} aria-label="영문 이름" />
      <input class="input" style="flex:1;min-width:180px" placeholder="책 제목" value=${f.title} onInput=${set('title')} aria-label="책 제목" />
      <select class="input" style="width:120px" value=${f.kind} onChange=${set('kind')} aria-label="종류">${KINDS.map((k) => html`<option value=${k}>${k}</option>`)}</select>
      <input class="input" style="width:70px" placeholder="판 v6" value=${f.ver} onInput=${set('ver')} aria-label="판" />
      <input class="input" style="width:70px" placeholder="쪽 수" inputmode="numeric" value=${f.pages} onInput=${set('pages')} aria-label="쪽 수" />
    </div>
    <div class="row wrap" style="gap:8px"><input type="file" accept="application/pdf,.pdf" onChange=${(e) => setFile(e.target.files[0] || null)} />
      <${Btn} kind="soft" size="sm" icon="upload" disabled=${busy} onClick=${go}>${busy ? '올리는 중…' : '올리기'}</${Btn}></div>
  </div>`;
}

// 칸 모양 정하기 (검사 cloud/scripts/check-books.mjs 가 이 함수를 그대로 읽어 실패 → 다시 불러오기 → 성공 흐름을 봐요)
export function panelView({ loading, error, data }) {
  if (loading && !data) return 'loading';
  if (error && !data) return 'error';
  if (!data) return 'hidden';
  if (!(data.books || []).length && !data.owner) return 'hidden';
  return 'list';
}

export function BooksPanel() {
  const { data, loading, error, reload } = useAsync(() => api('/api/admin/books'), []);
  const [open, setOpen] = useState(false);
  const books = (data && data.books) || [];
  const del = async (b) => {
    if (!(await confirmBox({ title: `${b.title} 을 지울까요?`, body: '사이트에서 이 PDF 를 지워요. 교재 원본 파일은 그대로예요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/books?id=${encodeURIComponent(b.id)}`, { method: 'DELETE' });
      reload(true);
    } catch (e) {
      toastErr(e);
    }
  };
  // 불러오는 중·불러오기 실패·성공한 빈 목록을 나눠 보여요 (GPT PR598 7121120638: 실패하면 칸이 이유 없이 사라지던 것)
  const view = panelView({ loading, error, data });
  if (view === 'loading') return html`<section class="panel" style="margin-top:18px"><div class="panel-h"><h2>교재 PDF</h2></div><div class="panel-b faint" style="font-size:13.5px">교재 목록을 불러오는 중이에요.</div></section>`;
  if (view === 'error') return html`<section class="panel" style="margin-top:18px"><div class="panel-h"><h2>교재 PDF</h2></div><div class="panel-b row wrap" style="gap:10px;font-size:13.5px"><span class="muted">교재 목록을 불러오지 못했어요. ${error.message || ''}</span><${Btn} kind="ghost" size="sm" icon="refresh" onClick=${() => reload()}>다시 불러오기</${Btn}></div></section>`;
  if (view === 'hidden') return null;
  return html`<section class="panel" style="margin-top:18px"><div class="panel-h"><h2>교재 PDF</h2><span class="count">${books.length}권</span><span class="spacer"></span>
      ${data.owner && html`<${Btn} kind="ghost" size="sm" icon=${open ? 'x' : 'plus'} onClick=${() => setOpen(!open)}>${open ? '닫기' : '올리기'}</${Btn}>`}</div>
    <div class="panel-b">
      ${books.length ? html`<ul class="rows">${books.map((b) => html`<li class="row between" style="gap:10px;padding:8px 0">
          <div><b>${b.title}</b> <span class="tag">${b.kind}</span><div class="faint" style="font-size:12.5px">${[b.ver, b.pages ? `${b.pages}쪽` : '', mb(b.size)].filter(Boolean).join(' · ')}</div></div>
          <div class="row" style="gap:6px"><a class="btn secondary sm" href=${fileUrl(b.id)} target="_blank" rel="noopener"><${Icon} name="book" size="sm" />보기</a>
            <a class="btn ghost sm" href=${fileUrl(b.id, true)}><${Icon} name="download" size="sm" />내려받기</a>
            ${data.owner && html`<button type="button" class="btn ghost sm" onClick=${() => del(b)} title="지우기"><${Icon} name="trash" size="sm" /></button>`}</div></li>`)}</ul>`
        : html`<div class="faint" style="font-size:13.5px">아직 올린 책이 없어요. 확정된 책 PDF 를 올리면 선생님들이 여기서 보고 내려받아요.</div>`}
      ${data.owner && open && html`<${Upload} onDone=${() => { setOpen(false); reload(true); }} />`}
    </div></section>`;
}
