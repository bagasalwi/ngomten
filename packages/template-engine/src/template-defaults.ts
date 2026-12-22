import { validateEditorialStyleOverrides } from "./editorial-style";
import { REELS_CARD_DEFAULTS, REELS_CARD_FIELDS, isReelsCard, validateReelsCard } from "./reels-card";
import { MUSIC_LYRICS_DEFAULTS, MUSIC_LYRICS_FIELDS, isMusicLyrics, validateMusicLyrics } from "./music-lyrics";
import { HIGHLIGHT_DEFAULTS, HIGHLIGHT_FIELDS, isHighlight, validateHighlight } from "./highlight";
import { MUSIC_LAYOUTS, MUSIC_LAYOUT_DEFAULTS, MUSIC_LAYOUT_FIELDS, MUSIC_OUTPUT_KEYS, isMusicLayout, validateMusicLayout } from "./music-layouts";
import { REELS_DESIGNS, REELS_DESIGN_DEFAULTS, REELS_DESIGN_FIELDS, REELS_OUTPUT_KEYS, isReelsDesign, validateReelsDesign } from "./reels-designs";
import { CLEAN_REELS_SLUG, CLEAN_REEL_DEFAULTS } from "./clean-reels";
import { CLASSIC_WHITE_LAYOUT_KEYS, validateClassicWhiteLayout } from "./classic-white-reels";
import { brandTemplateDefaults, type WorkspaceBrand } from "./brand";
import { dropUnsafeColors } from "./css-safety";
export type TemplateDesignConfig = Record<string, unknown>;

const TEMPLATE_ID_TO_SLUG: Record<string, string> = {
  tmpl_news_poster_images: "news-poster-images",
  tmpl_single_image: "single-image",
  tmpl_quote_card: "quote-card",
  tmpl_tweet_card: "tweet-card",
  tmpl_kutipan_gambar: "kutipan-gambar",
  tmpl_judul_foto: "judul-foto",
  tmpl_stiker_berita: "stiker-berita",
  tmpl_stiker_kyc: "stiker-kyc",
  tmpl_stiker_ulasan: "stiker-ulasan",
  tmpl_stiker_hottake: "stiker-hottake",
  tmpl_stiker_reels_cover: "stiker-reels-cover",
  tmpl_cahaya_berita: "cahaya-berita",
  tmpl_cahaya_berita_kaca: "cahaya-berita-kaca",
  tmpl_cahaya_kyc: "cahaya-kyc",
  tmpl_arcade_berita: "arcade-berita",
  tmpl_bincang_kabar: "bincang-kabar",
  tmpl_bincang_kutipan: "bincang-kutipan",
  tmpl_bincang_hottake: "bincang-hottake",
  tmpl_bincang_peringkat: "bincang-peringkat",
  tmpl_bincang_versus: "bincang-versus",
  tmpl_bincang_carousel: "bincang-carousel",
  tmpl_bincang_berita_penuh: "bincang-berita-penuh",
  tmpl_bincang_berita_atas: "bincang-berita-atas",
  tmpl_bincang_fakta_angka: "bincang-fakta-angka",
  tmpl_bincang_fakta_gelembung: "bincang-fakta-gelembung",
  tmpl_bincang_dulu_sekarang: "bincang-dulu-sekarang",
  tmpl_bincang_carousel_foto: "bincang-carousel-foto",
  tmpl_bincang_reels_review: "bincang-reels-review",
  tmpl_bincang_reels_ngobrol: "bincang-reels-ngobrol",
  tmpl_bincang_reels_kenapa: "bincang-reels-kenapa",

  tmpl_cinema_images: "cinema-images",
  tmpl_notes_images: "notes-images",
  tmpl_reels_card: "reels-card",
  tmpl_song_lyrics: "song-lyrics",
  tmpl_highlight_reels: "highlight-reels",
  tmpl_classic_white_reels: "classic-white",
  tmpl_kutipan_reels: "kutipan-reels",
  tmpl_classic_white_images: "classic-white-images",
  tmpl_spotlight_images: "spotlight-images",
  tmpl_news_new_images: "news-new-images",
  tmpl_fact_card_images: "fact-card-images",
  tmpl_ranking_list_images: "ranking-list-images",
  tmpl_pop_culture_spotlight_reels: "pop-culture-spotlight",
  tmpl_culture_collage_reels: "culture-collage",
  tmpl_news_headline_atas: "berita-headline-atas",
  tmpl_news_breaking_bar: "breaking-news-bar",
  tmpl_news_split_card: "split-editorial",
  tmpl_news_cinematic: "fullscreen-cinematic",
  tmpl_news_post_portrait: "berita-post-portrait",
  tmpl_carousel_editorial_v1: "editorial-v1",
  tmpl_video_reel_v1: "reel-v1",
  ...Object.fromEntries(MUSIC_LAYOUTS.map((layout) => [layout.id, layout.slug])),
  ...Object.fromEntries(REELS_DESIGNS.map((design) => [design.id, design.slug])),
};

