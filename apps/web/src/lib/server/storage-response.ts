import { LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { parseByteRange } from "../http-range";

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
  const range = contentType.startsWith("video/") ? parseByteRange(rangeHeader, length) : null;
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
