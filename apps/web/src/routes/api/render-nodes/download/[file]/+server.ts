import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { requireAppAdmin } from "$lib/server/workspace";
import { CHECKSUMS_FILE, RENDER_NODE_DOWNLOADS_DIR, isDownloadName } from "$lib/server/render-node-downloads";

/** GET — one render node build (or SHA256SUMS.txt) from the downloads folder, App Admin only. */
export const GET: RequestHandler = async ({ params, locals }) => {
  requireAppAdmin(locals);
  const file = params.file;
  // Only the names the page lists: no path parts, nothing else from the folder.
  if (!isDownloadName(file)) throw error(404, "File tidak ditemukan.");
  const full = path.join(RENDER_NODE_DOWNLOADS_DIR, file);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw error(404, "File tidak ditemukan.");
  const stream = Readable.toWeb(createReadStream(full)) as unknown as ReadableStream;
  return new Response(stream, {
    headers: {
      "Content-Type": file === CHECKSUMS_FILE ? "text/plain; charset=utf-8" : "application/octet-stream",
      "Content-Length": String(info.size),
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
};
