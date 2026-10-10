import type { ResolvedEditorialStyles } from "./editorial-style";

const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export interface EditorialFooterAssets {
  /** Official socials strip (Instagram, website, TikTok). */
  footerUrl?: string;
  /** Mokultur logo, for the "logo-single" footer. */
  logoUrl?: string;
  /** Pre-resolved custom footer (e.g. a data URI from the server renderer); wins over the style URL. */
  customFooterUrl?: string;
}

/**
 * Footer shared by every image design, mirroring the reels footer choices.
 * `height` is the design's footer height in cqw at 100%; `color` is used for text footers.
 * Returns "" when the footer is off, so callers can drop their slot.
 */
export function editorialFooterHtml(style: ResolvedEditorialStyles, assets: EditorialFooterAssets, height: number, color = "currentColor"): string {
  // The logo is far taller than the socials strip, so it gets more height at the same scale.
  const h = height * style.footerScale * (style.footerType === "logo-single" ? 1.6 : 1);
  const justify = style.footerAlign === "left" ? "flex-start" : style.footerAlign === "right" ? "flex-end" : "center";
  const img = (src: string, alt: string) => `<img src="${esc(src)}" alt="${esc(alt)}" style="display:block;height:100%;width:auto;max-width:100%;object-fit:contain">`;
  const inner = style.footerType === "none" ? ""
    : style.footerType === "text" ? (style.footerText.trim() ? `<span style="font:700 ${h * 0.72}cqw/1 Inter,Arial,sans-serif;letter-spacing:.06em;color:${color};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(style.footerText.trim())}</span>` : "")
    : style.footerType === "custom" ? (assets.customFooterUrl || style.customFooterUrl ? img(assets.customFooterUrl || style.customFooterUrl, "Footer") : "")
    : style.footerType === "logo-single" ? img(assets.logoUrl || "/logos/logo-mokultur.png", "Mokultur")
    : img(assets.footerUrl || "/logos/footer-mokultur.png", "Instagram @mokultur · mokultur.com · TikTok @mokultur");
  if (!inner) return "";
  return `<div class="mk-footer" style="display:flex;align-items:center;justify-content:${justify};height:${h}cqw;width:100%;flex:none;min-width:0">${inner}</div>`;
}
