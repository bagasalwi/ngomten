/**
 * Easy mode ("Mode mudah"): per template, the few fields a creator should touch, with labels and
 * limits. The easy review page renders exactly these, in this order; everything else (colours,
 * fonts, positions, footer…) stays on the workspace's template default and brand, and is changed
 * in the full editor ("Edit lanjutan").
 *
 * Video templates edit the output config; image templates edit the slide content. For slides,
 * `headline` and `summary` are logical keys: they map onto the slide type's own text keys
 * (title/subtitle on a cover, heading/body on a text slide…), see easySlideKey().
 * A template without a declaration falls back to headline + caption (EASY_FALLBACK_FIELDS).
 * Browser-safe: used by the web UI and the unit tests.
 */
import { HIGHLIGHT_ID, HIGHLIGHT_TEXT_LIMITS } from "./highlight";
import { MUSIC_LYRICS_ID } from "./music-lyrics";
import { MUSIC_LAYOUTS, MUSIC_LAYOUT_TEXT_LIMITS, type MusicLayoutKind } from "./music-layouts";
import { REELS_CARD_ID } from "./reels-card";
import { REELS_COMPARE_ID, REELS_FACTS_ID, REELS_QUOTE_ID, REELS_TEXT_LIMITS } from "./reels-designs";
import { CLASSIC_WHITE_REELS_ID, CLASSIC_WHITE_SIZES } from "./classic-white-reels";
import { IMAGE_DESIGNS } from "./editorial-designs";
import { RANKING_TEXT_LIMITS } from "./ranking-list";

/** "ranking": the Ranking List rows (image, title, pill, value per row), drawn by the page's own editor. */
export type EasyFieldKind = "text" | "textarea" | "toggle" | "framing" | "image" | "facts" | "ranking";

/** A one-tap media size for Classic White: a mediaScale, or the template default ("default"). */
export interface EasyFramingPreset { id: string; label: string; hint: string; mediaScale: number | "default" }

export interface EasyField {
  /** Output config key (video) or slide content key (image; "headline"/"summary" are logical, see easySlideKey). */
  key: string;
  label: string;
  kind: EasyFieldKind;
  /** Character limit for text kinds (enforced by the input, checked against the template validators in tests). */
  maxLength?: number;
  rows?: number;
  placeholder?: string;
  hint?: string;
  /** Supports **bold** emphasis (the input offers a "Tebalkan" button). */
  bold?: boolean;
  /** Boolean key shown as a "Tampilkan" switch next to the text; the text shows only while it is on. */
  toggleKey?: string;
  /** The toggle's value when the key is unset. */
  toggleDefault?: boolean;
  /** Offers the AI caption's headline or copyright line as a one-tap suggestion. */
  suggest?: "headline" | "copyright";
  /** Canvas element this field edits (Classic White), so focusing it selects the element in the preview. */
  part?: "headline" | "badge" | "source" | "media";
  /** Framing presets (kind "framing"). */
  presets?: readonly EasyFramingPreset[];
}

export interface EasyTemplateFields {
  /** Where the values live: the output config (video) or the slide content (image). */
  target: "config" | "slide";
  fields: readonly EasyField[];
  /** False when the template has no declaration and uses the fallback. */
  declared: boolean;
}

export const EASY_TEXT_LIMITS = { headline: 200, category: 60, source: 160, summary: 400, author: 80, facts: 400 } as const;

/** Classic White video sizes: the template default (full width), medium and small. */
export const CLASSIC_WHITE_FRAMING: readonly EasyFramingPreset[] = [
  { id: "default", label: "Penuh", hint: "Ukuran bawaan template", mediaScale: "default" },
  { id: "medium", label: "Sedang", hint: "Video sedikit lebih kecil", mediaScale: 0.9 },
  { id: "small", label: "Kecil", hint: "Lebih banyak ruang untuk judul", mediaScale: 0.7 },
];

