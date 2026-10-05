import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { parseByteRange } from "$lib/http-range";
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

  // Local storage: stream langsung dari disk. File tidak pernah dimuat utuh ke RAM,
  // jadi memutar video 300 MB tidak lagi memakan 300 MB per request.
  // S3: tetap pakai jalur buffer lama.
  // Bun.file() = Blob lazy berbasis disk; runtime produksi adalah Bun (lihat mokusocial-web.service).
  const bunFile = (globalThis as any).Bun?.file as ((p: string) => Blob) | undefined;
  const body: Blob = storage instanceof LocalStorageProvider && bunFile
    ? bunFile(storage.getAbsoluteFilePath(filePath))
    : new Blob([new Uint8Array(await storage.get(filePath))]);
  const totalLength = body.size;

  const isVideo = contentType === "video/mp4" || contentType === "video/webm";
  const range = isVideo ? parseByteRange(request.headers.get("range"), totalLength) : null;

  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${totalLength}` } });
  }

  if (range) {
    const chunk = body.slice(range.start, range.end + 1);
    return new Response(chunk, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${range.start}-${range.end}/${totalLength}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(range.end - range.start + 1),
        "Content-Type": contentType,
        ...disposition,
      },
    });
  }

  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(totalLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400",
      ...disposition,
    },
  });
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
