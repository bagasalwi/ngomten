import { writable, type Readable } from "svelte/store";
import { prepareImage } from "./image";
import { answerMessage, PARTS_FROM_BYTES, percent, retryableStatus, sendsInParts, UploadError, UPLOAD_MESSAGES } from "./plan";
import { forgetUpload, sendInParts, sendWithRetry, subtleSha256, type ProgressHooks, type UploadDeps, type UploadMemory } from "./resumable";
import { defaultTransport, type SendResult } from "./transport";

export { UploadError, UPLOAD_MESSAGES, PARTS_FROM_BYTES } from "./plan";

/**
 * Every upload of the app goes through here (editors, paste, brand, Buat konten, Buat post):
 *   - photos are shrunk in the browser first (image.ts: 2160 px, WebP/JPEG, only when smaller);
 *   - files over PARTS_FROM_BYTES go in pieces that resume after a dropped connection
 *     (resumable.ts + /api/uploads), smaller ones in one request; both are retried;
 *   - the endpoints take either way and answer the same, so callers get the same JSON as before;
 *   - progress shows in the upload tray (UploadTray.svelte, in the root layout). When an upload
 *     still fails, it waits there with "Coba lagi" (resumes) and "Batal" (the caller gets
 *     "Unggahan dibatalkan."); the caller's own "Mengunggah…" state lasts until then;
 *   - the browser asks before leaving the page while anything is uploading.
 */

export interface UploadItem {
  key: number;
  name: string;
  phase: "preparing" | "sending" | "failed";
  percent: number;
  /** "Menunggu koneksi internet…", "Koneksi terputus. Mencoba lagi…", or "". */
  notice: string;
  error: string;
  /** Shown after a moment (quick uploads never flash) or as soon as something goes wrong. */
  visible: boolean;
}

const items = writable<UploadItem[]>([]);
export const uploadTray: Readable<UploadItem[]> = { subscribe: items.subscribe };
const controls = new Map<number, { retry: () => void; cancel: () => void }>();
let nextKey = 1;
let running = 0;

export const retryUpload = (key: number) => controls.get(key)?.retry();
export const cancelUpload = (key: number) => controls.get(key)?.cancel();

const SHOW_AFTER_MS = 700;
const patch = (key: number, next: Partial<UploadItem>) => items.update((list) => list.map((item) => (item.key === key ? { ...item, ...next } : item)));
const remove = (key: number) => { items.update((list) => list.filter((item) => item.key !== key)); controls.delete(key); };

function onBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}
function busy(delta: number) {
  running = Math.max(0, running + delta);
  if (typeof window === "undefined") return;
  if (running === 1 && delta > 0) window.addEventListener("beforeunload", onBeforeUnload);
  if (running === 0) window.removeEventListener("beforeunload", onBeforeUnload);
}

/** Uploads in progress (also those waiting for "Coba lagi"). */
export const uploadsRunning = () => running;

const MEMORY_KEY = "ngomten.uploads";
const MEMORY_MS = 20 * 60 * 60 * 1000;
/** Upload ids by file in localStorage, so a file picked again after a reload resumes (the server keeps pieces 24 hours). */
const localMemory: UploadMemory = {
  get(key) {
    const entry = readMemory()[key];
    return entry && Date.now() - entry.at < MEMORY_MS ? entry.id : null;
  },
  set(key, id) { writeMemory({ ...readMemory(), [key]: { id, at: Date.now() } }); },
  delete(key) { const all = readMemory(); delete all[key]; writeMemory(all); },
};
function readMemory(): Record<string, { id: string; at: number }> {
  try { return JSON.parse(localStorage.getItem(MEMORY_KEY) || "{}") || {}; } catch { return {}; }
}
function writeMemory(all: Record<string, { id: string; at: number }>) {
  const fresh = Object.fromEntries(Object.entries(all).filter(([, entry]) => Date.now() - entry.at < MEMORY_MS).slice(-50));
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify(fresh)); } catch { /* private mode: resume within the page only */ }
}

const waitOnline = (signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (typeof navigator === "undefined" || navigator.onLine !== false) return resolve();
  const done = () => { window.removeEventListener("online", done); signal?.removeEventListener("abort", done); clearTimeout(timer); resolve(); };
  const timer = setTimeout(done, 120_000);
  window.addEventListener("online", done);
  signal?.addEventListener("abort", done);
});

const deps = (): UploadDeps => ({
  transport: defaultTransport,
  hash: subtleSha256,
  isOnline: () => typeof navigator === "undefined" || navigator.onLine !== false,
  online: waitOnline,
  memory: localMemory,
});

/**
 * Runs an upload with a tray entry. A failure worth retrying waits in the tray (the promise stays
 * pending) until "Coba lagi" runs it again or "Batal" rejects it; other failures reject at once.
 * With `tray: false` the caller shows progress and failures itself (the promise rejects).
 */
