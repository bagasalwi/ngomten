import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, slideInWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params, locals }) => {
  await slideInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const slide = await contentEngine.duplicateSlide(params.id);
  return json({ slide }, { status: 201 });
};
