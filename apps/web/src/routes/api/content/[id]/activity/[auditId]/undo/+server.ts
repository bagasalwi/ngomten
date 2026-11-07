import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { undoChange, UndoError } from "$lib/server/undo";
import { actorOf } from "$lib/server/actor";

/**
 * Urungkan one entry of Riwayat aktivitas (headline/category/source/tagline, page texts, caption
 * edits and versions, name, type, origin, final mark, Tempat sampah): its `before` comes back.
 * 409 when the value changed again since (?force=1 to undo anyway) or it was undone already.
 */
export const POST: RequestHandler = async ({ params, locals, url }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id, { deleted: "include" });
  try {
    return json(await undoChange({ content, auditId: params.auditId, actor: actorOf(locals), force: ["1", "true"].includes(url.searchParams.get("force") || "") }));
  } catch (error) {
    if (error instanceof UndoError) return json({ error: error.code, message: error.message }, { status: error.status });
    throw error;
  }
};
