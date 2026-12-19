-- 듣기 숙제도 강의, 문법처럼 학교별, 고른 학생에게 낼 수 있어요 (11/11, 과제 내기 창 하나로)
-- only_ids: 받는 학생 번호 JSON 배열, schools: 학교 이름(util.js schoolKey) JSON 배열. 둘 다 NULL 이면 반 전체
-- note: 학생에게 남길 말
ALTER TABLE listen_classes ADD COLUMN only_ids TEXT;
ALTER TABLE listen_classes ADD COLUMN schools TEXT;
ALTER TABLE listen_classes ADD COLUMN note TEXT;
