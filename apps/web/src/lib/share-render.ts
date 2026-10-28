/**
 * "Simpan / Bagikan": a render's files handed to the phone's share sheet (Simpan ke Foto,
 * Instagram, WhatsApp…) with the Web Share API, or downloaded one by one where a browser cannot
 * share files. The pure parts (which files, under which names, what to do after an error) are
 * here so they can be tested; ShareRenderDialog runs them.
 */
import { renderFileStem } from "./file-names";

export type ShareKind = "video" | "carousel" | "image";
export interface RenderAssetRef { storageKey: string; mimeType: string; type?: string | null }
export interface ShareFile {
  /** Where the bytes come from (fetched for sharing). */
  url: string;
  /** The same file as an attachment (the download fallback). */
  downloadUrl: string;
  name: string;
  type: string;
  role: "video" | "page" | "cover";
}

const extensionOf = (asset: RenderAssetRef) => asset.mimeType === "video/webm" ? "webm"
  : asset.mimeType === "video/mp4" || asset.type === "video" ? "mp4"
  : asset.mimeType === "image/jpeg" ? "jpg" : "png";
const typeOf = (asset: RenderAssetRef, ext: string) => asset.mimeType || (ext === "mp4" ? "video/mp4" : ext === "jpg" ? "image/jpeg" : "image/png");

/** "<judul konten> - <nama output>", as downloads name a render. */
export function shareStem(contentTitle: string | null | undefined, outputName: string | null | undefined, kind: ShareKind): string {
  return renderFileStem(contentTitle, outputName, kind === "video" ? "Video" : "Slide");
}

/**
 * The files to hand over, in order: the video (and its cover when asked), or every page of a
 * carousel ("… 01.png", "… 02.png"), or the one image.
 */
export function buildShareFiles(input: { kind: ShareKind; stem: string; files: RenderAssetRef[]; cover?: RenderAssetRef | null; includeCover?: boolean }): ShareFile[] {
  const file = (asset: RenderAssetRef, name: string, role: ShareFile["role"]): ShareFile => {
    const url = `/api/storage/${asset.storageKey}`;
    return { url, downloadUrl: `${url}?download=1&filename=${encodeURIComponent(name)}`, name, type: typeOf(asset, extensionOf(asset)), role };
  };
  if (input.kind === "video") {
    const video = input.files[0];
    if (!video) return [];
    const list = [file(video, `${input.stem}.${extensionOf(video)}`, "video")];
    if (input.includeCover && input.cover) list.push(file(input.cover, `${input.stem} - cover.${extensionOf(input.cover)}`, "cover"));
    return list;
  }
  const pages = input.kind === "image" ? input.files.slice(0, 1) : input.files;
  return pages.map((asset, index) => file(asset, pages.length > 1 ? `${input.stem} ${String(index + 1).padStart(2, "0")}.${extensionOf(asset)}` : `${input.stem}.${extensionOf(asset)}`, "page"));
}

type NavigatorLike = { vendor?: string; userAgent?: string; canShare?: (data?: ShareData) => boolean };

/**
 * Safari and every iPhone browser (all WebKit): with `text` beside the files the sheet treats the
 * text as one more item and drops "Simpan Gambar/Video", so there the caption goes by clipboard only.
 */
export function isAppleWebKit(nav: NavigatorLike): boolean {
  return /Apple/i.test(nav.vendor || "") || /iPhone|iPad|iPod/.test(nav.userAgent || "");
}

/** What navigator.share receives: the files, and the caption as text where it does not hide "save". */
export function shareDataFor(files: File[], caption: string, apple: boolean): ShareData {
  const text = caption.trim();
  return apple || !text ? { files } : { files, text };
}

/** Whether this browser can share files of these types at all (checked with tiny stand-ins before fetching). */
export function canShareFileTypes(nav: NavigatorLike, types: string[], makeFile: (type: string) => File = (type) => new File([""], `x.${type.split("/")[1] || "bin"}`, { type })): boolean {
  if (typeof nav.canShare !== "function" || !types.length) return false;
  try {
    return nav.canShare({ files: [...new Set(types)].map(makeFile) });
  } catch {
    return false;
  }
}

/**
 * After navigator.share failed: the person closed the sheet (nothing to do), the tap that
 * started it is too old (ask for one more tap: "Bagikan"), or this device will not share these
 * files (download them instead).
 */
export function shareFailure(error: unknown, freshTap: boolean): "cancelled" | "tap-again" | "download" {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  if (name === "AbortError") return "cancelled";
  if (name === "NotAllowedError" && !freshTap) return "tap-again";
  return "download";
}

/** Share right after fetching only while the starting tap still counts (browsers allow ~5 s). */
export const AUTO_SHARE_WITHIN_MS = 3000;
export function shouldShareAtOnce(kind: ShareKind, hasCover: boolean, elapsedMs: number): boolean {
  // A video with a cover waits for the "Sertakan cover" choice.
  return elapsedMs < AUTO_SHARE_WITHIN_MS && !(kind === "video" && hasCover);
}

/** `loaded`/`total` count bytes when every response said its length (`byBytes`), else files. */
export interface FetchProgress { loaded: number; total: number; fraction: number; byBytes: boolean }

/**
 * Fetches the files with progress (bytes when every response says its length, else files done)
 * and gives them back as File objects. Aborting the signal stops every request.
 */
export async function fetchShareFiles(files: ShareFile[], options: { signal?: AbortSignal; onProgress?: (progress: FetchProgress) => void; fetcher?: typeof fetch } = {}): Promise<File[]> {
  const fetcher = options.fetcher ?? fetch;
  const responses = await Promise.all(files.map(async (file) => {
    const response = await fetcher(file.url, { signal: options.signal, credentials: "same-origin" });
    if (!response.ok) throw new Error(`HTTP ${response.status} untuk ${file.name}`);
    return response;
  }));
  const lengths = responses.map((response) => Number(response.headers.get("content-length") || 0));
  const byBytes = lengths.every((length) => length > 0);
  const total = byBytes ? lengths.reduce((sum, length) => sum + length, 0) : files.length;
  const loaded = new Array(files.length).fill(0);
  const report = () => {
    const done = loaded.reduce((sum, value) => sum + value, 0);
    options.onProgress?.({ loaded: done, total, fraction: total ? Math.min(1, done / total) : 0, byBytes });
  };
  report();
  return Promise.all(responses.map(async (response, index) => {
    const chunks: BlobPart[] = [];
    const reader = response.body?.getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value as Uint8Array<ArrayBuffer>);
        if (byBytes) { loaded[index] += value.byteLength; report(); }
      }
    } else chunks.push(await response.blob());
    if (!byBytes) { loaded[index] = 1; report(); }
    return new File(chunks, files[index].name, { type: files[index].type });
  }));
}

/** Downloads each file on its own (never a ZIP): a phone saves them to Files / Downloads. */
export function downloadEach(items: Array<{ href: string; name: string }>, doc: Document = document, gapMs = 350) {
  items.forEach((item, index) => {
    setTimeout(() => {
      const anchor = doc.createElement("a");
      anchor.href = item.href;
      anchor.download = item.name;
      anchor.rel = "noopener";
      doc.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }, index * gapMs);
  });
}

/** "84,2 MB", "740 KB". */
export function byteText(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
