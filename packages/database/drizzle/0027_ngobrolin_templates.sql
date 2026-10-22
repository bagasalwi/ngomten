-- 0027 Ngobrolin Kultur templates: six 3:4 designs in the bank, enabled for Ngobrolin Kultur.
--
-- Insert-only. The designs come from packages/template-engine/src/ngobrolin.ts (the "Redesign
-- Ngobrolin Kultur" canvas): Kabar kultur, Kutipan, Hot take, Peringkat, Versus and a 5-slide
-- Carousel, all 1080 × 1440 (3:4). Their layout, palette and logo live in the page style
-- (template-defaults.ts: nkLayout, nkPalette, nkLogo). Enabled for ws_ngobrolin_kultur_p2z0, after
-- its other templates; other workspaces can add them from the bank. Re-running is a no-op.
--
-- Rollback (outputs made with them must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel');
--   DELETE FROM templates WHERE id IN ('tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel');

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_nk_kabar', 'Ngobrolin · Kabar kultur', 'ngobrolin-kabar', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_kutipan', 'Ngobrolin · Kutipan', 'ngobrolin-kutipan', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_hottake', 'Ngobrolin · Hot take', 'ngobrolin-hottake', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_peringkat', 'Ngobrolin · Peringkat', 'ngobrolin-peringkat', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_versus', 'Ngobrolin · Versus', 'ngobrolin-versus', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_carousel', 'Ngobrolin · Carousel', 'ngobrolin-carousel', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'carousel', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'quote', 'closing')), TRUE);

INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = `w`.`id`) + FIELD(`t`.`id`, 'tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel'), `t`.`name`
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_ngobrolin_kultur_p2z0'
WHERE `t`.`id` IN ('tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel');
