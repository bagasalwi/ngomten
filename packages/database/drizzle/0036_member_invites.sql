-- 0036 Member invites: a workspace admin who adds an EXISTING account no longer puts it in the
-- workspace straight away; the account gets an invite it accepts or declines (dashboard, or the
-- "belum ada workspace" page). Accounts a workspace admin creates still join at once with a
-- one-time password, and remember the workspace they were created from: only that workspace's
-- admins may reset their password (and only while the account belongs to no other workspace).
--
-- Additive (one new column, one new table). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE workspace_invites; ALTER TABLE users DROP COLUMN created_in_workspace_id;

SET NAMES utf8mb4;

ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `created_in_workspace_id` varchar(128) NULL AFTER `role`;

CREATE TABLE IF NOT EXISTS `workspace_invites` (
  `workspace_id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `role` varchar(32) NOT NULL DEFAULT 'creator',
  `invited_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`workspace_id`, `user_id`),
  KEY `workspace_invites_user_idx` (`user_id`),
  CONSTRAINT `workspace_invites_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE,
  CONSTRAINT `workspace_invites_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Accounts made from a workspace's Anggota page before this migration: the audit log has them
-- ("workspace.member_added" with created = true). Accounts not found there stay NULL, so their
-- password is reset by the App Admin only.
UPDATE `users` u
  JOIN `audit_logs` a
    ON a.`event_type` = 'workspace.member_added'
   AND a.`entity_type` = 'workspace'
   AND JSON_VALUE(a.`details`, '$.created') = 'true'
   AND JSON_VALUE(a.`details`, '$.userId') = u.`id`
  SET u.`created_in_workspace_id` = a.`entity_id`
  WHERE u.`created_in_workspace_id` IS NULL AND u.`role` <> 'admin';
