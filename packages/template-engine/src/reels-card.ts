/** Shared, browser-safe composition contract. All geometry uses export pixels. */
/**
 * The bottom of a 1080 × 1920 Reel that Instagram and TikTok cover with the caption, account name
 * and buttons (y 1500–1920). A card whose bottom edge sits in it is partly hidden in the apps.
 */
export const REELS_CAPTION_ZONE = 420;
/** The card's distance from the bottom that keeps it just above the caption zone. */
export const REELS_SAFE_CARD_BOTTOM = REELS_CAPTION_ZONE + 16;
import { brandCategory, brandFontFace, brandLogos, brandRenderAssets, brandSocialFooterHtml, type BrandRenderAssets, type WorkspaceBrand } from "./brand";
import { blurBackdropFilter } from "./blur-backdrop";
import { dropUnsafeColors } from "./css-safety";
import { keptRange, shownBetween, type MediaPiece } from "./media-pieces";
import { BADGE_PATH, TWEET_BADGE_COLORS, TWEET_THEMES, X_LOGO_PATH, formatTweetText, safeTweetAvatar, tweetIcon, tweetThemeOf, tweetVerifiedOf } from "./tweet-parts";
export const REELS_CARD_ID = "tmpl_reels_card";
export const REELS_CARD_SLUG = "reels-card";
export const isReelsCard = (id: unknown) => id === REELS_CARD_ID || id === REELS_CARD_SLUG;

export interface ReelsCardField {
  key: string; label: string; group: "Kartu" | "Logo" | "Badge" | "Judul" | "Subjudul" | "Kredit" | "Footer" | "Media";
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean; min?: number; max?: number; step?: number; options?: string[];
  /** Option labels shown in the editor (same order as options). */
  optionLabels?: string[];
  /**
   * Values that are valid but not offered: a brand kit sets them together with what they need (a
   * custom logo, a footer text). The editor shows the one in use under this label and keeps it.
   */
  otherLabels?: Record<string, string>;
}
const number = (key: string, label: string, group: ReelsCardField["group"], value: number, min: number, max: number, step = 1): ReelsCardField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: ReelsCardField["group"], value: string): ReelsCardField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: ReelsCardField["group"], value: string, options: string[], optionLabels?: string[], otherLabels?: Record<string, string>): ReelsCardField => ({ key, label, group, type: "select", default: value, options, ...(optionLabels ? { optionLabels } : {}), ...(otherLabels ? { otherLabels } : {}) });
const visible = (key: string, label: string, group: ReelsCardField["group"], value = true): ReelsCardField => ({ key, label, group, type: "checkbox", default: value });
const align = ["left", "center", "right"];
const fonts = ["Inter", "Arial", "Georgia"];
export const REELS_CARD_FIELDS: ReelsCardField[] = [
  color("cardBg", "Warna kartu", "Kartu", "#FFFFFF"), number("cardOpacity", "Opasitas latar", "Kartu", 1, 0, 1, .05),
  number("cardWidth", "Lebar (px)", "Kartu", 1024, 300, 1080), select("cardAlign", "Posisi kartu", "Kartu", "center", align),
  // A new card stands on top of the caption zone (245 px until 24 Dec 2026: its lowest lines were
  // hidden in the apps). Every design stores its own value, so older cards keep their place.
  number("cardX", "Geser horizontal (px)", "Kartu", 0, -540, 540), number("cardBottom", "Jarak bawah (px)", "Kartu", REELS_CAPTION_ZONE, 0, 1500),
  number("cardPadding", "Padding (px)", "Kartu", 26, 0, 100), number("cardRadius", "Radius (px)", "Kartu", 48, 0, 200),
  number("cardGap", "Jarak elemen (px)", "Kartu", 18, 0, 80), number("cardBorderWidth", "Tebal bingkai (px)", "Kartu", 0, 0, 12),
  color("cardBorderColor", "Warna bingkai", "Kartu", "#FFFFFF"), visible("cardShadow", "Bayangan", "Kartu", false),
  // The render always read these three; the editor had no control for them until 1 Dec 2026.
  select("logoType", "Pilihan logo", "Logo", "dual", ["dual", "mokultur", "ngobrolin", "none"], ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"], { custom: "Logo dari brand kit" }),
  number("logoWidth", "Ukuran logo (px)", "Logo", 220, 40, 600), number("logoTop", "Jarak atas (px)", "Logo", 110, 0, 1700),
  number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500), number("logoOpacity", "Opasitas", "Logo", 1, 0, 1, .05),
  visible("showBadges", "Tampilkan badge", "Badge"), color("categoryBg", "Warna badge", "Badge", "#F1FF32"), color("categoryColor", "Warna teks badge", "Badge", "#000000"), select("badgeFont", "Font", "Badge", "Inter", fonts),
  number("badgeSize", "Ukuran (px)", "Badge", 22, 12, 60), number("badgeWeight", "Ketebalan", "Badge", 700, 100, 900, 100),
  number("badgeGap", "Jarak badge (px)", "Badge", 16, 0, 80), number("badgePadding", "Padding (px)", "Badge", 8, 0, 40),
  number("badgeRadius", "Radius (px)", "Badge", 8, 0, 50), select("badgeAlign", "Perataan", "Badge", "left", align),
  select("headlineFont", "Font", "Judul", "Inter", fonts), number("headlineWeight", "Ketebalan", "Judul", 400, 100, 900, 100),
  select("headlineAlign", "Perataan", "Judul", "left", align),
  select("subtitleFont", "Font", "Subjudul", "Inter", fonts), number("subtitleSize", "Ukuran (px)", "Subjudul", 30, 16, 80),
  number("subtitleWeight", "Ketebalan", "Subjudul", 400, 100, 900, 100), number("subtitleLineHeight", "Tinggi baris", "Subjudul", 1.25, .8, 2, .05),
  select("subtitleAlign", "Perataan", "Subjudul", "left", align),
  visible("showSource", "Tampilkan kredit", "Kredit"), select("sourceFont", "Font", "Kredit", "Inter", fonts),
  number("sourceSize", "Ukuran (px)", "Kredit", 18, 12, 50), number("sourceWeight", "Ketebalan", "Kredit", 700, 100, 900, 100),
  color("sourceColor", "Warna", "Kredit", "#000000"), select("sourceAlign", "Perataan", "Kredit", "left", align),
  select("footerType", "Isi footer", "Footer", "official-socials", ["official-socials", "logo-single", "none"], ["Media sosial resmi", "Logo utama", "Tanpa footer"], { text: "Teks dari brand kit", custom: "Gambar dari brand kit" }),
  number("footerWidth", "Lebar (px)", "Footer", 330, 60, 800), number("footerOpacity", "Opasitas", "Footer", 1, 0, 1, .05),
  number("footerSize", "Ukuran teks (px)", "Footer", 18, 12, 50), color("footerColor", "Warna teks", "Footer", "#000000"),
  select("footerFont", "Font", "Footer", "Inter", fonts), select("footerAlign", "Posisi", "Footer", "right", align),
  number("footerGap", "Jarak kredit/footer (px)", "Footer", 20, 0, 100),
  color("mediaBg", "Warna latar", "Media", "#000000"), number("mediaOffsetX", "Geser horizontal (px)", "Media", 0, -1080, 1080),
  number("mediaDuration", "Durasi foto (detik)", "Media", 10, .1, 180, .1),
];

