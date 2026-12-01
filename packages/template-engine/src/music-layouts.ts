/**
 * Music layouts: five 9:16 music reels that share the Music template's lyrics engine (lyrics state,
 * Generate lirik, romaji parts, karaoke and karaoke romaji, lyric fonts, offsets, card title and
 * credit validation, see music-lyrics.ts and timed-text.ts) and differ in design:
 *  - Now Playing: the clip as a square cover over its own blurred copy, a player with a progress bar;
 *  - Big Lyrics: a 16:9 clip on top, the current line large with the lines before and after;
 *  - Vinyl: a turning record with the clip as its label and a tonearm;
 *  - Anime Credit: a cinematic 2.39:1 clip, the original title written vertically, fading credits;
 *  - Lyric Meaning: a white canvas with the line, its romaji and its meaning in a highlight box.
 * Each is its own bank template (id + slug) so workspaces enable them one by one. Rendering: a
 * transparent overlay captured in Chromium (static parts), the ffmpeg graph (clip placement and the
 * animated parts), and the lyrics burned in by libass. All geometry is export pixels (1080 × 1920).
 * Browser-safe: shared by the editor, the API validation, the worker and the renderer.
 */
import { MUSIC_LYRICS_FIELDS, isMusicLyrics, resolveMusicLyrics, validateLines, validateMusicLyrics, type MusicLyricsField, type MusicLyricsState } from "./music-lyrics";
import { isLyricsFontFamily, LYRICS_FONT_DEFAULT } from "./lyrics-fonts";
import { brandTemplateDefaults, type WorkspaceBrand } from "./brand";
import { dropUnsafeColors } from "./css-safety";

export type MusicLayoutKind = "now-playing" | "big-lyrics" | "vinyl" | "anime-credit" | "lyric-meaning";
export interface MusicLayoutInfo {
  kind: MusicLayoutKind;
  id: string;
  slug: string;
  /** Neutral bank name (workspaces may show their own display name). */
  name: string;
  /** Editor description (Indonesian). */
  desc: string;
}

export const MUSIC_LAYOUTS: readonly MusicLayoutInfo[] = [
  { kind: "now-playing", id: "tmpl_music_now_playing", slug: "music-now-playing", name: "Music Now Playing", desc: "Klip jadi sampul persegi di atas latar blur, pemutar dengan progress bar, dan lirik karaoke." },
  { kind: "big-lyrics", id: "tmpl_music_big_lyrics", slug: "music-big-lyrics", name: "Music Big Lyrics", desc: "Klip 16:9 di atas, baris lirik besar di tengah dengan baris sebelum dan sesudahnya." },
  { kind: "vinyl", id: "tmpl_music_vinyl", slug: "music-vinyl", name: "Music Vinyl", desc: "Piringan hitam berputar dengan klip sebagai label, judul, dan lirik karaoke." },
  { kind: "anime-credit", id: "tmpl_music_anime_credit", slug: "music-anime-credit", name: "Music Anime Credit", desc: "Kredit ala opening anime: klip sinematik 2.39:1, judul vertikal, lirik serif." },
  { kind: "lyric-meaning", id: "tmpl_music_lyric_meaning", slug: "music-lyric-meaning", name: "Music Lyric Meaning", desc: "Kanvas putih: baris lirik, romaji, dan artinya dalam kotak sorot, plus catatan." },
];

export const musicLayoutOf = (idOrSlug: unknown): MusicLayoutInfo | undefined =>
  MUSIC_LAYOUTS.find((layout) => layout.id === idOrSlug || layout.slug === idOrSlug);
export const isMusicLayout = (idOrSlug: unknown) => Boolean(musicLayoutOf(idOrSlug));
/** The Music template or one of the music layouts: everything that has lyrics, song fields and a credit. */
export const isMusicTemplate = (idOrSlug: unknown) => isMusicLyrics(idOrSlug) || isMusicLayout(idOrSlug);

