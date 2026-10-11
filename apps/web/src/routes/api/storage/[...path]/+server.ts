import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import { storageResponse } from "$lib/server/storage-response";
import path from "node:path";

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
};

export const GET: RequestHandler = async ({ params, request }) => {
  const storage = getStorageProvider();
  const filePath = params.path;

  if (!filePath) throw error(400, "File path missing");
  if (!(await storage.exists(filePath))) throw error(404, "File not found");

  const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  const downloadFilename = getDownloadFilename(request);
  const disposition: Record<string, string> = downloadFilename
    ? { "Content-Disposition": `attachment; filename="${downloadFilename.ascii}"; filename*=UTF-8''${downloadFilename.encoded}` }
    : {};

  return storageResponse(storage, filePath, contentType, request.headers.get("range"), disposition);
};

function getDownloadFilename(request: Request): { ascii: string; encoded: string } | null {
  const url = new URL(request.url);
  if (url.searchParams.get("download") !== "1") return null;
  const requested = (url.searchParams.get("filename") || "video.mp4")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const filename = requested || "video.mp4";
  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  const asciiStem = stem
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  const ascii = `${asciiStem || "video"}${ext}`;
  return { ascii, encoded: encodeURIComponent(filename) };
}
