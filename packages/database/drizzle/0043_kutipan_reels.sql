-- 0043 Kutipan + Gambar as a reel: one video template in the bank, enabled for Mokultur.
--
-- Insert-only. The design comes from packages/template-engine/src/clean-reels.ts (Bagas, 2 Nov 2026:
-- "Kutipan + Gambar usable untuk reels juga, tapi kalo reels cuma 1 page"): the Kutipan page at
-- 9:16, the quote above the framed video, the caption and credit below. Rendered by
-- apps/video-renderer/src/clean-reel.ts. Enabled for ws_mokultur after its other templates, under
-- the same name as the image template; other workspaces can add it from the bank. Re-running is a no-op.
--
-- Rollback (outputs made with it must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id = 'tmpl_mokultur_kutipan_reels';
--   DELETE FROM templates WHERE id = 'tmpl_mokultur_kutipan_reels';

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_mokultur_kutipan_reels', 'Kutipan + Gambar (Reels)', 'mokultur-kutipan-reels', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'mokultur-kutipan-reels', 'variantId', 'classic'),
    JSON_OBJECT(), TRUE);

INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = `w`.`id`) + 1, 'Kutipan + Gambar'
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` = 'tmpl_mokultur_kutipan_reels';
