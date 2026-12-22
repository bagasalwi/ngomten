import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@ngomten/storage";
import { db, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";
import { normalizeStorageKey, storageResponse } from "$lib/server/storage-response";
import path from "node:path";

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
  // Musik latar of a reel (config.audio.music), played by the editor's preview.
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".flac": "audio/flac",
};

export const GET: RequestHandler = async ({ params, request, locals }) => {
  const storage = getStorageProvider();
  if (!params.path) throw error(400, "File path missing");
  // Normalised first (decoded, "./" dropped, ".." refused): the privacy check below must look at
  // the very key the storage provider reads, not a path that only resolves to it.
  const filePath = normalizeStorageKey(params.path);
  if (!filePath) throw error(404, "File not found");
  // Media uploaded for a social post (social/<workspace>/…) is private to that workspace's members;
  // everything else under /api/storage stays public for crawlers and renderers.
  if (/^social\//i.test(filePath)) {
    // /api/storage is a public route, so the hook resolves no workspace here: check membership.
    const user = (locals as any)?.user as { id: string; role: string } | null;
    const workspaceId = filePath.split("/")[1] || "";
    const member = user && (user.role === "admin" || (await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, user.id))).limit(1)).length > 0);
    if (!member) throw error(404, "File not found");
  }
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
