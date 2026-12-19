-- 학교별로 낸 과제: 반 안에서 고른 학교 학생에게만 낸 과제예요 (picked = 1 이고 schools 에 학교 이름 목록, JSON 배열)
-- 학교 이름은 띄어쓰기와 '등학교', 뒤에 붙은 학년을 뗀 이름이에요 (util.js schoolKey, 예: 가좌고등학교 → 가좌고)
-- 받는 학생은 여전히 assignment_students 에 있고, 나중에 그 반에 들어오거나 학교를 고친 같은 학교 학생을 저절로 더해요
ALTER TABLE assignments ADD COLUMN schools TEXT;
