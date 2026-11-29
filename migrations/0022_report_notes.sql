-- 학습 보고서의 선생님 한마디 (11/10): 학생마다, 기간마다 하나 (period: 'w2026-11-03' 주간은 그 주 월요일, 'm2026-11' 월간)
CREATE TABLE IF NOT EXISTS report_notes (
  user_id    INTEGER NOT NULL,
  period     TEXT NOT NULL,
  note       TEXT NOT NULL,
  by_id      INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, period)
);
