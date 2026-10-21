import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let root = "";
let lib: typeof import("../apps/web/src/lib/server/chunked-uploads");
const owner = { userId: "usr_a", workspaceId: "ws_a" };
const stream = (bytes: Uint8Array) => new Blob([bytes]).stream();

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "chunked-test-"));
  process.env.STORAGE_LOCAL_DIR = root;
  lib = await import("../apps/web/src/lib/server/chunked-uploads");
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("chunked uploads", () => {
  test("pieces are appended in order and reassemble the file", async () => {
    const data = crypto.getRandomValues(new Uint8Array(3000));
    const upload = await lib.createChunkedUpload(owner, { name: "clip.mp4", type: "video/mp4", size: data.length });
    expect(upload.id).toMatch(/^up_[a-z0-9]{24}$/);
    await lib.appendChunk(upload.id, owner, 0, stream(data.subarray(0, 1000)));
    // A retried or out-of-order piece is refused with the amount that has arrived.
    const wrong = await lib.appendChunk(upload.id, owner, 0, stream(data.subarray(0, 1000))).catch((error) => error);
    expect(wrong).toBeInstanceOf(lib.ChunkedUploadError);
    expect(wrong.status).toBe(409);
    expect(wrong.received).toBe(1000);
    const early = await lib.openChunkedUpload(upload.id, owner).catch((error) => error);
    expect(early.status).toBe(409);
    await lib.appendChunk(upload.id, owner, 1000, stream(data.subarray(1000)));
    const { file } = await lib.openChunkedUpload(upload.id, owner);
    expect(file.name).toBe("clip.mp4");
    expect(file.type).toBe("video/mp4");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(data);
    await lib.discardChunkedUpload(upload.id, owner);
    expect((await lib.openChunkedUpload(upload.id, owner).catch((error) => error)).status).toBe(404);
  });

  test("an upload belongs to its person and workspace", async () => {
    const upload = await lib.createChunkedUpload(owner, { name: "a.png", type: "image/png", size: 10 });
    const other = await lib.appendChunk(upload.id, { userId: "usr_b", workspaceId: "ws_a" }, 0, stream(new Uint8Array(10))).catch((error) => error);
    expect(other.status).toBe(404);
    const otherWorkspace = await lib.openChunkedUpload(upload.id, { userId: "usr_a", workspaceId: "ws_b" }).catch((error) => error);
    expect(otherWorkspace.status).toBe(404);
    expect((await lib.openChunkedUpload("../etc", owner).catch((error) => error)).status).toBe(404);
  });

  test("sizes are enforced", async () => {
    expect((await lib.createChunkedUpload(owner, { name: "x", type: "", size: 0 }).catch((error) => error)).status).toBe(400);
    expect((await lib.createChunkedUpload(owner, { name: "x", type: "", size: 10 * 1024 ** 3 }).catch((error) => error)).status).toBe(413);
    const upload = await lib.createChunkedUpload(owner, { name: "x", type: "", size: 5 });
    expect((await lib.appendChunk(upload.id, owner, 0, stream(new Uint8Array(6))).catch((error) => error)).status).toBe(413);
    // The refused piece did not count.
    await lib.appendChunk(upload.id, owner, 0, stream(new Uint8Array(5)));
    expect((await lib.openChunkedUpload(upload.id, owner)).file.size).toBe(5);
  });
});
