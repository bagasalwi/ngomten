import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { requireWorkspace } from "$lib/server/workspace";
import { ANDROID_DOWNLOADS_DIR, parseAndroidName } from "$lib/server/android-downloads";

/** GET — one Android APK from the downloads folder, for any signed-in member (not with an API token). */
export const GET: RequestHandler = async ({ params, locals }) => {
  requireWorkspace(locals);
  if (locals.apiToken) throw error(403, "Download aplikasi dari halaman Aplikasi Android.");
  const file = params.file;
  // Only the names the page lists: no path parts, nothing else from the folder.
  if (!parseAndroidName(file)) throw error(404, "File tidak ditemukan.");
  const full = path.join(ANDROID_DOWNLOADS_DIR, file);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw error(404, "File tidak ditemukan.");
  const stream = Readable.toWeb(createReadStream(full)) as unknown as ReadableStream;
  return new Response(stream, {
    headers: {
      // The type Android's installer opens directly from the browser's downloads.
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": String(info.size),
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
};
