import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json();
  const slideType = body.templateSlideType || "textImage";

  const slide = await contentEngine.addSlide(
    params.id,
    slideType,
    body.content || {}
  );

  return json({ slide }, { status: 201 });
};
