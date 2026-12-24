import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { joinFrame, joinVideos, type JoinDeps } from "../apps/video-renderer/src/join-videos";
import { probeImageFile, probeVideoFile } from "../apps/video-renderer/src/probe";
import { joinedFileName, joinListProblem, joinPhotoSeconds } from "../packages/shared/src/join-videos";

/** Gabung video (tahap 6) and photos in it (docs/foto-jadi-video.md): parts of a content become one video, through real ffmpeg. */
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
  // Photos: a portrait yellow JPEG at the reel's shape, a landscape magenta PNG, a square cyan WebP.
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFFFF00:s=720x1280", "-frames:v", "1", file("y.jpg")]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=800x450", "-frames:v", "1", file("m.png")]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x00FFFF:s=500x500", "-frames:v", "1", file("q.webp")]);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

function setup(extra: Record<string, unknown>[] = []) {
  const rows = new Map<string, any>();
  for (const id of ["a", "b", "c"]) rows.set(id, { id, contentId: "cnt", type: "video", role: "source", storageKey: `${id}.mp4`, originalFilename: `${id}.mp4` });
  for (const key of ["y.jpg", "m.png", "q.webp"]) rows.set(key[0], { id: key[0], contentId: "cnt", type: "image", role: "source", storageKey: key, originalFilename: key });
  for (const row of extra) rows.set(String(row.id), row);
  const stored: string[] = [], fetched: string[] = [];
  const deps: JoinDeps = {
    findAsset: async (id) => rows.get(id),
    materialize: async (key) => { fetched.push(key); return { filePath: file(key), cleanup: async () => {} }; },
    probe: probeVideoFile,
    probeImage: probeImageFile,
    run: async (args) => { await run(["ffmpeg", ...args]); },
    putFile: async (key, path) => { stored.push(key); await copyFile(path, file("joined.mp4")); },
    insertAsset: async (row) => { rows.set(String(row.id), row); },
  };
  return { rows, stored, fetched, deps };
}
async function colourAt(seconds: number, x: number, y: number, width = 360) {
  const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(seconds), "-i", file("joined.mp4"), "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
  const i = (y * width + x) * 3, [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
  if (r > 150 && g > 150 && b < 100) return "yellow";
  if (r > 150 && b > 150 && g < 100) return "magenta";
  if (g > 150 && b > 150 && r < 100) return "cyan";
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

  test("a phone video stored sideways is joined upright, and never stretched", async () => {
    // Red over blue, 360 × 640 as shown, stored as 640 × 360 with a rotation tag.
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF0000:s=640x360:r=30:d=1", "-vf", "drawbox=x=0:y=0:w=320:h=360:color=0x0000FF:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", file("flat.mp4")]);
    await run(["ffmpeg", "-y", "-v", "error", "-display_rotation", "90", "-i", file("flat.mp4"), "-c", "copy", file("phone.mp4")]);
    expect(await probeVideoFile(file("phone.mp4"))).toMatchObject({ width: 360, height: 640 });
    const { deps } = setup([{ id: "phone", contentId: "cnt", type: "video", role: "source", storageKey: "phone.mp4" }]);
    await joinVideos({ contentId: "cnt", assetIds: ["phone", "a"], joinedId: "ast_join_3" }, deps);
    expect(await probeVideoFile(file("joined.mp4"))).toMatchObject({ width: 360, height: 640 });
    const halves = [await colourAt(0.5, 180, 100), await colourAt(0.5, 180, 540)];
    expect([...halves].sort()).toEqual(["blue", "red"]);
  }, 60_000);

  test("sound that starts late stays with its picture", async () => {
    // The tone is 0.5 s into a file whose audio track itself starts 0.5 s after the video.
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF0000:s=360x640:r=30:d=2", "-itsoffset", "0.5", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.5", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", file("late.mp4")]);
    const { deps } = setup([{ id: "late", contentId: "cnt", type: "video", role: "source", storageKey: "late.mp4" }]);
    await joinVideos({ contentId: "cnt", assetIds: ["b", "late"], joinedId: "ast_join_4" }, deps);
    const child = Bun.spawn(["ffmpeg", "-hide_banner", "-i", file("joined.mp4"), "-af", "silencedetect=noise=-40dB:d=0.2", "-f", "null", "-"], { stderr: "pipe", stdout: "ignore" });
    expect(Number(/silence_end: ([\d.]+)/.exec(await new Response(child.stderr).text())?.[1])).toBeCloseTo(1.5, 1);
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
    for (const id of ["other", "render", "missing"]) await expect(joinVideos({ contentId: "cnt", assetIds: ["a", id], joinedId: "x" }, deps)).rejects.toThrow("tidak ditemukan");
    await expect(joinVideos({ contentId: "cnt", assetIds: ["a"], joinedId: "x" }, deps)).rejects.toThrow("minimal 2 video");
    const long: JoinDeps = { ...deps, probe: async () => ({ width: 360, height: 640, duration: 500, hasAudio: true }) };
    await expect(joinVideos({ contentId: "cnt", assetIds: ["a", "b"], joinedId: "x" }, long)).rejects.toThrow("15 menit");
    expect(stored).toEqual([]);
  });
});

