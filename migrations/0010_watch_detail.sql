-- 학생이 강의를 어떻게 봤는지 (선생님 시청표에서 학생 칸을 누르면 보여요)
-- skips: 안 본 곳을 5초 넘게 앞으로 넘긴 횟수, max_rate: 가장 빠른 배속, away_sec: 다른 탭이나 앱을 보며 틀어 둔 초
-- stalls, stall_sec: 재생이 끊겨 멈춘 횟수와 멈춘 시간(초), play_errs: 영상을 받다 오류가 난 횟수, device: 마지막으로 본 기기
ALTER TABLE progress ADD COLUMN skips INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN max_rate REAL NOT NULL DEFAULT 1;
ALTER TABLE progress ADD COLUMN away_sec INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN stalls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN stall_sec INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN play_errs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN device TEXT;
