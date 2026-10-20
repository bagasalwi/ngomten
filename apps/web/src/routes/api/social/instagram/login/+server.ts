import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { accountRow, readSecret, type InstagramSecret } from "$lib/server/social-accounts";
import { loginResponse, rememberLogin, requireSecrets, service, serviceErrorResponse } from "$lib/server/social-logins";

/**
 * Connect (or reconnect) the workspace's Instagram account { username, password, proxy? }.
 * Answers "connected", or "needs_code" with a loginId for the code step, or "failed" with a message.
 */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`ig-login:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialLogin)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan login. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().replace(/^@/, "") : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const proxy = typeof body?.proxy === "string" && body.proxy.trim() ? body.proxy.trim() : null;
  if (!/^[A-Za-z0-9._]{1,30}$/.test(username) || !password || password.length > 256 || (proxy && proxy.length > 500)) {
    return json({ state: "failed", message: "Isi username dan password Instagram dengan benar." }, { status: 400 });
  }
  // Reconnecting keeps the same device (Instagram trusts a known device more).
  const existing = await accountRow(workspace.id, "instagram");
  let settings: Record<string, unknown> | undefined;
  try { settings = existing ? readSecret<InstagramSecret>(existing)?.settings : undefined; } catch { settings = undefined; }
  try {
    const login = await service().post<ServiceLogin>("/ig/login", { username, password, proxy, settings }, 45_000);
    const item = { workspaceId: workspace.id, userId: user.id, platform: "instagram" as const, password, proxy };
    rememberLogin(login.loginId, item);
    return loginResponse(login, { ...item, created: Date.now() });
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
