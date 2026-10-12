import { captureReelsCard, reelsCardFfmpegArgs } from "./reels-card";
import { isReelsCard, resolveReelsCard, validateReelsCard, isMusicLyrics, resolveMusicLyrics, validateMusicLyrics } from "@mokusocial/template-engine";
import { captureMusicLyrics, musicLyricsDuration, prepareMusicLyricsRender } from "./music-lyrics";
import { isHighlight, resolveHighlight, validateHighlight } from "@mokusocial/template-engine";
import { captureHighlight, highlightDuration, highlightFfmpegArgs } from "./highlight";
import { runRenderProcess } from "./process";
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
import { getStorageProvider, StoragePath, LocalStorageProvider } from "@mokusocial/storage";
import { renderAssetUrl, routeRenderAssets } from "../../image-renderer/src/asset-route";
import { resolveVideoExportQuality } from "@mokusocial/media-processing";
import { db, schema } from "@mokusocial/database";
import { eq, desc } from "drizzle-orm";
import { isPopCultureReel, renderEditorialHtml, editorialVideoFilter, resolveEditorialAsset, getBuiltInTemplateDefaults } from "../../../packages/template-engine/src/index";

let cachedMokulturLogoDataUri: string | null = null;
let cachedNgobrolinLogoDataUri: string | null = null;
let cachedFooterLogoDataUri: string | null = null;