const headline = (extra: Partial<EasyField> = {}): EasyField => ({
  key: "headline", label: "Judul", kind: "textarea", rows: 3, maxLength: EASY_TEXT_LIMITS.headline, bold: true, suggest: "headline",
  placeholder: "Tulis judul di sini", hint: "Tulis **kata** untuk menebalkan.", ...extra,
});
const category = (extra: Partial<EasyField> = {}): EasyField => ({
  key: "category", label: "Kategori", kind: "text", maxLength: EASY_TEXT_LIMITS.category, placeholder: "Contoh: Anime, Event", hint: "Pisahkan dengan koma.", ...extra,
});
const source = (extra: Partial<EasyField> = {}): EasyField => ({
  key: "source", label: "Sumber", kind: "text", maxLength: EASY_TEXT_LIMITS.source, suggest: "copyright", placeholder: "© Pemilik karya / sumber media", ...extra,
});
const summary = (extra: Partial<EasyField> = {}): EasyField => ({
  key: "subtitle", label: "Ringkasan", kind: "textarea", rows: 3, maxLength: EASY_TEXT_LIMITS.summary, placeholder: "Satu atau dua kalimat penjelas", ...extra,
});

/**
 * The music layouts: the song (used to Generate lirik), the credit, and each design's own texts.
 * Lyrics, romaji and translations are edited in the full editor (translations are typed by hand).
 */
function musicLayoutEasyFields(kind: MusicLayoutKind): EasyField[] {
  const song: EasyField = { key: "songTitle", label: "Judul lagu", kind: "text", maxLength: 200, placeholder: "Contoh: Fatima", hint: "Dipakai untuk Generate lirik: isi judul resmi lagu saja, bukan judul berita." };
  const artist: EasyField = { key: "songArtist", label: "Artis", kind: "text", maxLength: 200, placeholder: "Contoh: Kanako Itou" };
  const credit: EasyField = { key: "creditLine", label: "Kredit lagu", kind: "text", maxLength: 240, placeholder: "© Label · Lirik: LRCLIB", hint: "Wajib diisi sebelum render." };
  const lyrics: EasyField = { key: "lyricsVisible", label: "Tampilkan lirik", kind: "toggle", toggleDefault: true };
  const extra: Record<MusicLayoutKind, EasyField[]> = {
    "now-playing": [],
    "big-lyrics": [],
    vinyl: [{ key: "cardTitle", label: "Judul atas (opsional)", kind: "text", maxLength: 200, bold: true, placeholder: "Contoh: Opening yang bikin **merinding**", hint: "Tulis **kata** untuk menyorot." }],
    "anime-credit": [
      { key: "seriesName", label: "Judul anime / seri", kind: "text", maxLength: MUSIC_LAYOUT_TEXT_LIMITS.seriesName, placeholder: "Contoh: Steins;Gate 0" },
      { key: "originalTitle", label: "Judul asli lagu (opsional)", kind: "text", maxLength: MUSIC_LAYOUT_TEXT_LIMITS.originalTitle, placeholder: "Contoh: ファティマ", hint: "Ditulis vertikal di kanan. Kosongkan untuk memakai judul lagu." },
    ],
    "lyric-meaning": [
      { key: "cardTitle", label: "Judul (opsional)", kind: "text", maxLength: 200, bold: true, placeholder: "Lagu **Fatima** dari **Kanako Itou**", hint: "Kosongkan untuk memakai \"Lagu (judul) dari (artis)\". Tulis **kata** untuk menebalkan." },
      { key: "note", label: "Catatan (opsional)", kind: "textarea", rows: 3, maxLength: MUSIC_LAYOUT_TEXT_LIMITS.note, placeholder: "Konteks adegan atau makna baris ini" },
    ],
  };
  return [song, artist, ...extra[kind], credit, lyrics];
}

