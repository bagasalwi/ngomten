-- 0051 Hapus file / Buat ulang: a content's files removed from storage while its record stays
-- (link, caption, designs, pages), so it can be fetched and rendered again later.
--
-- * contents.media_purged_at / media_purged_by: when and by whom the files were removed (NULL =
--   the files are there). Cleared again by Buat ulang.
-- * contents.media_purge: what Buat ulang needs: the outputs that were rendered then (rendered
--   again afterwards) and the source files that cannot be fetched again (uploads without a link).
--
-- Additive (three nullable columns, one index). Safe with the app running.
-- Rollback: ALTER TABLE contents DROP INDEX contents_workspace_purged_idx,
--           DROP COLUMN media_purge, DROP COLUMN media_purged_by, DROP COLUMN media_purged_at;

SET NAMES utf8mb4;

ALTER TABLE `contents`
  ADD COLUMN IF NOT EXISTS `media_purged_at` timestamp NULL DEFAULT NULL AFTER `deleted_by`,
  ADD COLUMN IF NOT EXISTS `media_purged_by` varchar(128) NULL DEFAULT NULL AFTER `media_purged_at`,
  ADD COLUMN IF NOT EXISTS `media_purge` json NULL DEFAULT NULL AFTER `media_purged_by`;

CREATE INDEX IF NOT EXISTS `contents_workspace_purged_idx` ON `contents` (`workspace_id`, `media_purged_at`);