export const TEMPLATE_DESIGN_DEFAULTS: Record<string, TemplateDesignConfig> = {
  "single-image": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", editorialStyle: { headline: { fontSize: 64, fontWeight: 700, color: "#FAF4E3", autoFit: true }, category: { fontSize: 30, backgroundColor: "#F1FF32", color: "#000000" }, byline: { fontSize: 26 }, source: { fontSize: 16 }, backgroundColor: "#13151B", photoHeight: 58, gradientStrength: 60, sourceGap: 16, bylineGap: 56, logoPlacement: "inline", logoVariant: "mokultur" } },
  "bincang-kabar": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "kabar", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-kutipan": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "kutipan", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-hottake": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "hottake", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-peringkat": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "peringkat", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-versus": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "versus", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-carousel": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "carousel", editorialStyle: { nkLayout: "carousel", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } } },
  "bincang-berita-penuh": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "berita-penuh", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-berita-atas": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "berita-atas", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-fakta-angka": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "fakta-angka", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-fakta-gelembung": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "fakta-gelembung", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-dulu-sekarang": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { nkLayout: "dulu-sekarang", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-carousel-foto": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "carousel", editorialStyle: { nkLayout: "carousel-foto", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-reels-review": { width: 1080, height: 1920, aspectRatio: "9:16", imageMode: "single", editorialStyle: { nkLayout: "reels-review", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-reels-ngobrol": { width: 1080, height: 1920, aspectRatio: "9:16", imageMode: "single", editorialStyle: { nkLayout: "reels-ngobrol", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  "bincang-reels-kenapa": { width: 1080, height: 1920, aspectRatio: "9:16", imageMode: "single", editorialStyle: { nkLayout: "reels-kenapa", nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } } },
  // Kutipan + Gambar and Judul Foto (clean.ts): the layout and the workspace logo choice.
  "kutipan-gambar": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", editorialStyle: { cleanLayout: "kutipan", logoVariant: "mokultur", headline: { autoFit: true } } },
  "judul-foto": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", editorialStyle: { cleanLayout: "judul-foto", logoVariant: "mokultur", headline: { autoFit: true } } },
  // The Stiker kit (stiker.ts): layout, rubrik tag, theme, logo and emphasis in mk* keys.
  "stiker-berita": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { mkLayout: "berita", mkRubrik: "berita", mkTheme: "kertas", mkLogo: "auto", mkEmphasis: "auto", headline: { autoFit: true } } },
  "stiker-kyc": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "carousel", editorialStyle: { mkLayout: "kyc", mkRubrik: "kyc", mkTheme: "kertas", mkLogo: "auto", mkEmphasis: "auto", headline: { autoFit: true } } },
  "stiker-ulasan": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { mkLayout: "ulasan", mkRubrik: "ulasan", mkTheme: "kertas", mkLogo: "auto", mkEmphasis: "auto", headline: { autoFit: true } } },
  "stiker-hottake": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { mkLayout: "hottake", mkRubrik: "hottake", mkTheme: "tinta", mkLogo: "auto", mkEmphasis: "auto", headline: { autoFit: true } } },
  "stiker-reels-cover": { width: 1080, height: 1920, aspectRatio: "9:16", imageMode: "single", editorialStyle: { mkLayout: "reels", mkRubrik: "berita", mkTheme: "kertas", mkLogo: "auto", mkEmphasis: "auto", headline: { autoFit: true } } },
  // Cahaya (cahaya.ts): layout, dark or light, rubrik and logo in ch* keys; Arcade (arcade.ts): ar* keys.
  "cahaya-berita": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { chLayout: "berita", chTheme: "gelap", chRubrik: "berita", chLogo: "auto", headline: { autoFit: true } } },
  "cahaya-berita-kaca": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { chLayout: "kaca", chTheme: "gelap", chRubrik: "berita", chLogo: "auto", headline: { autoFit: true } } },
  "cahaya-kyc": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "carousel", editorialStyle: { chLayout: "kyc", chTheme: "gelap", chRubrik: "kyc", chLogo: "auto", headline: { autoFit: true } } },
  "arcade-berita": { width: 1080, height: 1440, aspectRatio: "3:4", imageMode: "single", editorialStyle: { arLayout: "dialog", arRubrik: "berita", headline: { autoFit: true } } },
  "quote-card": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", editorialStyle: { headline: { fontFamily: "space-grotesk", fontSize: 56, fontWeight: 700, color: "#000000", backgroundColor: "#F2FF3A", autoFit: true }, source: { fontFamily: "space-grotesk", fontSize: 34, fontWeight: 600, color: "#000000", backgroundColor: "#FFD45E" }, backgroundColor: "#000000", photoHeight: 62, gradientStrength: 70, logoPlacement: "top", logoPosition: "center", logoVariant: "dual", footerType: "official-socials" } },
  "tweet-card": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", editorialStyle: { headline: { fontFamily: "inter", fontSize: 46, fontWeight: 400, autoFit: true }, backgroundColor: "#0F1419", tweetTheme: "light", tweetStats: true, logoPosition: "center", footerType: "official-socials" } },
  "news-poster-images": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", editorialStyle: { headline: { fontSize: 72 }, summary: { fontSize: 27 }, category: { fontSize: 22 }, source: { fontSize: 15 } } },
  "cinema-images": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", editorialStyle: { headline: { fontSize: 64, fontWeight: 700, color: "#FAF4E3", autoFit: true }, category: { backgroundColor: "#F1FF32" }, backgroundColor: "#13151B", mediaRadius: 20 } },
  "notes-images": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", editorialStyle: { headline: { fontFamily: "georgia", fontSize: 72, fontWeight: 400, color: "#22211F", autoFit: true }, category: { backgroundColor: "#DED3BD", color: "#22211F" }, source: { color: "#57534E" }, backgroundColor: "#F2EDE3", mediaRadius: 0 } },
  "reels-card": REELS_CARD_DEFAULTS,
  // Song text, credit and lyrics are per output; only the design is a template default.
  "song-lyrics": Object.fromEntries(Object.entries(MUSIC_LYRICS_DEFAULTS).filter(([key]) => !["songTitle", "songArtist", "songAlbum", "creditLine", "lyrics", "lyricsOffsetSeconds"].includes(key))),
  // Music layouts: like Music, song, credit, lyrics and per-output texts are not template defaults.
  ...Object.fromEntries(MUSIC_LAYOUTS.map((layout) => [layout.slug, Object.fromEntries(Object.entries(MUSIC_LAYOUT_DEFAULTS[layout.kind]).filter(([key]) => !(MUSIC_OUTPUT_KEYS as readonly string[]).includes(key)))])),
  // Reels Quote / Compare / Facts: quotes, media B, headlines and facts are per output.
  ...Object.fromEntries(REELS_DESIGNS.map((design) => [design.slug, Object.fromEntries(Object.entries(REELS_DESIGN_DEFAULTS[design.kind]).filter(([key]) => !REELS_OUTPUT_KEYS[design.kind].includes(key)))])),
  // Headline and label text are per output; the design (and the partner logo) is a template default.
  // Kutipan + Gambar as a reel: a new output starts in its layout (clean-reels.ts).
  "kutipan-reels": { width: 1080, height: 1920, ...CLEAN_REEL_DEFAULTS },
  "highlight-reels": Object.fromEntries(Object.entries(HIGHLIGHT_DEFAULTS).filter(([key]) => !["headline", "labelLine1", "labelLine2"].includes(key))),
  "classic-white": {
    width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: "classic-white",
    category: "Anime", categoryBg: "#F1FF32", categoryColor: "#000000",
    headlineBg: "transparent", headlineColor: "#000000", headlineSize: 64,
    headlineLineHeight: 1.14, headlineLetterSpacing: -3, subtitleColor: "#475569",
    mediaFit: "contain", mediaScale: 1.5, mediaOffsetY: 0, blurIntensity: 0,
    logoType: "dual", logoScale: 0.8, logoPosition: "center", badgeScale: 1,
    watermarkScale: 1, showSubtitle: false, footerType: "official-socials",
  },
  "split-editorial": {
    width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: "split",
    category: "ANALISIS & TAFSIR", categoryBg: "#2563EB", categoryColor: "#FFFFFF",
    headlineBg: "transparent", headlineColor: "#FFFFFF", headlineSize: 60,
    headlineLineHeight: 1.05, headlineLetterSpacing: -0.8, subtitleColor: "#94A3B8",
    mediaFit: "blur-backdrop", mediaScale: 1.4, mediaOffsetY: -180, blurIntensity: 20,
    logoType: "mokultur", logoScale: 0.8, logoPosition: "right", badgeScale: 1,
    watermarkScale: 1, showSubtitle: true,
    footerType: "text", cardBg: "#0F172A", cardOffsetY: 0,
  },
  "pop-culture-spotlight": { layoutStyle: "pop-culture-spotlight", width: 1080, height: 1920, aspectRatio: "9:16", variantId: "classic", category: "Pop culture" },
  "culture-collage": { layoutStyle: "culture-collage", width: 1080, height: 1920, aspectRatio: "9:16", variantId: "classic", category: "Pop culture" },
  "classic-white-images": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", variantId: "classic" },
  "spotlight-images": { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", variantId: "classic" },
  "fact-card-images": {
    width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", variantId: "classic",
    editorialStyle: {
      headline: { fontFamily: "inter", fontSize: 58, fontWeight: 800, color: "#050505", lineHeight: 1.08, letterSpacing: -1.2, textAlign: "left" },
      category: { fontFamily: "inter", fontSize: 22, fontWeight: 900, color: "#000000", backgroundColor: "#F1FF32", textAlign: "left" },
      source: { fontFamily: "inter", fontSize: 16, fontWeight: 500, color: "#555555", textAlign: "left" },
      logoScale: 1, logoVisible: true, logoPosition: "left",
    },
  },
  // Ranking List (ranking-list.ts): rows and texts are per output; the format and look are defaults.
  "ranking-list-images": {
    width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", variantId: "classic",
    editorialStyle: { rankingFormat: "4:5", rankingRowGap: 14, rankingDarken: 70, rankingDesaturate: 45, rankingValueStyle: "outline", rankingValueFont: "rounded", rankingTitleFont: "condensed", rankingLogos: "dual" },
  },
  "news-new-images": {
    width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", variantId: "classic",
    editorialStyle: {
      headline: { fontFamily: "inter", fontWeight: 900, color: "#050505", lineHeight: 1.05, letterSpacing: -1.8, textAlign: "center", autoFit: true },
      category: { fontFamily: "inter", fontSize: 20, fontWeight: 900, color: "#000000", backgroundColor: "#F1FF32", textAlign: "center" },
      source: { fontFamily: "inter", fontSize: 18, fontWeight: 500, color: "#333333", textAlign: "center" },
      logoScale: 1,
      logoVisible: true,
      logoPosition: "center",
    },
  },
};

