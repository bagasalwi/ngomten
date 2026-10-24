-- 0030 Draft sumber groups: the same story from several sites shows once.
--
-- Additive. source_monitor_items.duplicate_of points at the first Draft sumber item of the same story
-- (packages/content-engine/src/source-drafts-group.ts); the worker sets it and dismisses drafts older
-- than three days on every source poll. Re-running is a no-op.
--
-- Rollback: ALTER TABLE source_monitor_items DROP INDEX source_monitor_items_duplicate_idx, DROP COLUMN duplicate_of;

ALTER TABLE `source_monitor_items`
  ADD COLUMN IF NOT EXISTS `duplicate_of` varchar(128) NULL AFTER `summary`,
  ADD INDEX IF NOT EXISTS `source_monitor_items_duplicate_idx` (`duplicate_of`);
