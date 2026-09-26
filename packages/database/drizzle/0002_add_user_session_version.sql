ALTER TABLE users
  ADD COLUMN session_version int NOT NULL DEFAULT 1 AFTER role;
