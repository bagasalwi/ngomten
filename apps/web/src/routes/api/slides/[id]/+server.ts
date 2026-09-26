import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { eq } from "drizzle-orm";
import { validateEditorialStyleOverrides } from "@mokusocial/template-engine";

export const PATCH: RequestHandler = async ({ params, request }) => {
  const body = await request.json();
  const styleError = validateEditorialStyleOverrides(body.styleOverrides);
  if (styleError) return json({ error: styleError }, { status: 400 });

  const [existing] = await db
    .select({ outputId: schema.carouselSlides.outputId })
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.id, params.id))
    .limit(1);
  if (!existing) return json({ error: "Slide not found" }, { status: 404 });

  await db
    .update(schema.carouselSlides)
    .set({
      ...body,
      updatedAt: new Date(),
    })
    .where(eq(schema.carouselSlides.id, params.id));

  await db
    .update(schema.contentOutputs)
    .set({ status: "ready", updatedAt: new Date() })
    .where(eq(schema.contentOutputs.id, existing.outputId));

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
