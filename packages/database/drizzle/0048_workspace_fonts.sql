-- 0048 Font sendiri: a workspace uploads its own font files (WOFF2, WOFF, TTF, OTF) and picks
-- them wherever a design offers a font. The file is kept in storage at
-- fonts/<workspace id>/<digest>.<ext>; the row's id is the font id designs store
-- ("wsf-<workspace id>-<digest16>-<ext>"), so documents load the file without a lookup.
--
-- Additive (one new table). Safe with the app running.
-- Rollback: DROP TABLE workspace_fonts;   (designs that used such a font fall back to Inter)

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `workspace_fonts` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `name` varchar(80) NOT NULL,
  `storage_key` text NOT NULL,
  `format` varchar(8) NOT NULL,
  `size_bytes` int NOT NULL DEFAULT 0,
  `created_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `workspace_fonts_workspace_idx` (`workspace_id`, `name`),
  CONSTRAINT `workspace_fonts_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
