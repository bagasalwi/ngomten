import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser, Page } from "playwright";
import path from "node:path";
import {
  musicLayoutMaskHtml, reelsClips, reelsDesignFonts, reelsDesignInputs, reelsDesignKind, reelsDesignOverflow, reelsDesignVideoFilter, reelsUnitAnimations, renderReelsDesignHtml,
  reelKeptRange, resolveReelsDesign, validateReelsDesign, videoCutInputArgs, type BrandRenderAssets, type ReelsBox, type ReelsDesignAssets, type ReelsDesignConfig, type ReelsDesignPlan, type ReelsMediaInfo, type VideoTrimRange,
} from "@ngomten/template-engine";
import { lyricFontDataUris } from "./music-layouts";
import { runRenderProcess } from "./process";

/**
 * Clip length (≤ 180 s, or the photo duration) and whether it carries sound. With `config`, the
 * length is the kept part's (Potong video) and `cut` says where that part sits in the video.
 */
export async function probeReelsMedia(input: string, isVideo: boolean, photoSeconds: number, config?: Record<string, unknown>): Promise<ReelsMediaInfo & { cut?: VideoTrimRange }> {
  if (!isVideo) return { duration: photoSeconds, isVideo: false, hasAudio: false };
  const { duration, hasAudio } = await probeSourceVideo(input);
  const cut = reelKeptRange(config, duration);
  return { duration: cut.duration, cut, isVideo: true, hasAudio };
}

/** A video file's own length and whether it carries sound. */
export async function probeSourceVideo(input: string): Promise<{ duration: number; hasAudio: boolean }> {
  const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,duration:format=duration", "-of", "json", input], { timeoutMs: 30_000 }));
  const streams = (probe.streams || []) as Array<{ codec_type?: string; duration?: string }>;
  const video = streams.find((stream) => stream.codec_type === "video");
  const duration = Number(video?.duration || probe.format?.duration);
  if (!video || !Number.isFinite(duration) || duration <= 0) throw new Error("Durasi media tidak dapat dibaca.");
  return { duration, hasAudio: streams.some((stream) => stream.codec_type === "audio") };
}

async function settle(page: Page, families: string[]) {
  await page.evaluate(async (names: string[]) => {
    await Promise.all([400, 500, 700, 800].flatMap((weight) => [document.fonts.load(`${weight} 64px Inter`), ...names.map((name) => document.fonts.load(`${weight} 64px '${name}'`, "夜A“"))]));
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((img) => img.decode()));
    if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
  }, families);
}

export interface ReelsDesignCapture {
  files: { under: string; over: string; masks: Partial<Record<"a" | "b", string>>; units: string[] };
  /** Where each unit image goes (even pixels), in unit order. */
  unitBoxes: ReelsBox[];
}

/** Margin around a unit's text so overhanging glyphs (accents, descenders, italics) stay in its image. */
const unitMargin = (c: ReelsDesignConfig) => reelsDesignKind(c) === "quote" ? Math.ceil(c.quoteSize * c.textScale * 0.35) : 8;
const evenFloor = (value: number) => Math.floor(value / 2) * 2;
const evenCeil = (value: number) => Math.ceil(value / 2) * 2;

/**
 * Transparent layers of the overlay (the same HTML as the preview iframes), one image per animated
 * unit (that unit alone, cut to its box) and the clip masks, captured in Chromium. `brand` is the
 * output's workspace brand with its images as data URIs (resolveBrandRenderAssets).
 */
