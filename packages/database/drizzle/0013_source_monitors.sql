-- Additive: automatic source monitoring (YouTube channels, RSS/Atom feeds, X and TikTok accounts).
-- Safe to run more than once. Not applied automatically.
CREATE TABLE IF NOT EXISTS `source_monitors` (
  `id` varchar(128) NOT NULL,
  `label` varchar(255) NOT NULL,
  `kind` varchar(32) NOT NULL,
  `target` varchar(1024) NOT NULL,
  `is_active` boolean NOT NULL DEFAULT true,
  `interval_minutes` int NOT NULL DEFAULT 60,
  `options` json NOT NULL,
  `next_check_at` timestamp NULL DEFAULT NULL,
  `last_checked_at` timestamp NULL DEFAULT NULL,
  `last_seen_at` timestamp NULL DEFAULT NULL,
  `last_error` text DEFAULT NULL,
  `initialized_at` timestamp NULL DEFAULT NULL,
  `created_by` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `source_monitors_active_next_idx` (`is_active`, `next_check_at`)
);

CREATE TABLE IF NOT EXISTS `source_monitor_items` (
  `id` varchar(128) NOT NULL,
  `monitor_id` varchar(128) NOT NULL,
  `item_key` varchar(255) NOT NULL,
  `url` text DEFAULT NULL,
  `title` varchar(512) DEFAULT NULL,
  `published_at` timestamp NULL DEFAULT NULL,
  `status` varchar(32) NOT NULL,
  `content_id` varchar(128) DEFAULT NULL,
  `error` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `source_monitor_items_monitor_key_idx` (`monitor_id`, `item_key`),
  KEY `source_monitor_items_monitor_status_idx` (`monitor_id`, `status`),
  CONSTRAINT `source_monitor_items_monitor_id_source_monitors_id_fk` FOREIGN KEY (`monitor_id`) REFERENCES `source_monitors` (`id`) ON DELETE CASCADE,
  CONSTRAINT `source_monitor_items_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE SET NULL
);
