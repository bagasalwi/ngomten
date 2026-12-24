import { describe, expect, test } from "bun:test";
import { fillVideoSizes, type VideoSizeDeps } from "../apps/worker/src/video-size";

/** A video uploaded with a new content gets its size and length from the worker (Gabung video & foto counted it as 0 s). */
const asset = (id: string, extra = {}) => ({ id, type: "video", role: "source", storageKey: `${id}.mp4`, duration: null as number | null, width: null as number | null, height: null as number | null, metadata: {} as any, ...extra });
function deps(probed: Record<string, { width: number; height: number; duration: number; hasAudio: boolean } | null>) {
  const saved: Array<[string, unknown]> = [], opened: string[] = [], closed: string[] = [];
  const value: VideoSizeDeps = {
    materialize: async (key) => { opened.push(key); return { filePath: key, cleanup: async () => { closed.push(key); } }; },
    probe: async (file) => probed[file] ?? null,
    save: async (id, size) => { saved.push([id, size]); },
  };
  return { value, saved, opened, closed };
}

describe("fillVideoSizes", () => {
  test("a source video without a length is measured once and saved; the rest are not opened", async () => {
    const { value, saved, opened, closed } = deps({ "up.mp4": { width: 1080, height: 1920, duration: 12.5, hasAudio: true } });
    const rows = [asset("up"), asset("known", { duration: 30, width: 720, height: 1280 }), asset("pic", { type: "image" }), asset("render", { role: "render" }), asset("gone", { metadata: { purged: true } })];
    const result = await fillVideoSizes(rows, value);
    expect(opened).toEqual(["up.mp4"]);
    expect(closed).toEqual(["up.mp4"]);
    expect(saved).toEqual([["up", { width: 1080, height: 1920, duration: 12.5 }]]);
    expect(result.map((row) => [row.id, row.duration])).toEqual([["up", 12.5], ["known", 30], ["pic", null], ["render", null], ["gone", null]]);
  });

  test("a file that cannot be read or fetched stays as it was, and the content goes on", async () => {
    const { value, saved, closed } = deps({});
    expect((await fillVideoSizes([asset("bad")], value))[0].duration).toBeNull();
    const broken: VideoSizeDeps = { ...value, materialize: async () => { throw new Error("no file"); } };
    expect((await fillVideoSizes([asset("lost")], broken))[0].duration).toBeNull();
    expect(saved).toEqual([]);
    expect(closed).toEqual(["bad.mp4"]);
  });
});
