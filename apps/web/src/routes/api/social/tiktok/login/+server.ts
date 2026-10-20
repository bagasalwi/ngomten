import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { loginResponse, rememberLogin, requireSecrets, service, serviceErrorResponse, tiktokEnabled, tiktokWindowEnabled } from "$lib/server/social-logins";

/**
 * Start a TikTok login { username, proxy? }: a browser opens on the server (Steel) and the answer
 * carries the window link (viewUrl, under /social-view/) once it is ready; poll GET …/[loginId].
 */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (!tiktokEnabled()) return json({ state: "failed", message: "Koneksi TikTok belum diaktifkan di server ini." }, { status: 503 });
  if (!tiktokWindowEnabled()) return json({ state: "failed", message: "Login lewat jendela belum tersedia. Pakai \"Tempel session\"." }, { status: 503 });
  if (rateLimited(`tt-login:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialLogin)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan login. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().replace(/^@/, "") : "";
  const proxy = typeof body?.proxy === "string" && body.proxy.trim() ? body.proxy.trim() : null;
  if (!/^[A-Za-z0-9._]{2,24}$/.test(username) || (proxy && proxy.length > 500)) {
    return json({ state: "failed", message: "Isi username TikTok (tanpa @) dengan benar." }, { status: 400 });
  }
  try {
    const login = await service().post<ServiceLogin>("/tt/login", { username, proxy }, 90_000);
    const item = { workspaceId: workspace.id, userId: user.id, platform: "tiktok" as const, proxy };
    rememberLogin(login.loginId, item);
    return loginResponse(login, { ...item, created: Date.now() });
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
