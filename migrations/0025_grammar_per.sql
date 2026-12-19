-- 아이비 그래머 틀린 문제 다시 내기 (11/10): 학생마다 다른 문항을 문제지 하나로 내요
-- per_q: {학생 번호: [문항 id]} JSON. 받는 학생(only_ids)은 이 학생들이에요. NULL 이면 예전처럼 모두 같은 문항
ALTER TABLE gr_asg ADD COLUMN per_q TEXT;
