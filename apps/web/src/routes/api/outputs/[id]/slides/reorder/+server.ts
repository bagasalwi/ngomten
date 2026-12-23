import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@ngomten/content-engine";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json();
  if (!Array.isArray(body.slideIds)) {
    throw error(400, "slideIds must be an array");
  }

  await contentEngine.reorderSlides(params.id, body.slideIds);
  return json({ success: true });
};
