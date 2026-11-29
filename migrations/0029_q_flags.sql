-- 학생이 '문제나 정답이 이상해요'로 알린 문항 (11/11). 낸 뒤 정답과 해설을 보다가 누르면 선생님께 가요.
-- AI 가 만든 정답(문법 정답, 강의 확인 문제와 숙제)의 틀린 곳을 학생 눈으로 찾아요
--   kind: 'gr' 문법 문제지(ref = gr_asg.id, qid = 자료실 문항 번호), 'quiz' 강의 확인 문제(ref = 강의 번호, qid = 문항 차례),
--         'hw' 강의 숙제, 'exam' 시험(ref = 시험 번호), 'listen' 듣기(ref = 듣기 평가 번호)
--   no: 학생 화면에서 본 문항 번호, given: 그때 학생이 낸 답 (선생님이 볼 글)
--   done_at: 선생님이 살펴본 때, result: 'ok' 정답이 맞아요, 'fixed' 정답을 고쳤어요, 'seen' 살펴봤어요
CREATE TABLE IF NOT EXISTS q_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref INTEGER NOT NULL,
  qid TEXT NOT NULL,
  no INTEGER,
  user_id INTEGER NOT NULL,
  note TEXT,
  given TEXT,
  created_at INTEGER NOT NULL,
  done_at INTEGER,
  done_by INTEGER,
  result TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_q_flags_one ON q_flags(kind, ref, qid, user_id);
CREATE INDEX IF NOT EXISTS idx_q_flags_open ON q_flags(done_at, kind);
