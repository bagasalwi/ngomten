/**
 * Instagram Reels safe zone for a 1080×1920 export, after Meta's guidance for the top and the
 * sides. The bottom is the strip the apps really cover with the caption, the account and the
 * buttons (REELS_CAPTION_ZONE, 420 px): the same number the Reels Card warning uses, so the ruler
 * and the warning agree (12 Nov 2026; the ruler used Meta's wider 35%, 670 px). The right side is wider for the Like/Comment/Share/Audio
 * column. One source for every editor's "Ruler caption" overlay.
 */
import { REELS_CAPTION_ZONE } from "@mokusocial/template-engine";

export const REELS_EXPORT = { width: 1080, height: 1920 } as const;

/** Clear margins in export pixels. */
export const REELS_SAFE_ZONE = { top: 250, right: 120, bottom: REELS_CAPTION_ZONE, left: 60 } as const;

const pct = (value: number, total: number) => Math.round((value / total) * 10000) / 100;

/** The same margins as percentages of the frame, for overlays at any preview size. */
export const REELS_SAFE_ZONE_PCT = {
  top: pct(REELS_SAFE_ZONE.top, REELS_EXPORT.height),
  right: pct(REELS_SAFE_ZONE.right, REELS_EXPORT.width),
  bottom: pct(REELS_SAFE_ZONE.bottom, REELS_EXPORT.height),
  left: pct(REELS_SAFE_ZONE.left, REELS_EXPORT.width),
} as const;