export const TEMPLATE_DEFAULT_KEYS = [
  ...REELS_CARD_FIELDS.filter(f => !["mediaOffsetX", "mediaDuration"].includes(f.key)).map(f => f.key),
  "cardVisible", "cardStartSeconds", "cardDurationSeconds",
  "width", "height", "aspectRatio", "layoutStyle", "variantId", "categoryBg", "categoryColor",
  "headlineBg", "headlineColor", "headlineSize", "headlineLineHeight", "headlineLetterSpacing",
  "subtitleColor", "mediaFit", "mediaScale", "mediaOffsetY", "blurIntensity", "logoType",
  "customLogoUrl", "logoScale", "logoPosition", "badgeScale", "watermarkScale", "showSubtitle",
  "footerType", "customFooterUrl", "cardBg", "cardOffsetY", "editorialStyle",
  ...MUSIC_LYRICS_FIELDS.filter(f => f.key !== "mediaDuration").map(f => f.key),
  "badge", "lyricsVisible", "lyricsKaraoke", "lyricsShowRomanized", "lyricsShowTranslation",
  ...HIGHLIGHT_FIELDS.filter(f => !["mediaOffsetX", "mediaOffsetY", "mediaDuration"].includes(f.key)).map(f => f.key),
  "partnerLogoUrl",
  // Music layouts: their design fields (positions and sizes included, as Classic White's), the lyric font and toggles.
  ...[...new Set(MUSIC_LAYOUTS.flatMap((layout) => MUSIC_LAYOUT_FIELDS[layout.kind].filter((f) => f.key !== "mediaDuration").map((f) => f.key)))],
  "lyricsFontFamily", "lyricsKaraokeRomanized", "lyricsRomanizedItalic",
  // Reels Quote / Compare / Facts: their design fields (positions and sizes included).
  ...[...new Set(REELS_DESIGNS.flatMap((design) => REELS_DESIGN_FIELDS[design.kind].filter((f) => f.key !== "mediaDuration").map((f) => f.key)))],
  // Classic White element positions and the source size are design, like the Reels Card's
  // cardX/logoX; mediaOffsetX stays per output (excluded above for the same reason).
  ...CLASSIC_WHITE_LAYOUT_KEYS.filter(key => key !== "mediaOffsetX"),
  // Kutipan + Gambar as a reel: its page, logo and video box (the texts stay per output).
  "backgroundColor", "logoVariant", "quoteMarks", "mediaShape", "mediaTop", "mediaHeight", "mediaRadius", "mediaBorder",
] as const;

