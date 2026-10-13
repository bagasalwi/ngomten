import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MUSIC_LAYOUTS, musicLayoutMediaBox, nowPlayingProgress, nowPlayingPlayer, resolveMusicLayout, vinylLabelBox } from "../packages/template-engine/src";
import { captureMusicLayout, prepareMusicLayoutRender } from "../apps/video-renderer/src/music-layouts";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Every music layout through the real render path at a short duration: the Chromium capture
 * (layers, masks, lyric widths), the ASS, and the layout's ffmpeg graph with the renderer's
 * resource limits. Checks the MP4 (size, frames, audio) and a few pixels: the clip in its frame,
 * the moving parts (progress knob, turning record, fading credits) and a photo input.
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
const LINES = [
  { start: 0, end: 1, text: "ただ刷り込まれた", romanized: "Tada surikomareta" },
  { start: 1, end: 3, text: "この世界は非現実", romanized: "Kono sekai wa higenjitsu", romanizedParts: [{ text: "この", romanized: "Kono" }, { text: "世界", romanized: "sekai" }, { text: "は", romanized: "wa" }, { text: "非現実", romanized: "higenjitsu" }], translation: "Dunia ini tidak nyata" },
];

test("each music layout renders an MP4 with its clip, animation, lyrics and audio", async () => {
  const work = await mkdtemp(join(tmpdir(), "music-layouts-render-"));
  // Left half magenta, right half green: frames, crops and rotation are easy to find.
  const video = join(work, "clip.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0x00FF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);
  const photo = join(work, "photo.png");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1600x900", "-frames:v", "1", photo]);
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  try {
    for (const layout of MUSIC_LAYOUTS) {
      const config = resolveMusicLayout({ layoutStyle: layout.slug, songTitle: "Fatima", songArtist: "Kanako Itou", creditLine: "© Label · Lirik: LRCLIB", seriesName: "Steins;Gate 0", note: "Catatan", lyricsKaraokeRomanized: true, lyrics: { status: "ready", lines: LINES } }, layout.id, MOKULTUR);
      const dir = await mkdtemp(join(work, `${layout.kind}-`));
      const started = Date.now();
      const capture = await captureMusicLayout(browser, config, dir, brand, 3);
      const mp4 = join(dir, "out.mp4");
      const args = await prepareMusicLayoutRender({ input: video, isVideo: true, capture, output: mp4, tmpDir: dir, config, duration: 3, crf: 20, preset: "veryfast" });
      expect(args.slice(0, 4)).toEqual(["-filter_threads", "1", "-filter_complex_threads", "1"]);
      await run(["ffmpeg", ...args]);
      const probe = JSON.parse((await run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames", "-of", "json", mp4])).toString());
      const videoStream = probe.streams.find((s: any) => s.codec_type === "video");
      expect([videoStream.width, videoStream.height]).toEqual([1080, 1920]);
      expect(Math.abs(Number(videoStream.nb_read_frames) - 90)).toBeLessThanOrEqual(1);
      expect(probe.streams.some((s: any) => s.codec_type === "audio")).toBe(true);

      const f15 = await frame(mp4, 15), f75 = await frame(mp4, 75);
      const box = layout.kind === "vinyl" ? vinylLabelBox(config) : musicLayoutMediaBox(config);
      // The clip fills its frame (cropped around the centre): magenta left of centre, green right.
      if (layout.kind !== "vinyl") {
        expect(magenta(at(f15, box.left + box.width * 0.25, box.top + box.height * 0.6))).toBe(true);
        expect(green(at(f15, box.left + box.width * 0.75, box.top + box.height * 0.6))).toBe(true);
      }
      if (layout.kind === "now-playing") {
        // The knob moves with the clip time.
        const player = nowPlayingPlayer(config);
        const knobAt = (pixels: Buffer) => { for (let x = 1000; x > 60; x--) if (Math.min(...at(pixels, x, player.knobTop + 3)) > 230) return x; return -1; };
        const [k15, k75] = [knobAt(f15), knobAt(f75)];
        expect(Math.abs(k15 - (nowPlayingProgress(config, 0.5, 3).knobLeft + 13))).toBeLessThanOrEqual(8);
        expect(Math.abs(k75 - (nowPlayingProgress(config, 2.5, 3).knobLeft + 13))).toBeLessThanOrEqual(8);
      }
      if (layout.kind === "vinyl") {
        // The label turns: 18° a second, so the green half moves around the centre.
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2, r = box.width * 0.3;
        const point = (deg: number) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
        const [x0, y0] = point(0 + 9), [x1, y1] = point(0 + 45);
        expect(green(at(f15, x0, y0))).toBe(true);
        expect(green(at(f75, x1, y1))).toBe(true);
      }
      if (layout.kind === "anime-credit") {
        // The credits fade in: dark at 0.1 s, white at 2.5 s.
        const f3 = await frame(mp4, 3);
        const bright = (pixels: Buffer) => { let n = 0; for (let y = 160; y < 600; y += 2) for (let x = 90; x < 700; x += 2) if (Math.min(...at(pixels, x, y)) > 200) n++; return n; };
        expect(bright(f3)).toBe(0);
        expect(bright(f75)).toBeGreaterThan(200);
      }
      console.log(`${layout.kind}: ${Date.now() - started} ms`);
    }
    // A photo is looped for mediaDuration with silent audio.
    const config = resolveMusicLayout({ layoutStyle: "music-lyric-meaning", songTitle: "Fatima", creditLine: "© Label", mediaDuration: 2 }, "tmpl_music_lyric_meaning", MOKULTUR);
    const dir = await mkdtemp(join(work, "photo-"));
    const capture = await captureMusicLayout(browser, config, dir, brand, 2);
    const mp4 = join(dir, "out.mp4");
    await run(["ffmpeg", ...await prepareMusicLayoutRender({ input: photo, isVideo: false, capture, output: mp4, tmpDir: dir, config, duration: 2, crf: 20, preset: "veryfast" })]);
    const probe = JSON.parse((await run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", mp4])).toString());
    expect(Math.abs(Number(probe.format.duration) - 2)).toBeLessThan(0.1);
    expect(probe.streams.map((s: any) => s.codec_type).sort()).toEqual(["audio", "video"]);
    const box = musicLayoutMediaBox(config);
    expect(magenta(at(await frame(mp4, 30), box.left + box.width / 2, box.top + box.height / 2))).toBe(true);
    // Rounded corners: the white page shows at the frame's corner.
    expect(Math.min(...at(await frame(mp4, 30), box.left + 2, box.top + 2))).toBeGreaterThan(230);
  } finally {
    await browser.close();
    await rm(work, { recursive: true, force: true });
  }
}, 300000);
