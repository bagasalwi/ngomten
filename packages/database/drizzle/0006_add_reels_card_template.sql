-- Coded defaults supply the full design; stored overrides remain independent.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES ('tmpl_mokultur_reels_card', 'Mokultur Reels Card', 'mokultur-reels-card', 'video', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'mokultur-reels-card', 'cardStartSeconds', 0, 'cardDurationSeconds', 5),
  JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE);