export type MusicLayoutField = Omit<MusicLyricsField, "group"> & { group: string };
type Value = string | number | boolean;
const number = (key: string, label: string, group: string, value: number, min: number, max: number, step = 1): MusicLayoutField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: string, value: string): MusicLayoutField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: string, value: string, options: string[], optionLabels?: string[]): MusicLayoutField => ({ key, label, group, type: "select", default: value, options, optionLabels });
const toggle = (key: string, label: string, group: string, value = true): MusicLayoutField => ({ key, label, group, type: "checkbox", default: value });

const LOGO_OPTIONS = ["dual", "mokultur", "ngobrolin", "none"];
const LOGO_LABELS = ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"];
const logoFields = (width: number, top: number): MusicLayoutField[] => [
  select("logoType", "Pilihan logo", "Logo", "dual", LOGO_OPTIONS, LOGO_LABELS),
  number("logoWidth", "Ukuran logo (px)", "Logo", width, 40, 800), number("logoTop", "Jarak atas (px)", "Logo", top, 0, 1800),
  number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500),
];
/** The clip's frame: width (the height follows the layout's aspect), position and crop focus. */
const mediaFields = (group: string, width: number, top: number, radius: number | null, minWidth = 300): MusicLayoutField[] => [
  number("boxWidth", "Lebar (px)", group, width, minWidth, 1080, 2), number("boxTop", "Jarak atas (px)", group, top, 0, 1800),
  number("boxX", "Geser horizontal (px)", group, 0, -540, 540),
  ...(radius === null ? [] : [number("boxRadius", "Radius sudut (px)", group, radius, 0, 200)]),
  number("mediaFocusX", "Fokus horizontal (%)", group, 50, 0, 100), number("mediaFocusY", "Fokus vertikal (%)", group, 50, 0, 100),
];
const creditFields = (size: number, ink: string): MusicLayoutField[] => [
  number("creditSize", "Ukuran kredit (px)", "Kredit", size, 12, 40), color("creditColor", "Warna kredit", "Kredit", ink),
];
/**
 * The Music template's lyric fields (same keys, labels and checks as MUSIC_LYRICS_FIELDS) with this
 * layout's defaults; `only` keeps a subset, `ranges` widens a range.
 */
function lyricFields(defaults: Record<string, Value>, only?: string[], ranges: Record<string, [number, number]> = {}): MusicLayoutField[] {
  return MUSIC_LYRICS_FIELDS.filter((f) => f.group === "Lirik" && (!only || only.includes(f.key))).map((f) => ({
    ...f, group: "Lirik",
    ...(defaults[f.key] !== undefined ? { default: defaults[f.key] } : {}),
    ...(ranges[f.key] ? { min: ranges[f.key][0], max: ranges[f.key][1] } : {}),
  }));
}
const mediaDuration = number("mediaDuration", "Durasi foto (detik)", "Media", 15, .1, 180, .1);

/** Lyric keys the two custom lyric blocks (Big Lyrics, Lyric Meaning) read; the others use the Music block. */
const CUSTOM_LYRIC_KEYS = ["lyricsFontSize", "lyricsBold", "lyricsTextColor", "lyricsHighlightColor", "lyricsMarginH", "lyricsSecondaryScale", "lyricsSecondaryColor", "lyricsUppercase"];

