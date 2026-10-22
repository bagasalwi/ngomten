-- 0028 Ngobrolin Kultur photo templates: the Figma page "Template Foto Instagram" in the bank,
-- enabled for Ngobrolin Kultur.
--
-- Insert-only. The designs come from packages/template-engine/src/ngobrolin-foto.ts (Figma file
-- Fi5Fsh20gmc0W4bEe02APG, page 14:2): five 3:4 feed posts (Berita foto penuh, Berita foto atas,
-- Fakta + angka, Fakta foto gelembung, Dulu vs sekarang), the 5-page Carousel foto (cover, three
-- items whose photo sits above, fills the page or splits in two, and the call) and three 9:16
-- Reels covers (1080 × 1920: review, ngobrol bareng, kenapa sih). Their layout, palette, logo and
-- label colour live in the page style (template-defaults.ts: nkLayout, nkPalette, nkLogo, nkLabel).
-- Enabled for ws_ngobrolin_kultur_p2z0 after its other templates; other workspaces can add them
-- from the bank. Re-running is a no-op.
--
-- Rollback (outputs made with them must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');
--   DELETE FROM templates WHERE id IN ('tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_nk_berita_penuh', 'Ngobrolin · Berita foto penuh', 'ngobrolin-berita-penuh', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_berita_atas', 'Ngobrolin · Berita foto atas', 'ngobrolin-berita-atas', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_fakta_angka', 'Ngobrolin · Fakta + angka', 'ngobrolin-fakta-angka', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_fakta_gelembung', 'Ngobrolin · Fakta foto gelembung', 'ngobrolin-fakta-gelembung', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_dulu_sekarang', 'Ngobrolin · Dulu vs sekarang', 'ngobrolin-dulu-sekarang', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_carousel_foto', 'Ngobrolin · Carousel foto', 'ngobrolin-carousel-foto', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'carousel', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'quote', 'closing')), TRUE),
  ('tmpl_nk_reels_review', 'Ngobrolin · Cover Reels review', 'ngobrolin-reels-review', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_reels_ngobrol', 'Ngobrolin · Cover Reels ngobrol bareng', 'ngobrolin-reels-ngobrol', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_nk_reels_kenapa', 'Ngobrolin · Cover Reels kenapa sih', 'ngobrolin-reels-kenapa', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);

INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = `w`.`id`) + FIELD(`t`.`id`, 'tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa'), `t`.`name`
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_ngobrolin_kultur_p2z0'
WHERE `t`.`id` IN ('tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');
