-- 아이비 보카마스터: 단어장과 문장장 공부 (체험판 화면을 그대로 쓰고, 저장만 강의실 데이터베이스로 옮겼어요)
-- voca_docs: 문서 하나가 한 줄이에요 (data 는 JSON)
--   c<반>/lab          반 설정 (하루 새 단어와 문장 수, 공부 방식, 켜 둔 단어장과 문장장 차례)
--   u<학생>            학생 한 명 (단어와 문장마다 기억 상태, 연속 공부일, 하던 공부). 반을 옮겨도 그대로예요
--   sets/<id>          선생님이 직접 넣은 단어장, 해석을 만든 예문 세트 (모든 반이 같이 써요)
--   c<반>/tests/<id>   단어 시험과 학생들이 푼 기록 (학생은 자기 기록만 고쳐요)
--   fix/main           자료 고침 (제목 바꾸기 규칙, 단어와 문장 고침)
-- updated_at 은 밀리초, src 는 고친 화면(기기)의 이름이에요. 화면은 자기가 고친 문서를 다시 받지 않아요
-- 클래스카드에서 옮긴 자료(세트 목록과 카드 묶음)는 보관함 R2 voca/cc/ 에 있어요
CREATE TABLE IF NOT EXISTS voca_docs (
  path       TEXT PRIMARY KEY,
  cid        INTEGER,
  uid        INTEGER,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by INTEGER,
  src        TEXT
);
CREATE INDEX IF NOT EXISTS idx_voca_docs_cid ON voca_docs (cid, updated_at);
CREATE INDEX IF NOT EXISTS idx_voca_docs_upd ON voca_docs (updated_at);
