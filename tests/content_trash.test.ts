import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Tempat sampah (0045): Hapus is a soft delete, restorable for 30 days; used contents need force.
let contentRow: any;
let downloadRows: any[] = [];
let publicationRows: any[] = [];
let trashRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.contents) return trashRows.length ? trashRows : contentRow ? [contentRow] : [];
  if (table === fake.schema.contentDownloads) return downloadRows;
  if (table === fake.schema.publications) return publicationRows;
  return [];
});

const route = await import("../apps/web/src/routes/api/content/[id]/+server");
const restoreRoute = await import("../apps/web/src/routes/api/content/[id]/restore/+server");
const { purgeTrash, TRASH_DAYS } = await import("../packages/content-engine/src/content-trash");
const { contentInWorkspace } = await import("../apps/web/src/lib/server/workspace");

const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
const auditEvents = () => writesOf("insert", fake.schema.auditLogs).map((write) => write.data as any);
const creator = () => workspaceLocals({ id: "usr_creator", username: "kreator", name: "Kreator", email: "k@example.invalid", role: "editor" }, "creator");
const del = (search = "", locals: any = workspaceLocals()) => route.DELETE({ params: { id: "cnt_1" }, locals, url: new URL(`http://local/api/content/cnt_1${search}`) } as any).catch((thrown: any) => thrown);

beforeEach(() => {
  fake.writes.length = 0;
  contentRow = { id: "cnt_1", workspaceId: "ws_mokultur", title: "Frieren", deletedAt: null, deletedBy: null };
  downloadRows = [];
  publicationRows = [];
  trashRows = [];
});

describe("DELETE /api/content/<id>", () => {
  test("moves the content to Tempat sampah with who did it", async () => {
    const response = await del("", creator());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ deleted: "soft", purgeAfterDays: 30 });
    expect(writesOf("update", fake.schema.contents)[0].data).toMatchObject({ deletedBy: "usr_creator" });
    expect(writesOf("delete", fake.schema.contents)).toEqual([]);
    expect(auditEvents()[0]).toMatchObject({ eventType: "content.deleted", entityId: "cnt_1", actorId: "usr_creator", details: { title: "Frieren", actor: { type: "user" } } });
  });
  test("downloaded or posted content needs force", async () => {
    downloadRows = [{ id: "dl_1" }];
    const refused = await del();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "ContentInUse", downloads: 1 });
    expect(writesOf("update", fake.schema.contents)).toEqual([]);
    expect((await del("?force=1")).status).toBe(200);
    expect(auditEvents()[0].details).toMatchObject({ forced: true });
  });
  test("an agent's delete names its token", async () => {
    await del("", { ...workspaceLocals(), apiToken: { id: "tok_1", name: "OpenBot", scopes: ["delete"] } });
    expect(auditEvents()[0].details.actor).toEqual({ type: "agent", tokenId: "tok_1", tokenName: "OpenBot" });
  });
  test("hard delete is for workspace admins and leaves a workspace entry", async () => {
    expect((await del("?hard=1", creator())).status).toBe(403);
    contentRow.deletedAt = new Date("2026-11-01T00:00:00Z");
    const response = await del("?hard=1");
    expect((await response.json()).deleted).toBe("hard");
    expect(writesOf("delete", fake.schema.contents)).toHaveLength(1);
    expect(auditEvents().at(-1)).toMatchObject({ eventType: "content.purged", entityType: "workspace", entityId: "ws_mokultur", details: { contentId: "cnt_1" } });
  });
});

describe("Pulihkan and lookups", () => {
  test("restore takes it out of the trash; a content not in the trash is 404", async () => {
    expect((await restoreRoute.POST({ params: { id: "cnt_1" }, locals: workspaceLocals() } as any).catch((thrown: any) => thrown)).status).toBe(404);
    contentRow.deletedAt = new Date("2026-11-06T00:00:00Z");
    const response = await restoreRoute.POST({ params: { id: "cnt_1" }, locals: workspaceLocals() } as any);
    expect(response.status).toBe(200);
    expect(writesOf("update", fake.schema.contents)[0].data).toEqual({ deletedAt: null, deletedBy: null });
    expect(auditEvents()[0]).toMatchObject({ eventType: "content.restored" });
  });
  test("a trashed content is not found by the editor and the API", async () => {
    contentRow.deletedAt = new Date("2026-11-06T00:00:00Z");
    expect(await contentInWorkspace("cnt_1", "ws_mokultur").catch((thrown: any) => thrown.status)).toBe(404);
    expect((await contentInWorkspace("cnt_1", "ws_mokultur", { deleted: "include" })).id).toBe("cnt_1");
  });
});

describe("purgeTrash", () => {
  test(`deletes what sat in the trash longer than ${TRASH_DAYS} days`, async () => {
    trashRows = [{ id: "cnt_old", workspaceId: "ws_mokultur", title: "Lama", deletedBy: "usr_1", deletedAt: new Date("2026-10-01T00:00:00Z") }];
    const removed: string[] = [];
    expect(await purgeTrash(async (id) => { removed.push(id); }, { now: new Date("2026-11-07T00:00:00Z") })).toEqual(["cnt_old"]);
    expect(removed).toEqual(["cnt_old"]);
    expect(auditEvents()[0]).toMatchObject({ eventType: "content.purged", entityType: "workspace", actorId: "system", details: { contentId: "cnt_old", title: "Lama" } });
  });
});
