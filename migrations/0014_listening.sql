-- 아이비 리스닝: 듣기 평가 (고등 모의고사 듣기, 중등 시도 듣기평가, 초등 듣기, 지문 듣기)
-- data: {v, qs:[{no, seg:[시작초, 끝초], ask, choices, ans, pts, script:[{sp, en, ko, t:[시작초, 끝초]}]}], pages, note}
--   ans 는 정답(1~5 번호, 또는 쓰는 답). 학생에게는 처음 낸 뒤에만 정답과 대본을 보여 줘요
-- status: draft(만드는 중, 학생에게 안 보여요) | ready(풀 수 있어요) | hidden(다 갖췄지만 선생님이 숨겼어요)
-- slug: 자료 파일 이름과 짝을 짓는 이름 (예: h1-2024-03, m2-2024-1, e3-01)
CREATE TABLE IF NOT EXISTS listen_tests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT UNIQUE,
  level       TEXT NOT NULL,
  grade       INTEGER,
  year        INTEGER,
  month       INTEGER,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  audio_key   TEXT,
  audio_bytes INTEGER,
  duration    REAL,
  paper_key   TEXT,
  data        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'draft',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listen_tests_lv ON listen_tests (level, grade, year, month);

-- 듣기 평가를 낸 반: 그 반 학생 앱 듣기 탭 맨 위에 나와요. closed_at 이 있으면 선생님 목록에서만 빠져요
CREATE TABLE IF NOT EXISTS listen_classes (
  test_id    INTEGER NOT NULL,
  class_id   INTEGER NOT NULL,
  due_at     INTEGER,
  created_at INTEGER NOT NULL,
  closed_at  INTEGER,
  PRIMARY KEY (test_id, class_id)
);
CREATE INDEX IF NOT EXISTS idx_listen_classes_class ON listen_classes (class_id);

-- 푼 기록: 낼 때마다 한 줄 (try_no 1 이 처음 낸 점수예요. 다시 풀기는 연습으로 쌓여요)
CREATE TABLE IF NOT EXISTS listen_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  test_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  try_no     INTEGER NOT NULL DEFAULT 1,
  answers    TEXT NOT NULL,
  results    TEXT NOT NULL,
  score      INTEGER NOT NULL,
  total      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listen_attempts ON listen_attempts (test_id, user_id);
CREATE INDEX IF NOT EXISTS idx_listen_attempts_user ON listen_attempts (user_id);

-- 받아쓰기: 학생이 대본 줄마다 쳐 본 것 {lines: {'문항-줄': {t, ok, n}}}
CREATE TABLE IF NOT EXISTS listen_dict (
  test_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  data       TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  total      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (test_id, user_id)
);

-- 따라읽기, 쉐도잉 녹음: 문항(지문 듣기는 0)마다, 방법마다 한 줄
-- lines: [{i 대본 줄, st: wait 확인 기다림 | ok 잘했어요 | redo 다시, score, heard, key 녹음 파일(확인하면 지워요), at}]
-- status: queued(확인 기다림) | ok(모든 줄 통과) | redo(다시 할 줄이 있어요)
CREATE TABLE IF NOT EXISTS listen_recs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  test_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  qno        INTEGER NOT NULL,
  mode       TEXT NOT NULL,
  lines      TEXT NOT NULL,
  status     TEXT NOT NULL,
  task_id    INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  checked_at INTEGER,
  UNIQUE (test_id, user_id, qno, mode)
);
CREATE INDEX IF NOT EXISTS idx_listen_recs_user ON listen_recs (user_id, test_id);
CREATE INDEX IF NOT EXISTS idx_listen_recs_status ON listen_recs (status);

-- 딴 짓 경고: 공부하는 화면(강의 보기, 듣기 평가, 단어 공부)에서 다른 앱이나 창으로 나갔다 오면 한 줄
-- area: lecture | listen | voca, ref: 그 단원 (강의 번호, 듣기 번호, 단어 공부 날짜와 단어장)
-- kind: warn(첫 경고) | reset(두 번째: 그 단원을 처음부터)
-- undo: 리셋하기 전 기록 (강의는 시청 기록을 지우지 않고 여기 옮겨 둬요. 선생님이 되돌리면 다시 합쳐요)
CREATE TABLE IF NOT EXISTS focus_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  area       TEXT NOT NULL,
  ref        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  away_sec   INTEGER NOT NULL DEFAULT 0,
  how        TEXT,
  device     TEXT,
  undo       TEXT,
  undone_at  INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_focus_user ON focus_events (user_id, area, ref);
CREATE INDEX IF NOT EXISTS idx_focus_created ON focus_events (created_at);

-- 딴 짓 두 번째 경고로 강의를 처음부터 다시 보게 된 때. 그 전에 열어 둔 화면이 보내는 예전 시청 구간은 받지 않아요
ALTER TABLE progress ADD COLUMN reset_at INTEGER;
