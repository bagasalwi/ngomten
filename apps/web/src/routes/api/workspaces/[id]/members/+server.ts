import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema, isWorkspaceRole } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { getMember, getWorkspace, setMember } from "$lib/server/workspace-admin";

/** App Admin: add an existing user to a workspace { userId, role: "admin" | "creator" }. */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const workspace = await getWorkspace(params.id);
  if (!workspace) return json({ error: "Workspace tidak ditemukan." }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!isWorkspaceRole(body?.role)) return json({ error: "Peran harus admin atau creator." }, { status: 400 });
  const [user] = typeof body?.userId === "string"
    ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, body.userId)).limit(1)
    : [];
  if (!user) return json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
  if (await getMember(workspace.id, user.id)) return json({ error: `${user.name} sudah menjadi anggota ${workspace.name}.` }, { status: 409 });
  await setMember(workspace.id, user.id, body.role);
  return json({ member: { workspaceId: workspace.id, userId: user.id, role: body.role } }, { status: 201 });
};
