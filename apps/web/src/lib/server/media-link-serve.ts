import path from "node:path";
import type { StorageProvider } from "@ngomten/storage";
import { readMediaLink } from "@ngomten/publishing";
import { storageResponse } from "./storage-response";

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".mp4": "video/mp4", ".mov": "video/quicktime",
};

/**
 * One stored post file for Meta's servers, behind a 2-hour signed link (media-link.ts in
 * @ngomten/publishing): the signature is the permission. 404 for a bad, expired or unknown link;
 * never cached anywhere. Videos answer range requests.
 */
export async function serveMediaLink(
  token: string, range: string | null, storage: Pick<StorageProvider, "exists" | "getSize" | "getStream">,
  now = new Date(), env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const key = readMediaLink(token, now, env);
  if (!key || !(await storage.exists(key))) return new Response("File not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const contentType = CONTENT_TYPES[path.extname(key).toLowerCase()] || "application/octet-stream";
  return storageResponse(storage, key, contentType, range, { "Cache-Control": "private, max-age=0, no-store" });
}
