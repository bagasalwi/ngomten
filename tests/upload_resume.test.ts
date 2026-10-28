import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SendRequest, SendResult, Transport } from "../apps/web/src/lib/upload/transport";

/**
 * The browser side of uploads in pieces (lib/upload/resumable.ts) against the server side
 * (lib/server/chunked-uploads.ts), with a transport that can drop connections the way phones do.
 */
let root = "";
let server: typeof import("../apps/web/src/lib/server/chunked-uploads");
let client: typeof import("../apps/web/src/lib/upload/resumable");
let plan: typeof import("../apps/web/src/lib/upload/plan");
const owner = { userId: "usr_a", workspaceId: "ws_a" };
const MB = 1024 * 1024;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "upload-resume-test-"));
  process.env.STORAGE_LOCAL_DIR = root;
  server = await import("../apps/web/src/lib/server/chunked-uploads");
  client = await import("../apps/web/src/lib/upload/resumable");
  plan = await import("../apps/web/src/lib/upload/plan");
});
afterAll(() => rm(root, { recursive: true, force: true }));

type Fault = (request: SendRequest, index: number) => "drop-before" | "drop-after" | "cut" | number | void;

/** Routes requests to the server module; `fault` may drop one before or after the server handled it. */
function fakeServer(fault: Fault = () => undefined) {
  const log: Array<{ method: string; url: string; offset?: number; bytes?: number; result: number }> = [];
  const handle = async (request: SendRequest): Promise<SendResult> => {
    const id = request.url.match(/\/api\/uploads\/(up_[a-z0-9]+)/)?.[1];
    const failed = (error: any) => {
      if (error instanceof server.ChunkedUploadError) return { status: error.status, body: { error: error.message, received: error.received } };
      throw error;
    };
    try {
      if (request.method === "POST" && !id) {
        const body = JSON.parse(String(request.body));
        return { status: 201, body: server.chunkedUploadStatus(await server.createChunkedUpload(owner, body)) };
      }
      if (request.method === "GET") return { status: 200, body: server.chunkedUploadStatus(await server.getChunkedUpload(id!, owner)) };
      if (request.method === "POST") return { status: 200, body: server.chunkedUploadStatus(await server.completeChunkedUpload(id!, owner)) };
      if (request.method === "PUT") {
        const blob = request.body as Blob;
        const meta = await server.appendChunk(id!, owner, Number(request.headers?.["X-Upload-Offset"]), blob.stream(), request.headers?.["X-Upload-Sha256"]);
        request.onProgress?.(blob.size);
        return { status: 200, body: { received: meta.received, size: meta.size } };
      }
      return { status: 405, body: {} };
    } catch (error) {
      return failed(error);
    }
  };
  let index = 0;
  const transport: Transport = async (request) => {
    const current = index++;
    const action = fault(request, current);
    const entry = { method: request.method, url: request.url, offset: request.headers?.["X-Upload-Offset"] ? Number(request.headers["X-Upload-Offset"]) : undefined, bytes: request.body instanceof Blob ? request.body.size : undefined, result: 0 };
    log.push(entry);
    if (action === "drop-before") return { status: 0, body: {} };
    if (typeof action === "number") return { status: action, body: {} };
    if (action === "cut" && request.body instanceof Blob) {
      // Half the piece arrives, then the connection breaks.
      const half = request.body.slice(0, Math.floor(request.body.size / 2));
      const body = new ReadableStream<Uint8Array>({
        async start(controller) { controller.enqueue(new Uint8Array(await half.arrayBuffer())); },
        pull(controller) { controller.error(new Error("aborted")); },
      });
      const id = request.url.match(/(up_[a-z0-9]+)/)![1];
      await server.appendChunk(id, owner, Number(request.headers!["X-Upload-Offset"]), body).catch(() => {});
      return { status: 0, body: {} };
    }
    const result = await handle(request);
    entry.result = result.status;
    return action === "drop-after" ? { status: 0, body: {} } : result;
  };
  return { transport, log };
}

