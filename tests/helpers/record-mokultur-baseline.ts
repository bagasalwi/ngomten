/**
 * Records tests/fixtures/mokultur_brand_baseline.json: the sha256 of every brand-dependent render
 * input (overlay/page HTML, ffmpeg filters, ASS options) for the cases in brand-parity-cases.ts,
 * rendered the way production renders Mokultur. Run from the repository root:
 *   bun tests/helpers/record-mokultur-baseline.ts [dumpDir]
 * The first version of this file (commit "test(brand): record Mokultur render baselines") ran
 * against the hard-coded Mokultur code; later versions pass Mokultur's workspace brand instead.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  renderReelsCardHtml, reelsCardVideoFilter, resolveReelsCard,
  renderMusicLyricsHtml, musicLyricsAssOptions, resolveMusicLyrics,
  renderHighlightHtml, resolveHighlight, renderEditorialHtml, renderImageSlideHtml,
} from "../../packages/template-engine/src";
import { classicWhiteFilter, generateNewsOverlayHtml, getMokulturLogos, newsOverlayOptions, resolveNewsRender } from "../../apps/video-renderer/src/news-overlay";
import { renderSlideHtml } from "../../apps/image-renderer/src/templates/mokultur-editorial";
import { renderClassicWhiteSlideHtml } from "../../apps/image-renderer/src/templates/mokultur-white";
import { CUSTOM_FOOTER_DATA, CUSTOM_LOGO_DATA, highlightCases, imageCases, legacySlideCases, musicCases, newsCases, popCultureCases, reelsCardCases } from "./brand-parity-cases";

const root = path.resolve(import.meta.dir, "../..");
const data = async (file: string, mime: string) => `data:${mime};base64,${(await fs.readFile(path.join(root, "apps/web/static", file))).toString("base64")}`;

export async function renderAll(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const staticAssets = {
    mokultur: await data("logos/logo-mokultur.png", "image/png"),
    ngobrolin: await data("logos/logo-ngobrolin.png", "image/png"),
    footer: await data("logos/footer-mokultur.png", "image/png"),
    font: await data("fonts/InterVariable.woff2", "font/woff2"),
  };

  for (const c of newsCases()) {
    const r = resolveNewsRender(c.config, c.outputName, c.templateId);
    out[`${c.name}/html`] = generateNewsOverlayHtml(newsOverlayOptions(r, c.customLogo, c.customFooter));
    if (r.layoutStyle === "mokultur-white") out[`${c.name}/filter`] = classicWhiteFilter(r) + "\n" + classicWhiteFilter(r, 5);
  }
  for (const c of reelsCardCases()) {
    const config = resolveReelsCard(c.config);
    out[`${c.name}/preview`] = renderReelsCardHtml(config, c.layer);
    out[`${c.name}/render`] = renderReelsCardHtml(config, c.layer, { ...staticAssets, customLogo: config.logoType === "custom" ? CUSTOM_LOGO_DATA : undefined, customFooter: config.footerType === "custom" ? CUSTOM_FOOTER_DATA : undefined });
    out[`${c.name}/filter`] = reelsCardVideoFilter(config, 10);
  }
  for (const c of musicCases()) {
    const config = resolveMusicLyrics(c.config);
    out[`${c.name}/preview`] = renderMusicLyricsHtml({ ...config, lyrics: { status: "ready", lines: [] } });
    out[`${c.name}/render`] = renderMusicLyricsHtml(config, staticAssets);
    out[`${c.name}/ass`] = JSON.stringify(musicLyricsAssOptions(config));
  }
  for (const c of highlightCases()) {
    const config = resolveHighlight(c.config);
    out[`${c.name}/preview`] = renderHighlightHtml(config);
    out[`${c.name}/render`] = renderHighlightHtml(config, { ...staticAssets, partner: config.partnerLogoUrl ? CUSTOM_LOGO_DATA : undefined });
  }
  for (const c of popCultureCases()) {
    const style = { ...c.config, ...(c.config.editorialStyle || {}) };
    const input = { design: c.design, headline: c.config.headline, category: c.config.category, summary: c.config.subtitle, source: c.config.source, style } as const;
    out[`${c.name}/render`] = renderEditorialHtml({ ...input, logoUrl: getMokulturLogos().mokultur, overlay: true });
    out[`${c.name}/preview`] = renderEditorialHtml({ ...input });
  }
  for (const c of imageCases()) {
    const base = { design: c.design as any, slideType: c.slideType, content: c.content, images: { primary: "IMG1", secondary: "IMG2", tertiary: "IMG3" }, style: c.style };
    const custom = c.style.footerType === "custom" ? "http://mokusocial-render.invalid/branding/footer_case.png" : undefined;
    // Live preview (EditorialPreview passes no logo/footer URLs).
    out[`${c.name}/preview`] = renderImageSlideHtml(base);
    // Client render manifest (/api/outputs/[id]/render).
    out[`${c.name}/client`] = renderImageSlideHtml({ ...base, logoUrl: "/logos/logo-mokultur.png", logoAltUrl: "/logos/logo-ngobrolin.png", footerUrl: "/logos/footer-mokultur.png" });
    // Server image renderer (image-renderer/src/render.ts).
    out[`${c.name}/server`] = renderImageSlideHtml({ ...base, logoUrl: staticAssets.mokultur, logoAltUrl: c.design === "single-image" ? staticAssets.ngobrolin : "", footerUrl: staticAssets.footer, customFooterUrl: custom });
  }
  for (const c of legacySlideCases()) {
    out[`${c.name}/html`] = renderSlideHtml(c.slideType, { slideNumber: 1, totalSlides: 3, data: c.data });
  }
  out["legacy/classic-white/html"] = renderClassicWhiteSlideHtml({ width: 1080, height: 1350, imageUrl: "IMG1", headline: "Judul", category: "", summary: "Isi", source: "Sumber", slideNumber: 1, totalSlides: 2 });
  return out;
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

if (import.meta.main) {
  const rendered = await renderAll();
  const dumpDir = process.argv[2];
  const cases: Record<string, { sha256: string; length: number }> = {};
  for (const [name, value] of Object.entries(rendered)) {
    cases[name] = { sha256: sha256(value), length: value.length };
    if (dumpDir) {
      const file = path.join(dumpDir, `${name.replace(/[^a-z0-9._-]+/gi, "_")}.txt`);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, value);
    }
  }
  const fixture = {
    _comment: "Mokultur render inputs before workspace brands (recorded at 52ee2e2 with tests/helpers/record-mokultur-baseline.ts). Each value is the sha256 of the full HTML (embedded logo data included), ffmpeg filter or ASS options for one case in tests/helpers/brand-parity-cases.ts.",
    cases,
  };
  await fs.writeFile(path.join(root, "tests/fixtures/mokultur_brand_baseline.json"), JSON.stringify(fixture, null, 1) + "\n");
  console.log(`recorded ${Object.keys(cases).length} cases`);
}