export async function captureReelsDesign(browser: Browser, config: ReelsDesignConfig, dir: string, brand: BrandRenderAssets, duration: number): Promise<ReelsDesignCapture> {
  const c = resolveReelsDesign(config);
  const issue = validateReelsDesign(c, { duration, forRender: true });
  if (issue) throw new Error(issue);
  const families = reelsDesignFonts(c);
  const assets: ReelsDesignAssets = { ...brand, fonts: await lyricFontDataUris(families) };
  const files: ReelsDesignCapture["files"] = { under: path.join(dir, "layer-under.png"), over: path.join(dir, "layer-over.png"), masks: {}, units: [] };
  const unitBoxes: ReelsBox[] = [];
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    // Everything the document needs is embedded; block anything else (uploaded SVGs).
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(renderReelsDesignHtml(c, "all", assets, { duration }));
    await settle(page, families);
    const overflow = await page.evaluate(`(${reelsDesignOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    const animated = reelsUnitAnimations(c, duration).map((animation) => animation.id);
    // Layers: one visible at a time; the animated units are left out of the over layer.
    const show = (part: string | null, unit: string | null) => page.evaluate(([name, only, ids]: [string | null, string | null, string[]]) => {
      for (const layer of Array.from(document.querySelectorAll<HTMLElement>("[data-part]"))) layer.style.visibility = layer.dataset.part === name ? "visible" : "hidden";
      for (const id of ids) { const el = document.getElementById(id); if (el) { el.style.visibility = id === only ? "visible" : "hidden"; el.style.opacity = "1"; } }
    }, [part, unit, animated] as [string | null, string | null, string[]]);
    await show("under", null);
    await page.screenshot({ path: files.under, omitBackground: true });
    await show("over", null);
    await page.screenshot({ path: files.over, omitBackground: true });
    const margin = unitMargin(c);
    for (let index = 0; index < animated.length; index++) {
      const id = animated[index];
      const rect = await page.evaluate((elementId: string) => {
        const rects = Array.from(document.getElementById(elementId)?.getClientRects() ?? []);
        if (!rects.length) return null;
        return { left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)), right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)) };
      }, id);
      if (!rect) throw new Error("Bagian animasi tidak ditemukan di overlay.");
      const left = Math.max(0, evenFloor(rect.left - margin)), top = Math.max(0, evenFloor(rect.top - margin));
      const right = Math.min(1080, evenCeil(rect.right + margin)), bottom = Math.min(1920, evenCeil(rect.bottom + margin));
      const box = { left, top, width: Math.max(2, right - left), height: Math.max(2, bottom - top) };
      await show(null, id);
      const file = path.join(dir, `unit-${index}.png`);
      await page.screenshot({ path: file, omitBackground: true, clip: { x: box.left, y: box.top, width: box.width, height: box.height } });
      files.units.push(file);
      unitBoxes.push(box);
    }
    // Rounded clip masks.
    for (const clip of reelsClips(c).filter((item) => item.radius > 0)) {
      await page.setViewportSize({ width: clip.box.width, height: clip.box.height });
      await page.setContent(musicLayoutMaskHtml(clip.box.width, clip.box.height, clip.radius));
      const file = path.join(dir, `mask-${clip.id}.png`);
      await page.screenshot({ path: file });
      files.masks[clip.id] = file;
    }
    return { files, unitBoxes };
  } finally {
    await page.close();
  }
}

export interface ReelsDesignSources {
  /** The main clip (A). */
  input: string;
  /** Compare's media B. */
  secondary?: string | null;
  /** Potong video: the kept part of the main clip (its length is the plan's). */
  cut?: VideoTrimRange | null;
}

export function reelsDesignFfmpegArgs(sources: ReelsDesignSources, capture: ReelsDesignCapture, output: string, config: ReelsDesignConfig, plan: ReelsDesignPlan, crf: number, preset: string): string[] {
  const c = resolveReelsDesign(config);
  const extras = reelsDesignInputs(c, capture.files.units.length);
  const d = String(Math.round(plan.duration * 1000) / 1000);
  const loop = ["-loop", "1", "-framerate", "30"];
  const args = ["-y", ...(plan.a.isVideo ? videoCutInputArgs(sources.cut) : loop), "-i", sources.input, "-i", capture.files.under, "-i", capture.files.over];
  for (const name of extras) {
    if (name === "secondary") {
      if (!sources.secondary || !plan.b) throw new Error("Pilih media B sebelum render.");
      args.push(...(plan.b.isVideo ? [] : [...loop, "-t", d]), "-i", sources.secondary);
    } else if (name.startsWith("mask-")) {
      const file = capture.files.masks[name.slice(5) as "a" | "b"];
      if (!file) throw new Error("Mask bingkai belum dibuat.");
      args.push("-i", file);
    } else {
      const file = capture.files.units[Number(name.slice(5))];
      if (!file) throw new Error("Lapisan animasi belum dibuat.");
      args.push(...loop, "-t", d, "-i", file);
    }
  }
  const { graph, audio } = reelsDesignVideoFilter(c, plan, capture.unitBoxes);
  const silent = 3 + extras.length;
  if (audio === "silent") args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", graph, "-map", "[out]", "-map", audio === "mixed" ? "[aout]" : audio === "main" ? "0:a?" : `${silent}:a`,
    "-t", d, "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