function memory() {
  const map = new Map<string, string>();
  return { map, get: (key: string) => map.get(key) ?? null, set: (key: string, id: string) => void map.set(key, id), delete: (key: string) => void map.delete(key) };
}
const fileOf = (bytes: Uint8Array, name = "video.mp4", lastModified = 1) => new File([bytes], name, { type: "video/mp4", lastModified });
const randomBytes = (size: number) => {
  const bytes = new Uint8Array(size);
  for (let offset = 0; offset < size; offset += 65536) crypto.getRandomValues(bytes.subarray(offset, Math.min(size, offset + 65536)));
  return bytes;
};
const deps = (transport: Transport, extra: Partial<import("../apps/web/src/lib/upload/resumable").UploadDeps> = {}) => ({
  transport, hash: (blob: Blob) => client.subtleSha256(blob), sleep: async () => {}, random: () => 0.5, ...extra,
});
const stored = async (id: string) => new Uint8Array(await (await server.openChunkedUpload(id, owner)).file.arrayBuffer());

describe("uploads in pieces from the browser", () => {
  test("a whole file arrives in pieces, checked by sha256, with progress up to 100%", async () => {
    const bytes = randomBytes(11 * MB + 123);
    const { transport, log } = fakeServer();
    const progress: number[] = [];
    const id = await client.sendInParts(fileOf(bytes), deps(transport), { onProgress: (sent, total) => progress.push(plan.percent(sent, total)) });
    expect(await stored(id)).toEqual(bytes);
    const puts = log.filter((entry) => entry.method === "PUT");
    // 4 MB first, then larger pieces after quick ones, never above 8 MB.
    expect(puts[0].bytes).toBe(4 * MB);
    expect(Math.max(...puts.map((entry) => entry.bytes!))).toBeLessThanOrEqual(8 * MB);
    expect(progress.at(-1)).toBe(100);
    expect((await server.getChunkedUpload(id, owner)).complete).toBe(true);
  });

  test("a piece whose answer is lost is not sent twice: the client asks the server and continues", async () => {
    const bytes = randomBytes(13 * MB);
    const { transport, log } = fakeServer((request, index) => (request.method === "PUT" && index === 2 ? "drop-after" : undefined));
    const id = await client.sendInParts(fileOf(bytes, "lost-answer.mp4"), deps(transport));
    expect(await stored(id)).toEqual(bytes);
    // log: create, PUT 0–4 MB, PUT 4–12 MB (stored, answer lost), status, PUT from 12 MB, complete.
    expect(log[2]).toMatchObject({ method: "PUT", offset: 4 * MB, bytes: 8 * MB, result: 200 });
    expect(log[3].method).toBe("GET");
    expect(log[4]).toMatchObject({ method: "PUT", offset: 12 * MB, bytes: MB });
    expect(log.filter((entry) => entry.method === "PUT")).toHaveLength(3);
  });

  test("a connection cut mid-piece resumes from what the server kept, with a smaller piece", async () => {
    const bytes = randomBytes(10 * MB);
    let cuts = 0;
    const { transport, log } = fakeServer((request) => (request.method === "PUT" && Number(request.headers?.["X-Upload-Offset"]) > 0 && cuts++ < 2 ? "cut" : undefined));
    const notices: string[] = [];
    const id = await client.sendInParts(fileOf(bytes, "cut.mp4"), deps(transport), { onNotice: (text) => notices.push(text) });
    expect(await stored(id)).toEqual(bytes);
    const puts = log.filter((entry) => entry.method === "PUT");
    // 4 MB, then up to 8 MB (6 MB left) cut, then the same offset with 4 MB (cut) and 2 MB pieces.
    expect(puts.slice(0, 4).map((entry) => [entry.offset, entry.bytes])).toEqual([[0, 4 * MB], [4 * MB, 6 * MB], [4 * MB, 4 * MB], [4 * MB, 2 * MB]]);
    expect(notices).toContain(plan.UPLOAD_MESSAGES.retrying);
  });

  test("after too many failures it gives up with a retryable error; Coba lagi (same File) resumes", async () => {
    const bytes = randomBytes(9 * MB);
    const file = fileOf(bytes, "flaky.mp4");
    // Fail after the first piece: every later request drops.
    const firstPiece = fakeServer((request, index) => (index >= 2 ? "drop-before" : undefined));
    const error = await client.sendInParts(file, deps(firstPiece.transport, { maxAttempts: 3 })).catch((failure) => failure);
    expect(error).toBeInstanceOf(plan.UploadError);
    expect(error.retryable).toBe(true);
    expect(error.message).toBe(plan.UPLOAD_MESSAGES.dropped);
    const sentBefore = firstPiece.log.filter((entry) => entry.method === "PUT" && entry.result === 200).reduce((sum, entry) => sum + entry.bytes!, 0);
    expect(sentBefore).toBe(4 * MB);
    // Coba lagi: the same File continues the same upload from 4 MB.
    const { transport, log } = fakeServer();
    const id = await client.sendInParts(file, deps(transport));
    expect(log[0].method).toBe("GET");
    expect(log.filter((entry) => entry.method === "PUT")[0].offset).toBe(4 * MB);
    expect(log.some((entry) => entry.method === "POST" && entry.url === "/api/uploads")).toBe(false);
    expect(await stored(id)).toEqual(bytes);
  });

  test("after a reload the same file picked again resumes (checked by hash); a different file starts over", async () => {
    const bytes = randomBytes(7 * MB);
    const remembered = memory();
    const first = fakeServer((request, index) => (index >= 2 ? "drop-before" : undefined));
    await client.sendInParts(fileOf(bytes, "reload.mp4", 42), deps(first.transport, { memory: remembered, maxAttempts: 2 })).catch(() => {});
    expect(remembered.map.size).toBe(1);
    // A new File object (the page was reloaded) with the same name, size, date and bytes.
    const again = fakeServer();
    const id = await client.sendInParts(fileOf(bytes, "reload.mp4", 42), deps(again.transport, { memory: remembered }));
    expect(again.log.filter((entry) => entry.method === "PUT")[0].offset).toBe(4 * MB);
    expect(await stored(id)).toEqual(bytes);

    // Same name, size and date but other bytes: the stored hash differs, so a new upload starts.
    const other = randomBytes(7 * MB);
    const partial = fakeServer((request, index) => (index >= 2 ? "drop-before" : undefined));
    await client.sendInParts(fileOf(bytes, "swap.mp4", 7), deps(partial.transport, { memory: remembered, maxAttempts: 2 })).catch(() => {});
    const fresh = fakeServer();
    const freshId = await client.sendInParts(fileOf(other, "swap.mp4", 7), deps(fresh.transport, { memory: remembered }));
    expect(fresh.log.filter((entry) => entry.method === "PUT")[0].offset).toBe(0);
    expect(await stored(freshId)).toEqual(other);
  });

  test("a large file without a whole-file hash is matched by its last piece", async () => {
    const bytes = randomBytes(6 * MB);
    const remembered = memory();
    // As for a file over FULL_HASH_MAX_BYTES: pieces are hashed, the whole file is not.
    const piecesOnly = async (blob: Blob) => (blob.size === bytes.length ? null : client.subtleSha256(blob));
    const first = fakeServer((request, index) => (index >= 2 ? "drop-before" : undefined));
    await client.sendInParts(fileOf(bytes, "big.mp4", 9), deps(first.transport, { memory: remembered, maxAttempts: 2, hash: piecesOnly })).catch(() => {});
    const again = fakeServer();
    const id = await client.sendInParts(fileOf(bytes, "big.mp4", 9), deps(again.transport, { memory: remembered, hash: piecesOnly }));
    expect(again.log.filter((entry) => entry.method === "PUT")[0].offset).toBe(4 * MB);
    expect(await stored(id)).toEqual(bytes);
  });

  test("when only the completion keeps dropping, Coba lagi completes the same upload without resending", async () => {
    const bytes = randomBytes(6 * MB);
    const file = fileOf(bytes, "complete.mp4");
    const first = fakeServer((request) => (request.method === "POST" && request.url !== "/api/uploads" ? "drop-before" : undefined));
    const error = await client.sendInParts(file, deps(first.transport, { maxAttempts: 2 })).catch((failure) => failure);
    expect(error.retryable).toBe(true);
    const again = fakeServer();
    const id = await client.sendInParts(file, deps(again.transport));
    expect(again.log.map((entry) => entry.method)).toEqual(["GET", "POST"]);
    expect(await stored(id)).toEqual(bytes);
  });

  test("an upload removed on the server (after a day) starts again from the beginning", async () => {
    const bytes = randomBytes(6 * MB);
    const file = fileOf(bytes, "expired.mp4");
    const first = fakeServer((request, index) => (index >= 2 ? "drop-before" : undefined));
    await client.sendInParts(file, deps(first.transport, { maxAttempts: 2 })).catch(() => {});
    const id = first.log.find((entry) => entry.method === "PUT")!.url.split("/").pop()!;
    await server.discardChunkedUpload(id, owner);
    const again = fakeServer();
    const newId = await client.sendInParts(file, deps(again.transport));
    expect(newId).not.toBe(id);
    expect(await stored(newId)).toEqual(bytes);
  });

  test("refusals are not retried", async () => {
    const { transport, log } = fakeServer((request) => (request.method === "POST" && request.url === "/api/uploads" ? 413 : undefined));
    const error = await client.sendInParts(fileOf(randomBytes(6 * MB), "huge.mp4"), deps(transport)).catch((failure) => failure);
    expect(error.retryable).toBe(false);
    expect(log).toHaveLength(1);
  });

  test("cancelling stops the upload", async () => {
    const controller = new AbortController();
    const { transport } = fakeServer((request) => { if (request.method === "PUT") controller.abort(); });
    const error = await client.sendInParts(fileOf(randomBytes(6 * MB), "cancel.mp4"), deps(transport), { signal: controller.signal }).catch((failure) => failure);
    expect(error.cancelled).toBe(true);
  });
});

