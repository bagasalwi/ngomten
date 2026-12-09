-- 0049 Generic template keys (9 Dec 2026): template ids and layout keys no longer name the media
-- Ngomten was first built for. tmpl_mokultur_white_reels → tmpl_classic_white_reels,
-- mokultur-white → classic-white, tmpl_mk_berita → tmpl_stiker_berita, tmpl_nk_kabar → tmpl_bincang_kabar and so on
-- (the full list: packages/template-engine/src/legacy-template-keys.ts, which also lets the API take
-- the old keys). Also: the bank names of the two families ("Stiker · …", "Bincang · …") and the bank's
-- own brand texts (watermark, tagline, category, footer handle) that came from the first workspace.
--
-- Rewrites data: the id columns (templates, workspace_templates, content_outputs, renders) and the
-- JSON that stores a key as a whole string ("layoutStyle": "mokultur-white", "imageTemplateId": …).
-- Workspace data stays: workspace names, brands, display names and saved texts ("Know Your Culture").
-- Run with the app stopped (old code does not know the new keys), then start the new build.
-- Rollback: restore the dump taken before; or run the reverse script (same statements, keys swapped)
-- and deploy the previous build.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

UPDATE `templates` SET `id` = CASE `id`
    WHEN 'tmpl_mokultur_white_reels' THEN 'tmpl_classic_white_reels'
    WHEN 'tmpl_mokultur_white_images' THEN 'tmpl_classic_white_images'
    WHEN 'tmpl_mokultur_reels_card' THEN 'tmpl_reels_card'
    WHEN 'tmpl_mokultur_music_lyrics' THEN 'tmpl_song_lyrics'
    WHEN 'tmpl_mokultur_highlight' THEN 'tmpl_highlight_reels'
    WHEN 'tmpl_mokultur_single_image' THEN 'tmpl_single_image'
    WHEN 'tmpl_mokultur_news_poster_images' THEN 'tmpl_news_poster_images'
    WHEN 'tmpl_mokultur_news_new_images' THEN 'tmpl_news_new_images'
    WHEN 'tmpl_mokultur_fact_card_images' THEN 'tmpl_fact_card_images'
    WHEN 'tmpl_mokultur_spotlight_images' THEN 'tmpl_spotlight_images'
    WHEN 'tmpl_mokultur_cinema_images' THEN 'tmpl_cinema_images'
    WHEN 'tmpl_mokultur_notes_images' THEN 'tmpl_notes_images'
    WHEN 'tmpl_mokultur_quote_card' THEN 'tmpl_quote_card'
    WHEN 'tmpl_mokultur_tweet_card' THEN 'tmpl_tweet_card'
    WHEN 'tmpl_mokultur_kutipan_gambar' THEN 'tmpl_kutipan_gambar'
    WHEN 'tmpl_mokultur_kutipan_reels' THEN 'tmpl_kutipan_reels'
    WHEN 'tmpl_mokultur_judul_foto' THEN 'tmpl_judul_foto'
    WHEN 'tmpl_carousel_mokultur_v1' THEN 'tmpl_carousel_editorial_v1'
    WHEN 'tmpl_video_mokultur_v1' THEN 'tmpl_video_reel_v1'
    WHEN 'tmpl_mk_berita' THEN 'tmpl_stiker_berita'
    WHEN 'tmpl_mk_kyc' THEN 'tmpl_stiker_kyc'
    WHEN 'tmpl_mk_ulasan' THEN 'tmpl_stiker_ulasan'
    WHEN 'tmpl_mk_hottake' THEN 'tmpl_stiker_hottake'
    WHEN 'tmpl_mk_reels_cover' THEN 'tmpl_stiker_reels_cover'
    WHEN 'tmpl_nk_kabar' THEN 'tmpl_bincang_kabar'
    WHEN 'tmpl_nk_kutipan' THEN 'tmpl_bincang_kutipan'
    WHEN 'tmpl_nk_hottake' THEN 'tmpl_bincang_hottake'
    WHEN 'tmpl_nk_peringkat' THEN 'tmpl_bincang_peringkat'
    WHEN 'tmpl_nk_versus' THEN 'tmpl_bincang_versus'
    WHEN 'tmpl_nk_carousel' THEN 'tmpl_bincang_carousel'
    WHEN 'tmpl_nk_berita_penuh' THEN 'tmpl_bincang_berita_penuh'
    WHEN 'tmpl_nk_berita_atas' THEN 'tmpl_bincang_berita_atas'
    WHEN 'tmpl_nk_fakta_angka' THEN 'tmpl_bincang_fakta_angka'
    WHEN 'tmpl_nk_fakta_gelembung' THEN 'tmpl_bincang_fakta_gelembung'
    WHEN 'tmpl_nk_dulu_sekarang' THEN 'tmpl_bincang_dulu_sekarang'
    WHEN 'tmpl_nk_carousel_foto' THEN 'tmpl_bincang_carousel_foto'
    WHEN 'tmpl_nk_reels_review' THEN 'tmpl_bincang_reels_review'
    WHEN 'tmpl_nk_reels_ngobrol' THEN 'tmpl_bincang_reels_ngobrol'
    WHEN 'tmpl_nk_reels_kenapa' THEN 'tmpl_bincang_reels_kenapa'
    ELSE `id` END
WHERE `id` IN ('tmpl_mokultur_white_reels', 'tmpl_mokultur_white_images', 'tmpl_mokultur_reels_card', 'tmpl_mokultur_music_lyrics', 'tmpl_mokultur_highlight', 'tmpl_mokultur_single_image', 'tmpl_mokultur_news_poster_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images', 'tmpl_mokultur_spotlight_images', 'tmpl_mokultur_cinema_images', 'tmpl_mokultur_notes_images', 'tmpl_mokultur_quote_card', 'tmpl_mokultur_tweet_card', 'tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_kutipan_reels', 'tmpl_mokultur_judul_foto', 'tmpl_carousel_mokultur_v1', 'tmpl_video_mokultur_v1', 'tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover', 'tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel', 'tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');

UPDATE `templates` SET `slug` = CASE `slug`
    WHEN 'mokultur-white' THEN 'classic-white'
    WHEN 'mokultur-white-images' THEN 'classic-white-images'
    WHEN 'mokultur-reels-card' THEN 'reels-card'
    WHEN 'mokultur-music-lyrics' THEN 'song-lyrics'
    WHEN 'mokultur-highlight' THEN 'highlight-reels'
    WHEN 'mokultur-single-image' THEN 'single-image'
    WHEN 'mokultur-news-poster-images' THEN 'news-poster-images'
    WHEN 'mokultur-news-new-images' THEN 'news-new-images'
    WHEN 'mokultur-fact-card-images' THEN 'fact-card-images'
    WHEN 'mokultur-spotlight-images' THEN 'spotlight-images'
    WHEN 'mokultur-cinema-images' THEN 'cinema-images'
    WHEN 'mokultur-notes-images' THEN 'notes-images'
    WHEN 'mokultur-quote-card' THEN 'quote-card'
    WHEN 'mokultur-tweet-card' THEN 'tweet-card'
    WHEN 'mokultur-kutipan-gambar' THEN 'kutipan-gambar'
    WHEN 'mokultur-kutipan-gambar-reel' THEN 'kutipan-gambar-reel'
    WHEN 'mokultur-kutipan-reels' THEN 'kutipan-reels'
    WHEN 'mokultur-judul-foto' THEN 'judul-foto'
    WHEN 'mokultur-editorial-v1' THEN 'editorial-v1'
    WHEN 'mokultur-reel-v1' THEN 'reel-v1'
    WHEN 'mokultur-kit-berita' THEN 'stiker-berita'
    WHEN 'mokultur-kit-kyc' THEN 'stiker-kyc'
    WHEN 'mokultur-kit-ulasan' THEN 'stiker-ulasan'
    WHEN 'mokultur-kit-hottake' THEN 'stiker-hottake'
    WHEN 'mokultur-kit-reels-cover' THEN 'stiker-reels-cover'
    WHEN 'mokultur-kit' THEN 'stiker'
    WHEN 'ngobrolin-kabar' THEN 'bincang-kabar'
    WHEN 'ngobrolin-kutipan' THEN 'bincang-kutipan'
    WHEN 'ngobrolin-hottake' THEN 'bincang-hottake'
    WHEN 'ngobrolin-peringkat' THEN 'bincang-peringkat'
    WHEN 'ngobrolin-versus' THEN 'bincang-versus'
    WHEN 'ngobrolin-carousel' THEN 'bincang-carousel'
    WHEN 'ngobrolin-berita-penuh' THEN 'bincang-berita-penuh'
    WHEN 'ngobrolin-berita-atas' THEN 'bincang-berita-atas'
    WHEN 'ngobrolin-fakta-angka' THEN 'bincang-fakta-angka'
    WHEN 'ngobrolin-fakta-gelembung' THEN 'bincang-fakta-gelembung'
    WHEN 'ngobrolin-dulu-sekarang' THEN 'bincang-dulu-sekarang'
    WHEN 'ngobrolin-carousel-foto' THEN 'bincang-carousel-foto'
    WHEN 'ngobrolin-reels-review' THEN 'bincang-reels-review'
    WHEN 'ngobrolin-reels-ngobrol' THEN 'bincang-reels-ngobrol'
    WHEN 'ngobrolin-reels-kenapa' THEN 'bincang-reels-kenapa'
    ELSE `slug` END
