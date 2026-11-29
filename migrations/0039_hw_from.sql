-- 새로 등록한 학생은 등록하기 전에 낸 숙제를 받지 않아요 (11/16 원장님 '새로 등록한 친구는 같은 학교라도 바로 기존의 숙제가 이어지지 않도록 해줘')
--   users.hw_from: 이때부터 낸 숙제만 받아요 (초). NULL 이면 예전처럼 반에 낸 숙제를 모두 받아요
--   학생을 새로 넣으면 넣은 때가 들어가요. 선생님이 '이 반에 이미 낸 숙제도 받아요'를 켜면 NULL 로 둬요
--   이미 풀기 시작한 숙제와 선생님이 그 학생을 골라서 낸 숙제는 낸 때와 상관없이 그대로 보여요
ALTER TABLE users ADD COLUMN hw_from INTEGER;
-- 11월 2일부터 넣은 학생 가운데, 그 반에 먼저 다니던 학생이 있는 학생만 등록한 때로 맞춰요 (반을 처음 만들면서 한꺼번에 넣은 학생은 그대로 둬요)
UPDATE users SET hw_from = created_at
 WHERE role = 'student' AND created_at >= 1793545200 AND class_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM users o WHERE o.role = 'student' AND o.class_id = users.class_id AND o.created_at < users.created_at - 86400);
