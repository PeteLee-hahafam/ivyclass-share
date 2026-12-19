-- A first answer changes the review card once, even when two screens continue the same quiz.
CREATE TABLE IF NOT EXISTS voca_quiz_answers (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id TEXT NOT NULL,
  item_no INTEGER NOT NULL,
  track TEXT NOT NULL,
  card_key TEXT NOT NULL,
  correct INTEGER NOT NULL,
  stamp TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quiz_id, item_no)
);