WHERE `slug` IN ('mokultur-white', 'mokultur-white-images', 'mokultur-reels-card', 'mokultur-music-lyrics', 'mokultur-highlight', 'mokultur-single-image', 'mokultur-news-poster-images', 'mokultur-news-new-images', 'mokultur-fact-card-images', 'mokultur-spotlight-images', 'mokultur-cinema-images', 'mokultur-notes-images', 'mokultur-quote-card', 'mokultur-tweet-card', 'mokultur-kutipan-gambar', 'mokultur-kutipan-gambar-reel', 'mokultur-kutipan-reels', 'mokultur-judul-foto', 'mokultur-editorial-v1', 'mokultur-reel-v1', 'mokultur-kit-berita', 'mokultur-kit-kyc', 'mokultur-kit-ulasan', 'mokultur-kit-hottake', 'mokultur-kit-reels-cover', 'mokultur-kit', 'ngobrolin-kabar', 'ngobrolin-kutipan', 'ngobrolin-hottake', 'ngobrolin-peringkat', 'ngobrolin-versus', 'ngobrolin-carousel', 'ngobrolin-berita-penuh', 'ngobrolin-berita-atas', 'ngobrolin-fakta-angka', 'ngobrolin-fakta-gelembung', 'ngobrolin-dulu-sekarang', 'ngobrolin-carousel-foto', 'ngobrolin-reels-review', 'ngobrolin-reels-ngobrol', 'ngobrolin-reels-kenapa');

UPDATE `workspace_templates` SET `template_id` = CASE `template_id`
    WHEN 'tmpl_mokultur_white_reels' THEN 'tmpl_classic_white_reels'
    WHEN 'tmpl_mokultur_white_images' THEN 'tmpl_classic_white_images'
    WHEN 'tmpl_mokultur_reels_card' THEN 'tmpl_reels_card'
    WHEN 'tmpl_mokultur_music_lyrics' THEN 'tmpl_song_lyrics'
    WHEN 'tmpl_mokultur_highlight' THEN 'tmpl_highlight_reels'
    WHEN 'tmpl_mokultur_single_image' THEN 'tmpl_single_image'
    WHEN 'tmpl_mokultur_news_poster_images' THEN 'tmpl_news_poster_images'
    WHEN 'tmpl_mokultur_news_new_images' THEN 'tmpl_news_new_images'
    WHEN 'tmpl_mokultur_fact_card_images' THEN 'tmpl_fact_card_images'
    WHEN 'tmpl_mokultur_spotlight_images' THEN 'tmpl_spotlight_images'
    WHEN 'tmpl_mokultur_cinema_images' THEN 'tmpl_cinema_images'
    WHEN 'tmpl_mokultur_notes_images' THEN 'tmpl_notes_images'
    WHEN 'tmpl_mokultur_quote_card' THEN 'tmpl_quote_card'
    WHEN 'tmpl_mokultur_tweet_card' THEN 'tmpl_tweet_card'
    WHEN 'tmpl_mokultur_kutipan_gambar' THEN 'tmpl_kutipan_gambar'
    WHEN 'tmpl_mokultur_kutipan_reels' THEN 'tmpl_kutipan_reels'
    WHEN 'tmpl_mokultur_judul_foto' THEN 'tmpl_judul_foto'
    WHEN 'tmpl_carousel_mokultur_v1' THEN 'tmpl_carousel_editorial_v1'
    WHEN 'tmpl_video_mokultur_v1' THEN 'tmpl_video_reel_v1'
    WHEN 'tmpl_mk_berita' THEN 'tmpl_stiker_berita'
    WHEN 'tmpl_mk_kyc' THEN 'tmpl_stiker_kyc'
    WHEN 'tmpl_mk_ulasan' THEN 'tmpl_stiker_ulasan'
    WHEN 'tmpl_mk_hottake' THEN 'tmpl_stiker_hottake'
    WHEN 'tmpl_mk_reels_cover' THEN 'tmpl_stiker_reels_cover'
    WHEN 'tmpl_nk_kabar' THEN 'tmpl_bincang_kabar'
    WHEN 'tmpl_nk_kutipan' THEN 'tmpl_bincang_kutipan'
    WHEN 'tmpl_nk_hottake' THEN 'tmpl_bincang_hottake'
    WHEN 'tmpl_nk_peringkat' THEN 'tmpl_bincang_peringkat'
    WHEN 'tmpl_nk_versus' THEN 'tmpl_bincang_versus'
    WHEN 'tmpl_nk_carousel' THEN 'tmpl_bincang_carousel'
    WHEN 'tmpl_nk_berita_penuh' THEN 'tmpl_bincang_berita_penuh'
    WHEN 'tmpl_nk_berita_atas' THEN 'tmpl_bincang_berita_atas'
    WHEN 'tmpl_nk_fakta_angka' THEN 'tmpl_bincang_fakta_angka'
    WHEN 'tmpl_nk_fakta_gelembung' THEN 'tmpl_bincang_fakta_gelembung'
    WHEN 'tmpl_nk_dulu_sekarang' THEN 'tmpl_bincang_dulu_sekarang'
    WHEN 'tmpl_nk_carousel_foto' THEN 'tmpl_bincang_carousel_foto'
    WHEN 'tmpl_nk_reels_review' THEN 'tmpl_bincang_reels_review'
    WHEN 'tmpl_nk_reels_ngobrol' THEN 'tmpl_bincang_reels_ngobrol'
    WHEN 'tmpl_nk_reels_kenapa' THEN 'tmpl_bincang_reels_kenapa'
    ELSE `template_id` END
WHERE `template_id` IN ('tmpl_mokultur_white_reels', 'tmpl_mokultur_white_images', 'tmpl_mokultur_reels_card', 'tmpl_mokultur_music_lyrics', 'tmpl_mokultur_highlight', 'tmpl_mokultur_single_image', 'tmpl_mokultur_news_poster_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images', 'tmpl_mokultur_spotlight_images', 'tmpl_mokultur_cinema_images', 'tmpl_mokultur_notes_images', 'tmpl_mokultur_quote_card', 'tmpl_mokultur_tweet_card', 'tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_kutipan_reels', 'tmpl_mokultur_judul_foto', 'tmpl_carousel_mokultur_v1', 'tmpl_video_mokultur_v1', 'tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover', 'tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel', 'tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');

