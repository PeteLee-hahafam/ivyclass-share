-- 응답을 잃어 같은 퀴즈를 다시 마쳐도 최근 목록에는 한 번만 넣어요.
CREATE TABLE IF NOT EXISTS voca_quiz_finishes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id TEXT NOT NULL,
  stamp TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quiz_id)
);
