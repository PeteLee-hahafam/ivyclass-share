-- 제작 엔진이 일하다 멈춰서 작업을 다시 줄 세운 횟수예요. 같은 작업이 세 번 멈추면 끝없이 다시 하지 않고 실패로 바꿔요
ALTER TABLE tasks ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lectures ADD COLUMN engine_tries INTEGER NOT NULL DEFAULT 0;
