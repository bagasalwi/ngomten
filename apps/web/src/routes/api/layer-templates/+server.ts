import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { createLayerTemplate, listLayerTemplates, readLayerTemplateInput } from "$lib/server/layer-templates";

/** The workspace's builder designs (everyone in the workspace uses them). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ templates: await listLayerTemplates(workspace.id) });
};

/** Workspace admins save a new design. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const input = readLayerTemplateInput(await request.json().catch(() => null));
  if ("error" in input) return json({ error: input.error }, { status: 400 });
  return json({ template: await createLayerTemplate(workspace.id, user.id, input) }, { status: 201 });
};
