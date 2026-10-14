-- 0019 Reels Quote, Compare and Facts: three reels templates in the bank, enabled for Mokultur.
--
-- Insert-only. Adds the bank templates (neutral names) on the overlay pattern
-- (packages/template-engine/src/reels-designs.ts supplies their full design defaults):
--   tmpl_reels_quote    reels-quote    Reels Quote     (Mokultur: Mokultur Reels · Kutipan Karakter)
--   tmpl_reels_compare  reels-compare  Reels Compare   (Mokultur: Mokultur Reels · Perbandingan)
--   tmpl_reels_facts    reels-facts    Reels Facts     (Mokultur: Mokultur Reels · Fakta Menarik)
-- and enables them for ws_mokultur under the Mokultur display names. Other workspaces see them in
-- the template bank and enable them themselves. No existing row is changed: re-running is a no-op
-- (INSERT IGNORE on the primary keys). No schema change: Compare's media B is an ordinary media asset
-- and the `media.import` job uses the existing jobs table.
--
-- Run with the web app and worker stopped, after a backup (scripts/deploy-0019-reels-quote-compare-facts.sh):
--   mysql mokusocial < packages/database/drizzle/0019_reels_quote_compare_facts.sql
--
-- Rollback (no output can use the templates before this code, so nothing else refers to them;
-- outputs created with them afterwards must be deleted or moved to another template first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_reels_quote','tmpl_reels_compare','tmpl_reels_facts');
--   DELETE FROM templates WHERE id IN ('tmpl_reels_quote','tmpl_reels_compare','tmpl_reels_facts');

-- The display names contain "·": read this file as UTF-8 whatever the client default.
SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_reels_quote', 'Reels Quote', 'reels-quote', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'reels-quote'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_reels_compare', 'Reels Compare', 'reels-compare', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'reels-compare'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_reels_facts', 'Reels Facts', 'reels-facts', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'reels-facts'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE);

-- Mokultur: enabled, after its other templates, under its own names.
INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, `t`.`default_config`, TRUE, 0, CASE `t`.`id`
    WHEN 'tmpl_reels_quote' THEN 'Mokultur Reels · Kutipan Karakter'
    WHEN 'tmpl_reels_compare' THEN 'Mokultur Reels · Perbandingan'
    WHEN 'tmpl_reels_facts' THEN 'Mokultur Reels · Fakta Menarik'
  END
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` IN ('tmpl_reels_quote', 'tmpl_reels_compare', 'tmpl_reels_facts');
