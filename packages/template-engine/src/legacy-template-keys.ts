/**
 * Template ids and layout keys (`layoutStyle`) as they were before 9 Dec 2026, when they still
 * named the media Ngomten was first built for. Saved data was moved to the new keys by
 * migration 0049_generic_template_keys.sql; API callers (agents, scripts, a browser tab opened
 * before an update) may still send the old ones, so the API turns them into the new keys.
 */
export const LEGACY_TEMPLATE_KEYS: Readonly<Record<string, string>> = Object.freeze({
  "tmpl_mokultur_white_reels": "tmpl_classic_white_reels",
  "tmpl_mokultur_white_images": "tmpl_classic_white_images",
  "tmpl_mokultur_reels_card": "tmpl_reels_card",
  "tmpl_mokultur_music_lyrics": "tmpl_song_lyrics",
  "tmpl_mokultur_highlight": "tmpl_highlight_reels",
  "tmpl_mokultur_single_image": "tmpl_single_image",
  "tmpl_mokultur_news_poster_images": "tmpl_news_poster_images",
  "tmpl_mokultur_news_new_images": "tmpl_news_new_images",
  "tmpl_mokultur_fact_card_images": "tmpl_fact_card_images",
  "tmpl_mokultur_spotlight_images": "tmpl_spotlight_images",
  "tmpl_mokultur_cinema_images": "tmpl_cinema_images",
  "tmpl_mokultur_notes_images": "tmpl_notes_images",
  "tmpl_mokultur_quote_card": "tmpl_quote_card",
  "tmpl_mokultur_tweet_card": "tmpl_tweet_card",
  "tmpl_mokultur_kutipan_gambar": "tmpl_kutipan_gambar",
  "tmpl_mokultur_kutipan_reels": "tmpl_kutipan_reels",
  "tmpl_mokultur_judul_foto": "tmpl_judul_foto",
  "tmpl_carousel_mokultur_v1": "tmpl_carousel_editorial_v1",
  "tmpl_video_mokultur_v1": "tmpl_video_reel_v1",
  "tmpl_mk_berita": "tmpl_stiker_berita",
  "tmpl_mk_kyc": "tmpl_stiker_kyc",
  "tmpl_mk_ulasan": "tmpl_stiker_ulasan",
  "tmpl_mk_hottake": "tmpl_stiker_hottake",
  "tmpl_mk_reels_cover": "tmpl_stiker_reels_cover",
  "tmpl_nk_kabar": "tmpl_bincang_kabar",
  "tmpl_nk_kutipan": "tmpl_bincang_kutipan",
  "tmpl_nk_hottake": "tmpl_bincang_hottake",
  "tmpl_nk_peringkat": "tmpl_bincang_peringkat",
  "tmpl_nk_versus": "tmpl_bincang_versus",
  "tmpl_nk_carousel": "tmpl_bincang_carousel",
  "tmpl_nk_berita_penuh": "tmpl_bincang_berita_penuh",
  "tmpl_nk_berita_atas": "tmpl_bincang_berita_atas",
  "tmpl_nk_fakta_angka": "tmpl_bincang_fakta_angka",
  "tmpl_nk_fakta_gelembung": "tmpl_bincang_fakta_gelembung",
  "tmpl_nk_dulu_sekarang": "tmpl_bincang_dulu_sekarang",
  "tmpl_nk_carousel_foto": "tmpl_bincang_carousel_foto",
  "tmpl_nk_reels_review": "tmpl_bincang_reels_review",
  "tmpl_nk_reels_ngobrol": "tmpl_bincang_reels_ngobrol",
  "tmpl_nk_reels_kenapa": "tmpl_bincang_reels_kenapa",
  "mokultur-white": "classic-white",
  "mokultur-white-images": "classic-white-images",
  "mokultur-reels-card": "reels-card",
  "mokultur-music-lyrics": "song-lyrics",
  "mokultur-highlight": "highlight-reels",
  "mokultur-single-image": "single-image",
  "mokultur-news-poster-images": "news-poster-images",
  "mokultur-news-new-images": "news-new-images",
  "mokultur-fact-card-images": "fact-card-images",
  "mokultur-spotlight-images": "spotlight-images",
  "mokultur-cinema-images": "cinema-images",
  "mokultur-notes-images": "notes-images",
  "mokultur-quote-card": "quote-card",
  "mokultur-tweet-card": "tweet-card",
  "mokultur-kutipan-gambar": "kutipan-gambar",
  "mokultur-kutipan-gambar-reel": "kutipan-gambar-reel",
  "mokultur-kutipan-reels": "kutipan-reels",
  "mokultur-judul-foto": "judul-foto",
  "mokultur-editorial-v1": "editorial-v1",
  "mokultur-reel-v1": "reel-v1",
  "mokultur-kit-berita": "stiker-berita",
  "mokultur-kit-kyc": "stiker-kyc",
  "mokultur-kit-ulasan": "stiker-ulasan",
  "mokultur-kit-hottake": "stiker-hottake",
  "mokultur-kit-reels-cover": "stiker-reels-cover",
  "ngobrolin-kabar": "bincang-kabar",
  "ngobrolin-kutipan": "bincang-kutipan",
  "ngobrolin-hottake": "bincang-hottake",
  "ngobrolin-peringkat": "bincang-peringkat",
  "ngobrolin-versus": "bincang-versus",
  "ngobrolin-carousel": "bincang-carousel",
  "ngobrolin-berita-penuh": "bincang-berita-penuh",
  "ngobrolin-berita-atas": "bincang-berita-atas",
  "ngobrolin-fakta-angka": "bincang-fakta-angka",
  "ngobrolin-fakta-gelembung": "bincang-fakta-gelembung",
  "ngobrolin-dulu-sekarang": "bincang-dulu-sekarang",
  "ngobrolin-carousel-foto": "bincang-carousel-foto",
  "ngobrolin-reels-review": "bincang-reels-review",
  "ngobrolin-reels-ngobrol": "bincang-reels-ngobrol",
  "ngobrolin-reels-kenapa": "bincang-reels-kenapa",
});

/** The current key for a template id or layout key; any other value comes back unchanged. */
export function upgradeTemplateKey<T>(value: T): T {
  return (typeof value === "string" && Object.prototype.hasOwnProperty.call(LEGACY_TEMPLATE_KEYS, value) ? LEGACY_TEMPLATE_KEYS[value] : value) as T;
}

/** A request body with every string that is an old template id or layout key replaced (deep, new objects). */
export function upgradeTemplateKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => upgradeTemplateKeys(item)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, upgradeTemplateKeys(item)])) as T;
  return upgradeTemplateKey(value);
}
