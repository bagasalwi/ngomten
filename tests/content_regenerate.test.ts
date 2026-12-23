import { describe, expect, it } from "bun:test";
import { regenerateContent, type RegenerateAsset, type RegenerateDeps } from "../apps/worker/src/regenerate";
import { refetchFrom } from "../apps/web/src/lib/server/media-purge";

/** Buat ulang: files back under the same asset ids, frames renamed by number, renders queued. */
function setup(assets: RegenerateAsset[], options: { sourceUrl?: string | null; outputs?: string[]; linkFiles?: Array<{ type: string; filename: string }> } = {}) {
  const calls = { put: [] as string[], updated: new Map<string, Record<string, any>>(), deleted: [] as string[], renamed: new Map<string, string>(), rendered: [] as string[], finished: null as string[] | null, downloads: 0 };
  const deps: RegenerateDeps = {
    content: async (id) => ({ id, sourceUrl: options.sourceUrl === undefined ? "https://x.com/a/status/1" : options.sourceUrl, mediaPurgedAt: new Date(), mediaPurge: { outputs: options.outputs ?? ["out_1"], lost: [] } }),
    assets: async () => assets,
    downloadLink: async () => {
      calls.downloads++;
      return { files: (options.linkFiles ?? [{ type: "video", filename: "clip.mp4" }]).map((file) => ({ filePath: `/tmp/${file.filename}`, filename: file.filename, type: file.type, contentType: file.type === "video" ? "video/mp4" : "image/jpeg", size: 10 })), cleanup: async () => {} };
    },
    downloadUrl: async (url) => { calls.downloads++; return { files: [{ filePath: "/tmp/p.jpg", filename: url.endsWith(".png") ? "p.png" : "p.jpg", type: "image", contentType: "image/jpeg", size: 3 }], cleanup: async () => {} }; },
    downloadVideo: async () => ({ files: [{ filePath: "/tmp/b.mp4", filename: "b.mp4", type: "video", contentType: "video/mp4", size: 5 }], cleanup: async () => {} }),
    libraryKey: async (id) => (id === "lib_gone" ? null : `workspaces/w1/library/${id}.png`),
    putFile: async (key) => { calls.put.push(key); },
    copy: async (_from, to) => { calls.put.push(to); },
    checksum: async () => "sha",
    updateAsset: async (id, fields) => { calls.updated.set(id, fields); },
    deleteAssets: async (ids) => { calls.deleted.push(...ids); },
    makeFrames: async () => [{ id: "ast_frame_new_1", storageKey: "content/c1/frames/frame-1.jpg" }, { id: "ast_frame_new_2", storageKey: "content/c1/frames/frame-2.jpg" }],
    renameAssetIds: async (_id, rename) => { for (const [from, to] of rename) calls.renamed.set(from, to); },
    render: async (outputId) => { calls.rendered.push(outputId); return true; },
    finish: async (_id, lost) => { calls.finished = lost; },
  };
  return { deps, calls };
}

const purged = { at: "2026-12-14T10:00:00Z" };

