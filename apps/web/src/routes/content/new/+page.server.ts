import type { PageServerLoad } from "./$types";
import { DISABLED_VIDEO_PLATFORMS } from "@ngomten/shared";
import { IMAGE_DESIGNS } from "@ngomten/template-engine";
import { listWorkspaceTemplates } from "@ngomten/content-engine";
import { requireWorkspace } from "$lib/server/workspace";
import { listLayerTemplates } from "$lib/server/layer-templates";
import { templateUsageCounts } from "$lib/server/template-usage";
import { orderByUsage } from "$lib/template-usage";

/**
 * This workspace's templates: the ones it enabled (and the bank has active) are the only choices,
 * under its own names; their saved defaults make the template previews look like a new output.
 */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [rows, layerTemplates, templateUsage] = await Promise.all([listWorkspaceTemplates(workspace.id), listLayerTemplates(workspace.id), templateUsageCounts(workspace.id)]);
  // "Sering dipakai" first in every choice here, the rest in the workspace's order.
  const templates = orderByUsage(rows, (row) => row.id, templateUsage);
  const imageIds = new Set(IMAGE_DESIGNS.map((template) => template.id as string));
  const enabled = templates.filter((row) => row.isActive);
  return {
    templateDefaults: Object.fromEntries(enabled.filter((row) => imageIds.has(row.id)).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    // Every template choice here ("Mulai dari template", "Buat juga") offers only these, in the workspace's order.
    workspaceTemplates: templates.map(({ id, name, isActive }) => ({ id, name, isActive })),
    templateUsage,
    // Template builder designs, offered with the single-image templates.
    layerTemplates: layerTemplates.map(({ id, name, doc }) => ({ id, name, doc })),
    // Links of these platforms are off on this server (DISABLED_VIDEO_PLATFORMS).
    disabledPlatforms: [...DISABLED_VIDEO_PLATFORMS],
  };
};
