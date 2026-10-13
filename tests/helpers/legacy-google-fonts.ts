/**
 * Render inputs as they read before the Google fonts were self-hosted. Only the font loading changed:
 * news overlays link /fonts/google/news-overlay.css instead of Google's stylesheet, and editorial pages
 * embed Nunito Sans instead of importing it. Mapping those back lets tests/fixtures/mokultur_brand_baseline.json
 * keep proving every other byte.
 */
import { NUNITO_SANS_FONT_FACES } from "../../packages/template-engine/src/fonts/nunito-sans";

const OVERLAY_LINK = '<link href="/fonts/google/news-overlay.css" rel="stylesheet">';
const LEGACY_OVERLAY_LINKS = [
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Nunito+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">',
].join("\n");
const LEGACY_EDITORIAL_IMPORT = "@import url('https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;500;600;700;800;900&display=swap');";

export function withLegacyGoogleFonts(rendered: string): string {
  return rendered.split(OVERLAY_LINK).join(LEGACY_OVERLAY_LINKS).split(NUNITO_SANS_FONT_FACES).join(LEGACY_EDITORIAL_IMPORT);
}
