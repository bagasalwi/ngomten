import { describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { coverFrameSeconds, resolveCoverConfig, validateCoverConfig } from "../packages/shared/src/output-cover";
import { COVER_FILTER, coverFrameArgs, coverImageArgs, coverStorageKey, createRenderCover, type RenderCoverDeps } from "../apps/video-renderer/src/cover";
import { runRenderProcess } from "../apps/video-renderer/src/process";

describe("cover config", () => {
  test("accepts the three modes and an absent cover", () => {
    expect(validateCoverConfig(undefined)).toBeNull();
    expect(validateCoverConfig({ mode: "auto" })).toBeNull();
    expect(validateCoverConfig({ mode: "frame", timeSeconds: 12.5 })).toBeNull();
    expect(validateCoverConfig({ mode: "upload", assetId: "ast_editor_cnt_1_abc" })).toBeNull();
  });

  test("rejects unknown modes, bad times and missing images", () => {
    expect(validateCoverConfig("frame")).not.toBeNull();
    expect(validateCoverConfig({ mode: "poster" })).toContain("tidak dikenal");
    expect(validateCoverConfig({ mode: "frame" })).toContain("detik");
    expect(validateCoverConfig({ mode: "frame", timeSeconds: -1 })).toContain("detik");
    // The seconds are the source video's: a reel may be cut from late in a long one.
    expect(validateCoverConfig({ mode: "frame", timeSeconds: 262 })).toBeNull();
    expect(validateCoverConfig({ mode: "frame", timeSeconds: 4 * 3600 + 1 })).toContain("detik");
    expect(validateCoverConfig({ mode: "frame", timeSeconds: Number.NaN })).toContain("detik");
    expect(validateCoverConfig({ mode: "upload" })).toContain("gambar");
    expect(validateCoverConfig({ mode: "upload", assetId: "../../etc/passwd" })).toContain("gambar");
  });

  test("resolves to automatic when missing or invalid, and keeps only relevant fields", () => {
    expect(resolveCoverConfig(undefined)).toEqual({ mode: "auto" });
    expect(resolveCoverConfig({ mode: "frame", timeSeconds: 99_999 })).toEqual({ mode: "auto" });
    expect(resolveCoverConfig({ mode: "frame", timeSeconds: 3, assetId: "x" })).toEqual({ mode: "frame", timeSeconds: 3 });
  });

  test("frame time is clamped inside the rendered video; auto is the first frame", () => {
    expect(coverFrameSeconds({ mode: "auto" }, 20)).toBe(0);
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 4 }, 20)).toBe(4);
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 30 }, 10)).toBeCloseTo(10 - 1 / 30);
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 30 }, null)).toBe(30);
  });

  test("a cut video: the frame picked in the source video is the one in the reel", () => {
    const from5 = (seconds: number) => Math.max(0, seconds - 5);
    // Kept part 5–15: second 8 of the video is second 3 of the reel.
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 8 }, 10, from5)).toBe(3);
    // Picked in a part cut later: the nearest end of what is left.
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 2 }, 10, from5)).toBe(0);
    expect(coverFrameSeconds({ mode: "frame", timeSeconds: 20 }, 10, from5)).toBeCloseTo(10 - 1 / 30);
    expect(coverFrameSeconds({ mode: "auto" }, 10, from5)).toBe(0);
  });
});

describe("cover ffmpeg args", () => {
  test("frame: fast seek, one frame, filled and cropped to 1080 × 1920 JPEG", () => {
    expect(coverFrameArgs("/tmp/final.mp4", 2.25, "/tmp/cover.jpg")).toEqual([
      "-y", "-ss", "2.250", "-i", "/tmp/final.mp4", "-frames:v", "1", "-vf", COVER_FILTER, "-q:v", "2", "-update", "1", "/tmp/cover.jpg",
    ]);
    expect(COVER_FILTER).toBe("scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,setsar=1");
    expect(coverFrameArgs("/v.mp4", -3, "/c.jpg")[2]).toBe("0.000");
  });

  test("upload: the image is fitted with the same 9:16 filter", () => {
    expect(coverImageArgs("/img.png", "/c.jpg")).toEqual(["-y", "-i", "/img.png", "-frames:v", "1", "-vf", COVER_FILTER, "-q:v", "2", "-update", "1", "/c.jpg"]);
  });

  test("stored next to the render so rendered-file cleanup covers it", () => {
    expect(coverStorageKey("cnt_1", "out_1", 3)).toBe("content/cnt_1/outputs/out_1/video/cover-v3.jpg");
  });
});

