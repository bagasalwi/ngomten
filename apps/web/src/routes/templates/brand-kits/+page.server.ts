import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Brand kits moved into /brand (tab Gaya); old links and bookmarks land there. */
export const load: PageServerLoad = ({ locals }) => {
  requireWorkspaceAdminPage(locals);
  throw redirect(301, "/brand?tab=gaya");
};
