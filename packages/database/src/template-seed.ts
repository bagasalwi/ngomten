import { and, eq } from "drizzle-orm";
import type { Database } from "./client";
import * as schema from "./schema";

/**
 * The template seed: what a fresh database needs before any template shows up in the app.
 * `seeds/templates.json` holds the catalogue (the `templates` bank) and, per workspace, the
 * templates it took from the bank with their saved defaults. The file is written by
 * scripts/export-template-seed.ts from a running database and read by scripts/seed-templates.ts.
 *
 * Seeding only adds what is missing, so it is safe to run again; `replace` makes rows that are
 * already there take the file's values (saved template defaults are overwritten).
 */
export type SeedTemplate = { id: string; name: string; slug: string; type: string; version: number; renderer: string; defaultConfig: Record<string, any>; schema: Record<string, any>; isActive: boolean };
export type SeedWorkspaceTemplate = { templateId: string; displayName: string | null; defaultConfig: Record<string, any>; isEnabled: boolean; sort: number };
export type SeedWorkspace = { id: string; name: string; slug: string; brand: Record<string, any> | null; templates: SeedWorkspaceTemplate[] };
export type TemplateSeed = { templates: SeedTemplate[]; workspaces: SeedWorkspace[] };

export type TemplateSeedState = { templateIds: string[]; workspaceIds: string[]; workspaceTemplates: { workspaceId: string; templateId: string }[] };
type WorkspaceTemplateRow = SeedWorkspaceTemplate & { workspaceId: string };
export type TemplateSeedPlan = {
  templates: { insert: SeedTemplate[]; update: SeedTemplate[] };
  workspaces: { insert: Omit<SeedWorkspace, "templates">[] };
  workspaceTemplates: { insert: WorkspaceTemplateRow[]; update: WorkspaceTemplateRow[] };
  /** Rows the database already had and this run leaves as they are. */
  kept: { templates: number; workspaces: number; workspaceTemplates: number };
};

/** What seeding has to write, given what the database already holds. Changes nothing itself. */
export function planTemplateSeed(seed: TemplateSeed, existing: TemplateSeedState, options: { replace?: boolean } = {}): TemplateSeedPlan {
  const haveTemplate = new Set(existing.templateIds);
  const haveWorkspace = new Set(existing.workspaceIds);
  const haveRow = new Set(existing.workspaceTemplates.map((row) => `${row.workspaceId}|${row.templateId}`));
  const plan: TemplateSeedPlan = { templates: { insert: [], update: [] }, workspaces: { insert: [] }, workspaceTemplates: { insert: [], update: [] }, kept: { templates: 0, workspaces: 0, workspaceTemplates: 0 } };
  for (const template of seed.templates) {
    if (!haveTemplate.has(template.id)) plan.templates.insert.push(template);
    else if (options.replace) plan.templates.update.push(template);
    else plan.kept.templates += 1;
  }
  for (const { templates, ...workspace } of seed.workspaces) {
    // A workspace that exists keeps its own name and brand, with or without `replace`.
    if (haveWorkspace.has(workspace.id)) plan.kept.workspaces += 1;
    else plan.workspaces.insert.push(workspace);
    for (const template of templates) {
      const row = { workspaceId: workspace.id, ...template };
      if (!haveRow.has(`${workspace.id}|${template.templateId}`)) plan.workspaceTemplates.insert.push(row);
      else if (options.replace) plan.workspaceTemplates.update.push(row);
      else plan.kept.workspaceTemplates += 1;
    }
  }
  return plan;
}

const UPLOADED_FILE = /^\/(api\/storage|uploads)\/|\/storage\/uploads\//;
const CREDENTIAL_KEY = /api_?key|secret|password|passwd|token|cookie|session/i;

/** Every string in a JSON value and every key, however deep. */
function walk(value: unknown, onString: (text: string) => void, onKey: (key: string) => void): void {
  if (typeof value === "string") onString(value);
  else if (Array.isArray(value)) for (const item of value) walk(item, onString, onKey);
  else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) { onKey(key); walk(item, onString, onKey); }
}

/**
 * Problems that make a seed file unfit to commit or to load: ids used twice, a workspace listing
 * a template the catalogue lacks, a reference to an uploaded file (it exists only on the machine
 * it was uploaded to) and anything that looks like a credential. An empty list means it is sound.
 */
export function checkTemplateSeed(seed: TemplateSeed): string[] {
  const problems: string[] = [];
  const inspect = (label: string, value: unknown) => walk(value,
    (text) => { if (UPLOADED_FILE.test(text)) problems.push(`${label} points at an uploaded file: ${text}`); },
    (key) => { if (CREDENTIAL_KEY.test(key)) problems.push(`${label} holds a key that looks like a credential: ${key}`); });
  const ids = new Set<string>(), slugs = new Set<string>();
  for (const template of seed.templates) {
    if (ids.has(template.id)) problems.push(`template id twice: ${template.id}`);
    else if (slugs.has(template.slug)) problems.push(`template slug twice: ${template.slug}`);
    ids.add(template.id); slugs.add(template.slug);
  }
  for (const template of new Map(seed.templates.map((template) => [template.id, template])).values()) inspect(template.id, [template.defaultConfig, template.schema]);
  const workspaceIds = new Set<string>();
  for (const workspace of seed.workspaces) {
    if (workspaceIds.has(workspace.id)) problems.push(`workspace id twice: ${workspace.id}`);
    workspaceIds.add(workspace.id);
    for (const template of workspace.templates) if (!ids.has(template.templateId)) problems.push(`${workspace.id} lists a template the catalogue does not have: ${template.templateId}`);
    inspect(`${workspace.id} brand`, workspace.brand);
    for (const template of workspace.templates) inspect(`${workspace.id} / ${template.templateId}`, template.defaultConfig);
  }
  return problems;
}

/** What the database holds now, in the shape `planTemplateSeed` takes. */
export async function readTemplateSeedState(db: Database): Promise<TemplateSeedState> {
  const [templates, workspaces, workspaceTemplates] = await Promise.all([
    db.select({ id: schema.templates.id }).from(schema.templates),
    db.select({ id: schema.workspaces.id }).from(schema.workspaces),
    db.select({ workspaceId: schema.workspaceTemplates.workspaceId, templateId: schema.workspaceTemplates.templateId }).from(schema.workspaceTemplates),
  ]);
  return { templateIds: templates.map((row) => row.id), workspaceIds: workspaces.map((row) => row.id), workspaceTemplates };
}

/** Writes a plan in one transaction: either all of it lands or none. */
export async function applyTemplateSeed(db: Database, plan: TemplateSeedPlan): Promise<void> {
  await db.transaction(async (tx) => {
    for (const template of plan.templates.insert) await tx.insert(schema.templates).values(template);
    for (const { id, ...values } of plan.templates.update) await tx.update(schema.templates).set({ ...values, updatedAt: new Date() }).where(eq(schema.templates.id, id));
    for (const workspace of plan.workspaces.insert) await tx.insert(schema.workspaces).values(workspace);
    for (const row of plan.workspaceTemplates.insert) await tx.insert(schema.workspaceTemplates).values(row);
    for (const { workspaceId, templateId, ...values } of plan.workspaceTemplates.update) {
      await tx.update(schema.workspaceTemplates).set({ ...values, updatedAt: new Date() })
        .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId)));
    }
  });
}
