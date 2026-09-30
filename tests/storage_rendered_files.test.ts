import { afterEach, describe, expect, it } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { LocalStorageProvider } from "../packages/storage/src";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })));
});

async function createStorage() {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-rendered-storage-"));
  temporaryDirectories.push(baseDir);
  return { baseDir, storage: new LocalStorageProvider(baseDir) };
}

describe("LocalStorageProvider.listRenderedFiles", () => {
  it("lists tracked and orphan render files without including source or other local assets", async () => {
    const { baseDir, storage } = await createStorage();
    const files: Record<string, string> = {
      "renders/out_1/rnd_1/slide-001.png": "slide",
      "content/cnt_1/outputs/out_1/carousel/slide-01.png": "carousel",
      "content/cnt_1/outputs/out_1/video/render-v1.mp4": "video",
      "content/cnt_1/source/original.mp4": "source",
      "content/cnt_1/assets/cover.png": "asset",
      "content/cnt_1/outputs/out_1/preview.png": "preview",
    };

    for (const [key, contents] of Object.entries(files)) {
      const filePath = path.join(baseDir, key);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, contents);
    }

    const renderedFiles = await storage.listRenderedFiles();
    const byKey = new Map(renderedFiles.map((file) => [file.storageKey, file.size]));

    expect([...byKey.keys()].sort()).toEqual([
      "content/cnt_1/outputs/out_1/carousel/slide-01.png",
      "content/cnt_1/outputs/out_1/video/render-v1.mp4",
      "renders/out_1/rnd_1/slide-001.png",
    ]);
    expect(byKey.get("renders/out_1/rnd_1/slide-001.png")).toBe(Buffer.byteLength("slide"));
  });

  it("returns an empty list when no render folders exist", async () => {
    const { storage } = await createStorage();

    expect(await storage.listRenderedFiles()).toEqual([]);
  });
});
