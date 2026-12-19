-- 교과서 내신대비 자료실 (1.8.0): 그 밖의 강의에 있던 교과서, 내신 강의를 새 자료실로 옮겨요.
-- 강의 종류가 교과서 본문, 내신 대비, 수능형 변형, 대화문이거나 출처에 교과서, 본문, 내신, Lesson, 몇 과, 교과서 출판사 이름이 있는 강의만 옮겨요.
-- 잘못 옮겨진 강의는 강의 화면의 제목, 출처 고치기에서 자료실을 바꾸면 돼요.
UPDATE lectures SET options = json_set(options, '$.shelf', 'naesin')
WHERE json_valid(options)
  AND json_extract(options, '$.shelf') = 'other'
  AND (
    json_extract(options, '$.kind') IN ('hs_text', 'hs_naesin', 'hs_variant', 'ms_text', 'ms_naesin', 'ms_dialogue')
    OR source LIKE '%교과서%' OR source LIKE '%본문%' OR source LIKE '%내신%' OR source LIKE '%lesson%'
    OR source LIKE '%단원%' OR source LIKE '%부교재%' OR source GLOB '*[0-9]과*' OR source GLOB '*[0-9] 과*'
    OR source LIKE '%천재%' OR source LIKE '%동아%' OR source LIKE '%비상%' OR source LIKE '%능률%' OR source LIKE '%ybm%'
    OR source LIKE '%지학사%' OR source LIKE '%미래엔%' OR source LIKE '%금성%'
  );