export const MUSIC_LAYOUT_FIELDS: Record<MusicLayoutKind, MusicLayoutField[]> = {
  "now-playing": [
    number("blurIntensity", "Blur latar", "Latar", 40, 0, 40), number("bgDim", "Gelapkan latar", "Latar", .7, 0, 1, .05),
    ...logoFields(380, 90),
    ...mediaFields("Sampul", 860, 220, 40),
    toggle("coverShadow", "Bayangan sampul", "Sampul"),
    number("playerWidth", "Lebar pemutar (px)", "Pemutar", 860, 400, 1080, 2), number("playerTop", "Jarak atas (px)", "Pemutar", 1135, 0, 1500),
    number("playerX", "Geser horizontal (px)", "Pemutar", 0, -540, 540),
    number("titleSize", "Ukuran judul (px)", "Pemutar", 78, 30, 140), number("artistSize", "Ukuran artis (px)", "Pemutar", 36, 16, 80),
    color("textColor", "Warna teks", "Pemutar", "#FFFFFF"), color("accentColor", "Warna aksen", "Pemutar", "#F1FF32"),
    toggle("showAlbum", "Tampilkan album", "Pemutar"), toggle("showHeart", "Ikon hati", "Pemutar"),
    toggle("showProgress", "Progress bar", "Pemutar"), toggle("showControls", "Tombol pemutar", "Pemutar"),
    ...creditFields(22, "#BFBFBF"), number("creditBottom", "Jarak bawah kredit (px)", "Kredit", 56, 0, 600),
    ...lyricFields({ lyricsFontSize: 88, lyricsOutlineWidth: 0, lyricsPosition: "bottom", lyricsMarginV: 150, lyricsMarginH: 60, lyricsSecondaryScale: .55, lyricsSecondaryColor: "#D9D9D9" }),
    mediaDuration,
  ],
  "big-lyrics": [
    number("blurIntensity", "Blur latar", "Latar", 30, 0, 40), number("bgDim", "Gelapkan latar", "Latar", .67, 0, 1, .05),
    ...logoFields(380, 90),
    ...mediaFields("Video", 1080, 220, 0),
    ...lyricFields({ lyricsFontSize: 145, lyricsMarginH: 70, lyricsSecondaryScale: .42, lyricsSecondaryColor: "#E6E6E6" }, CUSTOM_LYRIC_KEYS, { lyricsFontSize: [40, 200] }),
    number("lyricsY", "Posisi tengah lirik (px)", "Lirik", 1230, 300, 1800), color("lyricsRomajiColor", "Warna romaji", "Lirik", "#F7FAB0"),
    number("contextScale", "Ukuran baris lain", "Lirik", .48, .2, 1, .02), number("contextOpacity", "Opasitas baris lain", "Lirik", .35, 0, 1, .05),
    number("contextGap", "Jarak baris lain (px)", "Lirik", 46, 0, 200),
    toggle("showPill", "Tampilkan pil lagu", "Pil lagu"), number("pillSize", "Ukuran teks (px)", "Pil lagu", 34, 16, 60), number("pillBottom", "Jarak bawah (px)", "Pil lagu", 120, 0, 1600),
    color("accentColor", "Warna aksen", "Pil lagu", "#F1FF32"),
    ...creditFields(20, "#BFBFBF"),
    mediaDuration,
  ],
  vinyl: [
    color("bgColor", "Warna tengah", "Latar", "#3A2A5A"), color("bgColor2", "Warna tepi", "Latar", "#120F1C"),
    ...logoFields(380, 90),
    number("headlineTop", "Jarak atas (px)", "Judul atas", 210, 0, 1600), number("headlineSize", "Ukuran judul (px)", "Judul atas", 58, 24, 110),
    color("headlineColor", "Warna", "Judul atas", "#FFFFFF"), color("accentColor", "Warna sorotan & cincin", "Judul atas", "#F1FF32"),
    ...mediaFields("Piringan", 780, 470, null, 360),
    number("labelRatio", "Ukuran label", "Piringan", .44, .25, .7, .01), number("ringWidth", "Tebal cincin (px)", "Piringan", 10, 0, 40),
    number("secondsPerTurn", "Detik per putaran (0 = diam)", "Piringan", 20, 0, 120), toggle("showTonearm", "Lengan piringan", "Piringan"),
    number("titleTop", "Jarak atas (px)", "Lagu", 1330, 0, 1800), number("titleSize", "Ukuran judul (px)", "Lagu", 70, 24, 140),
    number("artistSize", "Ukuran artis (px)", "Lagu", 36, 14, 80), color("textColor", "Warna teks", "Lagu", "#FFFFFF"),
    ...creditFields(20, "#BDB6CC"),
    ...lyricFields({ lyricsFontSize: 90, lyricsOutlineWidth: 0, lyricsPosition: "bottom", lyricsMarginV: 220, lyricsMarginH: 70, lyricsSecondaryScale: .55, lyricsSecondaryColor: "#D9D9D9" }),
    mediaDuration,
  ],
  "anime-credit": [
    color("bgColor", "Warna latar", "Latar", "#050505"),
    ...mediaFields("Video", 1080, 740, null),
    toggle("showTategaki", "Judul vertikal", "Judul vertikal"), number("tategakiSize", "Ukuran (px)", "Judul vertikal", 112, 40, 200),
    number("tategakiTop", "Jarak atas (px)", "Judul vertikal", 140, 0, 1600), number("tategakiRight", "Jarak kanan (px)", "Judul vertikal", 90, 0, 900),
    select("themeType", "Label", "Kredit", "opening", ["opening", "ending", "insert"], ["OPENING THEME", "ENDING THEME", "INSERT SONG"]),
    number("creditX", "Jarak kiri (px)", "Kredit", 90, 0, 900), number("creditTop", "Jarak atas (px)", "Kredit", 170, 0, 1700),
    number("seriesSize", "Ukuran judul seri (px)", "Kredit", 64, 24, 120), number("creditsFade", "Durasi muncul (detik)", "Kredit", 1.2, 0, 5, .1),
    color("accentColor", "Warna garis & karaoke", "Kredit", "#F1FF32"), color("textColor", "Warna teks", "Kredit", "#FFFFFF"),
    ...creditFields(28, "#999999"),
    ...logoFields(330, 1700), toggle("showDivider", "Garis bawah", "Logo"),
    ...lyricFields({ lyricsFontFamily: "Noto Serif JP", lyricsFontSize: 95, lyricsOutlineWidth: 0, lyricsPosition: "top", lyricsMarginV: 1290, lyricsMarginH: 70, lyricsSecondaryScale: .55, lyricsSecondaryColor: "#B3B3B3" }),
    mediaDuration,
  ],
  "lyric-meaning": [
    color("bgColor", "Warna latar", "Latar", "#FFFFFF"),
    ...logoFields(400, 90),
    number("headerTop", "Jarak atas (px)", "Judul", 220, 0, 1600), number("headlineSize", "Ukuran judul (px)", "Judul", 64, 24, 110),
    color("headlineColor", "Warna judul", "Judul", "#000000"), toggle("showBadge", "Tampilkan badge", "Judul"),
    color("accentColor", "Warna badge & sorotan", "Judul", "#F1FF32"), color("badgeColor", "Warna teks badge", "Judul", "#000000"),
    ...mediaFields("Video", 1020, 560, 30),
    ...lyricFields({ lyricsFontSize: 104, lyricsTextColor: "#000000", lyricsHighlightColor: "#B45309", lyricsMarginH: 70, lyricsSecondaryScale: .5, lyricsSecondaryColor: "#000000" }, CUSTOM_LYRIC_KEYS, { lyricsFontSize: [40, 200] }),
    number("lyricsY", "Jarak atas lirik (px)", "Lirik", 1210, 300, 1800), color("lyricsRomajiColor", "Warna romaji", "Lirik", "#555555"),
    number("translationScale", "Ukuran arti", "Lirik", .62, .3, 1, .02),
    number("noteTop", "Jarak atas (px)", "Catatan", 1520, 300, 1850), number("noteSize", "Ukuran (px)", "Catatan", 32, 16, 60), color("noteColor", "Warna", "Catatan", "#333333"),
    select("footerType", "Isi footer", "Footer", "official-socials", ["official-socials", "none"], ["Media sosial resmi", "Tanpa footer"]),
    number("footerBottom", "Jarak bawah (px)", "Footer", 70, 0, 600), number("footerWidth", "Lebar (px)", "Footer", 600, 120, 1000),
    ...creditFields(20, "#64748B"),
    mediaDuration,
  ],
};

