import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json().catch(() => ({}));
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const sourceUrl = body.sourceUrl || content.sourceUrl;
  if (!sourceUrl) {
    throw error(400, "No source URL available to import");
  }

  if (body.sourceUrl && body.sourceUrl !== content.sourceUrl) {
    throw error(409, "A content source cannot be replaced; create a new content instead");
  }

  const job = await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, {
    contentId: params.id,
  });

  return json({ message: "Content processing job queued", jobId: job.id });
};
