import type { PageServerLoad } from "./$types";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listLayerTemplates } from "$lib/server/layer-templates";

/** Workspace admins: the bank as this workspace sees it (its templates in its order, then the rest). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const [templates, layerTemplates] = await Promise.all([listWorkspaceTemplates(workspace.id), listLayerTemplates(workspace.id)]);
  return { templates, layerTemplates };
};
