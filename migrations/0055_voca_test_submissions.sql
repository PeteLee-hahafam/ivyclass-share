-- 시험 저장 응답을 못 받았을 때 같은 제출을 한 번만 반영해요.
CREATE TABLE IF NOT EXISTS voca_test_submissions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  test_path TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  stamp TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, test_path, submission_id)
);
