-- 0020 Ranking List: one image template in the bank, enabled for Mokultur.
--
-- Insert-only. Adds the bank template (neutral name) whose design and defaults come from
-- packages/template-engine/src/ranking-list.ts and template-defaults.ts ("ranking-list-images"):
--   tmpl_ranking_list_images  ranking-list-images  Ranking List  (Mokultur: Mokultur Ranking)
-- and enables it for ws_mokultur under the Mokultur display name. Other workspaces see it in the
-- template bank and enable it themselves. No existing row is changed: re-running is a no-op
-- (INSERT IGNORE on the primary keys). No schema change: the rows live in the cover slide's
-- content, the format and look in the page style, and title logos are ordinary branding uploads.
--
-- Run with the web app and worker stopped, after a backup (scripts/deploy-0020-ranking-list.sh):
--   mysql mokusocial < packages/database/drizzle/0020_ranking_list.sql
--
-- Rollback (no output can use the template before this code, so nothing else refers to it;
-- outputs created with it afterwards must be deleted or moved to another template first):
--   DELETE FROM workspace_templates WHERE template_id = 'tmpl_ranking_list_images';
--   DELETE FROM templates WHERE id = 'tmpl_ranking_list_images';

-- Read this file as UTF-8 whatever the client default.
SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_ranking_list_images', 'Ranking List', 'ranking-list-images', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);

-- Mokultur: enabled, after its other templates, under its own name.
INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, `t`.`default_config`, TRUE, 0, 'Mokultur Ranking'
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` = 'tmpl_ranking_list_images';
