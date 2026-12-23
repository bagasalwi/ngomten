import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import * as listing from "../apps/web/src/lib/server/content-list";

/** contents as of 0045, plus the tables the pipelineStage and download filters read. */
const BASE_TABLES = `CREATE TABLE contents (id TEXT, workspace_id TEXT, source_key TEXT, title TEXT, title_locked INTEGER DEFAULT 0, source_type TEXT, source_url TEXT, source_external_id TEXT, source_text TEXT, context TEXT, content_status TEXT, curated_at TEXT, curated_by TEXT, deleted_at TEXT, deleted_by TEXT, media_purged_at TEXT, media_purged_by TEXT, media_purge TEXT, archived_at TEXT, archived_by TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE captions (id TEXT, content_id TEXT, rendered_content TEXT, created_at TEXT);
    CREATE TABLE publications (id TEXT, content_id TEXT, status TEXT);
    CREATE TABLE content_downloads (id TEXT, content_id TEXT, output_id TEXT, render_id TEXT, channel TEXT, downloaded_at TEXT);`;

function fixture() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`${BASE_TABLES}
    CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT);`);
  const insert = sqlite.prepare("INSERT INTO contents (id,workspace_id,title,context,content_status,created_at) VALUES (?,'ws_a',?,?,?,?)");
  for (const [id, status, title, context] of [
    ["a", "draft", "empty", null], ["b", "generated", "empty", null],
    ["c", "draft", "100%_done!", null], ["d", "generated", "mixed", null],
    ["e", "caption_failed", "failure", null], ["f", "rendering", "render", null],
    ["g", null, "null", null], ["h", "", "blank", null],
    ["i", "generated", "context match", "100%_done!"], ["j", "draft", "100XXdone!", null],
  ]) insert.run(id, title, context, status, "2026-10-11");
  // Another workspace's rows never appear in ws_a's list or counts, even when they match the search.
  sqlite.exec(`INSERT INTO contents (id,workspace_id,title,context,content_status,created_at) VALUES ('z','ws_b','100%_done! elsewhere',NULL,'generated','2026-10-12'), ('y','ws_b','other',NULL,'draft','2026-10-12')`);
  sqlite.exec(`INSERT INTO content_outputs VALUES ('z1','z','rendered'), ('c1','c','rendered'),('c2','c','rendered'),('d1','d','rendered'),('d2','d','ready'),('e1','e','ready'),('f1','f','rendering'),('i1','i',NULL)`);
  return sqlite;
}
function rows(sqlite: Database, query: { toSQL(): { sql: string; params: unknown[] } }) {
  const { sql, params } = query.toSQL();
  // SQLite's binary collation has the same exact status comparisons as MySQL utf8mb4_bin.
  return sqlite.query(sql.replaceAll("utf8mb4_bin", "binary")).all(...params as any[] ) as any[];
}

describe("bounded content library SQL", () => {
  it("keeps zero-output, all-rendered, mixed and failed workflow stages", () => {
    expect(typeof listing.buildContentListQueries).toBe("function");
    const sqlite = fixture();
    try {
      const query = listing.buildContentListQueries({ workspaceId: "ws_a", limit: 100 });
      expect(rows(sqlite, query.page).map(({id, stage, outputCount, renderedCount}) => ({id, stage, outputCount, renderedCount}))).toEqual([
        {id:"j",stage:"draft",outputCount:0,renderedCount:0},
        {id:"i",stage:"generated",outputCount:1,renderedCount:0},
        {id:"h",stage:"draft",outputCount:0,renderedCount:0},
        {id:"g",stage:"draft",outputCount:0,renderedCount:0},
        {id:"f",stage:"generated",outputCount:1,renderedCount:0},
        {id:"e",stage:"draft",outputCount:1,renderedCount:0},
        {id:"d",stage:"generated",outputCount:2,renderedCount:1},
        {id:"c",stage:"rendered",outputCount:2,renderedCount:2},
        {id:"b",stage:"generated",outputCount:0,renderedCount:0},
        {id:"a",stage:"draft",outputCount:0,renderedCount:0},
      ]);
      expect(rows(sqlite, query.counts).sort((a,b) => a.stage.localeCompare(b.stage))).toEqual([
        {stage:"draft",total:5,without_files:0},{stage:"generated",total:4,without_files:0},{stage:"rendered",total:1,without_files:0},
      ]);
    } finally { sqlite.close(); }
  });
  it("filters before pagination with deterministic ties and global counts", () => {
    expect(typeof listing.buildContentListQueries).toBe("function");
    const sqlite = fixture();
    try {
      const query = listing.buildContentListQueries({workspaceId:"ws_a",stage:"generated",offset:1,limit:2});
      expect(rows(sqlite, query.page).map(row => row.id)).toEqual(["f","d"]);
      expect(rows(sqlite, query.counts).reduce((sum,row) => sum + row.total,0)).toBe(10);
      expect(rows(sqlite, listing.buildContentListQueries({workspaceId:"ws_a",offset:100}).page)).toEqual([]);
    } finally { sqlite.close(); }
  });
  it("treats wildcard and escape characters literally in title and context searches", () => {
    expect(typeof listing.buildContentListQueries).toBe("function");
    const sqlite = fixture();
    try {
      const query = listing.buildContentListQueries({workspaceId:"ws_a",q:" 100%_done! "});
      expect(rows(sqlite, query.page).map(row => row.id)).toEqual(["i","c"]);
      expect(rows(sqlite, query.counts).reduce((sum,row) => sum + row.total,0)).toBe(2);
    } finally { sqlite.close(); }
  });
});

