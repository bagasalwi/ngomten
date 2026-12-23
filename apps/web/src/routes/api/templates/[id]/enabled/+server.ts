import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { setWorkspaceTemplateEnabled } from "$lib/server/workspace-templates";

/**
 * Workspace admins remove one template from their workspace ("Hapus dari workspace", isEnabled
 * false) or add it back (true, the toast's Urungkan); PUT /api/templates/enabled chooses many at
 * once. Removing keeps the workspace's saved defaults and name, so adding it back restores them.
 * Only templates the App Admin has active in the bank can be added.
 */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.isEnabled !== "boolean") return json({ error: "isEnabled harus boolean." }, { status: 400 });
  const [template] = await db.select({ id: schema.templates.id, isActive: schema.templates.isActive }).from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template not found" }, { status: 404 });
  if (body.isEnabled && !template.isActive) return json({ error: "Template ini sedang dinonaktifkan di bank template." }, { status: 409 });
  await setWorkspaceTemplateEnabled(workspace.id, template.id, body.isEnabled);
  return json({ templateId: template.id, isEnabled: body.isEnabled });
};
