import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { invitesForUser } from "$lib/server/members";

/**
 * Shown to a signed-in user who belongs to no workspace (with their open invites); anyone with
 * one goes to the dashboard.
 */
export const load: PageServerLoad = async ({ locals }) => {
  if (locals.workspace) throw redirect(303, "/dashboard");
  return { invites: locals.user?.id ? await invitesForUser(locals.user.id) : [] };
};
