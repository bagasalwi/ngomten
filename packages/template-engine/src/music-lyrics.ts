/**
 * "Music" reels template: video, logo, a song card with a required credit line,
 * and time-synced lyrics burned in with libass (ASS). Browser-safe: shared by the editor
 * preview, the API validation, the worker and the renderer. All geometry is export pixels.
 */
// Direct module import: the shared index pulls in Node-only helpers that must stay out of the browser bundle.
import { needsSpaceBetween, shiftTimedLines, sliceTimedLines, type SongInfo, type TimedLine } from "@mokusocial/shared/src/timed-text";
import { blurBackdropFilter } from "./blur-backdrop";
import { dropUnsafeColors } from "./css-safety";
import { CJK_CHAR, LYRICS_STYLE_DEFAULTS, balancedBreaks, estimateTextWidth, karaokeMainSpans, karaokeRomajiSpans, wrapCjkText, type KaraokeSpan, type TimedTextOptions, type TimedTextStyle } from "./timed-text";
import { LYRICS_CJK_FALLBACK, LYRICS_FONT_DEFAULT, isLyricsFontFamily, lyricsCssFamily, lyricsFont } from "./lyrics-fonts";
import { brandLogos, brandMusicBadge, brandRenderAssets, brandSocialFooterHtml, type BrandRenderAssets, type WorkspaceBrand } from "./brand";

export const MUSIC_LYRICS_ID = "tmpl_mokultur_music_lyrics";
export const MUSIC_LYRICS_SLUG = "mokultur-music-lyrics";
export const isMusicLyrics = (id: unknown) => id === MUSIC_LYRICS_ID || id === MUSIC_LYRICS_SLUG;

export type MusicLyricsGroup = "Kartu lagu" | "Logo" | "Badge" | "Judul lagu" | "Artis & album" | "Kredit" | "Footer" | "Lirik" | "Media";
export interface MusicLyricsField {
  key: string; label: string; group: MusicLyricsGroup;
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean; min?: number; max?: number; step?: number; options?: string[];
  /** Option labels shown in the editor (same order as options). */
  optionLabels?: string[];
}
const number = (key: string, label: string, group: MusicLyricsGroup, value: number, min: number, max: number, step = 1): MusicLyricsField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: MusicLyricsGroup, value: string): MusicLyricsField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: MusicLyricsGroup, value: string, options: string[], optionLabels?: string[]): MusicLyricsField => ({ key, label, group, type: "select", default: value, options, optionLabels });
const toggle = (key: string, label: string, group: MusicLyricsGroup, value = true): MusicLyricsField => ({ key, label, group, type: "checkbox", default: value });
const align = ["left", "center", "right"];
const alignLabels = ["Kiri", "Tengah", "Kanan"];
const fonts = ["Inter", "Arial", "Georgia"];

