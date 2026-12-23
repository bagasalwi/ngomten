import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import * as listing from "../apps/web/src/lib/server/content-list";
import { addDays, dateBounds, dateFilterLabel, dateParams, parseDateFilter, wibDay } from "../apps/web/src/lib/content-filters";

// Konten: Tanggal (per day, WIB, by made / rendered / downloaded), Dirender belum di-download, versi lama,
// and the shortcuts' counts (7 Nov 2026).
const NOW = new Date("2026-11-07T05:00:00Z"); // 12.00 WIB on 7 Nov

describe("Tanggal in WIB", () => {
  it("today starts at 00.00 WIB, which is 17.00 UTC the day before", () => {
    expect(wibDay(new Date("2026-11-06T16:59:00Z"))).toBe("2026-11-06");
    expect(wibDay(new Date("2026-11-06T17:00:00Z"))).toBe("2026-11-07");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(dateBounds({ from: "2026-11-07", to: "2026-11-07" })).toEqual({ start: new Date("2026-11-06T17:00:00Z"), end: new Date("2026-11-07T17:00:00Z") });
    expect(dateBounds({ from: null, to: "2026-11-01" })).toEqual({ start: null, end: new Date("2026-11-01T17:00:00Z") });
  });
  it("presets, one day, from–to (swapped ends fixed), open ends; anything else is an error", () => {
    expect(parseDateFilter({ date: "today" }, NOW).filter).toEqual({ key: "today", from: "2026-11-07", to: "2026-11-07" });
    expect(parseDateFilter({ date: "yesterday" }, NOW).filter).toEqual({ key: "yesterday", from: "2026-11-06", to: "2026-11-06" });
    expect(parseDateFilter({ date: "7d" }, NOW).filter).toMatchObject({ from: "2026-11-01", to: "2026-11-07" });
    expect(parseDateFilter({ date: "30d" }, NOW).filter).toMatchObject({ from: "2026-10-09", to: "2026-11-07" });
    expect(parseDateFilter({ date: "2026-11-05" }, NOW).filter).toEqual({ key: "day", from: "2026-11-05", to: "2026-11-05" });
    expect(parseDateFilter({ from: "2026-11-05", to: "2026-11-01" }, NOW).filter).toEqual({ key: "range", from: "2026-11-01", to: "2026-11-05" });
    expect(parseDateFilter({ from: "2026-11-01" }, NOW).filter).toEqual({ key: "range", from: "2026-11-01", to: null });
    expect(parseDateFilter({}, NOW)).toEqual({ filter: null });
    expect(parseDateFilter({ date: "kemarin" }, NOW).error).toContain("today");
    expect(parseDateFilter({ date: "2026-02-30" }, NOW).error).toBeDefined();
    expect(parseDateFilter({ from: "1 Nov" }, NOW).error).toContain("YYYY-MM-DD");
  });
  it("labels and URL params", () => {
    expect(dateFilterLabel({ key: "today", from: "2026-11-07", to: "2026-11-07" }, NOW)).toBe("Hari ini");
    expect(dateFilterLabel({ key: "day", from: "2026-11-05", to: "2026-11-05" }, NOW)).toBe("5 Nov");
    expect(dateFilterLabel({ key: "range", from: "2026-11-01", to: "2026-11-05" }, NOW)).toBe("1–5 Nov");
    expect(dateFilterLabel({ key: "range", from: "2026-10-28", to: "2026-11-02" }, NOW)).toBe("28 Okt – 2 Nov");
    expect(dateFilterLabel({ key: "range", from: "2026-11-01", to: null }, NOW)).toBe("Sejak 1 Nov");
    expect(dateFilterLabel({ key: "day", from: "2025-11-05", to: "2025-11-05" }, NOW)).toBe("5 Nov 2025");
    expect(dateParams({ key: "7d", from: "2026-11-01", to: "2026-11-07" })).toEqual({ date: "7d" });
    expect(dateParams({ key: "day", from: "2026-11-05", to: "2026-11-05" })).toEqual({ date: "2026-11-05" });
    expect(dateParams({ key: "range", from: "2026-11-01", to: null })).toEqual({ from: "2026-11-01" });
  });
  it("the list reads them from a query string, with the Download filter", () => {
    const { query, error } = listing.parseListFilters(new URLSearchParams("date=today&dateBy=rendered&downloaded=ready&kind=reel"), "ws_a", NOW);
    expect(error).toBeUndefined();
    expect(query).toMatchObject({ workspaceId: "ws_a", kind: "reel", downloaded: "ready", dateBy: "rendered", date: { key: "today", from: "2026-11-07" } });
    expect(listing.parseListFilters(new URLSearchParams("dateBy=x&downloaded=stale"), "ws_a", NOW).query).toMatchObject({ dateBy: "created", downloaded: "stale", date: null });
    expect(listing.parseListFilters(new URLSearchParams("date=besok"), "ws_a", NOW).error).toBeDefined();
  });
});

