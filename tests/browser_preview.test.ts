import { expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { browserPreviewArgs, browserPreviewKey, needsBrowserPreview } from "../packages/media-processing/src/browser-preview";
import { ensureBrowserPreview, type BrowserPreviewDeps } from "../apps/worker/src/browser-preview";
import { playableVideoKey, playableVideoSrc } from "../apps/web/src/lib/playable-video";

test("only non-H.264 video needs a browser copy", () => {
  expect(needsBrowserPreview("h264")).toBe(false);
  expect(needsBrowserPreview("H264")).toBe(false);
  expect(needsBrowserPreview("hevc")).toBe(true);
  expect(needsBrowserPreview("av1")).toBe(true);
  expect(needsBrowserPreview(undefined)).toBe(true);
});

test("the copy lives next to the source folder as .mp4", () => {
  expect(browserPreviewKey("content/cnt_1/source/video-123.mp4")).toBe("content/cnt_1/preview/video-123.mp4");
  expect(browserPreviewKey("content/cnt_1/source/clip.MOV")).toBe("content/cnt_1/preview/clip.mp4");
});

test("ffmpeg args: H.264, capped long side, optional audio, faststart, bounded threads", () => {
  const args = browserPreviewArgs("/in.mp4", "/out.mp4", {});
  expect(args.at(-1)).toBe("/out.mp4");
  expect(args).toContain("libx264");
  expect(args.join(" ")).toContain("0:a:0?");
  expect(args.join(" ")).toContain("min(960,iw)");
  expect(args).toContain("+faststart");
  expect(args).toContain("-threads");
});

test("the editor plays the copy only when it is ready", () => {
  const source = { storageKey: "content/c/source/v.mp4" };
  expect(playableVideoKey(source)).toBe("content/c/source/v.mp4");
  expect(playableVideoKey({ ...source, metadata: { browserPreview: { status: "native", codec: "h264" } } })).toBe("content/c/source/v.mp4");
  expect(playableVideoKey({ ...source, metadata: { browserPreview: { status: "failed", error: "x", at: "" } } })).toBe("content/c/source/v.mp4");
  expect(playableVideoSrc({ ...source, metadata: { browserPreview: { status: "ready", codec: "hevc", storageKey: "content/c/preview/v.mp4" } } })).toBe("/api/storage/content/c/preview/v.mp4");
  expect(playableVideoSrc(null)).toBe("");
});

function fakeDeps(codec: string | undefined, overrides: Partial<BrowserPreviewDeps> = {}) {
  const saved: any[] = [];
  const stored: string[] = [];
  const deps: BrowserPreviewDeps = {
    storage: { putFile: async (key: string) => { stored.push(key); return { storageKey: key, size: 1 } as any; }, getStream: async () => { throw new Error("unused"); } } as any,
    probeCodec: async () => codec,
    transcode: async (_input, output) => { await fs.writeFile(output, "mp4"); },
    materialize: async () => ({ filePath: "/src.mp4", cleanup: async () => {} }),
    save: async (id, state) => { saved.push({ id, state }); },
    ...overrides,
  };
  return { deps, saved, stored };
}

test("H.264 sources are marked native without a copy", async () => {
  const { deps, saved, stored } = fakeDeps("h264");
  const state = await ensureBrowserPreview({ id: "ast_1", storageKey: "content/c/source/v.mp4", metadata: {} }, deps);
  expect(state).toEqual({ status: "native", codec: "h264" });
  expect(stored).toEqual([]);
  expect(saved).toEqual([{ id: "ast_1", state }]);
});

test("HEVC sources get a stored H.264 copy", async () => {
  const { deps, saved, stored } = fakeDeps("hevc");
  const state = await ensureBrowserPreview({ id: "ast_2", storageKey: "content/c/source/v.mp4", metadata: {} }, deps);
  expect(state).toEqual({ status: "ready", codec: "hevc", storageKey: "content/c/preview/v.mp4" });
  expect(stored).toEqual(["content/c/preview/v.mp4"]);
  expect(saved[0].state.status).toBe("ready");
});

test("a failed transcode is recorded once, so the sweep does not retry it forever", async () => {
  const { deps, saved } = fakeDeps("hevc", { transcode: async () => { throw new Error("ffmpeg exited 1: boom"); } });
  const state = await ensureBrowserPreview({ id: "ast_3", storageKey: "content/c/source/v.mp4", metadata: {} }, deps);
  expect(state.status).toBe("failed");
  expect((state as any).codec).toBe("hevc");
  expect((state as any).error).toContain("boom");
  expect(saved).toHaveLength(1);
});

const hasEncoder = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout?.includes("libx265");

test.skipIf(!hasEncoder)("real ffmpeg: an HEVC clip becomes a playable H.264 copy with audio", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "browser-preview-test-"));
  try {
    const input = path.join(dir, "in.mp4"), output = path.join(dir, "out.mp4");
    const made = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=30:duration=1", "-f", "lavfi", "-i", "sine=duration=1",
      "-c:v", "libx265", "-preset", "ultrafast", "-c:a", "aac", "-shortest", input]);
    expect(made.status).toBe(0);
    const run = spawnSync("ffmpeg", browserPreviewArgs(input, output, {}));
    expect(run.status).toBe(0);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", output], { encoding: "utf8" }).stdout.trim().split("\n");
    expect(probe).toContain("h264,960,540");
    expect(probe.some((line) => line.startsWith("aac"))).toBe(true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 60000);
