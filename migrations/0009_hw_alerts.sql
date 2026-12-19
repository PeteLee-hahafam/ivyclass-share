-- 안 끝낸 숙제 알리기
-- 학생 앱 알림(웹 푸시)을 받을 주소: 학생 휴대폰(브라우저)마다 하나. day 는 그날 매일 알림을 살펴본 날(한국 날짜)
CREATE TABLE IF NOT EXISTS push_subs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ok_at      INTEGER,
  fails      INTEGER NOT NULL DEFAULT 0,
  day        TEXT
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs (user_id);

-- 학생이 강의마다 경고를 본 것과 알림을 받은 것 (선생님 과제 화면에 보여요)
CREATE TABLE IF NOT EXISTS hw_alerts (
  user_id    INTEGER NOT NULL,
  lecture_id INTEGER NOT NULL,
  seen_n     INTEGER NOT NULL DEFAULT 0,
  seen_at    INTEGER,
  push_n     INTEGER NOT NULL DEFAULT 0,
  push_at    INTEGER,
  PRIMARY KEY (user_id, lecture_id)
);
CREATE INDEX IF NOT EXISTS idx_hw_alerts_lecture ON hw_alerts (lecture_id);
