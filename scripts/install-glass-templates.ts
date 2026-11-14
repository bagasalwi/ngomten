/**
 * Adds the "Kaca" designs (packages/template-engine/src/glass-presets.ts) to a workspace as
 * templates of its own (Template → Template buatan), one for Reels and one for a post each.
 * A template whose name already exists in the workspace is left alone, so running it again
 * adds only what is missing.
 *
 *   bun --env-file=.env scripts/install-glass-templates.ts <workspace id> [<workspace id> …]
 */
import { db, schema } from "@mokusocial/database";
import { GLASS_FORMATS, GLASS_PRESETS, normalizeLayerDoc } from "@mokusocial/template-engine";
import { eq } from "drizzle-orm";

const workspaces = process.argv.slice(2);
if (!workspaces.length) { console.error("Usage: install-glass-templates.ts <workspace id> [...]"); process.exit(1); }
for (const workspaceId of workspaces) {
  const [workspace] = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
  if (!workspace) { console.error(`${workspaceId}: workspace not found`); continue; }
  const existing = new Set((await db.select({ name: schema.layerTemplates.name }).from(schema.layerTemplates).where(eq(schema.layerTemplates.workspaceId, workspaceId))).map((row) => row.name));
  let added = 0;
  for (const preset of GLASS_PRESETS) for (const { format, label } of GLASS_FORMATS) {
    const name = `${preset.name} (${label})`;
    if (existing.has(name)) continue;
    const parsed = normalizeLayerDoc(preset.make(format));
    if ("error" in parsed) throw new Error(`${name}: ${parsed.error}`);
    // Timestamps are UTC (drizzle); a millisecond apart so the list keeps this order.
    const now = new Date(Date.now() + added);
    await db.insert(schema.layerTemplates).values({ id: `lt_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 8)}`, workspaceId, name, doc: parsed.doc, createdBy: null, createdAt: now, updatedAt: now });
    added += 1;
    console.log(`${workspace.name}: + ${name}`);
  }
  console.log(`${workspace.name}: ${added} added, ${existing.size} already there`);
}
process.exit(0);
