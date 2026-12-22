import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { requireSecrets } from "$lib/server/social-logins";
import { PostInputError } from "$lib/server/social-posts";
import { addFacebookTarget } from "$lib/server/facebook-target";

/** Kirim ke Facebook: a post that is already out goes to the workspace's Facebook Page too. */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`social-post:${user.id}`, LIMITS.socialPost)) return json({ error: "Terlalu banyak post dalam satu jam. Coba lagi nanti." }, { status: 429 });
  try {
    return json({ target: await addFacebookTarget(workspace.id, params.id) }, { status: 201 });
  } catch (error) {
    if (error instanceof PostInputError) return json({ error: [error.message, ...error.problems].join(" ") }, { status: 400 });
    throw error;
  }
};
