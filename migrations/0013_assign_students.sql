-- 특정 학생에게만 낸 과제: picked = 1 이면 assignment_students 에 있는 학생만 받아요 (0 이면 반 전체)
ALTER TABLE assignments ADD COLUMN picked INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS assignment_students (
  assignment_id INTEGER NOT NULL,
  user_id       INTEGER NOT NULL,
  PRIMARY KEY (assignment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_assign_students_user ON assignment_students (user_id);
