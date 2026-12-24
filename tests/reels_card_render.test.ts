import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureReelsCard, reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { resolveReelsCard, reelsCardOutputDuration } from "../packages/template-engine/src";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/video-renderer/package.json", import.meta.url))("playwright");

const run = async (args: string[]) => {
  const process = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(process.stdout).arrayBuffer(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};

test("actual MP4 preserves branding/audio and removes the card at frame 150", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-reels-card-"));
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
      const cardPixel = sample(40, 1325);
      if (frame < 150) expect(Math.min(...cardPixel)).toBeGreaterThan(235);
      else expect(cardPixel[0]).toBeLessThan(60);
      // The strip Instagram and TikTok cover (y 1500 and below) shows the video, never the card.
      for (const x of [40, 540, 1040]) expect(sample(x, 1505)[0]).toBeLessThan(60);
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
      const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(second), "-i", stillOutput, "-vf", "crop=2:2:40:1325", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      expect(pixels[0] > 200).toBe(shown);
    }
    await expect(captureReelsCard(browser, resolveReelsCard({ headline: "Overflow ".repeat(500) }, MOKULTUR), {} as any, logo, card, brand)).rejects.toThrow("Teks/kartu");
    expect((await readFile(logo)).length).toBeGreaterThan(1000);
    console.log(`Reels export fixtures: ${directory}`);
  } finally { await browser.close(); }
}, 180000);

test("an insert is drawn only between its seconds, under the card and over the logo", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-reels-insert-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    // A red 400×300 photo as the content's image, served by the capture's storage route.
    const photo = join(directory, "photo.png");
    await run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0xff0000:s=400x300:d=1", "-frames:v", "1", photo]);
    const storage = { exists: async (key: string) => key === "photo.png", get: async () => readFile(photo), getAbsoluteFilePath: () => photo } as any;
    // Masuk dari bawah too: the slide expression must parse in a real encode (the photo has settled by 3 s).
    const insert = { id: "ins_a", assetId: "ast_photo", start: 2, duration: 2, x: 100, y: 300, width: 600, height: null, radius: 0, shadow: false, fade: false, slide: true };
    const config = resolveReelsCard({ headline: "Sisipan", source: "© Test", cardVisible: false, mediaFit: "contain", inserts: [insert] }, MOKULTUR);
    const brand = await mokulturFileAssets();
    const logo = join(directory, "logo.png"), card = join(directory, "card.png"), still = join(directory, "still.png"), output = join(directory, "insert.mp4");
    await run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x224466:s=1080x1920:d=1", "-frames:v", "1", still]);
    const inserts = await captureReelsCard(browser, config, storage, logo, card, brand, { insertsDir: directory, ownedAssets: [{ id: "ast_photo", type: "image", storageKey: "photo.png" }] });
    expect(inserts).toEqual([join(directory, "insert-0.png")]);
    await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(still, false, logo, card, output, config, 6, 28, "ultrafast", inserts)]);
    // The photo's middle (x 400, y 525 ≈ 300 + 450/2): red at 3 s, the canvas colour at 1 s and 5 s.
    for (const [second, red] of [[1, false], [3, true], [5, false]] as const) {
      const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(second), "-i", output, "-vf", "crop=2:2:400:525", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      expect(pixels[0] > 180 && pixels[2] < 80).toBe(red);
    }
    // An image that is not the content's stops the render before ffmpeg.
    await expect(captureReelsCard(browser, config, storage, logo, card, brand, { insertsDir: directory, ownedAssets: [] })).rejects.toThrow("Gambar sisipan tidak ditemukan");
  } finally { await browser.close(); }
}, 180000);

test("Potong video: the reel is the kept part of the video, the card at its video second", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-reels-trim-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    // A 10 s video: red for 5 s, then blue. Kept part 4–8 s, the card at video second 6 for 1 s (output 2–3).
    const input = join(directory, "input.mp4");
    await run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0xff0000:s=1080x1920:r=30:d=5", "-f", "lavfi", "-i", "color=c=0x0000ff:s=1080x1920:r=30:d=5", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", input]);
    const config = resolveReelsCard({ headline: "Potongan", source: "© Test", mediaFit: "cover", mediaTrimStart: 4, mediaTrimEnd: 8, cardStartSeconds: 6, cardDurationSeconds: 1 }, MOKULTUR);
    const brand = await mokulturFileAssets();
    const logo = join(directory, "logo.png"), card = join(directory, "card.png"), output = join(directory, "trim.mp4");
    await captureReelsCard(browser, config, {} as any, logo, card, brand);
    const outDuration = reelsCardOutputDuration(config, 10);
    expect(outDuration).toBe(4);
    await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(input, true, logo, card, output, config, outDuration, 28, "ultrafast")]);
    const metadata = JSON.parse((await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", output])).toString());
    expect(Number(metadata.format.duration)).toBeCloseTo(4, 1);
    const pixel = async (second: number, x: number, y: number) => [...(await run(["ffmpeg", "-v", "error", "-ss", String(second), "-i", output, "-vf", `crop=2:2:${x}:${y}`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"])).subarray(0, 3)];
    const top = (s: number) => pixel(s, 540, 200);
    // Output 0.5 s = video 4.5 s (red); output 2 s = video 6 s (blue).
    const early = await top(0.5), late = await top(2);
    expect(early[0] > 180 && early[2] < 80).toBe(true);
    expect(late[2] > 180 && late[0] < 80).toBe(true);
    // The card (white) is on screen between output 2 and 3 s only.
    const cardAt = async (s: number) => Math.min(...(await pixel(s, 40, 1325)));
    expect(await cardAt(1.5)).toBeLessThan(120);
    expect(await cardAt(2.5)).toBeGreaterThan(235);
    expect(await cardAt(3.5)).toBeLessThan(120);
  } finally { await browser.close(); }
}, 180000);

test("Waktu logo: a timed logo is on screen only in its window, fading when asked", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ngomten-reels-logo-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    const still = join(directory, "still.png");
    await run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x224466:s=1080x1920:d=1", "-frames:v", "1", still]);
    const config = resolveReelsCard({ headline: "Logo", source: "© Test", cardVisible: false, mediaFit: "contain", logoStartSeconds: 2, logoDurationSeconds: 1, logoFade: true }, MOKULTUR);
    const brand = await mokulturFileAssets();
    const logo = join(directory, "logo.png"), card = join(directory, "card.png"), output = join(directory, "logo.mp4");
    await captureReelsCard(browser, config, {} as any, logo, card, brand);
    await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(still, false, logo, card, output, config, 4, 28, "ultrafast")]);
    // Pixels in the logo row (y 110–165, x 430–650) that differ from the canvas colour.
    const logoPixels = async (second: number) => {
      const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(second), "-i", output, "-vf", "crop=220:56:430:110", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      let count = 0;
      for (let i = 0; i + 2 < pixels.length; i += 3) if (Math.abs(pixels[i] - 34) > 25 || Math.abs(pixels[i + 1] - 68) > 25 || Math.abs(pixels[i + 2] - 102) > 25) count++;
      return count;
    };
    expect(await logoPixels(1)).toBeLessThan(20);
    expect(await logoPixels(2.5)).toBeGreaterThan(50);
    expect(await logoPixels(3.5)).toBeLessThan(20);
  } finally { await browser.close(); }
}, 180000);
