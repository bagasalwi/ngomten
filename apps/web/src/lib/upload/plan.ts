/**
 * The decisions of lib/upload, kept free of the browser so they can be tested: which images are
 * shrunk and how, which files go in pieces and how big the pieces are, and when to try again.
 */

/** Images are shrunk to this many pixels on the long side (2× a 1080 px post). */
export const MAX_IMAGE_EDGE = 2160;
export const IMAGE_QUALITY = 0.85;
/** Photos for social posts become JPEG (Instagram takes JPEG; WebP would be converted twice). */
export const SOCIAL_JPEG_QUALITY = 0.9;
/** Smaller images are sent as they are: little to save, and logos keep their crisp edges. */
export const SMALL_IMAGE_BYTES = 512 * 1024;
/** Files above this go in pieces (resumable); smaller ones in one request, retried. */
export const PARTS_FROM_BYTES = 5 * 1024 * 1024;
export const PART_MIN_BYTES = 1024 * 1024;
export const PART_START_BYTES = 4 * 1024 * 1024;
export const PART_MAX_BYTES = 8 * 1024 * 1024;
/** Files up to this size get a whole-file sha256 (the browser reads them into memory once). */
export const FULL_HASH_MAX_BYTES = 64 * 1024 * 1024;
/** Tries per request (one piece, a small file, the final step) before asking the person. */
export const MAX_ATTEMPTS = 6;
export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 20_000;

export interface FileFacts { name: string; type: string; size: number }

export class UploadError extends Error {
  /** retryable: the connection or the server had a moment; trying again (resuming) may work. */
  constructor(message: string, readonly options: { retryable?: boolean; cancelled?: boolean; status?: number } = {}) { super(message); }
  get retryable() { return Boolean(this.options.retryable); }
  get cancelled() { return Boolean(this.options.cancelled); }
}

export const UPLOAD_MESSAGES = {
  dropped: "Koneksi terputus saat mengunggah. Coba lagi.",
  offline: "Menunggu koneksi internet…",
  retrying: "Koneksi terputus. Mencoba lagi…",
  cancelled: "Unggahan dibatalkan.",
  failed: "File gagal diunggah. Coba lagi.",
  expired: "Unggahan kedaluwarsa. Mengunggah ulang dari awal…",
} as const;

const HEIC = /\.(heic|heif)$/i;
const isHeic = (file: Pick<FileFacts, "name" | "type">) => /^image\/hei[cf]/i.test(file.type) || HEIC.test(file.name);

/**
 * What to do with an image before sending it:
 *   - "keep": send as it is (GIF and SVG always, anything that is not a photo format, small files);
 *   - "convert": must be re-encoded (HEIC/HEIF: the server takes PNG, JPEG and WebP);
 *   - "shrink": shrink to MAX_IMAGE_EDGE and re-encode, kept only when the result is smaller.
 */
export function imagePlan(file: FileFacts): "keep" | "convert" | "shrink" {
  if (isHeic(file)) return "convert";
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return "keep";
  return file.size > SMALL_IMAGE_BYTES ? "shrink" : "keep";
}

/** The size that fits `maxEdge` on the long side (never larger than the original). */
export function fitSize(width: number, height: number, maxEdge = MAX_IMAGE_EDGE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (!(long > maxEdge)) return { width, height };
  const scale = maxEdge / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export interface Encoding { type: "image/webp" | "image/jpeg" | "image/png"; quality?: number }

/**
 * Encodings to try, in order. Transparent images never become JPEG (PNG is the fallback where
 * the browser cannot write WebP, as Safari); social photos go straight to JPEG.
 */
export function encodings(options: { alpha: boolean; social?: boolean }): Encoding[] {
  if (options.alpha) return [{ type: "image/webp", quality: IMAGE_QUALITY }, { type: "image/png" }];
  if (options.social) return [{ type: "image/jpeg", quality: SOCIAL_JPEG_QUALITY }];
  return [{ type: "image/webp", quality: IMAGE_QUALITY }, { type: "image/jpeg", quality: IMAGE_QUALITY }];
}

/** The re-encoded image wins when it is smaller, or when the original cannot be sent ("convert"). */
export function keepEncoded(plan: "convert" | "shrink", originalBytes: number, encodedBytes: number | null): boolean {
  if (encodedBytes === null || encodedBytes <= 0) return false;
  return plan === "convert" || encodedBytes < originalBytes;
}

const EXTENSIONS: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
/** The file name with the extension of its new type ("IMG_1.HEIC" → "IMG_1.webp"). */
export function renamed(name: string, type: string): string {
  const extension = EXTENSIONS[type];
  if (!extension) return name;
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, "") || "gambar";
  return `${base}.${extension}`;
}

/** Whether a file of this size goes in pieces. */
export const sendsInParts = (bytes: number) => bytes > PARTS_FROM_BYTES;

/**
 * The next piece size: halved after a failure (a weak connection gets small pieces that finish),
 * doubled after a quick piece, smaller again after a slow one. Always within PART_MIN..max.
 */
export function nextPartSize(current: number, result: { ok: boolean; elapsedMs?: number }, max = PART_MAX_BYTES): number {
  const limit = Math.max(PART_MIN_BYTES, Math.min(max, PART_MAX_BYTES));
  let next = current;
  if (!result.ok) next = Math.floor(current / 2);
  else if ((result.elapsedMs ?? Infinity) < 8_000) next = current * 2;
  else if ((result.elapsedMs ?? 0) > 40_000) next = Math.floor(current / 2);
  return Math.min(limit, Math.max(PART_MIN_BYTES, next));
}

/** The pieces of a file from `offset` on with a fixed size (planning, progress and tests). */
export function planParts(size: number, offset: number, partSize: number): Array<{ start: number; end: number }> {
  const parts: Array<{ start: number; end: number }> = [];
  for (let start = Math.max(0, offset); start < size; start += partSize) parts.push({ start, end: Math.min(size, start + partSize) });
  return parts;
}

/** Wait before try `attempt` (1, 2, …): exponential with jitter, capped. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1));
  return Math.round(base * (0.5 + random() / 2));
}

/**
 * Answers worth trying again: no answer (status 0: dropped connection, timeout), timeouts, rate
 * limits and gateway errors (Cloudflare 52x). Not 500: the server read the request and failed.
 */
export function retryableStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 425 || status === 429 || status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 524);
}

/** How long one request may go without progress before it counts as dropped. */
export const STALL_MS = 30_000;
/** How long the server may take to answer once the body is sent (the final step probes videos). */
export const ANSWER_MS = 120_000;

export function percent(sent: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.floor((sent / total) * 100)));
}

/** Identifies the same file picked again (after a reload) for resuming. */
export function fingerprint(file: FileFacts & { lastModified?: number }): string {
  return [file.name, file.size, file.type, file.lastModified ?? 0].join("|");
}

/** The error message of a JSON answer (SvelteKit errors carry `message`, the APIs `error`). */
export function answerMessage(body: unknown, fallback: string): string {
  const value = body && typeof body === "object" ? (body as any).message || (body as any).error : "";
  return typeof value === "string" && value.trim() ? value : fallback;
}
