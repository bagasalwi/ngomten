import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyStoredMediaToFile } from "../apps/video-renderer/src/source-file";

test("renderer consumes the storage stream body without buffering an object", async () => {
  const directory = await mkdtemp(join(tmpdir(), "render-source-"));
  try {
    const file = join(directory, "source.mp4");
    await copyStoredMediaToFile({ getStream: async () => ({ body: new Blob(["video bytes"]).stream(), size: 11 }) }, "source.mp4", file);
    expect(await readFile(file, "utf8")).toBe("video bytes");
    await expect(copyStoredMediaToFile({ getStream: async () => { throw new Error("S3 unavailable"); } }, "missing", file)).rejects.toThrow("S3 unavailable");
  } finally { await rm(directory, { recursive: true, force: true }); }
});
