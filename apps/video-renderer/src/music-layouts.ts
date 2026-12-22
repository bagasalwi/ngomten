import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser, Page } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LYRICS_CJK_FALLBACK, LOOPED_INPUTS, assFilter, lyricsFont, measureFromTable, musicLayoutAssDocument, musicLayoutInputs, musicLayoutKind, musicLayoutLayers, musicLayoutMaskHtml,
  musicLayoutMeasureRequests, musicLayoutMediaBox, musicLayoutOverflow, musicLayoutOverlayFonts, musicLayoutVideoFilter, renderMusicLayoutHtml, resolveMusicLayout, validateMusicLayout,
  videoCutInputArgs, vinylLabelBox, type BrandRenderAssets, type MusicLayoutAssets, type MusicLayoutConfig, type MusicLayoutInput, type MusicTextMeasure, type VideoTrimRange,
} from "@ngomten/template-engine";
import { getLibassFontsDir } from "./libass-fonts";

/** The WOFF2 lyric fonts the editor preview loads (built from the libass TTFs). */
export const LYRICS_WOFF2_DIR = fileURLToPath(new URL("../../web/static/fonts/lyrics", import.meta.url));

/** "<stem>-Regular|Bold" → data URI for the given families (Inter comes with the brand assets). */
export async function lyricFontDataUris(families: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const family of new Set(families)) {
    const stem = lyricsFont(family).stem;
    if (!stem || lyricsFont(family).family !== family) continue;
    for (const weight of ["Regular", "Bold"]) {
      out[`${stem}-${weight}`] = `data:font/woff2;base64,${(await fs.readFile(path.join(LYRICS_WOFF2_DIR, `${stem}-${weight}.woff2`))).toString("base64")}`;
    }
  }
  return out;
}

async function settle(page: Page, families: string[]) {
  await page.evaluate(async (names: string[]) => {
    await Promise.all([400, 700].flatMap((weight) => [document.fonts.load(`${weight} 64px Inter`), ...names.map((name) => document.fonts.load(`${weight} 64px '${name}'`, "夜A"))]));
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((img) => img.decode()));
    if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
  }, families);
}

export interface MusicLayoutCapture {
  /** Input files after the clip, in ffmpeg order: under, over, then musicLayoutInputs(). */
  files: { under: string; over: string } & Partial<Record<MusicLayoutInput, string>>;
  /** Widths measured in Chromium for the custom lyric blocks (Big Lyrics, Lyric Meaning). */
  measure: MusicTextMeasure;
}

/**
 * Transparent layers of the overlay (the same HTML as the preview iframes), the clip masks, and
 * the lyric widths, captured in Chromium. `assets` is the output's workspace brand with its images
 * as data URIs (resolveBrandRenderAssets).
 */
