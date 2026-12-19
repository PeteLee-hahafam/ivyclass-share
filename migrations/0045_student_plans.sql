-- 학생 레벨과 교재 (11/28 원장님 '레벨테스트 결과가 교재 배정과 학생 진도로'): 영역마다 출발 레벨과 교재를 선생님이 정해요 (src/api_plan.js)
-- data: { areas: { voc: { lv, book }, gram, read, listen, write }, overall }. lt_id: 정할 때 본 레벨테스트 결과
CREATE TABLE IF NOT EXISTS student_plans (
  user_id    INTEGER PRIMARY KEY,
  data       TEXT NOT NULL,
  lt_id      INTEGER,
  by_id      INTEGER,
  updated_at INTEGER NOT NULL
);
-- 바꿀 때마다 그때 내용과 까닭 (이력)
CREATE TABLE IF NOT EXISTS student_plan_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  data    TEXT NOT NULL,
  why     TEXT,
  by_id   INTEGER,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_log_user ON student_plan_log (user_id, at);
