// 반 수업 진도 (12/19 원장님 '교재 내용을 넣으면 그에 따른 진도 배정, 진도는 선생님이 그 수업 시간에 나갈 양이라 선생님이 입력'): 서버 src/api_progress.js
// - 선생님 반 → 진도: 이 반 교재(차례)를 고르고, 수업마다 나간 단원을 넣어요. 다음 수업 예정 진도도 넣을 수 있어요.
//   진도는 저절로 정하지 않아요. '이번 수업 진도' 칸에는 지금까지 간 가장 뒤 단원의 다음 단원을 미리 채워 두기만 하고, 선생님이 고쳐서 저장해요.
//   나간 진도는 오늘까지만, 앞으로의 날짜는 '다음 예정'으로만 넣어요. 고치기는 기록 id 로 해요 (GPT #1210 검토).
// - 진도를 넣은 교재는 단원마다 이름과 쪽을 고치거나 뒤에 단원을 더할 수만 있어요 (순서 바꾸기, 기록에 쓰인 단원 빼기는 서버가 막아요).
// - 교재 넣기: 차례를 한 줄에 단원 하나씩 붙여 넣어요. 아이비 그래머마스터는 차례를 바로 불러올 수 있어요.
// - 학생 앱 홈: '수업 진도' 칸에 교재마다 나간 단원, 최근 진도, 다음 예정을 보여요.
import { html, useState, useEffect, api, toast, toastErr, Btn, Icon, Skel, Modal, Bar, Field, confirmBox } from './ui.js';
import { LESSONS } from './grammar/book.js';

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const md = (day) => {
  const [, m, d] = String(day).split('-');
  const w = '일월화수목금토'[new Date(`${day}T00:00:00Z`).getUTCDay()];
  return `${Number(m)}/${Number(d)}(${w})`;
};
const unitName = (b, k) => {
  const u = (b.units || []).find((x) => x.k === k);
  return u ? u.t : `${k}번째 단원`;
};
export const rangeText = (b, from, to) => (from === to ? unitName(b, from) : `${unitName(b, from)} ~ ${unitName(b, to)}`);
const pagesOf = (b, from, to) => {
  const a = (b.units || []).find((x) => x.k === from);
  const z = (b.units || []).find((x) => x.k === to);
  const s = a && a.p ? a.p.split('-')[0] : '';
  const e = z && z.p ? z.p.split('-').pop() : '';
  return s && e ? `${s}-${e}` : '';
};
// 미리 채울 단원: 가장 뒤로 간 단원의 다음 (끝까지 갔으면 마지막 단원, 기록이 없으면 첫 단원)
const nextOf = (b, s) => (s && s.next_k) || (s && s.far_k) || (b.units[0] && b.units[0].k) || 1;
// 아이비 그래머마스터 차례 (권마다): '1강 제목 | 쪽'
const grPresets = () => [...new Set(LESSONS.map((l) => l.vol))].map((v) => ({
  name: `아이비 그래머마스터 ${v}권`,
  text: LESSONS.filter((l) => l.vol === v).map((l) => `${l.n}강 ${l.title}${l.page ? ` | ${l.page}` : ''}`).join('\n'),
}));

