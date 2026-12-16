import type { PageServerLoad } from "./$types";
import { requireAppAdminPage } from "$lib/server/workspace";
import { systemStatus } from "$lib/server/system-status";

/** App Admin: what this install has and lacks (Status sistem). ?fresh=1 skips the 30 s cache. */
export const load: PageServerLoad = async ({ locals, url }) => {
  requireAppAdminPage(locals);
  return { status: await systemStatus(url.searchParams.get("fresh") === "1") };
};
