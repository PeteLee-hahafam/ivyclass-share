-- 아이비매니저 단어 결과 내보내기의 행 버전 (12/19, #1118 GPT: 학생별 시험 기록이 바뀔 때마다 rev 를 1씩, 지웠다 다시 생겨도 이어서)
-- src_at: 그 기록을 읽은 시험 문서의 판(updated_at). 늦게 끝난 옛 요청이 새 기록을 덮지 못하게 (GPT #1213)
-- 시험 문서(voca_docs c<반>/tests/t-ivy-…)의 학생 기록을 내보낼 때 기록 모양(sig)이 바뀌었으면 rev 를 올리고 at 을 그때로 둬요
CREATE TABLE IF NOT EXISTS ivy_vocab_rows (
  path TEXT NOT NULL,
  uid INTEGER NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  sig TEXT NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  src_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (path, uid)
);
CREATE INDEX IF NOT EXISTS idx_ivy_vocab_rows_at ON ivy_vocab_rows (at);