export const REELS_CARD_DEFAULTS = {
  ...Object.fromEntries(REELS_CARD_FIELDS.map(f => [f.key, f.default])),
  width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: REELS_CARD_SLUG,
  category: "Music", categoryBg: "#F1FF32", categoryColor: "#000000",
  headlineColor: "#000000", headlineBg: "transparent", headlineSize: 64, headlineLineHeight: 1.12, headlineLetterSpacing: -2,
  subtitleColor: "#475569", showSubtitle: false, mediaFit: "cover", mediaScale: 1, mediaOffsetY: 0, blurIntensity: 20,
  logoType: "dual", logoPosition: "center", logoScale: 1, badgeScale: 1, watermarkScale: 1, footerType: "official-socials",
  cardVisible: true, cardStartSeconds: 0, cardDurationSeconds: 5 as number | null,
  // Potong video (9 Nov 2026): the part of the source video the reel uses, in the video's own
  // seconds; null end = to the video's end. Card and insert seconds are the video's too.
  mediaTrimStart: 0, mediaTrimEnd: null as number | null,
  // Waktu logo (9 Nov 2026): the logo row shows from logoStartSeconds for logoDurationSeconds (null = to the end), fading when asked.
  logoStartSeconds: 0, logoDurationSeconds: null as number | null, logoFade: false,
  // "tweet": the card is a post from X (its account, text and counts; headline = the tweet's text).
  cardStyle: "editorial", tweetTheme: "light", tweetStats: true,
};
/** The X post a tweet-style card shows (filled by "Ambil tweet"); the text is the headline. */
export const REELS_TWEET_KEYS = ["tweetName", "tweetHandle", "tweetVerified", "tweetAvatar", "tweetDate", "tweetViews", "tweetReplies", "tweetReposts", "tweetLikes", "tweetUrl"] as const;
export type ReelsCardConfig = Record<string, any>;

/**
 * Sisipan gambar (9 Nov 2026): a photo of the content shown over the video from one second to
 * another (a screenshot of the post, a poster, a face), above the logo and under the card. Export
 * pixels; `height` null keeps the photo's own ratio, a number crops it to that box (cover).
 */
