-- One acknowledged write sequence per student's browser instance.
CREATE TABLE IF NOT EXISTS voca_study_clocks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client TEXT NOT NULL,
  seq INTEGER NOT NULL,
  stamp TEXT NOT NULL,
  PRIMARY KEY (user_id, client)
);
