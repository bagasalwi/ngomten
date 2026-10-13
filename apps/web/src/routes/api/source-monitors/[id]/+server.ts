import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getSourceMonitor, recentSourceMonitorItems } from "@mokusocial/content-engine";
import { MonitorInputError } from "@mokusocial/source-adapters";
import { and, eq, ne } from "drizzle-orm";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { assertMonitorOutputsEnabled, errorMessage, parseMonitorInput, previewMonitor, requestSourceMonitorPoll } from "$lib/server/source-monitors";

export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const monitor = await getSourceMonitor(params.id, workspace.id);
  if (!monitor) return json({ error: "Sumber tidak ditemukan." }, { status: 404 });
  return json({ monitor, items: await recentSourceMonitorItems(monitor.id, 20) });
};

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const existing = await getSourceMonitor(params.id, workspace.id);
  if (!existing) return json({ error: "Sumber tidak ditemukan." }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Data tidak valid." }, { status: 400 });

  let input;
  try {
    input = parseMonitorInput(body, existing);
    if (body.options && Array.isArray(body.options.outputs)) await assertMonitorOutputsEnabled(workspace.id, input);
  } catch (error) {
    if (error instanceof MonitorInputError) return json({ error: error.message }, { status: 400 });
    throw error;
  }
  const now = new Date();
  const targetChanged = input.target !== existing.target;
  if (targetChanged) {
    const [duplicate] = await db.select({ id: schema.sourceMonitors.id }).from(schema.sourceMonitors)
      .where(and(eq(schema.sourceMonitors.workspaceId, workspace.id), eq(schema.sourceMonitors.kind, input.kind), eq(schema.sourceMonitors.target, input.target), ne(schema.sourceMonitors.id, existing.id))).limit(1);
    if (duplicate) return json({ error: "Sumber ini sudah dipantau." }, { status: 409 });
    try {
      const preview = await previewMonitor(input);
      Object.assign(input.options, preview?.optionsPatch || {});
    } catch (error) {
      return json({ error: `Sumber tidak bisa dibaca: ${errorMessage(error, "coba periksa target.")}` }, { status: 400 });
    }
  }
  const isActive = typeof body.isActive === "boolean" ? body.isActive : existing.isActive;
  const resumed = isActive && !existing.isActive;
  const intervalChanged = input.intervalMinutes !== existing.intervalMinutes;
  const nextCheckAt = targetChanged || resumed || !existing.lastCheckedAt
    ? now
    : intervalChanged
      ? new Date(Math.max(now.getTime(), existing.lastCheckedAt.getTime() + input.intervalMinutes * 60_000))
      : existing.nextCheckAt;

  const patch = {
    label: input.label,
    target: input.target,
    intervalMinutes: input.intervalMinutes,
    options: input.options,
    isActive,
    nextCheckAt,
    // A new target starts over: its current items are recorded as seen first.
    ...(targetChanged ? { initializedAt: null, lastSeenAt: null, lastError: null } : {}),
    ...(resumed ? { lastError: null } : {}),
    updatedAt: now,
  };
  await db.update(schema.sourceMonitors).set(patch).where(eq(schema.sourceMonitors.id, existing.id));
  if (isActive && nextCheckAt) await requestSourceMonitorPoll(nextCheckAt.getTime() < now.getTime() ? now : nextCheckAt);
  return json({ monitor: { ...existing, ...patch } });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const existing = await getSourceMonitor(params.id, workspace.id);
  if (!existing) return json({ error: "Sumber tidak ditemukan." }, { status: 404 });
  // Items cascade; content created from this monitor stays in the library.
  await db.delete(schema.sourceMonitors).where(eq(schema.sourceMonitors.id, existing.id));
  return json({ success: true });
};
