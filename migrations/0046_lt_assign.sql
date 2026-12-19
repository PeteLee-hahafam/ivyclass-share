-- 재원생에게 레벨테스트 지정 (12/1 원장님 '레벨테스트 기존 학생한테도 볼 수 있게, 내가 지정하면'): 선생님이 학생과 볼 영역을 정하면 학생 홈에 '레벨테스트' 카드가 떠요 (src/api_lt.js)
-- session_id: 학생이 시작한 응시(lt_sessions.id). 그 응시가 끝나면 지정은 끝난 것으로 봐요. 끝나지 않았으면 다시 시작해도 돼요
CREATE TABLE IF NOT EXISTS lt_assign (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  mods       TEXT NOT NULL,
  by_id      INTEGER,
  created_at INTEGER NOT NULL,
  session_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_lt_assign_user ON lt_assign (user_id, id);
