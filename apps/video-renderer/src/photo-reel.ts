import fs from "node:fs/promises";
import path from "node:path";
import type { Browser, Page } from "playwright";
import type { StorageProvider } from "@ngomten/storage";
import {
  photoReelCanvas, photoReelCustomFooter, photoReelFilter, photoReelMatte, photoReelPlacement, photoReelSlideInput, photoReelStandInSize,
  renderImageSlideHtml, resolveEditorialAsset, templateRegistry,
  type BrandRenderAssets, type PhotoReelPlacement, type PhotoReelSpotCss, type VideoTrimRange,
} from "@ngomten/template-engine";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "../../image-renderer/src/asset-route";
import { overlayReelFfmpegArgs } from "./layers-reel";
import { runRenderProcess } from "./process";

/**
 * A photo design as a Reel (photo-reels.ts): the design's page captured with a black and with a
 * white stand-in photo, the overlay worked out from the two, and where the page showed the photo.
 * `black` is the page with the black photo: the encode's ground (photoReelFilter).
 */
export interface PhotoReelCapture { black: string; over: string; placements: PhotoReelPlacement[]; width: number; height: number }

type OwnedAsset = { id: string; type: string; storageKey: string };

const NO_PHOTO_SPOT = "Halaman desain foto ini tidak punya tempat foto, jadi videonya tidak punya tempat. Pilih desain foto lain.";

