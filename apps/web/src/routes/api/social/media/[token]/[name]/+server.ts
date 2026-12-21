import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import path from "node:path";
import { getStorageProvider } from "@ngomten/storage";
import { readMediaLink } from "@ngomten/publishing";
import { storageResponse } from "$lib/server/storage-response";

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".mp4": "video/mp4", ".mov": "video/quicktime",
};

/**
 * One stored post file for Meta's servers, behind a 2-hour signed link (media-link.ts in
 * @ngomten/publishing). Public route: the signature is the permission. `name` is only there so the
 * URL ends in the file name; the token alone decides which file is served.
 */
export const GET: RequestHandler = async ({ params, request }) => {
  const key = readMediaLink(params.token, new Date());
  if (!key) throw error(404, "File not found");
  const storage = getStorageProvider();
  if (!(await storage.exists(key))) throw error(404, "File not found");
  const contentType = CONTENT_TYPES[path.extname(key).toLowerCase()] || "application/octet-stream";
  return storageResponse(storage, key, contentType, request.headers.get("range"), { "Cache-Control": "private, max-age=0, no-store" });
};