/** Per-output texts each layout reads (beside the Music song fields). */
export const MUSIC_LAYOUT_TEXT_LIMITS = { badge: 40, originalTitle: 100, seriesName: 120, note: 300 } as const;
const SHARED_TEXT_LIMITS = { songTitle: 200, songArtist: 200, songAlbum: 200, creditLine: 240, cardTitle: 200 } as const;

const SHARED_DEFAULTS = {
  width: 1080, height: 1920, aspectRatio: "9:16",
  songTitle: "", songArtist: "", songAlbum: "", creditLine: "", cardTitle: "",
  lyricsVisible: true, lyricsKaraoke: true, lyricsShowRomanized: true, lyricsShowTranslation: true, lyricsKaraokeRomanized: false,
  lyricsOffsetSeconds: 0, lyrics: { status: "ready", lines: [] } as MusicLyricsState,
};
/** Defaults that are not editor fields (texts, lyric font, toggles). */
const EXTRA_DEFAULTS: Record<MusicLayoutKind, Record<string, unknown>> = {
  "now-playing": { lyricsFontFamily: "Noto Sans JP", lyricsShowTranslation: false },
  "big-lyrics": { lyricsFontFamily: "M PLUS Rounded 1c" },
  vinyl: { lyricsFontFamily: "Noto Sans JP", lyricsShowTranslation: false },
  "anime-credit": { lyricsFontFamily: "Noto Serif JP", lyricsRomanizedItalic: true, lyricsShowTranslation: false, originalTitle: "", seriesName: "" },
  "lyric-meaning": { lyricsFontFamily: "Noto Sans JP", lyricsKaraoke: false, badge: "Arti Lirik", note: "" },
};

