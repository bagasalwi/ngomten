import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { joinFrame, joinVideos, type JoinDeps } from "../apps/video-renderer/src/join-videos";
import { probeVideoFile } from "../apps/video-renderer/src/probe";

/** Gabung video (tahap 6): several videos of a content become one, through real ffmpeg. */
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
let dir = "";
const file = (name: string) => join(dir, name);
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "join-videos-"));
  const x264 = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
  // Portrait red with a tone, landscape green without sound, portrait blue at another rate and size.
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF0000:s=360x640:r=30:d=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", ...x264, "-c:a", "aac", file("a.mp4")]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x00FF00:s=640x360:r=25:d=1", ...x264, file("b.mp4")]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x0000FF:s=180x320:r=60:d=1.5", "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000:duration=1.5", ...x264, "-c:a", "aac", "-ac", "1", file("c.mp4")]);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

function setup(extra: Record<string, unknown>[] = []) {
  const rows = new Map<string, any>();
  for (const id of ["a", "b", "c"]) rows.set(id, { id, contentId: "cnt", type: "video", role: "source", storageKey: `${id}.mp4`, originalFilename: `${id}.mp4` });
  for (const row of extra) rows.set(String(row.id), row);
  const stored: string[] = [], fetched: string[] = [];
  const deps: JoinDeps = {
    findAsset: async (id) => rows.get(id),
    materialize: async (key) => { fetched.push(key); return { filePath: file(key), cleanup: async () => {} }; },
    probe: probeVideoFile,
    run: async (args) => { await run(["ffmpeg", ...args]); },
    putFile: async (key, path) => { stored.push(key); await copyFile(path, file("joined.mp4")); },
    insertAsset: async (row) => { rows.set(String(row.id), row); },
  };
  return { rows, stored, fetched, deps };
}
async function colourAt(seconds: number, x: number, y: number) {
  const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(seconds), "-i", file("joined.mp4"), "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
  const i = (y * 360 + x) * 3, [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
  return r > 150 && g < 100 && b < 100 ? "red" : g > 150 && r < 110 ? "green" : b > 150 && r < 100 ? "blue" : `${r},${g},${b}`;
}

describe("Gabung video", () => {
  test("the frame is the first video's, even numbers, 1920 at most", () => {
    expect(joinFrame({ width: 1080, height: 1920 })).toEqual({ width: 1080, height: 1920 });
    expect(joinFrame({ width: 2160, height: 3840 })).toEqual({ width: 1080, height: 1920 });
    expect(joinFrame({ width: 607, height: 1080 })).toEqual({ width: 608, height: 1080 });
  });

  test("different shapes, rates and sound play one after another in one file", async () => {
    const { rows, stored, deps } = setup();
    expect(await joinVideos({ contentId: "cnt", assetIds: ["a", "b", "c"], joinedId: "ast_join_1", userId: "u" }, deps)).toEqual({ assetId: "ast_join_1", created: true });
    expect(stored).toEqual(["content/cnt/source/ast_join_1.mp4"]);
    const made = (await probeVideoFile(file("joined.mp4")))!;
    expect(made).toMatchObject({ width: 360, height: 640, hasAudio: true });
    expect(made.duration).toBeCloseTo(4.5, 1);
    expect(await Promise.all([0.2, 1.9, 2.1, 2.9, 3.1, 4.3].map((t) => colourAt(t, 180, 320)))).toEqual(["red", "red", "green", "green", "blue", "blue"]);
    // The landscape one sits over its own blurred copy, not over black bars.
    expect(await colourAt(2.5, 180, 40)).toBe("green");
    expect(rows.get("ast_join_1")).toMatchObject({ contentId: "cnt", role: "source", type: "video", width: 360, height: 640, originalFilename: "Gabungan 3 video.mp4" });
    expect(rows.get("ast_join_1").metadata.joined.map((p: any) => [p.assetId, Math.round(p.start * 10) / 10])).toEqual([["a", 0], ["b", 2], ["c", 3]]);
  }, 60_000);

  test("the same video twice is fetched once; a job that runs again changes nothing", async () => {
    const { fetched, stored, deps } = setup();
    await joinVideos({ contentId: "cnt", assetIds: ["b", "b"], joinedId: "ast_join_2" }, deps);
    expect(fetched).toEqual(["b.mp4"]);
    expect(await joinVideos({ contentId: "cnt", assetIds: ["b", "b"], joinedId: "ast_join_2" }, deps)).toEqual({ assetId: "ast_join_2", created: false });
    expect(stored).toHaveLength(1);
  }, 60_000);

  test("only this content's own videos, and only as many as fit", async () => {
    const { deps, stored } = setup([
      { id: "other", contentId: "cnt_2", type: "video", role: "source", storageKey: "a.mp4" },
      { id: "photo", contentId: "cnt", type: "image", role: "source", storageKey: "a.png" },
      { id: "render", contentId: "cnt", type: "video", role: "render", storageKey: "a.mp4" },
    ]);
    for (const id of ["other", "photo", "render", "missing"]) await expect(joinVideos({ contentId: "cnt", assetIds: ["a", id], joinedId: "x" }, deps)).rejects.toThrow("tidak ditemukan");
    await expect(joinVideos({ contentId: "cnt", assetIds: ["a"], joinedId: "x" }, deps)).rejects.toThrow("2–8 video");
    const long: JoinDeps = { ...deps, probe: async () => ({ width: 360, height: 640, duration: 500, hasAudio: true }) };
    await expect(joinVideos({ contentId: "cnt", assetIds: ["a", "b"], joinedId: "x" }, long)).rejects.toThrow("15 menit");
    expect(stored).toEqual([]);
  });
});
