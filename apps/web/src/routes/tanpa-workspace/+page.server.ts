import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";

/** Shown to a signed-in user who belongs to no workspace; anyone with one goes to the dashboard. */
export const load: PageServerLoad = async ({ locals }) => {
  if (locals.workspace) throw redirect(303, "/dashboard");
  return {};
};
