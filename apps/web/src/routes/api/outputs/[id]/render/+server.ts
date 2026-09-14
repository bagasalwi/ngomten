import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { ContentType, JobType } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params }) => {
  const [output] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, params.id))
    .limit(1);

  if (!output) throw error(404, "Output not found");

  if (output.type === ContentType.CAROUSEL && output.config?.imageMode === "carousel") {
    const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id));
    if (slides.length < 2) throw error(400, "Carousel membutuhkan minimal dua slide sebelum render.");
  }

  const jobType =
    output.type === ContentType.CAROUSEL
      ? JobType.CAROUSEL_RENDER
      : JobType.VIDEO_RENDER;

  // Set output status to rendering
  await db
    .update(schema.contentOutputs)
    .set({ status: "rendering", updatedAt: new Date() })
    .where(eq(schema.contentOutputs.id, output.id));

  const job = await contentEngine.enqueueJob(jobType, { outputId: output.id });
  return json({ message: "Render queued", jobId: job.id, outputId: output.id });
};
