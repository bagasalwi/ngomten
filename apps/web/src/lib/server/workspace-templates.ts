import { db, schema, writeTemplateLogoSize } from "@ngomten/database";
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { savedTemplateDefaults } from "@ngomten/content-engine";
import { setLogoSize } from "@ngomten/template-engine";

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
    .values({ workspaceId, templateId, defaultConfig: await savedTemplateDefaults(workspaceId, templateId), isEnabled, sort: sort ?? 0, createdAt: now, updatedAt: now })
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

/**
 * Saves Template → Ukuran logo: the size of every template that has none of its own (`size`), and
 * per template a size of its own or null to follow the workspace again (`own`). Only the logo size
 * in a saved default changes; the rest of it, and content that exists, stay. All or nothing.
 */
export async function saveWorkspaceLogoSize(workspaceId: string, { size, own = {} }: { size?: number; own?: Record<string, number | null> }) {
  const now = new Date();
  const rows = schema.workspaceTemplates;
  await db.transaction(async (tx) => {
    if (size !== undefined) await writeTemplateLogoSize(workspaceId, size, tx as unknown as typeof db);
    for (const [templateId, value] of Object.entries(own)) {
      const where = and(eq(rows.workspaceId, workspaceId), eq(rows.templateId, templateId));
      const [row] = await tx.select({ defaultConfig: rows.defaultConfig }).from(rows).where(where).limit(1).for("update");
      if (!row) continue;
      await tx.update(rows).set({ defaultConfig: setLogoSize(templateId, row.defaultConfig || {}, value), updatedAt: now }).where(where);
      // As with a saved default: new outputs record a new template version.
      await tx.update(schema.templates).set({ version: sql.raw("version + 1"), updatedAt: now }).where(eq(schema.templates.id, templateId));
    }
  });
}
