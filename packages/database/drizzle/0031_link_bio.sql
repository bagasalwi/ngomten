-- 0031 Link in bio: a public page per workspace (/b/<slug>) with its links and latest posts.
--
-- Additive: workspaces.link_bio holds { enabled, description, links: [{ label, url }], showPosts }.
-- Nothing is public until a workspace admin switches it on. Rollback: ALTER TABLE workspaces DROP COLUMN link_bio;

ALTER TABLE `workspaces` ADD COLUMN IF NOT EXISTS `link_bio` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (json_valid(`link_bio`)) AFTER `brand`;
