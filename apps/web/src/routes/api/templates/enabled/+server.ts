import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { listWorkspaceTemplates } from "@ngomten/content-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { saveWorkspaceTemplateChoice } from "$lib/server/workspace-templates";
import { planTemplateChoice } from "$lib/template-choice";

/**
 * Workspace admins choose which bank templates their workspace uses, all at once ("Pilih
 * template"): { templateIds } is the whole list in the workspace's order. Turning one off keeps
 * its saved default and name for when it comes back; content made with it is not touched.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const bank = await listWorkspaceTemplates(workspace.id);
  const plan = planTemplateChoice(bank, body?.templateIds);
  if ("error" in plan) return json({ error: plan.error }, { status: plan.status });
  await saveWorkspaceTemplateChoice(workspace.id, plan);
  const had = new Set(bank.filter((template) => template.isEnabled).map((template) => template.id));
  return json({ templateIds: plan.enable, added: plan.enable.filter((id) => !had.has(id)).length, removed: plan.disable.length });
};
