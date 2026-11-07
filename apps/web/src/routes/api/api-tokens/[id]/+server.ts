import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { revokeApiToken } from "$lib/server/api-tokens";

/** Cabut: the token stops working at once (kept in the list as "Dicabut"). */
export const DELETE: RequestHandler = async ({ locals, params }) => {
  const { user, workspace } = requireWorkspaceAdmin(locals);
  if (!(await revokeApiToken(workspace.id, params.id, user.id))) throw error(404, "Token tidak ditemukan atau sudah dicabut.");
  await contentEngine.logAudit("api_token.revoked", "api_token", params.id, user.id, { workspaceId: workspace.id });
  return json({ ok: true });
};