describe("createRenderCover", () => {
  const output = { id: "out_1", contentId: "cnt_1", config: {} as Record<string, any> };
  async function setup(config: Record<string, any>, asset?: any, run?: RenderCoverDeps["run"], inReel?: (seconds: number) => number) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cover-test-"));
    const calls: string[][] = [];
    const inserted: any[] = [];
    const stored: string[] = [];
    // Default fake ffmpeg: writes the output file it was asked for.
    const runImpl = run || (async (_command: string, args: string[]) => { await fs.writeFile(args.at(-1)!, "jpeg"); });
    const deps: RenderCoverDeps = {
      storage: { putFile: async (key: string) => { stored.push(key); return { storageKey: key, size: 1 } as any; }, getStream: async () => { throw new Error("unused"); } },
      run: async (command, args) => { calls.push(args); return runImpl(command, args); },
      findAsset: async () => asset,
      insertAsset: async (row) => { inserted.push(row); },
    };
    const result = await createRenderCover({ output: { ...output, config }, renderId: "rnd_1", version: 2, videoPath: "/tmp/final.mp4", durationSeconds: 10, inReel, tmpDir, filenameBase: "Judul" }, deps);
    await fs.rm(tmpDir, { recursive: true, force: true });
    return { result, calls, inserted, stored };
  }

  test("frame mode stores a cover asset tied to the render", async () => {
    const { result, calls, inserted, stored } = await setup({ cover: { mode: "frame", timeSeconds: 4 } });
    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 3)).toEqual(["-y", "-ss", "4.000"]);
    expect(stored).toEqual(["content/cnt_1/outputs/out_1/video/cover-v2.jpg"]);
    expect(inserted[0]).toMatchObject({ id: result.assetId, contentId: "cnt_1", outputId: "out_1", renderId: "rnd_1", role: "cover", type: "image", mimeType: "image/jpeg", width: 1080, height: 1920, originalFilename: "Judul-cover.jpg", metadata: { cover: { mode: "frame", timeSeconds: 4 } } });
  });

  test("a cut video's cover is read from the reel at the picked frame's place in it", async () => {
    const { calls } = await setup({ cover: { mode: "frame", timeSeconds: 8 } }, undefined, undefined, (seconds) => seconds - 5);
    expect(calls[0].slice(0, 3)).toEqual(["-y", "-ss", "3.000"]);
  });

  test("an upload from another content falls back to the first frame", async () => {
    const { result, calls } = await setup({ cover: { mode: "upload", assetId: "ast_x" } }, { id: "ast_x", contentId: "cnt_other", type: "image", storageKey: "k" });
    expect(result.cover).toEqual({ mode: "auto" });
    expect(calls[0].slice(0, 3)).toEqual(["-y", "-ss", "0.000"]);
  });

  test("a seek that yields no frame retries at the first frame", async () => {
    const { calls } = await setup({ cover: { mode: "frame", timeSeconds: 9 } }, undefined, async (_command, args) => {
      if (args[2] === "0.000") await fs.writeFile(args.at(-1)!, "jpeg");
    });
    expect(calls.map((args) => args[2])).toEqual(["9.000", "0.000"]);
  });

  test("real ffmpeg: frame and uploaded image both become 1080 × 1920 JPEGs", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cover-ffmpeg-"));
    try {
      const video = path.join(tmpDir, "final.mp4");
      const image = path.join(tmpDir, "upload.png");
      await runRenderProcess("ffmpeg", ["-y", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=2", "-pix_fmt", "yuv420p", video]);
      await runRenderProcess("ffmpeg", ["-y", "-f", "lavfi", "-i", "color=c=red:size=1600x900", "-frames:v", "1", image]);
      for (const args of [coverFrameArgs(video, 1.5, path.join(tmpDir, "a.jpg")), coverImageArgs(image, path.join(tmpDir, "b.jpg"))]) {
        await runRenderProcess("ffmpeg", args);
        const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,codec_name", "-of", "json", args.at(-1)!]));
        expect(probe.streams[0]).toMatchObject({ width: 1080, height: 1920, codec_name: "mjpeg" });
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("cover designs (Desain)", () => {
  const design = { mode: "design", templateId: "tmpl_bincang_reels_review", title: "Review **60 detik**", badge: "Film", subtitle: "Pengabdi Setan 2", assetId: "ast_video", timeSeconds: 3.5 };

  test("validated and resolved with their template, texts and photo", () => {
    expect(validateCoverConfig(design)).toBeNull();
    expect(validateCoverConfig({ mode: "design" })).toContain("desain");
    expect(validateCoverConfig({ ...design, templateId: "../x" })).toContain("desain");
    expect(validateCoverConfig({ ...design, timeSeconds: 99_999 })).toContain("detik");
    expect(validateCoverConfig({ ...design, title: "x".repeat(301) })).toContain("300");
    expect(resolveCoverConfig({ ...design, extra: 1 })).toEqual(design as any);
    expect(resolveCoverConfig({ mode: "design", templateId: "tmpl_bincang_reels_kenapa" })).toEqual({ mode: "design", templateId: "tmpl_bincang_reels_kenapa", title: "", badge: "", subtitle: "" });
  });

  async function make(cover: Record<string, any>, renderDesign?: RenderCoverDeps["renderDesign"]) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cover-design-"));
    const calls: string[][] = [];
    const drawn: any[] = [];
    const deps: RenderCoverDeps = {
      storage: { putFile: async (key: string) => ({ storageKey: key, size: 1 }) as any, getStream: async () => { throw new Error("unused"); } },
      run: async (_command, args) => { calls.push(args); await fs.writeFile(args.at(-1)!, "img"); },
      findAsset: async () => undefined,
      insertAsset: async () => undefined,
      renderDesign: renderDesign === undefined ? async (c, photo, out) => { drawn.push({ c, photo }); await fs.writeFile(out, "png"); } : renderDesign,
    };
    const result = await createRenderCover({ output: { id: "out_1", contentId: "cnt_1", config: { cover } }, renderId: "rnd_1", version: 1, videoPath: "/tmp/final.mp4", durationSeconds: 10, tmpDir, filenameBase: "Judul" }, deps);
    await fs.rm(tmpDir, { recursive: true, force: true });
    return { result, calls, drawn };
  }

  test("photo from the render (no asset), template drawn, then fitted to the 9:16 JPEG", async () => {
    const { result, calls, drawn } = await make({ mode: "design", templateId: "tmpl_bincang_reels_review", title: "Judul", timeSeconds: 2 });
    expect(result.cover.mode).toBe("design");
    expect(calls[0]).toContain("/tmp/final.mp4");
    expect(calls[0].slice(0, 3)).toEqual(["-y", "-ss", "2.000"]);
    expect(drawn[0].c.title).toBe("Judul");
    expect(calls[1]).toContain(COVER_FILTER);
  });

  test("a design that cannot be drawn falls back to the first frame", async () => {
    const { result, calls } = await make({ mode: "design", templateId: "tmpl_bincang_reels_review" }, async () => { throw new Error("browser down"); });
    expect(result.cover).toEqual({ mode: "auto" });
    expect(calls.at(-1)!.slice(0, 3)).toEqual(["-y", "-ss", "0.000"]);
  });
});