export async function captureMusicLayout(browser: Browser, config: MusicLayoutConfig, dir: string, brand: BrandRenderAssets, duration: number): Promise<MusicLayoutCapture> {
  const c = resolveMusicLayout(config);
  const issue = validateMusicLayout(c, { duration, forRender: true });
  if (issue) throw new Error(issue);
  const overlayFonts = musicLayoutOverlayFonts(c);
  const assets: MusicLayoutAssets = { ...brand, lyricFonts: await lyricFontDataUris(overlayFonts) };
  const files: MusicLayoutCapture["files"] = { under: path.join(dir, "layer-under.png"), over: path.join(dir, "layer-over.png") };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    // Everything the documents need is embedded; block anything else (uploaded SVGs).
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(renderMusicLayoutHtml(c, "all", assets, { duration }));
    await settle(page, overlayFonts);
    const overflow = await page.evaluate(`(${musicLayoutOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    const show = (part: string) => page.evaluate((name: string) => {
      for (const layer of Array.from(document.querySelectorAll<HTMLElement>("[data-part]"))) layer.style.visibility = layer.dataset.part === name ? "visible" : "hidden";
    }, part);
    for (const layer of musicLayoutLayers(c)) {
      await show(layer);
      if (layer === "under" || layer === "over") await page.screenshot({ path: files[layer], omitBackground: true });
      else if (layer === "credits") await page.screenshot({ path: (files.credits = path.join(dir, "layer-credits.png")), omitBackground: true });
      else if (layer === "record") await page.locator("#ml-record").screenshot({ path: (files.record = path.join(dir, "layer-record.png")), omitBackground: true });
      else if (layer === "knob") await page.locator("#ml-knob").screenshot({ path: (files.knob = path.join(dir, "layer-knob.png")), omitBackground: true });
    }
    // Clip masks: rounded corners, or Vinyl's round label.
    const inputs = musicLayoutInputs(c);
    const mask = async (file: string, width: number, height: number, radius: number | "50%") => {
      await page.setViewportSize({ width, height });
      await page.setContent(musicLayoutMaskHtml(width, height, radius));
      await page.screenshot({ path: file });
      return file;
    };
    if (inputs.includes("mask")) { const box = musicLayoutMediaBox(c); files.mask = await mask(path.join(dir, "mask.png"), box.width, box.height, c.boxRadius); }
    if (inputs.includes("labelMask")) { const box = vinylLabelBox(c); files.labelMask = await mask(path.join(dir, "label-mask.png"), box.width, box.height, "50%"); }
    // Widths of the lyric rows, in the same fonts (Big Lyrics, Lyric Meaning).
    const requests = musicLayoutMeasureRequests(c, duration);
    let measure: MusicTextMeasure = measureFromTable([]);
    if (requests.length) {
      const family = lyricsFont(c.lyricsFontFamily).family;
      const families = [family, ...(lyricsFont(family).japanese ? [] : [LYRICS_CJK_FALLBACK])];
      const faces = await lyricFontDataUris(families);
      const css = `@font-face{font-family:Inter;src:url('${brand.font}') format('woff2');font-weight:100 900}` + families.map((name) => {
        const stem = lyricsFont(name).stem;
        return stem ? ([["Regular", 400], ["Bold", 700]] as const).map(([file, weight]) => `@font-face{font-family:'${name}';src:url('${faces[`${stem}-${file}`]}') format('woff2');font-weight:${weight}}`).join("") : "";
      }).join("");
      await page.setViewportSize({ width: 1080, height: 1920 });
      await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body></body></html>`);
      await settle(page, families);
      const widths: number[] = await page.evaluate((items: Array<[string, string]>) => {
        const context = document.createElement("canvas").getContext("2d")!;
        return items.map(([text, font]) => { context.font = font; return context.measureText(text).width; });
      }, requests);
      measure = measureFromTable(requests.map(([text, font], index) => [text, font, widths[index]]));
    }
    return { files, measure };
  } finally {
    await page.close();
  }
}

/** Writes the layout's ASS (lyrics and, for Now Playing, the elapsed time) and returns the libass filter. */
export async function writeMusicLayoutAss(config: MusicLayoutConfig, duration: number, assPath: string, measure?: MusicTextMeasure): Promise<string | undefined> {
  const document = musicLayoutAssDocument(config, duration, measure);
  if (!document) return undefined;
  await fs.writeFile(assPath, document, "utf8");
  return assFilter(assPath, await getLibassFontsDir());
}

/** `cut`: Potong video; `config` then has its times in the reel's own seconds (cutConfig). */
export function musicLayoutFfmpegArgs(input: string, isVideo: boolean, files: MusicLayoutCapture["files"], output: string, config: MusicLayoutConfig, duration: number, crf: number, preset: string, lyricsFilter?: string, cut?: VideoTrimRange | null): string[] {
  const c = resolveMusicLayout(config);
  const extras = musicLayoutInputs(c);
  const args = ["-y", ...(isVideo ? videoCutInputArgs(cut) : ["-loop", "1", "-framerate", "30"]), "-i", input, "-i", files.under, "-i", files.over];
  for (const name of extras) {
    const file = files[name];
    if (!file) throw new Error(`Lapisan ${name} untuk layout ${musicLayoutKind(c)} belum dibuat.`);
    args.push(...(LOOPED_INPUTS.includes(name) ? ["-loop", "1", "-framerate", "30", "-t", String(duration)] : []), "-i", file);
  }
  const audio = 3 + extras.length;
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", musicLayoutVideoFilter(c, duration, lyricsFilter), "-map", "[out]", "-map", isVideo ? "0:a?" : `${audio}:a`,
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}

/** Lyrics ASS + ffmpeg arguments for one render (the layers must already be captured). */
export async function prepareMusicLayoutRender(opts: { input: string; isVideo: boolean; capture: MusicLayoutCapture; output: string; tmpDir: string; config: MusicLayoutConfig; duration: number; crf: number; preset: string; cut?: VideoTrimRange | null }): Promise<string[]> {
  const lyricsFilter = await writeMusicLayoutAss(opts.config, opts.duration, path.join(opts.tmpDir, "lyrics.ass"), opts.capture.measure);
  return musicLayoutFfmpegArgs(opts.input, opts.isVideo, opts.capture.files, opts.output, opts.config, opts.duration, opts.crf, opts.preset, lyricsFilter, opts.cut);
}
