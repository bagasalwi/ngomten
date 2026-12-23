-- 0053 Arsip: finished contents leave the Konten list without being deleted.
--
-- * contents.archived_at / archived_by: when and by whom ("system" = Setelah tayang did it by
--   itself). NULL = in the list. Taking a content out of Arsip clears both.
--
-- Additive (two nullable columns, one index). Safe with the app running.
-- Rollback: ALTER TABLE contents DROP INDEX contents_workspace_archived_idx,
--           DROP COLUMN archived_by, DROP COLUMN archived_at;

SET NAMES utf8mb4;

ALTER TABLE `contents`
  ADD COLUMN IF NOT EXISTS `archived_at` timestamp NULL DEFAULT NULL AFTER `media_purge`,
  ADD COLUMN IF NOT EXISTS `archived_by` varchar(128) NULL DEFAULT NULL AFTER `archived_at`;

CREATE INDEX IF NOT EXISTS `contents_workspace_archived_idx` ON `contents` (`workspace_id`, `archived_at`);
