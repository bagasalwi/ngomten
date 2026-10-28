import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, openAsBlob } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Files in pieces, resumable. The site sits behind Cloudflare (100 MB per request, ~100 s), and
 * phones drop their connection, so a file arrives as several PUTs (up to CHUNK_BYTES each) appended
 * on disk, then a normal request names it by id:
 *   - POST /api/uploads              start: { name, type, size, sha256? } → id
 *   - GET  /api/uploads/[id]         how much has arrived (resume from there after a drop)
 *   - PUT  /api/uploads/[id]         one piece at X-Upload-Offset (X-Upload-Sha256 checked)
 *   - POST /api/uploads/[id]         complete: size and sha256 checked
 * An upload belongs to the person and workspace that started it. The request that uses it runs
 * through finishChunkedUploads(): once, and a repeat (its answer was lost) gets the same answer.
 * Unfinished or unused uploads are removed after SWEEP_AFTER_MS without activity.
 */
export const CHUNK_BYTES = 16 * 1024 * 1024;
export const SWEEP_AFTER_MS = 24 * 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;
const ID = /^up_[a-z0-9]{24}$/;
const SHA256 = /^[a-f0-9]{64}$/;

export const chunkedMaxBytes = () => Math.max(1, Number(process.env.CHUNKED_UPLOAD_MAX_MB) || 500) * 1024 * 1024;

export interface ChunkedPart { offset: number; length: number; sha256: string }
export interface ChunkedUpload {
  id: string; userId: string; workspaceId: string; name: string; type: string; size: number; received: number;
  created: number; updated?: number;
  /** The whole file's sha256 as the browser computed it (optional; checked at completion). */
  expected?: string;
  /** Set at completion: the stored file's sha256. */
  sha256?: string;
  complete?: boolean;
  /** The last piece that arrived, so a browser resuming after a reload can check it holds the same file. */
  lastPart?: ChunkedPart;
  /** The request that used the file and its answer (the file itself is gone then). */
  used?: { purpose: string; key: string; result: unknown };
}
export interface Owner { userId: string; workspaceId: string }
export interface ChunkedUploadStatus { id: string; name: string; type: string; size: number; received: number; chunkSize: number; complete: boolean; used: boolean; sha256?: string; lastPart?: ChunkedPart }
export interface OpenedChunkedUpload { meta: ChunkedUpload; file: File; path: string }

export class ChunkedUploadError extends Error {
  constructor(message: string, readonly status: number, readonly received?: number) { super(message); }
}

const root = () => join(process.env.STORAGE_LOCAL_DIR || tmpdir(), ".chunked");
const dir = (id: string) => join(root(), id);
const dataPath = (id: string) => join(dir(id), "data");
const notFound = () => new ChunkedUploadError("Unggahan tidak ditemukan.", 404);

/** One operation at a time per upload (appending, completing, using); a slow piece still arriving does not hold it. */
const locks = new Map<string, Promise<void>>();
async function withLock<T>(id: string, run: () => Promise<T>): Promise<T> {
  const previous = locks.get(id) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const tail = previous.then(() => gate);
  locks.set(id, tail);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (locks.get(id) === tail) locks.delete(id);
  }
}
async function withLocks<T>(ids: string[], run: () => Promise<T>): Promise<T> {
  const [first, ...rest] = [...new Set(ids)].sort();
  return first ? withLock(first, () => withLocks(rest, run)) : run();
}

async function readMeta(id: string, owner: Owner): Promise<ChunkedUpload> {
  if (!ID.test(id)) throw notFound();
  const meta = await readFile(join(dir(id), "meta.json"), "utf8").then((text) => JSON.parse(text) as ChunkedUpload).catch(() => null);
  if (!meta || meta.userId !== owner.userId || meta.workspaceId !== owner.workspaceId) throw notFound();
  return meta;
}

/** Replaces meta.json in one step (a crash never leaves half a file). */
async function writeMeta(meta: ChunkedUpload) {
  meta.updated = Date.now();
  const temporary = join(dir(meta.id), `meta.${randomBytes(4).toString("hex")}.tmp`);
  await writeFile(temporary, JSON.stringify(meta));
  await rename(temporary, join(dir(meta.id), "meta.json"));
}

