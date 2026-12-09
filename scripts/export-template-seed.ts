/**
 * Writes packages/database/seeds/templates.json from the database DATABASE_URL points at: the
 * template catalogue and one starter workspace (the one `bun run db:seed` creates) holding the
 * templates a chosen workspace took, with their saved defaults. Only reads the database. Run it
 * after adding a template or changing defaults that a fresh install should start with, and commit
 * the file:
 *
 *   bun --env-file=.env scripts/export-template-seed.ts [<workspace id>]
 *
 * Without an id the oldest workspace is used. The file is public once committed: it holds template
 * names and design settings, never content, members, credentials or a workspace's own identity
 * (its name, brand, display names for templates or brand texts such as a watermark or tagline).
 */
import { asc, eq } from "drizzle-orm";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { db, poolConnection, schema } from "../packages/database/src";
import { checkTemplateSeed, type TemplateSeed } from "../packages/database/src/template-seed";

/** The workspace packages/database/src/seed.ts creates. */
const STARTER = { id: "ws_utama", name: "Workspace saya", slug: "utama" };
/** Saved defaults that carry a workspace's identity rather than a design choice. */
const BRAND_TEXT_KEYS = new Set(["watermark", "taglineCopy", "footerText", "category", "mkRubrikName", "byline", "handle"]);

function withoutBrandTexts(value: unknown): any {
  if (Array.isArray(value)) return value.map(withoutBrandTexts);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !BRAND_TEXT_KEYS.has(key)).map(([key, item]) => [key, withoutBrandTexts(item)]));
}

const [source] = await (process.argv[2]
  ? db.select().from(schema.workspaces).where(eq(schema.workspaces.id, process.argv[2])).limit(1)
  : db.select().from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.id)).limit(1));
if (!source) { console.error(process.argv[2] ? `Workspace not found: ${process.argv[2]}` : "No workspace in this database."); process.exit(1); }
const templates = await db.select().from(schema.templates).orderBy(asc(schema.templates.id));
const rows = await db.select().from(schema.workspaceTemplates).where(eq(schema.workspaceTemplates.workspaceId, source.id))
  .orderBy(asc(schema.workspaceTemplates.sort), asc(schema.workspaceTemplates.templateId));

const seed: TemplateSeed = {
  templates: templates.map(({ id, name, slug, type, version, renderer, defaultConfig, schema: fields, isActive }) => ({ id, name, slug, type, version, renderer, defaultConfig: defaultConfig ?? {}, schema: fields ?? {}, isActive })),
  workspaces: [{
    ...STARTER, brand: null,
    templates: rows.map(({ templateId, defaultConfig, isEnabled }, index) => ({ templateId, displayName: null, defaultConfig: withoutBrandTexts(defaultConfig ?? {}), isEnabled, sort: index })),
  }],
};
await poolConnection.end();

const problems = checkTemplateSeed(seed);
if (problems.length) { console.error(`Not written, ${problems.length} problem(s):\n  ${problems.join("\n  ")}`); process.exit(1); }
const file = join(import.meta.dir, "../packages/database/seeds/templates.json");
writeFileSync(file, `${JSON.stringify(seed, null, 2)}\n`);
console.log(`${file}: ${seed.templates.length} templates, starter workspace with ${seed.workspaces[0].templates.length} (from ${source.id})`);
