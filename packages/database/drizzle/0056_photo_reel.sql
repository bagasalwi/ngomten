-- 0056 Photo designs as Reels ("Jadikan video"): the bank row "tmpl_photo_reel" (type video), which
-- renders one page of a photo template, at the template's own size, with the content's video where
-- its main photo goes (the page travels in each output's config: photoTemplateId, photoContent…).
--
-- Additive only: one row. Re-running is a no-op (INSERT IGNORE). Safe with the app running:
--   bun run db:migrate
--
-- Rollback (delete reels made from photo designs first, because of the content_outputs foreign key):
--   DELETE FROM templates WHERE id = 'tmpl_photo_reel';

SET NAMES utf8mb4;

-- Hidden from the template lists (it is reached from a photo design's "Jadikan video").
INSERT IGNORE INTO templates (id, name, slug, type, version, renderer, default_config, `schema`, is_active)
VALUES ('tmpl_photo_reel', 'Template foto (Reels)', 'photo-reel', 'video', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'layoutStyle', 'photo-reel'),
  JSON_OBJECT(), TRUE);
