import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser } from "playwright";
import type { StorageProvider } from "@ngomten/storage";
import { highlightOverflow, highlightVideoFilter, renderHighlightHtml, validateHighlight, videoCutInputArgs, type BrandRenderAssets, type HighlightAssets, type HighlightConfig, type VideoTrimRange } from "@ngomten/template-engine";

/**
 * Transparent PNG with logos, headline boxes and the label, captured from the preview's HTML.
 * `brand` is the output's workspace brand with its images as data URIs (resolveBrandRenderAssets).
 */
export async function captureHighlight(browser: Browser, config: HighlightConfig, storage: StorageProvider, overlayPath: string, brand: BrandRenderAssets): Promise<void> {
  const issue = validateHighlight(config);
  if (issue) throw new Error(issue);
  const branding = async (url: string) => {
    const key = url.replace(/^\/api\/storage\//, "");
    if (!await storage.exists(key)) throw new Error("Logo partner tidak ditemukan. Unggah ulang logo partner.");
    const mime = key.endsWith(".svg") ? "image/svg+xml" : key.endsWith(".webp") ? "image/webp" : /\.jpe?g$/i.test(key) ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${(await storage.get(key)).toString("base64")}`;
  };
  const assets: HighlightAssets = {
    ...brand,
    partner: config.partnerLogoUrl ? await branding(config.partnerLogoUrl) : undefined,
  };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    // All inputs are embedded. Block anything else (an uploaded SVG could reference the network).
    await page.route("**/*", route => route.request().url().startsWith("data:") ? route.continue() : route.abort());
    await page.setContent(renderHighlightHtml(config, assets));
    await page.evaluate(async () => {
      await document.fonts.load("400 64px Inter");
      await document.fonts.load("800 64px Inter");
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.decode()));
      if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
    });
    const overflow = await page.evaluate(`(${highlightOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    await page.screenshot({ path: overlayPath, omitBackground: true });
  } finally {
    await page.close();
  }
}

/** `cut`: Potong video, the kept part of the video (`duration` is its length). */
export function highlightFfmpegArgs(input: string, isVideo: boolean, overlay: string, output: string, config: HighlightConfig, duration: number, crf: number, preset: string, cut?: VideoTrimRange | null): string[] {
  const args = ["-y", ...(isVideo ? videoCutInputArgs(cut) : ["-loop", "1", "-framerate", "30"]), "-i", input, "-i", overlay];
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", highlightVideoFilter(config, duration), "-map", "[out]", "-map", isVideo ? "0:a?" : "2:a",
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
