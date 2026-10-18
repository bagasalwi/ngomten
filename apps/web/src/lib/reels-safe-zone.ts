/**
 * Instagram Reels safe zone for a 1080×1920 export, after Meta's guidance: keep the top 14%,
 * the bottom 35% and the sides clear. The right side is wider for the Like/Comment/Share/Audio
 * column. One source for every editor's "Ruler caption" overlay.
 */
export const REELS_EXPORT = { width: 1080, height: 1920 } as const;

/** Clear margins in export pixels. */
export const REELS_SAFE_ZONE = { top: 250, right: 120, bottom: 670, left: 60 } as const;

const pct = (value: number, total: number) => Math.round((value / total) * 10000) / 100;

/** The same margins as percentages of the frame, for overlays at any preview size. */
export const REELS_SAFE_ZONE_PCT = {
  top: pct(REELS_SAFE_ZONE.top, REELS_EXPORT.height),
  right: pct(REELS_SAFE_ZONE.right, REELS_EXPORT.width),
  bottom: pct(REELS_SAFE_ZONE.bottom, REELS_EXPORT.height),
  left: pct(REELS_SAFE_ZONE.left, REELS_EXPORT.width),
} as const;
