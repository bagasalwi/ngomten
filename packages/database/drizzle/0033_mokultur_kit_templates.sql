-- 0033 Mokultur brand kit: five templates in the bank only (no workspace has them switched on).
--
-- Insert-only. The designs come from packages/template-engine/src/mokultur-kit.ts (the "Mokultur
-- Brand Kit" artifact, exported 24 Oct 2026): Berita, Know Your Culture (a carousel: cover, isi
-- pages, CTA page), Ulasan and Hot Take at 1080 × 1440 (3:4), and the Reels cover at 1080 × 1920
-- (made in the Reels editor's Cover → Desain, never an image post). Their layout, rubrik tag, theme,
-- logo and emphasis live in the page style (template-defaults.ts: mkLayout, mkRubrik, mkTheme,
-- mkLogo, mkEmphasis). A workspace admin adds them from the template bank. Re-running is a no-op.
--
-- Rollback (outputs made with them must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover');
--   DELETE FROM templates WHERE id IN ('tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover');

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_mk_berita', 'Mokultur · Berita', 'mokultur-kit-berita', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_mk_kyc', 'Mokultur · Know Your Culture', 'mokultur-kit-kyc', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'carousel', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'closing')), TRUE),
  ('tmpl_mk_ulasan', 'Mokultur · Ulasan', 'mokultur-kit-ulasan', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_mk_hottake', 'Mokultur · Hot Take', 'mokultur-kit-hottake', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_mk_reels_cover', 'Mokultur · Cover Reels', 'mokultur-kit-reels-cover', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);
