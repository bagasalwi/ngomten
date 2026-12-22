import path from "node:path";
import type { Browser } from "playwright";
import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import {
  isExtraBinding, layersReelCard, layersReelCardWindow, layersReelEffects, layersReelFilter, layersReelVideoBox, musicLayoutMaskHtml, normalizeLayerDoc, renderLayersHtml,
  resolveEditorialAsset, videoCutInputArgs, type BrandRenderAssets, type LayerDoc, type VideoTrimRange,
} from "@ngomten/template-engine";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "../../image-renderer/src/asset-route";

/**
 * Reels from a template builder design: the background and the layers below the video layer
 * (under), the layers above it (over) and the rounded mask of the video box, captured from the
 * same HTML the editor shows. The video goes between under and over (layersReelFilter). A design
 * with glass above the video also gets the glass mask: ffmpeg blurs the video under those panes.
 */
export interface LayersReelCapture {
  under: string; over: string; mask?: string; glassMask?: string; doc: LayerDoc;
  /** A timed card (Waktu kartu): its layers as a picture of their own, and the mask of its glass. */
  card?: { ids: string[]; start: number; end: number; over: string; glassMask?: string };
}

/**
 * The floating card's time for this render, or null when the card shows for the whole video (or
 * the design has no floating card): then nothing about the render differs from before.
 */
export function layersReelCardTiming(doc: LayerDoc, config: Record<string, any>, duration: number): { ids: string[]; start: number; end: number; windows?: Array<{ start: number; end: number }> } | null {
  const ids = layersReelCard(doc);
  const window = ids.length ? layersReelCardWindow(config, duration) : null;
  // Pieces in another order can tear the card's time apart (cutConfig).
  return window ? { ids, ...window, ...(config.layerCardWindows ? { windows: config.layerCardWindows } : {}) } : null;
}

/** The output config's design, or the reason it cannot render. */
export function layersReelDoc(config: Record<string, any>): LayerDoc {
  const parsed = normalizeLayerDoc(config.layerDoc);
  if ("error" in parsed) throw new Error("Template buatan untuk reels ini tidak ditemukan. Pilih template lagi di editor.");
  if (parsed.doc.format !== "9:16") throw new Error("Template buatan untuk reels harus berukuran 9:16.");
  return parsed.doc;
}

/** The texts and photos the layers bind to, from a video output's config. */
export function layersReelContent(config: Record<string, any>): Record<string, unknown> {
  return {
    // "Tampilkan rangkuman" off (the editor's Teks lain panel): the summary is left out of the design.
    title: config.headline || "", badge: config.category || "", subtitle: config.showSubtitle === false ? "" : config.subtitle || "", source: config.source || "",
    cropX: config.imageCropX, cropY: config.imageCropY, secondaryCropX: config.secondaryImageCropX, secondaryCropY: config.secondaryImageCropY,
    tertiaryCropX: config.tertiaryImageCropX, tertiaryCropY: config.tertiaryImageCropY,
    // The design's own texts (Teks tambahan): config.extra1 … extra8.
    ...Object.fromEntries(Object.entries(config).filter(([key]) => isExtraBinding(key))),
  };
}

