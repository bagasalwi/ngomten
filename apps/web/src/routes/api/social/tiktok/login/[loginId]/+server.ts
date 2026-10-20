import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { loginResponse, pendingLogin, service, serviceErrorResponse } from "$lib/server/social-logins";

/** Long poll of a TikTok login: the window link, then "connected" (or failed / timeout). */
export const GET: RequestHandler = async ({ locals, params }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  const item = pendingLogin(params.loginId, workspace.id, user.id, "tiktok");
  try {
    return loginResponse(await service().get<ServiceLogin>(`/tt/login/${encodeURIComponent(params.loginId)}`, 30_000), item);
  } catch (err) {
    return serviceErrorResponse(err);
  }
};

/** The person closed the dialog: stop the login (the server browser closes). */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  pendingLogin(params.loginId, workspace.id, user.id, "tiktok");
  await service().delete(`/logins/${encodeURIComponent(params.loginId)}`).catch(() => null);
  return json({ success: true });
};
