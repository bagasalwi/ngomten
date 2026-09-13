import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import path from "node:path";

export const GET: RequestHandler = async ({ params, request }) => {
  const storage = getStorageProvider();
  const filePath = params.path;

  if (!filePath) throw error(400, "File path missing");

  const exists = await storage.exists(filePath);
  if (!exists) {
    throw error(404, "File not found");
  }

  const buffer = await storage.get(filePath);
  const ext = path.extname(filePath).toLowerCase();

  const contentType =
    ext === ".png"
      ? "image/png"
      : ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
      ? "image/webp"
      : ext === ".mp4"
      ? "video/mp4"
      : ext === ".svg"
      ? "image/svg+xml"
      : "application/octet-stream";

  const totalLength = buffer.length;
  const rangeHeader = request.headers.get("range");

  if (rangeHeader && contentType === "video/mp4") {
    const parts = rangeHeader.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalLength - 1;

    if (start >= totalLength || end >= totalLength) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalLength}` },
      });
    }

    const chunk = buffer.subarray(start, end + 1);
    return new Response(chunk, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${totalLength}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunk.length),
        "Content-Type": contentType,
      },
    });
  }

  return new Response(buffer, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(totalLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400",
    },
  });
};