export const MUSIC_LYRICS_FIELDS: MusicLyricsField[] = [
  color("cardBg", "Warna kartu", "Kartu lagu", "#FFFFFF"), number("cardOpacity", "Opasitas latar", "Kartu lagu", 1, 0, 1, .05),
  number("cardWidth", "Lebar (px)", "Kartu lagu", 1024, 300, 1080), select("cardAlign", "Posisi kartu", "Kartu lagu", "center", align, alignLabels),
  number("cardX", "Geser horizontal (px)", "Kartu lagu", 0, -540, 540), number("cardBottom", "Jarak bawah (px)", "Kartu lagu", 245, 0, 1500),
  number("cardPadding", "Padding (px)", "Kartu lagu", 26, 0, 100), number("cardRadius", "Radius (px)", "Kartu lagu", 48, 0, 200),
  number("cardGap", "Jarak elemen (px)", "Kartu lagu", 10, 0, 80), number("cardBorderWidth", "Tebal bingkai (px)", "Kartu lagu", 0, 0, 12),
  color("cardBorderColor", "Warna bingkai", "Kartu lagu", "#FFFFFF"), toggle("cardShadow", "Bayangan", "Kartu lagu", false),
  select("logoType", "Pilihan logo", "Logo", "dual", ["dual", "mokultur", "ngobrolin", "none"], ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"]),
  number("logoWidth", "Ukuran logo (px)", "Logo", 220, 40, 600), number("logoTop", "Jarak atas (px)", "Logo", 110, 0, 1700),
  number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500), number("logoOpacity", "Opasitas", "Logo", 1, 0, 1, .05),
  toggle("showBadge", "Tampilkan badge", "Badge"), color("badgeBg", "Warna badge", "Badge", "#F1FF32"), color("badgeColor", "Warna teks", "Badge", "#000000"),
  number("badgeSize", "Ukuran (px)", "Badge", 22, 12, 60), number("badgeRadius", "Radius (px)", "Badge", 8, 0, 50),
  select("titleFont", "Font", "Judul lagu", "Inter", fonts), number("titleSize", "Ukuran judul (px)", "Judul lagu", 58, 24, 120),
  number("titleWeight", "Ketebalan", "Judul lagu", 700, 100, 900, 100), color("titleColor", "Warna", "Judul lagu", "#000000"),
  select("titleAlign", "Perataan", "Judul lagu", "left", align, alignLabels),
  number("artistSize", "Ukuran artis (px)", "Artis & album", 32, 14, 80), number("artistWeight", "Ketebalan artis", "Artis & album", 500, 100, 900, 100),
  color("artistColor", "Warna artis", "Artis & album", "#1F2937"), toggle("showAlbum", "Tampilkan album", "Artis & album"),
  number("albumSize", "Ukuran album (px)", "Artis & album", 24, 12, 60), color("albumColor", "Warna album", "Artis & album", "#64748B"),
  number("creditSize", "Ukuran (px)", "Kredit", 18, 12, 40), number("creditWeight", "Ketebalan", "Kredit", 600, 100, 900, 100),
  color("creditColor", "Warna", "Kredit", "#000000"), select("creditAlign", "Perataan", "Kredit", "left", align, alignLabels),
  select("footerType", "Isi footer", "Footer", "official-socials", ["official-socials", "logo-single", "none"], ["Media sosial resmi", "Logo utama", "Tanpa footer"]),
  number("footerWidth", "Lebar (px)", "Footer", 300, 60, 800), number("footerOpacity", "Opasitas", "Footer", 1, 0, 1, .05),
  select("footerAlign", "Posisi", "Footer", "right", align, alignLabels), number("footerGap", "Jarak kredit/footer (px)", "Footer", 20, 0, 100),
  number("lyricsFontSize", "Ukuran lirik (px)", "Lirik", 64, 28, 120), toggle("lyricsBold", "Tebal", "Lirik"),
  color("lyricsTextColor", "Warna teks", "Lirik", "#FFFFFF"), color("lyricsHighlightColor", "Warna karaoke", "Lirik", "#F1FF32"),
  color("lyricsOutlineColor", "Warna garis tepi", "Lirik", "#000000"), number("lyricsOutlineWidth", "Garis tepi (px)", "Lirik", 4, 0, 12, .5),
  toggle("lyricsBox", "Kotak latar", "Lirik", false), color("lyricsBoxColor", "Warna kotak", "Lirik", "#000000"), number("lyricsBoxOpacity", "Opasitas kotak", "Lirik", .6, 0, 1, .05),
  select("lyricsPosition", "Posisi", "Lirik", "bottom", ["top", "middle", "bottom"], ["Atas", "Tengah", "Bawah"]),
  number("lyricsMarginV", "Jarak tepi (px)", "Lirik", 640, 0, 1700), number("lyricsMarginH", "Margin samping (px)", "Lirik", 70, 0, 400),
  number("lyricsSecondaryScale", "Ukuran romaji/terjemahan", "Lirik", .6, .3, 1, .05), color("lyricsSecondaryColor", "Warna romaji/terjemahan", "Lirik", "#F3F0E9"),
  toggle("lyricsUppercase", "Huruf kapital", "Lirik", false),
  color("mediaBg", "Warna latar", "Media", "#000000"), number("mediaDuration", "Durasi foto (detik)", "Media", 15, .1, 180, .1),
];

/** Lyrics state written by the `lyrics.resolve` job and edited in the editor. Lines use the clip timeline. */
export interface MusicLyricsState {
  status: "pending" | "ready" | "failed";
  requestId?: string;
  lines: TimedLine[];
  song?: SongInfo;
  /** 0–1 alignment confidence. */
  confidence?: number;
  alignment?: "aligned" | "low_confidence" | "pending_transcript" | "manual" | "transcript_only" | "unsynced" | "none";
  ambiguous?: boolean;
  notice?: string;
  error?: string;
  /** Lines edited by hand: automatic follow-up runs must not replace them. */
  edited?: boolean;
  /**
   * The typed song title found nothing; the lyrics come from `used` (a cleaned title or the
   * automatic identification). applyLyricsResult keeps the typed text on the card (cardTitle).
   */
  titleFallback?: { typed: string; used: string; via: "cleaned" | "identified" };
  updatedAt?: string;
}

/**
 * Settings added after the first Music outputs. They are not in MUSIC_LYRICS_DEFAULTS: a saved
 * output without them renders exactly as before (Inter, no karaoke on the romaji, the song title
 * on the card), and the template defaults stay what workspaces already have.
 *  - lyricsFontFamily: one of LYRICS_FONTS (default Inter); romaji and translation use it too.
 *  - lyricsKaraokeRomanized: the romaji line fills with the karaoke highlight, in step with the line.
 *  - cardTitle: big text on the song card when it should differ from the song title (a headline);
 *    songTitle is then only used to find the lyrics and for the credit.
 */
export const MUSIC_LYRICS_OPTIONAL_DEFAULTS = { lyricsFontFamily: LYRICS_FONT_DEFAULT, lyricsKaraokeRomanized: false, cardTitle: "" } as const;
/** The card's big text: the card title, or the song title. */
export const musicCardTitle = (config: MusicLyricsConfig): string => String(config.cardTitle ?? "").trim() ? String(config.cardTitle) : String(config.songTitle ?? "");

