-- 모의고사 단어 (11/24 원장님 '특정 번호들만 고르면 거기 단어들 시험볼 수 있도록, 문항 수도 정하고 숙제로'):
--   번호마다 지문에서 뽑은 단어 [{en, pos, ko, kl, form, sen, tr}] (보카 단어 모양). 처음 고를 때 학원 PC 엔진이 뽑고 여기 저장해 다음부터는 바로 써요
ALTER TABLE mock_items ADD COLUMN words TEXT;
