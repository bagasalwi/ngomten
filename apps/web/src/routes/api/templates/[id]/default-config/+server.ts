import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { and, eq, sql } from "drizzle-orm";
import { savedTemplateDefaults, workspaceLogoSize } from "@ngomten/content-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import {
  isCleanReel, validateCleanReel,
  isReelsCard, validateReelsCard, isMusicLyrics, validateMusicLyrics, isMusicLayout, validateMusicLayout, isHighlight, validateHighlight, isReelsDesign, validateReelsDesign,
  keepOrFollowLogoSize,
  pickTemplateDefaultConfig,
  resolveTemplateConfig,
  validateTemplateDefaultConfig,
  withLogoSize,
} from "@ngomten/template-engine";

/**
 * "Simpan sebagai default": workspace admins save the template's default for their workspace
 * (workspace_templates). Other workspaces and the catalogue row keep their own defaults.
 */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || !body.config || typeof body.config !== "object" || Array.isArray(body.config)) {
    return json({ error: "config must be an object" }, { status: 400 });
  }
  const validationError = validateTemplateDefaultConfig(body.config);
  if (validationError) return json({ error: validationError }, { status: 400 });

  const [template] = await db.select().from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template not found" }, { status: 404 });
  if (!template.isActive) return json({ error: "Template is inactive" }, { status: 409 });

  const designConfig = pickTemplateDefaultConfig(body.config);
  const [current, logoSize] = await Promise.all([savedTemplateDefaults(workspace.id, template.id), workspaceLogoSize(workspace.id)]);
  const defaultConfig = resolveTemplateConfig(template.slug, current, designConfig);
  if (isReelsCard(template.id)) {
    const issue = validateReelsCard(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLyrics(template.id)) {
    const issue = validateMusicLyrics(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLayout(template.id)) {
    const issue = validateMusicLayout(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isHighlight(template.id)) {
    const issue = validateHighlight(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isCleanReel(template.id)) {
    const issue = validateCleanReel(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isReelsDesign(template.id)) {
    const issue = validateReelsDesign(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  // A logo at the workspace's size (Template → Ukuran logo) keeps following it; any other size becomes this template's own.
  const saved = keepOrFollowLogoSize(template.id, defaultConfig, logoSize);
  try {
    const now = new Date();
    await db.insert(schema.workspaceTemplates)
      .values({ workspaceId: workspace.id, templateId: template.id, defaultConfig: saved, isEnabled: true, createdAt: now, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { defaultConfig: saved, updatedAt: now } });
    // The catalogue revision still advances, as before, so new outputs record a new template version.
    await db.update(schema.templates).set({ version: sql.raw("version + 1"), updatedAt: now }).where(eq(schema.templates.id, template.id));
    const [updated] = await db.select({ id: schema.templates.id, slug: schema.templates.slug, version: schema.templates.version }).from(schema.templates).where(eq(schema.templates.id, template.id)).limit(1);
    return json({ template: { ...updated, defaultConfig: withLogoSize(template.id, saved, logoSize), workspaceId: workspace.id } });
  } catch (error) {
    console.error("Template default save failed", error);
    return json({ error: "Unable to save template default" }, { status: 500 });
  }
};

/**
 * "Kembalikan default bawaan": the workspace's saved default for this template is emptied, which
 * is what a workspace has when it takes a template from the bank: the template's built-in design
 * with the workspace's brand texts. Its name, order and place in the workspace stay, and outputs
 * already made keep their own design.
 */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const [template] = await db.select({ id: schema.templates.id, slug: schema.templates.slug }).from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template not found" }, { status: 404 });
  const own = and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.templateId, template.id));
  const [row] = await db.select({ templateId: schema.workspaceTemplates.templateId }).from(schema.workspaceTemplates).where(own).limit(1);
  if (!row) return json({ error: "Template ini belum ada di workspace." }, { status: 404 });
  try {
    const now = new Date();
    await db.update(schema.workspaceTemplates).set({ defaultConfig: {}, updatedAt: now }).where(own);
    // As with a saved default: new outputs record a new template version.
    await db.update(schema.templates).set({ version: sql.raw("version + 1"), updatedAt: now }).where(eq(schema.templates.id, template.id));
    return json({ template: { ...template, defaultConfig: {}, workspaceId: workspace.id } });
  } catch (error) {
    console.error("Template default reset failed", error);
    return json({ error: "Default template gagal dikembalikan." }, { status: 500 });
  }
};