export const MUSIC_LYRICS_DEFAULTS = {
  ...Object.fromEntries(MUSIC_LYRICS_FIELDS.map(f => [f.key, f.default])),
  width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: MUSIC_LYRICS_SLUG,
  mediaFit: "blur-backdrop", mediaScale: 1, mediaOffsetX: 0, mediaOffsetY: -260, blurIntensity: 22,
  logoPosition: "center", logoScale: 1,
  badge: "Music", songTitle: "", songArtist: "", songAlbum: "", creditLine: "",
  lyricsVisible: true, lyricsKaraoke: true, lyricsShowRomanized: true, lyricsShowTranslation: true,
  /** Global shift applied to every lyric line (seconds; negative = earlier). */
  lyricsOffsetSeconds: 0,
  lyrics: { status: "ready", lines: [] } as MusicLyricsState,
};
export type MusicLyricsConfig = Record<string, any>;
/** Defaults under the config; with a brand, the default badge is "<workspace> Music". */
const mergeMusicLyrics = (config: MusicLyricsConfig = {}, brand?: WorkspaceBrand): MusicLyricsConfig =>
  ({ ...MUSIC_LYRICS_DEFAULTS, ...(brand ? { badge: brandMusicBadge(brand) } : {}), ...config });
/** As mergeMusicLyrics, without colours the HTML could not take (validateMusicLyrics reports those). */
export const resolveMusicLyrics = (config: MusicLyricsConfig = {}, brand?: WorkspaceBrand): MusicLyricsConfig => mergeMusicLyrics(dropUnsafeColors(config), brand);

export function musicCardLeft(c: MusicLyricsConfig): number {
  return (c.cardAlign === "left" ? 0 : c.cardAlign === "right" ? 1080 - c.cardWidth : (1080 - c.cardWidth) / 2) + c.cardX;
}

const MAX_LINES = 400;
/** Lyric lines as stored in `config.lyrics.lines`: null when valid, else an Indonesian message. */
export function validateLines(lines: unknown): string | null {
  if (!Array.isArray(lines)) return "Lirik: daftar baris tidak valid.";
  if (lines.length > MAX_LINES) return `Lirik: maksimal ${MAX_LINES} baris.`;
  for (const [index, line] of lines.entries()) {
    const l = line as TimedLine;
    if (!l || typeof l !== "object" || typeof l.text !== "string" || l.text.length > 300) return `Lirik baris ${index + 1}: teks tidak valid.`;
    if (![l.start, l.end].every(v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 3600) || l.end < l.start) return `Lirik baris ${index + 1}: waktu mulai/selesai tidak valid.`;
    for (const key of ["romanized", "translation"] as const) if (l[key] !== undefined && (typeof l[key] !== "string" || l[key]!.length > 300)) return `Lirik baris ${index + 1}: ${key === "romanized" ? "romaji" : "terjemahan"} tidak valid.`;
    if (l.words !== undefined && (!Array.isArray(l.words) || l.words.length > 80 || l.words.some(w => !w || typeof w.text !== "string" || !Number.isFinite(w.start) || !Number.isFinite(w.end)))) return `Lirik baris ${index + 1}: timing kata tidak valid.`;
    if (l.romanizedParts !== undefined && (!Array.isArray(l.romanizedParts) || l.romanizedParts.length > 80 || l.romanizedParts.some(p => !p || typeof p.text !== "string" || typeof p.romanized !== "string" || p.text.length > 300 || p.romanized.length > 300))) return `Lirik baris ${index + 1}: bagian romaji tidak valid.`;
  }
  return null;
}

/**
 * Layout/value validation. `forRender` also requires the credit line: lyrics are always
 * published with their source.
 */
export function validateMusicLyrics(input: unknown, options: { duration?: number; forRender?: boolean } = {}): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi template musik tidak valid.";
  const c = mergeMusicLyrics(input as MusicLyricsConfig);
  for (const f of MUSIC_LYRICS_FIELDS) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v)) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  for (const [key, min, max] of [["mediaScale", .35, 2], ["mediaOffsetX", -1080, 1080], ["mediaOffsetY", -1920, 1920], ["blurIntensity", 0, 40], ["logoScale", .1, 2], ["lyricsOffsetSeconds", -60, 60]] as const) {
    if (typeof c[key] !== "number" || !Number.isFinite(c[key]) || c[key] < min || c[key] > max) return `${key}: nilai harus ${min}–${max}.`;
  }
  for (const key of ["lyricsVisible", "lyricsKaraoke", "lyricsShowRomanized", "lyricsShowTranslation"]) if (typeof c[key] !== "boolean") return `${key}: nilai tidak valid.`;
  for (const [key, max] of [["badge", 40], ["songTitle", 200], ["songArtist", 200], ["songAlbum", 200], ["creditLine", 240]] as const) {
    if (typeof c[key] !== "string" || c[key].length > max) return `${key}: teks maksimal ${max} karakter.`;
  }
  // Optional settings (MUSIC_LYRICS_OPTIONAL_DEFAULTS): absent means the default.
  if (c.lyricsFontFamily !== undefined && !isLyricsFontFamily(c.lyricsFontFamily)) return "Font lirik: pilihan tidak valid.";
  if (c.lyricsKaraokeRomanized !== undefined && typeof c.lyricsKaraokeRomanized !== "boolean") return "lyricsKaraokeRomanized: nilai tidak valid.";
  if (c.cardTitle !== undefined && (typeof c.cardTitle !== "string" || c.cardTitle.length > 200)) return "cardTitle: teks maksimal 200 karakter.";
  if (!["cover", "contain", "blur-backdrop"].includes(c.mediaFit)) return "mediaFit: pilihan tidak valid.";
  if (!align.includes(c.logoPosition)) return "logoPosition: pilihan tidak valid.";
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16" || c.layoutStyle !== MUSIC_LYRICS_SLUG) return "Template musik menggunakan ukuran tetap 1080 × 1920 (9:16).";
  if (musicCardLeft(c) < 0 || musicCardLeft(c) + c.cardWidth > 1080 || c.cardPadding * 2 + 100 > c.cardWidth) return "Kartu lagu keluar dari kanvas. Kurangi lebar, padding, atau geseran horizontal.";
  if (c.lyricsMarginH * 2 + 200 > 1080) return "Margin samping lirik terlalu besar.";
  const lyrics = c.lyrics;
  if (!lyrics || typeof lyrics !== "object" || Array.isArray(lyrics)) return "Data lirik tidak valid.";
  const lineIssue = validateLines(lyrics.lines ?? []);
  if (lineIssue) return lineIssue;
  if (options.forRender) {
    if (!c.creditLine.trim()) return "Isi baris kredit/sumber lagu sebelum render.";
    if (lyrics.status === "pending") return "Lirik masih dibuat. Tunggu sampai Generate lirik selesai.";
  }
  return null;
}

