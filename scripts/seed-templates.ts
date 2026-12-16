/**
 * Fills a database with the templates: the catalogue, each workspace's template list with its
 * saved defaults (packages/database/seeds/templates.json) and the ready designs Kaca and Kreatif
 * (Template → Template buatan). The tables must exist first (bun run db:push).
 *
 *   bun --env-file=.env scripts/seed-templates.ts [--replace] [--dry-run] [--catalogue-only]
 *
 * It only adds what is missing, so it can be run again after a pull to pick up new templates.
 * --replace also makes templates that are already there take the file's values: saved template
 * defaults are overwritten. Ready designs that already exist are never touched here
 * (scripts/install-glass-templates.ts --replace does that). --dry-run prints what would change.
 * --catalogue-only adds new catalogue templates and nothing else: no workspace, no workspace list, no
 * ready design. Updates of an existing install use it (the seed's workspace is for new databases).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, poolConnection } from "../packages/database/src";
import { applyTemplateSeed, checkTemplateSeed, planTemplateSeed, readTemplateSeedState, type TemplateSeed } from "../packages/database/src/template-seed";
import { installReadyDesigns } from "./lib/ready-designs";

const replace = process.argv.includes("--replace");
const dryRun = process.argv.includes("--dry-run");
const catalogueOnly = process.argv.includes("--catalogue-only");
const unknown = process.argv.slice(2).filter((arg) => !["--replace", "--dry-run", "--catalogue-only"].includes(arg));
if (unknown.length) { console.error(`Unknown argument: ${unknown.join(" ")}\nUsage: seed-templates.ts [--replace] [--dry-run] [--catalogue-only]`); process.exit(1); }

const seed = JSON.parse(readFileSync(join(import.meta.dir, "../packages/database/seeds/templates.json"), "utf8")) as TemplateSeed;
const problems = checkTemplateSeed(seed);
if (problems.length) { console.error(`templates.json has ${problems.length} problem(s):\n  ${problems.join("\n  ")}`); process.exit(1); }

let failed = false;
try {
  const full = planTemplateSeed(seed, await readTemplateSeedState(db), { replace });
  const plan = catalogueOnly
    ? { ...full, workspaces: { ...full.workspaces, insert: [] }, workspaceTemplates: { ...full.workspaceTemplates, insert: [], update: [] } }
    : full;
  const line = (label: string, added: number, updated: number, kept: number) => console.log(`${label}: ${added} added, ${updated} replaced, ${kept} left as they are`);
  if (!dryRun) await applyTemplateSeed(db, plan);
  else console.log("Dry run: nothing is written.");
  line("Template catalogue", plan.templates.insert.length, plan.templates.update.length, plan.kept.templates);
  line("Workspaces", plan.workspaces.insert.length, 0, plan.kept.workspaces);
  line("Workspace templates", plan.workspaceTemplates.insert.length, plan.workspaceTemplates.update.length, plan.kept.workspaceTemplates);
  if (!dryRun && !catalogueOnly) for (const workspace of seed.workspaces) {
    const designs = await installReadyDesigns(workspace.id);
    if (designs) line(`Ready designs, ${workspace.name}`, designs.added, 0, designs.kept);
  }
} catch (error) {
  failed = true;
  const message = error instanceof Error ? error.message : String(error);
  console.error(/doesn't exist|ER_NO_SUCH_TABLE/.test(message) ? `The tables are not there yet. Run "bun run db:push" first.\n${message}` : `Seeding failed: ${message}`);
}
await poolConnection.end();
process.exit(failed ? 1 : 0);
