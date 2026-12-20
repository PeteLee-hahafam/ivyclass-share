-- 자료 신청 (12/20 형님 "너무 복잡한데 쉽게 할 방법은 없냐?"): 원장님이 열쇠를 붙여 넣지 않아도 되게
-- 원장님 사이트가 형님 사이트에 자료를 신청하면 한 줄이 생기고, 형님이 설정에서 허락하면 원장님 사이트가 열쇠를 받아 가요 (src/share.js)
-- secret_hash: 원장님 사이트만 아는 비밀의 SHA-256 (비밀 글자는 형님 사이트에 오지 않아요). 열쇠는 받아 갈 때 만들고 share_keys 에는 SHA-256 만
-- status: wait(허락 기다림), ok(허락함, 아직 안 받아 감), done(받아 감, key_id 가 그 열쇠), no(허락하지 않음)
-- checked: 1 이면 그 사이트가 정말 신청했는지 확인했어요. 0 은 그 사이트에 닿지 않아 확인하지 못한 신청(형님이 보고 정해요)
CREATE TABLE IF NOT EXISTS share_asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'wait',
  key_id INTEGER,
  checked INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
