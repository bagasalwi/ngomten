/**
 * Evidence for migration 0017 (workspace brand, caption profiles, template bank). Run against a COPY
 * of production data, never production:
 *
 *   bun --env-file=.env.preview scripts/verify-0017.ts before /tmp/before.json   # before applying 0017
 *   mysql mokusocial_preview < packages/database/drizzle/0017_workspace_brand.sql
 *   bun --env-file=.env.preview scripts/verify-0017.ts after  /tmp/after.json    # after
 *   bun scripts/verify-0017.ts compare /tmp/before.json /tmp/after.json
 *
 * Read-only. Both snapshots refuse to run unless DATABASE_URL names a *_test or *_preview database.
 * What must hold for Mokultur after 0017:
 *   - no content row changed (row counts; only templates, workspace_templates, caption_profiles may grow);
 *   - the caption system prompt it now assembles from its profile is byte for byte the prompt sent
 *     before (ai_config.systemPrompt when set, else the code default, sha256 recorded from the old code);
 *   - its brand is the one the code hard-coded (the parity test renders 962 cases with it);
 *   - every template it could use before is enabled, under the same name it saw before.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isDisposableDatabase } from "../tests/helpers/db-guard";
import captionBaseline from "../tests/fixtures/mokultur_caption_prompt_baseline.json";

const [mode, fileA, fileB] = process.argv.slice(2);
const TABLES = [
  "users", "workspaces", "workspace_members", "contents", "content_outputs", "media_assets", "carousel_slides", "renders", "captions",
  "content_metadata", "social_accounts", "publications", "approvals", "jobs", "transcripts", "app_settings", "brand_kits",
  "source_monitors", "source_monitor_items", "templates", "workspace_templates", "caption_profiles",
];
/** Tables 0017 may add rows to: two pop-culture templates, their Mokultur rows, Mokultur's caption profile. */
const MAY_GROW = new Set(["templates", "workspace_templates", "caption_profiles"]);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function snapshot(phase: "before" | "after") {
  if (!isDisposableDatabase()) throw new Error("Refusing: DATABASE_URL must name a *_test or *_preview database.");
  const { poolConnection } = await import("../packages/database/src/client");
  const query = async (sql: string, params: unknown[] = []) => (await poolConnection.query(sql, params))[0] as any[];
  const json = (value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as Record<string, any>;
  try {
    const counts: Record<string, number> = {};
    for (const table of TABLES) counts[table] = Number((await query(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);
    const result: Record<string, any> = { phase, database: (await query("SELECT DATABASE() AS name"))[0].name, at: new Date().toISOString(), counts };

    if (phase === "before") {
      const brandColumn = Number((await query("SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'workspaces' AND column_name = 'brand'"))[0].n);
      if (brandColumn) throw new Error("workspaces.brand exists: 0017 was already applied here.");
      // The prompt the old code sent: ai_config.systemPrompt when a non-empty string, else its default.
      const settings = (await query("SELECT value FROM app_settings WHERE `key` = 'ai_config'"))[0];
      const custom = settings ? json(settings.value)?.systemPrompt : undefined;
      result.prompt = typeof custom === "string" && custom
        ? { source: "ai_config.systemPrompt", sha256: sha256(custom), length: custom.length }
        : { source: "code default", sha256: captionBaseline.defaultPrompt.systemSha256, length: captionBaseline.defaultPrompt.systemLength };
      // Every template Mokultur could use (0016: all rows enabled unless switched off) and the name it saw.
      const rows = await query("SELECT t.id, t.name, t.is_active, wt.is_enabled FROM templates t LEFT JOIN workspace_templates wt ON wt.template_id = t.id AND wt.workspace_id = 'ws_mokultur' ORDER BY t.id");
      result.templates = Object.fromEntries(rows.map((row) => [row.id, { name: row.name, usable: Boolean(row.is_active) && row.is_enabled !== 0 }]));
    } else {
      const { workspaceBrand, workspaceCaptionProfile, listWorkspaceTemplates } = await import("../packages/content-engine/src");
      const { assembleCaptionSystemPrompt } = await import("../packages/caption-engine/src");
      const { mokulturBrandFromMigration } = await import("../tests/helpers/mokultur-brand");
      const { profile, profileRow } = await workspaceCaptionProfile("ws_mokultur");
      const assembled = assembleCaptionSystemPrompt(profile);
      result.prompt = { profileId: profileRow?.id, sha256: sha256(assembled), length: assembled.length, disclaimer: profile.disclaimer, trigger: profile.trigger };
      result.brandMatchesCode = JSON.stringify(await workspaceBrand("ws_mokultur")) === JSON.stringify(mokulturBrandFromMigration());
      const templates = await listWorkspaceTemplates("ws_mokultur");
      result.templates = Object.fromEntries(templates.map((row: any) => [row.id, { name: row.displayName || row.name, usable: Boolean(row.isEnabled && row.bankActive) }]));
      result.otherWorkspaces = (await query("SELECT id, brand IS NULL AS emptyBrand FROM workspaces WHERE id <> 'ws_mokultur'")).length;
    }
    return result;
  } finally {
    await poolConnection.end();
  }
}

function compare(before: any, after: any) {
  const problems: string[] = [];
  for (const [table, count] of Object.entries(before.counts) as Array<[string, number]>) {
    const now = after.counts[table];
    if (MAY_GROW.has(table) ? now < count : now !== count) problems.push(`row count ${table}: ${count} -> ${now}`);
  }
  if (after.prompt.sha256 !== before.prompt.sha256 || after.prompt.length !== before.prompt.length) problems.push(`caption prompt differs (${before.prompt.source} ${before.prompt.sha256} -> ${after.prompt.sha256})`);
  if (after.prompt.disclaimer !== "This content is for informational and entertainment purposes only.") problems.push("disclaimer differs");
  if (after.prompt.trigger !== "MOKULTUR CAPTION") problems.push("trigger differs");
  if (!after.brandMatchesCode) problems.push("Mokultur brand differs from the hard-coded identity");
  for (const [id, { name, usable }] of Object.entries(before.templates) as Array<[string, { name: string; usable: boolean }]>) {
    const now = after.templates[id];
    if (!now) problems.push(`template ${id} missing for Mokultur`);
    else {
      if (now.name !== name) problems.push(`template ${id} name "${name}" -> "${now.name}"`);
      if (usable && !now.usable) problems.push(`template ${id} no longer usable in Mokultur`);
    }
  }
  return problems;
}

if (mode === "before" || mode === "after") {
  if (!fileA) throw new Error("usage: verify-0017.ts before|after <out.json>");
  const result = await snapshot(mode);
  fs.writeFileSync(fileA, JSON.stringify(result, null, 2));
  console.log(`[verify-0017] ${mode}: ${result.database}, ${Object.values(result.counts as Record<string, number>).reduce((a, b) => a + b, 0)} rows in ${TABLES.length} tables -> ${fileA}`);
} else if (mode === "compare") {
  const before = JSON.parse(fs.readFileSync(fileA, "utf8"));
  const after = JSON.parse(fs.readFileSync(fileB, "utf8"));
  const problems = compare(before, after);
  for (const [table, count] of Object.entries(before.counts)) console.log(`  ${table.padEnd(22)} ${String(count).padStart(6)} -> ${after.counts[table]}`);
  console.log(`  caption prompt (${before.prompt.source}): ${before.prompt.sha256} -> ${after.prompt.sha256} (${after.prompt.profileId})`);
  console.log(`  templates: ${Object.keys(before.templates).length} before, ${Object.keys(after.templates).length} after; brand matches code: ${after.brandMatchesCode}`);
  if (problems.length) {
    console.error(`[verify-0017] FAILED:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log("[verify-0017] OK: no content row changed; Mokultur's caption prompt, brand, templates and template names are as before.");
} else {
  console.error("usage: verify-0017.ts before|after <out.json> | compare <before.json> <after.json>");
  process.exit(2);
}
