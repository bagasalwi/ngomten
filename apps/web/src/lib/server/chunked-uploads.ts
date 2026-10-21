import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, openAsBlob } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Large files in pieces. The site sits behind Cloudflare, which refuses request bodies over
 * 100 MB, so a big file arrives as several PUTs (CHUNK_BYTES each) appended on disk, then a
 * normal request names it by id. An upload belongs to the person and workspace that started it;
 * unfinished or unused uploads are removed after SWEEP_AFTER_MS.
 */
export const CHUNK_BYTES = 16 * 1024 * 1024;
const SWEEP_AFTER_MS = 6 * 60 * 60 * 1000;
const ID = /^up_[a-z0-9]{24}$/;

export const chunkedMaxBytes = () => Math.max(1, Number(process.env.CHUNKED_UPLOAD_MAX_MB) || 500) * 1024 * 1024;

export interface ChunkedUpload { id: string; userId: string; workspaceId: string; name: string; type: string; size: number; received: number; created: number }
export interface Owner { userId: string; workspaceId: string }

export class ChunkedUploadError extends Error {
  constructor(message: string, readonly status: number, readonly received?: number) { super(message); }
}

const root = () => join(process.env.STORAGE_LOCAL_DIR || tmpdir(), ".chunked");
const dir = (id: string) => join(root(), id);

async function readMeta(id: string, owner: Owner): Promise<ChunkedUpload> {
  if (!ID.test(id)) throw new ChunkedUploadError("Unggahan tidak ditemukan.", 404);
  const meta = await readFile(join(dir(id), "meta.json"), "utf8").then((text) => JSON.parse(text) as ChunkedUpload).catch(() => null);
  if (!meta || meta.userId !== owner.userId || meta.workspaceId !== owner.workspaceId) throw new ChunkedUploadError("Unggahan tidak ditemukan.", 404);
  return meta;
}

async function sweep() {
  const now = Date.now();
  for (const name of await readdir(root()).catch(() => [] as string[])) {
    const info = await stat(join(root(), name)).catch(() => null);
    if (info && now - info.mtimeMs > SWEEP_AFTER_MS) await rm(join(root(), name), { recursive: true, force: true });
  }
}

export async function createChunkedUpload(owner: Owner, file: { name: string; type: string; size: number }): Promise<ChunkedUpload> {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new ChunkedUploadError("File kosong.", 400);
  if (file.size > chunkedMaxBytes()) throw new ChunkedUploadError(`File terlalu besar (maksimal ${Math.round(chunkedMaxBytes() / 1024 / 1024)} MB).`, 413);
  await sweep();
  const meta: ChunkedUpload = {
    id: `up_${randomBytes(12).toString("hex")}`,
    ...owner,
    name: String(file.name || "file").replace(/[\\/\0]/g, "_").slice(0, 200),
    type: String(file.type || "application/octet-stream").slice(0, 100),
    size: file.size, received: 0, created: Date.now(),
  };
  await mkdir(dir(meta.id), { recursive: true, mode: 0o700 });
  await writeFile(join(dir(meta.id), "data"), "");
  await writeFile(join(dir(meta.id), "meta.json"), JSON.stringify(meta));
  return meta;
}

/** Appends one piece at `offset` (must equal what has arrived; a repeated piece is answered with the current count). */
export async function appendChunk(id: string, owner: Owner, offset: number, body: ReadableStream<Uint8Array> | null): Promise<ChunkedUpload> {
  const meta = await readMeta(id, owner);
  if (!body) throw new ChunkedUploadError("Potongan kosong.", 400);
  if (offset !== meta.received) throw new ChunkedUploadError("Posisi potongan tidak cocok.", 409, meta.received);
  const piece = join(dir(id), "piece");
  let length = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      length += chunk.length;
      if (length > CHUNK_BYTES || meta.received + length > meta.size) return done(new ChunkedUploadError("Potongan terlalu besar.", 413));
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as any), limit, createWriteStream(piece));
    if (!length) throw new ChunkedUploadError("Potongan kosong.", 400);
    // Only a whole piece reaches the file: an interrupted PUT leaves the count unchanged.
    await pipeline(createReadStream(piece), createWriteStream(join(dir(id), "data"), { flags: "a" }));
  } finally {
    await rm(piece, { force: true });
  }
  meta.received += length;
  await writeFile(join(dir(id), "meta.json"), JSON.stringify(meta));
  return meta;
}

/** A finished upload as a File (read from disk lazily, not copied into memory). */
export async function openChunkedUpload(id: string, owner: Owner): Promise<{ meta: ChunkedUpload; file: File; path: string }> {
  const meta = await readMeta(id, owner);
  if (meta.received !== meta.size) throw new ChunkedUploadError("Unggahan belum selesai.", 409, meta.received);
  const path = join(dir(id), "data");
  const blob = await openAsBlob(path, { type: meta.type });
  return { meta, path, file: new File([blob], meta.name, { type: meta.type }) };
}

export async function discardChunkedUpload(id: string, owner: Owner) {
  await readMeta(id, owner).catch(() => null) && await rm(dir(id), { recursive: true, force: true });
}
