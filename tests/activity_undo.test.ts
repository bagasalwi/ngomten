import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Riwayat aktivitas with values and Urungkan (spec 7 Nov 2026, point 9).
let auditRows: any[] = [];
/** Answers for audit selects in order (the entry, then the undone list…); then auditRows. */
let auditQueue: any[][] = [];
let outputRows: any[] = [];
let captionRows: any[] = [];
let contentRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.auditLogs) return auditQueue.length ? auditQueue.shift()! : auditRows;
  if (table === fake.schema.contentOutputs) return outputRows;
  if (table === fake.schema.captions) return captionRows;
  if (table === fake.schema.contents) return contentRows;
  return [];
});

const { changedFields, recordChange } = await import("../apps/web/src/lib/server/audit-trail");
const { undoChange } = await import("../apps/web/src/lib/server/undo");
const { changeLines, actorLabel, isUndoable } = await import("../apps/web/src/lib/activity");
const undoRoute = await import("../apps/web/src/routes/api/content/[id]/activity/[auditId]/undo/+server");

const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
const person = { userId: "usr_1", type: "user" as const, tokenId: null, tokenName: null };
const agent = { userId: "usr_1", type: "agent" as const, tokenId: "tok_1", tokenName: "OpenBot" };
const content = { id: "cnt_1", workspaceId: "ws_mokultur", deletedAt: null };
beforeEach(() => {
  fake.writes.length = 0;
  auditRows = []; auditQueue = []; outputRows = []; captionRows = []; contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur", title: "Judul", deletedAt: null }];
});

describe("recording changes", () => {
  test("only tracked fields that changed, with before and after", () => {
    expect(changedFields({ headline: "A", category: "ANIME", layoutStyle: "x" }, { headline: "B", category: "ANIME", layoutStyle: "y" }, ["headline", "category", "source"])).toEqual({ before: { headline: "A" }, after: { headline: "B" } });
    expect(changedFields({ headline: "A" }, { headline: "A" }, ["headline"])).toBeNull();
    expect(changedFields({}, { source: "© X" }, ["source"])).toEqual({ before: { source: null }, after: { source: "© X" } });
  });
  test("a new change is an entry with the actor", async () => {
    await recordChange({ contentId: "cnt_1", eventType: "output.fields_changed", target: "output:out_1", actor: agent, before: { headline: "A" }, after: { headline: "B" }, extra: { outputId: "out_1" } });
    expect(writesOf("insert", fake.schema.auditLogs)[0].data).toMatchObject({ eventType: "output.fields_changed", entityId: "cnt_1", details: { target: "output:out_1", outputId: "out_1", before: { headline: "A" }, after: { headline: "B" }, actor: { type: "agent", tokenName: "OpenBot" } } });
  });
  test("typing on: the same thing within two minutes extends the entry, keeping the first before", async () => {
    auditRows = [{ id: "aud_1", details: { target: "output:out_1", before: { headline: "A" }, after: { headline: "AB" } } }];
    expect(await recordChange({ contentId: "cnt_1", eventType: "output.fields_changed", target: "output:out_1", actor: person, before: { headline: "AB", source: "S1" }, after: { headline: "ABC", source: "S2" } })).toBe("aud_1");
    expect(writesOf("update", fake.schema.auditLogs)[0].data).toMatchObject({ details: { before: { headline: "A", source: "S1" }, after: { headline: "ABC", source: "S2" } } });
    expect(writesOf("insert", fake.schema.auditLogs)).toEqual([]);
  });
});

