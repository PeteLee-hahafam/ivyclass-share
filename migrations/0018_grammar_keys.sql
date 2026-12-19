-- 아이비 그래머 정답: 엔진이 Claude 로 만든 정답 후보는 보관함 자료 파일(gr/d/<해시>.json 의 key)에 있어요.
-- 여기에는 선생님이 확인하거나 고친 정답만 적어요 (이것이 가장 먼저예요)
-- kind: ok(AI 정답이 맞다고 확인), edit(선생님이 고친 정답). parts: [[소문항, 종류, 정답, [같이 맞는 답], 고친 곳]]
CREATE TABLE IF NOT EXISTS gr_key (
  qid    TEXT PRIMARY KEY,
  parts  TEXT NOT NULL,
  work   TEXT,
  kind   TEXT NOT NULL,
  by_id  INTEGER,
  at     INTEGER NOT NULL
);