describe("small files in one request", () => {
  test("dropped connections and gateway errors are retried, other answers come back", async () => {
    const answers = [0, 502, 0, 201];
    const seen: number[] = [];
    const transport: Transport = async () => { const status = answers.shift()!; seen.push(status); return { status, body: status === 201 ? { asset: { id: "ast_1" } } : {} }; };
    const notices: string[] = [];
    const result = await client.sendWithRetry({ method: "POST", url: "/api/content/c/assets", body: "x" }, deps(transport), { onNotice: (text) => notices.push(text) });
    expect(result).toEqual({ status: 201, body: { asset: { id: "ast_1" } } });
    expect(seen).toEqual([0, 502, 0, 201]);
    expect(notices).toContain(plan.UPLOAD_MESSAGES.retrying);

    let calls = 0;
    const refused = await client.sendWithRetry({ method: "POST", url: "/x" }, deps(async () => { calls++; return { status: 400, body: { message: "Pilih satu file gambar." } }; }));
    expect(refused.status).toBe(400);
    expect(calls).toBe(1);

    let tries = 0;
    const down = await client.sendWithRetry({ method: "POST", url: "/x" }, deps(async () => { tries++; return { status: 0, body: {} }; }, { maxAttempts: 4 }));
    expect(down.status).toBe(0);
    expect(tries).toBe(4);
  });

  test("while offline it waits for the connection before trying again", async () => {
    let online = false;
    const order: string[] = [];
    const transport: Transport = async () => { order.push(online ? "send-online" : "send-offline"); return online ? { status: 200, body: {} } : { status: 0, body: {} }; };
    const result = await client.sendWithRetry({ method: "GET", url: "/x" }, deps(transport, {
      isOnline: () => online,
      online: async () => { order.push("waited"); online = true; },
    }), { onNotice: (text) => text && order.push(text) });
    expect(result.status).toBe(200);
    expect(order).toEqual(["send-offline", plan.UPLOAD_MESSAGES.offline, "waited", plan.UPLOAD_MESSAGES.retrying, "send-online"]);
  });
});