export interface ReelsInsert {
  id: string;
  /** A media asset of the content (an image). */
  assetId: string;
  start: number;
  /** Seconds shown; null = until the end of the video. */
  duration: number | null;
  x: number;
  y: number;
  width: number;
  height: number | null;
  radius: number;
  shadow: boolean;
  /** Fades in and out (REELS_INSERT_FADE seconds). */
  fade: boolean;
  /** Where a cropped photo (height set) is centred, in % (CSS object-position); 50/50 when absent. */
  focusX?: number;
  focusY?: number;
  /** Comes in from below (REELS_INSERT_SLIDE px over the fade time). */
  slide?: boolean;
}
export const REELS_INSERT_MAX = 10;
export const REELS_INSERT_FADE = 0.35;
/** How far a sliding insert travels (export px). */
export const REELS_INSERT_SLIDE = 60;
export const REELS_INSERT_DEFAULTS = { duration: 3 as number | null, x: 180, y: 520, width: 720, height: null as number | null, radius: 32, shadow: true, fade: true };
const INSERT_ID = /^[A-Za-z0-9_-]{1,40}$/;
const ASSET_ID = /^[A-Za-z0-9_.-]{1,120}$/;
/** A new insert for an image, starting at `at` seconds (the preview's playhead), with the defaults. */
export function newReelsInsert(assetId: string, at = 0, id = `ins_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`): ReelsInsert {
  return { id, assetId, start: Math.round(Math.max(0, Math.min(180, at)) * 10) / 10, ...REELS_INSERT_DEFAULTS };
}
/** The config's inserts, an empty list when it has none. */
export const reelsInserts = (config: ReelsCardConfig): ReelsInsert[] => (Array.isArray(config?.inserts) ? config.inserts as ReelsInsert[] : []);
const finite = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
/** Why an insert cannot be used, or null. `duration` is the video's, when known. */
export function validateReelsInsert(input: unknown, index: number, duration?: number): string | null {
  const name = `Sisipan gambar ${index + 1}`;
  if (!input || typeof input !== "object" || Array.isArray(input)) return `${name}: tidak valid.`;
  const i = input as Record<string, unknown>;
  if (typeof i.id !== "string" || !INSERT_ID.test(i.id)) return `${name}: id tidak valid.`;
  if (typeof i.assetId !== "string" || !ASSET_ID.test(i.assetId)) return `${name}: pilih gambar dari aset konten ini.`;
  if (!finite(i.start, 0, 180)) return `${name}: mulai harus 0–180 detik.`;
  if (i.duration !== null && (!finite(i.duration, 0.1, 180))) return `${name}: durasi harus 0,1–180 detik, atau sampai akhir video.`;
  if (!finite(i.width, 80, 1080)) return `${name}: lebar harus 80–1080 px.`;
  if (i.height !== null && !finite(i.height, 80, 1920)) return `${name}: tinggi harus 80–1920 px, atau mengikuti gambar.`;
  if (!finite(i.x, -1080, 1080) || !finite(i.y, -1920, 1920)) return `${name}: posisi di luar jangkauan.`;
  if (!finite(i.radius, 0, 200)) return `${name}: radius harus 0–200 px.`;
  if (typeof i.shadow !== "boolean" || typeof i.fade !== "boolean") return `${name}: nilai tidak valid.`;
  if ((i.focusX !== undefined && !finite(i.focusX, 0, 100)) || (i.focusY !== undefined && !finite(i.focusY, 0, 100))) return `${name}: fokus gambar harus 0–100.`;
  if (i.slide !== undefined && typeof i.slide !== "boolean") return `${name}: nilai tidak valid.`;
  const x = i.x as number, y = i.y as number, w = i.width as number, h = (i.height as number | null) ?? 80;
  if (x + w < 80 || x > 1000 || y + h < 80 || y > 1840) return `${name}: keluar dari kanvas. Geser gambarnya kembali.`;
  if (duration !== undefined && (i.start as number) >= duration) return `${name}: mulai harus sebelum akhir video.`;
  return null;
}
/** When the insert leaves the screen: its end, or the video's. */
export const reelsInsertEnd = (insert: Pick<ReelsInsert, "start" | "duration">, duration = Infinity) => (insert.duration === null ? duration : Math.min(duration, insert.start + insert.duration));
export function reelsInsertShown(insert: Pick<ReelsInsert, "start" | "duration">, time: number, duration = Infinity): boolean {
  return time >= insert.start && time < reelsInsertEnd(insert, duration);
}

/** The shortest kept part of a video (seconds). */
export const REELS_TRIM_MIN = 0.5;
/**
 * The part of the source video the reel uses (Potong video), in the video's seconds: from
 * mediaTrimStart to mediaTrimEnd (or the video's end), never shorter than REELS_TRIM_MIN and never
 * past the video. `sourceDuration` is the video's length when known (a still uses mediaDuration).
 * In pieces (Belah klip): their outer bounds, the length they play, and the pieces.
 */
export function reelsCardRange(config: ReelsCardConfig, sourceDuration: number): { start: number; end: number; duration: number; pieces?: MediaPiece[] } {
  const c = mergeReelsCard(config);
  const total = Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 0;
  if (total && Array.isArray(c.mediaPieces) && c.mediaPieces.length) {
    const kept = keptRange(c, total);
    return { start: kept.start, end: kept.end, duration: kept.duration, ...(kept.pieces ? { pieces: kept.pieces } : {}) };
  }
  const start = Math.max(0, Math.min(Number(c.mediaTrimStart) || 0, Math.max(0, total - REELS_TRIM_MIN)));
  const end = Math.max(start + REELS_TRIM_MIN, Math.min(total, c.mediaTrimEnd === null || c.mediaTrimEnd === undefined ? total : Number(c.mediaTrimEnd)));
  return { start, end: total ? Math.min(total, end) : end, duration: Math.max(0, (total ? Math.min(total, end) : end) - start) };
}
/** The rendered reel's length: the kept part of the video. */
export const reelsCardOutputDuration = (config: ReelsCardConfig, sourceDuration: number) => reelsCardRange(config, sourceDuration).duration;

