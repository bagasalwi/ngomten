-- 0017 Workspace brand, per-workspace caption style, template bank.
--
-- What it does
--   * workspaces.brand (json): the brand identity templates and renderers draw from (logos, social
--     handles, watermark/byline/tagline/category texts, accent/ink/highlight colours). Mokultur gets
--     exactly the values and bundled logo files the code hard-coded before; other workspaces start
--     empty (NULL) and their admin fills it in on /brand.
--   * caption_profiles.disclaimer (text): the closing line a profile enforces. Generation now uses the
--     content's workspace caption profile instead of ai_config.systemPrompt.
--   * Mokultur's profile cap_prof_mokultur is set to the exact prompt production sends today, IN THIS
--     MIGRATION (pure SQL, no separate data step): app_settings ai_config.systemPrompt when it is a
--     non-empty string, otherwise the code default DEFAULT_MOKULTUR_SYSTEM_PROMPT (pasted verbatim
--     below and checked byte for byte by tests/caption_profiles.test.ts). Its format/style/footer
--     instructions are emptied, because the assembled prompt is system prompt + those instructions and
--     the full prompt already contains them; disclaimer and trigger are copied from the code. Other
--     Mokultur profiles are switched off: before 0017 no profile was used, so this only makes the
--     choice deterministic. ai_config.systemPrompt itself is left in place (ignored from now on).
--   * workspace_templates.display_name: a workspace's own name for a bank template. The bank
--     (templates) gets neutral names; Mokultur keeps its old names as display names, so its screens
--     read the same. The two pop-culture reels, until now created on first use, join the bank, and
--     Mokultur gets every bank template enabled (unchanged behaviour: before 0017 a template without a
--     workspace row was enabled; from 0017 a workspace uses only the templates it has enabled).
--
-- Run ONCE, on a backed-up database, with the web app and worker stopped
-- (scripts/deploy-0017-workspace-brand.sh does all of this):
--   mysqldump --single-transaction --routines --triggers mokusocial | gzip > backups/mokusocial-before-0017-$(date +%Y%m%d-%H%M%S).sql.gz
--   mysql mokusocial < packages/database/drizzle/0017_workspace_brand.sql
-- MariaDB commits each ALTER TABLE implicitly; the guard at the top makes a second run stop before
-- changing anything (duplicate column).
--
-- Rollback (restores the 0016 schema; code before 0017 ignores caption profiles, brands and
-- display names, so no data has to be put back for it to work as before):
--   UPDATE templates t JOIN workspace_templates wt ON wt.template_id = t.id AND wt.workspace_id = 'ws_mokultur'
--     SET t.name = wt.display_name WHERE wt.display_name IS NOT NULL;
--   ALTER TABLE workspace_templates DROP COLUMN display_name;
--   ALTER TABLE caption_profiles DROP COLUMN disclaimer;
--   ALTER TABLE workspaces DROP COLUMN brand;
-- (The two pop-culture templates and the workspace_templates rows 0017 added may stay: the old code
-- creates the same template rows on first use and treats every template as enabled.)

-- The default prompt below contains "©" and "—": read this file as UTF-8 whatever the client default.
SET NAMES utf8mb4;

-- Guard: stop before any change when 0017 was already applied (a duplicate column name fails).
ALTER TABLE `workspaces` ADD COLUMN `brand` json NULL AFTER `slug`;
ALTER TABLE `caption_profiles` ADD COLUMN `disclaimer` text NULL AFTER `footer_instruction`;
ALTER TABLE `workspace_templates` ADD COLUMN `display_name` varchar(255) NULL AFTER `sort`;

-- 1. Mokultur's brand: the files under apps/web/static/logos and the texts the code used to hard-code.
UPDATE `workspaces` SET `brand` = '{"primaryLogoUrl":"/logos/logo-mokultur.png","primaryLogoName":"Mokultur","secondaryLogoUrl":"/logos/logo-ngobrolin.png","secondaryLogoName":"Ngobrolin Kultur","socialFooterUrl":"/logos/footer-mokultur.png","instagram":"@mokultur","website":"mokultur.com","tiktok":"@mokultur","youtube":"","x":"","watermark":"MOKULTUR","byline":"Mokultur","tagline":"MOKULTUR NEWS","category":"Know Your Culture","accent":"#AD171C","ink":"#000000","highlight":"#F1FF32"}'
WHERE `id` = 'ws_mokultur';

-- 2. Mokultur's caption profile. Created when the seed never did (the captions table references it).
INSERT IGNORE INTO `caption_profiles` (`id`, `workspace_id`, `name`, `slug`, `trigger`, `description`, `language`, `system_prompt`, `format_instruction`, `style_instruction`, `footer_instruction`, `version`, `is_active`)
VALUES ('cap_prof_mokultur', 'ws_mokultur', 'MOKULTUR CAPTION', 'mokultur-caption', 'MOKULTUR CAPTION',
  'Editorial caption tone for Mokultur social media with verified metadata, disclaimer, and 5 hashtags', 'id', '', '', '', '', 1, true);

UPDATE `caption_profiles` `cp`
LEFT JOIN `app_settings` `s` ON `s`.`key` = 'ai_config'
SET `cp`.`system_prompt` = CASE
      WHEN JSON_TYPE(JSON_EXTRACT(`s`.`value`, '$.systemPrompt')) = 'STRING'
        AND JSON_UNQUOTE(JSON_EXTRACT(`s`.`value`, '$.systemPrompt')) <> ''
      THEN JSON_UNQUOTE(JSON_EXTRACT(`s`.`value`, '$.systemPrompt'))
      ELSE 'Saya ingin format ini digunakan jika prompt mengandung trigger "MOKULTUR CAPTION". Formatnya adalah sebagai berikut:
