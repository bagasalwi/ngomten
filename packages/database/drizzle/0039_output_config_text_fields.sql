-- 0039 Output text fields are text. content_outputs.config.headline / summary / source / category /
-- byline hold the output's words; 8 carousel outputs got brand-kit style objects there instead,
-- because the default brand kit was written to the top of the config rather than to
-- config.editorialStyle. Nothing rendered those objects, and code that reads config.headline as
-- text failed on them (generating a caption for Kutipan + Gambar answered 500). Only object values
-- are removed; text values and config.editorialStyle stay as they are.
UPDATE content_outputs SET config = JSON_REMOVE(config, '$.headline') WHERE JSON_TYPE(JSON_EXTRACT(config, '$.headline')) = 'OBJECT';
UPDATE content_outputs SET config = JSON_REMOVE(config, '$.summary') WHERE JSON_TYPE(JSON_EXTRACT(config, '$.summary')) = 'OBJECT';
UPDATE content_outputs SET config = JSON_REMOVE(config, '$.source') WHERE JSON_TYPE(JSON_EXTRACT(config, '$.source')) = 'OBJECT';
UPDATE content_outputs SET config = JSON_REMOVE(config, '$.category') WHERE JSON_TYPE(JSON_EXTRACT(config, '$.category')) = 'OBJECT';
UPDATE content_outputs SET config = JSON_REMOVE(config, '$.byline') WHERE JSON_TYPE(JSON_EXTRACT(config, '$.byline')) = 'OBJECT';
