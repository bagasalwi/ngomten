import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Batalkan on a post that did not go out (Publikasi, "Perlu dicek"): one target or all of them, and
// Urungkan, which puts each one back as it was.
let targetRows: any[] = [], postRows: any[] = [], hit = 1;
const fake = useFakeDb((table) => (table === fake.schema.publications ? targetRows : table === fake.schema.socialPosts ? postRows : []), { affectedRows: () => hit });

const { POST: cancelRoute } = await import("../apps/web/src/routes/api/social/posts/[id]/targets/[targetId]/cancel/+server");
const { POST: cancelAllRoute } = await import("../apps/web/src/routes/api/social/posts/cancel/+server");
const { POST: restoreRoute } = await import("../apps/web/src/routes/api/social/posts/restore/+server");

const FAILED_AT = new Date("2026-10-24T02:33:00Z");
const target = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, postId: "sp_1", workspaceId: "ws_mokultur", platform: "tiktok", status, error: "TikTok menolak post ini.", options: {}, responseMetadata: null, updatedAt: FAILED_AT, ...extra });
const event = (path: string, params: Record<string, string> = {}, body: unknown = {}, origin = "http://localhost") => ({
  locals: workspaceLocals(), params, url: new URL(`http://localhost${path}`),
  request: new Request(`http://localhost${path}`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }),
}) as any;
const updates = () => fake.writes.filter((write) => write.kind === "update" && write.table === fake.schema.publications).map((write) => write.data as any);
const cancel = (origin?: string) => cancelRoute(event("/api/social/posts/sp_1/targets/pub_1/cancel", { id: "sp_1", targetId: "pub_1" }, {}, origin));
const cancelAll = (body: unknown = {}) => cancelAllRoute(event("/api/social/posts/cancel", {}, body));
const restore = (body: unknown) => restoreRoute(event("/api/social/posts/restore", {}, body));

beforeEach(() => { fake.writes.length = 0; targetRows = []; postRows = [{ id: "sp_1" }]; hit = 1; });

describe("Batalkan on one target", () => {
  test("a failed one is not sent any more; what it was stays with it", async () => {
    targetRows = [target("pub_1", "failed", { responseMetadata: JSON.stringify({ code: 5 }) })];
    const response = await cancel();
    expect([response.status, await response.json()]).toEqual([200, { success: true, restorable: ["pub_1"] }]);
    expect(updates()).toEqual([{ status: "cancelled", updatedAt: expect.any(Date), responseMetadata: { code: 5, givenUp: { status: "failed", updatedAt: FAILED_AT.toISOString() } } }]);
    expect(updates()[0].updatedAt.getTime()).toBeGreaterThan(FAILED_AT.getTime());
  });

  test("an unclear one too, with the note that it waited for its account", async () => {
    targetRows = [target("pub_1", "needs_action", { responseMetadata: { held: "account" } })];
    expect((await cancel()).status).toBe(200);
    expect(updates()[0].responseMetadata).toEqual({ held: "account", givenUp: { status: "needs_action", updatedAt: FAILED_AT.toISOString() } });
  });

  test("one that still waits for its time is cancelled as before, with nothing to put back", async () => {
    targetRows = [target("pub_1", "queued", { error: null })];
    const response = await cancel();
    expect([response.status, await response.json()]).toEqual([200, { success: true, restorable: [] }]);
    expect(updates()).toEqual([{ status: "cancelled", updatedAt: expect.any(Date) }]);
  });

  test("not what is out, uploading or cancelled already, and not from another site", async () => {
    for (const status of ["published", "processing", "cancelled"]) { targetRows = [target("pub_1", status)]; expect((await cancel()).status).toBe(409); }
    targetRows = [target("pub_1", "failed")];
    expect((await cancel("http://lain.example")).status).toBe(403);
    targetRows = [];
    expect((await cancel()).status).toBe(404);
    expect(updates()).toEqual([]);
  });

  test("somebody pressed Coba lagi in the meantime: it says so and leaves it", async () => {
    targetRows = [target("pub_1", "failed")]; hit = 0;
    const response = await cancel();
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("baru saja berubah");
  });
});

describe("Batalkan everything in Perlu dicek", () => {
  test("every target that did not go out, never the ones that did", async () => {
    postRows = [{ id: "sp_1" }, { id: "sp_2" }];
    targetRows = [target("pub_1", "failed"), target("pub_2", "published"), target("pub_3", "needs_action", { postId: "sp_2" }), target("pub_4", "failed", { postId: "sp_2" })];
    const response = await cancelAll({ q: "zelda" });
    expect([response.status, await response.json()]).toEqual([200, { posts: 2, restorable: ["pub_1", "pub_3", "pub_4"] }]);
    expect(updates().map((data) => data.responseMetadata.givenUp.status)).toEqual(["failed", "needs_action", "failed"]);
  });

  test("nothing there: nothing done", async () => {
    postRows = [];
    expect(await (await cancelAll()).json()).toEqual({ posts: 0, restorable: [] });
    expect(updates()).toEqual([]);
  });
});

describe("Urungkan", () => {
  test("back to what it was, its date too, so old trouble is not news again", async () => {
    targetRows = [
      target("pub_1", "cancelled", { updatedAt: new Date(), responseMetadata: { givenUp: { status: "failed", updatedAt: FAILED_AT.toISOString() } } }),
      target("pub_2", "cancelled", { updatedAt: new Date(), responseMetadata: JSON.stringify({ held: "account", givenUp: { status: "needs_action", updatedAt: FAILED_AT.toISOString() } }) }),
    ];
    const response = await restore({ targetIds: ["pub_1", "pub_2"] });
    expect([response.status, await response.json()]).toEqual([200, { restored: 2 }]);
    expect(updates()).toEqual([{ status: "failed", updatedAt: FAILED_AT, responseMetadata: null }, { status: "needs_action", updatedAt: FAILED_AT, responseMetadata: { held: "account" } }]);
  });

  test("never a target that was cancelled before it was sent, or that is something else by now", async () => {
    targetRows = [target("pub_1", "cancelled"), target("pub_2", "queued", { responseMetadata: { givenUp: { status: "failed", updatedAt: FAILED_AT.toISOString() } } }), target("pub_3", "cancelled", { responseMetadata: { givenUp: { status: "published", updatedAt: "kemarin" } } })];
    expect(await (await restore({ targetIds: ["pub_1", "pub_2", "pub_3"] })).json()).toEqual({ restored: 0 });
    expect(updates()).toEqual([]);
    expect([(await restore({})).status, (await restore({ targetIds: "pub_1" })).status]).toEqual([400, 400]);
  });
});
