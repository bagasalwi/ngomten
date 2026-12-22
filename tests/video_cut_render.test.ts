import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cutConfig, reelsClips, resolveCleanReel, resolveHighlight, resolveMusicLayout, resolveMusicLyrics, resolveReelsDesign } from "../packages/template-engine/src";
import { cleanReelFfmpegArgs } from "../apps/video-renderer/src/clean-reel";
import { highlightFfmpegArgs } from "../apps/video-renderer/src/highlight";
import { overlayReelFfmpegArgs } from "../apps/video-renderer/src/layers-reel";
import { musicLayoutFfmpegArgs } from "../apps/video-renderer/src/music-layouts";
import { prepareMusicLyricsRender } from "../apps/video-renderer/src/music-lyrics";
import { probeReelsMedia, reelsDesignFfmpegArgs } from "../apps/video-renderer/src/reels-designs";

/**
 * Potong video in the designs that could not cut (tahap 3d), through their real ffmpeg graphs. The
 * source changes colour every two seconds (red, green, blue) and its tone with it; a reel cut to
 * seconds 2–4 must be green from its first frame to its last, two seconds long, with sound. The
 * overlays are transparent: the designs' own drawings are covered by their render tests.
 */
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
let dir = "", source = "", blank = "", mediaB = "";
const CUT = { mediaTrimStart: 2, mediaTrimEnd: 4 };
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "video-cut-"));
  source = join(dir, "source.mp4"); blank = join(dir, "blank.png"); mediaB = join(dir, "b.mp4");
  const colour = (c: string) => ["-f", "lavfi", "-i", `color=c=${c}:s=640x360:r=30:d=2`];
  await run(["ffmpeg", "-y", "-v", "error", ...colour("0xFF0000"), ...colour("0x00FF00"), ...colour("0x0000FF"), "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1[v]", "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-preset", "ultrafast", "-g", "250", "-pix_fmt", "yuv420p", "-c:a", "aac", source]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFFFF00:s=640x360:r=30:d=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", mediaB]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0:s=1080x1920,format=rgba", "-frames:v", "1", blank]);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

