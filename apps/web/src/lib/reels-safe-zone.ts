/**
 * Instagram Reels safe zone for a 1080×1920 export, after Meta's guidance for the top and the
 * sides. The bottom is the strip the apps really cover with the caption, the account and the
 * buttons (REELS_CAPTION_ZONE, 420 px): the same number the Reels Card warning uses, so the ruler
 * and the warning agree (12 Nov 2026; the ruler used Meta's wider 35%, 670 px). The right side is wider for the Like/Comment/Share/Audio
 * column. One source for every editor's "Ruler caption" overlay.
 */
import { writable } from "svelte/store";
import { REELS_CAPTION_ZONE } from "@mokusocial/template-engine";

export const REELS_EXPORT = { width: 1080, height: 1920 } as const;

/** Clear margins in export pixels. */
export const REELS_SAFE_ZONE = { top: 250, right: 120, bottom: REELS_CAPTION_ZONE, left: 60 } as const;

const pct = (value: number, total: number) => Math.round((value / total) * 10000) / 100;
type Zone = { top: number; right: number; bottom: number; left: number };

/** Margins in export pixels as percentages of the frame, for overlays at any preview size. */
export const safeZonePct = (zone: Zone): Zone => ({
  top: pct(zone.top, REELS_EXPORT.height),
  right: pct(zone.right, REELS_EXPORT.width),
  bottom: pct(zone.bottom, REELS_EXPORT.height),
  left: pct(zone.left, REELS_EXPORT.width),
});

/** The same margins as percentages of the frame, for overlays at any preview size. */
export const REELS_SAFE_ZONE_PCT = safeZonePct(REELS_SAFE_ZONE);

/**
 * The guides "Ruler caption" can show. TikTok publishes no fixed numbers for ordinary posts (its
 * help says the covered area depends on the caption's length); these are the margins third-party
 * guides agree on for a 1080 × 1920 post: the tabs at the top, the button column on the right, the
 * account, caption and music at the bottom. TikTok's own file for ads with a button is stricter
 * (240 / 660 / 120). An estimate, kept here in one place.
 */
export type SafeZonePlatform = "instagram" | "tiktok";
export const SAFE_ZONES: Record<SafeZonePlatform, { label: string; zone: Zone; bands: { top: string; bottom: string; right: string }; estimate?: boolean }> = {
  instagram: { label: "Instagram", zone: REELS_SAFE_ZONE, bands: { top: "Top bar", bottom: "Caption, akun & audio", right: "Tombol" } },
  tiktok: { label: "TikTok", zone: { top: 160, right: 120, bottom: 480, left: 60 }, bands: { top: "Tab atas", bottom: "Akun, caption & musik", right: "Tombol" }, estimate: true },
};

const ZONE_KEY = "mokusocial:safe-zone";
/** The guide the ruler shows, remembered on this device. */
export const safeZonePlatform = writable<SafeZonePlatform>("instagram");
export function loadSafeZonePlatform() {
  try { if (localStorage.getItem(ZONE_KEY) === "tiktok") safeZonePlatform.set("tiktok"); } catch { /* no storage: Instagram */ }
}
export function chooseSafeZone(platform: SafeZonePlatform) {
  safeZonePlatform.set(platform);
  try { localStorage.setItem(ZONE_KEY, platform); } catch { /* kept for this visit */ }
}
