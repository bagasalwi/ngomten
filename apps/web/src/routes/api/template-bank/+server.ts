import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireAppAdmin } from "$lib/server/workspace";
import { listBankTemplates } from "$lib/server/template-bank";

/** App Admin: every template in the bank with its global active flag and usage. */
export const GET: RequestHandler = async ({ locals }) => {
  requireAppAdmin(locals);
  return json({ templates: await listBankTemplates() });
};