describe("content list kind filter and sort", () => {
  function kinds() {
    const sqlite = new Database(":memory:");
    sqlite.exec(`${BASE_TABLES}
      CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT, type TEXT, config TEXT);
      INSERT INTO contents (id,workspace_id,title,content_status,created_at,updated_at) VALUES
        ('reel','ws_a','r','generated','2026-10-01','2026-10-09'),('car','ws_a','c','generated','2026-10-02','2026-10-03'),
        ('img','ws_a','i','generated','2026-10-03','2026-10-04'),('none','ws_a','n','draft','2026-10-04','2026-10-05');
      INSERT INTO content_outputs VALUES ('r1','reel','ready','video','{}'),('c1','car','ready','carousel','{"imageMode":"carousel"}'),
        ('i1','img','rendered','carousel','{"imageMode":"single"}'),('i2','img','ready','video',NULL);`);
    return sqlite;
  }
  it("keeps contents that have an output of the kind, in counts too", () => {
    const sqlite = kinds();
    try {
      const ids = (kind: any) => rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", kind }).page).map((row) => row.id);
      expect(ids("reel")).toEqual(["img", "reel"]);
      expect(ids("carousel")).toEqual(["car"]);
      expect(ids("image")).toEqual(["img"]);
      expect(ids("all")).toEqual(["none", "img", "car", "reel"]);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", kind: "image" }).counts).reduce((sum, row) => sum + row.total, 0)).toBe(1);
    } finally { sqlite.close(); }
  });
  it("sorts oldest first or by the last update", () => {
    const sqlite = kinds();
    try {
      const ids = (sort: any) => rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", sort }).page).map((row) => row.id);
      expect(ids("oldest")).toEqual(["reel", "car", "img", "none"]);
      expect(ids("updated")).toEqual(["reel", "none", "img", "car"]);
      expect(listing.parseSort("x")).toBe("newest");
      expect(listing.parseKind("reel")).toBe("reel");
    } finally { sqlite.close(); }
  });
});

// Download (0044): ?downloaded=true|false.
describe("Konten ?downloaded filter", () => {
  function fixture() {
    const sqlite = new Database(":memory:");
    sqlite.exec(`${BASE_TABLES}
      CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT, type TEXT, config TEXT);
      INSERT INTO contents (id,workspace_id,title,content_status,created_at) VALUES ('a','ws_a','a','generated','2026-11-01'),('b','ws_a','b','generated','2026-11-02'),('c','ws_a','c','draft','2026-11-03');
      INSERT INTO content_downloads (id, content_id) VALUES ('d1','a'),('d2','a'),('d3','c');`);
    return sqlite;
  }
  it("true keeps downloaded contents, false the rest, counts follow", () => {
    const sqlite = fixture();
    try {
      const ids = (downloaded?: boolean) => rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", downloaded }).page).map((row) => row.id);
      expect(ids(true)).toEqual(["c", "a"]);
      expect(ids(false)).toEqual(["b"]);
      expect(ids(undefined)).toEqual(["c", "b", "a"]);
      expect(rows(sqlite, listing.buildContentListQueries({ workspaceId: "ws_a", downloaded: false }).counts).reduce((sum, row) => sum + row.total, 0)).toBe(1);
      expect(listing.parseDownloaded("true")).toBe(true);
      expect(listing.parseDownloaded("0")).toBe(false);
      expect(listing.parseDownloaded("ya")).toBeUndefined();
    } finally { sqlite.close(); }
  });
});
