import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { accountRow, readSecret, type InstagramSecret } from "$lib/server/social-accounts";
import { instagramWindowEnabled, loginResponse, rememberLogin, requireSecrets, service, serviceErrorResponse } from "$lib/server/social-logins";

/**
 * Start an Instagram login on instagram.com in the server browser (Steel) { proxy? }. The answer
 * carries the window link (viewUrl) once ready; poll GET …/login/[loginId]. Any verification
 * Instagram asks for happens in that window; no password reaches Mokusocial.
 */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (!instagramWindowEnabled()) return json({ state: "failed", message: "Login lewat jendela belum tersedia. Pakai \"Tempel session\"." }, { status: 503 });
  if (rateLimited(`ig-window:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialLogin)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan login. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const proxy = typeof body?.proxy === "string" && body.proxy.trim() ? body.proxy.trim() : null;
  if (proxy && proxy.length > 500) return json({ state: "failed", message: "Proxy terlalu panjang." }, { status: 400 });
  // Reconnecting keeps the same device settings (Instagram trusts a known device more).
  const existing = await accountRow(workspace.id, "instagram");
  let settings: Record<string, unknown> | undefined;
  try { settings = existing ? readSecret<InstagramSecret>(existing)?.settings : undefined; } catch { settings = undefined; }
  try {
    const login = await service().post<ServiceLogin>("/ig/window", { proxy, settings }, 90_000);
    const item = { workspaceId: workspace.id, userId: user.id, platform: "instagram" as const, proxy };
    rememberLogin(login.loginId, item);
    return loginResponse(login, { ...item, created: Date.now() });
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
