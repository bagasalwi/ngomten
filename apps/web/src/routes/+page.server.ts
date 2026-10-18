import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

/** Signed in: straight to the dashboard. Everyone else sees the landing page. */
export const load: PageServerLoad = async ({ locals }) => {
  if (locals.user) throw redirect(302, "/dashboard");
  return {};
};
