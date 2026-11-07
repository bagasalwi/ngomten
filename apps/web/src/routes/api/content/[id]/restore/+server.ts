import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { restoreContent } from "@mokusocial/content-engine";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { actorDetails, actorOf } from "$lib/server/actor";

/** Pulihkan: takes a content out of Tempat sampah (404 when it is not there). */
export const POST: RequestHandler = async ({ params, locals }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id, { deleted: "only" });
  const actor = actorOf(locals);
  await restoreContent(content.id, actor.userId, { deletedAt: content.deletedAt, deletedBy: content.deletedBy, ...actorDetails(actor) });
  return json({ success: true, message: "Konten dipulihkan." });
};
