import type { PageServerLoad } from "./$types";
import { IMAGE_DESIGNS } from "@mokusocial/template-engine";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspace } from "$lib/server/workspace";
import { listLayerTemplates } from "$lib/server/layer-templates";

/**
 * This workspace's templates: the ones it enabled (and the bank has active) are the only choices,
 * under its own names; their saved defaults make the template previews look like a new output.
 */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [templates, layerTemplates] = await Promise.all([listWorkspaceTemplates(workspace.id), listLayerTemplates(workspace.id)]);
  const imageIds = new Set(IMAGE_DESIGNS.map((template) => template.id as string));
  const enabled = templates.filter((row) => row.isActive);
  return {
    templateDefaults: Object.fromEntries(enabled.filter((row) => imageIds.has(row.id)).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    // Every template choice here ("Mulai dari template", "Buat juga") offers only these, in the workspace's order.
    workspaceTemplates: templates.map(({ id, name, isActive }) => ({ id, name, isActive })),
    // Template builder designs, offered with the single-image templates.
    layerTemplates: layerTemplates.map(({ id, name, doc }) => ({ id, name, doc })),
  };
};
