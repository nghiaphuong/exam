-- {{PK}}, {{TEXT}}, {{TAIL}} are replaced per engine (MySQL / SQLite) in db.js
CREATE TABLE IF NOT EXISTS users (
  id {{PK}},
  email VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL DEFAULT '',
  pw VARCHAR(255) NOT NULL,
  is_admin INT NOT NULL DEFAULT 0,
  is_disabled INT NOT NULL DEFAULT 0,
  note {{TEXT}},
  created_at VARCHAR(19) NOT NULL,
  last_login VARCHAR(19),
  last_seen VARCHAR(19)
){{TAIL}};

CREATE TABLE IF NOT EXISTS attempts (
  id {{PK}},
  user_id INT NOT NULL,
  cert VARCHAR(20) NOT NULL,
  exam_id VARCHAR(60) NOT NULL,
  mode VARCHAR(10) NOT NULL,
  status VARCHAR(12) NOT NULL,
  started_at VARCHAR(19) NOT NULL,
  updated_at VARCHAR(19) NOT NULL,
  finished_at VARCHAR(19),
  time_limit_sec INT NOT NULL,
  elapsed_sec INT NOT NULL DEFAULT 0,
  score INT,
  points DOUBLE,
  max_points DOUBLE,
  passed INT,
  revealed INT NOT NULL DEFAULT 0,
  state {{TEXT}},
  result {{TEXT}}
){{TAIL}};

CREATE INDEX idx_attempts_user ON attempts (user_id, started_at);
CREATE INDEX idx_attempts_exam ON attempts (exam_id, status);

CREATE TABLE IF NOT EXISTS lab_attempts (
  id {{PK}},
  user_id INT NOT NULL,
  cert VARCHAR(20) NOT NULL,
  lab_id VARCHAR(60) NOT NULL,
  status VARCHAR(12) NOT NULL,
  started_at VARCHAR(19) NOT NULL,
  updated_at VARCHAR(19) NOT NULL,
  finished_at VARCHAR(19),
  time_limit_sec INT NOT NULL,
  elapsed_sec INT NOT NULL DEFAULT 0,
  passed_tasks INT,
  total_tasks INT,
  revealed INT NOT NULL DEFAULT 0,
  state {{TEXT}},
  result {{TEXT}}
){{TAIL}};

CREATE INDEX idx_labs_user ON lab_attempts (user_id, started_at);

CREATE TABLE IF NOT EXISTS reports (
  id {{PK}},
  user_id INT NOT NULL,
  exam_id VARCHAR(60) NOT NULL,
  question_id VARCHAR(60) NOT NULL,
  message {{TEXT}},
  status VARCHAR(12) NOT NULL DEFAULT 'open',
  admin_note {{TEXT}},
  created_at VARCHAR(19) NOT NULL
){{TAIL}};

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(64) NOT NULL PRIMARY KEY,
  v {{TEXT}}
){{TAIL}};

CREATE TABLE IF NOT EXISTS audit (
  id {{PK}},
  admin_id INT NOT NULL,
  action VARCHAR(60) NOT NULL,
  detail {{TEXT}},
  created_at VARCHAR(19) NOT NULL
){{TAIL}};
