/**
 * Adds the ready designs (Kaca and Kreatif: packages/template-engine/src/design-presets.ts) to a workspace as
 * templates of its own (Template → Template buatan), one for Reels and one for a post each.
 * A template whose name already exists in the workspace is left alone, so running it again
 * adds only what is missing. With --replace, a template of the same name gets the current design
 * (use it only while nobody has changed those templates in the builder: their edits would be lost).
 * Outputs already made keep their own copy of the design either way.
 *
 *   bun --env-file=.env scripts/install-glass-templates.ts [--replace] <workspace id> [<workspace id> …]
 */
import { db, schema } from "../packages/database/src";
import { DESIGN_PRESETS, GLASS_FORMATS, normalizeLayerDoc } from "../packages/template-engine/src";
import { eq } from "drizzle-orm";

const replace = process.argv.includes("--replace");
const workspaces = process.argv.slice(2).filter((arg) => arg !== "--replace");
if (!workspaces.length) { console.error("Usage: install-glass-templates.ts <workspace id> [...]"); process.exit(1); }
for (const workspaceId of workspaces) {
  const [workspace] = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
  if (!workspace) { console.error(`${workspaceId}: workspace not found`); continue; }
  const rows = await db.select({ id: schema.layerTemplates.id, name: schema.layerTemplates.name }).from(schema.layerTemplates).where(eq(schema.layerTemplates.workspaceId, workspaceId));
  const existing = new Set(rows.map((row) => row.name));
  let added = 0, replaced = 0;
  for (const preset of DESIGN_PRESETS) for (const { format, label } of GLASS_FORMATS) {
    const name = `${preset.name} (${label})`;
    const parsed = normalizeLayerDoc(preset.make(format));
    if ("error" in parsed) throw new Error(`${name}: ${parsed.error}`);
    if (existing.has(name)) {
      if (!replace) continue;
      await db.update(schema.layerTemplates).set({ doc: parsed.doc, updatedAt: new Date() }).where(eq(schema.layerTemplates.id, rows.find((row) => row.name === name)!.id));
      replaced += 1;
      continue;
    }
    // Timestamps are UTC (drizzle); a millisecond apart so the list keeps this order.
    const now = new Date(Date.now() + added);
    await db.insert(schema.layerTemplates).values({ id: `lt_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 8)}`, workspaceId, name, doc: parsed.doc, createdBy: null, createdAt: now, updatedAt: now });
    added += 1;
    console.log(`${workspace.name}: + ${name}`);
  }
  console.log(`${workspace.name}: ${added} added, ${replaced} replaced, ${existing.size} already there`);
}
process.exit(0);
