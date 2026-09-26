INSERT IGNORE INTO `templates` (
  `id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`
) VALUES (
  'tmpl_mokultur_news_new_images',
  'Mokultur News New',
  'mokultur-news-new-images',
  'carousel',
  1,
  'html',
  JSON_OBJECT(
    'width', 1080,
    'height', 1350,
    'aspectRatio', '4:5',
    'imageMode', 'single',
    'variantId', 'classic'
  ),
  JSON_OBJECT('slideTypes', JSON_ARRAY('cover')),
  TRUE
);
