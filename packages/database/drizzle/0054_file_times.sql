-- 0054 File times: media_assets.created_at of files stored before this version, in the app's clock.
--
-- * The app writes and reads every time as UTC. A file was stored without one, so the database
--   filled in the server's own clock: on a server in Jakarta 7 hours ahead, and a file made after
--   17.00 stood in Aset with tomorrow's date. From this version on the app names the time itself.
-- * Files the app did time are left alone: the frames of a video, and copies made by Daur ulang
--   (their time agrees with the moment in their id, the others' with the server's clock).
-- * By the server's own zone, summer time included; on a server in UTC nothing changes.
--
-- Changes data and is right only once (the ledger sees to that). Run it with the app stopped and
-- start the new version after it, as the update button does: a file the old version stores in
-- between keeps the server's clock.
-- Rollback: media_assets.created_at from the backup.

SET NAMES utf8mb4;

UPDATE `media_assets`
SET `created_at` = CONVERT_TZ(`created_at`, @@session.time_zone, '+00:00')
WHERE `id` NOT LIKE 'ast\_frame\_%'
  AND (
    `id` NOT REGEXP '^ast_[0-9]{13}_'
    OR ABS(TIMESTAMPDIFF(SECOND, FROM_UNIXTIME(SUBSTRING(`id`, 5, 13) / 1000), `created_at`))
       < ABS(TIMESTAMPDIFF(SECOND, CONVERT_TZ(FROM_UNIXTIME(SUBSTRING(`id`, 5, 13) / 1000), @@session.time_zone, '+00:00'), `created_at`))
  );
