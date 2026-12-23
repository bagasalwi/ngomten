import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { actorOf } from "$lib/server/actor";
import { unmarkDownloaded } from "$lib/server/content-downloads";

/**
 * Hapus tanda di-download / Urungkan a Tandai. POST { downloadIds: [...] } (from /mark) or
 * { ids: [...] } (every manual mark of these contents), at most 2000. Only "manual" downloads go;
 * real downloads are facts and stay. Answers { removed, contentIds }.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  const strings = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && Boolean(id)))] : []);
  const downloadIds = strings(body?.downloadIds);
  const contentIds = strings(body?.ids);
  if (!downloadIds.length && !contentIds.length) throw error(400, "Kirim { downloadIds: [...] } atau { ids: [...] }.");
  if (downloadIds.length > 2000 || contentIds.length > 2000) throw error(400, "Maksimal 2000 sekali kirim.");
  return json(await unmarkDownloaded({ workspaceId: workspace.id, actor: actorOf(locals), downloadIds, contentIds }));
};
