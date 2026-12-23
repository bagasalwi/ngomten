import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, slideInWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@ngomten/content-engine";

/** A copy of a page, right after it. `insertAfterSlideId` names another page of the same carousel to put it after. */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  await slideInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json().catch(() => null);
  const slide = await contentEngine.duplicateSlide(params.id, typeof body?.insertAfterSlideId === "string" ? body.insertAfterSlideId : undefined);
  return json({ slide }, { status: 201 });
};