describe("Urungkan", () => {
  test("output texts go back to before; the content is told", async () => {
    auditQueue = [[{ id: "aud_1", eventType: "output.fields_changed", entityId: "cnt_1", details: JSON.stringify({ outputId: "out_1", before: { headline: "Lama", source: null }, after: { headline: "Baru", source: "© X" } }) }], []];
    outputRows = [{ id: "out_1", contentId: "cnt_1", status: "rendered", config: { headline: "Baru", source: "© X", layoutStyle: "mokultur-white" } }];
    expect(await undoChange({ content, auditId: "aud_1", actor: person })).toEqual({ undone: "aud_1", eventType: "output.fields_changed" });
    expect(writesOf("update", fake.schema.contentOutputs)[0].data).toMatchObject({ status: "ready", config: { headline: "Lama", layoutStyle: "mokultur-white" } });
    expect((writesOf("update", fake.schema.contentOutputs)[0].data as any).config).not.toHaveProperty("source");
    expect(writesOf("insert", fake.schema.auditLogs).at(-1)?.data).toMatchObject({ eventType: "change.undone", details: { undoes: "aud_1" } });
  });
  test("a value changed again since is not overwritten unless forced; an entry is undone once", async () => {
    const entry = [{ id: "aud_1", eventType: "output.fields_changed", entityId: "cnt_1", details: { outputId: "out_1", before: { headline: "Lama" }, after: { headline: "Baru" } } }];
    outputRows = [{ id: "out_1", contentId: "cnt_1", status: "ready", config: { headline: "Diubah orang" } }];
    auditQueue = [entry, []];
    await expect(undoChange({ content, auditId: "aud_1", actor: person })).rejects.toMatchObject({ status: 409 });
    auditQueue = [entry, []];
    await undoChange({ content, auditId: "aud_1", actor: person, force: true });
    auditQueue = [entry, [{ details: { undoes: "aud_1" } }]];
    await expect(undoChange({ content, auditId: "aud_1", actor: person })).rejects.toMatchObject({ message: "Aktivitas ini sudah diurungkan." });
  });
  test("an agent's caption version: the previous one comes back as the newest", async () => {
    auditQueue = [[{ id: "aud_2", eventType: "caption.edited", entityId: "cnt_1", details: { before: { captionId: "cap_old" }, after: { captionId: "cap_new" } } }], []];
    // The fake answers both caption reads (newest, then the earlier version) with this row.
    captionRows = [{ id: "cap_new", contentId: "cnt_1", profileId: null, profileVersion: null, inputContext: null, structuredContent: {}, renderedContent: "Caption" }];
    await undoChange({ content, auditId: "aud_2", actor: person });
    const [inserted] = writesOf("insert", fake.schema.captions);
    expect(inserted.data).toMatchObject({ contentId: "cnt_1", renderedContent: "Caption", generationMetadata: { restoredFrom: expect.any(String) } });
    expect(writesOf("delete", fake.schema.captions)).toEqual([]);
  });
  test("rename goes back to the old name and lock", async () => {
    auditQueue = [[{ id: "aud_3", eventType: "content.renamed", entityId: "cnt_1", details: { before: { title: "Nama AI", titleLocked: false }, after: { title: "Manual", titleLocked: true } } }], []];
    await undoChange({ content, auditId: "aud_3", actor: person });
    expect(writesOf("update", fake.schema.contents)[0].data).toMatchObject({ title: "Nama AI", titleLocked: false });
  });
  test("downloads and renders are facts, not undoable; the route answers 409", async () => {
    expect(isUndoable("content.downloaded")).toBe(false);
    expect(isUndoable("output.render_requested")).toBe(false);
    auditQueue = [[{ id: "aud_4", eventType: "content.downloaded", entityId: "cnt_1", details: {} }]];
    const response = await undoRoute.POST({ params: { id: "cnt_1", auditId: "aud_4" }, locals: workspaceLocals(), url: new URL("http://local/x") } as any);
    expect(response.status).toBe(409);
  });
});

describe("activity words", () => {
  test("before → after lines and who did it", () => {
    expect(changeLines("output.fields_changed", { before: { headline: "**Lama**", category: null }, after: { headline: "Baru", category: "NEWS" } })).toEqual(["Judul: Lama → Baru", "Kategori: — → NEWS"]);
    expect(actorLabel({ actorId: "usr_1", details: { actor: { type: "agent", tokenName: "OpenBot" } } }, {})).toBe("oleh token OpenBot");
    expect(actorLabel({ actorId: "usr_1", details: "{}" }, { usr_1: "@bagas" })).toBe("oleh @bagas");
    expect(actorLabel({ actorId: "system", details: {} }, {})).toBe("otomatis");
  });
});
