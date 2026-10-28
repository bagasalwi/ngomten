import {
  backoffDelay, fingerprint, FULL_HASH_MAX_BYTES, MAX_ATTEMPTS, nextPartSize, PART_MAX_BYTES, PART_START_BYTES,
  retryableStatus, answerMessage, UploadError, UPLOAD_MESSAGES, type FileFacts,
} from "./plan";
import type { SendRequest, SendResult, Transport } from "./transport";

/**
 * Sending with retries, and files in pieces that resume (POST/GET/PUT/POST /api/uploads, see
 * lib/server/chunked-uploads.ts). Network, timers, hashing and memory come in as `deps`, so the
 * same code runs in the browser and in tests against the server module.
 */
export interface UploadDeps {
  transport: Transport;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** sha256 hex of a blob, or null where the browser cannot hash (no crypto.subtle on plain http). */
  hash?: (blob: Blob) => Promise<string | null>;
  /** Resolves once the device is online again (or right away). */
  online?: (signal?: AbortSignal) => Promise<void>;
  isOnline?: () => boolean;
  /** Upload ids by file, to resume after a reload (localStorage in the browser). */
  memory?: UploadMemory;
  random?: () => number;
  maxAttempts?: number;
  base?: string;
}
export interface UploadMemory { get(key: string): string | null; set(key: string, id: string): void; delete(key: string): void }
export interface ProgressHooks {
  signal?: AbortSignal;
  /** Bytes the server has (or is receiving now) of `total`. */
  onProgress?: (sent: number, total: number) => void;
  /** A short state for the person ("Menunggu koneksi…"), or "" when sending normally. */
  onNotice?: (text: string) => void;
}
export type UploadableFile = Blob & FileFacts & { lastModified?: number };

const cancelled = () => new UploadError(UPLOAD_MESSAGES.cancelled, { cancelled: true });
export const defaultSleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(cancelled());
  const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
  const onAbort = () => { clearTimeout(timer); reject(cancelled()); };
  signal?.addEventListener("abort", onAbort, { once: true });
});

export async function subtleSha256(blob: Blob): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Same-page memory: a File object picked once resumes on "Coba lagi" without any check. */
const sameFile = new WeakMap<Blob, string>();

/**
 * Sends a request, trying again after dropped connections and gateway errors (with backoff, and
 * waiting while the device is offline). Other answers come back as they are.
 */
export async function sendWithRetry(request: SendRequest, deps: UploadDeps, hooks: ProgressHooks = {}): Promise<SendResult> {
  const sleep = deps.sleep || defaultSleep;
  const maxAttempts = deps.maxAttempts ?? MAX_ATTEMPTS;
  for (let attempt = 1; ; attempt++) {
    const result = await deps.transport({ ...request, signal: hooks.signal });
    if (!retryableStatus(result.status)) { hooks.onNotice?.(""); return result; }
    if (attempt >= maxAttempts) return result;
    await pause(attempt, deps, hooks, sleep);
  }
}

async function pause(attempt: number, deps: UploadDeps, hooks: ProgressHooks, sleep: NonNullable<UploadDeps["sleep"]>) {
  if (deps.isOnline && !deps.isOnline()) {
    hooks.onNotice?.(UPLOAD_MESSAGES.offline);
    await deps.online?.(hooks.signal);
  }
  hooks.onNotice?.(UPLOAD_MESSAGES.retrying);
  await sleep(backoffDelay(attempt, deps.random), hooks.signal);
}

const json = (value: unknown) => ({ body: JSON.stringify(value), headers: { "Content-Type": "application/json" } });

/** The server's state of an upload, or null when it is gone (or not this person's). */
async function status(id: string, deps: UploadDeps, hooks: ProgressHooks): Promise<any | null> {
  const result = await sendWithRetry({ method: "GET", url: `${deps.base || ""}/api/uploads/${id}` }, deps, hooks);
  if (result.status === 200) return result.body;
  if (result.status === 404) return null;
  throw new UploadError(UPLOAD_MESSAGES.dropped, { retryable: true, status: result.status });
}

/** A remembered upload this file can continue: same size, same content where it can be checked. */
async function resumable(file: UploadableFile, id: string, fullHash: string | null, trusted: boolean, deps: UploadDeps, hooks: ProgressHooks) {
  const state = await status(id, deps, hooks);
  if (!state || state.used || state.size !== file.size) return null;
  if (trusted) return state;
  if (fullHash && state.sha256) return state.sha256 === fullHash ? state : null;
  // A large file without a whole-file hash: its last piece on the server must match this file.
  if (state.lastPart && deps.hash) {
    const { offset, length, sha256 } = state.lastPart;
    return (await deps.hash(file.slice(offset, offset + length))) === sha256 ? state : null;
  }
  return state.received === 0 ? state : null;
}

/**
 * Sends `file` in pieces and answers its upload id, complete on the server (size and sha256
 * checked). After a dropped connection it asks the server what arrived and continues from there;
 * the same file again (Coba lagi, or picked again after a reload) continues the same upload.
 */
export function sendInParts(file: UploadableFile, deps: UploadDeps, hooks: ProgressHooks = {}): Promise<string> {
  return sendFrom(file, deps, hooks, 0);
}

