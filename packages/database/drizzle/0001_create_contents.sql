-- Preserve existing content data while replacing the project-centric domain.
RENAME TABLE `content_projects` TO `contents`;

ALTER TABLE `contents`
  ADD COLUMN `source_key` varchar(320) NULL AFTER `id`;

UPDATE `contents`
SET `source_key` = CONCAT('legacy:', `id`)
WHERE `source_key` IS NULL;

ALTER TABLE `contents`
  MODIFY COLUMN `source_key` varchar(320) NOT NULL,
  ADD CONSTRAINT `contents_source_key_unique` UNIQUE (`source_key`);

ALTER TABLE `content_outputs` RENAME COLUMN `content_project_id` TO `content_id`;
ALTER TABLE `media_assets` RENAME COLUMN `content_project_id` TO `content_id`;
ALTER TABLE `captions` RENAME COLUMN `content_project_id` TO `content_id`;
ALTER TABLE `content_metadata` RENAME COLUMN `content_project_id` TO `content_id`;
ALTER TABLE `publications` RENAME COLUMN `content_project_id` TO `content_id`;
ALTER TABLE `approvals` RENAME COLUMN `content_project_id` TO `content_id`;

UPDATE `jobs`
SET `payload` = JSON_SET(
  JSON_REMOVE(`payload`, '$.contentProjectId'),
  '$.contentId',
  JSON_EXTRACT(`payload`, '$.contentProjectId')
)
WHERE JSON_CONTAINS_PATH(`payload`, 'one', '$.contentProjectId');

UPDATE `jobs`
SET `type` = 'content.process'
WHERE `type` = 'source.ingest';

UPDATE `audit_logs`
SET `entity_type` = 'content'
WHERE `entity_type` = 'content_project';
