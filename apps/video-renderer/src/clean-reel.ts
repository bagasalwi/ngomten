import path from "node:path";
import type { Browser } from "playwright";
import { cleanReelFilter, cleanReelFrame, cleanReelVideoBox, musicLayoutMaskHtml, renderCleanReelHtml, type BrandRenderAssets, type CleanReelMedia, type VideoTrimRange } from "@ngomten/template-engine";
import { overlayReelFfmpegArgs } from "./layers-reel";

/**
 * Kutipan + Gambar as a reel (clean-reels.ts): the page colour (under), the logo, quote, frame,
 * caption and credit on a transparent page (over) and the rounded mask of the video box, captured
 * from the same HTML the editor shows. The video goes between under and over in its box. The
 * page's size is the frame's (9:16 or 4:5); ffmpeg's output takes the under layer's size.
 */
export interface CleanReelCapture { under: string; over: string; mask?: string }

/** `media`: the media asset's stored size (the "original" shape); the editor preview uses the same. */
export async function captureCleanReel(browser: Browser, config: Record<string, any>, dir: string, brand: BrandRenderAssets, media?: CleanReelMedia | null): Promise<CleanReelCapture> {
  const files: CleanReelCapture = { under: path.join(dir, "clean-under.png"), over: path.join(dir, "clean-over.png") };
  const frame = cleanReelFrame(config);
  const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height }, deviceScaleFactor: 1 });
  try {
    for (const part of ["under", "over"] as const) {
      await page.setContent(renderCleanReelHtml({ config, part, media, brand: brand.brand, logoUrl: brand.primaryLogo, logoAltUrl: brand.secondaryLogo }), { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map((img) => img.decode().catch(() => undefined)));
      });
      // The fit script sets layoutReady once the quote and caption are sized.
      await page.waitForFunction(() => document.body.dataset.layoutReady === "true", undefined, { timeout: 5000 });
      await page.screenshot({ path: part === "under" ? files.under : files.over, omitBackground: true });
    }
    const box = cleanReelVideoBox(config, media);
    if (box.radius > 0) {
      await page.setViewportSize({ width: box.w, height: box.h });
      await page.setContent(musicLayoutMaskHtml(box.w, box.h, box.radius));
      files.mask = path.join(dir, "clean-mask.png");
      await page.screenshot({ path: files.mask });
    }
    return files;
  } finally {
    await page.close();
  }
}

export function cleanReelFfmpegArgs(input: string, isVideo: boolean, capture: CleanReelCapture, output: string, config: Record<string, any>, duration: number, crf: number, preset: string, media?: CleanReelMedia | null, cut?: VideoTrimRange | null): string[] {
  const { graph, mask } = cleanReelFilter(config, media);
  return overlayReelFfmpegArgs({ input, isVideo, under: capture.under, over: capture.over, mask: mask ? capture.mask : undefined, graph, output, duration, crf, preset, cut });
}
