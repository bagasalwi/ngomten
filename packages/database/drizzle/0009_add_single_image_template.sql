-- Insert-only: preserve administrator defaults if the template already exists.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES ('tmpl_mokultur_single_image', 'Mokultur Single Image', 'mokultur-single-image', 'carousel', 1, 'html', JSON_OBJECT('width',1080,'height',1350,'aspectRatio','4:5','imageMode','single'), JSON_OBJECT('slideTypes',JSON_ARRAY('cover')), TRUE);
