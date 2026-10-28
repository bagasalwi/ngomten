import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { audit, cancelInvite } from "$lib/server/members";

/** Withdraw an invite the invited account has not answered yet. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (!(await cancelInvite(workspace.id, params.userId))) return json({ error: "Undangan tidak ditemukan." }, { status: 404 });
  await audit("workspace.invite_cancelled", workspace.id, user.id, { userId: params.userId });
  return json({ success: true });
};
