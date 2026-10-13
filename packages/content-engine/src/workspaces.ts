/**
 * Workspace lookups shared by the web app and the worker. Content, and everything that hangs off
 * it (outputs, assets, captions, slides, renders, publications), belongs to the workspace in
 * contents.workspace_id; template defaults come from workspace_templates.
 */
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";

export type TemplateRow = typeof schema.templates.$inferSelect;
/** A catalogue template as one workspace sees it: its defaults, and isActive only when enabled there too. */
export type WorkspaceTemplate = TemplateRow & { isEnabled: boolean; sort: number };

export async function workspaceIdForContent(contentId: string, database = db): Promise<string | null> {
  const [row] = await database.select({ workspaceId: schema.contents.workspaceId }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
  return row?.workspaceId ?? null;
}

export async function workspaceIdForOutput(outputId: string, database = db): Promise<string | null> {
  const [row] = await database.select({ workspaceId: schema.contents.workspaceId }).from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(eq(schema.contentOutputs.id, outputId)).limit(1);
  return row?.workspaceId ?? null;
}

/** The workspace a job acts in, from its payload (contentId first, then outputId); null for system jobs. */
export async function workspaceIdForJobPayload(payload: Record<string, unknown> | null | undefined, database = db): Promise<string | null> {
  if (typeof payload?.workspaceId === "string" && payload.workspaceId) return payload.workspaceId;
  if (typeof payload?.contentId === "string" && payload.contentId) return workspaceIdForContent(payload.contentId, database);
  if (typeof payload?.outputId === "string" && payload.outputId) return workspaceIdForOutput(payload.outputId, database);
  return null;
}

/** The workspace's saved defaults for one template; {} when it has none (code defaults still apply). */
export async function workspaceTemplateDefaults(workspaceId: string | null | undefined, templateId: string | null | undefined, database = db): Promise<Record<string, any>> {
  if (!workspaceId || !templateId) return {};
  const [row] = await database.select({ defaultConfig: schema.workspaceTemplates.defaultConfig }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId))).limit(1);
  return (row?.defaultConfig as Record<string, any>) || {};
}

/** Whether a template may be used in a workspace: active in the catalogue and not switched off there. */
export async function isTemplateEnabledInWorkspace(workspaceId: string, templateId: string, database = db): Promise<boolean> {
  const [row] = await database.select({ isEnabled: schema.workspaceTemplates.isEnabled }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId))).limit(1);
  return row ? Boolean(row.isEnabled) : true;
}

/**
 * The catalogue as a workspace sees it. `defaultConfig` is the workspace's own default (empty
 * when it has none), so pages and editors that read template.defaultConfig keep working.
 */
export async function listWorkspaceTemplates(workspaceId: string, database = db): Promise<WorkspaceTemplate[]> {
  const [templates, overrides] = await Promise.all([
    database.select().from(schema.templates),
    database.select().from(schema.workspaceTemplates).where(eq(schema.workspaceTemplates.workspaceId, workspaceId)),
  ]);
  const byTemplate = new Map(overrides.map((row) => [row.templateId, row]));
  return templates.map((template) => {
    const own = byTemplate.get(template.id);
    const isEnabled = own ? Boolean(own.isEnabled) : true;
    return {
      ...template,
      defaultConfig: (own?.defaultConfig as Record<string, any>) || {},
      isActive: Boolean(template.isActive) && isEnabled,
      isEnabled,
      sort: own?.sort ?? 0,
    };
  });
}
