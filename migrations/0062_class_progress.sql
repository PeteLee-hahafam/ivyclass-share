-- 반 수업 진도 (12/19 원장님 '교재 내용을 넣으면 그에 따른 진도 배정, 진도는 선생님이 그 수업 시간에 나갈 양이라 선생님이 입력'): src/api_progress.js
-- 교재: 차례(단원) 목록. units 는 [{ k, t, p }] (k 는 바뀌지 않는 단원 번호, t 제목, p 쪽 '10-23' 같은 글)
CREATE TABLE IF NOT EXISTS pg_books (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  units      TEXT NOT NULL,
  by_id      INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- 반에 쓰는 교재 (반 하나에 여러 권)
CREATE TABLE IF NOT EXISTS pg_class_books (
  class_id INTEGER NOT NULL,
  book_id  INTEGER NOT NULL,
  pos      INTEGER NOT NULL DEFAULT 0,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (class_id, book_id)
);
-- 수업마다 선생님이 넣은 진도 (반, 교재, 날짜마다 한 줄). 단원은 k 번호로 from_k 부터 to_k 까지
-- plan = 1 이면 다음 수업 예정 진도(아직 안 나감), 0 이면 나간 진도
CREATE TABLE IF NOT EXISTS pg_logs (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id INTEGER NOT NULL,
  book_id  INTEGER NOT NULL,
  day      TEXT NOT NULL,
  from_k   INTEGER NOT NULL,
  to_k     INTEGER NOT NULL,
  pages    TEXT,
  memo     TEXT,
  plan     INTEGER NOT NULL DEFAULT 0,
  by_id    INTEGER,
  at       INTEGER NOT NULL,
  UNIQUE (class_id, book_id, day, plan)
);
CREATE INDEX IF NOT EXISTS idx_pg_logs_class ON pg_logs (class_id, day);
