import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { setContentsArchived } from "@ngomten/content-engine";
import { requireWorkspace } from "$lib/server/workspace";
import { actorOf } from "$lib/server/actor";
import { isSameOrigin } from "$lib/server/users";
import { idsFromBody } from "../files/ids";

/**
 * Arsipkan / Keluarkan dari Arsip. POST { ids } or { query } with archived: true (default) or false.
 * Nothing is deleted, so any member may. Contents already where they should be are left alone.
 * Answers { ids: the ones that changed, more }.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url) && !locals.apiToken) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (body?.archived !== undefined && typeof body.archived !== "boolean") return json({ error: "archived harus true atau false." }, { status: 400 });
  const { ids, more } = await idsFromBody(body, workspace.id);
  return json({ ids: await setContentsArchived(ids, workspace.id, actorOf(locals).userId, body?.archived !== false), more });
};
