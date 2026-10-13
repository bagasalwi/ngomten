import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { getWorkspace, validateWorkspaceName } from "$lib/server/workspace-admin";

/** App Admin: rename a workspace { name }. The slug stays, so links and ids keep working. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const workspace = await getWorkspace(params.id);
  if (!workspace) return json({ error: "Workspace tidak ditemukan." }, { status: 404 });
  const body = await request.json().catch(() => null);
  const nameError = validateWorkspaceName(body?.name);
  if (nameError) return json({ error: nameError, fields: { name: nameError } }, { status: 400 });
  const name = String(body.name).trim();
  await db.update(schema.workspaces).set({ name, updatedAt: new Date() }).where(eq(schema.workspaces.id, workspace.id));
  return json({ workspace: { ...workspace, name } });
};
