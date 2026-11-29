-- 찍기 구분과 주간, 월간 평가 (11/11 원장님 '찍어서 맞히는 건지 구분할 방법', '매쓰홀릭처럼 숙달이 잘됐는지', '주간, 월간 평가로 숙제 단원을 시험')
-- 문법 답안: 문항마다 푼 시간은 answers 안의 tm {문항: 초} 에 있어요
--   solid: 맞힌 문항 가운데 '찍기 의심'(읽을 수 없을 만큼 빨리 골라 맞힌 것, 한 번호로 밀어 맞힌 것)을 뺀 수. 숙달은 이것으로 봐요 (NULL 이면 점수 그대로)
--   secs: 문제지를 푼 시간(초, 답을 넣은 사이사이를 더한 것)
--   flags: {r: [빨리 고른 문항], s: [찍기 의심 문항], same: [번호, 비율], z: 찍어도 나올 점수와의 차이, gap: [고르기 맞음, 고르기 수, 쓰기 맞음, 쓰기 수]}
ALTER TABLE gr_ans ADD COLUMN solid INTEGER;
ALTER TABLE gr_ans ADD COLUMN secs INTEGER;
ALTER TABLE gr_ans ADD COLUMN flags TEXT;
-- 문법 평가: eval 'week'(주간 평가) | 'month'(월간 평가). 한 번만 풀고, 정답과 근거는 평가가 끝난 뒤(선생님이 마감했거나 마감일이 지난 뒤)에 보여요
ALTER TABLE gr_asg ADD COLUMN eval TEXT;
