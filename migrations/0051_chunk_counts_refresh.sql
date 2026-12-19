-- 옛 지연 계산이 뜻 공란·영어 공란·같은 문장 번호를 셌어요.
-- 캐시만 비워 학생과 선생님이 필요한 강의부터 새 기준으로 다시 세어요.
UPDATE lectures SET chunk_n = NULL WHERE chunk_n IS NOT NULL AND script IS NOT NULL;
