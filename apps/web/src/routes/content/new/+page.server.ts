import type { PageServerLoad } from "./$types";
import { EASY_IMAGE_TEMPLATES } from "@mokusocial/template-engine";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspace } from "$lib/server/workspace";

/**
 * This workspace's templates: the ones it enabled (and the bank has active) are the only choices,
 * under its own names; their saved defaults make the picker preview what a new output looks like.
 */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const templates = await listWorkspaceTemplates(workspace.id);
  const easyIds = new Set(EASY_IMAGE_TEMPLATES.map((template) => template.id as string));
  return {
    templateDefaults: Object.fromEntries(templates.filter((row) => easyIds.has(row.id) && row.isActive).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    // Every template choice here (easy mode, "Buat juga") offers only these, in the workspace's order.
    workspaceTemplates: templates.map(({ id, name, isActive }) => ({ id, name, isActive })),
  };
};
