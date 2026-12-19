-- 아이비 그래머 반에 내기: 만든 문제지를 반에 내고(앱에서 풀기, 종이로 풀기), 학생 답과 채점을 남겨요.
-- snap: 낼 때의 문항 정보 {문항: {img, w, h, cs 개념들, parts [[소문항, 종류]], key [표시, 조각들, 근거]}}
--   (자료 파일이 커서 사이트가 풀어 볼 수 없어요. 선생님 화면이 낼 때 필요한 것만 담아 보내요. 정답을 새로 고치면 다시 채점해요)
-- mode: app(학생 앱에서 풀기) | paper(종이로 풀고 선생님이 틀린 번호나 답을 넣어요)
CREATE TABLE IF NOT EXISTS gr_asg (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  set_id      INTEGER,
  class_id    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  qids        TEXT NOT NULL,
  snap        TEXT NOT NULL,
  mode        TEXT NOT NULL DEFAULT 'app',
  due_at      INTEGER,
  created_by  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  closed_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_gr_asg_class ON gr_asg (class_id, created_at);

-- 학생 답과 채점: 한 학생 한 줄. marks 는 문항마다 소문항 점수 [1 맞음, 0 틀림, -1 선생님 확인 기다림]
-- first_score: 처음 낸 점수 (다시 풀면 score 만 바뀌어요). src: app | paper
CREATE TABLE IF NOT EXISTS gr_ans (
  asg_id        INTEGER NOT NULL,
  user_id       INTEGER NOT NULL,
  answers       TEXT NOT NULL,
  marks         TEXT NOT NULL,
  score         INTEGER NOT NULL,
  total         INTEGER NOT NULL,
  first_score   INTEGER,
  src           TEXT NOT NULL DEFAULT 'app',
  tries         INTEGER NOT NULL DEFAULT 0,
  submitted_at  INTEGER,
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (asg_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_gr_ans_user ON gr_ans (user_id);
