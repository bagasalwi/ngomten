import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { loginResponse, pendingLogin, service, serviceErrorResponse } from "$lib/server/social-logins";

/** Poll a login that is still working (state "waiting"). */
export const GET: RequestHandler = async ({ locals, params }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  const item = pendingLogin(params.loginId, workspace.id, user.id, "instagram");
  try {
    return loginResponse(await service().get<ServiceLogin>(`/ig/login/${encodeURIComponent(params.loginId)}`, 20_000), item);
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
