-- 0040 Push notifications (Web Push, VAPID): one row per browser a person turned notifications on
-- in ("Notifikasi" in the account menu). The endpoint is the browser's push service address (FCM,
-- Mozilla, Apple, Windows); p256dh and auth are the browser's keys that encrypt each message.
-- endpoint_hash (sha256 of the endpoint) keeps one row per browser: the account that turned it on
-- last owns it. preferences: { content, render, publication, account } (true/false per type).
-- Rows the push service answers 404/410 for are deleted by the sender.
--
-- Additive (one new table). Safe with the app running; take a backup first anyway.
-- Rollback: DROP TABLE push_subscriptions;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `push_subscriptions` (
  `id` varchar(128) NOT NULL,
  `user_id` varchar(128) NOT NULL,
  `workspace_id` varchar(128) NULL,
  `endpoint` text NOT NULL,
  `endpoint_hash` varchar(64) NOT NULL,
  `p256dh` varchar(255) NOT NULL,
  `auth` varchar(64) NOT NULL,
  `user_agent` varchar(120) NULL,
  `preferences` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (json_valid(`preferences`)),
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `last_success_at` timestamp NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `push_subscriptions_endpoint_idx` (`endpoint_hash`),
  KEY `push_subscriptions_user_idx` (`user_id`),
  CONSTRAINT `push_subscriptions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `push_subscriptions_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
