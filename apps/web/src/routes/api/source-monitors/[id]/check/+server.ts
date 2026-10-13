import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getSourceMonitor } from "@mokusocial/content-engine";
import { eq } from "drizzle-orm";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { requestSourceMonitorPoll } from "$lib/server/source-monitors";

/** "Cek sekarang": make the monitor due and pull the next poll job forward. */
export const POST: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const monitor = await getSourceMonitor(params.id, workspace.id);
  if (!monitor) return json({ error: "Sumber tidak ditemukan." }, { status: 404 });
  if (!monitor.isActive) return json({ error: "Lanjutkan pemantauan dulu sebelum mengecek." }, { status: 409 });
  const now = new Date();
  await db.update(schema.sourceMonitors).set({ nextCheckAt: now, updatedAt: now }).where(eq(schema.sourceMonitors.id, monitor.id));
  await requestSourceMonitorPoll(now);
  return json({ success: true, queuedAt: now.toISOString() }, { status: 202 });
};
