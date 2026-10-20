import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { ServiceLogin } from "@mokusocial/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { accountRow, readSecret, type InstagramSecret } from "$lib/server/social-accounts";
import { loginResponse, requireSecrets, service, serviceErrorResponse } from "$lib/server/social-logins";

/** Fallback: the `sessionid` cookie copied from a browser logged in to Instagram { sessionId, proxy? }. */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`ig-import:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.socialLogin)) {
    return json({ state: "failed", message: "Terlalu banyak percobaan. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().replace(/^sessionid=/, "").replace(/;$/, "") : "";
  const proxy = typeof body?.proxy === "string" && body.proxy.trim() ? body.proxy.trim() : null;
  if (!/^\d+(%3A|:)[A-Za-z0-9%:_-]{20,280}$/.test(sessionId) || (proxy && proxy.length > 500)) {
    return json({ state: "failed", message: "Itu bukan sessionid Instagram. Salin nilai cookie \"sessionid\" dari instagram.com." }, { status: 400 });
  }
  const existing = await accountRow(workspace.id, "instagram");
  let settings: Record<string, unknown> | undefined;
  try { settings = existing ? readSecret<InstagramSecret>(existing)?.settings : undefined; } catch { settings = undefined; }
  try {
    const result = await service().post<{ state: string; message?: string; result?: any }>("/ig/import", { sessionId, proxy, settings }, 60_000);
    const login: ServiceLogin = { loginId: `import_${Date.now()}`, platform: "instagram", state: result.state === "connected" ? "connected" : "failed", message: result.message, result: result.result };
    return loginResponse(login, { workspaceId: workspace.id, userId: user.id, platform: "instagram", proxy, created: Date.now() });
  } catch (err) {
    return serviceErrorResponse(err);
  }
};
