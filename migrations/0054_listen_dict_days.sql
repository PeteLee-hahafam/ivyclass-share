-- 받아쓰기 보고서에 쓰는 한국 날짜별 마지막 진행과 실제 확인 시각. 대본이나 학생 답은 싣지 않아요.
CREATE TABLE IF NOT EXISTS listen_dict_days (
  test_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  done INTEGER NOT NULL,
  total INTEGER NOT NULL,
  summary TEXT NOT NULL,
  legacy INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (test_id, user_id, day),
  FOREIGN KEY (test_id, user_id) REFERENCES listen_dict(test_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_listen_dict_days_user_day ON listen_dict_days (user_id, day, test_id);
