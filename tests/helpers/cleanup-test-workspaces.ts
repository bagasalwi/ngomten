/**
 * Removes workspaces and users left behind by an interrupted database test run (preview/test
 * databases only). Matches the names the DB tests create:
 *   bun --env-file=.env.preview tests/helpers/cleanup-test-workspaces.ts
 */
import { isDisposableDatabase } from "./db-guard";

if (!isDisposableDatabase()) throw new Error("Refusing: DATABASE_URL must name a *_test or *_preview database.");
const { db, schema, poolConnection } = await import("../../packages/database/src");
const { like, or, inArray } = await import("drizzle-orm");
const { deleteWorkspace } = await import("../../apps/web/src/lib/server/workspace-admin");
const leftovers = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces)
  .where(or(like(schema.workspaces.name, "Iso A %"), like(schema.workspaces.name, "Iso B %"), like(schema.workspaces.name, "Seputar Test %"), like(schema.workspaces.name, "Kosong Test %"), like(schema.workspaces.name, "Render % Test %")));
for (const workspace of leftovers) {
  await deleteWorkspace(workspace.id, "cleanup");
  console.log(`deleted ${workspace.id} (${workspace.name})`);
}
const users = await db.select({ id: schema.users.id }).from(schema.users)
  .where(or(like(schema.users.id, "usr_iso_%"), like(schema.users.id, "usr_brand_%"), like(schema.users.id, "usr_render_%")));
if (users.length) await db.delete(schema.users).where(inArray(schema.users.id, users.map((user) => user.id)));
console.log(`deleted ${users.length} users`);
await poolConnection.end();
