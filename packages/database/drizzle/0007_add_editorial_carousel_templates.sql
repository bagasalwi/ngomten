-- Insert-only registration; coded defaults define the design and preserve user overrides.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES
('tmpl_mokultur_cinema_images', 'Mokultur Cinema', 'mokultur-cinema-images', 'carousel', 1, 'html', JSON_OBJECT('width',1080,'height',1350,'aspectRatio','4:5','imageMode','carousel'), JSON_OBJECT('slideTypes',JSON_ARRAY('cover','textImage','fullImage')), TRUE),
('tmpl_mokultur_notes_images', 'Mokultur Editorial Notes', 'mokultur-notes-images', 'carousel', 1, 'html', JSON_OBJECT('width',1080,'height',1350,'aspectRatio','4:5','imageMode','carousel'), JSON_OBJECT('slideTypes',JSON_ARRAY('cover','textImage','fullImage')), TRUE);