/** A solid stand-in photo of the video's shape, as a data URI (ffmpeg writes it, the page reads it inline). */
async function standIn(dir: string, colour: "black" | "white", size: { width: number; height: number }): Promise<string> {
  const file = path.join(dir, `photo-${colour}.png`);
  await runRenderProcess("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=${size.width}x${size.height}:d=1`, "-frames:v", "1", file], { timeoutMs: 30_000 });
  return `data:image/png;base64,${(await fs.readFile(file)).toString("base64")}`;
}

/** The page's elements that show `marker` (an <img> or a CSS background), in page order. */
function spotsShowing(page: Page, marker: string): Promise<PhotoReelSpotCss[]> {
  return page.evaluate((src: string) => {
    const spots: PhotoReelSpotCss[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const css = getComputedStyle(el);
      if (css.display === "none" || css.visibility === "hidden") continue;
      const isImage = el instanceof HTMLImageElement && (el.currentSrc || el.src) === src;
      const isBackground = !isImage && css.backgroundImage.includes(src);
      if (!isImage && !isBackground) continue;
      const box = el.getBoundingClientRect();
      // Borders (and an image's padding) are not the photo: object-fit draws in the content box,
      // a background is placed in the padding box. A transform scales them with the element.
      const sx = el.offsetWidth ? box.width / el.offsetWidth : 1, sy = el.offsetHeight ? box.height / el.offsetHeight : 1;
      const px = (name: string) => Number.parseFloat(css.getPropertyValue(name)) || 0;
      const left = px("border-left-width") + (isImage ? px("padding-left") : 0), right = px("border-right-width") + (isImage ? px("padding-right") : 0);
      const top = px("border-top-width") + (isImage ? px("padding-top") : 0), bottom = px("border-bottom-width") + (isImage ? px("padding-bottom") : 0);
      spots.push({
        kind: isImage ? "img" : "bg",
        x: box.left + left * sx, y: box.top + top * sy, w: box.width - (left + right) * sx, h: box.height - (top + bottom) * sy,
        fit: isImage ? css.objectFit : css.backgroundSize,
        position: isImage ? css.objectPosition : css.backgroundPosition,
        filter: css.filter,
      });
    }
    return spots;
  }, marker);
}

/** PNG → raw rgb24 (ffmpeg reads it; the matte is worked out in plain code). */
async function rgbOf(png: string, dir: string, name: string): Promise<Buffer> {
  const raw = path.join(dir, `${name}.rgb`);
  await runRenderProcess("ffmpeg", ["-v", "error", "-y", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", raw], { timeoutMs: 30_000 });
  const data = await fs.readFile(raw);
  await fs.rm(raw, { force: true });
  return data;
}

/**
 * Captures the design's page (photo-reels.ts) around a video of `media` size: the page with a black
 * and with a white photo of the video's shape, the overlay (over.png), and the video's places. The
 * page's other pictures, logos and footer are drawn as the photo renderer draws them.
 */
export async function capturePhotoReel(browser: Browser, config: Record<string, any>, dir: string, brand: BrandRenderAssets, storage: StorageProvider, ownedAssets: OwnedAsset[], media: { width?: number | null; height?: number | null }): Promise<PhotoReelCapture> {
  const frame = photoReelCanvas(templateRegistry.get(String(config.photoTemplateId || ""))?.dimensions);
  const stand = photoReelStandInSize(media);
  const [black, white] = await Promise.all([standIn(dir, "black", stand), standIn(dir, "white", stand)]);
  const image = (reference: unknown) => {
    try {
      const asset = typeof reference === "string" ? resolveEditorialAsset(reference, ownedAssets) : undefined;
      return asset ? renderAssetUrl(asset.storageKey) : undefined;
    } catch {
      // A picture no longer in the content: the page goes without it, as in a preview.
      return undefined;
    }
  };
  const footerKey = photoReelCustomFooter(config.photoStyle && typeof config.photoStyle === "object" ? config.photoStyle : {});
  const files = { black: path.join(dir, "photo-page-black.png"), white: path.join(dir, "photo-page-white.png"), over: path.join(dir, "photo-over.png") };
  const page = await browser.newPage({ viewport: frame, deviceScaleFactor: 1 });
  let spots: PhotoReelSpotCss[] = [];
  try {
    await routeRenderAssets(page, storage);
    for (const [photo, file] of [[black, files.black], [white, files.white]] as const) {
      const html = renderImageSlideHtml(photoReelSlideInput(config, {
        primary: photo, image, logoUrl: brand.primaryLogo, logoAltUrl: brand.secondaryLogo, footerUrl: brand.socialFooter,
        customFooterUrl: footerKey ? renderAssetUrl(footerKey) : undefined, brand: brand.brand, fontOrigin: RENDER_ASSET_ORIGIN,
      }));
      await page.setContent(html, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map((img) => img.decode().catch(() => undefined)));
      });
      await page.waitForFunction(
        () => (!document.querySelector("[data-adaptive-frame]") || document.body.dataset.layoutReady === "true") && document.body.dataset.highlightReady !== "false",
        undefined,
        { timeout: 5000 },
      );
      if (photo === white) spots = await spotsShowing(page, white);
      await page.screenshot({ path: file, type: "png", clip: { x: 0, y: 0, ...frame } });
    }
  } finally {
    await page.close();
  }
  const placements = spots.map((spot) => photoReelPlacement(spot, stand, frame)).filter((spot): spot is PhotoReelPlacement => spot !== null);
  if (!placements.length) throw new Error(NO_PHOTO_SPOT);
  const [blackRgb, whiteRgb] = await Promise.all([rgbOf(files.black, dir, "photo-page-black"), rgbOf(files.white, dir, "photo-page-white")]);
  const { rgba, photo } = photoReelMatte(blackRgb, whiteRgb, frame.width * frame.height);
  if (!photo) throw new Error(NO_PHOTO_SPOT);
  const raw = path.join(dir, "photo-over.rgba");
  await fs.writeFile(raw, rgba);
  await runRenderProcess("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${frame.width}x${frame.height}`, "-i", raw, "-frames:v", "1", files.over], { timeoutMs: 30_000 });
  await fs.rm(raw, { force: true });
  return { black: files.black, over: files.over, placements, width: frame.width, height: frame.height };
}

export function photoReelFfmpegArgs(input: string, isVideo: boolean, capture: PhotoReelCapture, output: string, duration: number, crf: number, preset: string, cut?: VideoTrimRange | null): string[] {
  return overlayReelFfmpegArgs({ input, isVideo, under: capture.black, over: capture.over, graph: photoReelFilter(capture.placements), output, duration, crf, preset, cut });
}
