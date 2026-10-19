import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { getLayerTemplate } from "$lib/server/layer-templates";

/** Workspace admins draw a template: "new" starts from a preset, an id edits a saved design. */
export const load: PageServerLoad = async ({ locals, params }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  if (params.id === "new") return { template: null };
  const template = await getLayerTemplate(workspace.id, params.id);
  if (!template) error(404, "Template tidak ditemukan.");
  return { template };
};
