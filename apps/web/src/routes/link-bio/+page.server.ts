import type { PageServerLoad } from "./$types";
import { linkBioFor } from "$lib/server/link-bio";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Workspace admins: the public link-in-bio page (/b/<slug>) and what it shows. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  return { linkBio: await linkBioFor(workspace.id), slug: workspace.slug, origin: url.origin };
};
