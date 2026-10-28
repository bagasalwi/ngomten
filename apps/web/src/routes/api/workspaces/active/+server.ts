import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { WORKSPACE_COOKIE } from "$lib/server/workspace";
import { isHttpsRequest } from "$lib/server/auth";

/**
 * Workspace switcher: POST { workspaceId } makes it the active workspace (cookie) when the user
 * may enter it; the page reloads afterwards. Anyone signed in may call it for their own workspaces.
 */
export const POST: RequestHandler = async ({ locals, request, cookies, url }) => {
  if (!locals.user?.id) return json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const target = (locals.workspaces || []).find((workspace) => workspace.id === body?.workspaceId);
  if (!target) return json({ error: "NotFound", message: "Workspace tidak ditemukan." }, { status: 404 });
  cookies.set(WORKSPACE_COOKIE, target.id, {
    path: "/", httpOnly: true, sameSite: "lax", secure: isHttpsRequest(request, url), maxAge: 60 * 60 * 24 * 365,
  });
  return json({ workspace: target });
};
