CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE projects (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE memberships (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  role       TEXT NOT NULL CHECK (role IN ('manager', 'member')),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE boards (
  id         INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  UNIQUE (id, project_id)
);

CREATE TABLE columns (
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  status   TEXT NOT NULL
           CHECK (status IN ('todo', 'in_progress', 'blocked', 'in_review', 'done')),
  name     TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (board_id, status)
);

CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL,
  board_id    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'todo',
  assignee_id INTEGER,
  created_by  INTEGER NOT NULL REFERENCES users(id),
  due_date    TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  FOREIGN KEY (board_id, project_id)    REFERENCES boards(id, project_id) ON DELETE CASCADE,
  FOREIGN KEY (board_id, status)        REFERENCES columns(board_id, status),
  FOREIGN KEY (project_id, assignee_id) REFERENCES memberships(project_id, user_id),
  CHECK (status IN ('todo', 'done') OR assignee_id IS NOT NULL)
);

CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id    INTEGER,
  actor_id   INTEGER NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_events_project ON events (project_id, id);
CREATE INDEX idx_tasks_project_status ON tasks (project_id, status);
CREATE INDEX idx_comments_task ON comments (task_id, id);
