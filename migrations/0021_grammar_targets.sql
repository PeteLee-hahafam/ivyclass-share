-- 아이비 그래머 숙제도 강의 과제처럼 학교별, 고른 학생에게 낼 수 있어요 (11/10, 과제 내기 창에서 강의와 함께)
-- only_ids: 받는 학생 번호 JSON 배열 (둘 다 NULL 이면 반 전체)
-- schools: 학교별로 냈을 때 학교 이름(맞춘 이름, util.js schoolKey) JSON 배열. 나중에 그 반에 들어온 같은 학교 학생도 받아요
ALTER TABLE gr_asg ADD COLUMN only_ids TEXT;
ALTER TABLE gr_asg ADD COLUMN schools TEXT;