/** Defaults under the config; with a brand, the default category is "<brand category>, Music". */
const mergeReelsCard = (config: ReelsCardConfig = {}, brand?: WorkspaceBrand): ReelsCardConfig =>
  ({ ...REELS_CARD_DEFAULTS, ...(brand ? { category: brandCategory(brand, "Music") } : {}), ...config });
/** As mergeReelsCard, without colours the HTML could not take (validateReelsCard reports those). */
export const resolveReelsCard = (config: ReelsCardConfig = {}, brand?: WorkspaceBrand): ReelsCardConfig => mergeReelsCard(dropUnsafeColors(config), brand);

export function cardLeft(c: ReelsCardConfig): number {
  return (c.cardAlign === "left" ? 0 : c.cardAlign === "right" ? 1080 - c.cardWidth : (1080 - c.cardWidth) / 2) + c.cardX;
}

/** Only allow uploaded branding paths, never arbitrary network/local filesystem URLs. */
export function validReelsBrandUrl(value: unknown): boolean {
  if (value === "" || value === undefined) return true;
  return typeof value === "string" && /^\/api\/storage\/branding\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes("..");
}

export function validateReelsCard(input: unknown, duration?: number): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi kartu tidak valid.";
  const c = mergeReelsCard(input);
  for (const f of REELS_CARD_FIELDS) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v) && !(f.otherLabels && Object.hasOwn(f.otherLabels, v))) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  for (const [key, min, max] of [["cardStartSeconds", 0, 180], ["headlineSize", 24, 140], ["headlineLineHeight", .8, 2], ["headlineLetterSpacing", -6, 10], ["mediaScale", .35, 2], ["mediaOffsetY", -1920, 1920], ["blurIntensity", 0, 40], ["logoScale", .1, 2], ["badgeScale", .35, 1.5], ["watermarkScale", .1, 2]] as const) {
    if (typeof c[key] !== "number" || !Number.isFinite(c[key]) || c[key] < min || c[key] > max) return `${key}: nilai harus ${min}–${max}.`;
  }
  if (c.cardDurationSeconds !== null && (typeof c.cardDurationSeconds !== "number" || !Number.isFinite(c.cardDurationSeconds) || c.cardDurationSeconds <= 0 || c.cardDurationSeconds > 180)) return "Durasi kartu harus lebih dari 0 dan maksimal 180 detik.";
  if (typeof c.logoStartSeconds !== "number" || !Number.isFinite(c.logoStartSeconds) || c.logoStartSeconds < 0 || c.logoStartSeconds > 180) return "Mulai logo harus 0–180 detik.";
  if (c.logoDurationSeconds !== null && (typeof c.logoDurationSeconds !== "number" || !Number.isFinite(c.logoDurationSeconds) || c.logoDurationSeconds <= 0 || c.logoDurationSeconds > 180)) return "Durasi logo harus lebih dari 0 dan maksimal 180 detik.";
  if (typeof c.logoFade !== "boolean") return "logoFade: nilai tidak valid.";
  for (const key of ["cardVisible", "showSubtitle"]) if (typeof c[key] !== "boolean") return `${key}: nilai tidak valid.`;
  for (const key of ["categoryBg", "categoryColor", "headlineColor", "subtitleColor"]) if (!/^#[\da-f]{6}$/i.test(c[key])) return `${key}: warna tidak valid.`;
  for (const [key, values] of Object.entries({ mediaFit: ["cover", "contain", "blur-backdrop"], logoType: ["dual", "mokultur", "ngobrolin", "custom", "none"], logoPosition: align, footerType: ["official-socials", "logo-single", "text", "custom", "none"] })) if (!values.includes(c[key])) return `${key}: pilihan tidak valid.`;
  for (const key of ["customLogoUrl", "customFooterUrl"]) if (!validReelsBrandUrl(c[key])) return "Gunakan gambar branding yang diunggah ke Ngomten.";
  if (!["editorial", "tweet"].includes(c.cardStyle)) return "Gaya kartu tidak valid.";
  if (!["light", "dim", "dark"].includes(c.tweetTheme) || typeof c.tweetStats !== "boolean") return "Tema tweet tidak valid.";
  if (c.tweetAvatar && !safeTweetAvatar(c.tweetAvatar)) return "Foto profil tweet tidak valid. Ambil ulang tweet-nya.";
  if (c.tweetVerified && !tweetVerifiedOf(c.tweetVerified)) return "Centang tweet tidak valid.";
  for (const key of REELS_TWEET_KEYS) if (key !== "tweetAvatar" && c[key] !== undefined && (typeof c[key] !== "string" || c[key].length > 200)) return `${key}: teks tidak valid.`;
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16" || c.layoutStyle !== REELS_CARD_SLUG) return "Reels Card menggunakan ukuran tetap 1080 × 1920 (9:16).";
  if (cardLeft(c) < 0 || cardLeft(c) + c.cardWidth > 1080 || c.cardPadding * 2 + 100 > c.cardWidth) return "Kartu keluar dari kanvas. Kurangi lebar, padding, atau geseran horizontal.";
  if (typeof c.mediaTrimStart !== "number" || !Number.isFinite(c.mediaTrimStart) || c.mediaTrimStart < 0 || c.mediaTrimStart > 180 - REELS_TRIM_MIN) return `Potong video: mulai harus 0–${180 - REELS_TRIM_MIN} detik.`;
  if (c.mediaTrimEnd !== null && (typeof c.mediaTrimEnd !== "number" || !Number.isFinite(c.mediaTrimEnd) || c.mediaTrimEnd > 180 || c.mediaTrimEnd < c.mediaTrimStart + REELS_TRIM_MIN)) return `Potong video: akhir harus paling sedikit ${REELS_TRIM_MIN} detik setelah mulai, maksimal 180 detik.`;
  if (duration !== undefined && c.mediaTrimStart > duration - REELS_TRIM_MIN) return "Potong video: mulai terlalu dekat dengan akhir video.";
  // The card and the inserts must start inside the kept part of the video.
  const keptEnd = duration !== undefined ? reelsCardRange(c, duration).end : undefined;
  if (keptEnd !== undefined && c.cardVisible && c.cardStartSeconds >= keptEnd) return "Mulai kartu harus sebelum akhir video.";
  if (keptEnd !== undefined && c.logoType !== "none" && c.logoStartSeconds >= keptEnd) return "Mulai logo harus sebelum akhir video.";
  if (c.inserts !== undefined) {
    if (!Array.isArray(c.inserts)) return "Sisipan gambar tidak valid.";
    if (c.inserts.length > REELS_INSERT_MAX) return `Maksimal ${REELS_INSERT_MAX} sisipan gambar.`;
    const ids = new Set<string>();
    for (const [index, insert] of (c.inserts as unknown[]).entries()) {
      const issue = validateReelsInsert(insert, index, keptEnd);
      if (issue) return issue;
      const id = (insert as ReelsInsert).id;
      if (ids.has(id)) return `Sisipan gambar ${index + 1}: id ganda.`;
      ids.add(id);
    }
  }
  return null;
}

