-- 0037 Rilis minggu ini: every week, for each workspace that turned it on, the worker reads the
-- anime airing that week from AniList's public API and makes ONE draft carousel content
-- ("Tayang minggu ini · <tanggal>"). Nothing is published.
--
-- weekly_release_settings: one row per workspace (on/off, template, how many anime, weekday and
--   time in WIB as JSON options; next_run_at = the next scheduled run).
-- weekly_release_runs: one row per workspace, kind and week (week_key = Monday in WIB), so the
--   week's draft is made once, failures are retried and a deleted draft is not remade.
--
-- Additive (two new tables). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE weekly_release_runs; DROP TABLE weekly_release_settings;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `weekly_release_settings` (
  `workspace_id` varchar(128) NOT NULL,
  `enabled` boolean NOT NULL DEFAULT false,
  `options` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`options`)),
  `next_run_at` timestamp NULL DEFAULT NULL,
  `updated_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`workspace_id`),
  KEY `weekly_release_settings_due_idx` (`enabled`, `next_run_at`),
  CONSTRAINT `weekly_release_settings_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `weekly_release_runs` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `kind` varchar(32) NOT NULL DEFAULT 'anime',
  `week_key` varchar(16) NOT NULL,
  `status` varchar(32) NOT NULL,
  `started_by` varchar(16) NOT NULL DEFAULT 'schedule',
  `attempts` int NOT NULL DEFAULT 0,
  `content_id` varchar(128) NULL,
  `item_count` int NOT NULL DEFAULT 0,
  `error` text NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `weekly_release_runs_week_idx` (`workspace_id`, `kind`, `week_key`),
  KEY `weekly_release_runs_workspace_idx` (`workspace_id`, `created_at`),
  CONSTRAINT `weekly_release_runs_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE,
  CONSTRAINT `weekly_release_runs_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