describe("regenerateContent", () => {
  it("puts the link's files back under the same ids and keys, then renders again", async () => {
    const { deps, calls } = setup([
      { id: "ast_video", role: "source", type: "video", storageKey: "content/c1/source/clip.mp4", createdAt: "2026-12-01", metadata: { importedAt: "x", sourceChecksum: "old", purged } },
      { id: "ast_upload", role: "source", type: "image", storageKey: "content/c1/source/up.png", createdAt: "2026-12-02", metadata: { fileDigest: "d", purged } },
    ]);
    const result = await regenerateContent("c1", deps);
    expect(result.restored).toEqual(["ast_video"]);
    expect(result.lost).toEqual(["ast_upload"]);
    expect(calls.put).toEqual(["content/c1/source/clip.mp4"]);
    expect(calls.updated.get("ast_video")?.metadata.purged).toBeUndefined();
    expect(calls.updated.get("ast_video")?.storageKey).toBe("content/c1/source/clip.mp4");
    expect(calls.rendered).toEqual(["out_1"]);
    expect(calls.finished).toEqual(["ast_upload"]);
  });

  it("matches by kind in order and takes a new name when the format changed", async () => {
    const { deps, calls } = setup([
      { id: "ast_img2", role: "source", type: "image", storageKey: "content/c1/source/b.jpg", createdAt: "2026-12-02", metadata: { importedAt: "x", purged } },
      { id: "ast_img1", role: "source", type: "image", storageKey: "content/c1/source/a.jpg", createdAt: "2026-12-01", metadata: { importedAt: "x", purged } },
      { id: "ast_vid", role: "source", type: "video", storageKey: "content/c1/source/v.webm", createdAt: "2026-12-03", metadata: { importedAt: "x", purged } },
    ], { linkFiles: [{ type: "video", filename: "v.mp4" }, { type: "image", filename: "one.jpg" }, { type: "image", filename: "two.jpg" }] });
    await regenerateContent("c1", deps);
    expect(calls.downloads).toBe(1);
    expect(calls.updated.get("ast_img1")?.storageKey).toBe("content/c1/source/a.jpg");
    expect(calls.updated.get("ast_img2")?.storageKey).toBe("content/c1/source/b.jpg");
    expect(calls.updated.get("ast_vid")?.storageKey).toBe("content/c1/source/v.mp4");
  });

  it("brings back an imported video and a Pustaka copy, and frames under their numbers", async () => {
    const { deps, calls } = setup([
      { id: "ast_b", role: "source", type: "video", storageKey: "content/c1/source/link-b.mp4", metadata: { importedFrom: "https://tiktok.com/v/2", importedAt: "x", purged } },
      { id: "ast_lib", role: "source", type: "image", storageKey: "content/c1/source/lib.png", metadata: { libraryAssetId: "lib_1", purged } },
      { id: "ast_frame_old_1", role: "frame", type: "image", storageKey: "content/c1/frames/frame-1.jpg", metadata: { purged } },
      { id: "ast_frame_old_2", role: "frame", type: "image", storageKey: "content/c1/frames/frame-2.jpg", metadata: { purged } },
    ], { sourceUrl: null });
    const result = await regenerateContent("c1", deps);
    expect(result.restored.sort()).toEqual(["ast_b", "ast_lib"]);
    expect(calls.deleted).toEqual(["ast_frame_old_1", "ast_frame_old_2"]);
    expect([...calls.renamed]).toEqual([["ast_frame_old_1", "ast_frame_new_1"], ["ast_frame_old_2", "ast_frame_new_2"]]);
    expect(result.frames).toBe(2);
  });

  it("fetches a picture from its own address, never from the content's link", async () => {
    const { deps, calls } = setup([
      { id: "ast_bedah", role: "source", type: "image", storageKey: "content/c1/source/bedah.jpg", metadata: { provider: "bedah", sourceUrl: "https://site/a.jpg", importedAt: "x", purged } },
    ]);
    const result = await regenerateContent("c1", deps);
    expect(result.restored).toEqual(["ast_bedah"]);
    expect(calls.downloads).toBe(1);
    expect(calls.put).toEqual(["content/c1/source/bedah.jpg"]);
  });

  it("renders nothing when no file came back", async () => {
    const { deps, calls } = setup([{ id: "ast_up", role: "source", type: "video", storageKey: "content/c1/source/up.mp4", metadata: { purged } }], { sourceUrl: null });
    const result = await regenerateContent("c1", deps);
    expect(result.lost).toEqual(["ast_up"]);
    expect(calls.rendered).toEqual([]);
  });
});

describe("refetchFrom", () => {
  it("names where a source file can come from again", () => {
    expect(refetchFrom({ sourceUrl: "https://x.com/a/status/1" }, { metadata: { importedAt: "x" } })).toBe("link");
    expect(refetchFrom({ sourceUrl: null }, { metadata: { importedFrom: "https://t.co" } })).toBe("imported");
    expect(refetchFrom({ sourceUrl: null }, { metadata: { libraryAssetId: "lib_1" } })).toBe("library");
    expect(refetchFrom({ sourceUrl: "https://x.com/a/status/1" }, { metadata: { provider: "bedah", sourceUrl: "https://site/a.jpg", importedAt: "x" } })).toBe("url");
    expect(refetchFrom({ sourceUrl: "https://x.com/a/status/1" }, { metadata: { fileDigest: "d", uploadedFrom: "editor" } })).toBeNull();
    expect(refetchFrom({ sourceUrl: null }, { metadata: { importedAt: "x" } })).toBeNull();
  });
});

describe("after Setelah tayang (only the video and the render were removed)", () => {
  it("fetches the video and leaves pictures and frames that were kept alone", async () => {
    const { deps, calls } = setup([
      { id: "ast_video", role: "source", type: "video", storageKey: "content/c1/source/clip.mp4", metadata: { importedAt: "x", purged } },
      { id: "ast_photo", role: "source", type: "image", storageKey: "content/c1/source/foto.jpg", metadata: { importedAt: "x" } },
      { id: "ast_frame", role: "frame", type: "image", storageKey: "content/c1/frames/frame-1.jpg", metadata: {} },
    ]);
    expect(await regenerateContent("c1", deps)).toMatchObject({ restored: ["ast_video"], lost: [], frames: 0, renders: 1 });
    expect(calls.put).toEqual(["content/c1/source/clip.mp4"]);
    expect(calls.deleted).toEqual([]);
  });
});
