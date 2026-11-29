-- 기출 문제 은행 (11/23 원장님 '지문을 올리지 않아도 모의고사는 번호만 누르면 강의부터 문제까지'): 학평·모평·수능 18~45번 독해 문항
--   시험지와 해설지에서 번호별로 쪼갠 것을 선생님 화면에서 올려 넣어요 (사이트 코드에는 문항 글을 넣지 않아요, 공개판에 나가지 않게)
--   exam: 'g3/2026-09_mo' 처럼 학년/시험 본 해-달_종류. 41~42, 43~45 는 한 지문이라 no 에 첫 번호, no2 에 끝 번호
CREATE TABLE IF NOT EXISTS mock_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  exam        TEXT NOT NULL,
  grade       INTEGER NOT NULL,
  year        INTEGER NOT NULL,
  month       INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  label       TEXT,
  no          INTEGER NOT NULL,
  no2         INTEGER,
  type        TEXT,
  question    TEXT,
  passage     TEXT NOT NULL,
  answer      TEXT,
  translation TEXT,
  ref         TEXT,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mock_items_exam_no ON mock_items (exam, no);
CREATE INDEX IF NOT EXISTS idx_mock_items_pick ON mock_items (grade, year, month);
