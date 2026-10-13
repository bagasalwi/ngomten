/**
 * Client (browser) renders hold a lease that the browser extends while it works. When the tab
 * is closed mid-render nothing ends the attempt, so it stayed "pending"/"rendering" forever,
 * kept its output in "rendering" and blocked the bulk render cleanup. This marks attempts whose
 * lease ran out (plus a grace period) as expired and puts their outputs back to "ready", the
 * same state a user cancel leaves behind.
 */
import { db, schema } from "@mokusocial/database";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";

export const ACTIVE_RENDER_STATUSES = ["pending", "rendering", "uploading"] as const;
export const STALE_RENDER_GRACE_MS = 5 * 60 * 1000;

export async function expireStaleClientRenders(now = new Date(), graceMs = STALE_RENDER_GRACE_MS, database = db): Promise<{ expired: string[]; outputsReset: string[] }> {
  const cutoff = new Date(now.getTime() - graceMs);
  const stale = await database
    .select({ id: schema.renders.id, outputId: schema.renders.outputId })
    .from(schema.renders)
    .where(and(
      eq(schema.renders.executor, "client"),
      inArray(schema.renders.status, [...ACTIVE_RENDER_STATUSES]),
      isNotNull(schema.renders.leaseExpiresAt),
      lt(schema.renders.leaseExpiresAt, cutoff),
    ));
  if (!stale.length) return { expired: [], outputsReset: [] };

  const ids = stale.map((row) => row.id);
  await database.update(schema.renders)
    .set({ status: "expired", terminalReason: "lease_expired", completedAt: now, leaseExpiresAt: null })
    // Re-check the status so a heartbeat that landed in between is not overwritten.
    .where(and(inArray(schema.renders.id, ids), inArray(schema.renders.status, [...ACTIVE_RENDER_STATUSES]), lt(schema.renders.leaseExpiresAt, cutoff)));

  const outputsReset: string[] = [];
  for (const outputId of [...new Set(stale.map((row) => row.outputId))]) {
    const [stillActive] = await database.select({ id: schema.renders.id }).from(schema.renders)
      .where(and(eq(schema.renders.outputId, outputId), inArray(schema.renders.status, [...ACTIVE_RENDER_STATUSES])))
      .limit(1);
    if (stillActive) continue;
    // A queued or running server render job for this output keeps it "rendering".
    const [queued] = await database.select({ id: schema.jobs.id }).from(schema.jobs)
      .where(and(
        inArray(schema.jobs.type, ["video.render", "carousel.render"]),
        inArray(schema.jobs.status, ["pending", "locked", "running"]),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${schema.jobs.payload}, '$.outputId')) = ${outputId}`,
      ))
      .limit(1);
    if (queued) continue;
    const [output] = await database.select({ status: schema.contentOutputs.status }).from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, outputId)).limit(1);
    if (output?.status !== "rendering") continue;
    await database.update(schema.contentOutputs).set({ status: "ready", updatedAt: now })
      .where(and(eq(schema.contentOutputs.id, outputId), eq(schema.contentOutputs.status, "rendering")));
    outputsReset.push(outputId);
  }
  return { expired: ids, outputsReset };
}