export function chunkedUploadStatus(meta: ChunkedUpload): ChunkedUploadStatus {
  return {
    id: meta.id, name: meta.name, type: meta.type, size: meta.size, received: meta.received, chunkSize: CHUNK_BYTES,
    complete: Boolean(meta.complete), used: Boolean(meta.used),
    ...(meta.sha256 || meta.expected ? { sha256: meta.sha256 || meta.expected } : {}),
    ...(meta.lastPart ? { lastPart: meta.lastPart } : {}),
  };
}

/** Removes uploads with no activity for SWEEP_AFTER_MS (started and never finished, or never used). */
export async function sweepChunkedUploads(now = Date.now()): Promise<number> {
  lastSweep = now;
  let removed = 0;
  for (const name of await readdir(root()).catch(() => [] as string[])) {
    if (locks.has(name)) continue;
    const info = await stat(join(root(), name, "meta.json")).catch(() => stat(join(root(), name)).catch(() => null));
    if (info && now - info.mtimeMs > SWEEP_AFTER_MS) {
      await rm(join(root(), name), { recursive: true, force: true });
      removed++;
    }
  }
  return removed;
}
let lastSweep = 0;
/** At most hourly, from the upload requests themselves (no separate job needed). */
function sweepNow() {
  if (Date.now() - lastSweep > SWEEP_EVERY_MS) void sweepChunkedUploads().catch(() => {});
}

export async function createChunkedUpload(owner: Owner, file: { name: string; type: string; size: number; sha256?: string }): Promise<ChunkedUpload> {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new ChunkedUploadError("File kosong.", 400);
  if (file.size > chunkedMaxBytes()) throw new ChunkedUploadError(`File terlalu besar (maksimal ${Math.round(chunkedMaxBytes() / 1024 / 1024)} MB).`, 413);
  sweepNow();
  const expected = String(file.sha256 || "").toLowerCase();
  const meta: ChunkedUpload = {
    id: `up_${randomBytes(12).toString("hex")}`,
    ...owner,
    name: String(file.name || "file").replace(/[\\/\0]/g, "_").slice(0, 200),
    type: String(file.type || "application/octet-stream").slice(0, 100),
    size: file.size, received: 0, created: Date.now(),
    ...(SHA256.test(expected) ? { expected } : {}),
  };
  await mkdir(dir(meta.id), { recursive: true, mode: 0o700 });
  await writeFile(dataPath(meta.id), "");
  await writeMeta(meta);
  return meta;
}

/** How much of an upload has arrived (the browser resumes from `received`). */
export async function getChunkedUpload(id: string, owner: Owner): Promise<ChunkedUpload> {
  sweepNow();
  return readMeta(id, owner);
}

/**
 * Appends one piece at `offset`, which must equal what has arrived (otherwise 409 with that
 * amount, so the browser continues from there). With `sha256` the piece must match it (422).
 * Only a whole piece reaches the file: an interrupted PUT leaves the count unchanged.
 */
