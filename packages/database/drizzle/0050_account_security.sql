-- 0050 Akun & keamanan: the account page, forced password change, sign-in links by email,
-- two-step verification and the sign-in history.
--
-- * users.must_change_password: set when an admin hands out a temporary password (new member,
--   reset); the owner must choose their own before anything else opens.
-- * auth_tokens: one-time links sent by email ("reset" = Lupa password, 30 minutes; "invite" =
--   Buat password for a new member, 7 days). Only the token's sha256 is kept.
-- * user_two_factor: an authenticator app (TOTP). secret is encrypted (AES-256-GCM, key derived
--   from SESSION_SECRET); recovery_codes holds sha256 hashes of the unused codes; last_step stops
--   a code from being used twice. enabled_at NULL = set up started, not yet confirmed.
-- * login_events: every sign-in (address, browser, a hash of the device cookie), shown on the
--   account page; a device seen for the first time sends a notice.
--
-- Additive (one column with a default, three new tables). Safe with the app running.
-- Rollback: DROP TABLE login_events; DROP TABLE user_two_factor; DROP TABLE auth_tokens;
--           ALTER TABLE users DROP COLUMN must_change_password;

SET NAMES utf8mb4;

ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `must_change_password` tinyint(1) NOT NULL DEFAULT 0 AFTER `session_version`;

CREATE TABLE IF NOT EXISTS `auth_tokens` (
  `id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `purpose` varchar(16) NOT NULL,
  `token_hash` varchar(64) NOT NULL,
  `expires_at` timestamp NOT NULL,
  `used_at` timestamp NULL DEFAULT NULL,
  `created_by` varchar(128) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_tokens_hash_idx` (`token_hash`),
  KEY `auth_tokens_user_idx` (`user_id`, `purpose`),
  CONSTRAINT `auth_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_two_factor` (
  `user_id` varchar(128) NOT NULL,
  `secret` text NOT NULL,
  `enabled_at` timestamp NULL DEFAULT NULL,
  `recovery_codes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`recovery_codes`)),
  `last_step` bigint NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `user_two_factor_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `login_events` (
  `id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `method` varchar(16) NOT NULL,
  `ip` varchar(64) NULL,
  `user_agent` varchar(255) NULL,
  `device_hash` varchar(64) NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `login_events_user_idx` (`user_id`, `created_at`),
  KEY `login_events_device_idx` (`user_id`, `device_hash`),
  CONSTRAINT `login_events_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
