-- 0045 Content pipeline state for agents and people: no stored placeholder titles, a manual name
-- lock, "final" (curated) marks, and Tempat sampah (soft delete).
--
-- - title becomes NULL-able: a link import has no title until the AI or a person gives one; the UI
--   shows a placeholder ("X Post 1234…") without storing it. Existing placeholder titles
--   ("X Post <id>", "TikTok Video <id>", …, "karya ini: …") take the first output's headline or NULL.
-- - title_locked: the person renamed the content (Ganti nama); otherwise the title follows the
--   headline of the content's first output.
-- - curated_at / curated_by: someone (a person or an agent's token owner) marked headline, category,
--   source and caption final ("Tandai final").
-- - deleted_at / deleted_by: in Tempat sampah; purged for good after 30 days.
--
-- Additive except the title change. Safe with the app running only together with the code that
-- reads these columns (deploy-batch.sh builds first, then migrates, then restarts).
-- Rollback:
--   UPDATE contents SET title = CONCAT('Konten ', id) WHERE title IS NULL;
--   ALTER TABLE contents MODIFY title varchar(512) NOT NULL, DROP COLUMN title_locked,
--     DROP COLUMN curated_at, DROP COLUMN curated_by, DROP COLUMN deleted_at, DROP COLUMN deleted_by,
--     DROP INDEX contents_workspace_deleted_idx;

SET NAMES utf8mb4;

ALTER TABLE `contents`
  MODIFY `title` varchar(512) NULL,
  ADD COLUMN `title_locked` tinyint(1) NOT NULL DEFAULT 0 AFTER `title`,
  ADD COLUMN `curated_at` timestamp NULL DEFAULT NULL AFTER `content_status`,
  ADD COLUMN `curated_by` varchar(128) NULL AFTER `curated_at`,
  ADD COLUMN `deleted_at` timestamp NULL DEFAULT NULL AFTER `curated_by`,
  ADD COLUMN `deleted_by` varchar(128) NULL AFTER `deleted_at`,
  ADD KEY `contents_workspace_deleted_idx` (`workspace_id`, `deleted_at`);

-- Placeholder titles from link imports and the old template caption are not names: they take the
-- first output's headline (without ** marks) when it has a real one, else NULL. Other titles stay
-- as they are and follow the headline from its next change on.
UPDATE `contents` `c` SET `c`.`title` = (
  SELECT CASE
    WHEN JSON_UNQUOTE(JSON_EXTRACT(`o`.`config`, '$.headline')) LIKE 'karya ini:%' THEN NULL
    ELSE NULLIF(LEFT(TRIM(REPLACE(REPLACE(REPLACE(JSON_UNQUOTE(JSON_EXTRACT(`o`.`config`, '$.headline')), '**', ''), '\r', ''), '\n', ' ')), 512), '')
  END
  FROM `content_outputs` `o` WHERE `o`.`content_id` = `c`.`id` ORDER BY `o`.`created_at` ASC, `o`.`id` ASC LIMIT 1
)
WHERE `c`.`title` REGEXP '^(X Post|YouTube Video|TikTok Video|Facebook Video) [A-Za-z0-9_-]+$'
   OR `c`.`title` LIKE 'karya ini:%';
