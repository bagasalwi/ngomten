-- 0024 Social publishing: Instagram (instagrapi) and TikTok (autotok) accounts per workspace, posts
-- and one publication row per target platform.
--
-- - social_accounts gets the encrypted secret (session, password, proxy), a status the UI shows
--   (active / needs_login / restricted / disconnected), and one account per platform per workspace.
-- - social_posts (new): what a member asked to publish (caption, media, schedule).
-- - publications become the post's targets: workspace, post, attempts, URL, options; content and
--   output are optional (uploaded media has none).
--
-- Both tables were empty when this was written (publishing was switched off). Additive apart from
-- the NOT NULL → NULL changes. Run with the app running:
--   mysql mokusocial < packages/database/drizzle/0024_social_publishing.sql
--
-- Rollback:
--   ALTER TABLE publications DROP FOREIGN KEY publications_post_id_fk, DROP INDEX publications_post_idx,
--     DROP INDEX publications_workspace_status_idx, DROP COLUMN workspace_id, DROP COLUMN post_id,
--     DROP COLUMN attempts, DROP COLUMN post_url, DROP COLUMN options;
--   DROP TABLE social_posts;
--   ALTER TABLE social_accounts DROP INDEX social_accounts_workspace_platform_unique, DROP COLUMN username,
--     DROP COLUMN status, DROP COLUMN status_message, DROP COLUMN secret_data, DROP COLUMN proxy_hint,
--     DROP COLUMN last_used_at, DROP COLUMN last_published_at;

SET NAMES utf8mb4;

ALTER TABLE social_accounts
  ADD COLUMN IF NOT EXISTS username varchar(255) NULL AFTER display_name,
  ADD COLUMN IF NOT EXISTS status varchar(32) NOT NULL DEFAULT 'active' AFTER is_active,
  ADD COLUMN IF NOT EXISTS status_message varchar(500) NULL AFTER status,
  ADD COLUMN IF NOT EXISTS secret_data mediumtext NULL AFTER credential_data,
  ADD COLUMN IF NOT EXISTS proxy_hint varchar(255) NULL AFTER secret_data,
  ADD COLUMN IF NOT EXISTS last_used_at timestamp NULL,
  ADD COLUMN IF NOT EXISTS last_published_at timestamp NULL,
  MODIFY credential_data text NULL;
CREATE UNIQUE INDEX IF NOT EXISTS social_accounts_workspace_platform_unique ON social_accounts (workspace_id, platform);

CREATE TABLE IF NOT EXISTS social_posts (
  id varchar(128) NOT NULL PRIMARY KEY,
  workspace_id varchar(128) NOT NULL,
  created_by varchar(128) NULL,
  caption text NOT NULL,
  media longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(media)),
  source_output_id varchar(128) NULL,
  scheduled_at timestamp NULL,
  status varchar(32) NOT NULL DEFAULT 'queued',
  created_at timestamp NOT NULL DEFAULT current_timestamp(),
  updated_at timestamp NOT NULL DEFAULT current_timestamp(),
  KEY social_posts_workspace_created_idx (workspace_id, created_at),
  CONSTRAINT social_posts_workspace_fk FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
  CONSTRAINT social_posts_output_fk FOREIGN KEY (source_output_id) REFERENCES content_outputs (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE publications
  ADD COLUMN IF NOT EXISTS workspace_id varchar(128) NULL AFTER id,
  ADD COLUMN IF NOT EXISTS post_id varchar(128) NULL AFTER workspace_id,
  ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN IF NOT EXISTS post_url varchar(500) NULL AFTER external_post_id,
  ADD COLUMN IF NOT EXISTS options longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (options IS NULL OR json_valid(options)) AFTER settings,
  MODIFY content_id varchar(128) NULL,
  MODIFY output_id varchar(128) NULL;
CREATE INDEX IF NOT EXISTS publications_post_idx ON publications (post_id);
CREATE INDEX IF NOT EXISTS publications_workspace_status_idx ON publications (workspace_id, status);
ALTER TABLE publications ADD CONSTRAINT publications_post_id_fk FOREIGN KEY IF NOT EXISTS (post_id) REFERENCES social_posts (id) ON DELETE CASCADE;
