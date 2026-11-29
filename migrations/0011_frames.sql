-- 영상이 화면에서 뚝뚝 끊기는지: 학생 기기가 보여 준 장면(frames)과 놓친 장면(dropped) 수
-- 인터넷 끊김(stalls)과 달리, 컴퓨터나 휴대폰이 영상을 그리기 버거우면 놓친 장면이 늘어요
ALTER TABLE progress ADD COLUMN frames INTEGER NOT NULL DEFAULT 0;
ALTER TABLE progress ADD COLUMN dropped INTEGER NOT NULL DEFAULT 0;
