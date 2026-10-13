import type { PageServerLoad } from "./$types";
import { EASY_IMAGE_TEMPLATES } from "@mokusocial/template-engine";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspace } from "$lib/server/workspace";

/** This workspace's template defaults, so the template picker previews what a new output will actually look like. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const templates = await listWorkspaceTemplates(workspace.id);
  const easyIds = new Set(EASY_IMAGE_TEMPLATES.map((template) => template.id as string));
  return {
    templateDefaults: Object.fromEntries(templates.filter((row) => easyIds.has(row.id) && row.isActive).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    // "Buat juga" hides templates an admin switched off (in the catalogue or in this workspace).
    inactiveTemplateIds: templates.filter((row) => !row.isActive).map((row) => row.id),
  };
};
