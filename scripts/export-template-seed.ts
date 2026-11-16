/**
 * Writes packages/database/seeds/templates.json from the database DATABASE_URL points at: the
 * template catalogue and, per workspace, the templates it took with their saved defaults. Only
 * reads the database. Run it after adding a template or changing defaults that a fresh install
 * should start with, and commit the file:
 *
 *   bun --env-file=.env scripts/export-template-seed.ts [<workspace id> …]
 *
 * Without workspace ids every workspace is written. The file is public once committed: it holds
 * names, brand colours and design settings, never content, members or credentials. A brand value
 * that points at an uploaded file is replaced, since the file exists only on this machine.
 */
import { asc, inArray } from "drizzle-orm";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { db, poolConnection, schema } from "../packages/database/src";
import { checkTemplateSeed, type TemplateSeed } from "../packages/database/src/template-seed";

/** Files shipped in apps/web/static that stand in for a brand's uploaded ones. */
const STATIC_BRAND_FILES: Record<string, Record<string, string>> = { ws_mokultur: { secondaryLogoUrl: "/logos/logo-ngobrolin.png" } };
const UPLOADED = /^\/(api\/storage|uploads)\//;

const wanted = process.argv.slice(2);
const templates = await db.select().from(schema.templates).orderBy(asc(schema.templates.id));
const workspaces = await (wanted.length
  ? db.select().from(schema.workspaces).where(inArray(schema.workspaces.id, wanted)).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.id))
  : db.select().from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.id)));
const missing = wanted.filter((id) => !workspaces.some((workspace) => workspace.id === id));
if (missing.length) { console.error(`Workspace not found: ${missing.join(", ")}`); process.exit(1); }
const rows = await db.select().from(schema.workspaceTemplates).orderBy(asc(schema.workspaceTemplates.sort), asc(schema.workspaceTemplates.templateId));

const seed: TemplateSeed = {
  templates: templates.map(({ id, name, slug, type, version, renderer, defaultConfig, schema: fields, isActive }) => ({ id, name, slug, type, version, renderer, defaultConfig: defaultConfig ?? {}, schema: fields ?? {}, isActive })),
  workspaces: workspaces.map((workspace) => {
    const brand = workspace.brand ? { ...workspace.brand } : null;
    for (const [key, value] of Object.entries(brand ?? {})) {
      if (typeof value !== "string" || !UPLOADED.test(value)) continue;
      brand![key] = STATIC_BRAND_FILES[workspace.id]?.[key] ?? "";
      console.warn(`${workspace.id}: brand.${key} is an uploaded file; written as "${brand![key]}"`);
    }
    return {
      id: workspace.id, name: workspace.name, slug: workspace.slug, brand,
      templates: rows.filter((row) => row.workspaceId === workspace.id).map(({ templateId, displayName, defaultConfig, isEnabled, sort }) => ({ templateId, displayName, defaultConfig: defaultConfig ?? {}, isEnabled, sort })),
    };
  }),
};
await poolConnection.end();

const problems = checkTemplateSeed(seed);
if (problems.length) { console.error(`Not written, ${problems.length} problem(s):\n  ${problems.join("\n  ")}`); process.exit(1); }
const file = join(import.meta.dir, "../packages/database/seeds/templates.json");
writeFileSync(file, `${JSON.stringify(seed, null, 2)}\n`);
console.log(`${file}: ${seed.templates.length} templates, ${seed.workspaces.map((workspace) => `${workspace.name} ${workspace.templates.length}`).join(", ")}`);
