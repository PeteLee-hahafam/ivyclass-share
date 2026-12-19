// 교사가 편집할 수 있는 문항을 처음 읽은 판, 내 초안, 최신 판 순으로 비교해요.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const layout = (qs) => qs.map((q) => q.no);

function copyField(target, source, field) {
  if (source[field] === undefined) delete target[field];
  else target[field] = source[field];
  if (source.lock?.includes(field) && !target.lock?.includes(field)) {
    target.lock = [...(target.lock || []), field];
  }
}

export function compareListenDraft(base, draft, latest) {
  const a = base.qs, b = draft.qs, c = latest.qs;
  const data = { ...latest };
  if (equal(a, b) || equal(b, c)) return { data, conflicts: [] };
  if (equal(a, c)) return { data: { ...data, qs: b }, conflicts: [] };
  if (!equal(layout(a), layout(b)) || !equal(layout(a), layout(c))) {
    return { data, conflicts: [{ row: -1, field: 'layout', mine: b, theirs: c }] };
  }
  const conflicts = [];
  data.qs = c.map((latestQ, row) => {
    const baseQ = a[row], myQ = b[row];
    const q = { ...latestQ };
    const fields = new Set([...Object.keys(baseQ), ...Object.keys(myQ), ...(myQ.lock || [])]);
    fields.delete('lock');
    for (const field of fields) {
      if (equal(baseQ[field], myQ[field])) {
        if (myQ.lock?.includes(field) && !baseQ.lock?.includes(field) && equal(baseQ[field], latestQ[field])) {
          copyField(q, myQ, field);
        }
      } else if (equal(baseQ[field], latestQ[field]) || equal(myQ[field], latestQ[field])) {
        copyField(q, myQ, field);
      } else {
        conflicts.push({ row, no: myQ.no, field, mine: myQ[field], theirs: latestQ[field], myQ });
      }
    }
    return q;
  });
  return { data, conflicts };
}

export function applyListenChoices(result, choices) {
  const data = { ...result.data, qs: result.data.qs.map((q) => ({ ...q })) };
  result.conflicts.forEach((conflict, index) => {
    if (choices[index] !== 'mine') return;
    if (conflict.field === 'layout') data.qs = conflict.mine;
    else copyField(data.qs[conflict.row], conflict.myQ, conflict.field);
  });
  return data;
}
