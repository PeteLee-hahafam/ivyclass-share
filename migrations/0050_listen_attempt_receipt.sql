-- 듣기: 응답을 못 받아 같은 답안을 다시 보내도 원래 회차만 남겨요. 예전 제출은 NULL이에요.
ALTER TABLE listen_attempts ADD COLUMN rid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_listen_attempts_rid
  ON listen_attempts (test_id, user_id, rid) WHERE rid IS NOT NULL;