/** Credit line from song info: "© Label · Lirik: LRCLIB". */
export function composeMusicCredit(song?: Partial<SongInfo> | null): string {
  if (!song) return "";
  const rights = song.credit?.trim() || (song.artist?.trim() ? `© ${song.artist.trim()}` : "");
  return [rights, song.lyricsSource ? `Lirik: ${song.lyricsSource}` : ""].filter(Boolean).join(" · ");
}

/**
 * Merges a resolve result into an output config. Song fields and the credit line are only
 * replaced while they are empty or still hold the previous automatic value.
 */
export function applyLyricsResult(config: MusicLyricsConfig, next: MusicLyricsState): MusicLyricsConfig {
  const previous: Partial<SongInfo> = config.lyrics?.song ?? {};
  const song = next.song;
  const out: MusicLyricsConfig = { ...config, lyrics: next };
  if (!song) return out;
  const replace = (key: string, prevValue: string | undefined, value: string | undefined) => {
    const current = String(config[key] ?? "").trim();
    if (value && (!current || current === (prevValue ?? "").trim())) out[key] = value;
  };
  // The typed title (often a headline) found nothing and the lyrics came from another title: the
  // song title becomes the one that works, and the typed text stays on the card as the card title.
  const fallback = next.titleFallback;
  if (fallback && String(config.songTitle ?? "").trim() === fallback.typed.trim() && fallback.used.trim()) {
    if (!String(config.cardTitle ?? "").trim()) out.cardTitle = String(config.songTitle);
    out.songTitle = fallback.used;
  }
  replace("songTitle", previous.title, song.title);
  replace("songArtist", previous.artist, song.artist);
  replace("songAlbum", previous.album, song.album);
  replace("creditLine", composeMusicCredit(previous), composeMusicCredit(song));
  return out;
}

/** Lines as shown: global offset applied and cut to the clip window [0, duration). */
export function effectiveLyricLines(config: MusicLyricsConfig, duration = Infinity): TimedLine[] {
  const c = resolveMusicLyrics(config);
  const lines: TimedLine[] = Array.isArray(c.lyrics?.lines) ? c.lyrics.lines : [];
  const shifted = c.lyricsOffsetSeconds ? shiftTimedLines(lines, c.lyricsOffsetSeconds) : lines;
  return sliceTimedLines(shifted, 0, Number.isFinite(duration) ? duration : 3600).filter(line => line.end > line.start && line.text.trim());
}

export function musicLyricsAssStyle(config: MusicLyricsConfig): TimedTextStyle {
  const c = resolveMusicLyrics(config);
  return {
    ...LYRICS_STYLE_DEFAULTS,
    fontFamily: lyricsFont(c.lyricsFontFamily).family,
    fontSize: c.lyricsFontSize, bold: c.lyricsBold,
    textColor: c.lyricsTextColor, highlightColor: c.lyricsHighlightColor,
    outlineColor: c.lyricsOutlineColor, outlineWidth: c.lyricsOutlineWidth,
    box: c.lyricsBox, boxColor: c.lyricsBoxColor, boxOpacity: c.lyricsBoxOpacity,
    position: c.lyricsPosition, marginV: c.lyricsMarginV, marginH: c.lyricsMarginH,
    uppercase: c.lyricsUppercase, secondaryScale: c.lyricsSecondaryScale, secondaryColor: c.lyricsSecondaryColor,
  };
}

