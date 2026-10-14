import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { factTimeline, reelsClips, reelsDesignDuration, resolveReelsDesign } from "../packages/template-engine/src";
import { captureReelsDesign, probeReelsMedia, reelsDesignFfmpegArgs } from "../apps/video-renderer/src/reels-designs";
import { applySubtitles } from "../apps/video-renderer/src/subtitles";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Each reels design through the real render path at a short duration: the Chromium capture (layers,
 * one image per animated unit, masks), the design's ffmpeg graph with the renderer's resource limits
 * (and auto subtitles appended to Quote's graph). Checks the MP4 (size, frames, length, audio) and
 * pixels: the clip in its rounded frame, the quote's words appearing with the dialogue, Compare's
 * Bergantian (A then B, the waiting one darker) and Bersamaan, and the fact card changing.
 */
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
const frame = (file: string, n: number) => run(["ffmpeg", "-v", "error", "-i", file, "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
const at = (pixels: Buffer, x: number, y: number) => { const i = (Math.round(y) * 1080 + Math.round(x)) * 3; return [pixels[i], pixels[i + 1], pixels[i + 2]]; };
const magenta = ([r, g, b]: number[]) => r > 170 && g < 90 && b > 170;
const green = ([r, g, b]: number[]) => g > 150 && r < 100 && b < 100;
const count = (pixels: Buffer, box: { left: number; top: number; width: number; height: number }, match: (rgb: number[]) => boolean) => {
  let n = 0;
  for (let y = box.top; y < box.top + box.height; y += 2) for (let x = box.left; x < box.left + box.width; x += 2) if (match(at(pixels, x, y))) n++;
  return n;
};
const probe = async (file: string) => JSON.parse((await run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames:format=duration", "-of", "json", file])).toString());

test("each reels design renders an MP4 with its clips, animation and audio", async () => {
  const work = await mkdtemp(join(tmpdir(), "reels-designs-render-"));
  // Left half magenta, right half green (A); blue | yellow (B).
  const clipA = join(work, "a.mp4"), clipB = join(work, "b.mp4"), photo = join(work, "photo.png");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0x00FF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clipA]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x0000FF:s=1280x720:r=30:d=2", "-f", "lavfi", "-i", "sine=frequency=660:duration=2",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0xFFFF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clipB]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1600x900", "-frames:v", "1", photo]);
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  const render = async (name: string, raw: Record<string, unknown>, input: string, isVideo: boolean, secondary?: { file: string; isVideo: boolean }) => {
    const config = resolveReelsDesign(raw, undefined, MOKULTUR);
    const a = await probeReelsMedia(input, isVideo, config.mediaDuration);
    const b = secondary ? await probeReelsMedia(secondary.file, secondary.isVideo, config.mediaDuration) : null;
    const duration = reelsDesignDuration(config, a, b);
    const dir = await mkdtemp(join(work, `${name}-`));
    const started = Date.now();
    const capture = await captureReelsDesign(browser, config, dir, brand, duration);
    const mp4 = join(dir, "out.mp4");
    let args = reelsDesignFfmpegArgs({ input, secondary: secondary?.file }, capture, mp4, config, { duration, a, b }, 20, "veryfast");
    expect(args.slice(0, 4)).toEqual(["-filter_threads", "1", "-filter_complex_threads", "1"]);
    if (name === "quote") {
      // Auto subtitles still append to the graph's [out].
      args = await applySubtitles(args, { subtitles: { enabled: true, lines: [{ start: 0, end: 3, text: "SUBTITLE" }], style: { position: "top" } } }, { tmpDir: dir, width: 1080, height: 1920, contentId: "c" });
      expect(args.join(" ")).toContain("[presub]ass=");
    }
    await run(["ffmpeg", ...args]);
    console.log(`${name}: ${Date.now() - started} ms, ${capture.files.units.length} units`);
    return { config, mp4, duration, capture };
  };
  try {
    // ---------------------------------------------------------------- Quote
    const words = [{ start: 1, end: 1.6, text: "明日" }, { start: 1.6, end: 2.2, text: "この街が" }, { start: 2.2, end: 2.8, text: "消えても" }];
    const quote = await render("quote", { layoutStyle: "reels-quote", quoteText: "Kalau besok kota ini hilang.", quoteOriginal: "明日この街が消えても", quoteCharacter: "Aoi", quoteSeries: "Kota Senja", quoteEpisode: "7", revealFade: 0.2, quoteTiming: { start: 1, end: 2.8, words } }, clipA, true);
    expect(quote.capture.files.units).toHaveLength(5);
    let info = await probe(quote.mp4);
    const video = info.streams.find((s: any) => s.codec_type === "video");
    expect([video.width, video.height]).toEqual([1080, 1920]);
    expect(Math.abs(Number(video.nb_read_frames) - 90)).toBeLessThanOrEqual(1);
    expect(info.streams.some((s: any) => s.codec_type === "audio")).toBe(true);
    const [clip] = reelsClips(quote.config);
    const q15 = await frame(quote.mp4, 15), q85 = await frame(quote.mp4, 85);
    expect(magenta(at(q15, clip.box.left + clip.box.width * 0.25, clip.box.top + clip.box.height / 2))).toBe(true);
    expect(green(at(q15, clip.box.left + clip.box.width * 0.75, clip.box.top + clip.box.height / 2))).toBe(true);
    // Rounded corner: the frame's corner pixel is the blurred, darkened background, not the clip.
    expect(magenta(at(q15, clip.box.left + 2, clip.box.top + 2)) || green(at(q15, clip.box.left + 2, clip.box.top + 2))).toBe(false);
    // The quote's words: none at 0.5 s (before the line), all at 2.8 s; the credit is there throughout.
    const quoteArea = { left: 110, top: 1340, width: 860, height: 200 };
    const white = ([r, g, b]: number[]) => Math.min(r, g, b) > 200;
    expect(count(q15, quoteArea, white)).toBe(0);
    expect(count(q85, quoteArea, white)).toBeGreaterThan(300);
    const yellow = ([r, g, b]: number[]) => r > 200 && g > 200 && b < 120;
    expect(count(q15, { left: 110, top: 1500, width: 700, height: 300 }, yellow)).toBeGreaterThan(100);
    // The subtitle line at the top.
    expect(count(q15, { left: 100, top: 0, width: 880, height: 220 }, white)).toBeGreaterThan(100);

    // ---------------------------------------------------------------- Compare, Bergantian
    const seq = await render("compare-sequence", { layoutStyle: "reels-compare", headline: "A vs B: **apa bedanya?**", caption: "Keterangan.", secondaryAssetId: "b", playbackMode: "sequence", dimInactive: 0.5 }, clipA, true, { file: clipB, isVideo: true });
    expect(seq.duration).toBeCloseTo(5, 1);
    info = await probe(seq.mp4);
    expect(Math.abs(Number(info.format.duration) - 5)).toBeLessThan(0.1);
    expect(info.streams.some((s: any) => s.codec_type === "audio")).toBe(true);
    const [fa, fb] = reelsClips(seq.config);
    const s30 = await frame(seq.mp4, 30), s120 = await frame(seq.mp4, 120);
    const mid = (box: typeof fa.box, fx: number) => [box.left + box.width * fx, box.top + box.height / 2] as const;
    // At 1 s A plays (magenta at full strength), B waits darkened on its first frame (blue halved).
    expect(magenta(at(s30, ...mid(fa.box, 0.25)))).toBe(true);
    const bWaiting = at(s30, ...mid(fb.box, 0.25));
    expect(bWaiting[2]).toBeGreaterThan(90);
    expect(bWaiting[2]).toBeLessThan(170);
    // At 4 s B plays (blue at full strength), A holds its last frame darkened.
    expect(at(s120, ...mid(fb.box, 0.25))[2]).toBeGreaterThan(220);
    const aWaiting = at(s120, ...mid(fa.box, 0.25));
    expect(aWaiting[0]).toBeGreaterThan(90);
    expect(aWaiting[0]).toBeLessThan(170);

    // ---------------------------------------------------------------- Compare, Bersamaan
    const together = await render("compare-together", { layoutStyle: "reels-compare", headline: "A vs B", secondaryAssetId: "b" }, clipA, true, { file: clipB, isVideo: true });
    info = await probe(together.mp4);
    expect(Math.abs(Number(info.format.duration) - 3)).toBeLessThan(0.1);
    const t75 = await frame(together.mp4, 75);
    // Both bright: A plays, B holds its last frame after 2 s.
    expect(magenta(at(t75, ...mid(fa.box, 0.25)))).toBe(true);
    expect(at(t75, ...mid(fb.box, 0.25))[2]).toBeGreaterThan(220);

    // ---------------------------------------------------------------- Facts (a photo)
    const facts = await render("facts", { layoutStyle: "reels-facts", mediaDuration: 3, factTransition: 0.4, facts: [
      { title: "Fakta pertama", body: "Isi pertama.", source: "Sumber satu", seconds: null },
      { title: "Fakta kedua yang lebih panjang", body: "Isi kedua yang juga lebih panjang dari yang pertama.", source: "Sumber dua", seconds: null },
      { title: "Fakta ketiga", body: "Isi ketiga.", source: "Sumber tiga", seconds: null },
    ] }, photo, false);
    expect(factTimeline(facts.config, 3)).toEqual([{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }]);
    info = await probe(facts.mp4);
    expect(Math.abs(Number(info.format.duration) - 3)).toBeLessThan(0.1);
    expect(info.streams.map((s: any) => s.codec_type).sort()).toEqual(["audio", "video"]);
    const card = facts.capture.unitBoxes[0];
    const ink = ([r, g, b]: number[]) => Math.max(r, g, b) < 90;
    const [f15, f30, f45] = await Promise.all([frame(facts.mp4, 15), frame(facts.mp4, 30), frame(facts.mp4, 45)]);
    const textArea = { left: card.left, top: card.top + 90, width: card.width, height: Math.min(300, card.height - 90) };
    expect(count(f15, textArea, ink)).toBeGreaterThan(200);
    // At the change (1 s) the old fact has faded out and the new one not yet in: an empty card.
    expect(count(f30, textArea, ink)).toBe(0);
    expect(count(f45, textArea, ink)).toBeGreaterThan(count(f15, textArea, ink));
    // The clip in its frame on the lavender page.
    const [factsClip] = reelsClips(facts.config);
    expect(magenta(at(f15, factsClip.box.left + 100, factsClip.box.top + 100))).toBe(true);
    const page = at(f15, 20, 1900);
    expect(Math.abs(page[0] - 0xF4) + Math.abs(page[1] - 0xF1) + Math.abs(page[2] - 0xFF)).toBeLessThan(12);
  } finally {
    await browser.close();
    await rm(work, { recursive: true, force: true });
  }
}, 300000);
