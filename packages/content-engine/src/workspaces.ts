/**
 * Workspace lookups shared by the web app and the worker. Content, and everything that hangs off
 * it (outputs, assets, captions, slides, renders, publications), belongs to the workspace in
 * contents.workspace_id; template defaults come from workspace_templates.
 */
import { db, schema, getActiveCaptionProfile, getWorkspaceBrandRow, type CaptionProfileRow } from "@ngomten/database";
import { readCaptionRules, readContentTypePresets, readTemplateLogoSize, readWorkKindPresets } from "@ngomten/database";
import { mergeContentTypePresets, mergeWorkKindPresets, normalizeStyleRules, type CaptionStyleRules, type ContentTypeId, type ContentTypePreset, type WorkKindId, type WorkKindPreset } from "@ngomten/caption-engine";
import { normalizeBrand, normalizeLogoSize, RENDER_ONLY_TEMPLATE_IDS, withLogoSize, type WorkspaceBrand } from "@ngomten/template-engine";
import { STARTER_CAPTION_PROFILE, type CaptionProfileInput } from "@ngomten/caption-engine";
import { and, eq } from "drizzle-orm";

export type TemplateRow = typeof schema.templates.$inferSelect;
/**
 * A bank template as one workspace sees it: its defaults, whether the workspace took it from the
 * bank (isEnabled), its order and its display name. isActive is true only when it is active in
 * the bank AND enabled in the workspace; bankActive is the App Admin's global flag alone.
 * hasSavedDefault: the workspace saved a default of its own ("Jadikan default").
 */
export type WorkspaceTemplate = TemplateRow & { isEnabled: boolean; sort: number; displayName: string | null; bankName: string; bankActive: boolean; hasSavedDefault: boolean };

/** The workspace's brand identity (empty brand when it has none, or no such workspace). */
export async function workspaceBrand(workspaceId: string | null | undefined, database = db): Promise<WorkspaceBrand> {
  const row = await getWorkspaceBrandRow(workspaceId, database);
  return normalizeBrand(row?.brand, row?.name);
}

export async function workspaceBrandForOutput(outputId: string, database = db): Promise<WorkspaceBrand> {
  return workspaceBrand(await workspaceIdForOutput(outputId, database), database);
}

/**
 * The caption style generation uses in a workspace: its active caption profile, or the neutral
 * starter profile when it has none (profileRow null). Provider settings are not part of it.
 */
/**
 * The workspace's Tipe konten presets, Jenis karya presets and caption style rules (app_settings,
 * no migration): the engine's defaults with the workspace's edits on top.
 */
export async function workspaceCaptionRules(workspaceId: string | null | undefined): Promise<{ presets: Record<ContentTypeId, ContentTypePreset>; kinds: Record<WorkKindId, WorkKindPreset>; rules: CaptionStyleRules }> {
  if (!workspaceId) return { presets: mergeContentTypePresets(null), kinds: mergeWorkKindPresets(null), rules: normalizeStyleRules(null) };
  const [presets, kinds, rules] = await Promise.all([readContentTypePresets(workspaceId).catch(() => null), readWorkKindPresets(workspaceId).catch(() => null), readCaptionRules(workspaceId).catch(() => null)]);
  return { presets: mergeContentTypePresets(presets), kinds: mergeWorkKindPresets(kinds), rules: normalizeStyleRules(rules) };
}

export async function workspaceCaptionProfile(workspaceId: string | null | undefined, database = db): Promise<{ profile: CaptionProfileInput; profileRow: CaptionProfileRow | null }> {
  const row = await getActiveCaptionProfile(workspaceId, database);
  if (!row) return { profile: { ...STARTER_CAPTION_PROFILE }, profileRow: null };
  return {
    profileRow: row,
    profile: {
      systemPrompt: row.systemPrompt, formatInstruction: row.formatInstruction, styleInstruction: row.styleInstruction,
      footerInstruction: row.footerInstruction, disclaimer: row.disclaimer ?? "", trigger: row.trigger, language: row.language,
    },
  };
}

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

/** The size of the logo in the workspace's templates (Template → Ukuran logo): a share of each design's own, 1 when not set. */
export async function workspaceLogoSize(workspaceId: string | null | undefined, database = db): Promise<number> {
  return workspaceId ? normalizeLogoSize(await readTemplateLogoSize(workspaceId, database)) : 1;
}

