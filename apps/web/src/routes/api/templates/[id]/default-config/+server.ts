import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import {
  isReelsCard, validateReelsCard, isMusicLyrics, validateMusicLyrics, isHighlight, validateHighlight,
  pickTemplateDefaultConfig,
  resolveTemplateConfig,
  validateTemplateDefaultConfig,
} from "@mokusocial/template-engine";

function authError(error: unknown) {
  return error instanceof Error && error.message === "FORBIDDEN"
    ? json({ error: "Forbidden" }, { status: 403 })
    : json({ error: "Unauthorized" }, { status: 401 });
}

export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  try {
    await requireAdmin((locals as any).user || null);
  } catch (error) {
    return authError(error);
  }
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
  const defaultConfig = resolveTemplateConfig(template.slug, template.defaultConfig || {}, designConfig);
  if (isReelsCard(template.id)) {
    const issue = validateReelsCard(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLyrics(template.id)) {
    const issue = validateMusicLyrics(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isHighlight(template.id)) {
    const issue = validateHighlight(defaultConfig);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  try {
    await db.update(schema.templates).set({
      defaultConfig,
      version: sql.raw("version + 1"),
      updatedAt: new Date(),
    }).where(eq(schema.templates.id, template.id));
    const [updated] = await db.select({ id: schema.templates.id, slug: schema.templates.slug, version: schema.templates.version, defaultConfig: schema.templates.defaultConfig }).from(schema.templates).where(eq(schema.templates.id, template.id)).limit(1);
    return json({ template: updated });
  } catch (error) {
    console.error("Template default save failed", error);
    return json({ error: "Unable to save template default" }, { status: 500 });
  }
};
