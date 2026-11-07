-- 0046 Token API: an agent (e.g. OpenBot) works in one workspace with a token instead of a
-- person's session cookie (Authorization: Bearer msk_…). Only the token's sha256 is kept; the
-- token is shown once when made. scopes: content:read, content:write, render, delete, publish
-- (delete and publish are off unless chosen). The token acts as user_id (the admin who made it)
-- and every request it makes is audited with its name. Revoked tokens stop at once.
--
-- Additive (one new table). Safe with the app running.
-- Rollback: DROP TABLE api_tokens;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `api_tokens` (
  `id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `name` varchar(120) NOT NULL,
  `token_hash` varchar(64) NOT NULL,
  `token_prefix` varchar(16) NOT NULL,
  `scopes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`scopes`)),
  `created_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `last_used_at` timestamp NULL DEFAULT NULL,
  `revoked_at` timestamp NULL DEFAULT NULL,
  `revoked_by` varchar(128) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `api_tokens_hash_idx` (`token_hash`),
  KEY `api_tokens_workspace_idx` (`workspace_id`, `created_at`),
  CONSTRAINT `api_tokens_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE,
  CONSTRAINT `api_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
