import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listAndroidDownloads } from "$lib/server/android-downloads";

/** GET — the newest APK on this server, for the app's "Cek pembaruan" (download it at ./<file>). */
export const GET: RequestHandler = async ({ locals }) => {
  requireWorkspace(locals);
  const [latest] = await listAndroidDownloads();
  return json({ latest: latest ? { version: latest.version, file: latest.file, size: latest.size, debug: latest.debug, addedAt: latest.addedAt } : null }, { headers: { "Cache-Control": "no-store" } });
};
