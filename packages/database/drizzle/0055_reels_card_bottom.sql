-- 0055 Reels Card: a new card stands above the strip Instagram and TikTok cover.
--
-- * The apps cover the bottom 420 px of a Reel with the caption, the account and the buttons. The
--   card started 245 px from the bottom, so its lowest lines were hidden there. The code's default
--   is 420 px now; a default saved for the template (in the bank or by a workspace) wins over the
--   code's, so the saved ones that still hold the old number follow.
-- * Only exactly 245, the old default: a place somebody chose stays. Designs that exist already
--   store their own value (content_outputs.config) and are not touched.
--
-- Changes data, no schema change. Safe with the app running; running it again changes nothing.
-- Rollback: the same two statements with 245 and 420 swapped.

SET NAMES utf8mb4;

UPDATE `templates`
SET `default_config` = JSON_SET(`default_config`, '$.cardBottom', 420), `updated_at` = `updated_at`
WHERE `id` = 'tmpl_reels_card' AND JSON_VALUE(`default_config`, '$.cardBottom') = 245;

UPDATE `workspace_templates`
SET `default_config` = JSON_SET(`default_config`, '$.cardBottom', 420), `updated_at` = `updated_at`
WHERE `template_id` = 'tmpl_reels_card' AND JSON_VALUE(`default_config`, '$.cardBottom') = 245;
