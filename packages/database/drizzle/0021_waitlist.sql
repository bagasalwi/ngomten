-- 0021 Waitlist: emails left on the public landing page ("Want to try it?").
--
-- Additive only: one new table, no existing table or row is touched. Re-running is a no-op
-- (CREATE TABLE IF NOT EXISTS). Safe with the app running; take a backup first anyway:
--   mysqldump --single-transaction --routines --triggers mokusocial | gzip > backups/mokusocial-before-0021-$(date +%Y%m%d-%H%M%S).sql.gz
--   mysql mokusocial < packages/database/drizzle/0021_waitlist.sql
--
-- Rollback (the collected emails are lost):
--   DROP TABLE waitlist_signups;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS waitlist_signups (
  id varchar(128) NOT NULL,
  email varchar(320) NOT NULL,
  source varchar(64) NOT NULL DEFAULT 'landing',
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY waitlist_signups_email_unique (email),
  KEY waitlist_signups_created_idx (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
