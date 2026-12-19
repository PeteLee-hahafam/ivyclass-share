// 종이 시험 기록 (11/10): 선생님 단어 화면(teacher.js)과 학습 보고서(report.js)가 같이 써요
// 기록 모양: c<반>/tests/p-… 문서 { paper: true, name, day, track, sheet | sheets | count, marks: {학생: { n 틀린 개수, total, wrong [틀린 번호] | null, day }} }
//   sheet: 반 전체 같은 시험지의 문제 차례 [{k, t}], sheets: 학생마다 {학생: [{k, t}]}, count: 직접 넣은 기록의 문항 수
//   items 는 비워 둬요 (예전 학생 앱이 학생 앱 시험으로 보지 않게)
export const paperWho = (p, students) => students.filter((s) => (p.sheets ? !!p.sheets[s.sid] : true));
export const paperItems = (p, sid) => (p.sheets ? p.sheets[sid] || null : p.sheet || null);
export const paperTotal = (p, sid) => { const it = paperItems(p, sid); return it ? it.length : p.count || 0; };
export const paperKind = (p) => (p.sheets ? '학생마다 다른 시험지' : p.sheet ? `${p.sheet.length}문항` : `직접 넣은 기록, ${p.count || 0}문항`);
// '3, 7, 9~11' → [3, 7, 9, 10, 11] (1~max 사이만, 차례대로)
export function wrongNums(text, max) {
  const out = new Set();
  for (const part of String(text || '').split(/[,，\s]+/)) {
    const m = part.match(/^(\d{1,3})(?:[~∼〜\-–](\d{1,3}))?번?$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) if (k >= 1 && k <= max) out.add(k);
  }
  return [...out].sort((a, b) => a - b);
}
export const numsText = (nums) => (nums || []).join(', ');
// 종이 시험에서 틀린 단어 (학생마다): 틀린 번호를 넣은 학생만
export function paperWrongKeys(p, sid) {
  const mk = (p.marks || {})[sid];
  const it = paperItems(p, sid);
  if (!mk || !mk.wrong || !it) return [];
  return mk.wrong.map((n) => it[n - 1] && it[n - 1].k).filter(Boolean);
}

