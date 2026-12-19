-- 구문 복습을 한 날 (12/2 GPT #764): chunk_read 는 학생과 강의마다 한 줄이라 마지막 저장 시각과 누적 수만 남아서,
-- 학부모 보고서가 지난주 공부를 이번 주에 세거나 지난주를 0일로 보였어요. 저장할 때마다 날(한국 시각)과 종류별로 작게 합쳐 남겨요.
--   day: 한국 시각 날짜 번호 (floor((초 + 9시간) / 하루)), kind: '' 뜻 맞추기, 'cz' 빈칸 쓰기, 'ord' 영작 배열
--   n: 그날 푼 문장 수(같은 문장을 다시 풀면 다시 셈), fresh: 그날 처음 푼 문장 수, first: 그 가운데 한 번에 맞힌 문장 수, at: 그날 마지막 저장 시각
CREATE TABLE IF NOT EXISTS chunk_days (
  user_id INTEGER NOT NULL,
  lecture_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  fresh INTEGER NOT NULL DEFAULT 0,
  first INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lecture_id, day, kind)
);
CREATE INDEX IF NOT EXISTS idx_chunk_days_at ON chunk_days(at);
