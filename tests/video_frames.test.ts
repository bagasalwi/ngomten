import { expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { frameExtractArgs, parseCropDetect, planFrameWindows } from "../packages/media-processing/src/video-frames";
import { fillEmptyImageSlots } from "../packages/content-engine/src/image-slots";
import { ensureVideoFrames, type FrameDeps } from "../apps/worker/src/video-frames";

test("frame windows skip the edges and split the rest evenly", () => {
  const windows = planFrameWindows(60, 4);
  expect(windows).toHaveLength(4);
  expect(windows[0].start).toBeCloseTo(4.8, 1);
  expect(windows[3].start + windows[3].length).toBeCloseTo(55.2, 1);
  expect(planFrameWindows(3, 4)).toHaveLength(1);
  expect(planFrameWindows(0, 4)).toEqual([{ start: 0, length: 2 }]);
  expect(frameExtractArgs("in.mp4", { start: 4.8, length: 12.6 }, "out.jpg")).toEqual(expect.arrayContaining(["-ss", "4.8", "-t", "12.6", "-frames:v", "1", "out.jpg"]));
  expect(frameExtractArgs("in.mp4", { start: 0, length: 60 }, "o.jpg").join(" ")).toContain("thumbnail=150");
});

test("frames fill only empty slots the template defines, cover first, never overwriting", () => {
  const slides = [
    { id: "b", position: 2, content: { heading: "x", image: "" } },
    { id: "a", position: 1, content: { title: "t", image: "", secondaryImage: "", tertiaryImage: "keep" } },
    { id: "c", position: 3, content: { quote: "no image slot" } },
    { id: "d", position: 4, content: { image: "ast_user_choice" } },
  ];
  const changes = fillEmptyImageSlots(slides, ["f1", "f2"]);
  expect(changes.map(({ slide, content }) => [slide.id, content.image, content.secondaryImage, content.tertiaryImage])).toEqual([
    ["a", "f1", "f2", "keep"],
    ["b", "f1", undefined, undefined],
  ]);
  expect(fillEmptyImageSlots(slides, [])).toEqual([]);
});

test("ensureVideoFrames extracts real JPEG frames with ffmpeg and records them once", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frames-test-"));
  const video = path.join(dir, "clip.mp4");
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=12", "-pix_fmt", "yuv420p", video]);
  const stored: string[] = []; let saved: any[] = []; let existing: string[] = [];
  const deps: FrameDeps = {
    existingFrameIds: async () => existing,
    copyVideo: async (_key, destination) => fs.copyFile(video, destination),
    runFfmpeg: async (args) => { const r = spawnSync("ffmpeg", args); if (r.status !== 0) throw new Error(String(r.stderr)); },
    detectCrop: async () => undefined,
    probeSize: async () => ({ width: 640, height: 360 }),
    store: async (key, file) => { await fs.access(file); stored.push(key); },
    saveFrames: async (_c, _v, frames) => { saved = frames; existing = frames.map((f) => f.id); },
    makeId: (i) => `ast_frame_${i}`,
  };
  const ids = await ensureVideoFrames("cnt_test", { id: "ast_video", storageKey: "content/cnt_test/source/clip.mp4", duration: 12 }, deps);
  expect(ids).toEqual(["ast_frame_0", "ast_frame_1", "ast_frame_2", "ast_frame_3"]);
  expect(stored).toEqual([1, 2, 3, 4].map((n) => `content/cnt_test/frames/frame-${n}.jpg`));
  expect(saved.map((f) => f.order)).toEqual([0, 1, 2, 3]);
  // Second call reuses the stored frames instead of extracting again.
  expect(await ensureVideoFrames("cnt_test", { id: "ast_video", storageKey: "x", duration: 12 }, deps)).toEqual(ids);
  expect(stored).toHaveLength(4);
  await fs.rm(dir, { recursive: true, force: true });
});

test("letterbox detection keeps real bars and ignores near-full frames", () => {
  const stderr = "[Parsed_cropdetect_0] x1:0 ... crop=1920:816:0:132\n[Parsed_cropdetect_0] ... crop=1920:812:0:134";
  expect(parseCropDetect(stderr, 1920, 1080)).toBe("1920:812:0:134");
  expect(parseCropDetect("crop=1916:1076:2:2", 1920, 1080)).toBeUndefined();
  expect(parseCropDetect("no crop lines", 1920, 1080)).toBeUndefined();
  expect(parseCropDetect("crop=40:30:0:0", 1920, 1080)).toBeUndefined();
  expect(frameExtractArgs("in.mp4", { start: 1, length: 2 }, "o.jpg", 30, "1920:812:0:134").join(" ")).toContain("crop=1920:812:0:134,thumbnail=");
  expect(frameExtractArgs("in.mp4", { start: 1, length: 2 }, "o.jpg", 30, "1920:812:0:134;evil").join(" ")).not.toContain("evil");
});

test("cropdetect on a real letterboxed clip finds the bars", async () => {
  const { cropDetectArgs } = await import("../packages/media-processing/src/video-frames");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "crop-test-"));
  const video = path.join(dir, "letterbox.mp4");
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1280x544:rate=25:duration=8", "-vf", "pad=1280:720:0:88:black", "-pix_fmt", "yuv420p", video]);
  const r = spawnSync("ffmpeg", cropDetectArgs(video, 1, 4));
  expect(parseCropDetect(String(r.stderr), 1280, 720)).toBe("1280:544:0:88");
  await fs.rm(dir, { recursive: true, force: true });
});
