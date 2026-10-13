/**
 * Screenshots a representative subset of the parity cases (record-mokultur-baseline.ts renderAll)
 * to PNG, so a before/after pair can be compared pixel for pixel:
 *   bun tests/helpers/capture-brand-pngs.ts <outDir> [mokultur|seputarotaku|empty]
 * (The first version, run on the hard-coded Mokultur code, wrote the "before" set; Mokultur's brand
 * from migration 0017 must reproduce it byte for byte.)
 * Needs Chromium (CHROME_PATH / PLAYWRIGHT_BROWSERS_PATH as for the browser tests).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { brandByName, renderAll } from "./record-mokultur-baseline";

const { chromium } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("playwright");

export const PNG_CASES = [
  ...["single-image", "news-poster", "classic", "spotlight", "news-new", "fact-card", "cinema", "notes"].map((design) => `image/${design}/defaults/full/server`),
  "image/single-image/both-logos/full/server", "image/classic/text-default/empty/server",
  ...["mokultur-white", "headline-top", "breaking-bottom", "split", "cinematic"].map((layout) => `news/${layout}/dual/official-socials/html`),
  "news/split/mokultur/text/html", "news/headline-top/empty-copy/html",
  "reels/dual/official-socials/render", "music/dual/official-socials/render", "highlight/dual/official-socials/partner/render",
  "pop/pop-culture-spotlight/defaults/render", "pop/culture-collage/defaults/render",
];

if (import.meta.main) {
  const outDir = process.argv[2];
  const which = process.argv[3] ?? "mokultur";
  if (!outDir) throw new Error("usage: capture-brand-pngs.ts <outDir> [brand]");
  await fs.mkdir(outDir, { recursive: true });
  const rendered = await renderAll(brandByName(which));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (const name of PNG_CASES) {
      const html = rendered[name];
      if (!html) throw new Error(`unknown case ${name}`);
      const tall = name.startsWith("image/") ? 1350 : 1920;
      const page = await browser.newPage({ viewport: { width: 1080, height: tall }, deviceScaleFactor: 1 });
      // Network off: the result must not depend on Google Fonts being reachable.
      await page.route("**/*", (route: any) => route.request().url().startsWith("data:") ? route.continue() : route.abort());
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 150)); });
      await page.screenshot({ path: path.join(outDir, `${name.replace(/\//g, "__")}.png`), omitBackground: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`captured ${PNG_CASES.length} ${which} PNGs in ${outDir}`);
}
