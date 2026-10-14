import type { ResolvedEditorialStyles } from "./editorial-style";
import { brandHandleLine, brandSocialFooterHtml, EMPTY_BRAND, primaryLogoName, type WorkspaceBrand } from "./brand";
import { imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";

const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export interface EditorialFooterAssets {
  /** The workspace brand: handles for the social footer, the logo name, the default footer text. */
  brand?: WorkspaceBrand;
  /** Social footer image (the brand's socialFooterUrl, resolved). Without it the handles are drawn. */
  footerUrl?: string;
  /** The brand's main logo, for the "logo-single" footer. */
  logoUrl?: string;
  /** Pre-resolved custom footer (e.g. a data URI from the server renderer); wins over the style URL. */
  customFooterUrl?: string;
  /**
   * Editor preview only: a custom footer ("Unggah gambar sendiri") is the slide's `footer` image
   * slot, with a placeholder until one is uploaded. Renders leave it out (the footer is unchanged).
   */
  slots?: SlideSlots;
}

/**
 * Footer shared by every image design, mirroring the reels footer choices.
 * `height` is the design's footer height in cqw at 100%; `color` is used for text footers.
 * Returns "" when the footer is off or the brand has nothing to show, so callers can drop their slot.
 */
export function editorialFooterHtml(style: ResolvedEditorialStyles, assets: EditorialFooterAssets, height: number, color = "currentColor"): string {
  const brand = assets.brand || EMPTY_BRAND;
  // The logo is far taller than the socials strip, so it gets more height at the same scale.
  const h = height * style.footerScale * (style.footerType === "logo-single" ? 1.6 : 1);
  const justify = style.footerAlign === "left" ? "flex-start" : style.footerAlign === "right" ? "flex-end" : "center";
  const img = (src: string, alt: string) => `<img src="${esc(src)}" alt="${esc(alt)}" style="display:block;height:100%;width:auto;max-width:100%;object-fit:contain">`;
  const text = (style.footerText ?? brand.instagram).trim();
  const inner = style.footerType === "none" ? ""
    : style.footerType === "text" ? (text ? `<span style="font:700 ${h * 0.72}cqw/1 Inter,Arial,sans-serif;letter-spacing:.06em;color:${color};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(text)}</span>` : "")
    : style.footerType === "custom" ? (assets.customFooterUrl || style.customFooterUrl ? img(assets.customFooterUrl || style.customFooterUrl, "Footer") : "")
    : style.footerType === "logo-single" ? (assets.logoUrl ? img(assets.logoUrl, primaryLogoName(brand)) : "")
    : assets.footerUrl ? img(assets.footerUrl, brandHandleLine(brand))
    : brandSocialFooterHtml(brand, { fontSize: `${h * 0.62}cqw`, color: color === "currentColor" ? undefined : color, justify });
  const slot = assets.slots?.on && style.footerType === "custom" ? assets.slots : null;
  if (!inner) {
    if (!slot) return "";
    // Editor preview: where the uploaded footer goes, tall enough for its placeholder.
    return `<div class="mk-footer"${slideSlotAttrs(slot, "footer", "Gambar footer", true, { kind: "footer", optional: true })} style="position:relative;height:max(${h}cqw,6.4cqw);width:100%;flex:none;min-width:0">${imageSlotPlaceholder(true, "inset:0;padding:0 .8em")}</div>`;
  }
  return `<div class="mk-footer"${slot ? slideSlotAttrs(slot, "footer", "Gambar footer", false, { kind: "footer" }) : ""} style="display:flex;align-items:center;justify-content:${justify};height:${h}cqw;width:100%;flex:none;min-width:0">${inner}</div>`;
}
