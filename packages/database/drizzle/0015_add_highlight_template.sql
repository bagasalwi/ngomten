-- Insert-only: "Mokultur Highlight" reels template (logo row, per-line headline boxes, 16:9 clip, artist/song label).
-- Coded defaults (packages/template-engine/src/highlight.ts) supply the full design.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES ('tmpl_mokultur_highlight', 'Mokultur Highlight', 'mokultur-highlight', 'video', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'mokultur-highlight'),
  JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE);
