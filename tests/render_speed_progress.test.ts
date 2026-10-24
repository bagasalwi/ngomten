import { describe, expect, it } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { blurBackdropFilter } from "../packages/template-engine/src/blur-backdrop";
import { runRenderProcess } from "../apps/video-renderer/src/process";
import { encodedSeconds, renderProgressReporter } from "../apps/video-renderer/src/render";

describe("render speed: the blurred backdrop at a smaller size", () => {
  it("draws a strong blur at a quarter, a medium one at half, a light one full size", () => {
    expect(blurBackdropFilter(40)).toBe("scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=10:2,scale=1080:1920:flags=bilinear");
    expect(blurBackdropFilter(6)).toBe("scale=540:960:force_original_aspect_ratio=increase,crop=540:960,boxblur=3:2,scale=1080:1920:flags=bilinear");
    expect(blurBackdropFilter(2)).toBe("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=2:2");
    expect(blurBackdropFilter(20, 5, 1080, 1350, "lanczos")).toBe("scale=270:338:force_original_aspect_ratio=increase,crop=270:338,boxblur=5:5,scale=1080:1350:flags=bilinear");
  });
});

describe("render progress", () => {
  it("reads the encode's length from -t, else the media", () => {
    expect(encodedSeconds(["-i", "a.mp4", "-t", "114.333", "out.mp4"], 120)).toBe(114.333);
    expect(encodedSeconds(["-i", "a.mp4", "out.mp4"], 42)).toBe(42);
    expect(encodedSeconds(["-i", "a.mp4"], null)).toBe(0);
  });

  it("writes 5–95% over the encode, at most every 3 s and only forward", () => {
    const writes: number[] = [];
    let clock = 0;
    const report = renderProgressReporter("rnd_1", 100, (progress) => { writes.push(progress); }, () => clock);
    report(0);       // 5%
    clock = 1000; report(50);   // too soon
    clock = 4000; report(50);   // 50%
    clock = 8000; report(40);   // backwards: ignored
    clock = 12000; report(200); // capped at 95%
    expect(writes).toEqual([5, 50, 95]);
  });

  it("hears ffmpeg's position while it encodes", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "progress-"));
    const seen: number[] = [];
    await runRenderProcess("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=6", "-c:v", "libx264", "-preset", "ultrafast", path.join(dir, "out.mp4")], { onProgress: (seconds) => seen.push(seconds) });
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeGreaterThan(5);
    expect(Math.max(...seen)).toBeLessThanOrEqual(6.1);
  });
});
