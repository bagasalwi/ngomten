-- 0029 Bedah: content_briefs keeps what was taken from a content's source article (the fetched
-- page, a web check and the AI's reading) apart from the caption: headline, summary, points,
-- facts, quotes, image candidates and web sources, as material to develop the content with.
--
-- Additive (a new table). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE content_briefs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `content_briefs` (
  `id` varchar(128) NOT NULL,
  `content_id` varchar(128) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'pending',
  `source_url` text NULL,
  `site_name` varchar(255) NULL,
  `data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (`data` IS NULL OR json_valid(`data`)),
  `error` text NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `content_briefs_content_idx` (`content_id`),
  CONSTRAINT `content_briefs_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
