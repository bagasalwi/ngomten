import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq, max } from "drizzle-orm";
import { workspaceTemplateDefaults } from "@mokusocial/content-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";

/**
 * Workspace admins add a bank template to their workspace ("Tambah dari bank", isEnabled true)
 * or remove it (false). Removing keeps the workspace's saved defaults and name, so adding it back
 * restores them. Only templates the App Admin has active in the bank can be added.
 */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.isEnabled !== "boolean") return json({ error: "isEnabled harus boolean." }, { status: 400 });
  const [template] = await db.select({ id: schema.templates.id, isActive: schema.templates.isActive }).from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template not found" }, { status: 404 });
  if (body.isEnabled && !template.isActive) return json({ error: "Template ini sedang dinonaktifkan di bank template." }, { status: 409 });
  const now = new Date();
  const [own] = await db.select({ isEnabled: schema.workspaceTemplates.isEnabled }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.templateId, template.id))).limit(1);
  // A template added (again) goes to the end of the workspace's list.
  const [{ last } = { last: null }] = await db.select({ last: max(schema.workspaceTemplates.sort) }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.isEnabled, true)));
  const sort = body.isEnabled && !own?.isEnabled ? Number(last ?? -1) + 1 : undefined;
  await db.insert(schema.workspaceTemplates)
    .values({ workspaceId: workspace.id, templateId: template.id, defaultConfig: await workspaceTemplateDefaults(workspace.id, template.id), isEnabled: body.isEnabled, sort: sort ?? 0, createdAt: now, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { isEnabled: body.isEnabled, ...(sort !== undefined ? { sort } : {}), updatedAt: now } });
  return json({ templateId: template.id, isEnabled: body.isEnabled });
};
