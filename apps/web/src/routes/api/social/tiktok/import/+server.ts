import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { loginResponse, requireSecrets, service, serviceErrorResponse, tiktokEnabled } from "$lib/server/social-logins";

/** Fallback: a session copied from a browser { username, sessionId, targetIdc?, proxy? }, checked once. */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (!tiktokEnabled()) return json({ state: "failed", message: "Koneksi TikTok belum diaktifkan di server ini." }, { status: 503 });
  if (rateLimited(`tt-import:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialLogin)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().replace(/^@/, "") : "";
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  const targetIdc = typeof body?.targetIdc === "string" ? body.targetIdc.trim() : "";
  const proxy = typeof body?.proxy === "string" && body.proxy.trim() ? body.proxy.trim() : null;
  if (!/^[A-Za-z0-9._]{2,24}$/.test(username) || !/^[A-Za-z0-9]{10,200}$/.test(sessionId) || (targetIdc && !/^[A-Za-z0-9-]{2,64}$/.test(targetIdc))) {
    return json({ state: "failed", message: "Isi username, sessionid, dan tt-target-idc dengan benar." }, { status: 400 });
  }
  try {
    const result = await service().post<{ state: string; message?: string; result?: any }>("/tt/import", { username, sessionId, targetIdc: targetIdc || null, proxy }, 60_000);
    const login: ServiceLogin = { loginId: `import_${Date.now()}`, platform: "tiktok", state: result.state === "connected" ? "connected" : "failed", message: result.message, result: result.result };
    return loginResponse(login, { workspaceId: workspace.id, userId: user.id, platform: "tiktok", proxy, created: Date.now() });
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