const isRed = ([r, g, b]: number[]) => r > 150 && g < 90 && b < 90;
const isGreen = ([r, g, b]: number[]) => g > 150 && r < 110 && b < 110;
const isYellow = ([r, g, b]: number[]) => r > 150 && g > 150 && b < 110;
/** The colour at (x, y) `seconds` into a file. */
async function colourAt(file: string, seconds: number, x: number, y: number) {
  const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(seconds), "-i", file, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
  const i = (y * 1080 + x) * 3;
  return [pixels[i], pixels[i + 1], pixels[i + 2]];
}
async function length(file: string) {
  const probe = JSON.parse((await run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration:format=duration", "-of", "json", file])).toString());
  return { seconds: Number(probe.format.duration), audio: probe.streams.some((s: any) => s.codec_type === "audio") };
}
async function onlyTheKeptPart(file: string, x: number, y: number) {
  const { seconds, audio } = await length(file);
  expect(seconds).toBeGreaterThan(1.9);
  expect(seconds).toBeLessThan(2.15);
  expect(audio).toBe(true);
  for (const at of [0, 1, 1.9]) expect({ at, green: isGreen(await colourAt(file, at, x, y)) }).toEqual({ at, green: true });
}

describe("probe", () => {
  test("a clip's length is its kept part's, wherever it sits in the video", async () => {
    expect(await probeReelsMedia(source, true, 10)).toMatchObject({ duration: 6, isVideo: true, hasAudio: true });
    expect((await probeReelsMedia(source, true, 10)).cut?.trimmed).toBe(false);
    const cut = await probeReelsMedia(source, true, 10, CUT);
    expect(cut).toMatchObject({ duration: 2, hasAudio: true, cut: { start: 2, end: 4, duration: 2, trimmed: true } });
    // A still has nothing to cut.
    expect(await probeReelsMedia(blank, false, 7, CUT)).toEqual({ duration: 7, isVideo: false, hasAudio: false });
  });
});

describe("render", () => {
  test("Highlight", async () => {
    const { cut } = await probeReelsMedia(source, true, 10, CUT);
    const out = join(dir, "highlight.mp4");
    await run(["ffmpeg", ...highlightFfmpegArgs(source, true, blank, out, resolveHighlight({ headline: "x" }), cut!.duration, 30, "ultrafast", cut)]);
    await onlyTheKeptPart(out, 540, 760);
  }, 60_000);

  test("Kutipan + Gambar and builder designs", async () => {
    const { cut } = await probeReelsMedia(source, true, 10, CUT);
    const clean = join(dir, "clean.mp4"), config = resolveCleanReel({ mediaRadius: 0, mediaBorder: false });
    await run(["ffmpeg", ...cleanReelFfmpegArgs(source, true, { under: blank, over: blank }, clean, config, cut!.duration, 30, "ultrafast", { width: 640, height: 360 }, cut)]);
    await onlyTheKeptPart(clean, 540, Number(config.mediaTop) + 100);
    const layers = join(dir, "layers.mp4");
    await run(["ffmpeg", ...overlayReelFfmpegArgs({ input: source, isVideo: true, under: blank, over: blank, graph: "[0:v]setpts=PTS-STARTPTS,scale=1080:1920,setsar=1,fps=30[v];[v][1:v]overlay[a];[a][2:v]overlay[out]", output: layers, duration: cut!.duration, crf: 30, preset: "ultrafast", cut })]);
    await onlyTheKeptPart(layers, 540, 960);
  }, 60_000);

  test("Musik: Lirik (its lines at the kept part's time) and Now Playing", async () => {
    const { cut } = await probeReelsMedia(source, true, 10, CUT);
    const config = cutConfig(resolveMusicLyrics({ songTitle: "x", mediaFit: "cover", lyricsPosition: "bottom", lyrics: { status: "ready", lines: [{ start: 3, end: 4, text: "LIRIK" }] } }), cut);
    const lyrics = join(dir, "lyrics.mp4");
    await run(["ffmpeg", ...await prepareMusicLyricsRender({ input: source, isVideo: true, overlay: blank, output: lyrics, tmpDir: dir, config, duration: cut!.duration, crf: 30, preset: "ultrafast", cut })]);
    await onlyTheKeptPart(lyrics, 540, 300);
    // The line of second 3 is burned in one second into the reel.
    expect(await Bun.file(join(dir, "lyrics.ass")).text()).toMatch(/Dialogue: .*0:00:01\.00,0:00:02\.00.*LIRIK/);
    const layout = join(dir, "layout.mp4"), player = resolveMusicLayout({ songTitle: "x" }, "anime-credit");
    await run(["ffmpeg", ...musicLayoutFfmpegArgs(source, true, { under: blank, over: blank, credits: blank, mask: blank, record: blank, knob: blank, labelMask: blank }, layout, player, cut!.duration, 30, "ultrafast", undefined, cut)]);
    expect((await length(layout)).seconds).toBeLessThan(2.15);
  }, 90_000);

  test("Compare, Bergantian: A stops at its cut, holds that frame, then B plays", async () => {
    const config = resolveReelsDesign({ playbackMode: "sequence", secondaryAssetId: "b", dimInactive: 0, radius: 0, headline: "x" }, "reels-compare");
    const a = await probeReelsMedia(source, true, 10, CUT), b = await probeReelsMedia(mediaB, true, 10);
    const out = join(dir, "compare.mp4"), masks = { a: blank, b: blank };
    // Square masks (white) for whichever frames ask for one.
    const white = join(dir, "white.png");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=white:s=64x64", "-frames:v", "1", white]);
    masks.a = white; masks.b = white;
    await run(["ffmpeg", ...reelsDesignFfmpegArgs({ input: source, secondary: mediaB, cut: a.cut }, { files: { under: blank, over: blank, masks, units: [] }, unitBoxes: [] }, out, config, { duration: 3, a, b }, 30, "ultrafast")]);
    const clips = reelsClips(config), centre = (box: { left: number; top: number; width: number; height: number }) => [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)] as const;
    const [ax, ay] = centre(clips.find((c) => c.id === "a")!.box), [bx, by] = centre(clips.find((c) => c.id === "b")!.box);
    for (const at of [0, 1.9, 2.8]) expect({ at, a: isGreen(await colourAt(out, at, ax, ay)) }).toEqual({ at, a: true });
    expect(isYellow(await colourAt(out, 2.5, bx, by))).toBe(true);
    expect((await length(out)).seconds).toBeCloseTo(3, 0);
  }, 60_000);

  test("without a cut the command is the one it always was", async () => {
    const whole = (await probeReelsMedia(source, true, 10)).cut;
    const args = (cut?: typeof whole) => highlightFfmpegArgs(source, true, blank, "out.mp4", resolveHighlight({ headline: "x" }), 6, 30, "ultrafast", cut);
    expect(args(whole)).toEqual(args());
    const out = join(dir, "whole.mp4");
    await run(["ffmpeg", ...args(whole).map((arg) => (arg === "out.mp4" ? out : arg))]);
    expect(isRed(await colourAt(out, 0.5, 540, 760))).toBe(true);
  }, 60_000);
});