UPDATE `content_outputs` SET `template_id` = CASE `template_id`
    WHEN 'tmpl_mokultur_white_reels' THEN 'tmpl_classic_white_reels'
    WHEN 'tmpl_mokultur_white_images' THEN 'tmpl_classic_white_images'
    WHEN 'tmpl_mokultur_reels_card' THEN 'tmpl_reels_card'
    WHEN 'tmpl_mokultur_music_lyrics' THEN 'tmpl_song_lyrics'
    WHEN 'tmpl_mokultur_highlight' THEN 'tmpl_highlight_reels'
    WHEN 'tmpl_mokultur_single_image' THEN 'tmpl_single_image'
    WHEN 'tmpl_mokultur_news_poster_images' THEN 'tmpl_news_poster_images'
    WHEN 'tmpl_mokultur_news_new_images' THEN 'tmpl_news_new_images'
    WHEN 'tmpl_mokultur_fact_card_images' THEN 'tmpl_fact_card_images'
    WHEN 'tmpl_mokultur_spotlight_images' THEN 'tmpl_spotlight_images'
    WHEN 'tmpl_mokultur_cinema_images' THEN 'tmpl_cinema_images'
    WHEN 'tmpl_mokultur_notes_images' THEN 'tmpl_notes_images'
    WHEN 'tmpl_mokultur_quote_card' THEN 'tmpl_quote_card'
    WHEN 'tmpl_mokultur_tweet_card' THEN 'tmpl_tweet_card'
    WHEN 'tmpl_mokultur_kutipan_gambar' THEN 'tmpl_kutipan_gambar'
    WHEN 'tmpl_mokultur_kutipan_reels' THEN 'tmpl_kutipan_reels'
    WHEN 'tmpl_mokultur_judul_foto' THEN 'tmpl_judul_foto'
    WHEN 'tmpl_carousel_mokultur_v1' THEN 'tmpl_carousel_editorial_v1'
    WHEN 'tmpl_video_mokultur_v1' THEN 'tmpl_video_reel_v1'
    WHEN 'tmpl_mk_berita' THEN 'tmpl_stiker_berita'
    WHEN 'tmpl_mk_kyc' THEN 'tmpl_stiker_kyc'
    WHEN 'tmpl_mk_ulasan' THEN 'tmpl_stiker_ulasan'
    WHEN 'tmpl_mk_hottake' THEN 'tmpl_stiker_hottake'
    WHEN 'tmpl_mk_reels_cover' THEN 'tmpl_stiker_reels_cover'
    WHEN 'tmpl_nk_kabar' THEN 'tmpl_bincang_kabar'
    WHEN 'tmpl_nk_kutipan' THEN 'tmpl_bincang_kutipan'
    WHEN 'tmpl_nk_hottake' THEN 'tmpl_bincang_hottake'
    WHEN 'tmpl_nk_peringkat' THEN 'tmpl_bincang_peringkat'
    WHEN 'tmpl_nk_versus' THEN 'tmpl_bincang_versus'
    WHEN 'tmpl_nk_carousel' THEN 'tmpl_bincang_carousel'
    WHEN 'tmpl_nk_berita_penuh' THEN 'tmpl_bincang_berita_penuh'
    WHEN 'tmpl_nk_berita_atas' THEN 'tmpl_bincang_berita_atas'
    WHEN 'tmpl_nk_fakta_angka' THEN 'tmpl_bincang_fakta_angka'
    WHEN 'tmpl_nk_fakta_gelembung' THEN 'tmpl_bincang_fakta_gelembung'
    WHEN 'tmpl_nk_dulu_sekarang' THEN 'tmpl_bincang_dulu_sekarang'
    WHEN 'tmpl_nk_carousel_foto' THEN 'tmpl_bincang_carousel_foto'
    WHEN 'tmpl_nk_reels_review' THEN 'tmpl_bincang_reels_review'
    WHEN 'tmpl_nk_reels_ngobrol' THEN 'tmpl_bincang_reels_ngobrol'
    WHEN 'tmpl_nk_reels_kenapa' THEN 'tmpl_bincang_reels_kenapa'
    ELSE `template_id` END
WHERE `template_id` IN ('tmpl_mokultur_white_reels', 'tmpl_mokultur_white_images', 'tmpl_mokultur_reels_card', 'tmpl_mokultur_music_lyrics', 'tmpl_mokultur_highlight', 'tmpl_mokultur_single_image', 'tmpl_mokultur_news_poster_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images', 'tmpl_mokultur_spotlight_images', 'tmpl_mokultur_cinema_images', 'tmpl_mokultur_notes_images', 'tmpl_mokultur_quote_card', 'tmpl_mokultur_tweet_card', 'tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_kutipan_reels', 'tmpl_mokultur_judul_foto', 'tmpl_carousel_mokultur_v1', 'tmpl_video_mokultur_v1', 'tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover', 'tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel', 'tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');

UPDATE `renders` SET `template_id` = CASE `template_id`
    WHEN 'tmpl_mokultur_white_reels' THEN 'tmpl_classic_white_reels'
    WHEN 'tmpl_mokultur_white_images' THEN 'tmpl_classic_white_images'
    WHEN 'tmpl_mokultur_reels_card' THEN 'tmpl_reels_card'
    WHEN 'tmpl_mokultur_music_lyrics' THEN 'tmpl_song_lyrics'
    WHEN 'tmpl_mokultur_highlight' THEN 'tmpl_highlight_reels'
    WHEN 'tmpl_mokultur_single_image' THEN 'tmpl_single_image'
    WHEN 'tmpl_mokultur_news_poster_images' THEN 'tmpl_news_poster_images'
    WHEN 'tmpl_mokultur_news_new_images' THEN 'tmpl_news_new_images'
    WHEN 'tmpl_mokultur_fact_card_images' THEN 'tmpl_fact_card_images'
    WHEN 'tmpl_mokultur_spotlight_images' THEN 'tmpl_spotlight_images'
    WHEN 'tmpl_mokultur_cinema_images' THEN 'tmpl_cinema_images'
    WHEN 'tmpl_mokultur_notes_images' THEN 'tmpl_notes_images'
    WHEN 'tmpl_mokultur_quote_card' THEN 'tmpl_quote_card'
    WHEN 'tmpl_mokultur_tweet_card' THEN 'tmpl_tweet_card'
    WHEN 'tmpl_mokultur_kutipan_gambar' THEN 'tmpl_kutipan_gambar'
    WHEN 'tmpl_mokultur_kutipan_reels' THEN 'tmpl_kutipan_reels'
    WHEN 'tmpl_mokultur_judul_foto' THEN 'tmpl_judul_foto'
    WHEN 'tmpl_carousel_mokultur_v1' THEN 'tmpl_carousel_editorial_v1'
    WHEN 'tmpl_video_mokultur_v1' THEN 'tmpl_video_reel_v1'
    WHEN 'tmpl_mk_berita' THEN 'tmpl_stiker_berita'
    WHEN 'tmpl_mk_kyc' THEN 'tmpl_stiker_kyc'
    WHEN 'tmpl_mk_ulasan' THEN 'tmpl_stiker_ulasan'
    WHEN 'tmpl_mk_hottake' THEN 'tmpl_stiker_hottake'
    WHEN 'tmpl_mk_reels_cover' THEN 'tmpl_stiker_reels_cover'
    WHEN 'tmpl_nk_kabar' THEN 'tmpl_bincang_kabar'
    WHEN 'tmpl_nk_kutipan' THEN 'tmpl_bincang_kutipan'
    WHEN 'tmpl_nk_hottake' THEN 'tmpl_bincang_hottake'
    WHEN 'tmpl_nk_peringkat' THEN 'tmpl_bincang_peringkat'
    WHEN 'tmpl_nk_versus' THEN 'tmpl_bincang_versus'
    WHEN 'tmpl_nk_carousel' THEN 'tmpl_bincang_carousel'
    WHEN 'tmpl_nk_berita_penuh' THEN 'tmpl_bincang_berita_penuh'
    WHEN 'tmpl_nk_berita_atas' THEN 'tmpl_bincang_berita_atas'
    WHEN 'tmpl_nk_fakta_angka' THEN 'tmpl_bincang_fakta_angka'
    WHEN 'tmpl_nk_fakta_gelembung' THEN 'tmpl_bincang_fakta_gelembung'
    WHEN 'tmpl_nk_dulu_sekarang' THEN 'tmpl_bincang_dulu_sekarang'
    WHEN 'tmpl_nk_carousel_foto' THEN 'tmpl_bincang_carousel_foto'
    WHEN 'tmpl_nk_reels_review' THEN 'tmpl_bincang_reels_review'
    WHEN 'tmpl_nk_reels_ngobrol' THEN 'tmpl_bincang_reels_ngobrol'
    WHEN 'tmpl_nk_reels_kenapa' THEN 'tmpl_bincang_reels_kenapa'
    ELSE `template_id` END
