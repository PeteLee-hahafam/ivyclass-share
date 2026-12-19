-- 아이비 그래머 교재: 선생님이 고친 개념 정리(note, 개념 번호)와 문제집 문제(work, 강의 대표 개념 번호) (0036)
-- 사이트에 들어 있는 처음 글(grammar/notes.js, workbook.js)은 그대로 두고, 고친 글만 여기에 적어요. 지우면 처음 글로 돌아가요
CREATE TABLE IF NOT EXISTS gr_book (
  kind   TEXT NOT NULL,
  key    TEXT NOT NULL,
  body   TEXT NOT NULL,
  by_id  INTEGER,
  at     INTEGER NOT NULL,
  PRIMARY KEY (kind, key)
);