export const MUSIC_LAYOUT_DEFAULTS: Record<MusicLayoutKind, Record<string, any>> = Object.fromEntries(MUSIC_LAYOUTS.map((layout) => [layout.kind, {
  ...SHARED_DEFAULTS,
  ...Object.fromEntries(MUSIC_LAYOUT_FIELDS[layout.kind].map((f) => [f.key, f.default])),
  ...EXTRA_DEFAULTS[layout.kind],
  layoutStyle: layout.slug,
}])) as unknown as Record<MusicLayoutKind, Record<string, any>>;

/** Song, credit, lyrics and per-output texts: kept when switching layouts, never a template default. */
export const MUSIC_OUTPUT_KEYS = ["songTitle", "songArtist", "songAlbum", "creditLine", "cardTitle", "lyrics", "lyricsOffsetSeconds", "originalTitle", "seriesName", "note"] as const;

export type MusicLayoutConfig = Record<string, any>;
export function musicLayoutKind(config: MusicLayoutConfig): MusicLayoutKind {
  return musicLayoutOf(config.layoutStyle)?.kind ?? "now-playing";
}
/** Defaults under the config: `idOrSlug` (or the config's layoutStyle) picks the layout. */
export function resolveMusicLayout(config: MusicLayoutConfig = {}, idOrSlug?: string, brand?: WorkspaceBrand): MusicLayoutConfig {
  return mergeMusicLayout(dropUnsafeColors(config), idOrSlug, brand);
}
/** resolveMusicLayout with the config's colours as given (validateMusicLayout reports bad ones). */
function mergeMusicLayout(config: MusicLayoutConfig = {}, idOrSlug?: string, brand?: WorkspaceBrand): MusicLayoutConfig {
  const layout = musicLayoutOf(idOrSlug) ?? musicLayoutOf(config.layoutStyle) ?? MUSIC_LAYOUTS[0];
  // With a brand: its highlight colour is the accent (brandTemplateDefaults; Mokultur: #F1FF32).
  return { ...MUSIC_LAYOUT_DEFAULTS[layout.kind], ...(brand ? brandTemplateDefaults(layout.slug, brand) : {}), ...config };
}

/**
 * Layout/value validation. `forRender` also requires the credit line (lyrics are published with
 * their source) and finished lyrics, as the Music template does.
 */