/** Video templates (output config). */
const VIDEO_FIELDS: Record<string, readonly EasyField[]> = {
  [CLASSIC_WHITE_REELS_ID]: [
    headline({ part: "headline" }),
    category({ part: "badge" }),
    source({ part: "source", label: "Kredit sumber" }),
    { key: "mediaScale", label: "Ukuran video", kind: "framing", part: "media", presets: CLASSIC_WHITE_FRAMING, hint: "Geser atau tarik sudut video di preview untuk mengatur sendiri." },
  ],
  [REELS_CARD_ID]: [
    headline(),
    category(),
    summary({ label: "Subjudul", toggleKey: "showSubtitle", toggleDefault: false }),
    source({ label: "Kredit", toggleKey: "showSource", toggleDefault: true }),
  ],
  [HIGHLIGHT_ID]: [
    headline({ maxLength: HIGHLIGHT_TEXT_LIMITS.headline, hint: "Setiap baris tampil di kotak sendiri. Tulis **kata** untuk menebalkan.", placeholder: "Baris pertama\nBaris kedua" }),
    { key: "labelLine1", label: "Label baris 1 · artis", kind: "text", maxLength: HIGHLIGHT_TEXT_LIMITS.labelLine1, placeholder: "Contoh: Frederic" },
    { key: "labelLine2", label: "Label baris 2 · lagu", kind: "text", maxLength: HIGHLIGHT_TEXT_LIMITS.labelLine2, placeholder: "Contoh: Oddloop", hint: "Kosongkan kedua baris untuk menyembunyikan label." },
  ],
  [MUSIC_LYRICS_ID]: [
    { key: "songTitle", label: "Judul lagu", kind: "text", maxLength: 200, placeholder: "Contoh: Oddloop", hint: "Dipakai untuk Generate lirik: isi judul resmi lagu saja, bukan judul berita." },
    { key: "songArtist", label: "Artis", kind: "text", maxLength: 200, placeholder: "Contoh: Frederic" },
    { key: "cardTitle", label: "Judul di kartu (opsional)", kind: "text", maxLength: 200, placeholder: "Kosongkan untuk memakai judul lagu", hint: "Teks besar di kartu lagu, misalnya judul berita." },
    { key: "creditLine", label: "Kredit lagu", kind: "text", maxLength: 240, placeholder: "© Label · Lirik: LRCLIB", hint: "Wajib diisi sebelum render." },
    { key: "lyricsVisible", label: "Tampilkan lirik", kind: "toggle", toggleDefault: true },
  ],
  ...Object.fromEntries(MUSIC_LAYOUTS.map((layout) => [layout.id, musicLayoutEasyFields(layout.kind)])),
  // Reels Quote / Compare / Facts: their texts. Picking a subtitle line, media B and the AI drafts are in the full editor.
  [REELS_QUOTE_ID]: [
    { key: "quoteText", label: "Kutipan", kind: "textarea", rows: 3, maxLength: REELS_TEXT_LIMITS.quoteText, placeholder: "Contoh: Kalau besok kota ini hilang, aku mau mengingat senjanya.", hint: "Tulis **kata** untuk warna sorotan. Pilih baris dari subtitle di Edit lanjutan agar kutipan muncul kata demi kata." },
    { key: "quoteSubtext", label: "Teks tambahan (opsional)", kind: "text", maxLength: REELS_TEXT_LIMITS.quoteSubtext, placeholder: "Contoh: Sumber: Crunchyroll · Frieren", hint: "Tampil tepat di bawah kutipan." },
    { key: "quoteOriginal", label: "Baris asli (opsional)", kind: "textarea", rows: 2, maxLength: REELS_TEXT_LIMITS.quoteOriginal, placeholder: "Contoh: 明日この街が消えても、夕焼けだけは覚えていたい。" },
    { key: "quoteCharacter", label: "Karakter", kind: "text", maxLength: REELS_TEXT_LIMITS.quoteCharacter, placeholder: "Contoh: Aoi" },
    { key: "quoteSeries", label: "Seri", kind: "text", maxLength: REELS_TEXT_LIMITS.quoteSeries, placeholder: "Contoh: Kota Senja" },
    { key: "quoteEpisode", label: "Episode (opsional)", kind: "text", maxLength: REELS_TEXT_LIMITS.quoteEpisode, placeholder: "Contoh: 7" },
  ],
  [REELS_COMPARE_ID]: [
    headline({ maxLength: REELS_TEXT_LIMITS.headline, placeholder: "Contoh: Trailer 1 vs Trailer 2: **apa yang berubah?**", hint: "Tulis **kata** untuk menyorot." }),
    { key: "labelA", label: "Label media A", kind: "text", maxLength: REELS_TEXT_LIMITS.labelA, placeholder: "TRAILER 1" },
    { key: "labelB", label: "Label media B", kind: "text", maxLength: REELS_TEXT_LIMITS.labelB, placeholder: "TRAILER 2", hint: "Media B dipilih atau diunggah di Edit lanjutan (Media & Gaya)." },
    { key: "caption", label: "Keterangan", kind: "text", maxLength: REELS_TEXT_LIMITS.caption, placeholder: "Contoh: Palet warna lebih gelap, suasana kota jadi malam hari." },
  ],
  [REELS_FACTS_ID]: [
    { key: "factLabel", label: "Label badge", kind: "text", maxLength: REELS_TEXT_LIMITS.factLabel, placeholder: "FAKTA", hint: "Tampil sebagai \"FAKTA #1\", \"FAKTA #2\", dan seterusnya." },
    { key: "facts", label: "Fakta", kind: "facts", hint: "2–5 fakta. Setiap fakta wajib punya sumber sebelum render." },
    { key: "showDots", label: "Titik posisi fakta", kind: "toggle", toggleDefault: true },
  ],
  tmpl_pop_culture_spotlight_reels: [headline(), category(), summary({ toggleKey: "showSubtitle", toggleDefault: true }), source()],
  tmpl_culture_collage_reels: [headline(), category(), summary({ toggleKey: "showSubtitle", toggleDefault: true }), source()],
};

