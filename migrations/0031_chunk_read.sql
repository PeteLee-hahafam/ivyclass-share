-- 끊어 읽기 연습 (11/11 원장님 '영어학습에 필요한데 지금 없는 기능을 찾아 넣어 줘'): 강의를 다 본 뒤 그 지문의 문장을
-- 끊어 읽기 덩어리로 나눠 덩어리마다 뜻을 맞춰요. 덩어리와 뜻은 강의 대본(script.sentences[].chunks)에 이미 있어요.
--   lectures.chunk_n: 연습할 수 있는 문장 수 (덩어리가 둘 이상이고 덩어리마다 뜻이 있는 문장). NULL 이면 아직 세지 않은 것.
--     대본을 저장할 때 세고, 예전 강의는 학생이 홈을 열 때 몇 개씩 세어 채워요 (src/api_chunks.js fillChunkCounts).
--     여기서 한꺼번에 세지 않는 까닭: 표를 바꾸는 이 파일이 실패하면 사이트 전체가 멈춰요. 대본을 읽다 틀어질 수 있는 일은 여기에 넣지 않아요
--   chunk_read: 학생과 강의마다 한 줄. rows = {문장 번호: [처음 풀 때 잘못 놓은 횟수, 가장 적게 잘못 놓은 횟수, 푼 횟수]}
--     first_clean: 처음 풀 때 한 번에 맞힌 문장 수 (처음부터 알던 것), clean: 지금까지 한 번이라도 한 번에 맞힌 문장 수 (연습해서 익힌 것까지)
ALTER TABLE lectures ADD COLUMN chunk_n INTEGER;
CREATE TABLE IF NOT EXISTS chunk_read (
  user_id INTEGER NOT NULL,
  lecture_id INTEGER NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  first_clean INTEGER NOT NULL DEFAULT 0,
  clean INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  rows TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lecture_id)
);
CREATE INDEX IF NOT EXISTS idx_chunk_read_lecture ON chunk_read(lecture_id);
