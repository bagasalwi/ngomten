import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { JobStatus } from "@mokusocial/shared";

export const GET: RequestHandler = async () => {
  const jobs = await db
    .select()
    .from(schema.jobs)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(100);

  return json({ jobs });
};

export const POST: RequestHandler = async ({ request }) => {
  const body = await request.json();
  const { jobId } = body;

  if (!jobId) throw error(400, "jobId is required");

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
