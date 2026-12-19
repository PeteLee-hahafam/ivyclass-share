-- 복습 퀴즈 (11/11): 강의를 다 본 뒤 날을 두고(이틀, 일주일, 3주 뒤) 그 강의의 확인 문제 몇 개를 다시 풀어요.
-- 한 번 풀고 끝내는 것보다 날을 두고 다시 꺼내 보는 것이 오래 남아요 (docs/IMPROVE.md '여러 번 나눠 다시 꺼내기')
--   stage: 몇 번째 복습 (1, 2, 3). 학생, 강의, 번째마다 한 줄
--   items: 물은 문항 차례들 (확인 문제 안의 0부터 세는 번호), quiz_ver: 그때의 확인 문제 판
CREATE TABLE IF NOT EXISTS lec_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  lecture_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  quiz_ver INTEGER,
  items TEXT NOT NULL,
  answers TEXT,
  results TEXT,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_lec_reviews_one ON lec_reviews(user_id, lecture_id, stage);
CREATE INDEX IF NOT EXISTS idx_lec_reviews_user ON lec_reviews(user_id, created_at);
