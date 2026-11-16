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
import { installReadyDesigns } from "./lib/ready-designs";

const replace = process.argv.includes("--replace");
const workspaces = process.argv.slice(2).filter((arg) => arg !== "--replace");
if (!workspaces.length) { console.error("Usage: install-glass-templates.ts <workspace id> [...]"); process.exit(1); }
for (const workspaceId of workspaces) {
  const result = await installReadyDesigns(workspaceId, { replace, log: console.log });
  if (!result) { console.error(`${workspaceId}: workspace not found`); continue; }
  console.log(`${workspaceId}: ${result.added} added, ${result.replaced} replaced, ${result.kept} left as they are`);
}
process.exit(0);
