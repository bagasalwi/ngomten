import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";
import {
  assFilter, buildAssDocument, effectiveLyricLines, musicLyricsAssOptions, musicLyricsAssStyle, musicLyricsOverflow,
  musicLyricsVideoFilter, renderMusicLyricsHtml, validateMusicLyrics, type MusicLyricsAssets, type MusicLyricsConfig,
} from "@mokusocial/template-engine";
import { getLibassFontsDir } from "./libass-fonts";
import { runRenderProcess } from "./process";

/** Clip length: the probed video stream (≤ 180 s), or the configured photo duration. */
export async function musicLyricsDuration(input: string, isVideo: boolean, config: MusicLyricsConfig): Promise<number> {
  if (!isVideo) return config.mediaDuration;
  const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "json", input], { timeoutMs: 30_000 }));
  const duration = Number(probe.streams?.[0]?.duration || probe.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi media tidak dapat dibaca.");
  return Math.min(duration, 180);
}

/** Transparent PNG with the logo and song card, captured from the same HTML as the live preview. */
export async function captureMusicLyrics(browser: Browser, config: MusicLyricsConfig, overlayPath: string): Promise<void> {
  const issue = validateMusicLyrics(config, { forRender: true });
  if (issue) throw new Error(issue);
  const staticRoot = path.resolve(import.meta.dir, "../../web/static");
  const data = async (file: string, mime: string) => `data:${mime};base64,${(await fs.readFile(path.join(staticRoot, file))).toString("base64")}`;
  const assets: MusicLyricsAssets = {
    mokultur: await data("logos/logo-mokultur.png", "image/png"),
    ngobrolin: await data("logos/logo-ngobrolin.png", "image/png"),
    footer: await data("logos/footer-mokultur.png", "image/png"),
    font: await data("fonts/InterVariable.woff2", "font/woff2"),
  };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    await page.route("**/*", route => route.request().url().startsWith("data:") ? route.continue() : route.abort());
    await page.setContent(renderMusicLyricsHtml(config, assets));
    await page.evaluate(async () => {
      await document.fonts.load("400 64px Inter");
      await document.fonts.load("700 64px Inter");
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.decode()));
      if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
    });
    const overflow = await page.evaluate(`(${musicLyricsOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    await page.screenshot({ path: overlayPath, omitBackground: true });
  } finally {
    await page.close();
  }
}

/**
 * Writes the clip-window lyrics as an ASS file next to the output and returns the libass
 * filter, or undefined when there is nothing to burn in.
 */
export async function writeMusicLyricsAss(config: MusicLyricsConfig, duration: number, assPath: string): Promise<string | undefined> {
  const lines = effectiveLyricLines(config, duration);
  if (!config.lyricsVisible || !lines.length) return undefined;
  await fs.writeFile(assPath, buildAssDocument(lines, musicLyricsAssStyle(config), musicLyricsAssOptions(config)), "utf8");
  return assFilter(assPath, await getLibassFontsDir());
}

export function musicLyricsFfmpegArgs(input: string, isVideo: boolean, overlay: string, output: string, config: MusicLyricsConfig, duration: number, crf: number, preset: string, lyricsFilter?: string): string[] {
  const args = ["-y", ...(isVideo ? [] : ["-loop", "1", "-framerate", "30"]), "-i", input, "-i", overlay];
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", musicLyricsVideoFilter(config, duration, lyricsFilter), "-map", "[out]", "-map", isVideo ? "0:a?" : "2:a",
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}

/** Lyrics ASS + ffmpeg arguments for one render (the overlay PNG must already exist). */
export async function prepareMusicLyricsRender(opts: { input: string; isVideo: boolean; overlay: string; output: string; tmpDir: string; config: MusicLyricsConfig; duration: number; crf: number; preset: string }): Promise<string[]> {
  const lyricsFilter = await writeMusicLyricsAss(opts.config, opts.duration, path.join(opts.tmpDir, "lyrics.ass"));
  return musicLyricsFfmpegArgs(opts.input, opts.isVideo, opts.overlay, opts.output, opts.config, opts.duration, opts.crf, opts.preset, lyricsFilter);
}
