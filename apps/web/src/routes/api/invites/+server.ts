import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { invitesForUser } from "$lib/server/members";

/** The signed-in account's open workspace invites (open without a workspace too, see hooks). */
export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user?.id) return json({ error: "Unauthorized" }, { status: 401 });
  return json({ invites: await invitesForUser(locals.user.id) }, { headers: { "Cache-Control": "no-store" } });
};