/** What the workspace saved for one template, as stored; {} when it saved nothing. To change it; new content starts from workspaceTemplateDefaults. */
export async function savedTemplateDefaults(workspaceId: string | null | undefined, templateId: string | null | undefined, database = db): Promise<Record<string, any>> {
  if (!workspaceId || !templateId) return {};
  const [row] = await database.select({ defaultConfig: schema.workspaceTemplates.defaultConfig }).from(schema.workspaceTemplates)
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId))).limit(1);
  return (row?.defaultConfig as Record<string, any>) || {};
}

/** What new content of a template starts from in a workspace (code defaults still apply under it): its saved default, with the workspace's logo size where that holds none. */
export async function workspaceTemplateDefaults(workspaceId: string | null | undefined, templateId: string | null | undefined, database = db): Promise<Record<string, any>> {
  if (!workspaceId || !templateId) return {};
  const [saved, logoSize] = await Promise.all([savedTemplateDefaults(workspaceId, templateId, database), workspaceLogoSize(workspaceId, database)]);
  return withLogoSize(templateId, saved, logoSize);
}

/**
 * Whether a template may be used in a workspace: active in the bank and taken into the workspace
 * (a workspace_templates row with is_enabled). A template the workspace never added is not usable.
 */
export async function isTemplateEnabledInWorkspace(workspaceId: string, templateId: string, database = db): Promise<boolean> {
  const [row] = await database.select({ isEnabled: schema.workspaceTemplates.isEnabled, isActive: schema.templates.isActive })
    .from(schema.workspaceTemplates)
    .innerJoin(schema.templates, eq(schema.templates.id, schema.workspaceTemplates.templateId))
    .where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, templateId))).limit(1);
  return Boolean(row?.isEnabled) && Boolean(row?.isActive);
}

/**
 * The bank as a workspace sees it, in the workspace's order (its templates first, by sort; the
 * rest of the bank after). `defaultConfig` is what new content starts from in this workspace (as
 * workspaceTemplateDefaults; `asSaved` gives the stored default alone), so pages and editors that
 * read template.defaultConfig show it, and `name` is the workspace's display name when it set one
 * (`bankName` keeps the bank's).
 */
export async function listWorkspaceTemplates(workspaceId: string, database = db, { asSaved = false } = {}): Promise<WorkspaceTemplate[]> {
  const [logoSize, templates, overrides] = await Promise.all([
    asSaved ? 1 : workspaceLogoSize(workspaceId, database),
    database.select().from(schema.templates),
    database.select().from(schema.workspaceTemplates).where(eq(schema.workspaceTemplates.workspaceId, workspaceId)),
  ]);
  const byTemplate = new Map(overrides.map((row) => [row.templateId, row]));
  // Render-only rows: builder designs are listed from layer_templates, photo designs as Reels come from "Jadikan video".
  return templates.filter((template) => !RENDER_ONLY_TEMPLATE_IDS.includes(template.id)).map((template) => {
    const own = byTemplate.get(template.id);
    const isEnabled = Boolean(own?.isEnabled);
    const displayName = own?.displayName?.trim() || null;
    const saved = (own?.defaultConfig as Record<string, any>) || {};
    return {
      ...template,
      name: displayName || template.name,
      bankName: template.name,
      displayName,
      defaultConfig: withLogoSize(template.id, saved, logoSize),
      hasSavedDefault: Object.keys(saved).length > 0,
      isActive: Boolean(template.isActive) && isEnabled,
      bankActive: Boolean(template.isActive),
      isEnabled,
      sort: own?.sort ?? 0,
    };
  }).sort((a, b) => Number(b.isEnabled) - Number(a.isEnabled) || a.sort - b.sort || a.bankName.localeCompare(b.bankName));
}

/** Ids of the templates creators may use in a workspace (active in the bank, enabled here). */
export async function enabledTemplateIds(workspaceId: string, database = db): Promise<Set<string>> {
  return new Set((await listWorkspaceTemplates(workspaceId, database)).filter((template) => template.isActive).map((template) => template.id));
}
