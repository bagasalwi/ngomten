ALTER TABLE `content_outputs`
  ADD COLUMN `active_render_id` varchar(128) NULL;

ALTER TABLE `media_assets`
  ADD COLUMN `render_id` varchar(128) NULL,
  ADD COLUMN `position` int NULL;

ALTER TABLE `renders`
  ADD COLUMN `executor` varchar(32) NOT NULL DEFAULT 'client',
  ADD COLUMN `input_revision` varchar(128) NULL,
  ADD COLUMN `owner_id` varchar(128) NULL,
  ADD COLUMN `lease_expires_at` timestamp NULL,
  ADD COLUMN `progress` int NOT NULL DEFAULT 0,
  ADD COLUMN `terminal_reason` varchar(128) NULL;

CREATE INDEX `renders_output_status_idx` ON `renders` (`output_id`, `status`, `created_at`);
CREATE INDEX `media_assets_render_position_idx` ON `media_assets` (`render_id`, `position`);
CREATE UNIQUE INDEX `media_assets_render_artifact_unique` ON `media_assets` (`render_id`, `position`);