describe("Gabung video & foto", () => {
  test("the list rules, the photo length and the joined file's name", () => {
    expect(joinListProblem(["image"])).toBeNull();
    expect(joinListProblem(["video", "image"])).toBeNull();
    expect(joinListProblem(["video"])).toContain("minimal 2 video");
    expect(joinListProblem([])).toContain("Pilih video atau foto");
    expect(joinListProblem(Array(9).fill("video"))).toContain("Maksimal 8 video");
    expect(joinListProblem(Array(21).fill("image"))).toContain("Maksimal 20");
    expect([undefined, null, 1, 10, 0, 11, 2.5, "3"].map(joinPhotoSeconds)).toEqual([3, 3, 1, 10, null, null, null, null]);
    expect([joinedFileName(["video", "video"]), joinedFileName(["image"]), joinedFileName(["image", "video", "image"])]).toEqual(["Gabungan 2 video.mp4", "Video dari 1 foto.mp4", "Gabungan 1 video + 2 foto.mp4"]);
  });

  test("photos are held for their seconds between videos, silent, each in the first part's frame", async () => {
    const { rows, deps } = setup();
    await joinVideos({ contentId: "cnt", assetIds: ["a", "y", "m"], joinedId: "ast_join_p1", photoSeconds: 2 }, deps);
    const made = (await probeVideoFile(file("joined.mp4")))!;
    expect(made).toMatchObject({ width: 360, height: 640, hasAudio: true });
    expect(made.duration).toBeCloseTo(6, 1);
    expect(await Promise.all([1, 2.5, 3.9, 4.5, 5.9].map((t) => colourAt(t, 180, 320)))).toEqual(["red", "yellow", "yellow", "magenta", "magenta"]);
    // The landscape photo sits over its own blurred copy, as a landscape video does.
    expect(await colourAt(5, 180, 40)).toBe("magenta");
    const row = rows.get("ast_join_p1");
    expect(row.originalFilename).toBe("Gabungan 1 video + 2 foto.mp4");
    expect(row.metadata.joined.map((p: any) => [p.assetId, Math.round(p.start * 10) / 10, p.kind ?? "video"])).toEqual([["a", 0, "video"], ["y", 2, "photo"], ["m", 4, "photo"]]);
    expect(row.metadata.fromPhotos).toBeUndefined();
    // The tone stops with the video: the photos add silence, not an echo of it.
    const child = Bun.spawn(["ffmpeg", "-hide_banner", "-i", file("joined.mp4"), "-af", "silencedetect=noise=-40dB:d=0.5", "-f", "null", "-"], { stderr: "pipe", stdout: "ignore" });
    expect(Number(/silence_start: ([\d.]+)/.exec(await new Response(child.stderr).text())?.[1])).toBeCloseTo(2, 0);
  }, 60_000);

  test("one photo alone becomes a video in its own shape, and the picture moves", async () => {
    const { rows, deps } = setup();
    await joinVideos({ contentId: "cnt", assetIds: ["q"], joinedId: "ast_join_p2", photoSeconds: 3 }, deps);
    const made = (await probeVideoFile(file("joined.mp4")))!;
    expect(made).toMatchObject({ width: 500, height: 500 });
    expect(made.duration).toBeCloseTo(3, 1);
    expect(rows.get("ast_join_p2")).toMatchObject({ originalFilename: "Video dari 1 foto.mp4", width: 500, height: 500, metadata: { fromPhotos: true } });
    expect(await colourAt(1.5, 250, 250, 500)).toBe("cyan");
  }, 60_000);

  test("a photo first sets the frame for the videos after it; a video's frame or a render's cover is not a photo", async () => {
    const { deps } = setup([
      { id: "cover", contentId: "cnt", type: "image", role: "cover", storageKey: "y.jpg" },
      { id: "frame", contentId: "cnt", type: "image", role: "frame", storageKey: "y.jpg" },
    ]);
    await joinVideos({ contentId: "cnt", assetIds: ["m", "a"], joinedId: "ast_join_p3", photoSeconds: 1 }, deps);
    expect(await probeVideoFile(file("joined.mp4"))).toMatchObject({ width: 800, height: 450 });
    for (const id of ["cover", "frame"]) await expect(joinVideos({ contentId: "cnt", assetIds: [id], joinedId: "x" }, deps)).rejects.toThrow("tidak ditemukan");
    await expect(joinVideos({ contentId: "cnt", assetIds: ["y"], joinedId: "x", photoSeconds: 30 }, deps)).rejects.toThrow("Lama tiap foto");
  }, 60_000);
});