export async function captureLayersReel(
  browser: Browser, config: Record<string, any>, dir: string, brand: BrandRenderAssets, storage: any,
  ownedAssets: Array<{ id: string; type: string; storageKey: string }>, duration = 0,
): Promise<LayersReelCapture> {
  const doc = layersReelDoc(config);
  const timing = layersReelCardTiming(doc, config, duration);
  const image = (ref: unknown) => {
    const asset = resolveEditorialAsset(typeof ref === "string" ? ref : undefined, ownedAssets);
    return asset ? renderAssetUrl(asset.storageKey) : undefined;
  };
  const base = {
    doc, content: layersReelContent(config), images: { primary: image(config.image), secondary: image(config.secondaryImage), tertiary: image(config.tertiaryImage) },
    brand: brand.brand, logoUrl: brand.primaryLogo, logoAltUrl: brand.secondaryLogo, footerUrl: brand.socialFooter, fontOrigin: RENDER_ASSET_ORIGIN,
  };
  const files: LayersReelCapture = { under: path.join(dir, "layers-under.png"), over: path.join(dir, "layers-over.png"), doc };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    await routeRenderAssets(page, storage);
    const cardOver = path.join(dir, "layers-card.png");
    // With a timed card the top layer is drawn twice: without the card, and the card alone.
    for (const part of ["under", "over", ...(timing ? ["card" as const] : [])] as const) {
      const html = part === "card" ? renderLayersHtml({ ...base, part: "over", only: timing!.ids })
        : renderLayersHtml({ ...base, part, ...(part === "over" && timing ? { omit: timing.ids } : {}) });
      await page.setContent(html, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map((img) => img.decode().catch(() => undefined)));
      });
      // The fit script sets layoutReady once auto-fit texts are sized.
      await page.waitForFunction(() => document.body.dataset.layoutReady === "true", undefined, { timeout: 5000 });
      await page.screenshot({ path: part === "under" ? files.under : part === "over" ? files.over : cardOver, omitBackground: true });
    }
    if (timing) files.card = { ...timing, over: cardOver };
    if (layersReelEffects(doc).glass) {
      // Which masks the graph asks for (the card's panes apart from the others when the card is timed).
      const wanted = layersReelFilter(doc, {}, timing);
      if (wanted.glassMask) {
        await page.setContent(renderLayersHtml({ ...base, part: "glass", ...(timing ? { omit: timing.ids } : {}) }), { waitUntil: "load" });
        files.glassMask = path.join(dir, "layers-glass.png");
        await page.screenshot({ path: files.glassMask });
      }
      if (wanted.cardGlassMask && files.card) {
        await page.setContent(renderLayersHtml({ ...base, part: "glass", only: timing!.ids }), { waitUntil: "load" });
        files.card.glassMask = path.join(dir, "layers-card-glass.png");
        await page.screenshot({ path: files.card.glassMask });
      }
    }
    const box = layersReelVideoBox(doc);
    if (box.radius > 0) {
      await page.setViewportSize({ width: box.w, height: box.h });
      await page.setContent(musicLayoutMaskHtml(box.w, box.h, box.radius));
      files.mask = path.join(dir, "layers-mask.png");
      await page.screenshot({ path: files.mask });
    }
    return files;
  } finally {
    await page.close();
  }
}

export function layersReelFfmpegArgs(input: string, isVideo: boolean, capture: LayersReelCapture, output: string, config: Record<string, any>, duration: number, crf: number, preset: string, cut?: VideoTrimRange | null): string[] {
  const card = capture.card ?? null;
  const { graph, mask, glassMask, cardGlassMask } = layersReelFilter(capture.doc, { x: config.mediaFocusX, y: config.mediaFocusY }, card);
  // The card's pictures follow the masks, in the order layersReelFilter counts its inputs.
  const extra = card ? [...(cardGlassMask && card.glassMask ? [card.glassMask] : []), card.over] : [];
  return overlayReelFfmpegArgs({ input, isVideo, under: capture.under, over: capture.over, mask: mask ? capture.mask : undefined, glassMask: glassMask ? capture.glassMask : undefined, extra, graph, output, duration, crf, preset, cut });
}

/** ffmpeg arguments for a reel drawn as under layer + video in a box + over layer (+ the box's mask). `cut`: Potong video. */
export function overlayReelFfmpegArgs(o: { input: string; isVideo: boolean; under: string; over: string; mask?: string; glassMask?: string; extra?: string[]; graph: string; output: string; duration: number; crf: number; preset: string; cut?: VideoTrimRange | null }): string[] {
  const { input, isVideo, graph, output, duration, crf, preset } = o;
  const mask = Boolean(o.mask);
  const d = String(Math.round(duration * 1000) / 1000);
  const args = ["-y", ...(isVideo ? videoCutInputArgs(o.cut) : ["-loop", "1", "-framerate", "30", "-t", d]), "-i", input, "-i", o.under, "-i", o.over];
  if (mask) args.push("-i", o.mask!);
  // The glass mask comes after the box mask (layersReelFilter counts its input the same way).
  if (o.glassMask) args.push("-i", o.glassMask);
  for (const file of o.extra ?? []) args.push("-i", file);
  // A still has no sound: a silent track keeps the file like every other reel.
  const silent = isVideo ? null : 3 + (mask ? 1 : 0) + (o.glassMask ? 1 : 0) + (o.extra?.length ?? 0);
  if (silent !== null) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", graph, "-map", "[out]", "-map", silent === null ? "0:a?" : `${silent}:a`,
    "-t", d, "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
