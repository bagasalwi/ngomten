import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isWorkspaceRole } from "@mokusocial/database";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { removeMember, setMember } from "$lib/server/workspace-admin";
import { audit, memberActionError, memberTarget } from "$lib/server/members";

/** Change a member's role { role: "admin" | "creator" }. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await memberTarget(workspace.id, params.userId);
  if (!target) return json({ error: "Anggota tidak ditemukan." }, { status: 404 });
  const refused = memberActionError({ userId: user.id, appAdmin: isAppAdmin(user) }, target, "role");
  if (refused) return json({ error: refused }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!isWorkspaceRole(body?.role)) return json({ error: "Pilih peran: Admin atau Creator." }, { status: 400 });
  await setMember(workspace.id, target.userId, body.role);
  await audit("workspace.member_role", workspace.id, user.id, { userId: target.userId, from: target.role, to: body.role });
  return json({ member: { userId: target.userId, role: body.role } });
};

/** Remove a member from the workspace. The account and their content stay. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await memberTarget(workspace.id, params.userId);
  if (!target) return json({ error: "Anggota tidak ditemukan." }, { status: 404 });
  const refused = memberActionError({ userId: user.id, appAdmin: isAppAdmin(user) }, target, "remove");
  if (refused) return json({ error: refused }, { status: 403 });
  await removeMember(workspace.id, target.userId);
  await audit("workspace.member_removed", workspace.id, user.id, { userId: target.userId, role: target.role });
  return json({ success: true });
};
