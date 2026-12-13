import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

/**
 * Who is signed in, the active workspace with their role in it, and every workspace they may
 * switch to. For clients without the page data (the Android app); switching stays
 * POST /api/workspaces/active.
 */
export const GET: RequestHandler = async ({ locals }) => {
  const user = locals.user;
  if (!user?.id || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  return json({
    user: { id: user.id, username: user.username, name: user.name, email: user.email, role: user.role, twoFactor: Boolean(user.twoFactor) },
    workspace: locals.workspace,
    membership: locals.membership,
    workspaces: (locals.workspaces || []).map(({ id, name, slug, role }) => ({ id, name, slug, role })),
  });
};
