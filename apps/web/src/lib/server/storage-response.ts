import { LocalStorageProvider, type StorageProvider } from "@ngomten/storage";
import { parseByteRange } from "../http-range";

/**
 * The storage key a /api/storage path names, as the storage provider will read it. SvelteKit hands
 * the route its path already decoded once (decoding again would change keys that contain "%"), so
 * here "." and empty segments are dropped and anything that climbs is refused: "..", a segment
 * that is still an encoded dot ("%2e%2e"), a backslash or a NUL. A privacy check on the result
 * then sees exactly the file that would be served ("uploads/../social/…" and "./social/…" would
 * otherwise reach "social/…" through the provider's own path.normalize).
 */
export function normalizeStorageKey(raw: string | undefined | null): string | null {
  if (!raw || /[\\\u0000]/.test(raw)) return null;
  const segments = raw.split("/").filter((segment) => segment !== "" && segment !== ".");
  if (!segments.length || segments.some((segment) => segment === ".." || /^(?:\.|%2e)+$/i.test(segment))) return null;
  return segments.join("/");
}

/** Preserve lazy local reads and forward remote ranges to the storage provider. */
export async function storageResponse(
  storage: Pick<StorageProvider, "getSize" | "getStream">,
  key: string,
  contentType: string,
  rangeHeader: string | null,
  disposition: Record<string, string> = {},
): Promise<Response> {
  const bunFile = (globalThis as any).Bun?.file as ((path: string) => Blob) | undefined;
  const localFile = storage instanceof LocalStorageProvider && bunFile
    ? bunFile(storage.getAbsoluteFilePath(key)) : undefined;
  const length = localFile?.size ?? await storage.getSize(key);
  // Video and sound play from any point (the editor seeks into a reel's music): both are served in ranges.
  const range = /^(video|audio)\//.test(contentType) ? parseByteRange(rangeHeader, length) : null;
  if (range === "unsatisfiable") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${length}` } });
  const body = localFile
    ? range ? localFile.slice(range.start, range.end + 1) : localFile
    : (await storage.getStream(key, range || undefined)).body;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(range ? range.end - range.start + 1 : length),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      // Uploaded SVGs are served from the app origin: opened directly they must not run scripts.
      ...(contentType === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox" } : {}),
      ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${length}` } : {}),
      ...disposition,
    },
  });
}