const imageField = (label = "Gambar"): EasyField => ({ key: "image", label, kind: "image", hint: "Klik gambar lain untuk mengganti." });
const badge = (extra: Partial<EasyField> = {}) => category({ key: "badge", ...extra });
const slideHeadline = (extra: Partial<EasyField> = {}) => headline({ suggest: "headline", ...extra });
const slideSource = () => source();
const slideSummary = (extra: Partial<EasyField> = {}) => summary({ key: "summary", ...extra });

/** Image templates (slide content), by design. */
const IMAGE_FIELDS_BY_DESIGN: Record<string, readonly EasyField[]> = {
  classic: [imageField(), badge(), slideHeadline(), slideSource()],
  spotlight: [imageField(), badge(), slideHeadline(), slideSource()],
  "news-new": [imageField("Gambar utama"), badge({ label: "Sorotan" }), slideHeadline(), slideSummary(), slideSource()],
  "fact-card": [imageField(), badge(), slideHeadline(), { key: "facts", label: "Fakta", kind: "textarea", rows: 4, maxLength: EASY_TEXT_LIMITS.facts, placeholder: "Judul: …\nStudio: …\nTayang: …", hint: "Satu fakta per baris: Label: Isi." }, slideSource()],
  cinema: [imageField(), badge(), slideHeadline(), slideSummary(), slideSource()],
  notes: [imageField(), badge(), slideHeadline(), slideSummary(), slideSource()],
  "news-poster": [imageField(), badge(), slideHeadline(), slideSummary(), slideSource()],
  "single-image": [imageField(), badge(), slideHeadline(), slideSource(), { key: "author", label: "Byline", kind: "text", maxLength: EASY_TEXT_LIMITS.author, toggleKey: "showByline", toggleDefault: true, placeholder: "Nama penulis" }],
  // The list's name and subtitle line, then its rows. Fonts, logos, credits and the format are in "Edit lanjutan".
  "ranking-list": [
    { key: "headline", label: "Judul daftar", kind: "textarea", rows: 2, maxLength: RANKING_TEXT_LIMITS.title, bold: true, placeholder: "WEEKLY ANIME RATING", hint: "Tulis **kata** untuk warna aksen." },
    { key: "summary", label: "Subjudul", kind: "text", maxLength: RANKING_TEXT_LIMITS.subtitle, placeholder: "WEEK 3 • SPRING • APRIL 13-19, 2026 • IMDb", hint: "Pisahkan bagian dengan •" },
    { key: "rows", label: "Baris", kind: "ranking", hint: "Pilih gambar, judul, label dan nilai setiap baris." },
  ],
};

