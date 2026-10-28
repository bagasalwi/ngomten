-- 0041 Manual posts: "Tandai sudah diposting" records a render posted by hand (from the phone's
-- gallery or share sheet) as a publication, without a connected social account.
--
-- A manual mark is a social_posts row (status published, media = the render files) with one
-- publications row per platform: status 'published', settings {"manual": true, "markedBy": …},
-- published_at, post_url (optional) and NO social account. Everything that shows publication state
-- (Konten's Publikasi column, the editor's badge, Publikasi, link in bio) reads them as they are;
-- the worker only picks up queued targets and counts an account's posts by social_account_id, so
-- manual rows never reach it.
--
-- publications.social_account_id becomes nullable; the foreign key to social_accounts stays.
-- Additive. Run with the app running:
--   mysql mokusocial < packages/database/drizzle/0041_manual_posts.sql
--
-- Rollback (only after removing manual rows, which have no account):
--   DELETE FROM publications WHERE social_account_id IS NULL;
--   ALTER TABLE publications MODIFY social_account_id varchar(128) NOT NULL;

SET NAMES utf8mb4;

ALTER TABLE publications MODIFY social_account_id varchar(128) NULL;
