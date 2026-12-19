-- 지정한 영역을 모두 건너뛴 때 (12/1 GPT #755): 지정은 다시 볼 수 있게 남기고, 선생님 목록에 '미응시'로 보여요 (src/api_lt.js)
ALTER TABLE lt_assign ADD COLUMN skipped_at INTEGER;
