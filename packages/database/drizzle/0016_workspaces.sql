-- 0016 Workspaces: every media (Mokultur now, Seputarotaku later) is a workspace.
--
-- What it does
--   * new tables workspaces, workspace_members (role 'admin' | 'creator') and workspace_templates
--     (per-workspace template defaults; templates stays the global catalogue / bank);
--   * workspace_id on contents, brand_kits, caption_profiles, source_monitors, social_accounts
--     (NOT NULL) and on jobs (NULL for system jobs such as source-monitor.poll; it lets the
--     dashboard and jobs page list one workspace's jobs without parsing JSON payloads);
--   * per-workspace uniques: contents (workspace_id, source_key), caption_profiles (workspace_id, slug);
--   * backfill: workspace ws_mokultur "Mokultur" (slug mokultur) owns every existing row, every
--     user becomes a member (users.role 'admin' -> admin, everyone else -> creator), and each
--     template's current templates.default_config is copied to workspace_templates, all enabled.
--
-- Run ONCE, on a backed-up database, with the web app and worker stopped:
--   mysqldump --single-transaction --routines --triggers mokusocial | gzip > backups/mokusocial-before-0016-$(date +%Y%m%d-%H%M%S).sql.gz
--   mysql mokusocial < packages/database/drizzle/0016_workspaces.sql
-- MariaDB commits each ALTER TABLE implicitly, so a failure part-way needs the rollback below
-- (or the backup). The guard at the top makes a second run stop before changing anything.
--
-- Rollback (restores the 0015 schema; workspace data is lost; contents and caption_profiles
-- must not hold duplicate source_key / slug values across workspaces before running it):
--   ALTER TABLE contents DROP FOREIGN KEY contents_workspace_id_workspaces_id_fk;
--   ALTER TABLE contents DROP INDEX contents_workspace_source_key_unique, DROP INDEX contents_workspace_created_idx,
--     ADD CONSTRAINT contents_source_key_unique UNIQUE (source_key), DROP COLUMN workspace_id;
--   ALTER TABLE caption_profiles DROP FOREIGN KEY caption_profiles_workspace_id_workspaces_id_fk;
--   ALTER TABLE caption_profiles DROP INDEX caption_profiles_workspace_slug_unique,
--     ADD CONSTRAINT caption_profiles_slug_unique UNIQUE (slug), DROP COLUMN workspace_id;
--   ALTER TABLE brand_kits DROP FOREIGN KEY brand_kits_workspace_id_workspaces_id_fk;
--   ALTER TABLE brand_kits DROP INDEX brand_kits_workspace_default_idx, DROP COLUMN workspace_id;
--   ALTER TABLE source_monitors DROP FOREIGN KEY source_monitors_workspace_id_workspaces_id_fk;
--   ALTER TABLE source_monitors DROP INDEX source_monitors_workspace_idx, DROP COLUMN workspace_id;
--   ALTER TABLE social_accounts DROP FOREIGN KEY social_accounts_workspace_id_workspaces_id_fk;
--   ALTER TABLE social_accounts DROP INDEX social_accounts_workspace_idx, DROP COLUMN workspace_id;
--   ALTER TABLE jobs DROP INDEX jobs_workspace_created_idx, DROP COLUMN workspace_id;
--   DROP TABLE workspace_templates;
--   DROP TABLE workspace_members;
--   DROP TABLE workspaces;
-- Template defaults saved in a workspace after 0016 live in workspace_templates; before dropping
-- it, copy Mokultur's back if they should survive:
--   UPDATE templates t JOIN workspace_templates wt ON wt.template_id = t.id AND wt.workspace_id = 'ws_mokultur'
--     SET t.default_config = wt.default_config;

-- Guard: stop before any change when 0016 was already applied (a duplicate table name fails).
CREATE TABLE `workspaces` (
  `id` varchar(128) NOT NULL,
  `name` varchar(255) NOT NULL,
  `slug` varchar(128) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `workspaces_slug_unique` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `workspace_members` (
  `workspace_id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `role` varchar(32) NOT NULL DEFAULT 'creator',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`workspace_id`, `user_id`),
  KEY `workspace_members_user_idx` (`user_id`),
  CONSTRAINT `workspace_members_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE,
  CONSTRAINT `workspace_members_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `workspace_templates` (
  `workspace_id` varchar(128) NOT NULL,
  `template_id` varchar(128) NOT NULL,
  `default_config` json NOT NULL,
  `is_enabled` boolean NOT NULL DEFAULT true,
  `sort` int NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`workspace_id`, `template_id`),
  KEY `workspace_templates_template_idx` (`template_id`),
  CONSTRAINT `workspace_templates_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE,
  CONSTRAINT `workspace_templates_template_id_templates_id_fk` FOREIGN KEY (`template_id`) REFERENCES `templates` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `workspaces` (`id`, `name`, `slug`) VALUES ('ws_mokultur', 'Mokultur', 'mokultur');

INSERT INTO `workspace_members` (`workspace_id`, `user_id`, `role`)
SELECT 'ws_mokultur', `id`, IF(`role` = 'admin', 'admin', 'creator') FROM `users`;

-- The defaults Mokultur uses today, verbatim (resolveTemplateConfig layers code defaults underneath).
INSERT INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`)
SELECT 'ws_mokultur', `id`, `default_config`, true, 0 FROM `templates`;

-- contents: workspace + per-workspace source key (the same URL may be imported by two media).
ALTER TABLE `contents` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `contents` SET `workspace_id` = 'ws_mokultur' WHERE `workspace_id` IS NULL;
ALTER TABLE `contents`
  MODIFY COLUMN `workspace_id` varchar(128) NOT NULL,
  DROP INDEX `contents_source_key_unique`,
  ADD CONSTRAINT `contents_workspace_source_key_unique` UNIQUE (`workspace_id`, `source_key`),
  ADD KEY `contents_workspace_created_idx` (`workspace_id`, `created_at`, `id`),
  ADD CONSTRAINT `contents_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`);

-- caption_profiles: slug unique per workspace.
ALTER TABLE `caption_profiles` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `caption_profiles` SET `workspace_id` = 'ws_mokultur' WHERE `workspace_id` IS NULL;
ALTER TABLE `caption_profiles`
  MODIFY COLUMN `workspace_id` varchar(128) NOT NULL,
  DROP INDEX `caption_profiles_slug_unique`,
  ADD CONSTRAINT `caption_profiles_workspace_slug_unique` UNIQUE (`workspace_id`, `slug`),
  ADD CONSTRAINT `caption_profiles_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`);

-- brand_kits: one default kit per workspace (enforced in code).
ALTER TABLE `brand_kits` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `brand_kits` SET `workspace_id` = 'ws_mokultur' WHERE `workspace_id` IS NULL;
ALTER TABLE `brand_kits`
  MODIFY COLUMN `workspace_id` varchar(128) NOT NULL,
  ADD KEY `brand_kits_workspace_default_idx` (`workspace_id`, `is_default`),
  ADD CONSTRAINT `brand_kits_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`);

-- source_monitors: content created by a monitor lands in the monitor's workspace.
ALTER TABLE `source_monitors` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `source_monitors` SET `workspace_id` = 'ws_mokultur' WHERE `workspace_id` IS NULL;
ALTER TABLE `source_monitors`
  MODIFY COLUMN `workspace_id` varchar(128) NOT NULL,
  ADD KEY `source_monitors_workspace_idx` (`workspace_id`, `created_at`),
  ADD CONSTRAINT `source_monitors_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`);

-- social_accounts: publishing accounts belong to one media.
ALTER TABLE `social_accounts` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `social_accounts` SET `workspace_id` = 'ws_mokultur' WHERE `workspace_id` IS NULL;
ALTER TABLE `social_accounts`
  MODIFY COLUMN `workspace_id` varchar(128) NOT NULL,
  ADD KEY `social_accounts_workspace_idx` (`workspace_id`),
  ADD CONSTRAINT `social_accounts_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`);

-- jobs: nullable; the source monitor poll is a system job that belongs to no workspace.
ALTER TABLE `jobs` ADD COLUMN `workspace_id` varchar(128) NULL AFTER `id`;
UPDATE `jobs` SET `workspace_id` = 'ws_mokultur' WHERE `type` <> 'source-monitor.poll';
ALTER TABLE `jobs` ADD KEY `jobs_workspace_created_idx` (`workspace_id`, `created_at`);
