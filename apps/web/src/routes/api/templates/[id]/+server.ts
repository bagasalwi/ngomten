import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";

/** Workspace admins rename a template for their workspace (empty = the bank name). */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.displayName !== "string") return json({ error: "Nama tampilan tidak valid." }, { status: 400 });
  const displayName = body.displayName.trim();
  if (displayName.length > 120) return json({ error: "Nama tampilan maksimal 120 karakter." }, { status: 400 });
  const [row] = await db.select({ templateId: schema.workspaceTemplates.templateId }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.templateId, params.id), eq(schema.workspaceTemplates.isEnabled, true))).limit(1);
  if (!row) return json({ error: "Template belum ada di workspace ini." }, { status: 404 });
  await db.update(schema.workspaceTemplates).set({ displayName: displayName || null, updatedAt: new Date() })
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.templateId, params.id)));
  return json({ templateId: params.id, displayName: displayName || null });
};
