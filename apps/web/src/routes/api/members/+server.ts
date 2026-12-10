import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isWorkspaceRole } from "@ngomten/database";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { addMemberByEmail, audit, listInvites, listMembers } from "$lib/server/members";

/** The active workspace's members and open invites (its admins and the App Admin). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const [members, invites] = await Promise.all([listMembers(workspace.id), listInvites(workspace.id)]);
  return json({ members, invites });
};

/**
 * Add by email { email, name?, role }: an existing account is invited (it joins once its owner
 * accepts), a new address gets an account: a "Buat password" email when email is set up, else a
 * one-time password (to be changed at the first sign-in).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!isWorkspaceRole(body?.role)) return json({ error: "Pilih peran: Admin atau Creator." }, { status: 400 });
  const actor = { userId: user.id, appAdmin: isAppAdmin(user) };
  const result = await addMemberByEmail(workspace.id, { email: String(body?.email ?? ""), name: String(body?.name ?? ""), role: body.role }, actor, { origin: url.origin });
  if (result.status !== 201) return json({ error: result.error }, { status: result.status });
  await audit(result.invited ? "workspace.member_invited" : "workspace.member_added", workspace.id, user.id, { userId: result.userId, role: body.role, created: result.created, byAppAdmin: actor.appAdmin });
  return json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
};