WHERE `template_id` IN ('tmpl_mokultur_white_reels', 'tmpl_mokultur_white_images', 'tmpl_mokultur_reels_card', 'tmpl_mokultur_music_lyrics', 'tmpl_mokultur_highlight', 'tmpl_mokultur_single_image', 'tmpl_mokultur_news_poster_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images', 'tmpl_mokultur_spotlight_images', 'tmpl_mokultur_cinema_images', 'tmpl_mokultur_notes_images', 'tmpl_mokultur_quote_card', 'tmpl_mokultur_tweet_card', 'tmpl_mokultur_kutipan_gambar', 'tmpl_mokultur_kutipan_reels', 'tmpl_mokultur_judul_foto', 'tmpl_carousel_mokultur_v1', 'tmpl_video_mokultur_v1', 'tmpl_mk_berita', 'tmpl_mk_kyc', 'tmpl_mk_ulasan', 'tmpl_mk_hottake', 'tmpl_mk_reels_cover', 'tmpl_nk_kabar', 'tmpl_nk_kutipan', 'tmpl_nk_hottake', 'tmpl_nk_peringkat', 'tmpl_nk_versus', 'tmpl_nk_carousel', 'tmpl_nk_berita_penuh', 'tmpl_nk_berita_atas', 'tmpl_nk_fakta_angka', 'tmpl_nk_fakta_gelembung', 'tmpl_nk_dulu_sekarang', 'tmpl_nk_carousel_foto', 'tmpl_nk_reels_review', 'tmpl_nk_reels_ngobrol', 'tmpl_nk_reels_kenapa');

UPDATE `templates` SET `default_config` = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(`default_config`, '"tmpl_mokultur_news_poster_images"', '"tmpl_news_poster_images"'), '"tmpl_mokultur_fact_card_images"', '"tmpl_fact_card_images"'), '"tmpl_mokultur_spotlight_images"', '"tmpl_spotlight_images"'), '"tmpl_mokultur_news_new_images"', '"tmpl_news_new_images"'), '"tmpl_mokultur_kutipan_gambar"', '"tmpl_kutipan_gambar"'), '"mokultur-kutipan-gambar-reel"', '"kutipan-gambar-reel"'), '"tmpl_mokultur_cinema_images"', '"tmpl_cinema_images"'), '"tmpl_mokultur_kutipan_reels"', '"tmpl_kutipan_reels"'), '"mokultur-news-poster-images"', '"news-poster-images"'), '"tmpl_mokultur_white_images"', '"tmpl_classic_white_images"'), '"tmpl_mokultur_music_lyrics"', '"tmpl_song_lyrics"'), '"tmpl_mokultur_single_image"', '"tmpl_single_image"'), '"tmpl_mokultur_notes_images"', '"tmpl_notes_images"'), '"tmpl_mokultur_white_reels"', '"tmpl_classic_white_reels"'), '"tmpl_carousel_mokultur_v1"', '"tmpl_carousel_editorial_v1"'), '"mokultur-fact-card-images"', '"fact-card-images"'), '"mokultur-spotlight-images"', '"spotlight-images"'), '"ngobrolin-fakta-gelembung"', '"bincang-fakta-gelembung"'), '"tmpl_mokultur_reels_card"', '"tmpl_reels_card"'), '"tmpl_mokultur_quote_card"', '"tmpl_quote_card"'), '"tmpl_mokultur_tweet_card"', '"tmpl_tweet_card"'), '"tmpl_mokultur_judul_foto"', '"tmpl_judul_foto"'), '"mokultur-news-new-images"', '"news-new-images"'), '"mokultur-kit-reels-cover"', '"stiker-reels-cover"'), '"tmpl_mokultur_highlight"', '"tmpl_highlight_reels"'), '"tmpl_nk_fakta_gelembung"', '"tmpl_bincang_fakta_gelembung"'), '"mokultur-kutipan-gambar"', '"kutipan-gambar"'), '"ngobrolin-dulu-sekarang"', '"bincang-dulu-sekarang"'), '"ngobrolin-carousel-foto"', '"bincang-carousel-foto"'), '"ngobrolin-reels-ngobrol"', '"bincang-reels-ngobrol"'), '"tmpl_video_mokultur_v1"', '"tmpl_video_reel_v1"'), '"mokultur-cinema-images"', '"cinema-images"'), '"mokultur-kutipan-reels"', '"kutipan-reels"'), '"ngobrolin-berita-penuh"', '"bincang-berita-penuh"'), '"ngobrolin-reels-review"', '"bincang-reels-review"'), '"ngobrolin-reels-kenapa"', '"bincang-reels-kenapa"'), '"tmpl_nk_dulu_sekarang"', '"tmpl_bincang_dulu_sekarang"'), '"tmpl_nk_carousel_foto"', '"tmpl_bincang_carousel_foto"'), '"tmpl_nk_reels_ngobrol"', '"tmpl_bincang_reels_ngobrol"'), '"mokultur-white-images"', '"classic-white-images"'), '"mokultur-music-lyrics"', '"song-lyrics"'), '"mokultur-single-image"', '"single-image"'), '"mokultur-notes-images"', '"notes-images"'), '"mokultur-editorial-v1"', '"editorial-v1"'), '"ngobrolin-berita-atas"', '"bincang-berita-atas"'), '"ngobrolin-fakta-angka"', '"bincang-fakta-angka"'), '"tmpl_nk_berita_penuh"', '"tmpl_bincang_berita_penuh"'), '"tmpl_nk_reels_review"', '"tmpl_bincang_reels_review"'), '"tmpl_nk_reels_kenapa"', '"tmpl_bincang_reels_kenapa"'), '"mokultur-kit-hottake"', '"stiker-hottake"'), '"tmpl_mk_reels_cover"', '"tmpl_stiker_reels_cover"'), '"tmpl_nk_berita_atas"', '"tmpl_bincang_berita_atas"'), '"tmpl_nk_fakta_angka"', '"tmpl_bincang_fakta_angka"'), '"mokultur-reels-card"', '"reels-card"'), '"mokultur-quote-card"', '"quote-card"'), '"mokultur-tweet-card"', '"tweet-card"'), '"mokultur-judul-foto"', '"judul-foto"'), '"mokultur-kit-berita"', '"stiker-berita"'), '"mokultur-kit-ulasan"', '"stiker-ulasan"'), '"ngobrolin-peringkat"', '"bincang-peringkat"'), '"mokultur-highlight"', '"highlight-reels"'), '"ngobrolin-carousel"', '"bincang-carousel"'), '"tmpl_nk_peringkat"', '"tmpl_bincang_peringkat"'), '"ngobrolin-kutipan"', '"bincang-kutipan"'), '"ngobrolin-hottake"', '"bincang-hottake"'), '"tmpl_nk_carousel"', '"tmpl_bincang_carousel"'), '"mokultur-reel-v1"', '"reel-v1"'), '"mokultur-kit-kyc"', '"stiker-kyc"'), '"ngobrolin-versus"', '"bincang-versus"'), '"tmpl_mk_hottake"', '"tmpl_stiker_hottake"'), '"tmpl_nk_kutipan"', '"tmpl_bincang_kutipan"'), '"tmpl_nk_hottake"', '"tmpl_bincang_hottake"'), '"ngobrolin-kabar"', '"bincang-kabar"'), '"tmpl_mk_berita"', '"tmpl_stiker_berita"'), '"tmpl_mk_ulasan"', '"tmpl_stiker_ulasan"'), '"tmpl_nk_versus"', '"tmpl_bincang_versus"'), '"mokultur-white"', '"classic-white"'), '"tmpl_nk_kabar"', '"tmpl_bincang_kabar"'), '"mokultur-kit"', '"stiker"'), '"tmpl_mk_kyc"', '"tmpl_stiker_kyc"')
WHERE `default_config` REGEXP '"(tmpl_mokultur_news_poster_images|mokultur\\-kutipan\\-gambar\\-reel|tmpl_mokultur_fact_card_images|tmpl_mokultur_spotlight_images|mokultur\\-news\\-poster\\-images|tmpl_mokultur_news_new_images|tmpl_mokultur_kutipan_gambar|mokultur\\-fact\\-card\\-images|tmpl_mokultur_cinema_images|tmpl_mokultur_kutipan_reels|mokultur\\-news\\-new\\-images|mokultur\\-spotlight\\-images|mokultur\\-kit\\-reels\\-cover|ngobrolin\\-fakta\\-gelembung|tmpl_mokultur_white_images|tmpl_mokultur_music_lyrics|tmpl_mokultur_single_image|tmpl_mokultur_notes_images|tmpl_mokultur_white_reels|tmpl_carousel_mokultur_v1|mokultur\\-kutipan\\-gambar|ngobrolin\\-dulu\\-sekarang|ngobrolin\\-carousel\\-foto|ngobrolin\\-reels\\-ngobrol|tmpl_mokultur_reels_card|tmpl_mokultur_quote_card|tmpl_mokultur_tweet_card|tmpl_mokultur_judul_foto|mokultur\\-cinema\\-images|mokultur\\-kutipan\\-reels|ngobrolin\\-berita\\-penuh|ngobrolin\\-reels\\-review|ngobrolin\\-reels\\-kenapa|tmpl_mokultur_highlight|tmpl_nk_fakta_gelembung|mokultur\\-white\\-images|mokultur\\-music\\-lyrics|mokultur\\-single\\-image|mokultur\\-notes\\-images|mokultur\\-editorial\\-v1|ngobrolin\\-berita\\-atas|ngobrolin\\-fakta\\-angka|tmpl_video_mokultur_v1|mokultur\\-kit\\-hottake|tmpl_nk_dulu_sekarang|tmpl_nk_carousel_foto|tmpl_nk_reels_ngobrol|mokultur\\-reels\\-card|mokultur\\-quote\\-card|mokultur\\-tweet\\-card|mokultur\\-judul\\-foto|mokultur\\-kit\\-berita|mokultur\\-kit\\-ulasan|tmpl_nk_berita_penuh|tmpl_nk_reels_review|tmpl_nk_reels_kenapa|ngobrolin\\-peringkat|tmpl_mk_reels_cover|tmpl_nk_berita_atas|tmpl_nk_fakta_angka|mokultur\\-highlight|ngobrolin\\-carousel|mokultur\\-reel\\-v1|mokultur\\-kit\\-kyc|ngobrolin\\-kutipan|ngobrolin\\-hottake|tmpl_nk_peringkat|ngobrolin\\-versus|tmpl_nk_carousel|ngobrolin\\-kabar|tmpl_mk_hottake|tmpl_nk_kutipan|tmpl_nk_hottake|mokultur\\-white|tmpl_mk_berita|tmpl_mk_ulasan|tmpl_nk_versus|tmpl_nk_kabar|mokultur\\-kit|tmpl_mk_kyc)"';

