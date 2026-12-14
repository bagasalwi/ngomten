import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { actorOf } from "$lib/server/actor";
import { isSameOrigin } from "$lib/server/users";
import { purgeContentFiles } from "$lib/server/media-purge";
import { idsFromBody } from "../ids";

/**
 * Hapus file. POST { ids } or { query } — every file of these contents removed from storage (source
 * media, frames, renders, previews), the contents themselves kept for Buat ulang. Contents being
 * processed or rendered are skipped. Answers { results: [{ id, ok, files, lost, error }], ok, failed, more }.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  // Admin workspace only, as Hapus permanen: an upload's file cannot be brought back.
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url) && !locals.apiToken) return json({ error: "Invalid origin" }, { status: 403 });
  const { ids, more } = await idsFromBody(await request.json().catch(() => null), workspace.id);
  const results = await purgeContentFiles(ids, workspace.id, actorOf(locals).userId);
  return json({ results, ok: results.filter((row) => row.ok).length, failed: results.filter((row) => !row.ok).length, more });
};