export function musicLyricsAssOptions(config: MusicLyricsConfig): TimedTextOptions {
  const c = resolveMusicLyrics(config);
  const font = lyricsFont(c.lyricsFontFamily);
  return {
    width: 1080, height: 1920, karaoke: c.lyricsKaraoke, showRomanized: c.lyricsShowRomanized, showTranslation: c.lyricsShowTranslation, title: c.songTitle || c.badge || "Music",
    // Only when set, so outputs without the new settings keep the same options (and ASS file).
    ...(c.lyricsKaraokeRomanized === true ? { karaokeRomanized: true } : {}),
    ...(!font.japanese && font.family !== LYRICS_FONT_DEFAULT ? { cjkFallbackFont: LYRICS_CJK_FALLBACK } : {}),
    // Music layouts (music-layouts.ts) only; the Music template never sets it.
    ...(c.lyricsRomanizedItalic === true ? { romanizedItalic: true } : {}),
  };
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const rgba = (hex: string, opacity: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${opacity})`;
/** The workspace brand's logos and footer (brandRenderAssets). */
export type MusicLyricsAssets = BrandRenderAssets;
/** No brand: no logos or social footer. Pass brandRenderAssets(workspaceBrand) to draw them. */
export const MUSIC_LYRICS_ASSETS: MusicLyricsAssets = brandRenderAssets();

/** Static layer (logo + song card), shared by the iframe preview and the transparent capture. No scripts. */
/**
 * `options.hitTargets` (editor preview only): data-preview-task on the card's badge, artist line and
 * footer (the title and credit have ids) so a click there opens that panel; the render never sets it.
 */
export function renderMusicLyricsHtml(config: MusicLyricsConfig, assets: MusicLyricsAssets = MUSIC_LYRICS_ASSETS, options: { hitTargets?: boolean } = {}): string {
  const c = resolveMusicLyrics(config);
  const hit = (task: string) => (options.hitTargets ? ` data-preview-task="${task}"` : "");
  const issue = validateMusicLyrics(c);
  if (issue) throw new Error(issue);
  const img = (src: string, style = "") => `<img src="${esc(src)}" style="display:block;object-fit:contain;max-width:100%;${style}" alt="">`;
  const logos = brandLogos(assets, c.logoType).map((logo) => logo.src);
  const logoImages = logos.length === 2 ? logos.map((src) => img(src, "width:48%")).join("") : logos.length ? img(logos[0]) : "";
  const logoW = c.logoWidth * c.logoScale;
  const logoX = (c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - logoW : (1080 - logoW) / 2) + c.logoX;
  const logo = `<div id="music-logo" style="position:absolute;top:${c.logoTop}px;left:${logoX}px;width:${logoW}px;display:flex;gap:4%;align-items:center;opacity:${c.logoOpacity}">${logoImages}</div>`;
  const badge = c.showBadge && c.badge.trim() ? `<div${hit("kategori")}><span style="display:inline-block;font:800 ${c.badgeSize}px 'Inter';background:${c.badgeBg};color:${c.badgeColor};padding:8px 12px;border-radius:${c.badgeRadius}px">${esc(c.badge)}</span></div>` : "";
  const cardTitle = musicCardTitle(c);
  const title = cardTitle.trim() ? `<div id="music-title" style="font:${c.titleWeight} ${c.titleSize}px/1.08 '${c.titleFont}';letter-spacing:-1px;color:${c.titleColor};text-align:${c.titleAlign}">${esc(cardTitle)}</div>` : "";
  const artistLine = [c.songArtist.trim() ? `<span style="font-weight:${c.artistWeight}">${esc(c.songArtist)}</span>` : "", c.showAlbum && c.songAlbum.trim() ? `<span style="font-size:${c.albumSize}px;color:${c.albumColor}">${esc(c.songAlbum)}</span>` : ""].filter(Boolean).join(`<span style="font-size:${c.albumSize}px;color:${c.albumColor}"> · </span>`);
  const artist = artistLine ? `<div${hit("judul")} style="font:${c.artistWeight} ${c.artistSize}px/1.2 '${c.titleFont}';color:${c.artistColor};text-align:${c.titleAlign}">${artistLine}</div>` : "";
  const credit = c.creditLine.trim() ? `<div id="music-credit" style="flex:1 1 240px;font:${c.creditWeight} ${c.creditSize}px/1.3 'Inter';color:${c.creditColor};text-align:${c.creditAlign}">${esc(c.creditLine)}</div>` : "";
  const footerImage = c.footerType === "logo-single" ? assets.primaryLogo : assets.socialFooter;
  const footer = c.footerType === "none" ? "" : footerImage ? img(footerImage, "width:100%;max-height:100px")
    : c.footerType === "official-socials" ? brandSocialFooterHtml(assets.brand, { fontSize: "18px", color: c.creditColor, justify: c.footerAlign === "left" ? "flex-start" : c.footerAlign === "center" ? "center" : "flex-end" }) : "";
  const footerHtml = footer ? `<div${hit("footer")} style="width:${c.footerWidth}px;max-width:100%;opacity:${c.footerOpacity};${c.footerAlign === "left" ? "order:-1" : c.footerAlign === "center" ? "margin:auto" : "margin-left:auto"}">${footer}</div>` : "";
  const card = `<section id="music-card" style="position:absolute;left:${musicCardLeft(c)}px;bottom:${c.cardBottom}px;width:${c.cardWidth}px;padding:${c.cardPadding}px;border-radius:${c.cardRadius}px;background:${rgba(c.cardBg, c.cardOpacity)};border:${c.cardBorderWidth}px solid ${c.cardBorderColor};${c.cardShadow ? "box-shadow:0 12px 36px #0004;" : ""}display:flex;flex-direction:column;gap:${c.cardGap}px;overflow-wrap:anywhere">
    ${badge}${title}${artist}
    ${credit || footerHtml ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:${c.footerGap}px;margin-top:${Math.round(c.cardGap / 2)}px">${credit}${footerHtml}</div>` : ""}
  </section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:Inter;src:url('${esc(assets.font)}') format('woff2');font-weight:100 900;font-display:block}*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative}</style></head><body>${logo}${card}</body></html>`;
}

/** DOM measurement used in both preview and capture after fonts and images load. */
export function musicLyricsOverflow(doc: Document): string | null {
  const card = doc.getElementById("music-card");
  if (card) {
    const bounds = card.getBoundingClientRect();
    if (bounds.top < 280 || bounds.height > 900 || card.scrollWidth > card.clientWidth + 2) return "Kartu lagu terlalu besar. Kurangi teks, ukuran font, padding, atau jarak bawah.";
  }
  const logo = doc.getElementById("music-logo");
  if (logo && logo.children.length) {
    const b = logo.getBoundingClientRect();
    if (b.left < 0 || b.right > 1080 || b.bottom > 1920) return "Logo keluar dari kanvas. Sesuaikan posisi atau ukurannya.";
  }
  return null;
}

/** The line on screen at `time` (clip timeline), like libass: the latest started line wins. */
export function activeLyricLine(lines: TimedLine[], time: number): TimedLine | null {
  let active: TimedLine | null = null;
  for (const line of lines) if (line.start <= time && time < line.end) active = line;
  return active;
}

/** Karaoke fill share per word (0–1) at `time`, matching ASS `\kf`: by word timing, or one sweep over the line. */
export function karaokeProgress(line: TimedLine, time: number): { text: string; fill: number }[] {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  if (line.words?.length) return line.words.map(word => ({ text: word.text, fill: clamp((time - word.start) / Math.max(0.01, word.end - word.start)) }));
  const words = line.text.split(/(\s+)/).filter(Boolean);
  const total = line.text.length || 1;
  const filled = clamp((time - line.start) / Math.max(0.01, line.end - line.start)) * total;
  let cursor = 0;
  return words.map(word => {
    const fill = clamp((filled - cursor) / word.length);
    cursor += word.length;
    return { text: word, fill };
  });
}

/**
 * CSS font size per ASS font size for Inter. libass sizes a font so its ascent + descent (OS/2
 * winAscent + winDescent: 1984 + 494 of 2048 units) fill the ASS size, so the glyphs are
 * 2048 / 2478 of a CSS font-size of the same number, and a line is the ASS size tall.
 */
export const ASS_INTER_EM = 2048 / 2478;

/**
 * HTML for the lyric block at `time`, positioned like the ASS style (alignment + margins,
 * outline, optional box, secondary lines). Used by the live preview over the video.
 */
export function musicLyricsBlockHtml(config: MusicLyricsConfig, lines: TimedLine[], time: number): string {
  const c = resolveMusicLyrics(config);
  if (!c.lyricsVisible) return "";
  const line = activeLyricLine(lines, time);
  if (!line) return "";
  // Outputs with today's settings keep exactly the block they had; the new settings get the block
  // that mirrors libass row by row (fonts, karaoke romaji).
  if (lyricsFont(c.lyricsFontFamily).family !== LYRICS_FONT_DEFAULT || c.lyricsKaraokeRomanized === true) return lyricsRowsHtml(c, line, time);
  const upper = (v: string) => (c.lyricsUppercase ? v.toUpperCase() : v);
  const o = c.lyricsOutlineWidth;
  const outline = c.lyricsBox || !o ? "" : `text-shadow:${[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.41], [0, 1.41], [-1.41, 0], [1.41, 0]].map(([x, y]) => `${(x * o).toFixed(1)}px ${(y * o).toFixed(1)}px 0 ${c.lyricsOutlineColor}`).join(",")};`;
  const box = c.lyricsBox ? `background:${rgba(c.lyricsBoxColor, c.lyricsBoxOpacity)};padding:${Math.max(8, o * 3) * .6}px ${Math.max(8, o * 3)}px;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : "";
  const main = c.lyricsKaraoke
    ? karaokeProgress(line, time).map(({ text, fill }) => /^\s+$/.test(text) ? text : `<span style="color:${fill >= 1 ? c.lyricsHighlightColor : fill <= 0 ? c.lyricsTextColor : "transparent"};${fill > 0 && fill < 1 ? `background:linear-gradient(90deg,${c.lyricsHighlightColor} ${(fill * 100).toFixed(1)}%,${c.lyricsTextColor} ${(fill * 100).toFixed(1)}%);-webkit-background-clip:text;background-clip:text;` : ""}">${esc(upper(text))}</span>`).join(line.words?.length ? " " : "")
    : esc(upper(line.text));
  // ASS font sizes are libass sizes: the font's ascent + descent, not CSS's em box (see ASS_INTER_EM).
  const em = (size: number) => Number((size * ASS_INTER_EM).toFixed(2));
  const secondarySize = Math.round(c.lyricsFontSize * c.lyricsSecondaryScale);
  const secondary = (text?: string) => text ? `<br><span style="font-size:${em(secondarySize)}px;font-weight:400;color:${c.lyricsSecondaryColor}">${esc(text)}</span>` : "";
  const vertical = c.lyricsPosition === "top" ? `top:${c.lyricsMarginV}px;` : c.lyricsPosition === "middle" ? "top:50%;transform:translateY(-50%);" : `bottom:${c.lyricsMarginV}px;`;
  return `<div id="music-lyrics" style="position:absolute;left:${c.lyricsMarginH}px;right:${c.lyricsMarginH}px;${vertical}text-align:center;font:${c.lyricsBold ? 700 : 400} ${em(c.lyricsFontSize)}px/${c.lyricsFontSize}px Inter,sans-serif;color:${c.lyricsTextColor};${outline}overflow-wrap:anywhere"><span style="${box}">${main}${c.lyricsShowRomanized ? secondary(line.romanized) : ""}${c.lyricsShowTranslation ? secondary(line.translation) : ""}</span></div>`;
}

