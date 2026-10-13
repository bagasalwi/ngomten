/**
 * Evidence for migration 0016 (workspaces). Run against a COPY of production data, never production:
 *
 *   bun --env-file=.env.preview scripts/verify-0016.ts before /tmp/before.json   # before applying 0016
 *   mysql mokusocial_preview < packages/database/drizzle/0016_workspaces.sql
 *   bun --env-file=.env.preview scripts/verify-0016.ts after  /tmp/after.json    # after
 *   bun scripts/verify-0016.ts compare /tmp/before.json /tmp/after.json
 *
 * "before"/"after" only read, except that "after" creates one Classic White output on a temporary
 * Mokultur content (to prove a NEW output resolves exactly as before) and deletes it again.
 * Both refuse to run unless DATABASE_URL names a *_test or *_preview database.
 */
import fs from "node:fs";
import { isDisposableDatabase } from "../tests/helpers/db-guard";

const [mode, fileA, fileB] = process.argv.slice(2);

const TABLES = [
  "users", "contents", "content_outputs", "media_assets", "carousel_slides", "renders", "captions", "caption_profiles",
  "content_metadata", "social_accounts", "publications", "approvals", "jobs", "transcripts", "audit_logs", "app_settings",
  "brand_kits", "source_monitors", "source_monitor_items", "templates",
];
const CLASSIC_WHITE = "tmpl_mokultur_white_reels";

