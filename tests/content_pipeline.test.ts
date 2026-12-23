import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import * as listing from "../apps/web/src/lib/server/content-list";
import { pipelineStage } from "../apps/web/src/lib/pipeline";
import { contentPipeline } from "../apps/web/src/lib/server/content-pipeline";
import { cleanHeadline, displayTitle, isPlaceholderTitle, outputHeadline, placeholderTitle, titleFromHeadline } from "../packages/shared/src/content-title";
import { sourceKeyForUrl, sourceKeysFromQuery } from "../apps/web/src/lib/server/source-keys";

// pipelineStage (0045): one machine-readable step per content, the same in TS and in SQL.
const base = { contentStatus: "editing", sourceType: "x", hasCaption: false, curatedAt: null, outputCount: 1, renderedCount: 0, renderFailed: false, downloaded: false, published: false };

describe("pipelineStage", () => {
  test("each step in order, the furthest reached wins", () => {
    expect(pipelineStage({ ...base, contentStatus: "draft" }).stage).toBe("ingesting");
    expect(pipelineStage({ ...base, contentStatus: "preparing" }).stage).toBe("ingesting");
    // The worker saves the first caption before it finishes: still ingesting until it does.
    expect(pipelineStage({ ...base, contentStatus: "ingested", hasCaption: true }).stage).toBe("ingesting");
    expect(pipelineStage({ ...base, contentStatus: "draft", sourceType: "manual" }).stage).toBe("awaiting_caption");
    expect(pipelineStage(base).stage).toBe("awaiting_caption");
    expect(pipelineStage({ ...base, hasCaption: true }).stage).toBe("caption_ready");
    expect(pipelineStage({ ...base, hasCaption: true, curatedAt: "2026-11-07" }).stage).toBe("curated");
    expect(pipelineStage({ ...base, hasCaption: true, renderedCount: 1 }).stage).toBe("rendered");
    expect(pipelineStage({ ...base, renderedCount: 1, downloaded: true }).stage).toBe("downloaded");
    expect(pipelineStage({ ...base, renderedCount: 1, downloaded: true, published: true }).stage).toBe("published");
  });
  test("failures say why; a later step still wins", () => {
    expect(pipelineStage({ ...base, contentStatus: "ingest_failed" })).toEqual({ stage: "failed", failureReason: "ingest_failed" });
    expect(pipelineStage({ ...base, contentStatus: "caption_failed", hasCaption: true })).toEqual({ stage: "failed", failureReason: "caption_failed" });
    expect(pipelineStage({ ...base, hasCaption: true, renderFailed: true })).toEqual({ stage: "failed", failureReason: "render_failed" });
    expect(pipelineStage({ ...base, contentStatus: "caption_failed", downloaded: true }).stage).toBe("downloaded");
  });
  test("content detail reads the worker's failure message", () => {
    const result = contentPipeline({
      content: { contentStatus: "ingest_failed", sourceType: "x", curatedAt: null }, outputs: [], captions: [], publications: [], downloads: [],
      auditLogs: [{ eventType: "content.import_failed", details: JSON.stringify({ message: "Post tidak ditemukan." }) }],
    });
    expect(result).toEqual({ pipelineStage: "failed", failureReason: "ingest_failed", failureMessage: "Post tidak ditemukan.", curated: false });
  });
});