/** Headline + caption for templates without a declaration. */
export const EASY_FALLBACK_FIELDS: Record<"config" | "slide", readonly EasyField[]> = {
  config: [headline({ suggest: "headline" }), summary({ label: "Keterangan", toggleKey: "showSubtitle", toggleDefault: true })],
  slide: [slideHeadline(), slideSummary({ label: "Keterangan" })],
};

/** Every template with its own easy fields (template id → fields). */
export const EASY_FIELDS: Record<string, readonly EasyField[]> = {
  ...VIDEO_FIELDS,
  ...Object.fromEntries(IMAGE_DESIGNS.map((design) => [design.id, IMAGE_FIELDS_BY_DESIGN[design.design]]).filter(([, fields]) => Boolean(fields))),
};

/**
 * The easy fields for a template. `kind` decides the fallback when the template has none:
 * "video" outputs edit the config, "carousel" (image) outputs edit slides.
 */
export function easyFieldsFor(templateId: string | null | undefined, kind: "video" | "carousel"): EasyTemplateFields {
  const target = kind === "video" ? "config" : "slide";
  const declared = templateId ? EASY_FIELDS[templateId] : undefined;
  return declared ? { target, fields: declared, declared: true } : { target, fields: EASY_FALLBACK_FIELDS[target], declared: false };
}

/** The slide content keys behind the logical "headline" and "summary" (same mapping as slideEditorialCopy). */
export function slideTextKeys(slideType: string | undefined): { headline: string; summary: string } {
  const headline = slideType === "textImage" ? "heading" : slideType === "quote" ? "quote" : slideType === "closing" ? "cta" : slideType === "fullImage" ? "headline" : "title";
  const summary = slideType === "textImage" ? "body" : slideType === "quote" ? "note" : slideType === "closing" ? "handle" : "subtitle";
  return { headline, summary };
}

/** The slide content key an easy field writes for a slide type. */
export function easySlideKey(field: Pick<EasyField, "key">, slideType: string | undefined): string {
  if (field.key === "headline" || field.key === "summary") return slideTextKeys(slideType)[field.key];
  return field.key;
}

/** The fields that mean something on a slide type: a full-image slide has no badge or summary, etc. */
export function easyFieldsForSlide(fields: readonly EasyField[], slideType: string | undefined): EasyField[] {
  const allowed: Record<string, string[]> = {
    fullImage: ["image", "headline", "source"],
    quote: ["headline", "summary"],
    closing: ["headline", "summary"],
  };
  const keys = slideType ? allowed[slideType] : undefined;
  return keys ? fields.filter((field) => keys.includes(field.key)) : [...fields];
}

/** The concrete config patch of a framing preset; "default" uses the resolved template default. */
export function easyFramingPatch(preset: EasyFramingPreset, defaults: Record<string, any> = {}): Record<string, number> {
  if (preset.mediaScale === "default") {
    return { mediaScale: Number(defaults.mediaScale ?? CLASSIC_WHITE_SIZES.media.fallback), mediaOffsetY: Number(defaults.mediaOffsetY ?? 0), mediaOffsetX: 0 };
  }
  return { mediaScale: preset.mediaScale };
}

/** The preset the config currently matches (by its visible size), or "" when the video was sized by hand. */
export function easyFramingCurrent(presets: readonly EasyFramingPreset[], config: Record<string, any>, defaults: Record<string, any> = {}): string {
  // Above the cap every scale draws the same frame, so compare the drawn size.
  const shown = (value: unknown) => Math.min(Number(value ?? CLASSIC_WHITE_SIZES.media.fallback), CLASSIC_WHITE_SIZES.media.max);
  const current = shown(config.mediaScale);
  return presets.find((preset) => Math.abs(shown(easyFramingPatch(preset, defaults).mediaScale) - current) < 0.001)?.id || "";
}
