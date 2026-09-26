UPDATE templates
SET default_config = JSON_SET(
  COALESCE(default_config, JSON_OBJECT()),
  '$.headlineLetterSpacing', -3.0,
  '$.mediaScale', 1.5
), version = CASE WHEN version < 2 THEN 2 ELSE version END, updated_at = CURRENT_TIMESTAMP
WHERE id = 'tmpl_mokultur_white_reels';

UPDATE templates
SET default_config = JSON_SET(
  COALESCE(default_config, JSON_OBJECT()),
  '$.headlineSize', 60,
  '$.headlineLineHeight', 1.05,
  '$.mediaFit', 'blur-backdrop',
  '$.mediaScale', 1.4,
  '$.cardBg', '#0F172A'
), version = CASE WHEN version < 2 THEN 2 ELSE version END, updated_at = CURRENT_TIMESTAMP
WHERE id = 'tmpl_news_split_card';
