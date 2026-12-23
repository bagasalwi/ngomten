/**
 * Render inputs as they read before the Google fonts were self-hosted. Only the font loading changed:
 * news overlays link /fonts/google/news-overlay.css instead of Google's stylesheet, and editorial pages
 * carry Google's Nunito Sans rules (files on /fonts-cors/google/) instead of importing them. Mapping those
 * back lets tests/fixtures/mokultur_brand_baseline.json keep proving every other byte.
 */
import { BRAND_FONT_URL, brandFontFace } from "../../packages/template-engine/src/brand";
import { nunitoSansFontFaces } from "../../packages/template-engine/src/fonts/nunito-sans";
import { RENDER_ASSET_ORIGIN } from "../../apps/image-renderer/src/asset-route";

const OVERLAY_LINK = '<link href="/fonts/google/news-overlay.css" rel="stylesheet">';
const LEGACY_OVERLAY_LINKS = [
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Nunito+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">',
].join("\n");
const LEGACY_EDITORIAL_IMPORT = "@import url('https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;500;600;700;800;900&display=swap');";
const EDITORIAL_RULES = [nunitoSansFontFaces(), nunitoSansFontFaces(RENDER_ASSET_ORIGIN)];

export function withLegacyGoogleFonts(rendered: string): string {
  let legacy = rendered.split(OVERLAY_LINK).join(LEGACY_OVERLAY_LINKS);
  for (const rules of EDITORIAL_RULES) legacy = legacy.split(rules).join(LEGACY_EDITORIAL_IMPORT);
  return legacy;
}

/** A reels preview as it read when it loaded the whole Inter for everything (before 24 Dec 2026). Renders never changed. */
export const withWholeInter = (rendered: string) => rendered.split(brandFontFace(BRAND_FONT_URL))
  .join(`@font-face{font-family:Inter;src:url('${BRAND_FONT_URL}') format('woff2');font-weight:100 900;font-display:block}`);
