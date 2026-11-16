import { eq } from "drizzle-orm";
import { db, schema } from "../../packages/database/src";
import { DESIGN_PRESETS, GLASS_FORMATS, normalizeLayerDoc } from "../../packages/template-engine/src";

/**
 * Adds the ready designs (Kaca and Kreatif: packages/template-engine/src/design-presets.ts) to a
 * workspace as templates of its own (Template → Template buatan), one for Reels and one for a post
 * each. A template whose name already exists is left alone unless `replace` is set; then it gets
 * the current design, and edits made to it in the builder are lost.
 */
export async function installReadyDesigns(workspaceId: string, options: { replace?: boolean; log?: (line: string) => void } = {}): Promise<{ added: number; replaced: number; kept: number } | null> {
  const [workspace] = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
  if (!workspace) return null;
  const rows = await db.select({ id: schema.layerTemplates.id, name: schema.layerTemplates.name }).from(schema.layerTemplates).where(eq(schema.layerTemplates.workspaceId, workspaceId));
  const existing = new Set(rows.map((row) => row.name));
  let added = 0, replaced = 0;
  for (const preset of DESIGN_PRESETS) for (const { format, label } of GLASS_FORMATS) {
    const name = `${preset.name} (${label})`;
    const parsed = normalizeLayerDoc(preset.make(format));
    if ("error" in parsed) throw new Error(`${name}: ${parsed.error}`);
    if (existing.has(name)) {
      if (!options.replace) continue;
      await db.update(schema.layerTemplates).set({ doc: parsed.doc, updatedAt: new Date() }).where(eq(schema.layerTemplates.id, rows.find((row) => row.name === name)!.id));
      replaced += 1;
      continue;
    }
    // Timestamps are UTC (drizzle); a millisecond apart so the list keeps this order.
    const now = new Date(Date.now() + added);
    await db.insert(schema.layerTemplates).values({ id: `lt_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 8)}`, workspaceId, name, doc: parsed.doc, createdBy: null, createdAt: now, updatedAt: now });
    added += 1;
    options.log?.(`${workspace.name}: + ${name}`);
  }
  return { added, replaced, kept: existing.size - replaced };
}
