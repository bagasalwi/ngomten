import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dbTestsAllowed } from "./helpers/db-guard";

/**
 * Deleting a workspace against a real database (preview/test only):
 *   RUN_WORKSPACE_DB_TESTS=1 bun --env-file=.env.preview test tests/workspace_delete.test.ts
 * Only the App Admin may delete, the name must be typed exactly, and everything inside the
 * workspace goes while other workspaces and the member accounts stay.
 */
const allowed = dbTestsAllowed("RUN_WORKSPACE_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";

let mods: Record<string, any> = {};
let doomed: any, kept: any;
const users: Record<string, any> = {};

async function localsFor(user: any, workspaceId: string) {
  const resolved = await mods.workspace.resolveWorkspace(user, workspaceId);
  return { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
}
async function remove(locals: any, id: string, body: unknown, origin = ORIGIN) {
  const url = new URL(`/api/workspaces/${id}`, ORIGIN);
  const request = new Request(url, { method: "DELETE", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  try {
    const response: Response = await mods.route.DELETE({ locals, params: { id }, request, url, cookies: { get: () => undefined, set() {}, delete() {} } });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null };
    throw error;
  }
}

describe.skipIf(!allowed)("workspace delete (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      admin: await import("../apps/web/src/lib/server/workspace-admin"),
      route: await import("../apps/web/src/routes/api/workspaces/[id]/+server"),
      content: await import("../apps/web/src/routes/api/content/+server"),
    };
    const { db, schema } = mods.db;
    doomed = await mods.admin.createWorkspace({ name: `Del ${token}`, slug: `del-${token}` });
    kept = await mods.admin.createWorkspace({ name: `Keep ${token}`, slug: `keep-${token}` });
    for (const [key, role] of [["appAdmin", "admin"], ["wsAdmin", "editor"]] as const) {
      const user = { id: `usr_del_${key}_${token}`, username: `del_${key}_${token}`.slice(0, 64), name: `Del ${key}`, email: `del_${key}_${token}@example.invalid`, role, sessionVersion: 1 };
      await db.insert(schema.users).values(user);
      users[key] = user;
    }
    await mods.admin.setMember(doomed.id, users.wsAdmin.id, "admin");
    await mods.admin.setMember(kept.id, users.wsAdmin.id, "admin");
    // Content in both workspaces, plus a brand kit in the doomed one.
    for (const workspace of [doomed, kept]) {
      const res = await mods.content.POST({ locals: await localsFor(users.wsAdmin, workspace.id), request: new Request(`${ORIGIN}/api/content`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ sourceType: "text", title: `Del test ${token}`, sourceText: `Konten tes ${token}` }) }), url: new URL(`${ORIGIN}/api/content`), params: {}, cookies: { get: () => undefined, set() {}, delete() {} } });
      expect(res.status).toBe(201);
    }
    await db.insert(schema.brandKits).values({ id: `bk_del_${token}`, name: "Del kit", workspaceId: doomed.id, isDefault: false, config: {} });
  });

  afterAll(async () => {
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    for (const workspace of [doomed, kept].filter(Boolean)) {
      await mods.engine.contentEngine.deleteAllContent(workspace.id, "test").catch(() => undefined);
      await db.delete(schema.brandKits).where(eq(schema.brandKits.workspaceId, workspace.id));
      await db.delete(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, workspace.id));
      await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspace.id));
    }
    await db.delete(schema.users).where(inArray(schema.users.id, Object.values(users).map((user: any) => user.id)));
  });

  test("a workspace admin cannot delete; the name must match; the App Admin deletes only that workspace", async () => {
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    expect((await remove(await localsFor(users.wsAdmin, doomed.id), doomed.id, { confirm: doomed.name })).status).toBe(403);
    const appAdmin = await localsFor(users.appAdmin, doomed.id);
    expect((await remove(appAdmin, doomed.id, { confirm: "salah" })).status).toBe(400);
    expect((await remove(appAdmin, doomed.id, { confirm: doomed.name }, "https://evil.example")).status).toBe(403);
    expect((await remove(appAdmin, "ws_missing", { confirm: "x" })).status).toBe(404);

    const ok = await remove(appAdmin, doomed.id, { confirm: doomed.name });
    expect(ok.status).toBe(200);
    expect(ok.body.deleted.contents).toBe(1);

    const count = async (table: any, column: any, id: string) => (await db.select().from(table).where(eq(column, id))).length;
    expect(await count(schema.workspaces, schema.workspaces.id, doomed.id)).toBe(0);
    expect(await count(schema.contents, schema.contents.workspaceId, doomed.id)).toBe(0);
    expect(await count(schema.brandKits, schema.brandKits.workspaceId, doomed.id)).toBe(0);
    expect(await count(schema.workspaceMembers, schema.workspaceMembers.workspaceId, doomed.id)).toBe(0);
    expect(await count(schema.workspaceTemplates, schema.workspaceTemplates.workspaceId, doomed.id)).toBe(0);
    // The other workspace, its content and the member account stay.
    expect(await count(schema.workspaces, schema.workspaces.id, kept.id)).toBe(1);
    expect(await count(schema.contents, schema.contents.workspaceId, kept.id)).toBe(1);
    expect(await count(schema.users, schema.users.id, users.wsAdmin.id)).toBe(1);
    expect((await localsFor(users.wsAdmin, doomed.id)).workspace.id).toBe(kept.id);
  });
});