export function validateMusicLayout(input: unknown, options: { duration?: number; forRender?: boolean } = {}): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi template musik tidak valid.";
  const layout = musicLayoutOf((input as MusicLayoutConfig).layoutStyle);
  if (!layout) return "Layout musik tidak dikenal.";
  const c = mergeMusicLayout(input as MusicLayoutConfig);
  for (const f of MUSIC_LAYOUT_FIELDS[layout.kind]) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v)) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  if (typeof c.lyricsOffsetSeconds !== "number" || !Number.isFinite(c.lyricsOffsetSeconds) || Math.abs(c.lyricsOffsetSeconds) > 60) return "lyricsOffsetSeconds: nilai harus -60–60.";
  for (const key of ["lyricsVisible", "lyricsKaraoke", "lyricsShowRomanized", "lyricsShowTranslation", "lyricsKaraokeRomanized"]) if (typeof c[key] !== "boolean") return `${key}: nilai tidak valid.`;
  if (c.lyricsRomanizedItalic !== undefined && typeof c.lyricsRomanizedItalic !== "boolean") return "lyricsRomanizedItalic: nilai tidak valid.";
  for (const [key, max] of Object.entries({ ...SHARED_TEXT_LIMITS, ...MUSIC_LAYOUT_TEXT_LIMITS })) {
    if (c[key] !== undefined && (typeof c[key] !== "string" || c[key].length > max)) return `${key}: teks maksimal ${max} karakter.`;
  }
  if (!isLyricsFontFamily(c.lyricsFontFamily ?? LYRICS_FONT_DEFAULT)) return "Font lirik: pilihan tidak valid.";
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16") return "Template musik menggunakan ukuran tetap 1080 × 1920 (9:16).";
  if (!musicLayoutOnCanvas(c)) return "Video keluar dari kanvas. Geser atau perkecil videonya.";
  if (c.lyricsMarginH !== undefined && c.lyricsMarginH * 2 + 200 > 1080) return "Margin samping lirik terlalu besar.";
  const lyrics = c.lyrics;
  if (!lyrics || typeof lyrics !== "object" || Array.isArray(lyrics)) return "Data lirik tidak valid.";
  const lineIssue = validateLines(lyrics.lines ?? []);
  if (lineIssue) return lineIssue;
  if (options.forRender) {
    if (!String(c.creditLine).trim()) return "Isi baris kredit/sumber lagu sebelum render.";
    if (lyrics.status === "pending") return "Lirik masih dibuat. Tunggu sampai Generate lirik selesai.";
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// The Music template and the layouts together (API routes, editor, renderer).

export function resolveMusicTemplate(config: MusicLayoutConfig, idOrSlug?: string, brand?: WorkspaceBrand): MusicLayoutConfig {
  return isMusicLayout(idOrSlug) || isMusicLayout(config?.layoutStyle) ? resolveMusicLayout(config, isMusicLayout(idOrSlug) ? idOrSlug : config.layoutStyle, brand) : resolveMusicLyrics(config, brand);
}
export function validateMusicTemplate(config: unknown, options: { duration?: number; forRender?: boolean } = {}): string | null {
  return isMusicLayout((config as MusicLayoutConfig | null)?.layoutStyle) ? validateMusicLayout(config, options) : validateMusicLyrics(config, options);
}

// ---------------------------------------------------------------------------------------------
// Geometry shared by the overlay HTML, the preview and the ffmpeg graph.

export interface MusicLayoutBox { left: number; top: number; width: number; height: number }
/** ffmpeg places yuv420 overlays on even pixels: every box the graph draws uses even numbers. */
export const evenPx = (value: number) => 2 * Math.round(value / 2);
/** overlay's own rounding of an x/y expression for yuv420 (truncate, then clear the lowest bit). */
export const overlayPosition = (value: number) => Math.trunc(value) & ~1;

/** Width / height of the clip's frame per layout (Vinyl: the record; its label is round). */
export const MUSIC_LAYOUT_ASPECT: Record<MusicLayoutKind, number> = { "now-playing": 1, "big-lyrics": 16 / 9, vinyl: 1, "anime-credit": 2.39, "lyric-meaning": 16 / 9 };

/** Where the clip's frame (the record for Vinyl) is drawn. */
export function musicLayoutMediaBox(config: MusicLayoutConfig): MusicLayoutBox {
  const c = resolveMusicLayout(config);
  const kind = musicLayoutKind(c);
  const width = evenPx(c.boxWidth);
  const height = evenPx(width / MUSIC_LAYOUT_ASPECT[kind]);
  return { left: evenPx((1080 - width) / 2 + c.boxX), top: evenPx(c.boxTop), width, height };
}
export function musicLayoutOnCanvas(config: MusicLayoutConfig): boolean {
  const b = musicLayoutMediaBox(config);
  return b.left < 1080 - 40 && b.left + b.width > 40 && b.top < 1920 - 40 && b.top + b.height > 40;
}

/** Vinyl: the round label (the clip) inside the record, at an even offset. */
export function vinylLabelBox(config: MusicLayoutConfig): MusicLayoutBox {
  const disc = musicLayoutMediaBox(config);
  const c = resolveMusicLayout(config);
  const size = disc.width - 4 * Math.round(disc.width * (1 - c.labelRatio) / 4);
  const offset = (disc.width - size) / 2;
  return { left: disc.left + offset, top: disc.top + offset, width: size, height: size };
}
/** Vinyl: the record's angle in degrees, clockwise, at `time` (ffmpeg rotate takes the same in radians). */
export function vinylAngle(config: MusicLayoutConfig, time: number): number {
  const c = resolveMusicLayout(config);
  return c.secondsPerTurn > 0 ? (360 * time) / c.secondsPerTurn : 0;
}

/** Anime Credit: the credits fade in from this time (seconds) over `creditsFade` seconds. */
export const CREDITS_FADE_START = 0.3;
export function creditsOpacity(config: MusicLayoutConfig, time: number): number {
  const c = resolveMusicLayout(config);
  if (!(c.creditsFade > 0)) return 1;
  return Math.min(1, Math.max(0, (time - CREDITS_FADE_START) / c.creditsFade));
}

/** Now Playing: the player block (title row, progress track, time row, controls). */
export function nowPlayingPlayer(config: MusicLayoutConfig) {
  const c = resolveMusicLayout(config);
  const width = evenPx(c.playerWidth);
  const left = evenPx((1080 - width) / 2 + c.playerX);
  const top = evenPx(c.playerTop);
  const track: MusicLayoutBox = { left, top: top + 200, width, height: 10 };
  return {
    box: { left, top, width, height: 420 } as MusicLayoutBox,
    track,
    /** Where the drawn fill starts; the under layer draws the track's rounded left end. */
    fill: { left: left + 4, top: track.top, width: width - 4, height: 10 } as MusicLayoutBox,
    knobSize: 26,
    knobTop: track.top - 8,
    /** Top of the time row (elapsed by libass, total in the overlay), and its ASS size (Inter). */
    timeTop: track.top + 22,
    timeSize: 34,
    controlsCenter: track.top + 145,
  };
}
/** "m:ss" for a time in seconds (floored, as a clock shows it). */
export function clockTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds + 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/**
 * The progress at `time` the way the ffmpeg graph draws it: the fill's overlay offset inside its
 * canvas and the knob's left edge, both rounded like overlay does.
 */
export function nowPlayingProgress(config: MusicLayoutConfig, time: number, duration: number) {
  const player = nowPlayingPlayer(config);
  const p = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
  const fillX = overlayPosition(p * player.track.width - player.track.width);
  return {
    p,
    fillX,
    fillWidth: Math.max(0, player.fill.width + fillX),
    knobLeft: overlayPosition(player.track.left + p * player.track.width - player.knobSize / 2),
    elapsed: clockTime(time),
    total: clockTime(duration),
  };
}

/** Bold runs written as **text** (headlines), escaped. */
export function boldRuns(text: string): Array<{ text: string; bold: boolean }> {
  return String(text ?? "").split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => part.startsWith("**") && part.endsWith("**") && part.length > 4 ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false });
}
/** Lyric Meaning: the headline (card title, or "Lagu **title** dari **artist**"). */
export function lyricMeaningHeadline(config: MusicLayoutConfig): string {
  const c = resolveMusicLayout(config);
  if (String(c.cardTitle ?? "").trim()) return String(c.cardTitle);
  const title = String(c.songTitle ?? "").trim(), artist = String(c.songArtist ?? "").trim();
  return title ? `Lagu **${title}**${artist ? ` dari **${artist}**` : ""}` : "";
}
export const THEME_LABELS: Record<string, string> = { opening: "OPENING THEME", ending: "ENDING THEME", insert: "INSERT SONG" };

