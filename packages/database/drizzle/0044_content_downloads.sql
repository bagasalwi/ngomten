-- 0044 Unduhan: who took a render out of Mokusocial, when, and which render it was.
--
-- One row per download of an output's render: "Download MP4" / "Unduh cover" in the editor, the
-- Konten list's Download (one file or a ZIP), the bulk ZIP, Simpan / Bagikan (channel share) and
-- POST /api/content/<id>/downloads (channel api, e.g. an agent that fetched the file itself).
-- render_id is the output's active render at that moment: when the output is edited or rendered
-- again afterwards, the editor warns "Versi yang diunduh sudah berbeda". note is free text the
-- person or agent adds ("diposting manual ke IG akun X"). token_id names the API token for a
-- download made with one (0046); user_id is then the token's owner.
--
-- Additive (one new table). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE content_downloads;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `content_downloads` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `content_id` varchar(128) NOT NULL,
  `output_id` varchar(128) NULL,
  `render_id` varchar(128) NULL,
  `user_id` varchar(128) NULL,
  `token_id` varchar(128) NULL,
  `channel` varchar(16) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `note` varchar(1000) NULL,
  `downloaded_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `content_downloads_content_idx` (`content_id`, `downloaded_at`),
  KEY `content_downloads_workspace_idx` (`workspace_id`, `downloaded_at`),
  CONSTRAINT `content_downloads_content_id_contents_id_fk` FOREIGN KEY (`content_id`) REFERENCES `contents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