UPDATE `workspace_templates` SET `default_config` = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(`default_config`, '"tmpl_mokultur_news_poster_images"', '"tmpl_news_poster_images"'), '"tmpl_mokultur_fact_card_images"', '"tmpl_fact_card_images"'), '"tmpl_mokultur_spotlight_images"', '"tmpl_spotlight_images"'), '"tmpl_mokultur_news_new_images"', '"tmpl_news_new_images"'), '"tmpl_mokultur_kutipan_gambar"', '"tmpl_kutipan_gambar"'), '"mokultur-kutipan-gambar-reel"', '"kutipan-gambar-reel"'), '"tmpl_mokultur_cinema_images"', '"tmpl_cinema_images"'), '"tmpl_mokultur_kutipan_reels"', '"tmpl_kutipan_reels"'), '"mokultur-news-poster-images"', '"news-poster-images"'), '"tmpl_mokultur_white_images"', '"tmpl_classic_white_images"'), '"tmpl_mokultur_music_lyrics"', '"tmpl_song_lyrics"'), '"tmpl_mokultur_single_image"', '"tmpl_single_image"'), '"tmpl_mokultur_notes_images"', '"tmpl_notes_images"'), '"tmpl_mokultur_white_reels"', '"tmpl_classic_white_reels"'), '"tmpl_carousel_mokultur_v1"', '"tmpl_carousel_editorial_v1"'), '"mokultur-fact-card-images"', '"fact-card-images"'), '"mokultur-spotlight-images"', '"spotlight-images"'), '"ngobrolin-fakta-gelembung"', '"bincang-fakta-gelembung"'), '"tmpl_mokultur_reels_card"', '"tmpl_reels_card"'), '"tmpl_mokultur_quote_card"', '"tmpl_quote_card"'), '"tmpl_mokultur_tweet_card"', '"tmpl_tweet_card"'), '"tmpl_mokultur_judul_foto"', '"tmpl_judul_foto"'), '"mokultur-news-new-images"', '"news-new-images"'), '"mokultur-kit-reels-cover"', '"stiker-reels-cover"'), '"tmpl_mokultur_highlight"', '"tmpl_highlight_reels"'), '"tmpl_nk_fakta_gelembung"', '"tmpl_bincang_fakta_gelembung"'), '"mokultur-kutipan-gambar"', '"kutipan-gambar"'), '"ngobrolin-dulu-sekarang"', '"bincang-dulu-sekarang"'), '"ngobrolin-carousel-foto"', '"bincang-carousel-foto"'), '"ngobrolin-reels-ngobrol"', '"bincang-reels-ngobrol"'), '"tmpl_video_mokultur_v1"', '"tmpl_video_reel_v1"'), '"mokultur-cinema-images"', '"cinema-images"'), '"mokultur-kutipan-reels"', '"kutipan-reels"'), '"ngobrolin-berita-penuh"', '"bincang-berita-penuh"'), '"ngobrolin-reels-review"', '"bincang-reels-review"'), '"ngobrolin-reels-kenapa"', '"bincang-reels-kenapa"'), '"tmpl_nk_dulu_sekarang"', '"tmpl_bincang_dulu_sekarang"'), '"tmpl_nk_carousel_foto"', '"tmpl_bincang_carousel_foto"'), '"tmpl_nk_reels_ngobrol"', '"tmpl_bincang_reels_ngobrol"'), '"mokultur-white-images"', '"classic-white-images"'), '"mokultur-music-lyrics"', '"song-lyrics"'), '"mokultur-single-image"', '"single-image"'), '"mokultur-notes-images"', '"notes-images"'), '"mokultur-editorial-v1"', '"editorial-v1"'), '"ngobrolin-berita-atas"', '"bincang-berita-atas"'), '"ngobrolin-fakta-angka"', '"bincang-fakta-angka"'), '"tmpl_nk_berita_penuh"', '"tmpl_bincang_berita_penuh"'), '"tmpl_nk_reels_review"', '"tmpl_bincang_reels_review"'), '"tmpl_nk_reels_kenapa"', '"tmpl_bincang_reels_kenapa"'), '"mokultur-kit-hottake"', '"stiker-hottake"'), '"tmpl_mk_reels_cover"', '"tmpl_stiker_reels_cover"'), '"tmpl_nk_berita_atas"', '"tmpl_bincang_berita_atas"'), '"tmpl_nk_fakta_angka"', '"tmpl_bincang_fakta_angka"'), '"mokultur-reels-card"', '"reels-card"'), '"mokultur-quote-card"', '"quote-card"'), '"mokultur-tweet-card"', '"tweet-card"'), '"mokultur-judul-foto"', '"judul-foto"'), '"mokultur-kit-berita"', '"stiker-berita"'), '"mokultur-kit-ulasan"', '"stiker-ulasan"'), '"ngobrolin-peringkat"', '"bincang-peringkat"'), '"mokultur-highlight"', '"highlight-reels"'), '"ngobrolin-carousel"', '"bincang-carousel"'), '"tmpl_nk_peringkat"', '"tmpl_bincang_peringkat"'), '"ngobrolin-kutipan"', '"bincang-kutipan"'), '"ngobrolin-hottake"', '"bincang-hottake"'), '"tmpl_nk_carousel"', '"tmpl_bincang_carousel"'), '"mokultur-reel-v1"', '"reel-v1"'), '"mokultur-kit-kyc"', '"stiker-kyc"'), '"ngobrolin-versus"', '"bincang-versus"'), '"tmpl_mk_hottake"', '"tmpl_stiker_hottake"'), '"tmpl_nk_kutipan"', '"tmpl_bincang_kutipan"'), '"tmpl_nk_hottake"', '"tmpl_bincang_hottake"'), '"ngobrolin-kabar"', '"bincang-kabar"'), '"tmpl_mk_berita"', '"tmpl_stiker_berita"'), '"tmpl_mk_ulasan"', '"tmpl_stiker_ulasan"'), '"tmpl_nk_versus"', '"tmpl_bincang_versus"'), '"mokultur-white"', '"classic-white"'), '"tmpl_nk_kabar"', '"tmpl_bincang_kabar"'), '"mokultur-kit"', '"stiker"'), '"tmpl_mk_kyc"', '"tmpl_stiker_kyc"')
WHERE `default_config` REGEXP '"(tmpl_mokultur_news_poster_images|mokultur\\-kutipan\\-gambar\\-reel|tmpl_mokultur_fact_card_images|tmpl_mokultur_spotlight_images|mokultur\\-news\\-poster\\-images|tmpl_mokultur_news_new_images|tmpl_mokultur_kutipan_gambar|mokultur\\-fact\\-card\\-images|tmpl_mokultur_cinema_images|tmpl_mokultur_kutipan_reels|mokultur\\-news\\-new\\-images|mokultur\\-spotlight\\-images|mokultur\\-kit\\-reels\\-cover|ngobrolin\\-fakta\\-gelembung|tmpl_mokultur_white_images|tmpl_mokultur_music_lyrics|tmpl_mokultur_single_image|tmpl_mokultur_notes_images|tmpl_mokultur_white_reels|tmpl_carousel_mokultur_v1|mokultur\\-kutipan\\-gambar|ngobrolin\\-dulu\\-sekarang|ngobrolin\\-carousel\\-foto|ngobrolin\\-reels\\-ngobrol|tmpl_mokultur_reels_card|tmpl_mokultur_quote_card|tmpl_mokultur_tweet_card|tmpl_mokultur_judul_foto|mokultur\\-cinema\\-images|mokultur\\-kutipan\\-reels|ngobrolin\\-berita\\-penuh|ngobrolin\\-reels\\-review|ngobrolin\\-reels\\-kenapa|tmpl_mokultur_highlight|tmpl_nk_fakta_gelembung|mokultur\\-white\\-images|mokultur\\-music\\-lyrics|mokultur\\-single\\-image|mokultur\\-notes\\-images|mokultur\\-editorial\\-v1|ngobrolin\\-berita\\-atas|ngobrolin\\-fakta\\-angka|tmpl_video_mokultur_v1|mokultur\\-kit\\-hottake|tmpl_nk_dulu_sekarang|tmpl_nk_carousel_foto|tmpl_nk_reels_ngobrol|mokultur\\-reels\\-card|mokultur\\-quote\\-card|mokultur\\-tweet\\-card|mokultur\\-judul\\-foto|mokultur\\-kit\\-berita|mokultur\\-kit\\-ulasan|tmpl_nk_berita_penuh|tmpl_nk_reels_review|tmpl_nk_reels_kenapa|ngobrolin\\-peringkat|tmpl_mk_reels_cover|tmpl_nk_berita_atas|tmpl_nk_fakta_angka|mokultur\\-highlight|ngobrolin\\-carousel|mokultur\\-reel\\-v1|mokultur\\-kit\\-kyc|ngobrolin\\-kutipan|ngobrolin\\-hottake|tmpl_nk_peringkat|ngobrolin\\-versus|tmpl_nk_carousel|ngobrolin\\-kabar|tmpl_mk_hottake|tmpl_nk_kutipan|tmpl_nk_hottake|mokultur\\-white|tmpl_mk_berita|tmpl_mk_ulasan|tmpl_nk_versus|tmpl_nk_kabar|mokultur\\-kit|tmpl_mk_kyc)"';

