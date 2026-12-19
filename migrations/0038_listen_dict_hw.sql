-- 듣기 숙제: 틀린 문항 받아쓰기까지 (11/14 원장님 '특정 회차를 넣어서 틀린 것 다시 듣게 딕테이션하도록')
--   listen_classes.dict = 1 이면, 처음 낸 답안에서 틀린 문항의 대본을 받아쓰기로 80% 넘게 해야 그 듣기 숙제가 끝나요
--   listen_plans.dict: 자동 예약으로 낼 때도 같은 조건으로 내요
--   listen_dict.wdone, wtotal: 틀린 문항의 대본 줄 가운데 맞힌 줄 수와 모든 줄 수 (NULL 이면 아직 세지 않았어요)
ALTER TABLE listen_classes ADD COLUMN dict INTEGER;
ALTER TABLE listen_plans ADD COLUMN dict INTEGER;
ALTER TABLE listen_dict ADD COLUMN wdone INTEGER;
ALTER TABLE listen_dict ADD COLUMN wtotal INTEGER;
