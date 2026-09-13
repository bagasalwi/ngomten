import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params }) => {
  const slide = await contentEngine.duplicateSlide(params.id);
  return json({ slide }, { status: 201 });
};
