import { and, eq } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { CAPTION_ENTITY_TYPES, CONTENT_TYPE_KEY, contentTypeFromMetadata, formatCaptionCategory, isContentTypeId, taglineForContentType, type ContentTypeId, type ContentTypePreset } from "@mokusocial/caption-engine";
import type { WorkspaceBrand } from "@mokusocial/template-engine";

/**
 * A content's Tipe konten (metadata `content_type`, newest row wins) and what follows from it on
 * the designs: the tagline of the type (Berita keeps the brand's "MOKULTUR NEWS", Reupload and Fan
 * none) and, from Identitas, the second badge (Know Your Culture, Anime). Only values still at a
 * default are replaced, so a tagline or category someone typed stays.
 */
export async function setContentType(contentId: string, type: ContentTypeId): Promise<void> {
  const now = new Date();
  await db.insert(schema.contentMetadata).values({
    id: `cmd_${Date.now()}_type_${Math.random().toString(36).slice(2, 6)}`,
    contentId, category: "editorial", key: CONTENT_TYPE_KEY, value: type,
    sourceName: "manual", confidence: 1, verifiedAt: now, createdAt: now,
  });
}

export async function contentTypeOf(contentId: string): Promise<ContentTypeId | null> {
  const rows = await db.select({ key: schema.contentMetadata.key, value: schema.contentMetadata.value, createdAt: schema.contentMetadata.createdAt })
    .from(schema.contentMetadata).where(and(eq(schema.contentMetadata.contentId, contentId), eq(schema.contentMetadata.key, CONTENT_TYPE_KEY)));
  return contentTypeFromMetadata(rows);
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The design config after a type change: the tagline, when it is still a default of any type. */
export function configForContentType(config: Record<string, any>, presets: Record<ContentTypeId, ContentTypePreset>, next: ContentTypeId, brand: Pick<WorkspaceBrand, "tagline">): Record<string, any> | null {
  if (!("taglineCopy" in config)) return null;
  const current = text(config.taglineCopy);
  const defaults = new Set(["", text(brand.tagline), ...Object.values(presets).map((preset) => text(taglineForContentType(preset, brand.tagline)))]);
  if (!defaults.has(current)) return null;
  const tagline = taglineForContentType(presets[next], brand.tagline);
  return text(tagline) === current ? null : { ...config, taglineCopy: tagline };
}

/** The design config after Identitas: the second badge from the work's kind (Anime, Film, Series, Music, Game), when the category is still the brand's default. */
export function configForIdentity(config: Record<string, any>, entityType: string | null | undefined, brand: Pick<WorkspaceBrand, "category">): Record<string, any> | null {
  if (!("category" in config) || typeof config.category !== "string") return null;
  const base = text(brand.category);
  const current = text(config.category);
  const defaults = new Set(["", base, ...CAPTION_ENTITY_TYPES.map((kind) => formatCaptionCategory(kind, undefined, base))]);
  if (!defaults.has(current)) return null;
  const next = formatCaptionCategory((entityType as any) || undefined, undefined, base);
  return next === current ? null : { ...config, category: next };
}

/** Writes the type and syncs the designs' taglines; `brand` and `presets` as the workspace has them. */
export async function applyContentType(contentId: string, type: ContentTypeId, presets: Record<ContentTypeId, ContentTypePreset>, brand: Pick<WorkspaceBrand, "tagline">): Promise<number> {
  if (!isContentTypeId(type)) return 0;
  await setContentType(contentId, type);
  const outputs = await db.select({ id: schema.contentOutputs.id, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  let changed = 0;
  for (const output of outputs) {
    const next = configForContentType((output.config || {}) as Record<string, any>, presets, type, brand);
    if (!next) continue;
    await db.update(schema.contentOutputs).set({ config: next, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
    changed++;
  }
  return changed;
}

/** After Identitas is saved: the second badge on designs still showing the brand's default category. */
export async function applyIdentityBadge(contentId: string, entityType: string | null | undefined, brand: Pick<WorkspaceBrand, "category">): Promise<number> {
  const outputs = await db.select({ id: schema.contentOutputs.id, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  let changed = 0;
  for (const output of outputs) {
    const next = configForIdentity((output.config || {}) as Record<string, any>, entityType, brand);
    if (!next) continue;
    await db.update(schema.contentOutputs).set({ config: next, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
    changed++;
  }
  return changed;
}