// 교재 넣기, 고치기 창. 진도 기록이 있는 교재는 단원마다 고치는 표 + 뒤에 더할 단원
function BookModal({ book, onClose, onDone }) {
  const locked = !!(book && book.used && book.used.n);
  const [name, setName] = useState(book ? book.name : '');
  const [text, setText] = useState(book && !locked ? book.units.map((u) => `${u.t}${u.p ? ` | ${u.p}` : ''}`).join('\n') : '');
  const [rows, setRows] = useState(book ? book.units.map((u) => ({ ...u })) : []);
  const [append, setAppend] = useState('');
  const [busy, setBusy] = useState(false);
  const lines = text.split('\n').filter((l) => l.trim()).length;
  const save = async () => {
    setBusy(true);
    try {
      if (!book) await api('/api/admin/progress/books', { method: 'POST', body: { name, text } });
      else if (locked) await api(`/api/admin/progress/books/${book.id}`, { method: 'PUT', body: { name, units: rows.map(({ k, t, p }) => ({ k, t, p })), append } });
      else await api(`/api/admin/progress/books/${book.id}`, { method: 'PUT', body: { name, text } });
      toast(book ? '교재를 고쳤어요' : '교재를 넣었어요');
      onDone();
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  const setRow = (i, patch) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return html`<${Modal} title=${book ? '교재 고치기' : '교재 넣기'} onClose=${onClose} wide footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button><${Btn} kind="primary" busy=${busy} onClick=${save}>저장</${Btn}>`}>
    ${!book && html`<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px"><span class="faint" style="font-size:13px">차례 불러오기:</span>${grPresets().map((p) => html`<${Btn} size="sm" kind="ghost" onClick=${() => { setName(p.name); setText(p.text); }}>${p.name.replace('아이비 그래머마스터 ', '그래머마스터 ')}</${Btn}>`)}</div>`}
    <${Field} label=${`교재 이름`}><input class="input" value=${name} onInput=${(e) => setName(e.target.value)} placeholder="예) 천일문 기본, 중2 동아 윤정미 교과서" /></${Field}>
    ${locked ? html`<div class="hint" style="margin-bottom:8px">이 교재로 넣은 진도가 ${book.used.n}개 있어서, 단원 순서는 그대로 두고 이름과 쪽만 고쳐요. 진도에 쓰인 단원은 뺄 수 없어요.</div>
      <div style="max-height:320px;overflow:auto"><table class="t"><thead><tr><th>순서</th><th>단원 이름</th><th>쪽</th><th></th></tr></thead><tbody>${rows.map((u, i) => html`<tr><td class="num">${i + 1}</td>
        <td><input class="input sm" value=${u.t} onInput=${(e) => setRow(i, { t: e.target.value })} aria-label=${`${i + 1}번째 단원 이름`} /></td>
        <td><input class="input sm" style="width:90px" value=${u.p} onInput=${(e) => setRow(i, { p: e.target.value })} aria-label=${`${i + 1}번째 단원 쪽`} /></td>
        <td><button type="button" class="btn link" onClick=${() => setRows((r) => r.filter((_, j) => j !== i))}>빼기</button></td></tr>`)}</tbody></table></div>
      <${Field} label=${`뒤에 더할 단원 (선택)`}><textarea class="input" rows="4" value=${append} onInput=${(e) => setAppend(e.target.value)} placeholder="한 줄에 단원 하나씩, 쪽은 끝에 | 로"></textarea></${Field}>`
    : html`<${Field} label=${`차례 (${lines}단원)`}>
      <textarea class="input" rows="14" value=${text} onInput=${(e) => setText(e.target.value)} placeholder=${'한 줄에 단원 하나씩 적어요. 쪽은 끝에 | 로 적어요.\n예)\nLesson 1 My Special Day | 8-23\nLesson 2 Animals Around Us | 24-39\n1강 명사의 종류 p.10-15'}></textarea></${Field}>
      <div class="hint">줄 순서가 단원 순서예요. 진도를 넣은 뒤에는 순서를 바꿀 수 없고 단원마다 이름과 쪽만 고칠 수 있어요.</div>`}
  </${Modal}>`;
}

// 진도 넣기 창: 나간 진도(plan=false) 또는 다음 예정(plan=true)
function LogModal({ cls, books, sum, init, onClose, onDone }) {
  const [f, setF] = useState(init);
  const [busy, setBusy] = useState(false);
  const b = books.find((x) => x.id === +f.book_id) || books[0];
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const pickBook = (id) => {
    const nb = books.find((x) => x.id === +id);
    const k = nextOf(nb, sum[nb.id]);
    set({ book_id: nb.id, from_k: k, to_k: k, pages: pagesOf(nb, k, k) });
  };
  const save = async (replace = false) => {
    setBusy(true);
    try {
      await api(`/api/admin/progress/class/${cls.id}/log`, { method: 'PUT', body: { ...f, book_id: b.id, from_k: +f.from_k, to_k: +f.to_k, replace } });
      toast(f.plan ? '다음 예정 진도를 넣었어요' : '진도를 넣었어요');
      onDone();
    } catch (e) {
      if (e && e.code === 'exists' && !replace) {
        setBusy(false);
        if (await confirmBox({ title: `${md(f.day)}에 이 교재 ${f.plan ? '예정' : '진도'}가 이미 있어요`, body: '지금 고른 단원으로 바꿀까요?', ok: '바꾸기' })) return save(true);
        return;
      }
      toastErr(e);
    }
    setBusy(false);
  };
  const today = kstToday();
  const opts = b.units.map((u, i) => html`<option value=${String(u.k)}>${i + 1}. ${u.t}${u.p ? ` (${u.p})` : ''}</option>`);
  return html`<${Modal} title=${f.plan ? '다음 수업 예정 진도' : '이번 수업 진도'} onClose=${onClose} footer=${html`<button class="btn secondary" onClick=${onClose}>취소</button><${Btn} kind="primary" busy=${busy} onClick=${() => save(false)}>저장</${Btn}>`}>
    <${Field} label=${`날짜`} hint=${f.plan ? '' : '나간 진도는 오늘까지만 넣어요. 앞으로 나갈 것은 \'다음 예정\'으로 넣어 주세요.'}><input class="input" type="date" value=${f.day} max=${f.plan ? undefined : today} onInput=${(e) => set({ day: e.target.value })} /></${Field}>
    ${books.length > 1 && html`<${Field} label=${`교재`}><select class="input" value=${String(b.id)} onChange=${(e) => pickBook(e.target.value)}>${books.map((x) => html`<option value=${String(x.id)}>${x.name}</option>`)}</select></${Field}>`}
    <div class="row" style="gap:8px;align-items:flex-end">
      <div style="flex:1"><${Field} label=${`어디부터`}><select class="input" value=${String(f.from_k)} onChange=${(e) => { const k = +e.target.value; const to = Math.max(k, +f.to_k); set({ from_k: k, to_k: to, pages: pagesOf(b, k, to) }); }}>${opts}</select></${Field}></div>
      <div style="flex:1"><${Field} label=${`어디까지`}><select class="input" value=${String(f.to_k)} onChange=${(e) => { const k = +e.target.value; const fr = Math.min(k, +f.from_k); set({ to_k: k, from_k: fr, pages: pagesOf(b, fr, k) }); }}>${opts}</select></${Field}></div>
    </div>
    <${Field} label=${`쪽 (선택)`}><input class="input" value=${f.pages} onInput=${(e) => set({ pages: e.target.value })} placeholder="예) 24-31" /></${Field}>
    <${Field} label=${`메모 (선택, 학생 앱에도 보여요)`}><input class="input" value=${f.memo} onInput=${(e) => set({ memo: e.target.value })} placeholder="예) 본문 해석까지, 숙제 워크북 12-13쪽" /></${Field}>
    ${!f.plan && html`<div class="hint">진도는 저절로 정하지 않아요. 지금까지 간 가장 뒤 단원의 다음 단원을 채워 두었으니 실제로 나간 만큼 고쳐서 저장해 주세요.</div>`}
  </${Modal}>`;
}

// 선생님 반 → 진도
export function ClassProgress({ cls }) {
  const [d, setD] = useState(null);
  const [lib, setLib] = useState(null);
  const [err, setErr] = useState(false);
  const [ver, setVer] = useState(0);
  const [modal, setModal] = useState(null);
  const [addId, setAddId] = useState('');
  useEffect(() => {
    let on = true;
    setErr(false);
    Promise.all([api(`/api/admin/progress/class/${cls.id}?today=${kstToday()}`), api('/api/admin/progress/books')])
      .then(([a, b]) => on && (setD(a), setLib(b.books)))
      .catch(() => on && setErr(true));
    return () => {
      on = false;
    };
  }, [cls.id, ver]);
  const reload = () => {
    setModal(null);
    setVer((v) => v + 1);
  };
  if (err) return html`<div class="notice amber"><${Icon} name="alert" /><div>진도를 읽지 못했어요. <button type="button" class="btn link" onClick=${() => setVer((v) => v + 1)}>다시 읽기</button></div></div>`;
  if (!d || !lib) return html`<${Skel} h=${120} />`;
  const mine = new Set(d.books.map((b) => b.id));
  const others = lib.filter((b) => !mine.has(b.id));
  const addBook = async () => {
    if (!addId) return;
    try {
      await api(`/api/admin/progress/class/${cls.id}/books`, { method: 'POST', body: { book_id: +addId } });
      setAddId('');
      reload();
    } catch (e) {
      toastErr(e);
    }
  };
  const dropBook = async (b) => {
    if (!(await confirmBox({ title: `「${b.name}」을 이 반에서 뺄까요?`, body: '넣어 둔 진도는 지우지 않아요. 다시 더하면 그대로 보여요.', ok: '빼기' }))) return;
    try {
      await api(`/api/admin/progress/class/${cls.id}/books`, { method: 'DELETE', body: { book_id: b.id } });
      reload();
    } catch (e) {
      toastErr(e);
    }
  };
  const delBook = async (b) => {
    if (!(await confirmBox({ title: `「${b.name}」 교재를 지울까요?`, body: '모든 반에서 빠져요. 진도를 넣은 교재는 지우지 않아요.', ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/progress/books/${b.id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      toastErr(e);
    }
  };
  const delLog = async (l) => {
    if (!(await confirmBox({ title: `${md(l.day)} ${l.plan ? '예정' : '진도'}를 지울까요?`, ok: '지우기', danger: true }))) return;
    try {
      await api(`/api/admin/progress/class/${cls.id}/log/${l.id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      toastErr(e);
    }
  };
  const open = (b, plan, log) => {
    const k = nextOf(b, d.sum[b.id]);
    setModal({
      kind: 'log',
      init: log
        ? { id: log.id, book_id: log.book_id, day: log.day, from_k: log.from_k, to_k: log.to_k, pages: log.pages, memo: log.memo, plan: log.plan }
        : { book_id: b.id, day: d.today, from_k: k, to_k: k, pages: pagesOf(b, k, k), memo: '', plan },
    });
  };
  const byId = Object.fromEntries(d.books.map((b) => [b.id, b]));
  const logs = d.logs.filter((l) => byId[l.book_id]);
  const more = d.total > d.logs.length;
  return html`<div class="pg">
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <select class="input sm" value=${addId} onChange=${(e) => setAddId(e.target.value)} aria-label="더할 교재" style="max-width:260px">
        <option value="">${others.length ? '이 반에 더할 교재 고르기' : '더할 교재가 없어요'}</option>${others.map((b) => html`<option value=${String(b.id)}>${b.name} (${b.units.length}단원)</option>`)}</select>
      <${Btn} size="sm" disabled=${!addId} onClick=${addBook}>반에 더하기</${Btn}>
      <${Btn} size="sm" kind="ghost" icon="plus" onClick=${() => setModal({ kind: 'book' })}>새 교재 넣기</${Btn}>
    </div>
    ${!d.books.length && html`<div class="card" style="padding:12px 16px"><div class="faint">이 반 교재가 아직 없어요. 교재 차례를 넣고 반에 더하면, 수업마다 나간 단원을 넣을 수 있어요.</div></div>`}
    ${d.books.map((b) => {
      const s = d.sum[b.id] || { covered: 0, far_k: 0 };
      const n = b.units.length;
      const full = lib.find((x) => x.id === b.id) || b;
      return html`<section class="card pg-book" style="margin-bottom:12px;padding:12px 16px">
        <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><b>${b.name}</b><span class="faint">${s.covered}/${n}단원 다룸${s.far_k ? `, 지금 ${unitName(b, s.far_k)}까지` : ''}</span><span class="spacer" style="flex:1"></span>
          <${Btn} size="sm" kind="primary" icon="plus" onClick=${() => open(b, false)}>이번 수업 진도</${Btn}>
          <${Btn} size="sm" kind="ghost" onClick=${() => open(b, true)}>다음 예정</${Btn}>
          <${Btn} size="sm" kind="ghost" icon="pencil" onClick=${() => setModal({ kind: 'book', book: full })}>차례</${Btn}>
          <${Btn} size="sm" kind="ghost" onClick=${() => dropBook(b)}>반에서 빼기</${Btn}></div>
        <div style="margin:8px 0"><${Bar} value=${n ? (s.covered / n) * 100 : 0} thin /></div>
        <div style="font-size:13.5px">
          ${s.last ? html`<div>최근 진도 ${md(s.last.day)}: <b>${rangeText(b, s.last.from_k, s.last.to_k)}</b>${s.last.pages ? html` <span class="faint">(${s.last.pages}쪽)</span>` : ''}</div>` : html`<div class="faint">아직 넣은 진도가 없어요.</div>`}
          ${s.next && html`<div>다음 예정 ${md(s.next.day)}: ${rangeText(b, s.next.from_k, s.next.to_k)}</div>`}
          ${s.next_k ? html`<div class="faint">다음 단원: ${unitName(b, s.next_k)}${s.covered < (b.units.findIndex((u) => u.k === s.far_k) + 1) ? ` (앞에서 건너뛴 단원 ${b.units.findIndex((u) => u.k === s.far_k) + 1 - s.covered}개)` : ''}</div>` : s.far_k ? html`<div class="faint">마지막 단원까지 갔어요${s.covered < n ? ` (건너뛴 단원 ${n - s.covered}개)` : ''}.</div>` : null}
        </div>
      </section>`;
    })}
    ${logs.length > 0 && html`<section class="card" style="padding:12px 16px"><h3 style="margin:0 0 8px;font-size:15px">진도 기록${more ? html` <span class="faint" style="font-weight:400;font-size:13px">(최근 ${d.logs.length}개만 보여요)</span>` : ''}</h3>
      <table class="t"><thead><tr><th>날짜</th><th>교재</th><th>단원</th><th>쪽</th><th>메모</th><th>넣은 사람</th><th></th></tr></thead><tbody>
      ${logs.map((l) => html`<tr class=${l.plan ? 'faint' : ''}><td class="num">${md(l.day)}${l.plan ? ' 예정' : ''}</td><td>${byId[l.book_id].name}</td><td>${rangeText(byId[l.book_id], l.from_k, l.to_k)}</td><td class="num">${l.pages}</td><td>${l.memo}</td><td>${l.by_name}</td>
        <td style="white-space:nowrap"><button type="button" class="btn link" onClick=${() => open(byId[l.book_id], l.plan, l)}>고치기</button> <button type="button" class="btn link" onClick=${() => delLog(l)}>지우기</button></td></tr>`)}
      </tbody></table></section>`}
    ${lib.length > 0 && html`<details style="margin-top:12px"><summary class="faint">모든 교재 ${lib.length}개 (다른 반과 같이 써요)</summary><ul>${lib.map((b) => html`<li>${b.name} <span class="faint">${b.units.length}단원${b.used.n ? `, 진도 ${b.used.n}개` : ''}</span> <button type="button" class="btn link" onClick=${() => setModal({ kind: 'book', book: b })}>고치기</button>${!b.used.n && html` <button type="button" class="btn link" onClick=${() => delBook(b)}>지우기</button>`}</li>`)}</ul></details>`}
    ${modal && modal.kind === 'book' && html`<${BookModal} book=${modal.book} onClose=${() => setModal(null)} onDone=${reload} />`}
    ${modal && modal.kind === 'log' && html`<${LogModal} cls=${cls} books=${d.books} sum=${d.sum} init=${modal.init} onClose=${() => setModal(null)} onDone=${reload} />`}
  </div>`;
}

