/**
 * Mokultur Classic White reels (layoutStyle "mokultur-white"): where each element sits and how
 * big it is. Shared by the editor preview, the API validation and the video renderer.
 * Export pixels (1080 × 1920). Every key here is optional and defaults to "no change", so a
 * config without them renders exactly as it did before elements could be moved.
 */
export const CLASSIC_WHITE_REELS_ID = "tmpl_mokultur_white_reels";
export const CLASSIC_WHITE_REELS_SLUG = "mokultur-white";
export const isClassicWhiteReels = (id: unknown) => id === CLASSIC_WHITE_REELS_ID || id === CLASSIC_WHITE_REELS_SLUG;

export type ClassicWhitePart = "logo" | "badge" | "headline" | "source" | "media" | "footer";
export const CLASSIC_WHITE_PARTS: ClassicWhitePart[] = ["logo", "media", "badge", "headline", "source", "footer"];

/** Offset keys per element: export pixels added to the element's normal position. */
export const CLASSIC_WHITE_OFFSETS: Record<ClassicWhitePart, readonly [string, string]> = {
  logo: ["logoOffsetX", "logoOffsetY"],
  badge: ["badgeOffsetX", "badgeOffsetY"],
  headline: ["headlineOffsetX", "headlineOffsetY"],
  source: ["sourceOffsetX", "sourceOffsetY"],
  footer: ["footerOffsetX", "footerOffsetY"],
  media: ["mediaOffsetX", "mediaOffsetY"],
};
/** Keys added for moving and resizing (mediaOffsetY already existed). All default to 0, sourceScale to 1. */
export const CLASSIC_WHITE_LAYOUT_KEYS = [
  "logoOffsetX", "logoOffsetY", "badgeOffsetX", "badgeOffsetY", "headlineOffsetX", "headlineOffsetY",
  "sourceOffsetX", "sourceOffsetY", "footerOffsetX", "footerOffsetY", "mediaOffsetX", "sourceScale",
] as const;
export const CLASSIC_WHITE_OFFSET_LIMIT = { x: 1080, y: 1920 } as const;

/** Legacy video box: 1008 × 570 at scale 1, capped at 1050 × 650, so scales above 650/570 look the same. */
export const CLASSIC_WHITE_MEDIA_MAX_SCALE = 1.14;

export interface ClassicWhiteSize { key: string; label: string; min: number; max: number; step: number; fallback: number; unit: "px" | "%" }
/** Size key per element, with the range the inspector already offers for it. */
export const CLASSIC_WHITE_SIZES: Record<ClassicWhitePart, ClassicWhiteSize> = {
  logo: { key: "logoScale", label: "Logo", min: 0.4, max: 1.6, step: 0.05, fallback: 0.8, unit: "%" },
  badge: { key: "badgeScale", label: "Badge", min: 0.35, max: 1.5, step: 0.05, fallback: 1, unit: "%" },
  headline: { key: "headlineSize", label: "Judul", min: 36, max: 90, step: 2, fallback: 64, unit: "px" },
  source: { key: "sourceScale", label: "Sumber", min: 0.5, max: 2.5, step: 0.05, fallback: 1, unit: "%" },
  media: { key: "mediaScale", label: "Video", min: 0.5, max: CLASSIC_WHITE_MEDIA_MAX_SCALE, step: 0.05, fallback: 1.5, unit: "%" },
  footer: { key: "watermarkScale", label: "Footer", min: 0.4, max: 1.8, step: 0.05, fallback: 1, unit: "%" },
};

const finite = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};
/** An element offset in whole export pixels (0 when unset). */
export const classicWhiteOffset = (config: Record<string, any>, key: string): number => Math.round(finite(config?.[key], 0));
/** Source line size multiplier (1 when unset). */
export const classicWhiteSourceScale = (config: Record<string, any>): number => finite(config?.sourceScale, 1) || 1;
/** Source line font size and letter spacing in export pixels (16 px / 0.8 px at scale 1). */
export function classicWhiteSourceType(config: Record<string, any>) {
  const scale = classicWhiteSourceScale(config);
  return { fontSize: Math.round(16 * scale), letterSpacing: Number((0.8 * scale).toFixed(2)) };
}

