import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { deleteLayerTemplate, getLayerTemplate, readLayerTemplateInput, updateLayerTemplate } from "$lib/server/layer-templates";

export const GET: RequestHandler = async ({ locals, params }) => {
  const { workspace } = requireWorkspace(locals);
  const template = await getLayerTemplate(workspace.id, params.id);
  return template ? json({ template }) : json({ error: "Template tidak ditemukan." }, { status: 404 });
};

/** Saves the design. Content already made from it keeps its own copy. */
export const PUT: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const input = readLayerTemplateInput(await request.json().catch(() => null));
  if ("error" in input) return json({ error: input.error }, { status: 400 });
  const template = await updateLayerTemplate(workspace.id, params.id, input);
  return template ? json({ template }) : json({ error: "Template tidak ditemukan." }, { status: 404 });
};

export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  return (await deleteLayerTemplate(workspace.id, params.id)) ? json({ ok: true }) : json({ error: "Template tidak ditemukan." }, { status: 404 });
};
