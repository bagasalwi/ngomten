import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { workspaceTemplateDefaults } from "@mokusocial/content-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";

/** Workspace admins switch a catalogue template on or off for their workspace. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.isEnabled !== "boolean") return json({ error: "isEnabled harus boolean." }, { status: 400 });
  const [template] = await db.select({ id: schema.templates.id }).from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template not found" }, { status: 404 });
  const now = new Date();
  await db.insert(schema.workspaceTemplates)
    .values({ workspaceId: workspace.id, templateId: template.id, defaultConfig: await workspaceTemplateDefaults(workspace.id, template.id), isEnabled: body.isEnabled, createdAt: now, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { isEnabled: body.isEnabled, updatedAt: now } });
  return json({ templateId: template.id, isEnabled: body.isEnabled });
};
