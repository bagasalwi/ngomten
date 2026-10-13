import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { ContentStatus, JobType } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

/** Queue a best-available-source recheck while preserving existing assets. */
export const POST: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [content] = await db
    .select({ id: schema.contents.id, sourceUrl: schema.contents.sourceUrl })
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);
  if (!content) throw error(404, "Content not found");
  if (!content.sourceUrl) throw error(400, "Konten ini tidak memiliki URL sumber.");

  await db
    .update(schema.contents)
    .set({ contentStatus: ContentStatus.PREPARING, updatedAt: new Date() })
    .where(eq(schema.contents.id, params.id));
  const job = await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, {
    contentId: params.id,
    forceRefresh: true,
  });
  return json({ job, message: "Pengecekan sumber kualitas terbaik dimulai." }, { status: 202 });
};
