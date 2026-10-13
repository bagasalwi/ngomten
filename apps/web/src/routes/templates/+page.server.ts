import type { PageServerLoad } from "./$types";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Workspace admins: the template bank as this workspace sees it (its defaults and switches). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const templates = await listWorkspaceTemplates(workspace.id);
  return { templates };
};
