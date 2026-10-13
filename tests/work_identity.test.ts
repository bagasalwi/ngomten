import { dbTestsAllowed } from "./helpers/db-guard";
import { workspaceLocals } from "./helpers/workspace-locals";
import { expect, test } from "bun:test";
import { WorkIdentitySchema, workIdentityValues, workIdentityFromMetadata } from "../packages/shared/src/work-identity";
import { factsFromMetadataRows } from "../packages/caption-engine/src/facts";

test("work identity round trips through the metadata consumed by captions", () => {
  const identity = WorkIdentitySchema.parse({ title: " Another ", entityType: "anime", season: "Short Anime" });
  const rows = Object.entries(workIdentityValues(identity)).map(([key,value]) => ({ key, value, confidence: 1 }));
  expect(workIdentityFromMetadata(rows)).toEqual({ title: "Another", entityType: "anime", season: "Short Anime" });
  expect(factsFromMetadataRows(rows).format?.value).toBe("short_anime");
  expect(factsFromMetadataRows(rows).title?.value).toBe("Another");
});
test("general topics and empty identity do not retain stale season information", () => {
  expect(WorkIdentitySchema.parse({ title: "News", entityType: "general", season: "Season 1" }).season).toBe("");
  expect(workIdentityValues(WorkIdentitySchema.parse({ title: " " }))).toEqual({});
  expect(WorkIdentitySchema.safeParse({ title: 23 }).success).toBe(false);
  expect(WorkIdentitySchema.safeParse({ title: "A", entityType: "unknown" }).success).toBe(false);
  expect(WorkIdentitySchema.safeParse({ title: "a".repeat(513) }).success).toBe(false);
});

test.skipIf(!dbTestsAllowed("RUN_IDENTITY_DB_TESTS"))("creation, duplicate reuse, editing and clearing retain exactly the intended facts", async () => {
  const { db, schema } = await import("../packages/database/src");
  const { eq } = await import("drizzle-orm");
  const { contentEngine } = await import("../packages/content-engine/src");
  const { PATCH } = await import("../apps/web/src/routes/api/content/[id]/+server");
  const unique = `identity_fixture_${Date.now()}`;
  let contentId = "";
  try {
    const input = { workspaceId: "ws_mokultur", sourceType: "text", sourceText: unique, enqueueProcessing: false, workIdentity: { title: "Another", entityType: "anime" as const, season: "Short Anime" as const } };
    const result = await contentEngine.createContent(input);
    contentId = result.content.id;
    const read = () => db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId));
    expect(workIdentityFromMetadata(await read())).toEqual(input.workIdentity);
    const duplicate = await contentEngine.createContent({ ...input, workIdentity: { ...input.workIdentity, title: "Do not overwrite" } });
    expect(duplicate.created).toBe(false);
    expect(workIdentityFromMetadata(await read()).title).toBe("Another");
    const patch = (workIdentity: unknown, user = true) => PATCH({ params: { id: contentId }, locals: workspaceLocals(user ? { id: unique, role: "editor" } : null, "creator"), request: new Request("http://localhost/api/content/fixture", { method: "PATCH", body: JSON.stringify({ workIdentity }) }) } as any);
    expect((await patch({ title: "Arrival", entityType: "film", season: "Movie" })).status).toBe(200);
    expect(workIdentityFromMetadata(await read())).toEqual({ title: "Arrival", entityType: "film", season: "Movie" });
    expect(factsFromMetadataRows(await read()).format).toBeUndefined();
    await expect(patch({ title: 2 })).rejects.toMatchObject({ status: 400 });
    await expect(patch({ title: "Changed" }, false)).rejects.toMatchObject({ status: 401 });
    expect(workIdentityFromMetadata(await read()).title).toBe("Arrival");
    await patch({ title: "", entityType: "anime", season: "" });
    expect(await read()).toEqual([]);
  } finally {
    if (contentId) {
      await db.delete(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, contentId));
      await db.delete(schema.contents).where(eq(schema.contents.id, contentId));
    }
  }
});