UPDATE `content_outputs` SET `config` = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(`config`, '"tmpl_mokultur_news_poster_images"', '"tmpl_news_poster_images"'), '"tmpl_mokultur_fact_card_images"', '"tmpl_fact_card_images"'), '"tmpl_mokultur_spotlight_images"', '"tmpl_spotlight_images"'), '"tmpl_mokultur_news_new_images"', '"tmpl_news_new_images"'), '"tmpl_mokultur_kutipan_gambar"', '"tmpl_kutipan_gambar"'), '"mokultur-kutipan-gambar-reel"', '"kutipan-gambar-reel"'), '"tmpl_mokultur_cinema_images"', '"tmpl_cinema_images"'), '"tmpl_mokultur_kutipan_reels"', '"tmpl_kutipan_reels"'), '"mokultur-news-poster-images"', '"news-poster-images"'), '"tmpl_mokultur_white_images"', '"tmpl_classic_white_images"'), '"tmpl_mokultur_music_lyrics"', '"tmpl_song_lyrics"'), '"tmpl_mokultur_single_image"', '"tmpl_single_image"'), '"tmpl_mokultur_notes_images"', '"tmpl_notes_images"'), '"tmpl_mokultur_white_reels"', '"tmpl_classic_white_reels"'), '"tmpl_carousel_mokultur_v1"', '"tmpl_carousel_editorial_v1"'), '"mokultur-fact-card-images"', '"fact-card-images"'), '"mokultur-spotlight-images"', '"spotlight-images"'), '"ngobrolin-fakta-gelembung"', '"bincang-fakta-gelembung"'), '"tmpl_mokultur_reels_card"', '"tmpl_reels_card"'), '"tmpl_mokultur_quote_card"', '"tmpl_quote_card"'), '"tmpl_mokultur_tweet_card"', '"tmpl_tweet_card"'), '"tmpl_mokultur_judul_foto"', '"tmpl_judul_foto"'), '"mokultur-news-new-images"', '"news-new-images"'), '"mokultur-kit-reels-cover"', '"stiker-reels-cover"'), '"tmpl_mokultur_highlight"', '"tmpl_highlight_reels"'), '"tmpl_nk_fakta_gelembung"', '"tmpl_bincang_fakta_gelembung"'), '"mokultur-kutipan-gambar"', '"kutipan-gambar"'), '"ngobrolin-dulu-sekarang"', '"bincang-dulu-sekarang"'), '"ngobrolin-carousel-foto"', '"bincang-carousel-foto"'), '"ngobrolin-reels-ngobrol"', '"bincang-reels-ngobrol"'), '"tmpl_video_mokultur_v1"', '"tmpl_video_reel_v1"'), '"mokultur-cinema-images"', '"cinema-images"'), '"mokultur-kutipan-reels"', '"kutipan-reels"'), '"ngobrolin-berita-penuh"', '"bincang-berita-penuh"'), '"ngobrolin-reels-review"', '"bincang-reels-review"'), '"ngobrolin-reels-kenapa"', '"bincang-reels-kenapa"'), '"tmpl_nk_dulu_sekarang"', '"tmpl_bincang_dulu_sekarang"'), '"tmpl_nk_carousel_foto"', '"tmpl_bincang_carousel_foto"'), '"tmpl_nk_reels_ngobrol"', '"tmpl_bincang_reels_ngobrol"'), '"mokultur-white-images"', '"classic-white-images"'), '"mokultur-music-lyrics"', '"song-lyrics"'), '"mokultur-single-image"', '"single-image"'), '"mokultur-notes-images"', '"notes-images"'), '"mokultur-editorial-v1"', '"editorial-v1"'), '"ngobrolin-berita-atas"', '"bincang-berita-atas"'), '"ngobrolin-fakta-angka"', '"bincang-fakta-angka"'), '"tmpl_nk_berita_penuh"', '"tmpl_bincang_berita_penuh"'), '"tmpl_nk_reels_review"', '"tmpl_bincang_reels_review"'), '"tmpl_nk_reels_kenapa"', '"tmpl_bincang_reels_kenapa"'), '"mokultur-kit-hottake"', '"stiker-hottake"'), '"tmpl_mk_reels_cover"', '"tmpl_stiker_reels_cover"'), '"tmpl_nk_berita_atas"', '"tmpl_bincang_berita_atas"'), '"tmpl_nk_fakta_angka"', '"tmpl_bincang_fakta_angka"'), '"mokultur-reels-card"', '"reels-card"'), '"mokultur-quote-card"', '"quote-card"'), '"mokultur-tweet-card"', '"tweet-card"'), '"mokultur-judul-foto"', '"judul-foto"'), '"mokultur-kit-berita"', '"stiker-berita"'), '"mokultur-kit-ulasan"', '"stiker-ulasan"'), '"ngobrolin-peringkat"', '"bincang-peringkat"'), '"mokultur-highlight"', '"highlight-reels"'), '"ngobrolin-carousel"', '"bincang-carousel"'), '"tmpl_nk_peringkat"', '"tmpl_bincang_peringkat"'), '"ngobrolin-kutipan"', '"bincang-kutipan"'), '"ngobrolin-hottake"', '"bincang-hottake"'), '"tmpl_nk_carousel"', '"tmpl_bincang_carousel"'), '"mokultur-reel-v1"', '"reel-v1"'), '"mokultur-kit-kyc"', '"stiker-kyc"'), '"ngobrolin-versus"', '"bincang-versus"'), '"tmpl_mk_hottake"', '"tmpl_stiker_hottake"'), '"tmpl_nk_kutipan"', '"tmpl_bincang_kutipan"'), '"tmpl_nk_hottake"', '"tmpl_bincang_hottake"'), '"ngobrolin-kabar"', '"bincang-kabar"'), '"tmpl_mk_berita"', '"tmpl_stiker_berita"'), '"tmpl_mk_ulasan"', '"tmpl_stiker_ulasan"'), '"tmpl_nk_versus"', '"tmpl_bincang_versus"'), '"mokultur-white"', '"classic-white"'), '"tmpl_nk_kabar"', '"tmpl_bincang_kabar"'), '"mokultur-kit"', '"stiker"'), '"tmpl_mk_kyc"', '"tmpl_stiker_kyc"')
WHERE `config` REGEXP '"(tmpl_mokultur_news_poster_images|mokultur\\-kutipan\\-gambar\\-reel|tmpl_mokultur_fact_card_images|tmpl_mokultur_spotlight_images|mokultur\\-news\\-poster\\-images|tmpl_mokultur_news_new_images|tmpl_mokultur_kutipan_gambar|mokultur\\-fact\\-card\\-images|tmpl_mokultur_cinema_images|tmpl_mokultur_kutipan_reels|mokultur\\-news\\-new\\-images|mokultur\\-spotlight\\-images|mokultur\\-kit\\-reels\\-cover|ngobrolin\\-fakta\\-gelembung|tmpl_mokultur_white_images|tmpl_mokultur_music_lyrics|tmpl_mokultur_single_image|tmpl_mokultur_notes_images|tmpl_mokultur_white_reels|tmpl_carousel_mokultur_v1|mokultur\\-kutipan\\-gambar|ngobrolin\\-dulu\\-sekarang|ngobrolin\\-carousel\\-foto|ngobrolin\\-reels\\-ngobrol|tmpl_mokultur_reels_card|tmpl_mokultur_quote_card|tmpl_mokultur_tweet_card|tmpl_mokultur_judul_foto|mokultur\\-cinema\\-images|mokultur\\-kutipan\\-reels|ngobrolin\\-berita\\-penuh|ngobrolin\\-reels\\-review|ngobrolin\\-reels\\-kenapa|tmpl_mokultur_highlight|tmpl_nk_fakta_gelembung|mokultur\\-white\\-images|mokultur\\-music\\-lyrics|mokultur\\-single\\-image|mokultur\\-notes\\-images|mokultur\\-editorial\\-v1|ngobrolin\\-berita\\-atas|ngobrolin\\-fakta\\-angka|tmpl_video_mokultur_v1|mokultur\\-kit\\-hottake|tmpl_nk_dulu_sekarang|tmpl_nk_carousel_foto|tmpl_nk_reels_ngobrol|mokultur\\-reels\\-card|mokultur\\-quote\\-card|mokultur\\-tweet\\-card|mokultur\\-judul\\-foto|mokultur\\-kit\\-berita|mokultur\\-kit\\-ulasan|tmpl_nk_berita_penuh|tmpl_nk_reels_review|tmpl_nk_reels_kenapa|ngobrolin\\-peringkat|tmpl_mk_reels_cover|tmpl_nk_berita_atas|tmpl_nk_fakta_angka|mokultur\\-highlight|ngobrolin\\-carousel|mokultur\\-reel\\-v1|mokultur\\-kit\\-kyc|ngobrolin\\-kutipan|ngobrolin\\-hottake|tmpl_nk_peringkat|ngobrolin\\-versus|tmpl_nk_carousel|ngobrolin\\-kabar|tmpl_mk_hottake|tmpl_nk_kutipan|tmpl_nk_hottake|mokultur\\-white|tmpl_mk_berita|tmpl_mk_ulasan|tmpl_nk_versus|tmpl_nk_kabar|mokultur\\-kit|tmpl_mk_kyc)"';

