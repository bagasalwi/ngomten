import { captureReelsCard, reelsCardFfmpegArgs } from "./reels-card";
import { cutConfig, keptRange, reelAudioUntouched, reelSecond, reelsCardRange, resolveReelAudio, videoCutInputArgs, videoTrimOutputArgs, videoTrimRange, type VideoTrimRange } from "@ngomten/template-engine";
import { withPieces } from "./pieces";
import { withReelAudio } from "./audio";
import { isReelsCard, resolveReelsCard, validateReelsCard, isMusicLyrics, resolveMusicLyrics, validateMusicLyrics } from "@ngomten/template-engine";
import { captureMusicLyrics, prepareMusicLyricsRender } from "./music-lyrics";
import { isMusicLayout, resolveMusicLayout, validateMusicLayout } from "@ngomten/template-engine";
import { captureMusicLayout, prepareMusicLayoutRender, type MusicLayoutCapture } from "./music-layouts";
import { isHighlight, resolveHighlight, validateHighlight } from "@ngomten/template-engine";
import { captureHighlight, highlightFfmpegArgs } from "./highlight";
import { isReelsDesign, reelsDesignDuration, reelsDesignKind, resolveReelsDesign, validateReelsDesign, type ReelsDesignPlan } from "@ngomten/template-engine";
import { captureReelsDesign, probeReelsMedia, probeSourceVideo, reelsDesignFfmpegArgs, type ReelsDesignCapture } from "./reels-designs";
import { isLayersReel } from "@ngomten/template-engine";
import { blurBackdropFilter } from "@ngomten/template-engine";
import { captureLayersReel, layersReelDoc, layersReelFfmpegArgs, type LayersReelCapture } from "./layers-reel";
import { captureCleanReel, cleanReelFfmpegArgs, type CleanReelCapture } from "./clean-reel";
import { isCleanReel, resolveCleanReel, validateCleanReel } from "@ngomten/template-engine";
import { isPhotoReel, resolvePhotoReel, templateRegistry, validatePhotoReel } from "@ngomten/template-engine";
import { capturePhotoReel, photoReelFfmpegArgs, type PhotoReelCapture } from "./photo-reel";
import { probeImageFile, probeVideoFile } from "./probe";
import { RenderCancelledError, runRenderProcess } from "./process";
import { watchRenderCancel } from "./render-cancel";
import { encodeOnRenderNode } from "./render-nodes";
import { getLibassFontsDir } from "./libass-fonts";
import { copyStoredMediaToFile } from "./source-file";
import { createRenderCover, defaultCoverDeps } from "./cover";
import { applySubtitles } from "./subtitles";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import os from "node:os";
import type { BrowserContext } from "playwright";
import { acquireRenderBrowser, renderBrowserPool, withBrowserContext } from "../../image-renderer/src/browser";
import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import { getStorageProvider, StoragePath, LocalStorageProvider } from "@ngomten/storage";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "../../image-renderer/src/asset-route";
import { resolveVideoExportQuality } from "@ngomten/media-processing";
import { db, schema } from "@ngomten/database";
import { eq, desc } from "drizzle-orm";
import { isPopCultureReel, renderEditorialHtml, editorialVideoFilter, resolveEditorialAsset } from "../../../packages/template-engine/src/index";
import { resolveNewsRender, newsOverlayOptions, generateNewsOverlayHtml, classicWhiteFilter } from "./news-overlay";
import { loadWorkspaceBrand, resolveBrandRenderAssets } from "../../image-renderer/src/brand-assets";
import { removeDir } from "@ngomten/shared/src/platform";

