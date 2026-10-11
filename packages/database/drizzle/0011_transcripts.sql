-- Additive: timed text for auto subtitles and music lyrics (see packages/shared/src/timed-text.ts).
CREATE TABLE IF NOT EXISTS `transcripts` (
  `id` varchar(128) NOT NULL,
  `content_id` varchar(128) NOT NULL,
  `asset_id` varchar(128) DEFAULT NULL,
  `kind` varchar(32) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'pending',
  `language` varchar(16) DEFAULT NULL,
  `provider` varchar(64) DEFAULT NULL,
  `model` varchar(128) DEFAULT NULL,
  `lines` json DEFAULT NULL,
  `details` json DEFAULT NULL,
  `error` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `transcripts_content_kind_idx` (`content_id`, `kind`),
  CONSTRAINT `transcripts_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE CASCADE
);
