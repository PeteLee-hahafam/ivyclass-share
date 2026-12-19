-- 모의고사 강의의 고르기(options.mock)를 출처 글자와 맞춰요 (11/10)
-- 출처를 '2025년'으로 고쳤는데 고르기에 2026년이 남아 2026년 시험으로 묶여 보이던 강의를 바로잡아요.
-- 출처가 'YYYY년 고N M월'로 시작하는 강의만, 연도와 학년과 달이 다를 때만 바꿔요 (문항 번호는 그대로)
UPDATE lectures
   SET options = json_set(options, '$.mock.year', CAST(substr(source, 1, 4) AS INTEGER), '$.mock.grade', CAST(substr(source, 8, 1) AS INTEGER), '$.mock.month', CAST(substr(source, 10, 1) AS INTEGER))
 WHERE json_valid(options) AND json_type(options, '$.mock') = 'object'
   AND source GLOB '[12][0-9][0-9][0-9]년 고[123] [1-9]월*'
   AND (IFNULL(json_extract(options, '$.mock.year'), 0) != CAST(substr(source, 1, 4) AS INTEGER)
     OR IFNULL(json_extract(options, '$.mock.grade'), 0) != CAST(substr(source, 8, 1) AS INTEGER)
     OR IFNULL(json_extract(options, '$.mock.month'), 0) != CAST(substr(source, 10, 1) AS INTEGER));
UPDATE lectures
   SET options = json_set(options, '$.mock.year', CAST(substr(source, 1, 4) AS INTEGER), '$.mock.grade', CAST(substr(source, 8, 1) AS INTEGER), '$.mock.month', CAST(substr(source, 10, 2) AS INTEGER))
 WHERE json_valid(options) AND json_type(options, '$.mock') = 'object'
   AND source GLOB '[12][0-9][0-9][0-9]년 고[123] 1[0-2]월*'
   AND (IFNULL(json_extract(options, '$.mock.year'), 0) != CAST(substr(source, 1, 4) AS INTEGER)
     OR IFNULL(json_extract(options, '$.mock.grade'), 0) != CAST(substr(source, 8, 1) AS INTEGER)
     OR IFNULL(json_extract(options, '$.mock.month'), 0) != CAST(substr(source, 10, 2) AS INTEGER));