/** The frames Classic White is rendered in (Rasio video): 9:16 for Reels, 4:5 for a feed video. */
export const CLASSIC_WHITE_FORMATS = ["9:16", "4:5"] as const;
/**
 * The canvas for the chosen frame and where the video starts on it. 4:5 (1080 × 1350) is 570 px
 * shorter, so its video starts higher (200 instead of 360): the badge, title and source that follow
 * the video then still end above the footer.
 */
export function classicWhiteFrame(config: Record<string, any> | null | undefined): { width: number; height: number; mediaTop: number } {
  return config?.aspectRatio === "4:5" ? { width: 1080, height: 1350, mediaTop: 200 } : { width: 1080, height: 1920, mediaTop: 360 };
}

export interface ClassicWhiteBox { left: number; top: number; width: number; height: number }
/**
 * The video frame. Same arithmetic as the renderer: width/height from mediaScale (1.5 when unset),
 * centred, top at 360 (200 in the 4:5 frame) + mediaOffsetY, then mediaOffsetX, kept inside the canvas width.
 */
export function classicWhiteMediaBox(config: Record<string, any>, canvasWidth = 1080): ClassicWhiteBox {
  const scale = config?.mediaScale !== undefined ? Number(config.mediaScale) : 1.5;
  const width = Math.min(Math.round(1008 * scale), 1050);
  const height = Math.min(Math.round(570 * scale), 650);
  const top = classicWhiteFrame(config).mediaTop + Math.round(config?.mediaOffsetY || 0);
  const centred = Math.round((canvasWidth - width) / 2);
  return { left: centred + classicWhiteMediaOffsetX(config, width, canvasWidth), top, width, height };
}
/** mediaOffsetX limited so the frame never leaves the canvas sideways. */
export function classicWhiteMediaOffsetX(config: Record<string, any>, frameWidth: number, canvasWidth = 1080): number {
  const centred = Math.round((canvasWidth - frameWidth) / 2);
  const room = Math.max(0, canvasWidth - frameWidth - centred);
  return Math.max(-centred, Math.min(room, classicWhiteOffset(config, "mediaOffsetX")));
}
/** Top of the badge/headline/source block, which sits 24 px under the video. */
export const classicWhiteCopyTop = (config: Record<string, any>): number => {
  const media = classicWhiteMediaBox(config);
  return media.top + media.height + 24;
};

/**
 * A video move or resize made on the canvas changes only the video: the badge, headline and
 * source offsets absorb the shift of the block that normally follows the video's bottom edge.
 */
export function classicWhiteMediaPatch(config: Record<string, any>, patch: Record<string, number>): Record<string, number> {
  const delta = classicWhiteCopyTop({ ...config, ...patch }) - classicWhiteCopyTop(config);
  if (!delta) return patch;
  const next: Record<string, number> = { ...patch };
  for (const key of ["badgeOffsetY", "headlineOffsetY", "sourceOffsetY"]) {
    next[key] = Math.max(-CLASSIC_WHITE_OFFSET_LIMIT.y, Math.min(CLASSIC_WHITE_OFFSET_LIMIT.y, classicWhiteOffset(config, key) - delta));
  }
  return next;
}

/** CSS appended to an element's style when it has been moved; nothing at all when it has not. */
export const classicWhiteShiftCss = (x: number, y: number): string => (x || y ? ` transform: translate(${x}px, ${y}px);` : "");

/** Checks only the move/resize keys, and only when present, so older configs stay valid. */
export function validateClassicWhiteLayout(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const config = input as Record<string, unknown>;
  for (const key of CLASSIC_WHITE_LAYOUT_KEYS) {
    const value = config[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value)) return `${key} harus berupa angka.`;
    if (key === "sourceScale") {
      const { min, max } = CLASSIC_WHITE_SIZES.source;
      if (value < min || value > max) return `${key}: nilai harus ${min}–${max}.`;
      continue;
    }
    const limit = key.endsWith("X") ? CLASSIC_WHITE_OFFSET_LIMIT.x : CLASSIC_WHITE_OFFSET_LIMIT.y;
    if (value < -limit || value > limit) return `${key}: nilai harus -${limit}–${limit}.`;
  }
  return null;
}
