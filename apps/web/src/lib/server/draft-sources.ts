import { db, isSourceMonitorsPaused, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";

/** Sumber otomatis runs in this workspace: switched on, with at least one active source. Only then is Draft sumber in the menu. */
export async function draftSourcesRun(workspaceId: string): Promise<boolean> {
  const [source] = await db.select({ id: schema.sourceMonitors.id }).from(schema.sourceMonitors)
    .where(and(eq(schema.sourceMonitors.workspaceId, workspaceId), eq(schema.sourceMonitors.isActive, true))).limit(1);
  return Boolean(source) && !(await isSourceMonitorsPaused(workspaceId));
}