function tracked<T>(name: string, run: (hooks: Required<Pick<ProgressHooks, "onProgress" | "onNotice">> & { signal: AbortSignal; preparing: () => void }) => Promise<T>, options: { tray?: boolean } = {}): Promise<T> {
  const key = nextKey++;
  const tray = options.tray !== false;
  if (tray) items.update((list) => [...list, { key, name, phase: "preparing", percent: 0, notice: "", error: "", visible: false }]);
  busy(1);
  return new Promise<T>((resolve, reject) => {
    let controller = new AbortController();
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      busy(-1);
      remove(key);
      finish();
    };
    const attempt = async () => {
      controller = new AbortController();
      const shown = setTimeout(() => patch(key, { visible: true }), SHOW_AFTER_MS);
      patch(key, { phase: "preparing", error: "", notice: "" });
      try {
        const value = await run({
          signal: controller.signal,
          preparing: () => patch(key, { phase: "preparing" }),
          onProgress: (sent, total) => patch(key, { phase: "sending", percent: percent(sent, total) }),
          onNotice: (notice) => patch(key, notice ? { notice, visible: true } : { notice }),
        });
        settle(() => resolve(value));
      } catch (error) {
        const failure = error instanceof UploadError ? error : new UploadError(UPLOAD_MESSAGES.dropped, { retryable: true });
        if (controller.signal.aborted || failure.cancelled) settle(() => reject(new UploadError(UPLOAD_MESSAGES.cancelled, { cancelled: true })));
        else if (tray && failure.retryable) patch(key, { phase: "failed", error: failure.message, notice: "", visible: true });
        else settle(() => reject(failure));
      } finally {
        clearTimeout(shown);
      }
    };
    controls.set(key, {
      retry: () => void attempt(),
      cancel: () => {
        controller.abort();
        settle(() => reject(new UploadError(UPLOAD_MESSAGES.cancelled, { cancelled: true })));
      },
    });
    void attempt();
  });
}

const prepared = { app: new WeakMap<File, Promise<File>>(), social: new WeakMap<File, Promise<File>>() };
/** The file as it will be sent (photos shrunk); the same File gives the same result, so a retry resumes. */
export function prepareUpload(file: File, options: { social?: boolean } = {}): Promise<File> {
  const cache = options.social ? prepared.social : prepared.app;
  let ready = cache.get(file);
  if (!ready) {
    ready = prepareImage(file, options).catch(() => file);
    cache.set(file, ready);
  }
  return ready;
}

interface Destination {
  url: string;
  /** The one-request body (multipart or the raw file). */
  direct: (file: File) => FormData | Blob;
  /** The JSON naming a file sent in pieces. */
  pieced: (uploadId: string) => Record<string, unknown>;
  social?: boolean;
  /** A message when the prepared file breaks a limit (checked before sending). */
  check?: (file: File) => string | null;
  failure: string;
}

async function upload<T>(original: File, destination: Destination, options: { tray?: boolean; onProgress?: (percent: number) => void } = {}): Promise<T> {
  return tracked<T>(original.name || "File", async (hooks) => {
    hooks.preparing();
    const file = await prepareUpload(original, { social: destination.social });
    const problem = destination.check?.(file);
    if (problem) throw new UploadError(problem);
    const context = deps();
    const progress: ProgressHooks = {
      signal: hooks.signal,
      onNotice: hooks.onNotice,
      onProgress: (sent, total) => { hooks.onProgress(sent, total); options.onProgress?.(percent(sent, total)); },
    };
    let result: SendResult;
    if (sendsInParts(file.size)) {
      const id = await sendInParts(file, context, progress);
      result = await sendWithRetry({ method: "POST", url: destination.url, body: JSON.stringify(destination.pieced(id)), headers: { "Content-Type": "application/json" } }, context, progress);
      // Used (or refused for good): nothing left to resume.
      if (!retryableStatus(result.status)) forgetUpload(file, context);
    } else {
      progress.onProgress?.(0, file.size);
      result = await sendWithRetry({ method: "POST", url: destination.url, body: destination.direct(file), onProgress: (loaded) => progress.onProgress?.(Math.min(loaded, file.size), file.size) }, context, progress);
    }
    if (result.status >= 200 && result.status < 300) return result.body as T;
    throw new UploadError(answerMessage(result.body, destination.failure), { retryable: retryableStatus(result.status), status: result.status });
  }, options);
}

/**
 * A media file into a content's assets (role "source"): images, and with accept "video" videos too;
 * with accept "audio" only sound (role "music").
 * Answers { asset, reused } as POST /api/content/[id]/assets does.
 */
