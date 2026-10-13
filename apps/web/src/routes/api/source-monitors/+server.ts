import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { listSourceMonitors } from "@mokusocial/content-engine";
import { MonitorInputError } from "@mokusocial/source-adapters";
import { and, eq } from "drizzle-orm";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { assertMonitorOutputsEnabled, errorMessage, monitorKinds, parseMonitorInput, previewMonitor, requestSourceMonitorPoll } from "$lib/server/source-monitors";

export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json({ monitors: await listSourceMonitors(workspace.id), kinds: monitorKinds() });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const { user: currentUser, workspace } = requireWorkspaceAdmin(locals);
  const body = await request.json().catch(() => null);
  let input;
  try {
    input = parseMonitorInput(body);
    await assertMonitorOutputsEnabled(workspace.id, input);
  } catch (error) {
    if (error instanceof MonitorInputError) return json({ error: error.message }, { status: 400 });
    throw error;
  }

  const [duplicate] = await db.select({ id: schema.sourceMonitors.id }).from(schema.sourceMonitors)
    .where(and(eq(schema.sourceMonitors.workspaceId, workspace.id), eq(schema.sourceMonitors.kind, input.kind), eq(schema.sourceMonitors.target, input.target))).limit(1);
  if (duplicate) return json({ error: "Sumber ini sudah dipantau." }, { status: 409 });

  let preview = null;
  try {
    preview = await previewMonitor(input);
  } catch (error) {
    return json({ error: `Sumber tidak bisa dibaca: ${errorMessage(error, "coba periksa target.")}` }, { status: 400 });
  }
  const options = { ...input.options, ...(preview?.optionsPatch || {}) };
  const labelProvided = typeof body?.label === "string" && body.label.trim();
  const now = new Date();
  const monitor = {
    id: `srcmon_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
    workspaceId: workspace.id,
    label: (labelProvided ? input.label : preview?.feedTitle?.slice(0, 255) || input.label),
    kind: input.kind,
    target: input.target,
    isActive: true,
    intervalMinutes: input.intervalMinutes,
    options,
    nextCheckAt: now,
    createdBy: currentUser.id,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.sourceMonitors).values(monitor);
  // The first run only records what already exists (or takes the newest few when asked).
  await requestSourceMonitorPoll(now);
  return json({ monitor: { ...monitor, counts: { created: 0, failed: 0, lastCreatedAt: null } }, preview }, { status: 201 });
};