function hexToRgba(value: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(value || "");
  if (!match) return `rgba(15, 23, 42, ${alpha})`;
  const number = Number.parseInt(match[1], 16);
  return `rgba(${number >> 16}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
}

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

function getMokulturLogos(): { mokultur: string; ngobrolin: string; footer: string } {
  if (!cachedMokulturLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/logo-mokultur.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/logo-mokultur.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/logo-mokultur.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedMokulturLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedMokulturLogoDataUri = "";
    }
  }
  if (!cachedNgobrolinLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/logo-ngobrolin.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/logo-ngobrolin.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/logo-ngobrolin.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedNgobrolinLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedNgobrolinLogoDataUri = "";
    }
  }
  if (!cachedFooterLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/footer-mokultur.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/footer-mokultur.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/footer-mokultur.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedFooterLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedFooterLogoDataUri = "";
    }
  }
  return {
    mokultur: cachedMokulturLogoDataUri || "",
    ngobrolin: cachedNgobrolinLogoDataUri || "",
    footer: cachedFooterLogoDataUri || "",
  };
}

export interface RenderVideoResult {
  renderId: string;
  outputId: string;
  storageKey: string;
  url: string;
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
    .select({ title: schema.contents.title })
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

  const rawConfig = (output.config || {}) as Record<string, any>;
  const config = isReelsCard(output.templateId) || isReelsCard(rawConfig.layoutStyle) ? resolveReelsCard(rawConfig)
    : isMusicLyrics(output.templateId) || isMusicLyrics(rawConfig.layoutStyle) ? resolveMusicLyrics(rawConfig)
    : isHighlight(output.templateId) || isHighlight(rawConfig.layoutStyle) ? resolveHighlight(rawConfig) : rawConfig;
  const builtInDefaults = getBuiltInTemplateDefaults(config.layoutStyle || output.templateId);
  const { crf: exportCrf, preset: exportPreset } = resolveVideoExportQuality(config, process.env);
  const layoutStyle = config.layoutStyle || "headline-top";
  const headline = config.headline || output.name || "Mokultur Reel";
  const category = config.category || "BERITA KULTUR";
  const categoryBg = config.categoryBg || (layoutStyle === "mokultur-white" ? "#F1FF32" : "#E53E3E");
  const categoryColor = config.categoryColor || (layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF");
  const headlineBg = config.headlineBg || "transparent";
  const headlineColor = config.headlineColor || (layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF");
  const headlineSize = config.headlineSize ?? builtInDefaults.headlineSize ?? (layoutStyle === "mokultur-white" ? 64 : 48);
  const headlineLineHeight = config.headlineLineHeight !== undefined ? Number(config.headlineLineHeight) : Number(builtInDefaults.headlineLineHeight ?? (layoutStyle === "mokultur-white" ? 1.14 : 1.15));
  const headlineLetterSpacing = config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : Number(builtInDefaults.headlineLetterSpacing ?? -0.8);
  const subtitle = config.subtitle || "";
  const subtitleColor = config.subtitleColor || (layoutStyle === "mokultur-white" ? "#475569" : "#E2E8F0");
  const source = config.source || "@mokultur";
  const watermark = config.watermark || "MOKULTUR";
  const mediaFit = config.mediaFit || builtInDefaults.mediaFit || (layoutStyle === "mokultur-white" ? "contain" : "blur-backdrop");
  const mediaScale = config.mediaScale !== undefined ? config.mediaScale : Number(builtInDefaults.mediaScale ?? 1.0);
  const mediaOffsetY = config.mediaOffsetY !== undefined ? config.mediaOffsetY : 0;
  const blurIntensity = config.blurIntensity !== undefined ? config.blurIntensity : 25;
  const logoScale = config.logoScale !== undefined ? config.logoScale : 0.8;
  const badgeScale = config.badgeScale !== undefined ? config.badgeScale : 1.0;
  const watermarkScale = config.watermarkScale !== undefined ? config.watermarkScale : 1.0;

  // Universal Customization Fields
  const logoType = config.logoType || (layoutStyle === "mokultur-white" ? "dual" : "mokultur");
  const customLogoUrl = config.customLogoUrl || "";
  const logoPosition = config.logoPosition || (layoutStyle === "mokultur-white" ? "center" : "right");
  const taglineCopy = config.taglineCopy !== undefined ? config.taglineCopy : "";
  const showSubtitle = config.showSubtitle !== undefined ? config.showSubtitle : (layoutStyle !== "mokultur-white");
  const footerType = config.footerType || (layoutStyle === "mokultur-white" ? "official-socials" : "text");
  const customFooterUrl = config.customFooterUrl || "";
  const cardBg = config.cardBg || builtInDefaults.cardBg || "#0F172A";
  const cardOffsetY = Math.max(-240, Math.min(240, Number(config.cardOffsetY ?? builtInDefaults.cardOffsetY ?? 0)));

  const targetW = Math.min(Math.round(1008 * mediaScale), 1050);
  const targetH = Math.min(Math.round(570 * mediaScale), 650);
  // 360px = 120px * 3 (matching CanvaEditor 360x640 preview at 1080x1920)
  const videoTop = 360 + Math.round(mediaOffsetY || 0);

  const width = isPopCultureReel(layoutStyle) ? 1080 : config.width || 1080;
  const height = isPopCultureReel(layoutStyle) ? 1920 : config.height || 1920;

  const storage = getStorageProvider();
  const tmpDir = path.join(os.tmpdir(), `render-${Date.now()}-v${version}`);
  await fs.mkdir(tmpDir, { recursive: true });

  const tmpOverlayPng = path.join(tmpDir, "overlay.png");
  const tmpCardPng = path.join(tmpDir, "card.png");
  const tmpOut = path.join(tmpDir, "final.mp4");
  let tmpMediaInput: string | null = null;
  let isVideoMedia = false;
  let mediaDuration = 5;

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
      targetAsset = contentAssets.find((a) => a.type === "video") || contentAssets[0] || null;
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
        const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "json", tmpMediaInput!], { timeoutMs: 30_000 }));
        const duration = Number(probe.streams?.[0]?.duration || probe.format?.duration);
        if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi media tidak dapat dibaca.");
        mediaDuration = Math.min(duration, 180);
      } else mediaDuration = config.mediaDuration;
      const issue = validateReelsCard(config, mediaDuration);
      if (issue) throw new Error(issue);
    }
    if (isMusicLyrics(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      mediaDuration = await musicLyricsDuration(tmpMediaInput, isVideoMedia, config);
      const issue = validateMusicLyrics(config, { duration: mediaDuration, forRender: true });
      if (issue) throw new Error(issue);
    }
    if (isHighlight(layoutStyle)) {
      if (!tmpMediaInput || targetAsset?.role === "render") throw new Error("Pilih media utama sebelum render.");
      mediaDuration = await highlightDuration(tmpMediaInput, isVideoMedia, config);
      const issue = validateHighlight(config, mediaDuration);
      if (issue) throw new Error(issue);
    }

    // Resolve custom logo and footer as base64 data URIs if provided
    // Reels Card and Highlight embed their own branding images in their capture.
    const ownBranding = isReelsCard(layoutStyle) || isHighlight(layoutStyle);
    const customLogoDataUri = customLogoUrl && !ownBranding ? await resolveImageAsDataUri(customLogoUrl, storage) : "";
    const customFooterDataUri = customFooterUrl && !ownBranding ? await resolveImageAsDataUri(customFooterUrl, storage) : "";

    // 4. Generate Pixel-Perfect Transparent Overlay PNG using Playwright
    const ownedAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
    const insetAsset = isPopCultureReel(layoutStyle) ? resolveEditorialAsset(config.secondaryImage as string, ownedAssets) : undefined;
    const secondaryImageUrl = insetAsset ? renderAssetUrl(insetAsset.storageKey) : undefined;
    if (isPopCultureReel(layoutStyle) && !tmpMediaInput) throw new Error("Pilih media utama sebelum render.");
    if (isReelsCard(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        await captureReelsCard(lease.browser, config, storage, tmpOverlayPng, tmpCardPng);
      } finally {
        await lease.release();
      }
    } else if (isMusicLyrics(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        await captureMusicLyrics(lease.browser, config, tmpOverlayPng);
      } finally {
        await lease.release();
      }
    } else if (isHighlight(layoutStyle)) {
      const lease = await acquireRenderBrowser();
      try {
        await captureHighlight(lease.browser, config, storage, tmpOverlayPng);
      } finally {
        await lease.release();
      }
    } else {
    const overlayHtml = isPopCultureReel(layoutStyle) ? renderEditorialHtml({
      design: layoutStyle, headline, category, summary: subtitle, source, secondaryImageUrl,
      logoUrl: getMokulturLogos().mokultur, overlay: true,
      secondaryCropX: config.secondaryCropX as number, secondaryCropY: config.secondaryCropY as number,
      style: { ...config, ...(config.editorialStyle || {}) },
    }) : generateNewsOverlayHtml({
      width,
      height,
      category,
      categoryBg,
      categoryColor,
      headline,
      headlineBg,
      headlineColor,
      headlineSize,
      headlineLineHeight,
      headlineLetterSpacing,
      subtitle,
      subtitleColor,
      source,
      watermark,
      watermarkScale,
      layoutStyle,
      logoType,
      customLogoDataUri,
      logoScale,
      logoPosition,
      taglineCopy,
      showSubtitle,
      footerType,
      customFooterDataUri,
      cardBg,
      cardOffsetY,
      badgeScale,
      videoTop,
      videoWidth: targetW,
      videoHeight: targetH,
    });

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
        args = reelsCardFfmpegArgs(tmpMediaInput!, isVideoMedia, tmpOverlayPng, tmpCardPng, tmpOut, config, mediaDuration, exportCrf, exportPreset);
      } else if (isMusicLyrics(layoutStyle)) {
        args = await prepareMusicLyricsRender({ input: tmpMediaInput!, isVideo: isVideoMedia, overlay: tmpOverlayPng, output: tmpOut, tmpDir, config, duration: mediaDuration, crf: exportCrf, preset: exportPreset });
      } else if (isHighlight(layoutStyle)) {
        args = highlightFfmpegArgs(tmpMediaInput!, isVideoMedia, tmpOverlayPng, tmpOut, config, mediaDuration, exportCrf, exportPreset);
      } else if (tmpMediaInput) {
        if (isVideoMedia) {
          // Input 0: Video
          args.push("-i", tmpMediaInput);
          // Input 1: Transparent Overlay
          args.push("-i", tmpOverlayPng);

          let filterComplex = "";
          if (isPopCultureReel(layoutStyle)) {
            filterComplex = editorialVideoFilter(layoutStyle, Boolean(insetAsset), config.cropX as number, config.cropY as number);
          } else if (layoutStyle === "mokultur-white") {
            // White canvas + crop-to-fill video. Rounded corners applied via CSS box-shadow mask in Playwright overlay.
            filterComplex = [
              `color=c=0xFFFFFF:s=${width}x${height}:r=30[whitebg]`,
              `[0:v]scale=w=${targetW}:h=${targetH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetW}:${targetH}[scaled]`,
              `[whitebg][scaled]overlay=(W-w)/2:${videoTop}[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          } else if (mediaFit === "blur-backdrop") {
            const blurRadius = Math.max(5, Math.min(blurIntensity, 40));
            filterComplex = [
              `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},boxblur=${blurRadius}:5[bg]`,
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
          } else if (layoutStyle === "mokultur-white") {
            filterComplex = [
              `color=c=0xFFFFFF:s=${width}x${height}:r=30:d=${mediaDuration}[whitebg]`,
              `[0:v]scale=w=${targetW}:h=${targetH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetW}:${targetH}[scaled]`,
              `[whitebg][scaled]overlay=(W-w)/2:${videoTop}[comp]`,
              `[comp][1:v]overlay=0:0[out]`,
            ].join(";");
          } else if (mediaFit === "blur-backdrop") {
            filterComplex = [
              `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},boxblur=${Math.max(5, Math.min(blurIntensity, 40))}:5[bg]`,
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
      if (!isMusicLyrics(layoutStyle)) args = await applySubtitles(args, rawConfig, { tmpDir, width, height, contentId: output.contentId, assetId: targetAsset?.id });
      await runRenderProcess("ffmpeg", isReelsCard(layoutStyle) || isMusicLyrics(layoutStyle) || isHighlight(layoutStyle) ? args : applyFfmpegResourceLimits(args));
    }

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
      .then((deps) => createRenderCover({ output, renderId, version, videoPath: tmpOut, durationSeconds: mediaDuration, tmpDir, filenameBase: safeTitle }, deps))
      .catch((coverError) => console.warn(`[render] Cover for ${outputId} skipped:`, coverError?.message || coverError));

    // Update render status
    await db
      .update(schema.renders)
      .set({
        status: "completed",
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
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function generateNewsOverlayHtml(opts: {
  width: number;
  height: number;
  category: string;
  categoryBg: string;
  categoryColor: string;
  headline: string;
  headlineBg: string;
  headlineColor: string;
  headlineSize: number;
  headlineLineHeight?: number;
  headlineLetterSpacing?: number;
  subtitle: string;
  subtitleColor: string;
  source: string;
  watermark: string;
  layoutStyle: string;
  logoType?: "dual" | "mokultur" | "ngobrolin" | "custom" | "none";
  customLogoDataUri?: string;
  logoScale?: number;
  logoPosition?: "center" | "left" | "right";
  taglineCopy?: string;
  showSubtitle?: boolean;
  footerType?: "official-socials" | "logo-single" | "text" | "custom" | "none";
  customFooterDataUri?: string;
  cardBg?: string;
  cardOffsetY?: number;
  badgeScale?: number;
  watermarkScale?: number;
  videoTop?: number;
  videoWidth?: number;
  videoHeight?: number;
}): string {
  const {
    width,
    height,
    category,
    categoryBg,
    categoryColor,
    headline,
    headlineBg,
    headlineColor,
    headlineSize,
    headlineLineHeight = 1.14,
    headlineLetterSpacing = -0.8,
    subtitle,
    subtitleColor,
    source,
    watermark,
    layoutStyle,
    logoType = (layoutStyle === "mokultur-white" ? "dual" : "mokultur"),
    customLogoDataUri = "",
    logoScale = 0.8,
    logoPosition = (layoutStyle === "mokultur-white" ? "center" : "right"),
    taglineCopy = "",
    showSubtitle = (layoutStyle !== "mokultur-white"),
    footerType = (layoutStyle === "mokultur-white" ? "official-socials" : "text"),
    customFooterDataUri = "",
    cardBg = "#0F172A",
    cardOffsetY = 0,
    badgeScale = 1.0,
    watermarkScale = 1.0,
    videoTop = 360,
    videoWidth = 1008,
    videoHeight = 570,
  } = opts;

  const { mokultur: logoMokulturData, ngobrolin: logoNgobrolinData, footer: footerLogoData } = getMokulturLogos();

  // Helper 1: Dynamic Markdown Bold Parser
  const parsedHeadline = escapeHtml(headline).replace(
    /\*\*([^*]+)\*\*/g,
    `<strong style="font-weight: 700; color: ${headlineColor || (layoutStyle === 'mokultur-white' ? '#000000' : '#FFFFFF')};">$1</strong>`
  );

  // Helper 2: Category Badges Resolver (Multi-pill)
  const rawCategories = (category || "BERITA KULTUR").split(/[,/]/);
  const bScale = Number(badgeScale) || 1.0;
  const badgeFontSize = Math.round(26 * bScale);
  const badgePadY = Math.max(3, Math.round(7 * bScale));
  const badgePadX = Math.max(12, Math.round(24 * bScale));
  const categoryBadgesHtml = rawCategories
    .map((c) => c.trim())
    .filter(Boolean)
    .map(
      (c) =>
        `<span style="background: ${categoryBg || "#F1FF32"}; color: ${
          categoryColor || "#000000"
        }; font-weight: 700; font-style: normal; text-transform: none; font-size: ${badgeFontSize}px; padding: ${badgePadY}px ${badgePadX}px; border-radius: 9999px; display: inline-block; line-height: 1.2;">${escapeHtml(
          c
        )}</span>`
    )
    .join(" ");

  // Helper 3: Logo Resolver
  const resolveLogoHtml = (pos: "center" | "left" | "right" = "center", extraCss: string = "") => {
    if (logoType === "none") return "";
    const logoH = Math.round(48 * (logoScale || 0.8));
    const justify = pos === "center" ? "center" : pos === "left" ? "flex-start" : "flex-end";
    if (logoType === "dual") {
      return `
        <div style="display: flex; justify-content: ${justify}; align-items: center; gap: 16px; ${extraCss}">
          <img src="${logoMokulturData}" style="height: ${logoH}px; object-fit: contain;" />
          <img src="${logoNgobrolinData}" style="height: ${logoH}px; object-fit: contain;" />
        </div>
      `;
    }
    let src = logoMokulturData;
    if (logoType === "ngobrolin") src = logoNgobrolinData;
    else if (logoType === "custom" && customLogoDataUri) src = customLogoDataUri;
    return `
      <div style="display: flex; justify-content: ${justify}; align-items: center; ${extraCss}">
        <img src="${src}" style="height: ${logoH}px; object-fit: contain;" />
      </div>
    `;
  };

  // Helper 4: Footer Resolver
  const resolveFooterHtml = (extraCss: string = "") => {
    if (footerType === "none") return "";
    const wmH = Math.round(28 * (watermarkScale || 1.0));
    const isDarkLayout = layoutStyle !== "mokultur-white";
    const invertFilter = (isDarkLayout && footerType === "official-socials") ? "filter: brightness(0) invert(1); opacity: 0.92;" : "";
    if (footerType === "official-socials") {
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${footerLogoData || logoMokulturData}" style="height: ${wmH}px; object-fit: contain; ${invertFilter}" />
        </div>
      `;
    }
    if (footerType === "logo-single") {
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${logoMokulturData}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    if (footerType === "custom") {
      const src = customFooterDataUri || footerLogoData || logoMokulturData;
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${src}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    // Text watermark
    return `
      <div style="display: flex; justify-content: center; align-items: center; font-family: 'JetBrains Mono', 'Inter', monospace; font-weight: 900; font-size: ${Math.round(20 * (watermarkScale || 1.0))}px; letter-spacing: 2px; color: ${isDarkLayout ? '#CBD5E1' : '#64748B'}; text-transform: uppercase; ${extraCss}">
        ${escapeHtml(watermark || "@mokultur")}
      </div>
    `;
  };

  let bodyContent = "";

  if (layoutStyle === "mokultur-white") {
    const vW = videoWidth || 1008;
    const vH = videoHeight || 570;
    const vTop = videoTop !== undefined ? videoTop : 360;
    const vLeft = Math.round((width - vW) / 2);
    const cornerRadius = 44;
    const belowVideoTop = vTop + vH + 24;

    bodyContent = `
      <!-- Top Logo (Centered / Scaled) -->
      <div style="position: absolute; top: 70px; left: 0; right: 0;">
        ${resolveLogoHtml(logoPosition || "center")}
      </div>

      <!-- Video Container Frame (Rounded Corners & Subtle Border matching Canva Editor) -->
      <svg style="position: absolute; left: ${vLeft}px; top: ${vTop}px; width: ${vW}px; height: ${vH}px; pointer-events: none;" viewBox="0 0 ${vW} ${vH}">
        <defs>
          <mask id="video-corner-cut">
            <rect width="${vW}" height="${vH}" fill="white" />
            <rect width="${vW}" height="${vH}" rx="${cornerRadius}" fill="black" />
          </mask>
        </defs>
        <!-- Mask out the 4 sharp corners of the rectangular video with canvas white -->
        <rect width="${vW}" height="${vH}" fill="#FFFFFF" mask="url(#video-corner-cut)" />
        <!-- Clean rounded border matching Canva Editor (border border-black/5) -->
        <rect x="1.5" y="1.5" width="${vW - 3}" height="${vH - 3}" rx="${cornerRadius}" fill="none" stroke="rgba(0,0,0,0.12)" stroke-width="3" />
      </svg>

      <!-- Below Video Section: Badges, Headline, AI Source (Rapat & Rapi) -->
      <div style="position: absolute; top: ${belowVideoTop}px; left: 50px; right: 50px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px;">
        <!-- Category Badges (Pill Standar, Bersih Tanpa Shadow) -->
        <div style="display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;">
          ${categoryBadgesHtml}
        </div>

        <!-- Headline: Inter Font Besar Proporsional dengan Line-height Rapat -->
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${
          headlineSize ? Math.round(headlineSize * 1.0) : 64
        }px; font-weight: 400; color: ${headlineColor || '#000000'}; line-height: ${headlineLineHeight || 1.14}; text-align: center; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px; max-width: 980px;">
          ${parsedHeadline}
        </h1>

        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0; font-size: 24px; font-weight: 500; color: ${subtitleColor || '#475569'}; line-height: 1.35; max-width: 960px;">${escapeHtml(subtitle)}</p>`
            : ""
        }

        <!-- Source Attribution / Copyright (Based on AI) -->
        <div style="font-family: 'Inter', sans-serif; font-size: 16px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: 0.8px; text-align: center; max-width: 940px; margin-top: 2px;">
          ${escapeHtml(source)}
        </div>
      </div>

      <!-- Footer Branding Image / Watermark -->
      <div style="position: absolute; bottom: 50px; left: 0; right: 0;">
        ${resolveFooterHtml()}
      </div>
    `;
  } else if (layoutStyle === "breaking-bottom") {
    bodyContent = `
      <!-- Top Logo / Watermark -->
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 16px;") || (watermark ? `<div style="background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 10px 20px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
      </div>

      <!-- Bottom Breaking News Bar -->
      <div style="position: absolute; bottom: 80px; left: 40px; right: 40px; display: flex; flex-direction: column;">
        <div style="align-self: flex-start; margin-bottom: -1px; z-index: 2;">
          ${categoryBadgesHtml}
        </div>
        <div style="background: rgba(11, 13, 17, 0.94); backdrop-filter: blur(16px); border: 2px solid ${categoryBg}; border-radius: 0 16px 0 0; padding: 26px 30px; box-shadow: 0 -8px 30px rgba(0,0,0,0.7);">
          <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 800; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.18}; text-transform: uppercase; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
            ${parsedHeadline}
          </h1>
          ${
            showSubtitle && subtitle
              ? `<p style="margin: 14px 0 0 0; font-size: 22px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4;">${escapeHtml(subtitle)}</p>`
              : ""
          }
        </div>
        <div style="background: #1E293B; border-radius: 0 0 16px 16px; padding: 14px 26px; display: flex; justify-content: space-between; align-items: center; font-size: 20px; font-family: 'JetBrains Mono', monospace; color: #CBD5E1;">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #EF4444; display: flex; align-items: center; gap: 8px;">
            <span style="width: 10px; height: 10px; border-radius: 50%; background: #EF4444; display: inline-block;"></span>
            <span>${escapeHtml(taglineCopy || "LIVE UPDATE")}</span>
          </span>
        </div>
      </div>
    `;
  } else if (layoutStyle === "split") {
    bodyContent = `
      <div style="position: absolute; top: 60px; left: 40px; right: 40px; display: flex; justify-content: space-between; align-items: center;">
        <div>
          ${categoryBadgesHtml}
        </div>
        <div>
          ${resolveLogoHtml(logoPosition || "right") || (watermark ? `<div style="color: #94A3B8; font-weight: 900; font-size: 22px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
        </div>
      </div>

      <div style="position: absolute; bottom: ${(footerType !== 'none' && footerType !== 'text' ? 115 : 80) - cardOffsetY}px; left: 40px; right: 40px; background: ${hexToRgba(cardBg, 0.95)}; backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.12); border-radius: 24px; padding: 36px 32px; box-shadow: 0 12px 40px rgba(0,0,0,0.8);">
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 800; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.18}; text-transform: uppercase; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
          ${parsedHeadline}
        </h1>
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 20px 0 0 0; font-size: 24px; font-weight: 400; color: ${subtitleColor}; line-height: 1.5;">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="margin-top: 24px; padding-top: 18px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; font-family: 'JetBrains Mono', monospace; font-size: 19px; color: #94A3B8;">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || "MOKULTUR PERSPEKTIF")}</span>
        </div>
      </div>
      ${footerType !== 'none' && footerType !== 'text' ? `<div style="position: absolute; bottom: 35px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  } else if (layoutStyle === "cinematic") {
    bodyContent = `
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px;") || (watermark ? `<div style="background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
      </div>

      <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 600px; background: linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.65) 60%, transparent 100%); pointer-events: none;"></div>

      <div style="position: absolute; bottom: ${footerType !== 'none' ? '120px' : '70px'}; left: 50px; right: 50px; display: flex; flex-direction: column; gap: 14px;">
        <div style="align-self: flex-start;">
          ${categoryBadgesHtml}
        </div>
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 900; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.15}; text-transform: uppercase; text-shadow: 0 4px 20px rgba(0,0,0,0.9); letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
          ${parsedHeadline}
        </h1>
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0; font-size: 23px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4; text-shadow: 0 2px 10px rgba(0,0,0,0.9);">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="margin-top: 4px; font-size: 19px; font-family: 'JetBrains Mono', monospace; color: #CBD5E1; text-shadow: 0 2px 8px rgba(0,0,0,0.9);">
          ${escapeHtml(source)}
        </div>
      </div>
      ${footerType !== 'none' ? `<div style="position: absolute; bottom: 42px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  } else {
    // Default: headline-top (Classic News Reel)
    const hlBgStyle = headlineBg && headlineBg !== "transparent"
      ? `background: ${headlineBg}; padding: 12px 20px; border-radius: 12px; display: inline-block;`
      : "";

    bodyContent = `
      <!-- Top Section -->
      <div style="position: absolute; top: 70px; left: 45px; right: 45px; display: flex; flex-direction: column; gap: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            ${categoryBadgesHtml}
          </div>
          <div>
            ${resolveLogoHtml(logoPosition || "right") || (watermark ? `<div style="color: #94A3B8; font-weight: 900; font-size: 22px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
          </div>
        </div>

        <div style="${hlBgStyle}">
          <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 900; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.15}; text-transform: uppercase; text-shadow: 0 4px 18px rgba(0,0,0,0.85); letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
            ${parsedHeadline}
          </h1>
        </div>
      </div>

      <!-- Bottom Section -->
      <div style="position: absolute; bottom: ${footerType !== 'none' && footerType !== 'text' ? '100px' : '80px'}; left: 45px; right: 45px; background: rgba(11, 13, 17, 0.88); backdrop-filter: blur(16px); border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; padding: 22px 26px; box-shadow: 0 10px 30px rgba(0,0,0,0.7);">
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0 0 14px 0; font-size: 23px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4;">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="display: flex; justify-content: space-between; align-items: center; font-family: 'JetBrains Mono', monospace; font-size: 19px; color: #94A3B8; border-top: ${showSubtitle && subtitle ? '1px solid rgba(255,255,255,0.1)' : 'none'}; padding-top: ${showSubtitle && subtitle ? '12px' : '0'};">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || "MOKULTUR NEWS")}</span>
        </div>
      </div>
      ${footerType !== 'none' && footerType !== 'text' ? `<div style="position: absolute; bottom: 35px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Nunito+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${width}px;
      height: ${height}px;
      background: transparent !important;
      overflow: hidden;
      font-family: 'Nunito Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }
  </style>
</head>
<body>
  ${bodyContent}
</body>
</html>
  `;
}

function escapeHtml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