// 학생 앱 홈 '수업 진도' 칸 (교재가 없으면 아무것도 안 보여요)
export function StudentProgress({ preview }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (preview) return;
    let on = true;
    api('/api/student/progress').then((r) => on && setD(r)).catch(() => {});
    return () => {
      on = false;
    };
  }, [preview]);
  if (preview || !d || !d.books || !d.books.length) return null;
  return html`<section class="s-home-group"><h2 class="sec-h"><${Icon} name="bookOpen" size="sm" />수업 진도</h2>
    ${d.books.map((b) => {
      const n = b.units.length;
      return html`<div class="card" style="margin-bottom:10px;padding:12px 14px">
        <div class="row" style="gap:8px;align-items:center"><b>${b.name}</b><span class="spacer" style="flex:1"></span><span class="faint num">${b.covered}/${n}단원</span></div>
        <div style="margin:6px 0"><${Bar} value=${n ? (b.covered / n) * 100 : 0} thin /></div>
        ${b.last ? html`<div style="font-size:14px">최근 ${md(b.last.day)}: <b>${rangeText(b, b.last.from_k, b.last.to_k)}</b>${b.last.pages ? ` (${b.last.pages}쪽)` : ''}</div>${b.last.memo ? html`<div class="faint" style="font-size:13px">선생님 메모: ${b.last.memo}</div>` : ''}` : html`<div class="faint" style="font-size:13px">아직 진도가 없어요.</div>`}
        ${b.next && html`<div style="font-size:14px;margin-top:4px">다음 수업 ${md(b.next.day)}: ${rangeText(b, b.next.from_k, b.next.to_k)}${b.next.pages ? ` (${b.next.pages}쪽)` : ''}</div>`}
      </div>`;
    })}
  </section>`;
}
