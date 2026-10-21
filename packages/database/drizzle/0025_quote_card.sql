-- 0025 Kutipan (quote card): one image template in the bank, enabled for Mokultur.
--
-- Insert-only. Adds the bank template whose design and defaults come from
-- packages/template-engine/src/quote-card.ts and template-defaults.ts ("mokultur-quote-card"):
--   tmpl_mokultur_quote_card  mokultur-quote-card  Kutipan  (Mokultur: Mokultur Kutipan)
-- and enables it for ws_mokultur after its other templates. Other workspaces see it in the
-- template bank and enable it themselves (new workspaces get it by default). No existing row is
-- changed: re-running is a no-op (INSERT IGNORE on the primary keys). No schema change.
--
-- Run after a backup:
--   mysql mokusocial < packages/database/drizzle/0025_quote_card.sql
--
-- Rollback (outputs created with it must be deleted or moved to another template first):
--   DELETE FROM workspace_templates WHERE template_id = 'tmpl_mokultur_quote_card';
--   DELETE FROM templates WHERE id = 'tmpl_mokultur_quote_card';

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_mokultur_quote_card', 'Kutipan', 'mokultur-quote-card', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);

-- Mokultur: enabled, after its other templates, under its own name.
INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) + 1 FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = 'ws_mokultur'), 'Mokultur Kutipan'
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` = 'tmpl_mokultur_quote_card';
