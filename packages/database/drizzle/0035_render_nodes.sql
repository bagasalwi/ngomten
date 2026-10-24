-- 0035 Render nodes: computers that encode videos for the server (the Mokusocial render app on
-- Windows or Linux). The server still prepares every render (overlays, subtitles, cover); only the
-- ffmpeg encode is offered to an online node, with the very same command, and taken back when no
-- node claims it in time or a node stops reporting.
--
-- Additive (two new tables). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE encode_tasks; DROP TABLE render_nodes;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `render_nodes` (
  `id` varchar(128) NOT NULL,
  `name` varchar(120) NOT NULL,
  `created_by` varchar(128) NULL,
  `token_hash` varchar(128) NOT NULL,
  `platform` varchar(64) NULL,
  `version` varchar(64) NULL,
  `cores` int NULL,
  `ffmpeg` varchar(255) NULL,
  `paused` boolean NOT NULL DEFAULT false,
  `last_seen_at` timestamp NULL,
  `tasks_done` int NOT NULL DEFAULT 0,
  `revoked_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `render_nodes_token_idx` (`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `encode_tasks` (
  `id` varchar(128) NOT NULL,
  `render_id` varchar(128) NOT NULL,
  `output_id` varchar(128) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'queued',
  `node_id` varchar(128) NULL,
  `spec` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`spec`)),
  `server_paths` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`server_paths`)),
  `progress` int NOT NULL DEFAULT 0,
  `error` text NULL,
  `lease_expires_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `claimed_at` timestamp NULL,
  `completed_at` timestamp NULL,
  PRIMARY KEY (`id`),
  KEY `encode_tasks_status_idx` (`status`, `created_at`),
  KEY `encode_tasks_node_idx` (`node_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
