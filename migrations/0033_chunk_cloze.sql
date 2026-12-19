-- 본문 빈칸 쓰기 (11/11 원장님 '니가 생각해서 다 집어넣어'): 끊어 읽기 연습 화면의 두 번째 방식.
-- 강의 지문의 문장에서 중요한 낱말을 가리고 우리말 해석을 보며 채워 써요 (내신 본문 암기). 기록은 chunk_read 의 같은 줄에 따로 적어요
--   cz_rows = {문장 번호: [처음 풀 때 틀린 빈칸 수, 가장 적게 틀린 수, 푼 횟수]}, cz_first: 처음 풀 때 다 맞힌 문장 수, cz_clean: 지금까지 한 번이라도 다 맞힌 문장 수
ALTER TABLE chunk_read ADD COLUMN cz_runs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN cz_total INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN cz_first INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN cz_clean INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN cz_rows TEXT NOT NULL DEFAULT '{}';
