// 학교 배정이 없고 숫자 번호로만 고른 숙제는 해당 학생 것만 읽어요.
// 다른 형식으로 저장한 예전 자료는 grGets/listenGets에서 그대로 판단해요.
export function possibleRecipient(table) {
  const ids = `${table}.only_ids`;
  return `(${table}.schools IS NOT NULL OR ${ids} IS NULL OR
    CASE WHEN NOT json_valid(${ids}) THEN 1 WHEN json_type(${ids}) <> 'array' THEN 1
         ELSE EXISTS (SELECT 1 FROM json_each(${ids}) j
                       WHERE j.type <> 'integer' OR typeof(j.value) <> 'integer' OR j.value = ?) END)`;
}

// 배정 시각이 같은 숙제도 빠지지 않게 번호까지 묶어서 다음 묶음을 읽어요.
export function homeworkPages(db, query, bindings) {
  return (size, before) => {
    const where = before ? 'WHERE (created_at, id) < (?, ?)' : '';
    const cursor = before ? [before.created_at, before.id] : [];
    return db.prepare(`SELECT * FROM (${query}) ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .bind(...bindings, ...cursor, size);
  };
}

export async function recentAssigned(first, limit, receives, page) {
  const assigned = [];
  let rows = first.results;
  let size = limit;
  for (;;) {
    for (const row of rows) {
      if (receives(row)) assigned.push(row);
      if (assigned.length === limit) return assigned;
    }
    if (rows.length < size) return assigned;
    // 다른 학생 숙제가 많이 끼어 있으면 왕복 횟수를 줄이되 한 번에 읽는 행 수는 제한해요.
    size = Math.min(size * 2, 512);
    rows = (await page(size, rows[rows.length - 1]).all()).results;
  }
}
