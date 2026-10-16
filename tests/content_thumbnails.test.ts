import { expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pickThumbnails } from "../apps/web/src/lib/server/content-thumbnails";
import { getThumbnail, thumbnailArgs, thumbnailKey } from "../apps/web/src/lib/server/thumbnail";
import { LocalStorageProvider } from "../packages/storage/src";

const at = (minute: number) => new Date(Date.UTC(2026, 9, 16, 10, minute));

test("a cover beats renders and sources; renders beat sources", () => {
  const picked = pickThumbnails([
    { id: "src_v", contentId: "a", role: "source", type: "video", createdAt: at(0) },
    { id: "cover", contentId: "a", role: "cover", type: "image", createdAt: at(5) },
    { id: "render_v", contentId: "a", role: "render", type: "video", createdAt: at(6) },
    { id: "src_i", contentId: "b", role: "source", type: "image", createdAt: at(0) },
    { id: "slide", contentId: "b", role: "render", type: "image", createdAt: at(3) },
    { id: "src_only", contentId: "c", role: "source", type: "video", createdAt: at(0) },
    { id: "other", contentId: "d", role: "subtitle", type: "text", createdAt: at(0) },
  ]);
  expect(Object.fromEntries(picked)).toEqual({ a: "cover", b: "slide", c: "src_only" });
});

test("newest cover, first slide of the newest render, first source", () => {
  const picked = pickThumbnails([
    { id: "cover_old", contentId: "a", role: "cover", type: "image", createdAt: at(1) },
    { id: "cover_new", contentId: "a", role: "cover", type: "image", createdAt: at(9) },
    { id: "r1_s2", contentId: "b", role: "render", type: "image", renderId: "r1", position: 1, createdAt: at(1) },
    { id: "r2_s3", contentId: "b", role: "render", type: "image", renderId: "r2", position: 2, createdAt: at(8) },
    { id: "r2_s1", contentId: "b", role: "render", type: "image", renderId: "r2", position: 0, createdAt: at(7) },
    { id: "src_2", contentId: "c", role: "source", type: "image", createdAt: at(4) },
    { id: "src_1", contentId: "c", role: "source", type: "image", createdAt: at(2) },
  ]);
  expect(Object.fromEntries(picked)).toEqual({ a: "cover_new", b: "r2_s1", c: "src_1" });
});

test("thumbnail args: a frame at 1 s for video, the image as is, 320 px wide at most", () => {
  const video = thumbnailArgs("/in.mp4", "/out.jpg", "video", 1);
  expect(video.slice(video.indexOf("-ss"), video.indexOf("-ss") + 2)).toEqual(["-ss", "1"]);
  expect(video.indexOf("-ss")).toBeLessThan(video.indexOf("-i"));
  expect(video.join(" ")).toContain("min(320,iw)");
  expect(thumbnailArgs("/in.png", "/out.jpg", "image")).not.toContain("-ss");
  expect(thumbnailKey({ id: "ast_1", contentId: "cnt_1" })).toBe("content/cnt_1/thumbnails/ast_1-w320.jpg");
});

test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)("real ffmpeg: generated once, then served from the cache", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-test-"));
  try {
    const storage = new LocalStorageProvider(dir);
    const key = "content/cnt_1/source/clip.mp4";
    await fs.mkdir(path.dirname(storage.getAbsoluteFilePath(key)), { recursive: true });
    // Half a second long: no frame at 1 s, so the first frame is used.
    expect(spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=0.5", "-pix_fmt", "yuv420p", storage.getAbsoluteFilePath(key)]).status).toBe(0);
    const asset = { id: "ast_v", contentId: "cnt_1", storageKey: key, type: "video" };
    const first = await getThumbnail(asset, storage);
    expect(first.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", storage.getAbsoluteFilePath(thumbnailKey(asset))], { encoding: "utf8" }).stdout.trim();
    expect(probe).toBe("320,568");
    await fs.rm(storage.getAbsoluteFilePath(key));
    expect((await getThumbnail(asset, storage)).equals(first)).toBe(true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 60000);
