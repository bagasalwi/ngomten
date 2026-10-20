import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isWorkspaceRole } from "@mokusocial/database";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { addMemberByEmail, audit, listMembers } from "$lib/server/members";

/** The active workspace's members (its admins and the App Admin). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json({ members: await listMembers(workspace.id) });
};

/** Add by email { email, name?, role }: an existing account joins, a new one gets a one-time password. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!isWorkspaceRole(body?.role)) return json({ error: "Pilih peran: Admin atau Creator." }, { status: 400 });
  const result = await addMemberByEmail(workspace.id, { email: String(body?.email ?? ""), name: String(body?.name ?? ""), role: body.role });
  if (result.status !== 201) return json({ error: result.error }, { status: result.status });
  await audit("workspace.member_added", workspace.id, user.id, { userId: result.userId, role: body.role, created: result.created, byAppAdmin: isAppAdmin(user) });
  return json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
};