export function templateSlug(templateIdOrSlug?: string): string | undefined {
  if (!templateIdOrSlug) return undefined;
  return TEMPLATE_ID_TO_SLUG[templateIdOrSlug] || templateIdOrSlug;
}

export function templateIdForSlug(slug: string): string | undefined {
  return Object.entries(TEMPLATE_ID_TO_SLUG).find(([, value]) => value === slug)?.[0];
}

export function getBuiltInTemplateDefaults(templateIdOrSlug?: string): TemplateDesignConfig {
  const slug = templateSlug(templateIdOrSlug);
  return slug ? { ...(TEMPLATE_DESIGN_DEFAULTS[slug] || {}) } : {};
}

/**
 * Code defaults, then the workspace brand's texts for this template (brandTemplateDefaults:
 * category, watermark, tagline, music badge), then the stored (workspace) default, then explicit values.
 */
export function resolveTemplateConfig(templateIdOrSlug: string | undefined, stored?: TemplateDesignConfig, explicit?: TemplateDesignConfig, brand?: WorkspaceBrand): TemplateDesignConfig {
  // Stored and explicit configs go into renderer HTML: colours that are not hex fall back to the template's.
  return { ...getBuiltInTemplateDefaults(templateIdOrSlug), ...(brand ? brandTemplateDefaults(templateSlug(templateIdOrSlug), brand) : {}), ...dropUnsafeColors(stored), ...dropUnsafeColors(explicit) };
}

