-- 아이비 리스닝 자동 예약 (0037): 고른 회차를 정한 요일과 시각에 한 회차씩 차례로 반에 내요
-- test_ids: 낼 차례대로 [듣기 번호], pos: 다음에 낼 차례(0부터), days: 내는 요일 [0 일요일 .. 6 토요일], hour: 내는 시각(한국 시각, 시),
-- due_days: 낸 날부터 마감까지 며칠, next_at: 다음에 낼 때(초), active: 1 진행 중, 0 끝났거나 멈춤
CREATE TABLE IF NOT EXISTS listen_plans (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id   INTEGER NOT NULL,
  test_ids   TEXT NOT NULL,
  pos        INTEGER NOT NULL DEFAULT 0,
  days       TEXT NOT NULL,
  hour       INTEGER NOT NULL DEFAULT 16,
  due_days   INTEGER NOT NULL DEFAULT 7,
  next_at    INTEGER,
  active     INTEGER NOT NULL DEFAULT 1,
  last_at    INTEGER,
  created_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listen_plans_due ON listen_plans (active, next_at);
