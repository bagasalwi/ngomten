import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { copyFile, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureHighlight, highlightFfmpegArgs } from "../apps/video-renderer/src/highlight";
import { resolveHighlight } from "../packages/template-engine/src";
import { mokulturFileAssets } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/video-renderer/package.json", import.meta.url))("playwright");

const run = async (args: string[]) => {
  const process = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(process.stdout).arrayBuffer(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};

/**
 * Real Chromium capture + ffmpeg render. HIGHLIGHT_SOURCE_VIDEO renders a real clip instead of the
 * synthetic one; HIGHLIGHT_EVIDENCE copies the MP4 and two frames there. Drawn with Mokultur's brand.
 */
test("actual MP4: white canvas, three logos, per-line headline boxes, 16:9 frame and the label, with audio", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mokusocial-highlight-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const partnerKey = "branding/logo_test_partner.png";
  const partnerPath = join(directory, "partner.png");
  const storage = { exists: async (key: string) => key === partnerKey, get: async () => readFile(partnerPath) } as any;
  const config = resolveHighlight({ headline: "Salah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥🥶", labelLine1: "Frederic", labelLine2: "Oddloop", partnerLogoUrl: `/api/storage/${partnerKey}` });
  const overlay = join(directory, "overlay.png"), output = join(directory, "highlight.mp4");
  const source = process.env.HIGHLIGHT_SOURCE_VIDEO;
  const input = join(directory, "input.mp4");
  const duration = 4;
  const brand = await mokulturFileAssets();
  try {
    // Partner logo: a red badge with a white bar (stands in for the uploaded Podium Otaku logo).
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xE11D48:s=300x110", "-vf", "drawbox=x=40:y=45:w=220:h=20:color=white:t=fill", "-frames:v", "1", partnerPath]);
    if (source) await run(["ffmpeg", "-y", "-v", "error", "-ss", "8", "-i", source, "-t", "6", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-c:a", "aac", input]);
    else await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-c:a", "aac", input]);
    // Layout guards run on the same capture page before anything is rendered.
    const scratch = join(directory, "scratch.png");
    const failure = (next: Record<string, unknown>) => captureHighlight(browser, resolveHighlight({ ...config, ...next }), storage, scratch, brand).then(() => "", (error: Error) => error.message);
    expect(await failure({ headline: "Judul panjang ".repeat(14) })).toContain("menabrak video");
    expect(await failure({ partnerLogoUrl: "/api/storage/branding/missing.png" })).toContain("Logo partner");
    await captureHighlight(browser, config, storage, overlay, brand);
    const args = highlightFfmpegArgs(input, true, overlay, output, config, duration, 26, "ultrafast");
    await run(["ffmpeg", "-filter_complex_threads", "2", ...args]);
    const metadata = JSON.parse((await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", output])).toString());
    const video = metadata.streams.find((s: any) => s.codec_type === "video");
    expect([video.width, video.height]).toEqual([1080, 1920]);
    expect(Number(metadata.format.duration)).toBeCloseTo(duration, 0);
    expect(metadata.streams.some((s: any) => s.codec_type === "audio")).toBe(true);

    for (const frame of [15, 90]) {
      const pixels = await run(["ffmpeg", "-v", "error", "-i", output, "-vf", `select=eq(n\\,${frame})`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      const sample = (x: number, y: number) => [...pixels.subarray((y * 1080 + x) * 3, (y * 1080 + x) * 3 + 3)];
      const count = (x0: number, x1: number, y0: number, y1: number, match: (rgb: number[]) => boolean) => {
        let n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (match(sample(x, y))) n++;
        return n;
      };
      const white = (rgb: number[]) => Math.min(...rgb) > 240;
      const neon = (rgb: number[]) => rgb[0] > 215 && rgb[1] > 225 && rgb[2] < 110;
      // White canvas around the composition (no footer by default).
      for (const [x, y] of [[20, 300], [1060, 300], [20, 1500], [540, 1700], [1060, 1880]]) expect(white(sample(x, y))).toBe(true);
      // The frame holds the clip, not the canvas.
      expect(count(0, 1080, 430, 1020, white)).toBeLessThan(1080 * 590 * 0.5);
      // Logo row: partner red next to the Mokultur logos.
      expect(count(0, 1080, 110, 200, rgb => rgb[0] > 190 && rgb[1] < 70 && rgb[2] < 110)).toBeGreaterThan(2000);
      expect(count(0, 1080, 110, 200, rgb => Math.max(...rgb) < 80)).toBeGreaterThan(500);
      // Headline: two separate neon boxes with black text, and white canvas between their rows.
      const headlineRows = Array.from({ length: 200 }, (_, i) => 225 + i).map(y => count(80, 1000, y, y + 1, neon));
      const boxRows = headlineRows.filter(n => n > 300).length;
      expect(boxRows).toBeGreaterThan(80);
      expect(headlineRows.some((n, i) => i > 40 && i < 160 && n === 0)).toBe(true);
      expect(count(80, 1000, 225, 420, rgb => Math.max(...rgb) < 60)).toBeGreaterThan(3000);
      // Label: neon bar at the frame's top-left corner and white text beside it.
      expect(neon(sample(36, 470))).toBe(true);
      expect(count(56, 260, 452, 540, white)).toBeGreaterThan(400);
      const png = join(directory, `frame-${frame}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-i", output, "-vf", `select=eq(n\\,${frame})`, "-frames:v", "1", png]);
    }
    const evidence = process.env.HIGHLIGHT_EVIDENCE;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await Promise.all([copyFile(output, join(evidence, "highlight.mp4")), copyFile(join(directory, "frame-15.png"), join(evidence, "frame-0.5s.png")), copyFile(join(directory, "frame-90.png"), join(evidence, "frame-3s.png")), copyFile(overlay, join(evidence, "overlay.png"))]);
    }
    console.log(`Highlight export fixtures: ${directory}`);
  } finally { await browser.close(); }
}, 180000);
