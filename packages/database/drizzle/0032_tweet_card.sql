-- 0032 Tweet: one image template in the bank (a post from X as its card), enabled for Mokultur
-- and Ngobrolin Kultur.
--
-- Insert-only. Adds the bank template whose design and defaults come from
-- packages/template-engine/src/tweet-card.ts and template-defaults.ts ("mokultur-tweet-card"):
--   tmpl_mokultur_tweet_card  mokultur-tweet-card  Tweet
-- and enables it for ws_mokultur ("Mokultur Tweet") and ws_ngobrolin_kultur_p2z0 after their other
-- templates. Other workspaces see it in the template bank (new workspaces get it by default).
-- Re-running is a no-op (INSERT IGNORE on the primary keys). No schema change.
--
-- Rollback (outputs created with it must be deleted or moved to another template first):
--   DELETE FROM workspace_templates WHERE template_id = 'tmpl_mokultur_tweet_card';
--   DELETE FROM templates WHERE id = 'tmpl_mokultur_tweet_card';

SET NAMES utf8mb4;

INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_mokultur_tweet_card', 'Tweet', 'mokultur-tweet-card', 'carousel', 1, 'html',
    JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
    JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);

INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`, `display_name`)
SELECT `w`.`id`, `t`.`id`, JSON_OBJECT(), TRUE,
  (SELECT COALESCE(MAX(`wt`.`sort`), 0) + 1 FROM `workspace_templates` `wt` WHERE `wt`.`workspace_id` = `w`.`id`),
  CASE WHEN `w`.`id` = 'ws_mokultur' THEN 'Mokultur Tweet' ELSE NULL END
FROM `templates` `t` JOIN `workspaces` `w` ON `w`.`id` IN ('ws_mokultur', 'ws_ngobrolin_kultur_p2z0')
WHERE `t`.`id` = 'tmpl_mokultur_tweet_card';
