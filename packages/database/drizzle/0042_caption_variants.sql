-- 0042 Caption yang bisa diarahkan.
--
-- caption_generations: one "Buat 3 pilihan" run. The web app stores the person's inputs and
--   queues the worker's caption.generate job; the worker writes its stage (facts, writing,
--   checking) and the three options; the editor polls the row. Only the option a person picks
--   becomes a captions row, so the version list is not flooded; the others stay here.
-- caption_style_defaults: one row per workspace, the caption panel's remembered tones, length
--   and notes ("Ingat gaya ini"). Separate from caption_profiles, which stay as they are.
--
-- Additive (two new tables). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE caption_generations; DROP TABLE caption_style_defaults;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `caption_generations` (
  `id` varchar(128) NOT NULL,
  `content_id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `job_id` varchar(128) NULL,
  `status` varchar(32) NOT NULL DEFAULT 'queued',
  `stage` varchar(32) NULL,
  `input` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`input`)),
  `variants` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (`variants` IS NULL OR json_valid(`variants`)),
  `report` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (`report` IS NULL OR json_valid(`report`)),
  `error` text NULL,
  `chosen_index` int NULL,
  `chosen_caption_id` varchar(128) NULL,
  `created_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `caption_generations_content_idx` (`content_id`, `created_at`),
  CONSTRAINT `caption_generations_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `caption_style_defaults` (
  `workspace_id` varchar(128) NOT NULL,
  `style` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`style`)),
  `updated_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`workspace_id`),
  CONSTRAINT `caption_style_defaults_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