export function reelsCardShown(config: ReelsCardConfig, time: number, duration = Infinity): boolean {
  const c = resolveReelsCard(config);
  const end = c.cardDurationSeconds === null ? duration : Math.min(duration, c.cardStartSeconds + c.cardDurationSeconds);
  return c.cardVisible && time >= c.cardStartSeconds && time < end;
}
/** The logo row at `time` (video seconds): there is one, and its window holds the second. */
export function reelsLogoShown(config: ReelsCardConfig, time: number, duration = Infinity): boolean {
  const c = resolveReelsCard(config);
  if (c.logoType === "none") return false;
  const end = c.logoDurationSeconds === null ? duration : Math.min(duration, c.logoStartSeconds + c.logoDurationSeconds);
  return time >= c.logoStartSeconds && time < end;
}
/** The logo row is timed: it does not span the whole reel (so the render needs a window). */
export const reelsLogoTimed = (config: ReelsCardConfig) => { const c = resolveReelsCard(config); return c.logoType !== "none" && (c.logoStartSeconds > 0 || c.logoDurationSeconds !== null); };

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const rgba = (hex: string, opacity: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${opacity})`;
const justify = (a: string) => a === "left" ? "flex-start" : a === "right" ? "flex-end" : "center";
/** The workspace brand's logos and footer (brandRenderAssets), plus this output's uploads and the inserts' images (asset id → src). */
export type ReelsCardAssets = BrandRenderAssets & { insertImages?: Record<string, string> };
/** No brand: no logos or social footer. Pass brandRenderAssets(workspaceBrand) to draw them. */
export const REELS_CARD_ASSETS: ReelsCardAssets = brandRenderAssets();

/** HTML is shared by iframe preview and transparent server captures; it contains no scripts. */
/**
 * `options.hitTargets` (editor preview only): data-preview-task on the card's parts (badge, title,
 * subtitle, credit, footer) so a click there opens that panel; the render never sets it.
 */
/** Layers: "all", "logo", "card", "inserts" (every insert) or "insert:<id>" (one insert alone). */
export type ReelsCardLayer = "all" | "logo" | "card" | "inserts" | `insert:${string}`;
export function renderReelsCardHtml(config: ReelsCardConfig, layer: ReelsCardLayer = "all", assets: ReelsCardAssets = REELS_CARD_ASSETS, options: { hitTargets?: boolean } = {}): string {
  const c = resolveReelsCard(config);
  const hit = (task: string) => (options.hitTargets ? ` data-preview-task="${task}"` : "");
  const validation = validateReelsCard(c);
  if (validation) throw new Error(validation);
  const insertsShown = layer === "all" || layer === "inserts" ? reelsInserts(c) : layer.startsWith("insert:") ? reelsInserts(c).filter((insert) => insert.id === layer.slice(7)) : [];
  const inserts = insertsShown.map((insert) => reelsInsertHtml(insert, assets.insertImages?.[insert.assetId], hit("sisipan"))).join("");
  const img = (src: string, style = "") => `<img src="${esc(src)}" style="display:block;object-fit:contain;max-width:100%;${style}" alt="">`;
  const customLogo = assets.customLogo || c.customLogoUrl;
  const logos = c.logoType === "custom" ? (customLogo ? [customLogo] : []) : brandLogos(assets, c.logoType).map((logo) => logo.src);
  const logoImages = logos.length === 2 ? logos.map((src: string) => img(src, "width:48%")).join("") : logos.length ? img(logos[0]) : "";
  const logoW = c.logoWidth * c.logoScale;
  const logoX = (c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - logoW : (1080 - logoW) / 2) + c.logoX;
  const logo = `<div id="reels-logo" style="position:absolute;top:${c.logoTop}px;left:${logoX}px;width:${logoW}px;display:flex;gap:4%;align-items:center;opacity:${c.logoOpacity}">${logoImages}</div>`;
  const categories = String(c.category ?? "").split(/[,/]/).map(s => s.trim()).filter(Boolean);
  const badges = c.showBadges && categories.length ? `<div${hit("kategori")} style="display:flex;flex-wrap:wrap;gap:${c.badgeGap}px;justify-content:${justify(c.badgeAlign)}">${categories.map(s => `<span style="font:${c.badgeWeight} ${c.badgeSize * c.badgeScale}px '${c.badgeFont}';background:${c.categoryBg};color:${c.categoryColor};padding:${c.badgePadding}px ${c.badgePadding * 1.5}px;border-radius:${c.badgeRadius}px">${esc(s)}</span>`).join("")}</div>` : "";
  const headline = esc(c.headline).replace(/\*\*([\s\S]+?)\*\*/g, '<strong style="font-weight:700">$1</strong>').replace(/\n/g, "<br>");
  const footerImage = c.footerType === "custom" ? assets.customFooter || c.customFooterUrl : c.footerType === "logo-single" ? assets.primaryLogo : assets.socialFooter;
  const footer = c.footerType === "none" ? "" : c.footerType === "text" ? esc(c.watermark || "")
    : footerImage ? img(footerImage, `width:100%;max-height:100px`)
    : c.footerType === "official-socials" ? brandSocialFooterHtml(assets.brand, { fontSize: `${c.footerSize}px`, justify: justify(c.footerAlign) }) : "";
  const credit = c.showSource && c.source ? `<div${hit("sumber")} style="flex:1 1 240px;font:${c.sourceWeight} ${c.sourceSize}px '${c.sourceFont}';color:${c.sourceColor};text-align:${c.sourceAlign}">${esc(c.source)}</div>` : "";
  const footerHtml = footer ? `<div${hit("footer")} style="width:${c.footerWidth * c.watermarkScale}px;max-width:100%;opacity:${c.footerOpacity};font:${c.footerSize}px '${c.footerFont}';color:${c.footerColor};text-align:${c.footerAlign};${c.footerAlign === "left" ? "order:-1" : c.footerAlign === "center" ? "margin:auto" : "margin-left:auto"}">${footer}</div>` : "";
  const card = c.cardStyle === "tweet" ? tweetCardSection(c) : `<section id="reels-card" style="position:absolute;left:${cardLeft(c)}px;bottom:${c.cardBottom}px;width:${c.cardWidth}px;padding:${c.cardPadding}px;border-radius:${c.cardRadius}px;background:${rgba(c.cardBg, c.cardOpacity)};border:${c.cardBorderWidth}px solid ${c.cardBorderColor};${c.cardShadow ? "box-shadow:0 12px 36px #0004;" : ""}display:flex;flex-direction:column;gap:${c.cardGap}px;overflow-wrap:anywhere">
    ${badges}<div${hit("judul")} style="font:${c.headlineWeight} ${c.headlineSize}px/${c.headlineLineHeight} '${c.headlineFont}';letter-spacing:${c.headlineLetterSpacing}px;color:${c.headlineColor};text-align:${c.headlineAlign}">${headline}</div>
    ${c.showSubtitle && c.subtitle ? `<div${hit("teks")} style="font:${c.subtitleWeight} ${c.subtitleSize}px/${c.subtitleLineHeight} '${c.subtitleFont}';text-align:${c.subtitleAlign};color:${c.subtitleColor}">${esc(c.subtitle)}</div>` : ""}
    ${credit || footerHtml ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:${c.footerGap}px">${credit}${footerHtml}</div>` : ""}
  </section>`;
  const showLogo = layer === "all" || layer === "logo", showCard = layer === "all" || layer === "card";
  return `<!doctype html><html><head><meta charset="utf-8"><style>${brandFontFace(assets.font)}*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative}</style></head><body>${showLogo ? logo : ""}${inserts}${showCard ? card : ""}</body></html>`;
}

/** One insert: the photo in its box (rounded, shadowed), or a dashed note when its image is not there. */
function reelsInsertHtml(insert: ReelsInsert, src: string | undefined, hit = ""): string {
  const box = `position:absolute;left:${insert.x}px;top:${insert.y}px;width:${insert.width}px;${insert.height !== null ? `height:${insert.height}px;` : ""}border-radius:${insert.radius}px;overflow:hidden;${insert.shadow ? "box-shadow:0 18px 48px #0006;" : ""}`;
  const inner = src
    ? `<img src="${esc(src)}" alt="" style="display:block;width:100%;${insert.height !== null ? `height:100%;object-fit:cover;object-position:${insert.focusX ?? 50}% ${insert.focusY ?? 50}%;` : "height:auto;"}">`
    : `<div style="display:grid;place-items:center;height:${insert.height ?? Math.round(insert.width * 0.75)}px;padding:24px;border:6px dashed #fff8;border-radius:inherit;background:#0008;color:#fff;font:600 32px Inter,Arial,sans-serif;text-align:center">Gambar tidak ditemukan</div>`;
  return `<div id="reels-insert-${esc(insert.id)}" class="reels-insert" data-insert="${esc(insert.id)}"${hit} style="${box}">${inner}</div>`;
}

/**
 * The card as a post from X at the card's place and width: avatar, name with the account's badge,
 * @handle and the X mark, the text (the headline, X's blue for @mentions, #tags and links), time
 * and views, and the reply/repost/like counts. Badges, credit and footer belong to the editorial
 * style only; the brand logo stays above the video.
 */
function tweetCardSection(c: ReelsCardConfig): string {
  const t = TWEET_THEMES[tweetThemeOf(c.tweetTheme)];
  const pad = Math.max(c.cardPadding, 44);
  const name = String(c.tweetName || "").trim() || "Nama akun";
  const handle = String(c.tweetHandle || "").trim().replace(/^@/, "") || "username";
  const verified = tweetVerifiedOf(c.tweetVerified);
  const avatar = safeTweetAvatar(c.tweetAvatar);
  const shape = verified === "gold" ? "border-radius:18%" : "border-radius:50%";
  const avatarHtml = avatar
    ? `<img src="${avatar}" alt="" style="flex:none;width:112px;height:112px;object-fit:cover;${shape}">`
    : `<span style="flex:none;width:112px;height:112px;${shape};display:grid;place-items:center;background:#1D9BF0;color:#fff;font:700 50px Inter,Arial,sans-serif">${esc(name.slice(0, 1).toUpperCase())}</span>`;
  const badge = verified ? `<svg viewBox="0 0 24 24" style="flex:none;width:42px;height:42px" aria-hidden="true"><path fill="${TWEET_BADGE_COLORS[verified]}" d="${BADGE_PATH}"/></svg>` : "";
  const meta = [String(c.tweetDate || "").trim() ? esc(String(c.tweetDate).trim()) : "", String(c.tweetViews || "").trim() ? `<b style="color:${t.text};font-weight:700">${esc(String(c.tweetViews).trim())}</b> Tayangan` : ""].filter(Boolean).join(" · ");
  const stat = (icon: "reply" | "repost" | "like" | "bookmark" | "share", value = "") => `<span style="display:inline-flex;align-items:center;gap:12px"><span style="display:block;width:42px;height:42px">${tweetIcon(icon).replace("<svg ", '<svg style="display:block;width:100%;height:100%" ')}</span>${esc(String(value || "").trim())}</span>`;
  const stats = c.tweetStats ? `<div style="display:flex;justify-content:space-between;align-items:center;padding-top:26px;border-top:2px solid ${t.line};color:${t.muted};font:400 32px Inter,Arial,sans-serif">${stat("reply", c.tweetReplies)}${stat("repost", c.tweetReposts)}${stat("like", c.tweetLikes)}${stat("bookmark")}${stat("share")}</div>` : "";
  const border = c.cardBorderWidth > 0 ? `${c.cardBorderWidth}px solid ${c.cardBorderColor}` : `2px solid ${t.line}`;
  return `<section id="reels-card" data-card-style="tweet" style="position:absolute;left:${cardLeft(c)}px;bottom:${c.cardBottom}px;width:${c.cardWidth}px;padding:${pad}px ${pad}px ${Math.round(pad * .7)}px;border-radius:${c.cardRadius}px;background:${rgba(t.card, c.cardOpacity)};border:${border};${c.cardShadow ? "box-shadow:0 12px 36px #0004;" : ""}display:flex;flex-direction:column;gap:30px;color:${t.text};font-family:Inter,Arial,sans-serif;overflow-wrap:anywhere">
    <div style="display:flex;align-items:center;gap:26px">${avatarHtml}<div style="flex:1;min-width:0;display:grid;gap:6px"><div style="display:flex;align-items:center;gap:10px;min-width:0;font:700 42px/1.15 Inter,Arial,sans-serif"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span>${badge}</div><div style="color:${t.muted};font:400 36px/1.15 Inter,Arial,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@${esc(handle)}</div></div><svg viewBox="0 0 24 24" style="flex:none;align-self:flex-start;width:48px;height:48px;fill:${t.text}" aria-label="X"><path d="${X_LOGO_PATH}"/></svg></div>
    <div style="font:${c.headlineWeight} ${c.headlineSize}px/${c.headlineLineHeight} '${c.headlineFont}',Arial,sans-serif;text-align:left">${formatTweetText(c.headline).replace(/<span class="link">/g, '<span style="color:#1D9BF0">')}</div>
    ${meta ? `<div style="color:${t.muted};font:400 32px/1.3 Inter,Arial,sans-serif">${meta}</div>` : ""}
    ${stats}
  </section>`;
}

/** DOM measurement used in both preview and capture after fonts and images load. */
export function reelsCardOverflow(doc: Document): string | null {
  const card = doc.getElementById("reels-card");
  if (card) {
    const bounds = card.getBoundingClientRect();
    if (bounds.top < 280 || bounds.height > 1250 || card.scrollWidth > card.clientWidth + 2) return "Teks/kartu terlalu besar. Kurangi teks, ukuran font, padding, atau jarak bawah.";
  }
  const logo = doc.getElementById("reels-logo");
  if (logo && logo.children.length) {
    const b = logo.getBoundingClientRect();
    if (b.left < 0 || b.right > 1080 || b.bottom > 1920) return "Logo keluar dari kanvas. Sesuaikan posisi atau ukurannya.";
  }
  return null;
}

/** Matches CSS object-fit followed by scale + translation about the canvas center. */
/**
 * `duration` is the rendered reel's length (the kept part of the video). Card and insert seconds
 * are the video's: a trimmed start shifts their windows by mediaTrimStart (what starts before the
 * kept part shows from the first frame for what is left of it).
 */
export function reelsCardVideoFilter(config: ReelsCardConfig, duration: number): string {
  const c = resolveReelsCard(config);
  const trim = Number(c.mediaTrimStart) || 0;
  const validation = validateReelsCard(c, duration + trim);
  if (validation) throw new Error(validation);
  const fit = c.mediaFit === "cover" ? "increase" : "decrease";
  const sizeW = Math.round(1080 * c.mediaScale / 2) * 2, sizeH = Math.round(1920 * c.mediaScale / 2) * 2;
  const bg = c.mediaFit === "blur-backdrop"
    ? `[base]split[foreground][back];[back]${blurBackdropFilter(c.blurIntensity)}[bg]`
    : `[base]null[foreground];color=c=${c.mediaBg.replace("#", "0x")}:s=1080x1920:r=30:d=${duration}[bg]`;
  const cardStart = Math.max(0, c.cardStartSeconds - trim);
  const end = c.cardDurationSeconds === null ? duration : Math.max(cardStart, Math.min(duration, c.cardStartSeconds + c.cardDurationSeconds - trim));
  const n = (v: number) => String(Math.round(v * 1000) / 1000);
  // The logo row: the whole reel as before, or its window (with a fade when asked: then input 1 is looped, see reelsCardFfmpegArgs).
  const logoStart = Math.max(0, c.logoStartSeconds - trim);
  const logoEnd = c.logoDurationSeconds === null ? duration : Math.max(logoStart, Math.min(duration, c.logoStartSeconds + c.logoDurationSeconds - trim));
  const logoTimed = c.logoType !== "none" && (logoStart > 0 || logoEnd < duration);
  const logoFadeOut = Math.max(logoStart, logoEnd - REELS_INSERT_FADE);
  // A logo torn apart by the order of the pieces (cutConfig) is switched on and off, without its fade.
  const logoFade = logoTimed && c.logoFade && !c.logoWindows ? `,fade=t=in:st=${n(logoStart)}:d=${n(REELS_INSERT_FADE)}:alpha=1,fade=t=out:st=${n(logoFadeOut)}:d=${n(Math.max(0.01, logoEnd - logoFadeOut))}:alpha=1` : "";
  const logoLayer = `${logoFade ? `[1:v]format=rgba${logoFade}[logoimg];[media][logoimg]` : "[media][1:v]"}overlay=0:0:eof_action=repeat${c.logoWindows ? `:enable='${shownBetween(c.logoWindows)}'` : logoTimed ? `:enable='${logoEnd > logoStart ? `gte(t,${n(logoStart)})*lt(t,${n(logoEnd)})` : "0"}'` : ""}[branded]`;
  // Inserts: inputs 3… (looped PNGs, one per insert, in config order), each shown between its seconds, fading when asked.
  let last = "branded";
  const insertGraph = reelsInserts(c).map((insert, index) => {
    const start = Math.max(0, insert.start - trim), stop = Math.max(start, reelsInsertEnd({ start: insert.start - trim, duration: insert.duration }, duration));
    const fadeOut = Math.max(start, stop - REELS_INSERT_FADE);
    const fade = insert.fade ? `,fade=t=in:st=${n(start)}:d=${n(REELS_INSERT_FADE)}:alpha=1,fade=t=out:st=${n(fadeOut)}:d=${n(Math.max(0.01, stop - fadeOut))}:alpha=1` : "";
    // Masuk dari bawah: the whole transparent frame rides up over the fade time (y → 0).
    const y = insert.slide ? `'if(lt(t,${n(start + REELS_INSERT_FADE)}),${REELS_INSERT_SLIDE}*(1-(t-${n(start)})/${n(REELS_INSERT_FADE)}),0)'` : "0";
    const from = last;
    last = `ins${index}`;
    return `[${3 + index}:v]format=rgba${fade}[insimg${index}];[${from}][insimg${index}]overlay=0:${y}:eof_action=repeat:enable='gte(t,${n(start)})*lt(t,${n(stop)})'[${last}]`;
  }).join(";");
  return `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30[base];${bg};[foreground]scale=${sizeW}:${sizeH}:force_original_aspect_ratio=${fit}:flags=lanczos[fg];[bg][fg]overlay=x=(W-w)/2+${c.mediaOffsetX}:y=(H-h)/2+${c.mediaOffsetY}:shortest=1[media];${logoLayer};${insertGraph ? `${insertGraph};` : ""}[${last}][2:v]overlay=0:0:eof_action=repeat:enable='${c.cardVisible && c.cardWindows ? shownBetween(c.cardWindows) : c.cardVisible && end > cardStart ? `gte(t,${n(cardStart)})*lt(t,${n(end)})` : "0"}'[out]`;
}
