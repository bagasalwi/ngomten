-- Insert-only: "Mokultur Music" reels template with time-synced lyrics (requires 0011_transcripts).
-- Coded defaults (packages/template-engine/src/music-lyrics.ts) supply the full design.
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`)
VALUES ('tmpl_mokultur_music_lyrics', 'Mokultur Music', 'mokultur-music-lyrics', 'video', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'layoutStyle', 'mokultur-music-lyrics'),
  JSON_OBJECT('slideTypes', JSON_ARRAY()), TRUE);
