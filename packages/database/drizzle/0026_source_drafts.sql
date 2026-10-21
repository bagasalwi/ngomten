-- 0026 Draft sumber: feed items wait for a person before they become content.
--
-- Additive. source_monitor_items gets `summary` (the feed's summary, kept for items listed in
-- Draft sumber so they can become content later). New statuses live in the existing varchar:
-- 'inbox' (waiting in Draft sumber) and 'dismissed' (set aside there). Sources that should keep
-- making content right away carry options.autoContent = true; the rest list their items.
--
-- Rollback: ALTER TABLE source_monitor_items DROP COLUMN summary;
--   (and UPDATE source_monitor_items SET status = 'seen' WHERE status IN ('inbox', 'dismissed');)

ALTER TABLE `source_monitor_items` ADD COLUMN IF NOT EXISTS `summary` text NULL AFTER `published_at`;
