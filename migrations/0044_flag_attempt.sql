-- 알린 문항 창에서 바로 처리 (11/25, GPT PR614 검수): 학생이 알릴 때 본 답안(att)과 그 문제 번호(ver)를 함께 적어요.
-- 선생님이 창에서 '맞은 것으로'나 '정답 고치기'를 할 때, 그사이 문제가 바뀌었거나 학생이 다시 풀었으면 다른 답안을 고치지 않고 409 로 알려요.
-- 확인 문제(quiz)와 숙제(hw)만 적어요. 이 칸이 비어 있는 예전 알림은 알린 때보다 먼저 낸 답안일 때만 처리해요.
ALTER TABLE q_flags ADD COLUMN att INTEGER;
ALTER TABLE q_flags ADD COLUMN ver INTEGER;
