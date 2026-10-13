import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureReelsCard, reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { resolveReelsCard } from "../packages/template-engine/src";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/video-renderer/package.json", import.meta.url))("playwright");

const run = async (args: string[]) => {
  const process = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(process.stdout).arrayBuffer(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};

test("actual MP4 preserves branding/audio and removes the card at frame 150", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mokusocial-reels-card-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const config = resolveReelsCard({ headline: "Colorcode comeback di\nConstant Change tour! **Merra tetap menjadi pilihan warga wong kalahan** ❤️😭", source: "© COLORCODE - MERRA / CONSTANT CHANGE TOUR" }, MOKULTUR);
  const brand = await mokulturFileAssets();
  const logo = join(directory, "logo.png"), card = join(directory, "card.png"), input = join(directory, "input.mp4"), output = join(directory, "default.mp4");
  try {
    await captureReelsCard(browser, config, {} as any, logo, card, brand);
    await run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x224466:s=1080x1920:r=30:d=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=10", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-c:a", "aac", input]);
    await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(input, true, logo, card, output, config, 10, 28, "ultrafast")]);
    const metadata = JSON.parse((await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", output])).toString());
    const video = metadata.streams.find((s: any) => s.codec_type === "video");
    expect([video.width, video.height, video.nb_frames]).toEqual([1080, 1920, "300"]);
    expect(Number(metadata.format.duration)).toBeCloseTo(10, 1);
    expect(metadata.streams.some((s: any) => s.codec_type === "audio")).toBe(true);
    for (const frame of [0, 149, 150, 299]) {
      const pixels = await run(["ffmpeg", "-v", "error", "-i", output, "-vf", `select=eq(n\\,${frame})`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      const sample = (x: number, y: number) => [...pixels.subarray((y * 1080 + x) * 3, (y * 1080 + x) * 3 + 3)];
      const cardPixel = sample(40, 1500);
      if (frame < 150) expect(Math.min(...cardPixel)).toBeGreaterThan(235);
      else expect(cardPixel[0]).toBeLessThan(60);
      let logoPixels = 0;
      for (let y = 110; y < 165; y++) for (let x = 430; x < 650; x++) {
        const rgb = sample(x, y);
        if (Math.abs(rgb[0] - 34) > 25 || Math.abs(rgb[1] - 68) > 25 || Math.abs(rgb[2] - 102) > 25) logoPixels++;
      }
      expect(logoPixels).toBeGreaterThan(50);
      await run(["ffmpeg", "-y", "-v", "error", "-i", output, "-vf", `select=eq(n\\,${frame})`, "-frames:v", "1", join(directory, `frame-${frame}.png`)]);
    }
    const custom = resolveReelsCard({ ...config, cardStartSeconds: 2, cardDurationSeconds: 1, cardBg: "#F1FF32", mediaFit: "contain" }, MOKULTUR);
    await captureReelsCard(browser, custom, {} as any, logo, card, brand);
    const stillOutput = join(directory, "still-custom.mp4");
    await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(join(directory, "frame-299.png"), false, logo, card, stillOutput, custom, 4, 28, "ultrafast")]);
    for (const [second, shown] of [[1, false], [2, true], [3, false]] as const) {
      const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(second), "-i", stillOutput, "-vf", "crop=2:2:40:1500", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      expect(pixels[0] > 200).toBe(shown);
    }
    await expect(captureReelsCard(browser, resolveReelsCard({ headline: "Overflow ".repeat(500) }, MOKULTUR), {} as any, logo, card, brand)).rejects.toThrow("Teks/kartu");
    expect((await readFile(logo)).length).toBeGreaterThan(1000);
    console.log(`Reels export fixtures: ${directory}`);
  } finally { await browser.close(); }
}, 180000);