async function sendFrom(file: UploadableFile, deps: UploadDeps, hooks: ProgressHooks, restarts: number): Promise<string> {
  if (restarts > 2) throw new UploadError(UPLOAD_MESSAGES.failed, { retryable: true });
  const base = deps.base || "";
  const key = fingerprint(file);
  const fullHash = file.size <= FULL_HASH_MAX_BYTES && deps.hash ? await deps.hash(file) : null;
  if (hooks.signal?.aborted) throw cancelled();
  const sleep = deps.sleep || defaultSleep;
  const maxAttempts = deps.maxAttempts ?? MAX_ATTEMPTS;

  let id: string | null = null;
  let state: any = null;
  const remembered = sameFile.get(file) || deps.memory?.get(key) || null;
  if (remembered) {
    state = await resumable(file, remembered, fullHash, sameFile.get(file) === remembered, deps, hooks);
    if (state) id = remembered;
    else deps.memory?.delete(key);
  }
  if (!id) {
    const started = await sendWithRetry({ method: "POST", url: `${base}/api/uploads`, ...json({ name: file.name, type: file.type, size: file.size, ...(fullHash ? { sha256: fullHash } : {}) }) }, deps, hooks);
    if (started.status !== 201 || !started.body?.id) {
      throw new UploadError(answerMessage(started.body, UPLOAD_MESSAGES.failed), { retryable: retryableStatus(started.status), status: started.status });
    }
    id = String(started.body.id);
    state = started.body;
  }
  sameFile.set(file, id);
  deps.memory?.set(key, id);

  const largest = Math.min(PART_MAX_BYTES, Number(state.chunkSize) || PART_MAX_BYTES);
  let partSize = Math.min(PART_START_BYTES, largest);
  let offset = Number(state.received) || 0;
  let attempt = 0;
  hooks.onProgress?.(offset, file.size);
  while (offset < file.size && !state.complete) {
    if (hooks.signal?.aborted) throw cancelled();
    const end = Math.min(file.size, offset + partSize);
    const piece = file.slice(offset, end);
    const pieceHash = deps.hash ? await deps.hash(piece) : null;
    const startedAt = Date.now();
    const from = offset;
    const result = await deps.transport({
      method: "PUT", url: `${base}/api/uploads/${id}`, body: piece, signal: hooks.signal,
      headers: { "Content-Type": "application/octet-stream", "X-Upload-Offset": String(offset), ...(pieceHash ? { "X-Upload-Sha256": pieceHash } : {}) },
      onProgress: (loaded) => hooks.onProgress?.(from + Math.min(loaded, end - from), file.size),
    });
    if (result.status === 200 && typeof result.body?.received === "number") {
      offset = result.body.received;
      attempt = 0;
      partSize = nextPartSize(partSize, { ok: true, elapsedMs: Date.now() - startedAt }, largest);
      hooks.onNotice?.("");
      hooks.onProgress?.(offset, file.size);
      continue;
    }
    // The server holds a different amount (a piece arrived but its answer was lost): go on from there.
    if (result.status === 409 && typeof result.body?.received === "number") {
      offset = result.body.received;
      hooks.onProgress?.(offset, file.size);
      continue;
    }
    // Gone (removed after a day, or never this person's): start again from the beginning once.
    if (result.status === 404) {
      sameFile.delete(file);
      deps.memory?.delete(key);
      hooks.onNotice?.(UPLOAD_MESSAGES.expired);
      return sendFrom(file, deps, hooks, restarts + 1);
    }
    // 422: the piece arrived damaged; like a dropped connection, send it again.
    if (result.status !== 422 && !retryableStatus(result.status)) {
      throw new UploadError(answerMessage(result.body, UPLOAD_MESSAGES.failed), { status: result.status });
    }
    attempt++;
    partSize = nextPartSize(partSize, { ok: false }, largest);
    if (attempt >= maxAttempts) throw new UploadError(UPLOAD_MESSAGES.dropped, { retryable: true, status: result.status });
    await pause(attempt, deps, hooks, sleep);
    // The piece may have arrived even though its answer did not: ask the server.
    const now = await status(id, deps, hooks).catch((error) => { if (error instanceof UploadError && error.cancelled) throw error; return undefined; });
    if (now === null) continue; // 404 is handled by the next PUT
    if (now) offset = Number(now.received) || 0;
  }

  const completed = await sendWithRetry({ method: "POST", url: `${base}/api/uploads/${id}` }, deps, hooks);
  if (completed.status === 200) return id;
  if (completed.status === 409 && typeof completed.body?.received === "number") {
    // Not everything arrived after all: continue from what the server has.
    return sendFrom(file, deps, hooks, restarts + 1);
  }
  // Still reachable later (the connection kept dropping): Coba lagi completes the same upload.
  if (retryableStatus(completed.status)) throw new UploadError(UPLOAD_MESSAGES.dropped, { retryable: true, status: completed.status });
  // Damaged (422, the server dropped it) or gone: Coba lagi sends the file again from the start.
  sameFile.delete(file);
  deps.memory?.delete(key);
  throw new UploadError(answerMessage(completed.body, UPLOAD_MESSAGES.failed), { retryable: completed.status === 422 || completed.status === 404, status: completed.status });
}

/** After the upload was used: nothing left to resume. */
export function forgetUpload(file: UploadableFile, deps: Pick<UploadDeps, "memory">) {
  sameFile.delete(file);
  deps.memory?.delete(fingerprint(file));
}
