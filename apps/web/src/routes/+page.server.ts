import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

/** No landing page: signed in goes to the dashboard, everyone else to the sign-in page. */
export const load: PageServerLoad = async ({ locals }) => {
  throw redirect(302, locals.user ? "/dashboard" : "/login");
};
