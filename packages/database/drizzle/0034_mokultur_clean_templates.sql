-- 0034 Kutipan + Gambar and Judul Foto: two image templates in the bank, enabled for Mokultur.
--
-- Insert-only. The designs come from packages/template-engine/src/clean.ts (after two posts Bagas
-- sent, 24 Oct 2026): Kutipan + Gambar (white page, a quote with bold phrases, one or two framed
-- pictures) and Judul Foto (a photo over the top, black below, a lead line and a very large
-- headline), both 1080 × 1350 (4:5), single image or carousel. Their layout lives in the page style
-- (template-defaults.ts: cleanLayout, logoVariant). Enabled for ws_mokultur after its other
-- templates; other workspaces can add them from the bank. Re-running is a no-op.
--
-- Rollback (outputs made with them must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_judul_foto');
--   DELETE FROM templates WHERE id IN ('tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_judul_foto');

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_mokultur_kutipan_gambar', 'Kutipan + Gambar', 'mokultur-kutipan-gambar', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'quote', 'closing')), TRUE),
  ('tmpl_mokultur_judul_foto', 'Judul Foto', 'mokultur-judul-foto', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'quote', 'closing')), TRUE);

INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = `w`.`id`) + FIELD(`t`.`id`, 'tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_judul_foto'), `t`.`name`
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` IN ('tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_judul_foto');
