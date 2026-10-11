import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser } from "playwright";
import type { StorageProvider } from "@mokusocial/storage";
import fs from "node:fs/promises";
import path from "node:path";
import { renderReelsCardHtml, reelsCardOverflow, reelsCardVideoFilter, validateReelsCard, type ReelsCardConfig, type ReelsCardAssets } from "@mokusocial/template-engine";

/** Both captures use the same document and measured layout as the live preview. */
export async function captureReelsCard(browser: Browser, config: ReelsCardConfig, storage: StorageProvider, logoPath: string, cardPath: string) {
  const issue = validateReelsCard(config);
  if (issue) throw new Error(issue);
  const staticRoot = path.resolve(import.meta.dir, "../../web/static");
  const data = async (file: string, mime: string) => `data:${mime};base64,${(await fs.readFile(path.join(staticRoot, file))).toString("base64")}`;
  const branding = async (url: string) => {
    const key = url.replace(/^\/api\/storage\//, "");
    if (!await storage.exists(key)) throw new Error("Gambar branding tidak ditemukan. Unggah ulang logo/footer.");
    const mime = key.endsWith(".svg") ? "image/svg+xml" : key.endsWith(".webp") ? "image/webp" : /\.jpe?g$/i.test(key) ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${(await storage.get(key)).toString("base64")}`;
  };
  const assets: ReelsCardAssets = {
    mokultur: await data("logos/logo-mokultur.png", "image/png"),
    ngobrolin: await data("logos/logo-ngobrolin.png", "image/png"),
    footer: await data("logos/footer-mokultur.png", "image/png"),
    font: await data("fonts/InterVariable.woff2", "font/woff2"),
    customLogo: config.logoType === "custom" ? await branding(config.customLogoUrl || "") : undefined,
    customFooter: config.footerType === "custom" ? await branding(config.customFooterUrl || "") : undefined,
  };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    // All required inputs are embedded. Block unexpected requests from uploaded SVGs.
    await page.route("**/*", route => route.request().url().startsWith("data:") ? route.continue() : route.abort());
    await page.setContent(renderReelsCardHtml(config, "all", assets));
    await page.evaluate(async () => {
      await document.fonts.load("400 64px Inter");
      await document.fonts.load("700 64px Inter");
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.decode()));
      if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
    });
    const overflow = await page.evaluate(`(${reelsCardOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    await page.locator("#reels-card").evaluate(el => { (el as HTMLElement).style.visibility = "hidden"; });
    await page.screenshot({ path: logoPath, omitBackground: true });
    await page.locator("#reels-card").evaluate(el => { (el as HTMLElement).style.visibility = "visible"; });
    await page.locator("#reels-logo").evaluate(el => { (el as HTMLElement).style.visibility = "hidden"; });
    await page.screenshot({ path: cardPath, omitBackground: true });
  } finally {
    await page.close();
  }
}

export function reelsCardFfmpegArgs(input: string, isVideo: boolean, logo: string, card: string, output: string, config: ReelsCardConfig, duration: number, crf: number, preset: string): string[] {
  const args = ["-y", ...(isVideo ? [] : ["-loop", "1", "-framerate", "30"]), "-i", input,
    "-i", logo, "-i", card];
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", reelsCardVideoFilter(config, duration), "-map", "[out]", "-map", isVideo ? "0:a?" : "3:a",
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