/**
 * The lyric block drawn row by row like libass (lyricsRowsHtml) whatever the font: the music
 * layouts (music-layouts.ts) use it for their centred lyric block.
 */
export function musicLyricsRowsBlockHtml(config: MusicLyricsConfig, lines: TimedLine[], time: number): string {
  const c = resolveMusicLyrics(config);
  if (!c.lyricsVisible) return "";
  const line = activeLyricLine(lines, time);
  return line ? lyricsRowsHtml(c, line, time) : "";
}

/** Karaoke fill (0–1) of a span at `time`, like ASS `\kf`. */
export const spanFill = (span: KaraokeSpan, time: number) => Math.min(1, Math.max(0, (time - span.start) / Math.max(0.01, span.end - span.start)));

/** One karaoke piece: sung colour, unsung colour, or a left-to-right split while it is being sung. */
export function karaokePiece(html: string, fill: number, base: string, highlight: string): string {
  if (/^\s*$/.test(html)) return html;
  if (fill <= 0 || fill >= 1) return `<span style="color:${fill >= 1 ? highlight : base};">${html}</span>`;
  // While sung: the unsung text with a highlighted copy on top, cut at the fill. (A gradient
  // clipped to the text would sit under the outline's text-shadow and turn black.)
  return `<span style="position:relative;color:${base};">${html}<span aria-hidden="true" data-fill="${(fill * 100).toFixed(1)}" style="position:absolute;left:0;top:0;width:${(fill * 100).toFixed(1)}%;overflow:hidden;white-space:nowrap;color:${highlight};">${html}</span></span>`;
}