UPDATE `renders` SET `input` = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(`input`, '"tmpl_mokultur_news_poster_images"', '"tmpl_news_poster_images"'), '"tmpl_mokultur_fact_card_images"', '"tmpl_fact_card_images"'), '"tmpl_mokultur_spotlight_images"', '"tmpl_spotlight_images"'), '"tmpl_mokultur_news_new_images"', '"tmpl_news_new_images"'), '"tmpl_mokultur_kutipan_gambar"', '"tmpl_kutipan_gambar"'), '"mokultur-kutipan-gambar-reel"', '"kutipan-gambar-reel"'), '"tmpl_mokultur_cinema_images"', '"tmpl_cinema_images"'), '"tmpl_mokultur_kutipan_reels"', '"tmpl_kutipan_reels"'), '"mokultur-news-poster-images"', '"news-poster-images"'), '"tmpl_mokultur_white_images"', '"tmpl_classic_white_images"'), '"tmpl_mokultur_music_lyrics"', '"tmpl_song_lyrics"'), '"tmpl_mokultur_single_image"', '"tmpl_single_image"'), '"tmpl_mokultur_notes_images"', '"tmpl_notes_images"'), '"tmpl_mokultur_white_reels"', '"tmpl_classic_white_reels"'), '"tmpl_carousel_mokultur_v1"', '"tmpl_carousel_editorial_v1"'), '"mokultur-fact-card-images"', '"fact-card-images"'), '"mokultur-spotlight-images"', '"spotlight-images"'), '"ngobrolin-fakta-gelembung"', '"bincang-fakta-gelembung"'), '"tmpl_mokultur_reels_card"', '"tmpl_reels_card"'), '"tmpl_mokultur_quote_card"', '"tmpl_quote_card"'), '"tmpl_mokultur_tweet_card"', '"tmpl_tweet_card"'), '"tmpl_mokultur_judul_foto"', '"tmpl_judul_foto"'), '"mokultur-news-new-images"', '"news-new-images"'), '"mokultur-kit-reels-cover"', '"stiker-reels-cover"'), '"tmpl_mokultur_highlight"', '"tmpl_highlight_reels"'), '"tmpl_nk_fakta_gelembung"', '"tmpl_bincang_fakta_gelembung"'), '"mokultur-kutipan-gambar"', '"kutipan-gambar"'), '"ngobrolin-dulu-sekarang"', '"bincang-dulu-sekarang"'), '"ngobrolin-carousel-foto"', '"bincang-carousel-foto"'), '"ngobrolin-reels-ngobrol"', '"bincang-reels-ngobrol"'), '"tmpl_video_mokultur_v1"', '"tmpl_video_reel_v1"'), '"mokultur-cinema-images"', '"cinema-images"'), '"mokultur-kutipan-reels"', '"kutipan-reels"'), '"ngobrolin-berita-penuh"', '"bincang-berita-penuh"'), '"ngobrolin-reels-review"', '"bincang-reels-review"'), '"ngobrolin-reels-kenapa"', '"bincang-reels-kenapa"'), '"tmpl_nk_dulu_sekarang"', '"tmpl_bincang_dulu_sekarang"'), '"tmpl_nk_carousel_foto"', '"tmpl_bincang_carousel_foto"'), '"tmpl_nk_reels_ngobrol"', '"tmpl_bincang_reels_ngobrol"'), '"mokultur-white-images"', '"classic-white-images"'), '"mokultur-music-lyrics"', '"song-lyrics"'), '"mokultur-single-image"', '"single-image"'), '"mokultur-notes-images"', '"notes-images"'), '"mokultur-editorial-v1"', '"editorial-v1"'), '"ngobrolin-berita-atas"', '"bincang-berita-atas"'), '"ngobrolin-fakta-angka"', '"bincang-fakta-angka"'), '"tmpl_nk_berita_penuh"', '"tmpl_bincang_berita_penuh"'), '"tmpl_nk_reels_review"', '"tmpl_bincang_reels_review"'), '"tmpl_nk_reels_kenapa"', '"tmpl_bincang_reels_kenapa"'), '"mokultur-kit-hottake"', '"stiker-hottake"'), '"tmpl_mk_reels_cover"', '"tmpl_stiker_reels_cover"'), '"tmpl_nk_berita_atas"', '"tmpl_bincang_berita_atas"'), '"tmpl_nk_fakta_angka"', '"tmpl_bincang_fakta_angka"'), '"mokultur-reels-card"', '"reels-card"'), '"mokultur-quote-card"', '"quote-card"'), '"mokultur-tweet-card"', '"tweet-card"'), '"mokultur-judul-foto"', '"judul-foto"'), '"mokultur-kit-berita"', '"stiker-berita"'), '"mokultur-kit-ulasan"', '"stiker-ulasan"'), '"ngobrolin-peringkat"', '"bincang-peringkat"'), '"mokultur-highlight"', '"highlight-reels"'), '"ngobrolin-carousel"', '"bincang-carousel"'), '"tmpl_nk_peringkat"', '"tmpl_bincang_peringkat"'), '"ngobrolin-kutipan"', '"bincang-kutipan"'), '"ngobrolin-hottake"', '"bincang-hottake"'), '"tmpl_nk_carousel"', '"tmpl_bincang_carousel"'), '"mokultur-reel-v1"', '"reel-v1"'), '"mokultur-kit-kyc"', '"stiker-kyc"'), '"ngobrolin-versus"', '"bincang-versus"'), '"tmpl_mk_hottake"', '"tmpl_stiker_hottake"'), '"tmpl_nk_kutipan"', '"tmpl_bincang_kutipan"'), '"tmpl_nk_hottake"', '"tmpl_bincang_hottake"'), '"ngobrolin-kabar"', '"bincang-kabar"'), '"tmpl_mk_berita"', '"tmpl_stiker_berita"'), '"tmpl_mk_ulasan"', '"tmpl_stiker_ulasan"'), '"tmpl_nk_versus"', '"tmpl_bincang_versus"'), '"mokultur-white"', '"classic-white"'), '"tmpl_nk_kabar"', '"tmpl_bincang_kabar"'), '"mokultur-kit"', '"stiker"'), '"tmpl_mk_kyc"', '"tmpl_stiker_kyc"')
WHERE `input` REGEXP '"(tmpl_mokultur_news_poster_images|mokultur\\-kutipan\\-gambar\\-reel|tmpl_mokultur_fact_card_images|tmpl_mokultur_spotlight_images|mokultur\\-news\\-poster\\-images|tmpl_mokultur_news_new_images|tmpl_mokultur_kutipan_gambar|mokultur\\-fact\\-card\\-images|tmpl_mokultur_cinema_images|tmpl_mokultur_kutipan_reels|mokultur\\-news\\-new\\-images|mokultur\\-spotlight\\-images|mokultur\\-kit\\-reels\\-cover|ngobrolin\\-fakta\\-gelembung|tmpl_mokultur_white_images|tmpl_mokultur_music_lyrics|tmpl_mokultur_single_image|tmpl_mokultur_notes_images|tmpl_mokultur_white_reels|tmpl_carousel_mokultur_v1|mokultur\\-kutipan\\-gambar|ngobrolin\\-dulu\\-sekarang|ngobrolin\\-carousel\\-foto|ngobrolin\\-reels\\-ngobrol|tmpl_mokultur_reels_card|tmpl_mokultur_quote_card|tmpl_mokultur_tweet_card|tmpl_mokultur_judul_foto|mokultur\\-cinema\\-images|mokultur\\-kutipan\\-reels|ngobrolin\\-berita\\-penuh|ngobrolin\\-reels\\-review|ngobrolin\\-reels\\-kenapa|tmpl_mokultur_highlight|tmpl_nk_fakta_gelembung|mokultur\\-white\\-images|mokultur\\-music\\-lyrics|mokultur\\-single\\-image|mokultur\\-notes\\-images|mokultur\\-editorial\\-v1|ngobrolin\\-berita\\-atas|ngobrolin\\-fakta\\-angka|tmpl_video_mokultur_v1|mokultur\\-kit\\-hottake|tmpl_nk_dulu_sekarang|tmpl_nk_carousel_foto|tmpl_nk_reels_ngobrol|mokultur\\-reels\\-card|mokultur\\-quote\\-card|mokultur\\-tweet\\-card|mokultur\\-judul\\-foto|mokultur\\-kit\\-berita|mokultur\\-kit\\-ulasan|tmpl_nk_berita_penuh|tmpl_nk_reels_review|tmpl_nk_reels_kenapa|ngobrolin\\-peringkat|tmpl_mk_reels_cover|tmpl_nk_berita_atas|tmpl_nk_fakta_angka|mokultur\\-highlight|ngobrolin\\-carousel|mokultur\\-reel\\-v1|mokultur\\-kit\\-kyc|ngobrolin\\-kutipan|ngobrolin\\-hottake|tmpl_nk_peringkat|ngobrolin\\-versus|tmpl_nk_carousel|ngobrolin\\-kabar|tmpl_mk_hottake|tmpl_nk_kutipan|tmpl_nk_hottake|mokultur\\-white|tmpl_mk_berita|tmpl_mk_ulasan|tmpl_nk_versus|tmpl_nk_kabar|mokultur\\-kit|tmpl_mk_kyc)"';

