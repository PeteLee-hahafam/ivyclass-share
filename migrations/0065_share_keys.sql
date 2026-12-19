-- 원장님 학원 열쇠 (12/19 형님: 교재 자료는 공개판에 넣지 않고, 학원마다 열쇠로 형님 사이트에서 받아 가요)
-- 열쇠 글자는 저장하지 않고 SHA-256 만 둬요. on_flag 를 0 으로 끄면 그 학원은 하루 안에 자료가 끊겨요 (src/share.js)
CREATE TABLE IF NOT EXISTS share_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  on_flag INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_at INTEGER,
  hits INTEGER NOT NULL DEFAULT 0
);
