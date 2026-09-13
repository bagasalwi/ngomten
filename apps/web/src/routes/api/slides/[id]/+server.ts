import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { eq } from "drizzle-orm";

export const PATCH: RequestHandler = async ({ params, request }) => {
  const body = await request.json();

  await db
    .update(schema.carouselSlides)
    .set({
      ...body,
      updatedAt: new Date(),
    })
    .where(eq(schema.carouselSlides.id, params.id));

  const [updated] = await db
    .select()
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.id, params.id));

  return json({ slide: updated });
};

export const DELETE: RequestHandler = async ({ params }) => {
  await contentEngine.deleteSlide(params.id);
  return json({ success: true });
};