export async function appendChunk(id: string, owner: Owner, offset: number, body: ReadableStream<Uint8Array> | null, sha256?: string | null): Promise<ChunkedUpload> {
  const meta = await readMeta(id, owner);
  sweepNow();
  if (meta.used || (meta.complete && offset >= meta.size)) return meta;
  if (!body) throw new ChunkedUploadError("Potongan kosong.", 400);
  if (offset !== meta.received) throw new ChunkedUploadError("Posisi potongan tidak cocok.", 409, meta.received);
  const piece = join(dir(id), `piece-${randomBytes(6).toString("hex")}`);
  const hash = createHash("sha256");
  let length = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      length += chunk.length;
      if (length > CHUNK_BYTES || offset + length > meta.size) return done(new ChunkedUploadError("Potongan terlalu besar.", 413));
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as any), limit, createWriteStream(piece));
    if (!length) throw new ChunkedUploadError("Potongan kosong.", 400);
    const digest = hash.digest("hex");
    if (sha256 && digest !== sha256.toLowerCase()) throw new ChunkedUploadError("Potongan file rusak saat dikirim.", 422, meta.received);
    return await withLock(id, async () => {
      const current = await readMeta(id, owner);
      if (current.used || current.complete || offset !== current.received) throw new ChunkedUploadError("Posisi potongan tidak cocok.", 409, current.received);
      // Bytes past `received` (a crash between appending and saving the count) are not part of the file.
      await truncate(dataPath(id), current.received);
      await pipeline(createReadStream(piece), createWriteStream(dataPath(id), { flags: "a" }));
      current.received += length;
      current.lastPart = { offset, length, sha256: digest };
      await writeMeta(current);
      return current;
    });
  } finally {
    await rm(piece, { force: true });
  }
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Checks a fully arrived upload (size on disk, sha256 when the browser sent one) and marks it complete. */
async function completeUnlocked(meta: ChunkedUpload): Promise<ChunkedUpload> {
  if (meta.used) throw new ChunkedUploadError("Unggahan ini sudah dipakai. Pilih file lagi.", 409);
  if (meta.complete) return meta;
  if (meta.received !== meta.size) throw new ChunkedUploadError("Unggahan belum selesai.", 409, meta.received);
  const onDisk = (await stat(dataPath(meta.id)).catch(() => null))?.size ?? -1;
  if (onDisk > meta.size) await truncate(dataPath(meta.id), meta.size);
  else if (onDisk < meta.size) {
    // The count ran ahead of the file (should not happen): resume from what is really there.
    meta.received = Math.max(0, onDisk);
    meta.lastPart = undefined;
    await writeMeta(meta);
    throw new ChunkedUploadError("Unggahan belum lengkap.", 409, meta.received);
  }
  const digest = await hashFile(dataPath(meta.id));
  if (meta.expected && digest !== meta.expected) {
    await rm(dir(meta.id), { recursive: true, force: true });
    throw new ChunkedUploadError("File rusak saat diunggah. Unggah ulang.", 422);
  }
  meta.sha256 = digest;
  meta.complete = true;
  await writeMeta(meta);
  return meta;
}

export async function completeChunkedUpload(id: string, owner: Owner): Promise<ChunkedUpload> {
  await readMeta(id, owner);
  return withLock(id, async () => completeUnlocked(await readMeta(id, owner)));
}

async function openUnlocked(meta: ChunkedUpload): Promise<OpenedChunkedUpload> {
  const done = await completeUnlocked(meta);
  const path = dataPath(done.id);
  const blob = await openAsBlob(path, { type: done.type });
  return { meta: done, path, file: new File([blob], done.name, { type: done.type }) };
}

/** A finished upload as a File (read from disk lazily, not copied into memory); completes it first. */
export async function openChunkedUpload(id: string, owner: Owner): Promise<OpenedChunkedUpload> {
  await readMeta(id, owner);
  return withLock(id, async () => openUnlocked(await readMeta(id, owner)));
}

/**
 * Runs `use` with finished uploads once (completing them first), then keeps only its answer: the
 * file is removed, and the same request again (same uploads, same `purpose`; a retry whose answer
 * was lost) gets that answer without running twice. A failing `use` keeps the files for a retry.
 * The answer must be JSON.
 */
export async function finishChunkedUploads<T>(ids: string[], owner: Owner, purpose: string, use: (uploads: OpenedChunkedUpload[]) => Promise<T>): Promise<T> {
  if (!ids.length) throw notFound();
  const key = ids.join(",");
  for (const id of ids) await readMeta(id, owner);
  return withLocks(ids, async () => {
    const metas = await Promise.all(ids.map((id) => readMeta(id, owner)));
    if (metas.every((meta) => meta.used?.purpose === purpose && meta.used.key === key)) return metas[0].used!.result as T;
    const opened: OpenedChunkedUpload[] = [];
    for (const meta of metas) opened.push(await openUnlocked(meta));
    const result = JSON.parse(JSON.stringify(await use(opened)));
    for (const meta of metas) {
      meta.used = { purpose, key, result };
      await writeMeta(meta);
      await rm(dataPath(meta.id), { force: true });
    }
    return result as T;
  });
}

export async function discardChunkedUpload(id: string, owner: Owner) {
  if (await readMeta(id, owner).catch(() => null)) await withLock(id, () => rm(dir(id), { recursive: true, force: true }));
}
