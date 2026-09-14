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
  const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, params.id)).limit(1);
  if (slide) {
    const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, slide.outputId)).limit(1);
    const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, slide.outputId));
    const minimum = output?.config?.imageMode === "carousel" ? 2 : 1;
    if (slides.length <= minimum) return json({ success: false, error: `Output ini membutuhkan minimal ${minimum} slide.` }, { status: 400 });
  }
  await contentEngine.deleteSlide(params.id);
  return json({ success: true });
};
