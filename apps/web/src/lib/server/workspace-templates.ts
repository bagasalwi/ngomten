import { db, schema } from "@ngomten/database";
import { and, eq, inArray, max } from "drizzle-orm";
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

/**
 * Saves a workspace's whole choice (planTemplateChoice): `enable` in this order, `disable` off. All
 * or nothing. Saved defaults and names stay in the rows, on or off.
 */
export async function saveWorkspaceTemplateChoice(workspaceId: string, { enable, disable }: { enable: string[]; disable: string[] }) {
  const now = new Date();
  const own = schema.workspaceTemplates;
  await db.transaction(async (tx) => {
    const rows = await tx.select({ templateId: own.templateId, isEnabled: own.isEnabled, sort: own.sort }).from(own).where(eq(own.workspaceId, workspaceId));
    const known = new Map(rows.map((row) => [row.templateId, row]));
    if (disable.length) await tx.update(own).set({ isEnabled: false, updatedAt: now }).where(and(eq(own.workspaceId, workspaceId), inArray(own.templateId, disable)));
    const added = enable.map((templateId, sort) => ({ templateId, sort })).filter(({ templateId }) => !known.has(templateId));
    if (added.length) {
      await tx.insert(own).values(added.map(({ templateId, sort }) => ({ workspaceId, templateId, defaultConfig: {}, isEnabled: true, sort, createdAt: now, updatedAt: now })));
    }
    for (const [sort, templateId] of enable.entries()) {
      const row = known.get(templateId);
      if (!row || (row.isEnabled && row.sort === sort)) continue;
      await tx.update(own).set({ isEnabled: true, sort, updatedAt: now }).where(and(eq(own.workspaceId, workspaceId), eq(own.templateId, templateId)));
    }
  });
}
