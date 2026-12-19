-- 숙달될 때까지 다시 (11/11 원장님 '부족한 개념이나 부분은 다시 시켜서 숙달할 수 있게')
-- 문법 숙제: master 기준 점수(%, NULL 이면 끔). 학생이 낸 점수가 기준 아래면 서버가 그 학생에게 다시 풀기 문제지를 저절로 내요
--   (틀린 문제 + 틀린 개념의 새 문제, 3회차까지). 새 문제는 낼 때 선생님 화면이 골라 둔 모음(pool {개념 id: [문항 id]})에서 꺼내요
--   다시 풀기 문제지는 parent_id(처음 숙제), round(회차, 2부터), for_uid(받은 학생)가 있어요
ALTER TABLE gr_asg ADD COLUMN master INTEGER;
ALTER TABLE gr_asg ADD COLUMN pool TEXT;
ALTER TABLE gr_asg ADD COLUMN parent_id INTEGER;
ALTER TABLE gr_asg ADD COLUMN round INTEGER;
ALTER TABLE gr_asg ADD COLUMN for_uid INTEGER;
CREATE INDEX IF NOT EXISTS idx_gr_asg_parent ON gr_asg (parent_id, for_uid);
-- 듣기 숙제: master 기준 점수(%). 처음 낸 점수가 기준 아래면 학생 앱이 기준을 넘을 때까지 다시 풀게 해요 (가장 높은 점수로 봐요)
ALTER TABLE listen_classes ADD COLUMN master INTEGER;