export async function uploadContentAsset(contentId: string, file: File, options: { accept?: "video" | "audio"; failure?: string; limits?: (file: File) => string | null } = {}): Promise<{ asset: any; reused: boolean }> {
  const failure = options.failure || (options.accept === "video" ? "Media gagal diunggah." : "Gagal mengunggah gambar.");
  const body = await upload<{ asset: any; reused: boolean }>(file, {
    url: `/api/content/${encodeURIComponent(contentId)}/assets`,
    direct: (ready) => {
      const form = new FormData();
      form.append("file", ready);
      if (options.accept) form.append("accept", options.accept);
      return form;
    },
    pieced: (uploadId) => ({ uploadId, ...(options.accept ? { accept: options.accept } : {}) }),
    check: options.limits,
    failure,
  });
  if (!body?.asset) throw new UploadError(failure);
  return body;
}

/** A file for Pustaka (Aset): an image or a video the workspace keeps for reuse. Answers { asset, reused } as POST /api/library does. */
export async function uploadLibraryFile(file: File, options: { folder?: string | null; failure?: string } = {}): Promise<{ asset: any; reused: boolean }> {
  const failure = options.failure || "File gagal diunggah.";
  const body = await upload<{ asset: any; reused: boolean }>(file, {
    url: "/api/library",
    direct: (ready) => {
      const form = new FormData();
      form.append("file", ready);
      if (options.folder) form.append("folder", options.folder);
      return form;
    },
    pieced: (uploadId) => ({ uploadId, ...(options.folder ? { folder: options.folder } : {}) }),
    failure,
  });
  if (!body?.asset) throw new UploadError(failure);
  return body;
}

/** A branding image (logo, footer, partner logo…). Answers { url, storageKey, … } as POST /api/branding/upload does. */
export async function uploadBrandingImage(file: File, category: string, options: { failure?: string } = {}): Promise<{ url: string; storageKey: string; filename: string; contentType: string }> {
  const failure = options.failure || "Gagal mengunggah gambar.";
  const body = await upload<any>(file, {
    url: "/api/branding/upload",
    direct: (ready) => {
      const form = new FormData();
      form.append("file", ready);
      form.append("category", category);
      return form;
    },
    pieced: (uploadId) => ({ uploadId, category }),
    failure,
  });
  if (!body?.storageKey) throw new UploadError(failure);
  return body;
}

/** A media file for a social post (Buat post). Answers { upload } as POST /api/social/uploads does. */
export function uploadSocialMedia(file: File, options: { onProgress?: (percent: number) => void } = {}): Promise<{ upload: any }> {
  return upload<{ upload: any }>(file, {
    url: "/api/social/uploads",
    direct: (ready) => ready,
    pieced: (uploadId) => ({ uploadId }),
    social: true,
    failure: "File gagal diunggah.",
  }, options);
}

/**
 * The files of Buat konten, ready for the form: photos shrunk first. When they add up to more
 * than PARTS_FROM_BYTES every file goes in pieces (in order; the form names them by id as
 * `sourceUploads`), otherwise they ride in the form itself. The page shows progress and failures
 * itself; "Coba lagi" there resumes.
 */
export async function prepareSourceFiles(files: File[]): Promise<File[]> {
  return Promise.all(files.map((file) => prepareUpload(file)));
}
export const sourceFilesInParts = (files: Array<{ size: number }>) => files.reduce((total, file) => total + file.size, 0) > PARTS_FROM_BYTES;

export async function uploadSourceParts(files: File[], onProgress?: (percent: number, notice: string) => void): Promise<string[]> {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return tracked(`${files.length} file`, async (hooks) => {
    const context = deps();
    const ids: string[] = [];
    let done = 0;
    let notice = "";
    for (const file of files) {
      const id = await sendInParts(file, context, {
        signal: hooks.signal,
        onNotice: (text) => { notice = text; onProgress?.(percent(done, total), notice); },
        onProgress: (sent) => onProgress?.(percent(done + sent, total), notice),
      });
      ids.push(id);
      done += file.size;
    }
    return ids;
  }, { tray: false });
}

/** After the form that used these pieces succeeded: nothing to resume any more. */
export function forgetSourceParts(files: File[]) {
  for (const file of files) forgetUpload(file, { memory: localMemory });
}

/**
 * Posts a form with retries after dropped connections (Buat konten's last step). Answers
 * { status, body }; status 0 means the connection kept dropping.
 */
export function postWithRetry(url: string, body: FormData | string, options: { json?: boolean; onProgress?: (percent: number) => void; signal?: AbortSignal } = {}): Promise<SendResult> {
  busy(1);
  const total = body instanceof FormData ? Array.from(body.values()).reduce((sum, value) => sum + (value instanceof Blob ? value.size : 0), 0) : 0;
  return sendWithRetry(
    { method: "POST", url, body, headers: options.json ? { "Content-Type": "application/json" } : undefined, onProgress: total ? (loaded) => options.onProgress?.(percent(loaded, total)) : undefined },
    deps(),
    { signal: options.signal },
  ).finally(() => busy(-1));
}
