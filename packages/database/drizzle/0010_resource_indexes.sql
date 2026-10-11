-- Additive migration for existing MySQL/MariaDB installations.
-- Apply once; the Drizzle schema declares the same indexes for fresh databases.
CREATE INDEX jobs_status_scheduled_idx ON jobs (status, scheduled_at);
CREATE INDEX contents_created_idx ON contents (created_at, id);
CREATE INDEX outputs_content_status_idx ON content_outputs (content_id, status);
CREATE INDEX assets_created_idx ON media_assets (created_at, id);
CREATE INDEX assets_role_created_idx ON media_assets (role, created_at, id);
CREATE INDEX assets_render_position_idx ON media_assets (render_id, position);
CREATE INDEX slides_output_position_idx ON carousel_slides (output_id, position);
