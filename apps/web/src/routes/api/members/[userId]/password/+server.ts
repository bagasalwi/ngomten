import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { audit, memberActionError, memberTarget, resetPassword } from "$lib/server/members";

/**
 * A new one-time password for a member whose account belongs to this workspace only. Returned
 * once (never logged); every session of the account ends.
 */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await memberTarget(workspace.id, params.userId);
  if (!target) return json({ error: "Anggota tidak ditemukan." }, { status: 404 });
  const refused = memberActionError({ userId: user.id, appAdmin: isAppAdmin(user) }, target, "password");
  if (refused) return json({ error: refused }, { status: 403 });
  const temporaryPassword = await resetPassword(target.userId);
  await audit("workspace.member_password_reset", workspace.id, user.id, { userId: target.userId });
  return json({ temporaryPassword }, { headers: { "Cache-Control": "no-store" } });
};
