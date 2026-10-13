/**
 * Renders every case in brand-parity-cases.ts the way production renders them, for one workspace
 * brand: overlay/page HTML, ffmpeg filters and ASS options, keyed by case name.
 *
 * History: the first version of this file (commit "test(brand): record Mokultur render and
 * caption-prompt baselines") ran against the hard-coded Mokultur code and wrote
 * tests/fixtures/mokultur_brand_baseline.json. Since workspace brands, it takes the brand, and
 * tests/mokultur_brand_parity.test.ts checks that Mokultur's brand from migration 0017 reproduces
 * that fixture exactly. Dump one brand's renders for inspection:
 *   bun tests/helpers/record-mokultur-baseline.ts <mokultur|empty|seputarotaku> <dumpDir>
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  renderReelsCardHtml, reelsCardVideoFilter, resolveReelsCard, brandRenderAssets, resolveTemplateConfig,
  renderMusicLyricsHtml, musicLyricsAssOptions, resolveMusicLyrics, normalizeBrand, EMPTY_BRAND,
  renderHighlightHtml, resolveHighlight, renderEditorialHtml, renderImageSlideHtml, type WorkspaceBrand,
} from "../../packages/template-engine/src";
import { classicWhiteFilter, generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../../apps/video-renderer/src/news-overlay";
import { renderSlideHtml } from "../../apps/image-renderer/src/templates/editorial-v1";
import { renderClassicWhiteSlideHtml } from "../../apps/image-renderer/src/templates/classic-white-slide";
import { resolveBrandRenderAssets } from "../../apps/image-renderer/src/brand-assets";
import { CUSTOM_FOOTER_DATA, CUSTOM_LOGO_DATA, highlightCases, imageCases, legacySlideCases, musicCases, newsCases, popCultureCases, reelsCardCases } from "./brand-parity-cases";
import { mokulturBrandFromMigration, TEST_BRAND, testBrandStorage } from "./mokultur-brand";

export async function renderAll(brand: WorkspaceBrand, storage = testBrandStorage()): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const defaults = (id: string) => resolveTemplateConfig(id, undefined, undefined, brand);
  // Renderer assets (data URIs, as the worker embeds them) and preview assets (plain URLs).
  const files = await resolveBrandRenderAssets(brand, storage as any);
  const urls = brandRenderAssets(brand);

  for (const c of newsCases(defaults)) {
    const r = resolveNewsRender(c.config, c.outputName, c.templateId, brand);
    out[`${c.name}/html`] = generateNewsOverlayHtml(newsOverlayOptions(r, c.customLogo, c.customFooter, files));
    if (r.layoutStyle === "mokultur-white") out[`${c.name}/filter`] = classicWhiteFilter(r) + "\n" + classicWhiteFilter(r, 5);
  }
  for (const c of reelsCardCases()) {
    const config = resolveReelsCard(c.config, brand);
    out[`${c.name}/preview`] = renderReelsCardHtml(config, c.layer, urls);
    out[`${c.name}/render`] = renderReelsCardHtml(config, c.layer, { ...files, customLogo: config.logoType === "custom" ? CUSTOM_LOGO_DATA : undefined, customFooter: config.footerType === "custom" ? CUSTOM_FOOTER_DATA : undefined });
    out[`${c.name}/filter`] = reelsCardVideoFilter(config, 10);
  }
  for (const c of musicCases()) {
    const config = resolveMusicLyrics(c.config, brand);
    out[`${c.name}/preview`] = renderMusicLyricsHtml({ ...config, lyrics: { status: "ready", lines: [] } }, urls);
    out[`${c.name}/render`] = renderMusicLyricsHtml(config, files);
    out[`${c.name}/ass`] = JSON.stringify(musicLyricsAssOptions(config));
  }
  for (const c of highlightCases()) {
    const config = resolveHighlight(c.config);
    out[`${c.name}/preview`] = renderHighlightHtml(config, urls);
    out[`${c.name}/render`] = renderHighlightHtml(config, { ...files, partner: config.partnerLogoUrl ? CUSTOM_LOGO_DATA : undefined });
  }
  for (const c of popCultureCases(defaults)) {
    const style = { ...c.config, ...(c.config.editorialStyle || {}) };
    const input = { design: c.design, headline: c.config.headline, category: c.config.category, summary: c.config.subtitle, source: c.config.source, style, brand } as const;
    out[`${c.name}/render`] = renderEditorialHtml({ ...input, logoUrl: files.primaryLogo, overlay: true });
    out[`${c.name}/preview`] = renderEditorialHtml({ ...input, logoUrl: brand.primaryLogoUrl, footerUrl: brand.socialFooterUrl });
  }
  for (const c of imageCases(defaults)) {
    const base = { design: c.design as any, slideType: c.slideType, content: c.content, images: { primary: "IMG1", secondary: "IMG2", tertiary: "IMG3" }, style: c.style, brand };
    const custom = c.style.footerType === "custom" ? "http://mokusocial-render.invalid/branding/footer_case.png" : undefined;
    const browserUrls = { logoUrl: brand.primaryLogoUrl, logoAltUrl: brand.secondaryLogoUrl, footerUrl: brand.socialFooterUrl };
    // Live preview (EditorialPreview) and client render manifest: the brand's plain URLs.
    out[`${c.name}/preview`] = renderImageSlideHtml({ ...base, ...browserUrls });
    out[`${c.name}/client`] = renderImageSlideHtml({ ...base, ...browserUrls });
    // Server image renderer (image-renderer/src/render.ts): data URIs.
    out[`${c.name}/server`] = renderImageSlideHtml({ ...base, logoUrl: files.primaryLogo, logoAltUrl: c.design === "single-image" ? files.secondaryLogo : "", footerUrl: files.socialFooter, customFooterUrl: custom });
  }
  for (const c of legacySlideCases()) {
    out[`${c.name}/html`] = renderSlideHtml(c.slideType, { slideNumber: 1, totalSlides: 3, data: c.data, brand });
  }
  out["legacy/classic-white/html"] = renderClassicWhiteSlideHtml({ width: 1080, height: 1350, imageUrl: "IMG1", headline: "Judul", category: "", summary: "Isi", source: "Sumber", slideNumber: 1, totalSlides: 2, brand });
  return out;
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function brandByName(name: string): WorkspaceBrand {
  if (name === "mokultur") return mokulturBrandFromMigration();
  if (name === "seputarotaku") return TEST_BRAND;
  return normalizeBrand(EMPTY_BRAND, "Media Baru");
}

if (import.meta.main) {
  const [which = "mokultur", dumpDir] = process.argv.slice(2);
  const rendered = await renderAll(brandByName(which));
  if (dumpDir) {
    for (const [name, value] of Object.entries(rendered)) {
      const file = path.join(dumpDir, `${name.replace(/[^a-z0-9._-]+/gi, "_")}.txt`);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, value);
    }
  }
  console.log(`rendered ${Object.keys(rendered).length} cases for ${which}`);
}