// ---------------------------------------------------------------------------------------------
// Editor parts: what can be selected, moved and resized in the preview.

export interface MusicLayoutSize { key: string; label: string; min: number; max: number; step: number; unit: "px" | "%" | "×" }
export interface MusicLayoutPart {
  id: string;
  label: string;
  /** Element id in the overlay document whose box the preview measures (none: computed). */
  element?: string;
  /** Config keys moved by a drag (export px); `invertY` for keys measured from the bottom. */
  x?: string;
  y?: string;
  invertY?: boolean;
  size: MusicLayoutSize;
}
const sizeOf = (kind: MusicLayoutKind, key: string, label: string, step: number, unit: MusicLayoutSize["unit"] = "px"): MusicLayoutSize => {
  const f = MUSIC_LAYOUT_FIELDS[kind].find((field) => field.key === key)!;
  return { key, label, min: f.min!, max: f.max!, step, unit };
};
export function musicLayoutParts(kind: MusicLayoutKind): MusicLayoutPart[] {
  const media = { id: "media", label: kind === "vinyl" ? "Piringan" : kind === "now-playing" ? "Sampul" : "Video", x: "boxX", y: "boxTop", size: sizeOf(kind, "boxWidth", kind === "vinyl" ? "Piringan" : kind === "now-playing" ? "Sampul" : "Video", 10) };
  const lyrics = { id: "lyrics", label: "Lirik", ...(kind === "big-lyrics" || kind === "lyric-meaning" ? { y: "lyricsY" } : { y: "lyricsMarginV" }), size: sizeOf(kind, "lyricsFontSize", "Lirik", 2) };
  const logo = { id: "logo", label: "Logo", element: "ml-logo", x: "logoX", y: "logoTop", size: sizeOf(kind, "logoWidth", "Logo", 10) };
  if (kind === "now-playing") return [media, logo, { id: "player", label: "Pemutar", element: "ml-player", x: "playerX", y: "playerTop", size: sizeOf(kind, "playerWidth", "Pemutar", 10) }, lyrics];
  if (kind === "big-lyrics") return [media, logo, { id: "pill", label: "Pil lagu", element: "ml-pill", y: "pillBottom", invertY: true, size: sizeOf(kind, "pillSize", "Pil lagu", 2) }, lyrics];
  if (kind === "vinyl") return [media, logo, { id: "headline", label: "Judul atas", element: "ml-headline", y: "headlineTop", size: sizeOf(kind, "headlineSize", "Judul atas", 2) }, { id: "title", label: "Judul lagu", element: "ml-title", y: "titleTop", size: sizeOf(kind, "titleSize", "Judul lagu", 2) }, lyrics];
  if (kind === "anime-credit") return [media, logo, { id: "tategaki", label: "Judul vertikal", element: "ml-tategaki", y: "tategakiTop", size: sizeOf(kind, "tategakiSize", "Judul vertikal", 4) }, { id: "credits", label: "Kredit", element: "ml-credit-block", x: "creditX", y: "creditTop", size: sizeOf(kind, "seriesSize", "Kredit", 2) }, lyrics];
  return [media, logo, { id: "header", label: "Judul", element: "ml-header", y: "headerTop", size: sizeOf(kind, "headlineSize", "Judul", 2) }, { id: "note", label: "Catatan", element: "ml-note", y: "noteTop", size: sizeOf(kind, "noteSize", "Catatan", 2) }, lyrics];
}
