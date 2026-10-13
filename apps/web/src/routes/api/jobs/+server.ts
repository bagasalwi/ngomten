import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { JobStatus } from "@mokusocial/shared";
import { isAppAdmin, jobInScope, requireWorkspaceOrAppAdmin } from "$lib/server/workspace";

/** The App Admin sees every job (all workspaces and system jobs); others see their workspace's. */
export const GET: RequestHandler = async ({ locals }) => {
  const { user, workspace } = requireWorkspaceOrAppAdmin(locals);
  const query = db.select().from(schema.jobs);
  const jobs = await (isAppAdmin(user) ? query : query.where(eq(schema.jobs.workspaceId, workspace!.id)))
    .orderBy(desc(schema.jobs.createdAt))
    .limit(100);

  return json({ jobs });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const body = await request.json();
  const { jobId } = body;

  if (!jobId) throw error(400, "jobId is required");
  await jobInScope(String(jobId), locals);

  await db
    .update(schema.jobs)
    .set({
      status: JobStatus.PENDING,
      attempt: 0,
      scheduledAt: new Date(),
      error: null,
    })
    .where(eq(schema.jobs.id, jobId));

  const [updated] = await db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));

  return json({ job: updated });
};
