-- 아이비 그래머: 선생님이 글자로 고쳐 쓴 문제 (0035)
-- 원본 자료(보관함)는 건드리지 않고, 그림 대신 보여 줄 글만 사이트에 적어 둬요. 지우면 원래 그림이 다시 나와요
CREATE TABLE IF NOT EXISTS gr_txt (
  qid    TEXT PRIMARY KEY,
  body   TEXT NOT NULL,
  by_id  INTEGER,
  at     INTEGER NOT NULL
);
