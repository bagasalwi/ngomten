import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { ContentStatus, JobType } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params }) => {
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);
  if (!content) throw error(404, "Content not found");

  await db
    .update(schema.contents)
    .set({ contentStatus: ContentStatus.PREPARING, updatedAt: new Date() })
    .where(eq(schema.contents.id, params.id));
  const job = await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: params.id });

  return json({ job }, { status: 202 });
};
