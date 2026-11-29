-- 선생님 계정 더하기: 원장님(처음 만든 계정)이 더한 선생님은 staff = 1 이에요.
-- 더한 선생님은 강의, 반, 학생, 과제를 같이 쓰고 설정(학원 정보, 판서 스타일, 엔진 연결, 선생님 계정)만 못 바꿔요
ALTER TABLE users ADD COLUMN staff INTEGER NOT NULL DEFAULT 0;
-- 강의를 만든 선생님 (예전 강의는 비어 있어요)
ALTER TABLE lectures ADD COLUMN created_by INTEGER;
