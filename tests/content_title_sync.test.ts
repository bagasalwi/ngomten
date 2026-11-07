import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// The content's name follows its first output's headline unless a person renamed it (0045).
let contentRow: any = { id: "cnt_1", workspaceId: "ws_mokultur", title: "Judul lama dari caption AI", titleLocked: false, sourceType: "x", curatedAt: null, curatedBy: null };
let outputRows: any[] = [];
let slideRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.contents) return [contentRow];
  if (table === fake.schema.contentOutputs) return outputRows;
  if (table === fake.schema.carouselSlides) return slideRows;
  return [];
});

const { syncContentTitle, aiTitleUpdate } = await import("../packages/content-engine/src/content-title");
const contentRoute = await import("../apps/web/src/routes/api/content/[id]/+server");
const curateRoute = await import("../apps/web/src/routes/api/content/[id]/curate/+server");

const updatesOf = (table: unknown) => fake.writes.filter((write) => write.kind === "update" && write.table === table).map((write) => write.data as Record<string, unknown>);
beforeEach(() => {
  fake.writes.length = 0;
  contentRow = { id: "cnt_1", workspaceId: "ws_mokultur", title: "Judul lama dari caption AI", titleLocked: false, sourceType: "x", curatedAt: null, curatedBy: null };
  outputRows = [{ id: "out_1", config: { headline: "Nami **Cemburu** di Adegan Ini?" } }];
  slideRows = [];
});

describe("syncContentTitle", () => {
  test("the first output's headline, without **, becomes the name", async () => {
    expect(await syncContentTitle("cnt_1")).toEqual({ title: "Nami Cemburu di Adegan Ini?", changed: true });
    expect(updatesOf(fake.schema.contents)).toEqual([{ title: "Nami Cemburu di Adegan Ini?" }]);
  });
  test("a renamed content keeps its name", async () => {
    contentRow.titleLocked = true;
    expect(await syncContentTitle("cnt_1")).toEqual({ title: "Judul lama dari caption AI", changed: false });
    expect(updatesOf(fake.schema.contents)).toEqual([]);
  });
  test("a carousel takes its first page; no headline keeps the name", async () => {
    outputRows = [{ id: "out_1", config: {} }];
    slideRows = [{ content: { headline: "Halaman sampul" } }];
    expect((await syncContentTitle("cnt_1")).title).toBe("Halaman sampul");
    fake.writes.length = 0;
    slideRows = [];
    expect(await syncContentTitle("cnt_1")).toEqual({ title: "Judul lama dari caption AI", changed: false });
  });
  test("AI headlines name the content unless it was renamed", () => {
    expect(aiTitleUpdate({ titleLocked: false }, "**Satu** dua")).toEqual({ title: "Satu dua" });
    expect(aiTitleUpdate({ titleLocked: true }, "Satu dua")).toEqual({});
    expect(aiTitleUpdate({}, "karya ini: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar")).toEqual({});
  });
});

describe("PATCH /api/content/<id>: Ganti nama", () => {
  const patch = (body: unknown) => contentRoute.PATCH({ params: { id: "cnt_1" }, locals: workspaceLocals(), request: new Request("http://local", { method: "PATCH", body: JSON.stringify(body) }) } as any).catch((thrown: any) => thrown);
  test("a name locks it and is audited with before and after", async () => {
    const response = await patch({ title: "  Nami   cemburu  " });
    expect(response.status).toBe(200);
    expect(updatesOf(fake.schema.contents)[0]).toMatchObject({ title: "Nami cemburu", titleLocked: true });
    const audit = fake.writes.find((write) => write.kind === "insert" && write.table === fake.schema.auditLogs)?.data as any;
    expect(audit).toMatchObject({ eventType: "content.renamed", details: { before: { title: "Judul lama dari caption AI", titleLocked: false }, after: { title: "Nami cemburu", titleLocked: true }, actor: { type: "user" } } });
  });
  test("null lets it follow the headline again", async () => {
    contentRow.titleLocked = true;
    await patch({ title: null });
    const updates = updatesOf(fake.schema.contents);
    expect(updates[0]).toMatchObject({ titleLocked: false });
    expect(updates.some((update) => update.title === "Nami Cemburu di Adegan Ini?")).toBe(false); // the fake row is still locked
  });
  test("a non-text title is refused", async () => {
    expect((await patch({ title: 42 })).status).toBe(400);
  });
});

describe("POST /api/content/<id>/curate", () => {
  const post = (body: unknown, locals: any = workspaceLocals()) => curateRoute.POST({ params: { id: "cnt_1" }, locals, request: new Request("http://local", { method: "POST", body: JSON.stringify(body) }) } as any).catch((thrown: any) => thrown);
  test("marks final with who, and an agent's token in the audit", async () => {
    const locals = { ...workspaceLocals(), apiToken: { id: "tok_1", name: "OpenBot", scopes: ["content:write"] } };
    const response = await post({}, locals);
    expect((await response.json()).curated).toBe(true);
    expect(updatesOf(fake.schema.contents)[0]).toMatchObject({ curatedBy: "usr_test" });
    const audit = fake.writes.find((write) => write.kind === "insert" && write.table === fake.schema.auditLogs)?.data as any;
    expect(audit).toMatchObject({ eventType: "content.curated", details: { actor: { type: "agent", tokenName: "OpenBot" } } });
  });
  test("curated: false removes the mark; other values are refused", async () => {
    await post({ curated: false });
    expect(updatesOf(fake.schema.contents)[0]).toEqual({ curatedAt: null, curatedBy: null });
    expect((await post({ curated: "ya" })).status).toBe(400);
  });
});
