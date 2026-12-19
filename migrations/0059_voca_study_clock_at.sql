-- 발행 시각을 검증한 저장만 마지막 접수 시각을 적어요. 구판과 기존 접수는 0이에요.
ALTER TABLE voca_study_clocks ADD COLUMN at INTEGER NOT NULL DEFAULT 0;
