import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { appendFile, mkdtemp, readdir, rm, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let root = "";
let lib: typeof import("../apps/web/src/lib/server/chunked-uploads");
const owner = { userId: "usr_a", workspaceId: "ws_a" };
const stream = (bytes: Uint8Array) => new Blob([bytes]).stream();
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
/** A body that sends `bytes` and then breaks off, as a phone losing its connection mid-piece. */
const broken = (bytes: Uint8Array) => new ReadableStream<Uint8Array>({
  start(controller) { controller.enqueue(bytes); },
  pull(controller) { controller.error(new Error("aborted")); },
});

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
    expect((await lib.getChunkedUpload(upload.id, { userId: "usr_b", workspaceId: "ws_a" }).catch((error) => error)).status).toBe(404);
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

describe("resuming", () => {
  test("the status says how much arrived; a piece cut off mid-way does not count", async () => {
    const data = crypto.getRandomValues(new Uint8Array(4000));
    const upload = await lib.createChunkedUpload(owner, { name: "v.mp4", type: "video/mp4", size: data.length });
    await lib.appendChunk(upload.id, owner, 0, stream(data.subarray(0, 1500)));
    expect(lib.chunkedUploadStatus(await lib.getChunkedUpload(upload.id, owner))).toMatchObject({ received: 1500, size: 4000, complete: false, used: false, chunkSize: lib.CHUNK_BYTES, lastPart: { offset: 0, length: 1500, sha256: sha(data.subarray(0, 1500)) } });
    // The connection drops after 700 of the next 1500 bytes.
    expect(await lib.appendChunk(upload.id, owner, 1500, broken(data.subarray(1500, 2200))).catch((error) => error)).toBeInstanceOf(Error);
    expect((await lib.getChunkedUpload(upload.id, owner)).received).toBe(1500);
    // Resume from the server's count: the file is whole and nothing is doubled.
    await lib.appendChunk(upload.id, owner, 1500, stream(data.subarray(1500)));
    const done = await lib.completeChunkedUpload(upload.id, owner);
    expect(done.complete).toBe(true);
    expect(done.sha256).toBe(sha(data));
    expect(new Uint8Array(await (await lib.openChunkedUpload(upload.id, owner)).file.arrayBuffer())).toEqual(data);
    // No piece files left behind.
    expect((await readdir(join(root, ".chunked", upload.id))).sort()).toEqual(["data", "meta.json"]);
  });

  test("a piece that does not match its sha256 is refused and not appended", async () => {
    const data = crypto.getRandomValues(new Uint8Array(100));
    const upload = await lib.createChunkedUpload(owner, { name: "a.jpg", type: "image/jpeg", size: 100 });
    const damaged = await lib.appendChunk(upload.id, owner, 0, stream(data), sha(new Uint8Array(100))).catch((error) => error);
    expect(damaged.status).toBe(422);
    expect((await lib.getChunkedUpload(upload.id, owner)).received).toBe(0);
    expect((await lib.appendChunk(upload.id, owner, 0, stream(data), sha(data).toUpperCase())).received).toBe(100);
  });

  test("two copies of the same piece at once: one is appended, the other answers 409 with the count", async () => {
    const data = crypto.getRandomValues(new Uint8Array(2000));
    const upload = await lib.createChunkedUpload(owner, { name: "b.mp4", type: "video/mp4", size: 2000 });
    const results = await Promise.all([0, 1].map(() => lib.appendChunk(upload.id, owner, 0, stream(data.subarray(0, 1000))).then((meta) => meta.received, (error) => error)));
    expect(results.filter((value) => value === 1000)).toHaveLength(1);
    const refused = results.find((value) => value instanceof lib.ChunkedUploadError);
    expect(refused.status).toBe(409);
    expect(refused.received).toBe(1000);
    await lib.appendChunk(upload.id, owner, 1000, stream(data.subarray(1000)));
    expect(new Uint8Array(await (await lib.openChunkedUpload(upload.id, owner)).file.arrayBuffer())).toEqual(data);
  });

  test("bytes past the count (a crash before it was saved) are dropped", async () => {
    const data = crypto.getRandomValues(new Uint8Array(600));
    const upload = await lib.createChunkedUpload(owner, { name: "c.png", type: "image/png", size: 600 });
    await lib.appendChunk(upload.id, owner, 0, stream(data.subarray(0, 300)));
    await appendFile(join(root, ".chunked", upload.id, "data"), data.subarray(300, 450));
    await lib.appendChunk(upload.id, owner, 300, stream(data.subarray(300)));
    expect(new Uint8Array(await (await lib.openChunkedUpload(upload.id, owner)).file.arrayBuffer())).toEqual(data);
  });

  test("completion checks the whole file against the browser's sha256", async () => {
    const data = crypto.getRandomValues(new Uint8Array(500));
    const good = await lib.createChunkedUpload(owner, { name: "d.webp", type: "image/webp", size: 500, sha256: sha(data) });
    await lib.appendChunk(good.id, owner, 0, stream(data));
    expect((await lib.completeChunkedUpload(good.id, owner)).sha256).toBe(sha(data));
    // Completing again is harmless.
    expect((await lib.completeChunkedUpload(good.id, owner)).complete).toBe(true);

    const bad = await lib.createChunkedUpload(owner, { name: "e.webp", type: "image/webp", size: 500, sha256: sha(new Uint8Array(500)) });
    await lib.appendChunk(bad.id, owner, 0, stream(data));
    expect((await lib.completeChunkedUpload(bad.id, owner).catch((error) => error)).status).toBe(422);
    // The damaged upload is gone; the browser starts again.
    expect((await lib.getChunkedUpload(bad.id, owner).catch((error) => error)).status).toBe(404);
    // An unfinished upload cannot complete.
    const short = await lib.createChunkedUpload(owner, { name: "f.mp4", type: "video/mp4", size: 10 });
    expect((await lib.completeChunkedUpload(short.id, owner).catch((error) => error)).received).toBe(0);
  });
});

describe("using an upload", () => {
  test("runs once; the same request again gets the first answer and the file is gone", async () => {
    const data = crypto.getRandomValues(new Uint8Array(256));
    const upload = await lib.createChunkedUpload(owner, { name: "g.png", type: "image/png", size: 256 });
    await lib.appendChunk(upload.id, owner, 0, stream(data));
    let runs = 0;
    const use = async ([opened]: Awaited<ReturnType<typeof lib.openChunkedUpload>>[]) => {
      runs++;
      expect(new Uint8Array(await opened.file.arrayBuffer())).toEqual(data);
      return { status: 201, body: { asset: { id: `ast_${runs}`, createdAt: new Date(0) } } };
    };
    const first = await lib.finishChunkedUploads([upload.id], owner, "content-asset:c1:image", use);
    const again = await lib.finishChunkedUploads([upload.id], owner, "content-asset:c1:image", use);
    expect(runs).toBe(1);
    expect(again).toEqual(first);
    expect(first.body.asset.createdAt).toBe("1970-01-01T00:00:00.000Z");
    expect(lib.chunkedUploadStatus(await lib.getChunkedUpload(upload.id, owner)).used).toBe(true);
    await expect(stat(join(root, ".chunked", upload.id, "data"))).rejects.toThrow();
    // Another use of the same upload is refused.
    expect((await lib.finishChunkedUploads([upload.id], owner, "branding:logo", use).catch((error) => error)).status).toBe(409);
  });

  test("a failing use keeps the files for another try; several uploads keep their order", async () => {
    const a = crypto.getRandomValues(new Uint8Array(64));
    const b = crypto.getRandomValues(new Uint8Array(32));
    const first = await lib.createChunkedUpload(owner, { name: "1.jpg", type: "image/jpeg", size: 64 });
    const second = await lib.createChunkedUpload(owner, { name: "2.jpg", type: "image/jpeg", size: 32 });
    await lib.appendChunk(first.id, owner, 0, stream(a));
    await lib.appendChunk(second.id, owner, 0, stream(b));
    const failed = await lib.finishChunkedUploads([second.id, first.id], owner, "content", async () => { throw new Error("template off"); }).catch((error) => error);
    expect(failed.message).toBe("template off");
    const names = await lib.finishChunkedUploads([second.id, first.id], owner, "content", async (uploads) => uploads.map((upload) => upload.file.name));
    expect(names).toEqual(["2.jpg", "1.jpg"]);
    // Unfinished uploads cannot be used.
    const partial = await lib.createChunkedUpload(owner, { name: "3.jpg", type: "image/jpeg", size: 10 });
    expect((await lib.finishChunkedUploads([partial.id], owner, "content", async () => 1).catch((error) => error)).status).toBe(409);
  });
});

describe("cleanup", () => {
  test("uploads idle for a day are removed, active ones stay", async () => {
    const old = await lib.createChunkedUpload(owner, { name: "old.mp4", type: "video/mp4", size: 100 });
    const fresh = await lib.createChunkedUpload(owner, { name: "new.mp4", type: "video/mp4", size: 100 });
    const dayAgo = (Date.now() - lib.SWEEP_AFTER_MS - 60_000) / 1000;
    await utimes(join(root, ".chunked", old.id, "meta.json"), dayAgo, dayAgo);
    await utimes(join(root, ".chunked", old.id), dayAgo, dayAgo);
    expect(await lib.sweepChunkedUploads()).toBeGreaterThanOrEqual(1);
    expect((await lib.getChunkedUpload(old.id, owner).catch((error) => error)).status).toBe(404);
    expect((await lib.getChunkedUpload(fresh.id, owner)).received).toBe(0);
    // Only 23 hours idle: kept.
    const recent = (Date.now() - 23 * 60 * 60 * 1000) / 1000;
    await utimes(join(root, ".chunked", fresh.id, "meta.json"), recent, recent);
    await lib.sweepChunkedUploads();
    expect((await lib.getChunkedUpload(fresh.id, owner)).id).toBe(fresh.id);
  });
});