/**
 * One `\kf` sweep over a whole line: libass fills by x across every row at once, from the left
 * edge of the widest row to its right edge; rows are centred, so a narrower row starts later.
 */
function sweepRows(rows: string[], fill: number, size: number): number[] {
  const widths = rows.map((row) => Math.max(1, estimateTextWidth(row, size)));
  const widest = Math.max(...widths);
  return widths.map((width) => Math.min(1, Math.max(0, (fill * widest - (widest - width) / 2) / width)));
}

/**
 * The lyric block drawn the way libass lays out the ASS event (buildAssDocument), for a chosen
 * font or karaoke romaji. Each row is its ASS size tall (fonts are built so winAscent + winDescent
 * = hhea ascent + descent, see lyrics-fonts), the container's own line height is 0 so secondary
 * rows are their smaller size, Japanese lines break where the ASS breaks them, and Latin lines
 * wrap balanced like libass. Karaoke pieces use the same spans and times as the ASS.
 */
function lyricsRowsHtml(c: MusicLyricsConfig, line: TimedLine, time: number): string {
  const font = lyricsFont(c.lyricsFontFamily);
  const size = c.lyricsFontSize;
  const em = (value: number) => Number((value * font.assEm).toFixed(2));
  const upper = (v: string) => (c.lyricsUppercase ? v.toUpperCase() : v);
  const maxWidth = (1080 - 2 * c.lyricsMarginH) * 0.94;
  const o = c.lyricsOutlineWidth;
  const outline = c.lyricsBox || !o ? "" : `text-shadow:${[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.41], [0, 1.41], [-1.41, 0], [1.41, 0]].map(([x, y]) => `${(x * o).toFixed(1)}px ${(y * o).toFixed(1)}px 0 ${c.lyricsOutlineColor}`).join(",")};`;
  const box = c.lyricsBox ? `background:${rgba(c.lyricsBoxColor, c.lyricsBoxOpacity)};padding:${Math.max(8, o * 3) * .6}px ${Math.max(8, o * 3)}px;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : "";
  // A Latin font draws Japanese runs in the fallback at the fallback's own ASS size, as libass
  // does after `\fn` (the browser would otherwise use the Latin font's size for them).
  const fallback = !font.japanese && font.family !== LYRICS_FONT_DEFAULT ? lyricsFont(LYRICS_CJK_FALLBACK) : null;
  const cjkRuns = new RegExp(`${CJK_CHAR.source}+`, "g");
  const text = (value: string) => {
    const html = esc(value).replace(/\n/g, "<br>");
    return fallback ? html.replace(cjkRuns, (run) => `<span style="font-family:'${fallback.family}',sans-serif;font-size:${(fallback.assEm / font.assEm).toFixed(4)}em">${run}</span>`) : html;
  };
  const romajiKaraoke = c.lyricsKaraoke && c.lyricsKaraokeRomanized === true && c.lyricsShowRomanized && !!line.romanized?.trim();
  const mainSpans = romajiKaraoke ? karaokeMainSpans(line) : null;
  let main: string;
  if (c.lyricsKaraoke && (mainSpans || line.words?.length)) {
    const words = line.words ?? [];
    const spans: KaraokeSpan[] = mainSpans ?? words.map((word, index) => ({ ...word, text: word.text + (words[index + 1] && needsSpaceBetween(word.text, words[index + 1].text) ? " " : "") }));
    const units = mainSpans ? mainSpans.map((span) => span.text) : words.map((word) => word.text);
    const breaks = CJK_CHAR.test(line.text) ? balancedBreaks(units, size, maxWidth) : new Set<number>();
    main = spans.map((span, index) => `${breaks.has(index) ? "<br>" : ""}${karaokePiece(text(upper(span.text)), spanFill(span, time), c.lyricsTextColor, c.lyricsHighlightColor)}`).join("");
  } else if (c.lyricsKaraoke) {
    // One sweep over the line. Japanese rows (broken here as in the ASS) fill together like libass;
    // Latin lines wrap in the browser, so their words fill in turn by character share.
    const rows = wrapCjkText(upper(line.text), size, maxWidth).split("\n");
    const fill = spanFill(line, time);
    if (CJK_CHAR.test(line.text)) {
      const fills = sweepRows(rows, fill, size);
      main = rows.map((row, index) => karaokePiece(text(row), fills[index], c.lyricsTextColor, c.lyricsHighlightColor)).join("<br>");
    } else {
      main = karaokeProgress({ ...line, text: upper(line.text), words: undefined }, time).map(({ text: word, fill: share }) => karaokePiece(text(word), share, c.lyricsTextColor, c.lyricsHighlightColor)).join("");
    }
  } else {
    main = text(wrapCjkText(upper(line.text), size, maxWidth));
  }
  const secondarySize = Math.round(size * c.lyricsSecondaryScale);
  const row = (inner: string, italic = false) => `<br><span style="font-size:${em(secondarySize)}px;line-height:${secondarySize}px;font-weight:400;${italic ? "font-style:italic;" : ""}color:${c.lyricsSecondaryColor}">${inner}</span>`;
  const romajiSpans = romajiKaraoke ? karaokeRomajiSpans(line) : null;
  const italic = c.lyricsRomanizedItalic === true;
  const romaji = romajiSpans ? row(romajiSpans.map((span) => karaokePiece(text(span.text), spanFill(span, time), c.lyricsSecondaryColor, c.lyricsHighlightColor)).join(""), italic)
    : c.lyricsShowRomanized && line.romanized ? row(text(line.romanized), italic) : "";
  const translation = c.lyricsShowTranslation && line.translation ? row(text(line.translation)) : "";
  const vertical = c.lyricsPosition === "top" ? `top:${c.lyricsMarginV}px;` : c.lyricsPosition === "middle" ? "top:50%;transform:translateY(-50%);" : `bottom:${c.lyricsMarginV}px;`;
  return `<div id="music-lyrics" data-font="${esc(font.family)}" style="position:absolute;left:${c.lyricsMarginH}px;right:${c.lyricsMarginH}px;${vertical}text-align:center;font:${c.lyricsBold ? 700 : 400} ${em(size)}px/0 ${lyricsCssFamily(font.family)};color:${c.lyricsTextColor};${outline}overflow-wrap:anywhere;text-wrap:balance"><span style="${box}"><span style="line-height:${size}px">${main}</span>${romaji}${translation}</span></div>`;
}

/** Matches CSS object-fit followed by scale + translation about the canvas centre (as Reels Card). */
export function musicLyricsVideoFilter(config: MusicLyricsConfig, duration: number, lyricsFilter?: string): string {
  const c = resolveMusicLyrics(config);
  const issue = validateMusicLyrics(c, { duration });
  if (issue) throw new Error(issue);
  const fit = c.mediaFit === "cover" ? "increase" : "decrease";
  const sizeW = Math.round(1080 * c.mediaScale / 2) * 2, sizeH = Math.round(1920 * c.mediaScale / 2) * 2;
  const bg = c.mediaFit === "blur-backdrop"
    ? `[base]split[foreground][back];[back]${blurBackdropFilter(c.blurIntensity)}[bg]`
    : `[base]null[foreground];color=c=${c.mediaBg.replace("#", "0x")}:s=1080x1920:r=30:d=${duration}[bg]`;
  return `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30[base];${bg};[foreground]scale=${sizeW}:${sizeH}:force_original_aspect_ratio=${fit}:flags=lanczos[fg];[bg][fg]overlay=x=(W-w)/2+${c.mediaOffsetX}:y=(H-h)/2+${c.mediaOffsetY}:shortest=1[media];[media][1:v]overlay=0:0:eof_action=repeat[branded];[branded]${lyricsFilter && c.lyricsVisible ? lyricsFilter : "null"}[out]`;
}

/**
 * Editor autosaves send the whole config; keep a newer server-side lyrics result (written by the
 * `lyrics.resolve` job) instead of the editor's stale copy. Hand edits (`edited`) of the same
 * request win. `updatedAt` is only ever set on the server (API + worker).
 */
export function mergeIncomingLyrics(existing: MusicLyricsConfig | null | undefined, incoming: MusicLyricsConfig): MusicLyricsConfig {
  const stored = existing?.lyrics as MusicLyricsState | undefined;
  const sent = incoming?.lyrics as MusicLyricsState | undefined;
  if (!stored?.updatedAt || !sent) return incoming;
  if (stored.updatedAt <= (sent.updatedAt ?? "")) return incoming;
  if (stored.requestId === sent.requestId && sent.edited) return incoming;
  return applyLyricsResult(incoming, stored);
}