function stable(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

async function snapshot(phase: "before" | "after") {
  if (!isDisposableDatabase()) throw new Error("Refusing: DATABASE_URL must name a *_test or *_preview database.");
  const { poolConnection } = await import("../packages/database/src/client");
  const { resolveTemplateConfig, templateRegistry } = await import("../packages/template-engine/src");
  const { resolveNewsRender } = await import("../apps/video-renderer/src/news-overlay");
  const query = async (sql: string, params: unknown[] = []) => (await poolConnection.query(sql, params))[0] as any[];
  const json = (value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as Record<string, any>;
  try {
    const counts: Record<string, number> = {};
    for (const table of TABLES) counts[table] = Number((await query(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);

    // The template defaults a new Mokultur output starts from, exactly as each code version resolves them.
    const templates = await query("SELECT id, slug, default_config FROM templates ORDER BY id");
    const workspaceDefaults = phase === "after"
      ? new Map((await query("SELECT template_id, default_config, is_enabled FROM workspace_templates WHERE workspace_id = 'ws_mokultur'")).map((row) => [row.template_id, row]))
      : new Map();
    const resolvedDefaults: Record<string, string> = {};
    const storedDefaults: Record<string, string> = {};
    for (const template of templates) {
      if (phase === "before") {
        // Pre-0016 createOutput: resolveTemplateConfig(slug, templates.default_config).
        storedDefaults[template.id] = stable(json(template.default_config));
        resolvedDefaults[template.id] = stable(resolveTemplateConfig(template.slug, json(template.default_config)));
      } else {
        // 0016 createOutput: dimensions, then the workspace default, through the same resolver.
        const own = workspaceDefaults.get(template.id);
        const stored = own ? json(own.default_config) : {};
        storedDefaults[template.id] = stable(stored);
        resolvedDefaults[template.id] = stable(resolveTemplateConfig(template.slug, { ...templateRegistry.get(template.id)?.dimensions, ...stored }));
      }
    }

    // What the renderer draws for existing Classic White outputs (their stored config is never migrated).
    const classicOutputs = await query("SELECT id, name, template_id, config FROM content_outputs WHERE template_id = ? ORDER BY updated_at DESC LIMIT 5", [CLASSIC_WHITE]);
    const classicRender: Record<string, string> = {};
    for (const output of classicOutputs) classicRender[output.id] = stable(resolveNewsRender(json(output.config), output.name, output.template_id));

    const result: Record<string, unknown> = { phase, database: (await query("SELECT DATABASE() AS name"))[0].name, at: new Date().toISOString(), counts, storedDefaults, resolvedDefaults, classicRender };

    if (phase === "after") {
      const memberRoles = await query("SELECT u.role AS appRole, m.role AS role, COUNT(*) AS n FROM users u LEFT JOIN workspace_members m ON m.user_id = u.id AND m.workspace_id = 'ws_mokultur' GROUP BY u.role, m.role");
      result.workspaces = await query("SELECT id, name, slug FROM workspaces");
      result.memberships = memberRoles.map((row) => ({ appRole: row.appRole, workspaceRole: row.role, users: Number(row.n) }));
      result.outsideMokultur = Object.fromEntries(await Promise.all(["contents", "brand_kits", "caption_profiles", "source_monitors", "social_accounts"].map(async (table) =>
        [table, Number((await query(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE workspace_id <> 'ws_mokultur' OR workspace_id IS NULL`))[0].n)])));
      result.jobsWithoutWorkspace = Number((await query("SELECT COUNT(*) AS n FROM jobs WHERE workspace_id IS NULL AND type <> 'source-monitor.poll'"))[0].n);
      result.workspaceTemplates = { rows: workspaceDefaults.size, disabled: [...workspaceDefaults.values()].filter((row: any) => !row.is_enabled).length };

      // A NEW Classic White output in Mokultur, through the real engine, on a temporary content.
      const { contentEngine } = await import("../packages/content-engine/src");
      const id = `cnt_verify0016_${Date.now()}`;
      await query("INSERT INTO contents (id, workspace_id, source_key, title, source_type, content_status) VALUES (?, 'ws_mokultur', ?, 'verify 0016', 'text', 'draft')", [id, `verify:${id}`]);
      try {
        const output = await contentEngine.createOutput({ contentId: id, type: "video", name: "Mokultur Classic White Reel", templateId: CLASSIC_WHITE, config: { headline: "VERIFY" } });
        result.newClassicOutput = { config: stable(output.config), render: stable(resolveNewsRender(output.config, output.name, output.templateId)) };
        await query("DELETE FROM audit_logs WHERE entity_id = ?", [output.id]);
      } finally {
        await query("DELETE FROM content_outputs WHERE content_id = ?", [id]);
        await query("DELETE FROM contents WHERE id = ?", [id]);
      }
    } else {
      // The config a new Classic White output got before 0016: template default, then the caller's config.
      // (Brand kits: the before/after comparison below is only exact when Mokultur has no default kit,
      // or the same default kit, which 0016 keeps.)
      const [classic] = templates.filter((template) => template.id === CLASSIC_WHITE);
      const config = { ...resolveTemplateConfig(classic.slug, json(classic.default_config)), headline: "VERIFY" };
      result.expectedNewClassicConfig = stable(config);
      result.defaultBrandKit = (await query("SELECT id FROM brand_kits WHERE is_default = 1 LIMIT 1"))[0]?.id ?? null;
    }
    return result;
  } finally {
    await poolConnection.end();
  }
}

function compare(before: any, after: any) {
  const problems: string[] = [];
  for (const [table, count] of Object.entries(before.counts)) {
    if (after.counts[table] !== count) problems.push(`row count ${table}: ${count} -> ${after.counts[table]}`);
  }
  for (const [id, value] of Object.entries(before.storedDefaults)) if (after.storedDefaults[id] !== value) problems.push(`stored default differs: ${id}`);
  for (const [id, value] of Object.entries(before.resolvedDefaults)) if (after.resolvedDefaults[id] !== value) problems.push(`resolved default differs: ${id}`);
  for (const [id, value] of Object.entries(before.classicRender)) if (after.classicRender[id] !== value) problems.push(`classic white render differs: ${id}`);
  for (const [table, count] of Object.entries(after.outsideMokultur || {})) if (count) problems.push(`${count} ${table} rows outside Mokultur`);
  if (after.jobsWithoutWorkspace) problems.push(`${after.jobsWithoutWorkspace} content jobs without workspace`);
  if (after.workspaceTemplates?.rows !== before.counts.templates) problems.push(`workspace_templates rows ${after.workspaceTemplates?.rows} != templates ${before.counts.templates}`);
  if (after.workspaceTemplates?.disabled) problems.push(`${after.workspaceTemplates.disabled} templates disabled in Mokultur`);
  const members = (after.memberships || []) as Array<{ appRole: string; workspaceRole: string | null; users: number }>;
  if (members.some((row) => row.workspaceRole === null)) problems.push("a user has no Mokultur membership");
  if (members.some((row) => (row.appRole === "admin") !== (row.workspaceRole === "admin"))) problems.push("membership role does not follow users.role");
  if (!before.defaultBrandKit && after.newClassicOutput?.config !== before.expectedNewClassicConfig) problems.push("a new Classic White output resolves differently");
  return problems;
}

if (mode === "before" || mode === "after") {
  if (!fileA) throw new Error("usage: verify-0016.ts before|after <out.json>");
  const result = await snapshot(mode);
  fs.writeFileSync(fileA, JSON.stringify(result, null, 2));
  console.log(`[verify-0016] ${mode}: ${result.database}, ${Object.values(result.counts as Record<string, number>).reduce((a, b) => a + b, 0)} rows in ${TABLES.length} tables -> ${fileA}`);
} else if (mode === "compare") {
  const before = JSON.parse(fs.readFileSync(fileA, "utf8"));
  const after = JSON.parse(fs.readFileSync(fileB, "utf8"));
  const problems = compare(before, after);
  console.log(`[verify-0016] tables ${Object.keys(before.counts).length}, templates ${Object.keys(before.resolvedDefaults).length}, classic white outputs ${Object.keys(before.classicRender).length}`);
  for (const [table, count] of Object.entries(before.counts)) console.log(`  ${table.padEnd(22)} ${String(count).padStart(6)} -> ${after.counts[table]}`);
  console.log(`  memberships: ${JSON.stringify(after.memberships)}`);
  console.log(`  new Classic White output config identical: ${after.newClassicOutput?.config === before.expectedNewClassicConfig}`);
  if (problems.length) {
    console.error(`[verify-0016] FAILED:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log("[verify-0016] OK: counts, Mokultur ownership, memberships, template defaults and Classic White render configs are unchanged.");
} else {
  console.error("usage: verify-0016.ts before|after <out.json> | compare <before.json> <after.json>");
  process.exit(2);
}
