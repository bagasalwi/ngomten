import type { ClassicWhiteVariant } from "./classic-white";

export interface ClassicWhiteRect { x: number; y: number; width: number; height: number; }
export interface ClassicWhiteLayout {
  header: ClassicWhiteRect;
  media: ClassicWhiteRect;
  badge: ClassicWhiteRect;
  headline: ClassicWhiteRect;
  summary: ClassicWhiteRect;
  source: ClassicWhiteRect;
  footer: ClassicWhiteRect;
}

export function getClassicWhiteLayout(width: number, height: number, variantId: ClassicWhiteVariant = "classic"): ClassicWhiteLayout {
  const margin = Math.round(width * 0.075);
  const header = { x: margin, y: Math.round(height * 0.035), width: width - margin * 2, height: Math.round(height * 0.08) };
  const footer = { x: margin, y: Math.round(height * 0.94), width: width - margin * 2, height: Math.round(height * 0.035) };
  const source = { x: margin, y: footer.y - Math.round(height * 0.045), width: width - margin * 2, height: Math.round(height * 0.025) };
  const bodyTop = header.y + header.height + Math.round(height * 0.025);
  const bodyBottom = source.y - Math.round(height * 0.02);
  const bodyHeight = bodyBottom - bodyTop;
  const mediaShare = variantId === "headline-first" ? 0.4 : variantId === "photo-focus" ? 0.56 : variantId === "editorial-summary" ? 0.36 : 0.46;
  const mediaHeight = Math.round(bodyHeight * mediaShare);
  const headlineFirst = variantId === "headline-first";
  const media = { x: margin, y: headlineFirst ? bodyTop + Math.round(bodyHeight * 0.25) : bodyTop, width: width - margin * 2, height: mediaHeight };
  const textTop = headlineFirst ? bodyTop : media.y + media.height + Math.round(height * 0.025);
  const badge = { x: margin, y: textTop, width: Math.round(width * 0.34), height: Math.round(height * 0.035) };
  const headline = { x: margin, y: badge.y + badge.height + Math.round(height * 0.012), width: width - margin * 2, height: headlineFirst ? Math.round(bodyHeight * 0.19) : Math.round(bodyHeight * 0.24) };
  const summary = { x: margin, y: headline.y + headline.height + Math.round(height * 0.012), width: width - margin * 2, height: Math.max(0, bodyBottom - (headline.y + headline.height + Math.round(height * 0.012))) };
  return { header, media, badge, headline, summary, source, footer };
}
