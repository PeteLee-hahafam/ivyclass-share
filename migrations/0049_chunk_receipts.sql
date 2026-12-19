-- 서버 응답을 못 받아 같은 구문 복습 답을 다시 내도 한 번만 저장해요.
CREATE TABLE IF NOT EXISTS chunk_receipts (
  user_id INTEGER NOT NULL,
  lecture_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  submission TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lecture_id, mode, submission)
);
