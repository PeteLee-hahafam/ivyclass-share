-- 받아쓰기 숙제를 문장 단위로 (#843): 처음 낸 답안으로 정한 숙제(listen_dict.data 의 hw)는 '해야 할 것 가운데 한 것'으로 세요.
--   wpass: 숙제가 끝나는 비율. NULL 이면 예전 방식(틀린 문항 대본 줄의 80%, DICT_PASS), 1 이면 wdone 이 wtotal 에 닿아야 끝나요
ALTER TABLE listen_dict ADD COLUMN wpass REAL;