function fixture() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE contents (id TEXT, workspace_id TEXT, source_key TEXT, title TEXT, title_locked INTEGER DEFAULT 0, source_type TEXT, source_url TEXT, source_external_id TEXT, source_text TEXT, context TEXT, content_status TEXT, curated_at TEXT, curated_by TEXT, deleted_at TEXT, deleted_by TEXT, media_purged_at TEXT, media_purged_by TEXT, media_purge TEXT, archived_at TEXT, archived_by TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT, type TEXT, config TEXT);
    CREATE TABLE captions (id TEXT, content_id TEXT, rendered_content TEXT, created_at TEXT);
    CREATE TABLE publications (id TEXT, content_id TEXT, status TEXT);
    CREATE TABLE content_downloads (id TEXT, content_id TEXT);
    INSERT INTO contents (id, workspace_id, source_key, source_type, source_external_id, content_status, curated_at, deleted_at, created_at, updated_at) VALUES
      ('ing', 'ws', 'x:1001', 'x', '1001', 'preparing', NULL, NULL, '2026-11-01 01:00:00.000', '2026-11-01 01:00:00.000'),
      ('wait', 'ws', 'manual:1', 'manual', NULL, 'draft', NULL, NULL, '2026-11-01 02:00:00.000', '2026-11-01 02:00:00.000'),
      ('cap', 'ws', 'x:1003', 'x', '1003', 'editing', NULL, NULL, '2026-11-01 03:00:00.000', '2026-11-01 03:00:00.000'),
      ('cur', 'ws', 'x:1004', 'x', '1004', 'editing', '2026-11-07 00:00:00.000', NULL, '2026-11-01 04:00:00.000', '2026-11-01 04:00:00.000'),
      ('ren', 'ws', 'x:1005', 'x', '1005', 'editing', NULL, NULL, '2026-11-01 05:00:00.000', '2026-11-01 05:00:00.000'),
      ('dl', 'ws', 'x:1006', 'x', '1006', 'editing', NULL, NULL, '2026-11-01 06:00:00.000', '2026-11-01 06:00:00.000'),
      ('pub', 'ws', 'x:1007', 'x', '1007', 'editing', NULL, NULL, '2026-11-01 07:00:00.000', '2026-11-01 07:00:00.000'),
      ('fail', 'ws', 'x:1008', 'x', '1008', 'ingest_failed', NULL, NULL, '2026-11-01 08:00:00.000', '2026-11-01 08:00:00.000'),
      ('rfail', 'ws', 'x:1009', 'x', '1009', 'editing', NULL, NULL, '2026-11-01 09:00:00.000', '2026-11-01 09:00:00.000'),
      ('gone', 'ws', 'x:1010', 'x', '1010', 'editing', NULL, '2026-11-06 00:00:00.000', '2026-11-01 10:00:00.000', '2026-11-01 10:00:00.000');
    INSERT INTO captions VALUES ('c1','cap','Caption','2026-11-01'),('c2','cur','Caption','2026-11-01'),('c3','ren','Caption','2026-11-01'),('c4','rfail','Caption','2026-11-01');
    INSERT INTO content_outputs VALUES ('o1','ren','rendered','video','{}'),('o2','dl','rendered','video','{}'),('o3','pub','rendered','video','{}'),('o4','rfail','failed','video','{}'),('o5','cap','ready','video','{}');
    INSERT INTO content_downloads VALUES ('d1','dl'),('d2','pub');
    INSERT INTO publications VALUES ('p1','pub','published');`);
  return sqlite;
}
const rows = (sqlite: Database, query: { toSQL(): { sql: string; params: unknown[] } }) => {
  const { sql, params } = query.toSQL();
  return sqlite.query(sql.replaceAll("utf8mb4_bin", "binary")).all(...(params as any[])) as any[];
};

describe("Konten: pipelineStage, source, cursor and Tempat sampah in SQL", () => {
  test("every row carries the same stage as pipelineStage()", () => {
    const sqlite = fixture();
    try {
      const page = rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", limit: 50 }).page);
      expect(Object.fromEntries(page.map((row) => [row.id, row.pipelineStage]))).toEqual({
        ing: "ingesting", wait: "awaiting_caption", cap: "caption_ready", cur: "curated", ren: "rendered", dl: "downloaded", pub: "published", fail: "failed", rfail: "failed",
      });
      const only = (pipelineStage: any) => rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", pipelineStage }).page).map((row) => row.id);
      expect(only("failed")).toEqual(["rfail", "fail"]);
      expect(only("caption_ready")).toEqual(["cap"]);
      expect(listing.parsePipelineStage("downloaded")).toBe("downloaded");
      expect(listing.parsePipelineStage("selesai")).toBeUndefined();
    } finally { sqlite.close(); }
  });
  test("deleted contents only in the trash", () => {
    const sqlite = fixture();
    try {
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", limit: 50 }).page).some((row) => row.id === "gone")).toBe(false);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", trash: true }).page).map((row) => row.id)).toEqual(["gone"]);
    } finally { sqlite.close(); }
  });
  test("source keys and post ids find their content", () => {
    const sqlite = fixture();
    try {
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", sourceKeys: ["x:1004", "x:9999"] }).page).map((row) => row.id)).toEqual(["cur"]);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", q: "1006" }).page).map((row) => row.id)).toEqual(["dl"]);
      expect(sourceKeyForUrl("https://x.com/someone/status/1004?s=20")).toBe("x:1004");
      expect(sourceKeyForUrl("https://twitter.com/someone/status/1004")).toBe("x:1004");
      expect(sourceKeysFromQuery(new URLSearchParams("sourceKey=x:1,x:2&source=https://x.com/a/status/3"))).toEqual(["x:1", "x:2", "x:3"]);
      expect(sourceKeysFromQuery(new URLSearchParams("source=not-a-link"))).toEqual(["\u0000none"]);
      expect(sourceKeysFromQuery(new URLSearchParams(""))).toBeUndefined();
    } finally { sqlite.close(); }
  });
  test("a cursor continues after the last row, even when newer rows arrive", () => {
    const sqlite = fixture();
    try {
      const first = rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", limit: 3 }).page);
      expect(first.map((row) => row.id)).toEqual(["rfail", "fail", "pub"]);
      const last = first.at(-1);
      const cursor = listing.decodeCursor(listing.encodeCursor({ at: new Date(`${last.created_at.replace(" ", "T")}Z`).toISOString(), id: last.id }));
      sqlite.exec(`INSERT INTO contents (id, workspace_id, source_key, source_type, content_status, created_at, updated_at) VALUES ('new', 'ws', 'x:2000', 'x', 'editing', '2026-11-07 09:00:00.000', '2026-11-07 09:00:00.000')`);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", limit: 3, cursor }).page).map((row) => row.id)).toEqual(["dl", "ren", "cur"]);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws", limit: 3, cursor, sort: "oldest" }).page).map((row) => row.id)).toEqual(["fail", "rfail", "new"]);
      expect(listing.decodeCursor("rusak")).toBeNull();
    } finally { sqlite.close(); }
  });
});

describe("content names (0045)", () => {
  test("headlines become names without ** and line breaks; placeholders never", () => {
    expect(cleanHeadline("Nami **Cemburu**\ndi Adegan Ini?")).toBe("Nami Cemburu di Adegan Ini?");
    expect(titleFromHeadline("**Aura** vs Frieren")).toBe("Aura vs Frieren");
    expect(titleFromHeadline("karya ini: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar")).toBeNull();
    expect(titleFromHeadline("JUDUL BERITA UTAMA")).toBeNull();
    expect(titleFromHeadline("   ")).toBeNull();
    expect(isPlaceholderTitle("X Post 1890123")).toBe(true);
    expect(isPlaceholderTitle("Frieren")).toBe(false);
  });
  test("a content without a name shows where it came from", () => {
    expect(displayTitle({ title: null, sourceType: "x", sourceUrl: "https://x.com/a/status/1890123" })).toBe("X Post 1890123");
    expect(displayTitle({ title: "  ", sourceType: "tiktok", sourceExternalId: "742" })).toBe("Video TikTok 742");
    expect(placeholderTitle({ sourceType: "manual" })).toBe("Konten baru tanpa judul");
    expect(displayTitle({ title: "Frieren", sourceType: "x" })).toBe("Frieren");
  });
  test("an output's headline: config first, else the first page", () => {
    expect(outputHeadline({ config: { headline: "**Satu** Dua" } })).toBe("Satu Dua");
    expect(outputHeadline({ config: {} }, { content: { headline: "Halaman sampul" } })).toBe("Halaman sampul");
    expect(outputHeadline({ config: { headline: "" } }, { content: { title: "Judul" } })).toBe("Judul");
    expect(outputHeadline({ config: {} })).toBeNull();
  });
});
