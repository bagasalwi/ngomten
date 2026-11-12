/**
 * "Batalkan render" for a video the server renders. A render still waiting in the queue is taken
 * off it; one that is being encoded has its row closed as cancelled, which the worker sees within
 * two seconds and stops ffmpeg (apps/video-renderer/src/render-cancel.ts). Either way the output
 * goes back to "ready" at once, the state a cancelled client render leaves too.
 */
import { db, schema } from "@mokusocial/database";
import { and, eq, inArray, sql } from "drizzle-orm";

export type RenderCancelResult = "queued" | "running" | "none";

const RENDER_JOB_TYPES = ["video.render", "carousel.render"];

export async function cancelServerRender(outputId: string, options: { now?: Date; waitMs?: number; database?: typeof db } = {}): Promise<RenderCancelResult> {
  const database = options.database ?? db;
  const now = options.now ?? new Date();
  const forOutput = sql`JSON_UNQUOTE(JSON_EXTRACT(${schema.jobs.payload}, '$.outputId')) = ${outputId}`;
  const jobs = (statuses: string[]) => database.select({ id: schema.jobs.id }).from(schema.jobs)
    .where(and(inArray(schema.jobs.type, RENDER_JOB_TYPES), inArray(schema.jobs.status, statuses), forOutput));

  // 1. Not started yet (or waiting for a retry): off the queue. The status is checked again in the
  //    delete, so a job the worker took in between is left to step 2.
  const waiting = await jobs(["pending"]);
  if (waiting.length) await database.delete(schema.jobs).where(and(inArray(schema.jobs.id, waiting.map((job) => job.id)), eq(schema.jobs.status, "pending")));

  // 2. Being rendered: close its row. The worker writes the row a moment after taking the job, so
  //    look for it a few times before giving up.
  const running = (await jobs(["locked", "running"])).length > 0;
  const closeRows = async (): Promise<boolean> => {
    const rows = await database.select({ id: schema.renders.id }).from(schema.renders)
      .where(and(eq(schema.renders.outputId, outputId), eq(schema.renders.executor, "server"), eq(schema.renders.status, "rendering")));
    if (!rows.length) return false;
    await database.update(schema.renders)
      .set({ status: "cancelled", terminalReason: "user_cancelled", completedAt: now, leaseExpiresAt: null })
      .where(and(inArray(schema.renders.id, rows.map((row) => row.id)), eq(schema.renders.status, "rendering")));
    return true;
  };
  let closed = await closeRows();
  const deadline = Date.now() + (options.waitMs ?? 3000);
  while (running && !closed && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    closed = await closeRows();
  }

  await database.update(schema.contentOutputs).set({ status: "ready", updatedAt: now })
    .where(and(eq(schema.contentOutputs.id, outputId), eq(schema.contentOutputs.status, "rendering")));
  return running || closed ? "running" : waiting.length ? "queued" : "none";
}
