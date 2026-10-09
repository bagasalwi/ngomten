-- Insert-only: preserve administrator defaults if the template already exists.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES ('tmpl_mokultur_news_poster_images', 'Mokultur News Poster', 'mokultur-news-poster-images', 'carousel', 1, 'html', JSON_OBJECT('width',1080,'height',1350,'aspectRatio','4:5','imageMode','carousel'), JSON_OBJECT('slideTypes',JSON_ARRAY('cover','textImage','fullImage')), TRUE);