/** Colour keys left empty ("") mean "not set": they keep the template's own colour. */
const isEmptyColor = (key: string, value: unknown) => value === "" && /(Bg|Color)$/.test(key);

export function pickTemplateDefaultConfig(config: TemplateDesignConfig): TemplateDesignConfig {
  const picked: TemplateDesignConfig = {};
  for (const key of TEMPLATE_DEFAULT_KEYS) {
    if (config[key] !== undefined && !isEmptyColor(key, config[key])) picked[key] = config[key];
  }
  return picked;
}

function finiteInRange(value: unknown, min: number, max: number): boolean {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

export function validateTemplateDefaultConfig(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "config must be an object";
  const value = input as TemplateDesignConfig;
  if (isReelsCard(value.layoutStyle)) { const issue = validateReelsCard(value); if (issue) return issue; }
  if (isMusicLyrics(value.layoutStyle)) { const issue = validateMusicLyrics(value); if (issue) return issue; }
  if (isHighlight(value.layoutStyle)) { const issue = validateHighlight(value); if (issue) return issue; }
  if (isMusicLayout(value.layoutStyle)) { const issue = validateMusicLayout(value); if (issue) return issue; }
  if (isReelsDesign(value.layoutStyle)) { const issue = validateReelsDesign(value); if (issue) return issue; }
  { const issue = validateClassicWhiteLayout(value); if (issue) return issue; }
  for (const key of Object.keys(value)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return "unsupported config key";
  }
  if (value.cardBg !== undefined && value.cardBg !== "" && (typeof value.cardBg !== "string" || !/^#[0-9a-f]{6}$/i.test(value.cardBg))) return "Warna kartu (cardBg) harus kode heks enam digit, misalnya #0F172A.";
  const enumFields: Record<string, string[]> = {
    aspectRatio: ["9:16", "4:5", "1:1"],
    mediaFit: ["contain", "cover", "blur-backdrop"],
    layoutStyle: ["reels-card", "song-lyrics", "highlight-reels", ...MUSIC_LAYOUTS.map((layout) => layout.slug), ...REELS_DESIGNS.map((design) => design.slug), CLEAN_REELS_SLUG, "headline-top", "breaking-bottom", "split", "cinematic", "classic-white", "pop-culture-spotlight", "culture-collage"],
    logoType: ["dual", "mokultur", "ngobrolin", "custom", "none"],
    logoPosition: ["left", "center", "right"],
    footerType: ["official-socials", "logo-single", "text", "custom", "none"],
  };
  for (const [key, allowed] of Object.entries(enumFields)) {
    if (value[key] !== undefined && !allowed.includes(String(value[key]))) return `${key} has an unsupported value`;
  }
  for (const key of ["categoryBg", "categoryColor", "headlineColor", "subtitleColor"]) {
    if (value[key] !== undefined && (typeof value[key] !== "string" || (!/^#[0-9a-f]{6}$/i.test(value[key]) && value[key] !== "transparent"))) return `${key} must be a hex color`;
  }
  for (const key of ["headlineSize", "headlineLineHeight", "headlineLetterSpacing", "mediaScale", "mediaOffsetY", "cardOffsetY", "blurIntensity", "badgeScale", "logoScale", "watermarkScale"]) {
    if (value[key] !== undefined && !Number.isFinite(Number(value[key]))) return `${key} must be numeric`;
  }
  if (value.headlineSize !== undefined && !finiteInRange(value.headlineSize, 10, 140)) return "headlineSize is out of range";
  if (value.headlineLineHeight !== undefined && !finiteInRange(value.headlineLineHeight, 0.8, 2)) return "headlineLineHeight is out of range";
  if (value.headlineLetterSpacing !== undefined && !finiteInRange(value.headlineLetterSpacing, -6, 10)) return "headlineLetterSpacing is out of range";
  if (value.mediaScale !== undefined && !finiteInRange(value.mediaScale, 0.35, 2)) return "mediaScale is out of range";
  if (value.cardOffsetY !== undefined && !finiteInRange(value.cardOffsetY, -240, 240)) return "cardOffsetY is out of range";
  if (value.editorialStyle !== undefined && (typeof value.editorialStyle !== "object" || Array.isArray(value.editorialStyle))) return "editorialStyle must be an object";
  if (value.editorialStyle !== undefined) { const issue = validateEditorialStyleOverrides(value.editorialStyle); if (issue) return `editorialStyle: ${issue}`; }
  return null;
}
