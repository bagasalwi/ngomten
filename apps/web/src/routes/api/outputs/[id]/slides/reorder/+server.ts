import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json();
  if (!Array.isArray(body.slideIds)) {
    throw error(400, "slideIds must be an array");
  }

  await contentEngine.reorderSlides(params.id, body.slideIds);
  return json({ success: true });
};
