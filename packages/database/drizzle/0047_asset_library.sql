-- 0047 Pustaka aset: full control of a workspace's files.
--
--   workspace_assets      files kept for reuse (logos, stickers, b-roll), not tied to a content.
--                         Picking one in an editor copies it into that content's images.
--   asset_trash           Hapus on the Aset page moves a file's row here and keeps the file for
--                         30 days (Pulihkan puts back the same id); the worker purges older rows.
--   media_assets.size_bytes   the file's size, filled by the inventory scan, so the Aset page can
--                         sort by size. NULL until the first scan after this migration.
--
-- Additive (two new tables, one nullable column). Safe with the app running.
-- Rollback: DROP TABLE asset_trash; DROP TABLE workspace_assets;
--           ALTER TABLE media_assets DROP COLUMN size_bytes;

SET NAMES utf8mb4;

ALTER TABLE `media_assets` ADD COLUMN IF NOT EXISTS `size_bytes` bigint NULL AFTER `duration`;

CREATE TABLE IF NOT EXISTS `workspace_assets` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `type` varchar(64) NOT NULL,
  `mime_type` varchar(128) NOT NULL,
  `storage_key` text NOT NULL,
  `name` varchar(255) NOT NULL,
  `folder` varchar(120) NULL,
  `width` int NULL,
  `height` int NULL,
  `duration` float NULL,
  `size_bytes` bigint NOT NULL DEFAULT 0,
  `file_digest` varchar(64) NOT NULL,
  `created_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `workspace_assets_digest_idx` (`workspace_id`, `file_digest`),
  KEY `workspace_assets_workspace_idx` (`workspace_id`, `created_at`),
  CONSTRAINT `workspace_assets_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `asset_trash` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `content_id` varchar(128) NULL,
  `name` varchar(255) NOT NULL,
  `type` varchar(64) NOT NULL,
  `storage_key` text NOT NULL,
  `size_bytes` bigint NOT NULL DEFAULT 0,
  `payload` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`payload`)),
  `deleted_by` varchar(128) NULL,
  `deleted_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `asset_trash_workspace_idx` (`workspace_id`, `deleted_at`),
  CONSTRAINT `asset_trash_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
