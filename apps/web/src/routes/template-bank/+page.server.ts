import type { PageServerLoad } from "./$types";
import { requireAppAdminPage } from "$lib/server/workspace";
import { listBankTemplates } from "$lib/server/template-bank";

/** App Admin: the template bank every workspace picks from. */
export const load: PageServerLoad = async ({ locals }) => {
  requireAppAdminPage(locals);
  return { templates: await listBankTemplates() };
};