1. Headline (##): Judul lengkap dengan format menarik & target bagi yang mengerti konteksnya.
2. Hook: Paragraf pembuka yang menarik dan relate dengan konteksnya.
3. Paragraf: Analisis & sinopsis sangat singkat dan tanpa kata-kata "Secara Analitis".
4. Data Teknis (jangan tulis label "Data Teknis:" karena caption langsung di-copy paste):
Anime/Film: [Judul]
Studio: [Cari studio di internet]
Genre/Status: [Kategori]
Release: [Tanggal]
5. Engagement: Pertanyaan interaktif singkat untuk followers (tanpa label "Engagement:"), lalu 5 hashtag relevan dengan huruf kecil.

Wording text: Santai, Nostalgik, modern, melankolis, detail, tidak terlalu formal.
Tampilkan sumbernya lengkap seperti "© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee, © Eiichiro Oda / Shueisha © Tomorrow Studios / Netflix."
Lalu sebelum hashtag tampilkan "This content is for informational and entertainment purposes only."
Jangan gunakan "—".

Susunan output (wajib, dipisahkan satu baris kosong):
## [Headline]

[Hook]

[Paragraf analisis & sinopsis, boleh 1 sampai 2 paragraf]

Anime/Film: [Judul resmi, boleh ditambah judul Jepang dalam kurung]
Studio: [Studio]
Genre/Status: [Genre / Status]
Release: [Tanggal atau periode rilis]

[Pertanyaan interaktif]

© [Pemegang hak cipta lengkap, satu baris per pemegang]

This content is for informational and entertainment purposes only.

#hashtag1 #hashtag2 #hashtag3 #hashtag4 #hashtag5

Jangan menulis teks lain di luar susunan ini. Jangan mengarang fakta: kalau studio, rilis, atau hak cipta tidak bisa dipastikan, tulis "Belum diumumkan" dan jangan tulis baris ©.'
    END,
    `cp`.`format_instruction` = '',
    `cp`.`style_instruction` = '',
    `cp`.`footer_instruction` = '',
    `cp`.`disclaimer` = 'This content is for informational and entertainment purposes only.',
    `cp`.`trigger` = 'MOKULTUR CAPTION',
    `cp`.`language` = 'id',
    `cp`.`is_active` = true,
    `cp`.`updated_at` = current_timestamp()
WHERE `cp`.`id` = 'cap_prof_mokultur';

UPDATE `caption_profiles` SET `is_active` = false WHERE `workspace_id` = 'ws_mokultur' AND `id` <> 'cap_prof_mokultur';

-- 3. Template bank. Pop-culture reels join the catalogue (createOutput used to insert them on first use).
INSERT IGNORE INTO `templates` (`id`, `name`, `slug`, `type`, `version`, `renderer`, `default_config`, `schema`, `is_active`) VALUES
  ('tmpl_pop_culture_spotlight_reels', 'Pop Culture Spotlight', 'pop-culture-spotlight', 'video', 1, 'html',
    JSON_OBJECT('layoutStyle', 'pop-culture-spotlight', 'width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'variantId', 'classic', 'category', 'Pop culture'), JSON_OBJECT(), true),
  ('tmpl_culture_collage_reels', 'Culture Collage', 'culture-collage', 'video', 1, 'html',
    JSON_OBJECT('layoutStyle', 'culture-collage', 'width', 1080, 'height', 1920, 'aspectRatio', '9:16', 'variantId', 'classic', 'category', 'Pop culture'), JSON_OBJECT(), true);

-- Mokultur keeps every template it could use before, in the bank's order, with its old names.
INSERT IGNORE INTO `workspace_templates` (`workspace_id`, `template_id`, `default_config`, `is_enabled`, `sort`)
SELECT 'ws_mokultur', `id`, `default_config`, true, 0 FROM `templates`;
UPDATE `workspace_templates` `wt` JOIN `templates` `t` ON `t`.`id` = `wt`.`template_id`
SET `wt`.`display_name` = `t`.`name`
WHERE `wt`.`workspace_id` = 'ws_mokultur' AND `t`.`name` LIKE '%Mokultur%' AND `wt`.`display_name` IS NULL;

-- Neutral names in the bank (only rows still carrying the Mokultur name; ids and slugs never change).
UPDATE `templates` SET `name` = CASE `id`
    WHEN 'tmpl_mokultur_single_image' THEN 'Single Image'
    WHEN 'tmpl_mokultur_news_poster_images' THEN 'News Poster'
    WHEN 'tmpl_mokultur_cinema_images' THEN 'Cinema'
    WHEN 'tmpl_mokultur_notes_images' THEN 'Editorial Notes'
    WHEN 'tmpl_mokultur_reels_card' THEN 'Reels Card'
    WHEN 'tmpl_mokultur_white_reels' THEN 'Classic White (Reels)'
    WHEN 'tmpl_mokultur_white_images' THEN 'Classic White (Images)'
    WHEN 'tmpl_mokultur_news_new_images' THEN 'News New'
    WHEN 'tmpl_mokultur_fact_card_images' THEN 'Kartu Fakta'
    WHEN 'tmpl_mokultur_music_lyrics' THEN 'Music'
    WHEN 'tmpl_mokultur_highlight' THEN 'Highlight'
    WHEN 'tmpl_carousel_mokultur_v1' THEN 'Editorial V1'
    WHEN 'tmpl_video_mokultur_v1' THEN 'Reel V1'
    ELSE `name` END
WHERE `name` LIKE '%Mokultur%';
