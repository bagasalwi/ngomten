-- 0022 Template builder: designs drawn in /templates/builder ("layer templates").
--
-- Additive only: one new table and one bank row ("tmpl_layers", the template every builder design
-- renders through; content_outputs.template_id points at it). Nothing existing is changed.
-- Re-running is a no-op (CREATE TABLE IF NOT EXISTS, INSERT IGNORE). Safe with the app running;
-- take a backup first anyway:
--   mysqldump --single-transaction --routines --triggers mokusocial | gzip > backups/mokusocial-before-0022-$(date +%Y%m%d-%H%M%S).sql.gz
--   mysql mokusocial < packages/database/drizzle/0022_layer_templates.sql
--
-- Rollback (the designs are lost; outputs made from them must be deleted first because of the
-- content_outputs foreign key):
--   DROP TABLE layer_templates;
--   DELETE FROM templates WHERE id = 'tmpl_layers';

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS layer_templates (
  id varchar(128) NOT NULL,
  workspace_id varchar(128) NOT NULL,
  name varchar(120) NOT NULL,
  doc json NOT NULL,
  created_by varchar(128) DEFAULT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY layer_templates_workspace_idx (workspace_id, updated_at),
  CONSTRAINT layer_templates_workspace_id_workspaces_id_fk FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Hidden from the template lists (the designs are listed from layer_templates instead).
INSERT IGNORE INTO templates (id, name, slug, type, version, renderer, default_config, `schema`, is_active)
VALUES ('tmpl_layers', 'Template buatan', 'layers', 'carousel', 1, 'html',
  JSON_OBJECT('width', 1080, 'height', 1350, 'aspectRatio', '4:5', 'imageMode', 'single', 'variantId', 'classic'),
  JSON_OBJECT('slideTypes', JSON_ARRAY('cover')), TRUE);
