-- 0018 Music layouts: five music reels templates in the bank, enabled for Mokultur.
--
-- Insert-only. Adds the bank templates (neutral names) built on the Music lyrics engine
-- (packages/template-engine/src/music-layouts.ts supplies their full design defaults):
--   tmpl_music_now_playing   music-now-playing   Music Now Playing
--   tmpl_music_big_lyrics    music-big-lyrics    Music Big Lyrics
--   tmpl_music_vinyl         music-vinyl         Music Vinyl
--   tmpl_music_anime_credit  music-anime-credit  Music Anime Credit
--   tmpl_music_lyric_meaning music-lyric-meaning Music Lyric Meaning
-- and enables them for ws_mokultur under Mokultur display names. Other workspaces see them in the
-- template bank and enable them themselves. No existing row is changed: re-running is a no-op
-- (INSERT IGNORE on the primary keys), and existing Music outputs keep tmpl_mokultur_music_lyrics.
--
-- Run with the web app and worker stopped, after a backup (scripts/deploy-0018-music-layouts.sh):
--   mysql mokusocial < packages/database/drizzle/0018_music_layouts.sql
--
-- Rollback (no output can use the templates before this code, so nothing else refers to them;
-- outputs created with them afterwards must be deleted or moved to another template first):
--   DELETE FROM workspace_templates WHERE template_id IN ('tmpl_music_now_playing','tmpl_music_big_lyrics','tmpl_music_vinyl','tmpl_music_anime_credit','tmpl_music_lyric_meaning');
--   DELETE FROM templates WHERE id IN ('tmpl_music_now_playing','tmpl_music_big_lyrics','tmpl_music_vinyl','tmpl_music_anime_credit','tmpl_music_lyric_meaning');

-- The display names contain "·": read this file as UTF-8 whatever the client default.
SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_music_now_playing', 'Music Now Playing', 'music-now-playing', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'music-now-playing'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_music_big_lyrics', 'Music Big Lyrics', 'music-big-lyrics', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'music-big-lyrics'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_music_vinyl', 'Music Vinyl', 'music-vinyl', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'music-vinyl'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_music_anime_credit', 'Music Anime Credit', 'music-anime-credit', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'music-anime-credit'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE),
  ('tmpl_music_lyric_meaning', 'Music Lyric Meaning', 'music-lyric-meaning', 'video', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'music-lyric-meaning'), JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE);

-- Mokultur: enabled, after its other templates, under its own names.
INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, `t`.`default_config`, TRUE, 0, CASE `t`.`id`
    WHEN 'tmpl_music_now_playing' THEN 'Mokultur Music · Now Playing'
    WHEN 'tmpl_music_big_lyrics' THEN 'Mokultur Music · Lirik Besar'
    WHEN 'tmpl_music_vinyl' THEN 'Mokultur Music · Vinyl'
    WHEN 'tmpl_music_anime_credit' THEN 'Mokultur Music · Anime OP'
    WHEN 'tmpl_music_lyric_meaning' THEN 'Mokultur Music · Arti Lirik'
  END
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'
WHERE `t`.`id` IN ('tmpl_music_now_playing', 'tmpl_music_big_lyrics', 'tmpl_music_vinyl', 'tmpl_music_anime_credit', 'tmpl_music_lyric_meaning');
