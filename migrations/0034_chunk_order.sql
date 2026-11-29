-- 영작 배열 (11/11 원장님 '지금 다 해 최대한 완성시켜야 해'): 끊어 읽기 연습 칸의 세 번째 방식.
-- 우리말 해석을 보고 영어 덩어리를 차례대로 놓아 문장을 만들어요 (내신 서술형의 어순 배열). 기록은 chunk_read 의 같은 줄에 따로 적어요 (cz_* 와 같은 모양)
ALTER TABLE chunk_read ADD COLUMN ord_runs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN ord_total INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN ord_first INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN ord_clean INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chunk_read ADD COLUMN ord_rows TEXT NOT NULL DEFAULT '{}';
