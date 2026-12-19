-- 반 학생별 받아쓰기 기록 조회. 이미 저장된 기록의 내용은 바꾸지 않아요.
CREATE INDEX IF NOT EXISTS idx_listen_dict_user ON listen_dict (user_id, test_id);
