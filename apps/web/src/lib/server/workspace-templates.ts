import { db, schema } from "@ngomten/database";
import { and, eq, max } from "drizzle-orm";
import { workspaceTemplateDefaults } from "@ngomten/content-engine";

/**
 * Adds a bank template to a workspace (isEnabled true) or removes it (false). Removing keeps the
 * workspace's saved defaults and name, so adding it back restores them; a template added (again)
 * goes to the end of the workspace's list. The caller checks the bank template is active.
 */
export async function setWorkspaceTemplateEnabled(workspaceId: string, templateId: string, isEnabled: boolean) {
  const now = new Date();
  const [own] = await db.select({ isEnabled: schema.workspaceTemplates.isEnabled }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId))).limit(1);
  const [{ last } = { last: null }] = await db.select({ last: max(schema.workspaceTemplates.sort) }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.isEnabled, true)));
  const sort = isEnabled && !own?.isEnabled ? Number(last ?? -1) + 1 : undefined;
  await db.insert(schema.workspaceTemplates)
    .values({ workspaceId, templateId, defaultConfig: await workspaceTemplateDefaults(workspaceId, templateId), isEnabled, sort: sort ?? 0, createdAt: now, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { isEnabled, ...(sort !== undefined ? { sort } : {}), updatedAt: now } });
}