SET FOREIGN_KEY_CHECKS = 1;

-- The families' bank names, as in stiker-templates.ts and bincang-templates.ts.
UPDATE `templates` SET `name` = CASE `id`
    WHEN 'tmpl_stiker_berita' THEN 'Stiker · Berita'
    WHEN 'tmpl_stiker_kyc' THEN 'Stiker · Tahukah Kamu'
    WHEN 'tmpl_stiker_ulasan' THEN 'Stiker · Ulasan'
    WHEN 'tmpl_stiker_hottake' THEN 'Stiker · Hot Take'
    WHEN 'tmpl_stiker_reels_cover' THEN 'Stiker · Cover Reels'
    WHEN 'tmpl_bincang_kabar' THEN 'Bincang · Kabar kultur'
    WHEN 'tmpl_bincang_kutipan' THEN 'Bincang · Kutipan'
    WHEN 'tmpl_bincang_hottake' THEN 'Bincang · Hot take'
    WHEN 'tmpl_bincang_peringkat' THEN 'Bincang · Peringkat'
    WHEN 'tmpl_bincang_versus' THEN 'Bincang · Versus'
    WHEN 'tmpl_bincang_carousel' THEN 'Bincang · Carousel'
    WHEN 'tmpl_bincang_berita_penuh' THEN 'Bincang · Berita foto penuh'
    WHEN 'tmpl_bincang_berita_atas' THEN 'Bincang · Berita foto atas'
    WHEN 'tmpl_bincang_fakta_angka' THEN 'Bincang · Fakta + angka'
    WHEN 'tmpl_bincang_fakta_gelembung' THEN 'Bincang · Fakta foto gelembung'
    WHEN 'tmpl_bincang_dulu_sekarang' THEN 'Bincang · Dulu vs sekarang'
    WHEN 'tmpl_bincang_carousel_foto' THEN 'Bincang · Carousel foto'
    WHEN 'tmpl_bincang_reels_review' THEN 'Bincang · Cover Reels review'
    WHEN 'tmpl_bincang_reels_ngobrol' THEN 'Bincang · Cover Reels ngobrol bareng'
    WHEN 'tmpl_bincang_reels_kenapa' THEN 'Bincang · Cover Reels kenapa sih'
    ELSE `name` END
WHERE `id` IN ('tmpl_stiker_berita', 'tmpl_stiker_kyc', 'tmpl_stiker_ulasan', 'tmpl_stiker_hottake', 'tmpl_stiker_reels_cover', 'tmpl_bincang_kabar', 'tmpl_bincang_kutipan', 'tmpl_bincang_hottake', 'tmpl_bincang_peringkat', 'tmpl_bincang_versus', 'tmpl_bincang_carousel', 'tmpl_bincang_berita_penuh', 'tmpl_bincang_berita_atas', 'tmpl_bincang_fakta_angka', 'tmpl_bincang_fakta_gelembung', 'tmpl_bincang_dulu_sekarang', 'tmpl_bincang_carousel_foto', 'tmpl_bincang_reels_review', 'tmpl_bincang_reels_ngobrol', 'tmpl_bincang_reels_kenapa');

-- The bank's brand texts: a workspace takes them from its brand (Brand page) instead.
UPDATE `templates` SET `default_config` = JSON_REMOVE(`default_config`, '$.category', '$.watermark', '$.taglineCopy')
WHERE `id` = 'tmpl_classic_white_reels' AND JSON_VALID(`default_config`) AND JSON_EXISTS(`default_config`, '$.watermark');
UPDATE `templates` SET `default_config` = JSON_REMOVE(`default_config`, '$.category')
WHERE `id` = 'tmpl_reels_card' AND JSON_VALID(`default_config`) AND JSON_EXISTS(`default_config`, '$.category');
UPDATE `templates` SET `default_config` = JSON_REMOVE(`default_config`, '$.editorialStyle.footerText')
WHERE `id` = 'tmpl_single_image' AND JSON_VALID(`default_config`) AND JSON_EXISTS(`default_config`, '$.editorialStyle.footerText');
UPDATE `templates` SET `schema` = REPLACE(REPLACE(`schema`,
    '"default":"Follow @mokultur untuk kurasi kultur pop Jepang lainnya"', '"default":""'),
    '"default":"@mokultur"', '"default":""')
WHERE `id` IN ('tmpl_carousel_editorial_v1', 'tmpl_video_reel_v1');