function fixture() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE contents (id TEXT, workspace_id TEXT, source_key TEXT, title TEXT, title_locked INTEGER DEFAULT 0, source_type TEXT, source_url TEXT, source_external_id TEXT, source_text TEXT, context TEXT, content_status TEXT, curated_at TEXT, curated_by TEXT, deleted_at TEXT, deleted_by TEXT, media_purged_at TEXT, media_purged_by TEXT, media_purge TEXT, archived_at TEXT, archived_by TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE captions (id TEXT, content_id TEXT, rendered_content TEXT, created_at TEXT);
    CREATE TABLE publications (id TEXT, content_id TEXT, status TEXT);
    CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT, type TEXT, config TEXT, active_render_id TEXT);
    CREATE TABLE renders (id TEXT, output_id TEXT, status TEXT, completed_at TEXT);
    CREATE TABLE content_downloads (id TEXT, content_id TEXT, output_id TEXT, render_id TEXT, channel TEXT, downloaded_at TEXT);
    CREATE TABLE content_metadata (id TEXT, content_id TEXT, category TEXT, \`key\` TEXT, value TEXT, source_name TEXT, confidence REAL, verified_at TEXT, created_at TEXT);
    -- Jenis karya: a (Identitas: music), b (a caption run detected game), c (detected music, but Identitas says anime: Identitas wins).
    INSERT INTO content_metadata VALUES ('m_a','a','editorial','entity_type','music','manual',1,'2026-11-07 00:00:00','2026-11-07 00:00:00'),
      ('m_b','b','editorial','entity_type','game','detected',0.6,NULL,'2026-11-06 00:00:00'),
      ('m_c1','c','editorial','entity_type','music','detected',0.6,NULL,'2026-11-05 00:00:00'),
      ('m_c2','c','editorial','entity_type','anime','manual',1,'2026-11-06 00:00:00','2026-11-06 00:00:00');
    -- Times are UTC, as drizzle stores them. Today in WIB is 2026-11-06 17:00 – 2026-11-07 17:00 UTC.
    INSERT INTO contents (id, workspace_id, content_status, created_at) VALUES
      ('a','ws_a','generated','2026-11-07 01:00:00'), ('b','ws_a','generated','2026-11-06 16:30:00'),
      ('c','ws_a','generated','2026-11-06 18:00:00'), ('d','ws_a','generated','2026-11-01 00:00:00'),
      ('e','ws_a','generated','2026-11-07 04:00:00'), ('f','ws_a','draft','2026-11-07 04:30:00'),
      ('g','ws_a','generated','2026-10-01 00:00:00'), ('z','ws_b','generated','2026-11-07 02:00:00');
    INSERT INTO content_outputs VALUES ('a1','a','rendered','video','{}','r_a1'), ('b1','b','rendered','video','{}','r_b1'),
      ('c1','c','ready','video','{}','r_c1'), ('d1','d','rendered','video','{}','r_d2'), ('e1','e','rendered','video','{}','r_e1'),
      ('g1','g','rendered','video','{}','r_g2'), ('z1','z','rendered','video','{}','r_z1');
    INSERT INTO renders VALUES ('r_a1','a1','completed','2026-11-07 02:00:00'), ('r_b1','b1','completed','2026-11-06 18:00:00'),
      ('r_c1','c1','completed','2026-11-05 10:00:00'), ('r_fail','c1','failed',NULL), ('r_d2','d1','completed','2026-11-02 12:00:00'),
      ('r_e1','e1','completed','2026-11-06 12:00:00'), ('r_z1','z1','completed','2026-11-07 02:00:00');
    INSERT INTO content_downloads VALUES ('dl_b','b','b1','r_b1','web','2026-11-07 03:00:00'), ('dl_c','c','c1','r_c1','web','2026-11-05 11:00:00'),
      ('dl_d1','d','d1','r_d1','web','2026-11-02 00:00:00'), ('dl_d2','d','d1','r_d2','manual','2026-11-03 00:00:00'),
      ('dl_g','g','g1','r_g1','web','2026-10-02 00:00:00');
    INSERT INTO publications VALUES ('p_e','e','posted');`);
  return sqlite;
}
const run = (sqlite: Database, query: { toSQL(): { sql: string; params: unknown[] } }) => {
  const { sql, params } = query.toSQL();
  return sqlite.query(sql.replaceAll("utf8mb4_bin", "binary")).all(...(params as any[])) as any[];
};
const ids = (sqlite: Database, query: Partial<listing.ContentListQuery>) => run(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", ...query }).page).map((row) => row.id);
const total = (sqlite: Database, query: Partial<listing.ContentListQuery>) => run(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", ...query }).counts).reduce((sum, row) => sum + row.total, 0);
const day = (date: string, now = NOW) => parseDateFilter({ date }, now).filter;

describe("Konten SQL: Tanggal and Download", () => {
  it("by the day a content was made, in WIB (another workspace never shows)", () => {
    const sqlite = fixture();
    try {
      expect(ids(sqlite, { date: day("today") })).toEqual(["f", "e", "a", "c"]);
      expect(total(sqlite, { date: day("today") })).toBe(4);
      expect(ids(sqlite, { date: day("yesterday") })).toEqual(["b"]);
      expect(ids(sqlite, { date: parseDateFilter({ from: "2026-11-01", to: "2026-11-06" }).filter })).toEqual(["b", "d"]);
      expect(ids(sqlite, { date: parseDateFilter({ to: "2026-10-31" }).filter })).toEqual(["g"]);
    } finally { sqlite.close(); }
  });
  it("by the day a render finished, or a download was made", () => {
    const sqlite = fixture();
    try {
      expect(ids(sqlite, { date: day("today"), dateBy: "rendered" })).toEqual(["a", "b"]);
      expect(ids(sqlite, { date: day("2026-11-05"), dateBy: "rendered" })).toEqual(["c"]);
      expect(ids(sqlite, { date: day("today"), dateBy: "downloaded" })).toEqual(["b"]);
      expect(ids(sqlite, { date: day("7d"), dateBy: "downloaded" })).toEqual(["c", "b", "d"]);
    } finally { sqlite.close(); }
  });
  it("Dirender, belum di-download: rendered, never downloaded, not posted; versi lama: the newest download changed", () => {
    const sqlite = fixture();
    try {
      expect(ids(sqlite, { downloaded: "ready" })).toEqual(["a"]);
      expect(ids(sqlite, { downloaded: "ready", date: day("today"), dateBy: "rendered" })).toEqual(["a"]);
      expect(ids(sqlite, { downloaded: "ready", date: day("yesterday") })).toEqual([]);
      // c was edited after its download, g rendered again; d's older download is stale but its newest is current.
      expect(ids(sqlite, { downloaded: "stale" })).toEqual(["c", "g"]);
      expect(ids(sqlite, { downloaded: true })).toEqual(["c", "b", "d", "g"]);
      expect(total(sqlite, { downloaded: false })).toBe(3);
      expect(listing.parseDownloaded("ready")).toBe("ready");
      expect(listing.parseDownloaded("stale")).toBe("stale");
    } finally { sqlite.close(); }
  });
  it("Jenis karya: Identitas decides, else the kind a caption run detected", () => {
    const sqlite = fixture();
    try {
      expect(ids(sqlite, { work: "music" })).toEqual(["a"]);
      expect(ids(sqlite, { work: "game" })).toEqual(["b"]);
      expect(ids(sqlite, { work: "anime" })).toEqual(["c"]);
      expect(total(sqlite, { work: "film" })).toBe(0);
      expect(listing.parseListFilters(new URLSearchParams("work=music"), "ws_a", NOW).query.work).toBe("music");
      expect(listing.parseListFilters(new URLSearchParams("work=lagu"), "ws_a", NOW).query.work).toBeNull();
    } finally { sqlite.close(); }
  });
  it("shortcut counts: made, rendered and downloaded today, and everything still to download", () => {
    const sqlite = fixture();
    try {
      const { sql, params } = listing.buildQuickCountsQuery("ws_a", NOW).toSQL();
      expect(sqlite.query(sql.replaceAll("utf8mb4_bin", "binary")).values(...(params as any[]))).toEqual([[4, 2, 1, 1, 1, 0, 0]]);
      // Just after midnight WIB the day starts over.
      const next = listing.buildQuickCountsQuery("ws_a", new Date("2026-11-07T17:05:00Z")).toSQL();
      expect(sqlite.query(next.sql.replaceAll("utf8mb4_bin", "binary")).values(...(next.params as any[]))).toEqual([[0, 0, 0, 1, 1, 0, 0]]);
    } finally { sqlite.close(); }
  });
});
