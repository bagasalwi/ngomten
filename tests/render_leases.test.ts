import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dbTestsAllowed } from "./helpers/db-guard";

/**
 * Abandoned browser renders (preview/test DB only):
 *   RUN_RENDER_LEASE_DB_TESTS=1 bun --env-file=.env.preview test tests/render_leases.test.ts
 * A client render whose lease ran out is expired and its output goes back to "ready"; a render
 * that still holds its lease, and an output with a queued server render job, are left alone.
 */
const allowed = dbTestsAllowed("RUN_RENDER_LEASE_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let mods: Record<string, any> = {};
const outputs: Array<{ id: string; status: string }> = [];
const renderIds: string[] = [];
let jobId = "";

describe.skipIf(!allowed)("expire stale client renders (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      leases: await import("../packages/content-engine/src/render-leases"),
    };
    const { db, schema } = mods.db;
    const rows = await db.select({ id: schema.contentOutputs.id, status: schema.contentOutputs.status, templateId: schema.contentOutputs.templateId })
      .from(schema.contentOutputs).limit(3);
    if (rows.length < 3) throw new Error("preview DB needs at least 3 outputs");
    outputs.push(...rows.map((row: any) => ({ id: row.id, status: row.status })));
    const hour = 60 * 60 * 1000;
    const leases = [new Date(Date.now() - hour), new Date(Date.now() + hour), new Date(Date.now() - hour)];
    for (const [index, row] of rows.entries()) {
      await db.update(schema.contentOutputs).set({ status: "rendering" }).where(mods.drizzle.eq(schema.contentOutputs.id, row.id));
      const id = `rnd_test_${token}_${index}`;
      renderIds.push(id);
      await db.insert(schema.renders).values({
        id, outputId: row.id, type: "video", templateId: row.templateId, templateVersion: 1, input: {}, status: index === 1 ? "rendering" : "pending",
        executor: "client", inputRevision: `test-${token}-${index}`, leaseExpiresAt: leases[index],
      });
    }
    // The third output also has a queued server render job, so it must stay "rendering".
    jobId = `job_test_${token}`;
    await db.insert(schema.jobs).values({ id: jobId, type: "video.render", status: "pending", payload: { outputId: rows[2].id }, workspaceId: null });
  });

  afterAll(async () => {
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    if (renderIds.length) await db.delete(schema.renders).where(inArray(schema.renders.id, renderIds));
    if (jobId) await db.delete(schema.jobs).where(eq(schema.jobs.id, jobId));
    for (const output of outputs) await db.update(schema.contentOutputs).set({ status: output.status }).where(eq(schema.contentOutputs.id, output.id));
  });

  test("expires only lapsed leases and resets only outputs nothing else is rendering", async () => {
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    const result = await mods.leases.expireStaleClientRenders();
    expect(result.expired).toContain(renderIds[0]);
    expect(result.expired).toContain(renderIds[2]);
    expect(result.expired).not.toContain(renderIds[1]);
    expect(result.outputsReset).toContain(outputs[0].id);
    expect(result.outputsReset).not.toContain(outputs[1].id);
    expect(result.outputsReset).not.toContain(outputs[2].id);

    const renders = await db.select({ id: schema.renders.id, status: schema.renders.status, reason: schema.renders.terminalReason })
      .from(schema.renders).where(inArray(schema.renders.id, renderIds));
    const byId = Object.fromEntries(renders.map((row: any) => [row.id, row]));
    expect(byId[renderIds[0]].status).toBe("expired");
    expect(byId[renderIds[0]].reason).toBe("lease_expired");
    expect(byId[renderIds[1]].status).toBe("rendering");
    expect(byId[renderIds[2]].status).toBe("expired");

    const status = async (id: string) => (await db.select({ status: schema.contentOutputs.status }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, id)))[0].status;
    expect(await status(outputs[0].id)).toBe("ready");
    expect(await status(outputs[1].id)).toBe("rendering");
    expect(await status(outputs[2].id)).toBe("rendering");

    // Running it again changes nothing.
    const again = await mods.leases.expireStaleClientRenders();
    expect(again.expired.filter((id: string) => renderIds.includes(id))).toEqual([]);
  });
});
