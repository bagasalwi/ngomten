import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capturePhotoReel, photoReelFfmpegArgs } from "../apps/video-renderer/src/photo-reel";
import { photoReelConfigFromPage, resolvePhotoReel, templateRegistry } from "../packages/template-engine/src";
import { mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/video-renderer/package.json", import.meta.url))("playwright");

/** Template foto untuk video, step 1: a photo design rendered as a Reel (docs/template-foto-video.md). */
const run = async (args: string[]) => {
  const process = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(process.stdout).arrayBuffer(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};
const launch = () => chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
const pageOf = (templateId: string, slideType: string, content: Record<string, any>) =>
  resolvePhotoReel(photoReelConfigFromPage({ templateId, slideType, content, style: {} }), templateRegistry.get(templateId)?.dimensions);

test("a photo design renders as a video: the design at its own size, the video only in its photo spot", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-photo-reel-"));
  const browser = await launch();
  try {
    const config = pageOf("tmpl_news_poster_images", "cover", { title: "Judul **berita** hari ini", badge: "BERITA", source: "Sumber" });
    const capture = await capturePhotoReel(browser, config, directory, await mokulturFileAssets(), {} as any, [], { width: 1280, height: 720 });
    expect([capture.width, capture.height]).toEqual([1080, 1350]);
    expect(capture.placements.length).toBeGreaterThan(0);
    // The same page over a green and over a red video, 2 s with sound.
    const encode = async (colour: string) => {
      const input = join(directory, `${colour}.mp4`), output = join(directory, `${colour}-reel.mp4`);
      await run(["ffmpeg", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=1280x720:r=30:d=2`, "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-c:a", "aac", "-shortest", input]);
      await run(["ffmpeg", "-filter_complex_threads", "2", ...photoReelFfmpegArgs(input, true, capture, output, 2, 28, "ultrafast")]);
      return output;
    };
    const [green, red] = [await encode("0x00FF00"), await encode("0xFF0000")];
    const metadata = JSON.parse((await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", green])).toString());
    const video = metadata.streams.find((s: any) => s.codec_type === "video");
    expect([video.width, video.height, video.pix_fmt]).toEqual([1080, 1350, "yuv420p"]);
    expect(Number(metadata.format.duration)).toBeCloseTo(2, 0);
    expect(metadata.streams.some((s: any) => s.codec_type === "audio")).toBe(true);

    const frame = (file: string) => run(["ffmpeg", "-v", "error", "-ss", "1", "-i", file, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
    const [g, r] = [await frame(green), await frame(red)];
    const at = (pixels: Buffer, x: number, y: number) => [...pixels.subarray((y * 1080 + x) * 3, (y * 1080 + x) * 3 + 3)];
    // In the photo spot the video plays: green in one, red in the other.
    const spot = capture.placements[capture.placements.length - 1];
    const [cx, cy] = [Math.round(spot.x + spot.cropW / 2), Math.round(spot.y + spot.cropH / 2)];
    expect(at(g, cx, cy)[1] - at(r, cx, cy)[1]).toBeGreaterThan(80);
    expect(at(r, cx, cy)[0] - at(g, cx, cy)[0]).toBeGreaterThan(80);
    // Away from every spot the page covers the video: the same pixels whatever plays.
    const near = (x: number, y: number) => capture.placements.some((p) => x > p.x - 8 && x < p.x + p.cropW + 8 && y > p.y - 8 && y < p.y + p.cropH + 8);
    const outside: Array<[number, number]> = [];
    for (let y = 20; y < 1350; y += 40) for (let x = 20; x < 1080; x += 40) if (!near(x, y)) outside.push([x, y]);
    expect(outside.length).toBeGreaterThan(20);
    for (const [x, y] of outside) {
      const [a, b] = [at(g, x, y), at(r, x, y)];
      expect(Math.max(...a.map((value, i) => Math.abs(value - b[i])))).toBeLessThan(8);
    }
  } finally {
    await browser.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 90_000);

test("a page without a photo spot is refused with words a person can act on", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-photo-reel-"));
  const browser = await launch();
  try {
    // Classic White's "Teks saja" page draws no photo.
    const config = pageOf("tmpl_classic_white_images", "textOnly", { heading: "Teks saja", body: "Satu paragraf tanpa foto." });
    await expect(capturePhotoReel(browser, config, directory, await mokulturFileAssets(), {} as any, [], { width: 1280, height: 720 })).rejects.toThrow("tidak punya tempat foto");
  } finally {
    await browser.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