function sanitizeVideoFilename(title: string, fallback = "video"): string {
  const cleaned = title.replace(/\.mp4$/i, "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 180)
    .trim();
  return cleaned || fallback;
}

export interface RenderVideoResult {
  renderId: string;
  outputId: string;
  storageKey: string;
  url: string;
  /** The person stopped it ("Batalkan render"): nothing was stored. */
  cancelled?: boolean;
}

async function resolveImageAsDataUri(imageUrlOrKey: string, storage: any): Promise<string> {
  if (!imageUrlOrKey) return "";
  if (imageUrlOrKey.startsWith("data:")) return imageUrlOrKey;
  try {
    let key = imageUrlOrKey;
    if (key.startsWith("/api/storage/")) {
      key = key.replace(/^\/api\/storage\//, "");
    }
    if (fsSync.existsSync(key)) {
      const ext = path.extname(key).toLowerCase();
      const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : "image/jpeg";
      return `data:${mime};base64,${fsSync.readFileSync(key).toString("base64")}`;
    }
    if (await storage.exists(key)) {
      const buf = await storage.get(key);
      const ext = path.extname(key).toLowerCase();
      const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : "image/jpeg";
      return `data:${mime};base64,${buf.toString("base64")}`;
    }
  } catch (e) {
    console.warn("Could not resolve image as data URI:", imageUrlOrKey, e);
  }
  return imageUrlOrKey;
}

/** The length the encode writes: its "-t" when it has one, else the media's. */
export function encodedSeconds(args: string[], mediaDuration?: number | null): number {
  const index = args.lastIndexOf("-t");
  const t = index >= 0 ? Number(args[index + 1]) : NaN;
  return Number.isFinite(t) && t > 0 ? t : Number(mediaDuration) > 0 ? Number(mediaDuration) : 0;
}

/**
 * The encode's position as the render's progress (renders.progress, which the editor shows as
 * "Merender video… 62%"): 5–95% over the encode, written at most every 3 s and only when it moved.
 */
export function renderProgressReporter(renderId: string, totalSeconds: number, write = (progress: number) => db.update(schema.renders).set({ progress }).where(eq(schema.renders.id, renderId)), now = () => Date.now()) {
  let last = 0;
  let lastAt = -Infinity;
  return (seconds: number) => {
    if (!(totalSeconds > 0)) return;
    const progress = Math.max(5, Math.min(95, Math.round(5 + 90 * seconds / totalSeconds)));
    if (progress <= last || now() - lastAt < 3000) return;
    last = progress;
    lastAt = now();
    void Promise.resolve(write(progress)).catch(() => undefined);
  };
}

export async function renderVideo(outputId: string): Promise<RenderVideoResult> {
  const [output] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, outputId))
    .limit(1);

  if (!output) {
    throw new Error(`ContentOutput with id ${outputId} not found`);
  }

  const [content] = await db
    .select({ title: schema.contents.title, workspaceId: schema.contents.workspaceId })
    .from(schema.contents)
    .where(eq(schema.contents.id, output.contentId))
    .limit(1);

  // 1. Calculate version from previous renders
  const prevRenders = await db
    .select()
    .from(schema.renders)
    .where(eq(schema.renders.outputId, outputId));
  const version = prevRenders.length + 1;

  // 2. Create Render record
  const renderId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await db.insert(schema.renders).values({
    id: renderId,
    outputId,
    type: "video",
    templateId: output.templateId,
    templateVersion: output.templateVersion || 1,
    input: output.config,
    status: "rendering",
    executor: "server",
    startedAt: new Date(),
  });

  // The output's workspace brand: logos, social footer and texts come from it, never from constants.
  const brand = await loadWorkspaceBrand(content?.workspaceId);
  const rawConfig = (output.config || {}) as Record<string, any>;
  let config = isReelsCard(output.templateId) || isReelsCard(rawConfig.layoutStyle) ? resolveReelsCard(rawConfig, brand)
    : isMusicLyrics(output.templateId) || isMusicLyrics(rawConfig.layoutStyle) ? resolveMusicLyrics(rawConfig, brand)
    : isMusicLayout(output.templateId) || isMusicLayout(rawConfig.layoutStyle) ? resolveMusicLayout(rawConfig, isMusicLayout(output.templateId) ? output.templateId : rawConfig.layoutStyle, brand)
    : isHighlight(output.templateId) || isHighlight(rawConfig.layoutStyle) ? resolveHighlight(rawConfig)
    : isCleanReel(output.templateId) || isCleanReel(rawConfig.layoutStyle) ? resolveCleanReel(rawConfig)
    // A photo design as a Reel: always the photo template's own frame.
    : (rawConfig.layoutStyle ? isPhotoReel(rawConfig.layoutStyle) : isPhotoReel(output.templateId)) ? resolvePhotoReel(rawConfig, templateRegistry.get(String(rawConfig.photoTemplateId || ""))?.dimensions)
    : isReelsDesign(output.templateId) || isReelsDesign(rawConfig.layoutStyle) ? resolveReelsDesign(rawConfig, isReelsDesign(output.templateId) ? output.templateId : rawConfig.layoutStyle, brand) : rawConfig;
  const { crf: exportCrf, preset: exportPreset } = resolveVideoExportQuality(config, process.env);
  const news = resolveNewsRender(config, output.name, output.templateId, brand);
  const {
    layoutStyle, headline, category, subtitle, source, mediaFit, mediaScale, mediaOffsetY, blurIntensity,
    customLogoUrl, customFooterUrl, width, height,
  } = news;

  const storage = getStorageProvider();
  const tmpDir = path.join(os.tmpdir(), `render-${Date.now()}-v${version}`);
  await fs.mkdir(tmpDir, { recursive: true });

  const tmpOverlayPng = path.join(tmpDir, "overlay.png");
  const tmpCardPng = path.join(tmpDir, "card.png");
  const tmpOut = path.join(tmpDir, "final.mp4");
  let tmpMediaInput: string | null = null;
  // Reels Quote / Compare / Facts: the clip lengths (and Compare's media B) for the graph.
  let reelsPlan: ReelsDesignPlan | null = null;
  let reelsSecondaryInput: string | null = null;
  let isVideoMedia = false;
  let mediaDuration = 5;
  // Potong video: where the kept part starts in the source video (set when the media is probed), and
  // the kept part itself for the designs whose ffmpeg builders take it.
  let reelsSourceStart = 0;
  const kept: { cut: VideoTrimRange | null; hasAudio: boolean } = { cut: null, hasAudio: false };
  // Suara (config.audio): volume, fades and music, added to the finished command below.
  const sound = resolveReelAudio(rawConfig.audio);
  /** The main media's kept part (≤ 180 s): sets the reel's length, and moves the design's times into it. */
  const useKeptMedia = async (photoSeconds: number) => {
    const media = await probeReelsMedia(tmpMediaInput!, isVideoMedia, photoSeconds, config);
    mediaDuration = media.duration;
    kept.hasAudio = Boolean(media.hasAudio);
    if (media.cut?.trimmed) {
      kept.cut = media.cut;
      reelsSourceStart = media.cut.start;
      config = cutConfig(config, media.cut);
    }
    return media;
  };
  // "Batalkan render" in the editor: the row is closed as cancelled and the encode below stops.
  const cancel = watchRenderCancel(renderId);

  try {
    // 3. Find source media asset for content
    let targetAsset: any = null;
    if (config.mediaAssetId) {
      const [found] = await db
        .select()
        .from(schema.mediaAssets)
        .where(eq(schema.mediaAssets.id, config.mediaAssetId))
        .limit(1);
      if (found && found.contentId !== output.contentId) throw new Error("Media bukan milik konten ini.");
      targetAsset = found;
    }

    if (!targetAsset) {
      const contentAssets = await db
        .select()
        .from(schema.mediaAssets)
        .where(eq(schema.mediaAssets.contentId, output.contentId))
        .orderBy(desc(schema.mediaAssets.createdAt));

      // Prioritize video assets, then images
      targetAsset = contentAssets.find((a) => a.type === "video") || contentAssets.find((a) => a.type !== "audio") || null;
    }

    if (targetAsset) {
      const ext = path.extname(targetAsset.originalFilename || "").toLowerCase() || (targetAsset.type === "video" ? ".mp4" : ".jpg");
      if (storage instanceof LocalStorageProvider) {
        // Local storage: ffmpeg membaca file asli langsung, tanpa memuat ke RAM dan menyalin ke tmp.
        tmpMediaInput = storage.getAbsoluteFilePath(targetAsset.storageKey);
      } else {
        tmpMediaInput = path.join(tmpDir, `input-media${ext}`);
        await copyStoredMediaToFile(storage, targetAsset.storageKey, tmpMediaInput);
      }

      isVideoMedia = targetAsset.type === "video" || [".mp4", ".mov", ".webm", ".mkv"].includes(ext);
      mediaDuration = targetAsset.duration ? Math.min(Math.max(targetAsset.duration, 3), 180) : 5;
    }

    if (isReelsCard(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      if (isVideoMedia) {
        // Probe actual stream duration, including clips shorter than three seconds.
        const probe = await probeSourceVideo(tmpMediaInput!);
        kept.hasAudio = probe.hasAudio;
        mediaDuration = Math.min(probe.duration, 180);
      } else mediaDuration = config.mediaDuration;
      const issue = validateReelsCard(config, mediaDuration);
      if (issue) throw new Error(issue);
      // Potong video: the reel is the kept part of the video (card and insert seconds are the video's).
      if (isVideoMedia) {
        const range = reelsCardRange(config, mediaDuration);
        reelsSourceStart = range.start;
        mediaDuration = range.duration;
        // In pieces (Belah klip) its seconds are mapped here; a plain cut stays with the card's own filter.
        if (range.pieces) {
          kept.cut = { ...range, trimmed: true };
          config = cutConfig(config, kept.cut);
        }
      }
    }
    if (isMusicLyrics(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      await useKeptMedia(config.mediaDuration);
      const issue = validateMusicLyrics(config, { duration: mediaDuration, forRender: true });
      if (issue) throw new Error(issue);
    }
    if (isMusicLayout(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      await useKeptMedia(config.mediaDuration);
      const issue = validateMusicLayout(config, { duration: mediaDuration, forRender: true });
      if (issue) throw new Error(issue);
    }
    if (isHighlight(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      await useKeptMedia(config.mediaDuration);
      const issue = validateHighlight(config, mediaDuration);
      if (issue) throw new Error(issue);
    }

    if (isCleanReel(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      const issue = validateCleanReel(config);
      if (issue) throw new Error(issue);
      await useKeptMedia(Number(config.mediaDuration) || 10);
    }

    if (isLayersReel(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      layersReelDoc(config);
      await useKeptMedia(Number(config.mediaDuration) || 10);
    }

    if (isPhotoReel(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      const issue = validatePhotoReel(config);
      if (issue) throw new Error(issue);
      await useKeptMedia(Number(config.mediaDuration) || 10);
    }

    if (isReelsDesign(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      const a = await useKeptMedia(config.mediaDuration);
      let b = null;
      if (reelsDesignKind(config) === "compare") {
        // Media B: another asset of this content (a video, an image or a video frame).
        const [secondary] = config.secondaryAssetId
          ? await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, String(config.secondaryAssetId))).limit(1)
          : [];
        if (!secondary || secondary.contentId !== output.contentId || secondary.role === "render") throw new Error("Pilih media B sebelum render.");
        const ext = path.extname(secondary.originalFilename || secondary.storageKey || "").toLowerCase() || (secondary.type === "video" ? ".mp4" : ".jpg");
        if (storage instanceof LocalStorageProvider) reelsSecondaryInput = storage.getAbsoluteFilePath(secondary.storageKey);
        else {
          reelsSecondaryInput = path.join(tmpDir, `input-secondary${ext}`);
          await copyStoredMediaToFile(storage, secondary.storageKey, reelsSecondaryInput);
        }
        b = await probeReelsMedia(reelsSecondaryInput, secondary.type === "video" || [".mp4", ".mov", ".webm", ".mkv"].includes(ext), config.mediaDuration);
      }
      mediaDuration = reelsDesignDuration(config, a, b);
      reelsPlan = { duration: mediaDuration, a, b };
      const issue = validateReelsDesign(config, { duration: mediaDuration, forRender: true });
      if (issue) throw new Error(issue);
    }

    // Resolve custom logo and footer as base64 data URIs if provided
    // Reels Card and Highlight embed their own branding images in their capture.
    const brandFiles = await resolveBrandRenderAssets(brand, storage);
    const ownBranding = isReelsCard(layoutStyle) || isHighlight(layoutStyle) || isMusicLayout(layoutStyle) || isReelsDesign(layoutStyle) || isLayersReel(layoutStyle) || isCleanReel(layoutStyle) || isPhotoReel(layoutStyle);
    const customLogoDataUri = customLogoUrl && !ownBranding ? await resolveImageAsDataUri(customLogoUrl, storage) : "";
    const customFooterDataUri = customFooterUrl && !ownBranding ? await resolveImageAsDataUri(customFooterUrl, storage) : "";

    // 4. Generate Pixel-Perfect Transparent Overlay PNG using Playwright
    let layoutCapture: MusicLayoutCapture | null = null;
    let reelsCapture: ReelsDesignCapture | null = null;
    // Reels Card: one transparent PNG per Sisipan gambar, inputs 3… of the encode.
    let reelsInsertPngs: string[] = [];
    let layersCapture: LayersReelCapture | null = null;
    let cleanCapture: CleanReelCapture | null = null;
    let photoCapture: PhotoReelCapture | null = null;
    const ownedAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
    const insetAsset = isPopCultureReel(layoutStyle) ? resolveEditorialAsset(config.secondaryImage as string, ownedAssets) : undefined;
    const secondaryImageUrl = insetAsset ? renderAssetUrl(insetAsset.storageKey) : undefined;
    if (isPopCultureReel(layoutStyle) && !tmpMediaInput) throw new Error("Pilih media utama sebelum render.");
    if (isReelsCard(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        reelsInsertPngs = await captureReelsCard(lease.browser, config, storage, tmpOverlayPng, tmpCardPng, brandFiles, { insertsDir: tmpDir, ownedAssets });
      } finally {
        await lease.release();
      }
    } else if (isMusicLyrics(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        await captureMusicLyrics(lease.browser, config, tmpOverlayPng, brandFiles);
      } finally {
        await lease.release();
      }
    } else if (isMusicLayout(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        layoutCapture = await captureMusicLayout(lease.browser, config, tmpDir, brandFiles, mediaDuration);
      } finally {
        await lease.release();
      }
    } else if (isHighlight(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        await captureHighlight(lease.browser, config, storage, tmpOverlayPng, brandFiles);
      } finally {
        await lease.release();
      }
    } else if (isReelsDesign(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        reelsCapture = await captureReelsDesign(lease.browser, config, tmpDir, brandFiles, mediaDuration);
      } finally {
        await lease.release();
      }
    } else if (isLayersReel(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        layersCapture = await captureLayersReel(lease.browser, config, tmpDir, brandFiles, storage, ownedAssets, mediaDuration);
      } finally {
        await lease.release();
      }
    } else if (isCleanReel(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        cleanCapture = await captureCleanReel(lease.browser, config, tmpDir, brandFiles, { width: targetAsset?.width, height: targetAsset?.height });
      } finally {
        await lease.release();
      }
    } else if (isPhotoReel(layoutStyle)) {
      // The stand-in photo takes the media's shape as it plays (a phone video's rotation turned upright).
      const shape = (isVideoMedia ? await probeVideoFile(tmpMediaInput!) : await probeImageFile(tmpMediaInput!)) ?? { width: targetAsset?.width, height: targetAsset?.height };
      const lease = await acquireRenderBrowser();
      try {
        photoCapture = await capturePhotoReel(lease.browser, config, tmpDir, brandFiles, storage, ownedAssets, shape);
      } finally {
        await lease.release();
      }
    } else {
    const overlayHtml = isPopCultureReel(layoutStyle) ? renderEditorialHtml({
      design: layoutStyle, headline, category, summary: subtitle, source, secondaryImageUrl,
      logoUrl: brandFiles.primaryLogo, brand: brandFiles.brand, overlay: true,
      secondaryCropX: config.secondaryCropX as number, secondaryCropY: config.secondaryCropY as number,
      style: { ...config, ...(config.editorialStyle || {}) }, fontOrigin: RENDER_ASSET_ORIGIN,
    }) : generateNewsOverlayHtml({ ...newsOverlayOptions(news, customLogoDataUri, customFooterDataUri, brandFiles), fontOrigin: RENDER_ASSET_ORIGIN });

    await withBrowserContext(renderBrowserPool, {
      viewport: { width, height }, deviceScaleFactor: 1,
    }, async (context: BrowserContext) => {
      const page = await context.newPage();
      await routeRenderAssets(page, storage);
      await page.setContent(overlayHtml, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => img.decode()));
      });
      await page.screenshot({ path: tmpOverlayPng, omitBackground: true });
    });

    }

    // 5. Build FFmpeg Filtergraph & Execute
    {
      let args: string[] = ["-y"];

      if (isReelsCard(layoutStyle)) {
        args = reelsCardFfmpegArgs(tmpMediaInput!, isVideoMedia, tmpOverlayPng, tmpCardPng, tmpOut, config, mediaDuration, exportCrf, exportPreset, reelsInsertPngs, kept.cut);
      } else if (isMusicLyrics(layoutStyle)) {
        args = await prepareMusicLyricsRender({ input: tmpMediaInput!, isVideo: isVideoMedia, overlay: tmpOverlayPng, output: tmpOut, tmpDir, config, duration: mediaDuration, crf: exportCrf, preset: exportPreset, cut: kept.cut });
      } else if (isMusicLayout(layoutStyle)) {
        args = await prepareMusicLayoutRender({ input: tmpMediaInput!, isVideo: isVideoMedia, capture: layoutCapture!, output: tmpOut, tmpDir, config, duration: mediaDuration, crf: exportCrf, preset: exportPreset, cut: kept.cut });
      } else if (isHighlight(layoutStyle)) {
        args = highlightFfmpegArgs(tmpMediaInput!, isVideoMedia, tmpOverlayPng, tmpOut, config, mediaDuration, exportCrf, exportPreset, kept.cut);
      } else if (isLayersReel(layoutStyle)) {
        args = layersReelFfmpegArgs(tmpMediaInput!, isVideoMedia, layersCapture!, tmpOut, config, mediaDuration, exportCrf, exportPreset, kept.cut);
      } else if (isPhotoReel(layoutStyle)) {
        args = photoReelFfmpegArgs(tmpMediaInput!, isVideoMedia, photoCapture!, tmpOut, mediaDuration, exportCrf, exportPreset, kept.cut);
      } else if (isCleanReel(layoutStyle)) {
        args = cleanReelFfmpegArgs(tmpMediaInput!, isVideoMedia, cleanCapture!, tmpOut, config, mediaDuration, exportCrf, exportPreset, { width: targetAsset?.width, height: targetAsset?.height }, kept.cut);
      } else if (isReelsDesign(layoutStyle)) {
        args = reelsDesignFfmpegArgs({ input: tmpMediaInput!, secondary: reelsSecondaryInput, cut: kept.cut }, reelsCapture!, tmpOut, config, reelsPlan!, exportCrf, exportPreset);
      } else if (tmpMediaInput) {
        if (isVideoMedia) {
          // Potong video (Classic White and the news layouts): the kept part of the source video.
          // An untrimmed video adds no option, so its command stays what it always was.
          let trim = videoTrimRange(null, 0);
          const cutting = Number(rawConfig.mediaTrimStart) > 0 || typeof rawConfig.mediaTrimEnd === "number" || Array.isArray(rawConfig.mediaPieces);
          if (cutting || !reelAudioUntouched(sound)) {
            const probe = await probeSourceVideo(tmpMediaInput);
            kept.hasAudio = probe.hasAudio;
            trim = keptRange(rawConfig, probe.duration);
            mediaDuration = trim.duration;
            // Subtitle times are the source video's: they shift with the cut, like Reels Card's.
            if (trim.trimmed) { reelsSourceStart = trim.start; kept.cut = trim; }
          }
          // Input 0: Video
          args.push(...videoCutInputArgs(trim), "-i", tmpMediaInput);
          // Input 1: Transparent Overlay
          args.push("-i", tmpOverlayPng);

          let filterComplex = "";
          if (isPopCultureReel(layoutStyle)) {
            filterComplex = editorialVideoFilter(layoutStyle, Boolean(insetAsset), config.cropX as number, config.cropY as number);
          } else if (layoutStyle === "classic-white") {
            // White canvas + crop-to-fill video. Rounded corners applied via CSS box-shadow mask in Playwright overlay.
            filterComplex = classicWhiteFilter(news);
          } else if (mediaFit === "blur-backdrop") {
            const blurRadius = Math.max(5, Math.min(blurIntensity, 40));
            filterComplex = [
              `[0:v]${blurBackdropFilter(blurRadius, 5, width, height, "lanczos")}[bg]`,
              `[0:v]scale=w='min(iw*${mediaScale},${width})':h=-2:flags=lanczos[fg]`,
              `[bg][fg]overlay=(W-w)/2:(H-h)/2+(${mediaOffsetY})[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          } else if (mediaFit === "cover") {
            filterComplex = [
              `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height}[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          } else {
            // contain on dark canvas
            filterComplex = [
              `color=c=0x0D0F14:s=${width}x${height}:r=30[darkbg]`,
              `[0:v]scale=w='min(iw*${mediaScale},${width})':h='min(ih*${mediaScale},${height})':force_original_aspect_ratio=decrease:flags=lanczos[fg]`,
              `[darkbg][fg]overlay=(W-w)/2:(H-h)/2+(${mediaOffsetY})[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          }

          args.push(
            "-filter_complex",
            filterComplex,
            "-map",
            "[out]",
            "-map",
            "0:a?",
            "-c:v",
            "libx264",
            "-preset",
            exportPreset,
            "-crf",
            String(exportCrf),
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            ...videoTrimOutputArgs(trim),
            "-shortest",
            "-movflags",
            "+faststart",
            tmpOut
          );
        } else {
          // Photo input -> generate 5-second video reel
          args.push(
            "-loop",
            "1",
            "-t",
            String(mediaDuration),
            "-i",
            tmpMediaInput,
            "-i",
            tmpOverlayPng,
            "-f",
            "lavfi",
            "-i",
            "anullsrc=channel_layout=stereo:sample_rate=44100"
          );

          let filterComplex = "";
          if (isPopCultureReel(layoutStyle)) {
            filterComplex = editorialVideoFilter(layoutStyle, Boolean(insetAsset), config.cropX as number, config.cropY as number);
          } else if (layoutStyle === "classic-white") {
            filterComplex = classicWhiteFilter(news, mediaDuration);
          } else if (mediaFit === "blur-backdrop") {
            filterComplex = [
              `[0:v]${blurBackdropFilter(Math.max(5, Math.min(blurIntensity, 40)), 5, width, height, "lanczos")}[bg]`,
              `[0:v]scale=w='min(iw*${mediaScale},${width})':h=-2:flags=lanczos[fg]`,
              `[bg][fg]overlay=(W-w)/2:(H-h)/2+(${mediaOffsetY})[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          } else {
            filterComplex = [
              `color=c=0x0D0F14:s=${width}x${height}:r=30:d=${mediaDuration}[darkbg]`,
              `[0:v]scale=w='min(iw*${mediaScale},${width})':h='min(ih*${mediaScale},${height})':force_original_aspect_ratio=decrease:flags=lanczos[fg]`,
              `[darkbg][fg]overlay=(W-w)/2:(H-h)/2+(${mediaOffsetY})[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          }

          args.push(
            "-filter_complex",
            filterComplex,
            "-map",
            "[out]",
            "-map",
            "2:a",
            "-c:v",
            "libx264",
            "-preset",
            exportPreset,
            "-crf",
            String(exportCrf),
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            "-movflags",
            "+faststart",
            tmpOut
          );
        }
      } else {
        // Fallback: no media input -> generate dark editorial backdrop with overlay
        args.push(
          "-f",
          "lavfi",
          "-i",
          `color=c=0x0D0F14:s=${width}x${height}:d=5:r=30`,
          "-i",
          tmpOverlayPng,
          "-f",
          "lavfi",
          "-i",
          "anullsrc=channel_layout=stereo:sample_rate=44100",
          "-filter_complex",
          "[0:v][1:v]overlay=0:0[out]",
          "-map",
          "[out]",
          "-map",
          "2:a",
          "-c:v",
          "libx264",
          "-preset",
          exportPreset,
          "-crf",
          String(exportCrf),
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          "-movflags",
          "+faststart",
          tmpOut
        );
      }

      // Music Lyrics burns its own lyrics as ASS; auto subtitles apply to every other layout.
      if (!isMusicLyrics(layoutStyle) && !isMusicLayout(layoutStyle)) args = await applySubtitles(args, rawConfig, { tmpDir, width, height, contentId: output.contentId, assetId: targetAsset?.id, sourceStartSeconds: reelsSourceStart, kept: kept.cut });
      // Belah klip: the pieces joined in front of the design's graph.
      if (kept.cut?.pieces && tmpMediaInput) args = withPieces(args, { input: tmpMediaInput, pieces: kept.cut.pieces, hasAudio: kept.hasAudio });
      let musicPath: string | null = null;
      if (!reelAudioUntouched(sound)) {
        if (sound.music) {
          const music = ownedAssets.find((asset) => asset.id === sound.music!.assetId && asset.type === "audio");
          if (!music || !(await storage.exists(music.storageKey))) throw new Error("Musik tidak ditemukan di konten ini. Pilih ulang musiknya di Audio.");
          if (storage instanceof LocalStorageProvider) musicPath = storage.getAbsoluteFilePath(music.storageKey);
          else {
            musicPath = path.join(tmpDir, `input-music${path.extname(music.storageKey) || ".mp3"}`);
            await copyStoredMediaToFile(storage, music.storageKey, musicPath);
          }
        }
        args = withReelAudio(args, { audio: sound, duration: mediaDuration, hasAudio: kept.hasAudio, musicPath });
      }
      const encodeArgs = isReelsCard(layoutStyle) || isMusicLyrics(layoutStyle) || isMusicLayout(layoutStyle) || isHighlight(layoutStyle) || isReelsDesign(layoutStyle) || isLayersReel(layoutStyle) || isCleanReel(layoutStyle) || isPhotoReel(layoutStyle) ? args : applyFfmpegResourceLimits(args);
      const totalSeconds = encodedSeconds(encodeArgs, mediaDuration);
      // A render node (the Ngomten render app) may encode it with the very same command; else here.
      const byNode = await encodeOnRenderNode(encodeArgs, {
        tmpDir, output: tmpOut, renderId, outputId, duration: totalSeconds, fontsDir: await getLibassFontsDir(),
        externals: [tmpMediaInput ? { path: tmpMediaInput, as: "media" } : null, reelsSecondaryInput ? { path: reelsSecondaryInput, as: "secondary" } : null, musicPath ? { path: musicPath, as: "music" } : null].filter((item): item is { path: string; as: string } => Boolean(item)),
      });
      if (!byNode) await runRenderProcess("ffmpeg", encodeArgs, { onProgress: renderProgressReporter(renderId, totalSeconds), signal: cancel.signal });
    }
    // Stopped while a render node encoded it, or just as the encode ended: nothing is stored.
    if (await cancel.cancelled()) throw new RenderCancelledError();

    const storageKey = StoragePath.videoOutput(output.contentId, outputId, version, "mp4");
    await storage.putFile(storageKey, tmpOut, "video/mp4");

    // Save MediaAsset
    const assetId = `ast_${Date.now()}_vid_${Math.random().toString(36).slice(2, 5)}`;
    const safeTitle = sanitizeVideoFilename(content?.title || output.name || "", `video-${outputId}`);
    await db.insert(schema.mediaAssets).values({
      id: assetId,
      contentId: output.contentId,
      outputId,
      renderId,
      role: "render",
      type: "video",
      mimeType: "video/mp4",
      storageKey,
      originalFilename: `${safeTitle}.mp4`,
      width,
      height,
      duration: mediaDuration,
    });
    // Cover JPEG for the video (config.cover); a cover problem never fails the render.
    await defaultCoverDeps(storage)
      .then((deps) => createRenderCover({ output, renderId, version, videoPath: tmpOut, durationSeconds: mediaDuration, inReel: (seconds) => (kept.cut?.pieces ? reelSecond(seconds, kept.cut) : seconds - reelsSourceStart), tmpDir, filenameBase: safeTitle }, deps))
      .catch((coverError) => console.warn(`[render] Cover for ${outputId} skipped:`, coverError?.message || coverError));

    // Update render status
    await db
      .update(schema.renders)
      .set({
        status: "completed",
        progress: 100,
        completedAt: new Date(),
      })
      .where(eq(schema.renders.id, renderId));

    // Update output status
    await db
      .update(schema.contentOutputs)
      .set({
        status: "rendered",
        activeRenderId: renderId,
        updatedAt: new Date(),
      })
      .where(eq(schema.contentOutputs.id, outputId));

    return {
      renderId,
      outputId,
      storageKey,
      url: storage.getUrl(storageKey),
    };
  } catch (err: any) {
    // The web app already closed the row and gave the output its status back: the job ends quietly
    // (no "failed", no retry, no "Render gagal" notification).
    if (err instanceof RenderCancelledError || await cancel.cancelled()) {
      console.log(`[render] ${renderId} dibatalkan oleh pengguna.`);
      return { renderId, outputId, storageKey: "", url: "", cancelled: true };
    }
    await db
      .update(schema.renders)
      .set({
        status: "failed",
        error: err.message || String(err),
      })
      .where(eq(schema.renders.id, renderId));

    await db
      .update(schema.contentOutputs)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(schema.contentOutputs.id, outputId));

    throw err;
  } finally {
    cancel.stop();
    await removeDir(tmpDir).catch(() => {});
  }
}
