-- 학교 내신 시험 (12/19 원장님 '학생들도 자기 성적 입력, 중간고사 기말고사, 틀린 문제까지' / 15:46 '학생은 아이비클래스 앱에서 넣고 아이비매니저로 넘기는 방식'): src/api_schoolexam.js
-- 학생이 넣으면 status = 'student'(확인 전), 선생님이 확인하면 'confirmed', 돌려보내면 'rejected'. 아이비매니저는 confirmed 만 성적으로 써요.
-- score: NULL 은 안 넣음, 0 은 0점. wrong_state: none(다 맞음, wrong '[]'), listed(틀린 번호 JSON 배열), not_entered(wrong NULL)
-- 지우면 deleted_at 을 남기고 rev 를 올려요 (아이비매니저가 지운 것도 알 수 있게)
CREATE TABLE IF NOT EXISTS school_exams (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  year        INTEGER NOT NULL,
  term        INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  subject     TEXT NOT NULL,
  score       REAL,
  max         REAL NOT NULL DEFAULT 100,
  total_q     INTEGER,
  wrong       TEXT,
  wrong_state TEXT NOT NULL DEFAULT 'not_entered',
  status      TEXT NOT NULL DEFAULT 'student',
  by_kind     TEXT NOT NULL DEFAULT 'student',
  note        TEXT,
  rev         INTEGER NOT NULL DEFAULT 1,
  deleted_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_school_exams_one ON school_exams (user_id, year, term, kind, subject) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_school_exams_updated ON school_exams (updated_at);
