-- 아이비 그래머: 학원 PC 영문법 자료실(Codex 가 만든 문제은행)의 개념과 문항으로 문제지, 시험지, 정답지, 개념 정리를 만들어요.
-- 문항, 개념, 해설 같은 큰 자료는 보관함(R2)에 JSON 으로 두고(gr/d/<해시>.json, gzip), 그림은 내용 해시로 둬요
--   gr/i/<해시> 학생에게 보여도 되는 그림(문제, 개념 카드), gr/t/<해시> 선생님만 보는 해설 그림
--   지금 쓰는 자료 파일과 엔진이 올리는 상황은 settings 의 gr_state, gr_prev(바로 전), gr_sync 에 있어요 (gr_path 자료실 위치, gr_want 올리기 요청 시각)
-- 무료 요금제의 하루 쓰기 한도 때문에 문항을 표에 한 줄씩 넣지 않아요. 표에는 선생님이 표시한 것과 만든 문제지만 적어요

-- 좋은 문제와 삭제 표시 (원본 문항은 지우지 않아요). 비어 있으면(NULL) 학원 PC 문제은행 앱의 표시를 따라요
-- fav: 1 좋은 문제, 0 아님. del: 지운 때(초), 0 이면 되살렸어요
CREATE TABLE IF NOT EXISTS gr_cur (
  qid    TEXT PRIMARY KEY,
  fav    INTEGER,
  del    INTEGER,
  by_id  INTEGER,
  at     INTEGER NOT NULL
);

-- 만든 문제지: 고른 문항과 차례. 문제지, 시험지, 정답지, 개념 정리가 모두 이 차례를 써요 (따로 다시 뽑지 않아요)
-- qids: 문항 ID 배열, opts: {minutes 시험 시간, note 머리말, cols 단 수}
CREATE TABLE IF NOT EXISTS gr_sets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  qids        TEXT NOT NULL,
  opts        TEXT,
  created_by  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gr_sets_upd ON gr_sets (updated_at);
