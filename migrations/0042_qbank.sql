-- 기출·변형 문제 모음 (11/24 원장님 '내신 기출이나 변형 문제를 주면 분류해서 데이터베이스화, 모의고사 번호를 고르면 종이로 뽑거나 사이트에서 풀게'):
--   선생님이 올린 시험지 PDF 를 문항으로 나눠, 어느 모의고사 몇 번 지문인지(mock_id) 붙여 둬요. 못 찾은 문항은 mock_id 없이(분류 안 됨)
--   set_name: 올릴 때 붙인 이름 ('○○고 1학년 1학기 중간'), origin: school(내신 기출) / variant(변형 문제) / other
--   data: 시험 문항 모양 {type, area, kind, q, text, choices, answer, accept, why}. score: 지문이 기출과 겹친 정도(0~100)
CREATE TABLE IF NOT EXISTS q_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  set_name   TEXT NOT NULL,
  origin     TEXT NOT NULL DEFAULT 'school',
  mock_id    INTEGER,
  no         INTEGER,
  score      INTEGER,
  data       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_q_items_mock ON q_items (mock_id);
CREATE INDEX IF NOT EXISTS idx_q_items_set ON q_items (set_name);
