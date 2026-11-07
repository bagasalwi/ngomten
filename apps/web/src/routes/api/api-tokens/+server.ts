import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { createApiToken, listApiTokens, parseScopes } from "$lib/server/api-tokens";

/** Token API of the active workspace (workspace admins; tokens themselves cannot reach this). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json({ tokens: await listApiTokens(workspace.id) });
};

/**
 * POST { name, scopes? } — a new token, shown once in the answer (`token`). Default scopes:
 * content:read, content:write, render (delete and publish only when asked for).
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  const { user, workspace } = requireWorkspaceAdmin(locals);
  const body = await request.json().catch(() => ({}));
  const name = typeof body?.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (!name) throw error(400, "Beri nama token, misalnya nama agennya.");
  const parsed = parseScopes(body?.scopes);
  if ("error" in parsed) throw error(400, parsed.error);
  const { token, view } = await createApiToken({ workspaceId: workspace.id, userId: user.id, name, scopes: parsed.scopes });
  await contentEngine.logAudit("api_token.created", "api_token", view.id, user.id, { name, scopes: parsed.scopes, workspaceId: workspace.id });
  return json({ token, apiToken: view }, { status: 201 });
};
