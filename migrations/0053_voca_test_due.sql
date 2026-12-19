-- 단어 시험 가운데 마감이 가까운 것만 먼저 찾는 데 써요.
CREATE INDEX IF NOT EXISTS idx_voca_test_due ON voca_docs (
  cid,
  (CASE WHEN json_valid(data) THEN CAST(json_extract(data, '$.due') AS INTEGER) END),
  path
) WHERE path GLOB 'c[0-9]*/tests/*' AND json_valid(data);
