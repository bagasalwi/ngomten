import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { loginResponse, pendingLogin, service, serviceErrorResponse } from "$lib/server/social-logins";

/** The verification code Instagram sent (2FA app/SMS, or a security check by email/SMS). */
export const POST: RequestHandler = async ({ locals, params, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const item = pendingLogin(params.loginId, workspace.id, user.id, "instagram");
  if (rateLimited(`ig-code:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialCode)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan kode. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.replace(/\s+/g, "") : "";
  if (!/^[A-Za-z0-9]{4,12}$/.test(code)) return json({ state: "needs_code", message: "Masukkan kode yang dikirim Instagram." }, { status: 400 });
  try {
    return loginResponse(await service().post<ServiceLogin>(`/ig/login/${encodeURIComponent(params.loginId)}/code`, { code }, 45_000), item);
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
