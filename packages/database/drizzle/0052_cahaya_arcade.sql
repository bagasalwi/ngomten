-- 0052 Cahaya and Arcade: four templates in the bank only (no workspace has them switched on).
--
-- Insert-only. The designs come from packages/template-engine/src/cahaya.ts (one photo, one tilted
-- line of light; frosted glass for information; dark or light is the page style's chTheme) and
-- arcade.ts (the pixel game look: a dialog box over a full-page screenshot), all at 1080 × 1440 (3:4).
-- Tahukah Kamu is a carousel: cover, content pages (chPage: bawah, atas, angka) and a closing page.
-- Layout, theme and segment live in the page style (template-defaults.ts: chLayout, chTheme,
-- chRubrik, arLayout, arRubrik). A workspace admin adds them from the template bank. Re-running is a no-op.
--
-- The mascot and the Arcade logo are brand pictures a workspace uploads (Brand → Identitas); they are
-- stored in workspaces.brand, which is JSON: no column is added.
--
-- Rollback (outputs made with them must be deleted or moved first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_cahaya_berita', 'tmpl_cahaya_berita_kaca', 'tmpl_cahaya_kyc', 'tmpl_arcade_berita');
--   DELETE FROM templates WHERE id IN ('tmpl_cahaya_berita', 'tmpl_cahaya_berita_kaca', 'tmpl_cahaya_kyc', 'tmpl_arcade_berita');

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_cahaya_berita', 'Cahaya · Berita', 'cahaya-berita', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_cahaya_berita_kaca', 'Cahaya · Berita Kaca', 'cahaya-berita-kaca', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE),
  ('tmpl_cahaya_kyc', 'Cahaya · Tahukah Kamu', 'cahaya-kyc', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'carousel', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover', 'textImage', 'closing')), TRUE),
  ('tmpl_arcade_berita', 'Arcade · Berita', 'arcade-berita', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1440, 'aspectRatio', '3:4', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);
