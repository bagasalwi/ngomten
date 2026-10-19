/**
 * Template builder designs of a workspace (layer_templates). The document is always stored as
 * normalizeLayerDoc returns it, so renderers and editors can trust what they read back.
 */
import { db, schema } from "@mokusocial/database";
import { and, desc, eq } from "drizzle-orm";
import { layerDocSize, normalizeLayerDoc, type LayerDoc } from "@mokusocial/template-engine";

export interface LayerTemplate {
  id: string;
  name: string;
  doc: LayerDoc;
  updatedAt: Date;
}

const toTemplate = (row: typeof schema.layerTemplates.$inferSelect): LayerTemplate | null => {
  const parsed = normalizeLayerDoc(row.doc);
  return "doc" in parsed ? { id: row.id, name: row.name, doc: parsed.doc, updatedAt: row.updatedAt } : null;
};

export async function listLayerTemplates(workspaceId: string): Promise<LayerTemplate[]> {
  const rows = await db.select().from(schema.layerTemplates).where(eq(schema.layerTemplates.workspaceId, workspaceId)).orderBy(desc(schema.layerTemplates.updatedAt));
  return rows.map(toTemplate).filter((row): row is LayerTemplate => row !== null);
}

export async function getLayerTemplate(workspaceId: string, id: string): Promise<LayerTemplate | null> {
  if (typeof id !== "string" || !id) return null;
  const [row] = await db.select().from(schema.layerTemplates)
    .where(and(eq(schema.layerTemplates.id, id), eq(schema.layerTemplates.workspaceId, workspaceId))).limit(1);
  return row ? toTemplate(row) : null;
}

/** Name and document of a save request, or the message for what is wrong. */
export function readLayerTemplateInput(body: unknown): { name: string; doc: LayerDoc } | { error: string } {
  const input = body as Record<string, unknown> | null;
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name) return { error: "Nama template wajib diisi." };
  if (name.length > 120) return { error: "Nama template maksimal 120 karakter." };
  const parsed = normalizeLayerDoc(input?.doc);
  if ("error" in parsed) return parsed;
  return { name, doc: parsed.doc };
}

export async function createLayerTemplate(workspaceId: string, userId: string, input: { name: string; doc: LayerDoc }): Promise<LayerTemplate> {
  const now = new Date();
  const id = `lt_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.layerTemplates).values({ id, workspaceId, name: input.name, doc: input.doc, createdBy: userId, createdAt: now, updatedAt: now });
  return { id, name: input.name, doc: input.doc, updatedAt: now };
}

export async function updateLayerTemplate(workspaceId: string, id: string, input: { name: string; doc: LayerDoc }): Promise<LayerTemplate | null> {
  const existing = await getLayerTemplate(workspaceId, id);
  if (!existing) return null;
  const now = new Date();
  await db.update(schema.layerTemplates).set({ name: input.name, doc: input.doc, updatedAt: now })
    .where(and(eq(schema.layerTemplates.id, id), eq(schema.layerTemplates.workspaceId, workspaceId)));
  return { id, name: input.name, doc: input.doc, updatedAt: now };
}

export async function deleteLayerTemplate(workspaceId: string, id: string): Promise<boolean> {
  const existing = await getLayerTemplate(workspaceId, id);
  if (!existing) return false;
  await db.delete(schema.layerTemplates).where(and(eq(schema.layerTemplates.id, id), eq(schema.layerTemplates.workspaceId, workspaceId)));
  return true;
}

/**
 * What an output takes from a design: its own copy of the document (later edits of the template
 * leave finished content alone), where it came from, and the canvas size.
 */
export function layerOutputConfig(template: LayerTemplate): Record<string, unknown> {
  const size = layerDocSize(template.doc);
  return {
    layerTemplateId: template.id, layerTemplateName: template.name, layerDoc: template.doc,
    aspectRatio: template.doc.format, width: size.width, height: size.height,
  };
}
