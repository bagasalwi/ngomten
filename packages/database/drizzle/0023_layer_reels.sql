-- 0023 Template builder reels: the bank row "tmpl_layers_reel" (type video), which renders a 9:16
-- builder design around the source video (the design travels in each output's config).
--
-- Additive only: one row. Re-running is a no-op (INSERT IGNORE). Safe with the app running:
--   mysql mokusocial < packages/database/drizzle/0023_layer_reels.sql
--
-- Rollback (delete reels made from designs first, because of the content_outputs foreign key):
--   DELETE FROM templates WHERE id = 'tmpl_layers_reel';

SET NAMES utf8mb4;

-- Hidden from the template lists (the designs are listed from layer_templates instead).
INSERT IGNORE INTO templates (id, name, slug, type, version, renderer, default_config, `schema`, is_active)
VALUES ('tmpl_layers_reel', 'Template buatan (Reels)', 'layers-reel', 'video', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'layers-reel'),
  JSON_OBJECT(), TRUE);
