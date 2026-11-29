// '문제나 정답이 이상해요' (11/11): 학생이 낸 뒤 정답과 해설을 보다가 이상한 문항을 선생님께 알려요.
// 문법 문제지, 강의 확인 문제와 숙제, 시험, 듣기가 같이 써요. 서버는 src/api_flags.js
import { html, useState, useEffect, api, Icon, toastErr } from './ui.js';

// 이 숙제에서 내가 이미 알린 문항 { 문항: { done 선생님이 살펴봤는지, result 'ok' | 'fixed' | 'seen' } }
// on 이 참일 때만 불러요 (답안을 낸 뒤, 선생님의 학생 화면 보기가 아닐 때)
export function useFlags(kind, ref, on) {
  const [flags, setFlags] = useState({});
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    api(`/api/student/flags?kind=${kind}&ref=${encodeURIComponent(ref)}`)
      .then((d) => alive && setFlags(d.flags || {}))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [kind, ref, on]);
  const add = (qid) => setFlags((f) => ({ ...f, [String(qid)]: { done: false, result: null } }));
  return [flags, add];
}

const RESULT = { ok: '선생님이 살펴봤어요. 정답은 맞아요. 해설을 한 번 더 읽어 봐요.', fixed: '선생님이 살펴보고 정답을 고쳤어요. 알려 줘서 고마워요!', seen: '선생님이 살펴봤어요.' };

// 문항 아래 한 줄. flag: useFlags 의 그 문항 값 (없으면 아직 안 알림), given: 내가 낸 답 (선생님이 볼 글)
export function FlagLine({ kind, refId, qid, no, given, flag, onSent }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (flag) {
    return html`<div class=${`qflag sent ${flag.done ? 'done' : ''}`}><${Icon} name=${flag.done ? 'checkCircle' : 'check'} size="sm" /><span>${flag.done ? RESULT[flag.result] || RESULT.seen : '선생님께 알렸어요. 선생님이 살펴볼 거예요.'}</span></div>`;
  }
  const send = async () => {
    setBusy(true);
    try {
      await api('/api/student/flags', { method: 'POST', body: { kind, ref: refId, qid: String(qid), no, note: note.trim(), given: given || '' } });
      onSent(qid);
      setOpen(false);
    } catch (e) {
      toastErr(e);
    }
    setBusy(false);
  };
  if (!open) return html`<div class="qflag"><button type="button" class="btn link" onClick=${() => setOpen(true)}>문제나 정답이 이상해요</button></div>`;
  return html`<div class="qflag open">
    <input type="text" value=${note} maxlength="200" placeholder="어디가 이상한지 적어 주세요 (안 적어도 돼요)" aria-label="이상한 곳" onInput=${(e) => setNote(e.target.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter' && !busy) send(); }} />
    <div class="qflag-b"><button type="button" class="btn ghost sm" disabled=${busy} onClick=${() => setOpen(false)}>닫기</button>
      <button type="button" class="btn primary sm" disabled=${busy} onClick=${send}>선생님께 알리기</button></div>
  </div>`;
}
