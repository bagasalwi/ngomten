import type { PageServerLoad } from "./$types";
import { workspaceBrand } from "@mokusocial/content-engine";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Workspace admins: the brand identity templates draw for this workspace. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  return { savedBrand: await workspaceBrand(workspace.id) };
};
