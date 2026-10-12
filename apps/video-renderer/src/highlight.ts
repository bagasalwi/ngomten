import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser } from "playwright";
import type { StorageProvider } from "@mokusocial/storage";
import fs from "node:fs/promises";
import path from "node:path";
import { highlightOverflow, highlightVideoFilter, renderHighlightHtml, validateHighlight, type HighlightAssets, type HighlightConfig } from "@mokusocial/template-engine";
import { runRenderProcess } from "./process";

/** Clip length: the probed video stream (≤ 180 s), or the configured photo duration. */
export async function highlightDuration(input: string, isVideo: boolean, config: HighlightConfig): Promise<number> {
  if (!isVideo) return config.mediaDuration;
  const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "json", input], { timeoutMs: 30_000 }));
  const duration = Number(probe.streams?.[0]?.duration || probe.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi media tidak dapat dibaca.");
  return Math.min(duration, 180);
}

/** Transparent PNG with logos, headline boxes and the label, captured from the preview's HTML. */
export async function captureHighlight(browser: Browser, config: HighlightConfig, storage: StorageProvider, overlayPath: string): Promise<void> {
  const issue = validateHighlight(config);
  if (issue) throw new Error(issue);
  const staticRoot = path.resolve(import.meta.dir, "../../web/static");
  const data = async (file: string, mime: string) => `data:${mime};base64,${(await fs.readFile(path.join(staticRoot, file))).toString("base64")}`;
  const branding = async (url: string) => {
    const key = url.replace(/^\/api\/storage\//, "");
    if (!await storage.exists(key)) throw new Error("Logo partner tidak ditemukan. Unggah ulang logo partner.");
    const mime = key.endsWith(".svg") ? "image/svg+xml" : key.endsWith(".webp") ? "image/webp" : /\.jpe?g$/i.test(key) ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${(await storage.get(key)).toString("base64")}`;
  };
  const assets: HighlightAssets = {
    mokultur: await data("logos/logo-mokultur.png", "image/png"),
    ngobrolin: await data("logos/logo-ngobrolin.png", "image/png"),
    footer: await data("logos/footer-mokultur.png", "image/png"),
    font: await data("fonts/InterVariable.woff2", "font/woff2"),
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

export function highlightFfmpegArgs(input: string, isVideo: boolean, overlay: string, output: string, config: HighlightConfig, duration: number, crf: number, preset: string): string[] {
  const args = ["-y", ...(isVideo ? [] : ["-loop", "1", "-framerate", "30"]), "-i", input, "-i", overlay];
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", highlightVideoFilter(config, duration), "-map", "[out]", "-map", isVideo ? "0:a?" : "2:a",
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
