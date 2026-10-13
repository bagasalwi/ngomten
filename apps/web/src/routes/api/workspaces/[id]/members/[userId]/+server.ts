import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isWorkspaceRole } from "@mokusocial/database";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { getMember, removeMember, setMember } from "$lib/server/workspace-admin";

/** App Admin: change a member's role { role: "admin" | "creator" }. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const member = await getMember(params.id, params.userId);
  if (!member) return json({ error: "Anggota tidak ditemukan." }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!isWorkspaceRole(body?.role)) return json({ error: "Peran harus admin atau creator." }, { status: 400 });
  await setMember(params.id, params.userId, body.role);
  return json({ member: { workspaceId: params.id, userId: params.userId, role: body.role } });
};

/** App Admin: remove a member. Their content stays in the workspace. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const member = await getMember(params.id, params.userId);
  if (!member) return json({ error: "Anggota tidak ditemukan." }, { status: 404 });
  await removeMember(params.id, params.userId);
  return json({ success: true });
};
