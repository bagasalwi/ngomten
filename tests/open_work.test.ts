import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { buildContentListQueries, parseListFilters } from "../apps/web/src/lib/server/content-list";
import { countOf, openWorkQueries, RECENT_DAYS } from "../apps/web/src/lib/server/open-work";

/** "Perlu dikerjakan" counts what can be done now; the old backlog is one quiet line (23 Dec 2026). */
const NOW = new Date("2026-12-23T05:00:00Z");
const library = () => {
  const db = new Database(":memory:");
  const columns = buildContentListQueries({ workspaceId: "ws" }).page.toSQL().sql.match(/`contents`\.`(\w+)`/g)!.map((name) => name.split("`")[3]);
  db.exec(`CREATE TABLE contents (${[...new Set([...columns, "id", "workspace_id", "deleted_at", "archived_at", "media_purged_at", "content_status", "created_at"])].map((name) => `\`${name}\``).join(", ")});
    CREATE TABLE content_outputs (id, content_id, type, status, config, active_render_id); CREATE TABLE captions (id, content_id, rendered_content, created_at);
    CREATE TABLE publications (id, content_id, status); CREATE TABLE content_downloads (id, content_id, output_id, render_id, downloaded_at); CREATE TABLE content_metadata (content_id, key, value, source_name);`);
  const add = (id: string, day: string, change: { purged?: boolean; posted?: string; downloaded?: boolean; archived?: boolean; caption?: boolean; status?: string; rendered?: boolean; workspace?: string } = {}) => {
    db.query("INSERT INTO contents (id, workspace_id, title, content_status, created_at, media_purged_at, archived_at) VALUES (?,?,?,?,?,?,?)")
      .run(id, change.workspace ?? "ws", id, change.status ?? "generated", `${day} 05:00:00.000`, change.purged ? "2026-12-20 05:00:00.000" : null, change.archived ? "2026-12-20 05:00:00.000" : null);
    db.query("INSERT INTO content_outputs VALUES (?,?,'video',?,'{}',null)").run(`o_${id}`, id, change.rendered ? "rendered" : "ready");
    if (change.caption !== false) db.query("INSERT INTO captions VALUES (?,?,'Caption yang sudah jadi',?)").run(`k_${id}`, id, day);
    if (change.posted) db.query("INSERT INTO publications VALUES (?,?,?)").run(`p_${id}`, id, change.posted);
    if (change.downloaded) db.query("INSERT INTO content_downloads VALUES (?,?,?,null,?)").run(`d_${id}`, id, `o_${id}`, day);
  };
  return { db, add };
};
const rows = (db: Database, query: { toSQL(): { sql: string; params: unknown[] } }) => { const { sql, params } = query.toSQL(); return db.query(sql.replaceAll("utf8mb4_bin", "binary")).all(...(params as any[])) as any[]; };

describe("work that is waiting", () => {
  const { db, add } = library();
  add("baru", "2026-12-23"); add("batas", "2026-12-10"); // 14 days with today in it
  add("lama", "2026-12-09"); add("lebih_lama", "2026-10-01");
  add("tanpa_file", "2026-12-22", { purged: true }); add("tayang", "2026-12-22", { posted: "published" }); add("terjadwal", "2026-12-22", { posted: "scheduled" });
  add("di-download", "2026-12-22", { downloaded: true }); add("arsip", "2026-12-22", { archived: true }); add("jadi", "2026-12-22", { rendered: true }); add("tetangga", "2026-12-22", { workspace: "lain" });
  add("tanpa_caption", "2026-12-21", { caption: false, status: "draft" }); add("tanpa_caption_lama", "2026-11-01", { caption: false, status: "draft" });
  const queries = openWorkQueries("ws", NOW);
  const count = (half: { counts: any; stage: string | null }) => countOf(rows(db, half.counts), half.stage);

  test("siap render: made in the last 14 days, files here, not used yet; the rest is older", () => {
    expect(RECENT_DAYS).toBe(14);
    expect([count(queries.render.recent), count(queries.render.older)]).toEqual([2, 2]);
  });
  test("perlu dilengkapi is split the same way", () => {
    expect([count(queries.incomplete.recent), count(queries.incomplete.older)]).toEqual([1, 1]);
  });
  test("each number opens exactly the contents it counted", () => {
    const listed = (href: string) => rows(db, buildContentListQueries({ ...parseListFilters(new URLSearchParams(href.split("?")[1]), "ws", NOW).query, limit: 100 }).page).map((row) => row.id).sort();
    expect(listed(queries.render.recent.href)).toEqual(["baru", "batas"]);
    expect(listed(queries.render.older.href)).toEqual(["lama", "lebih_lama"]);
    expect(listed(queries.incomplete.recent.href)).toEqual(["tanpa_caption"]);
    expect(listed(queries.incomplete.older.href)).toEqual(["tanpa_caption_lama"]);
  });
  test("Konten's Siap render leaves out contents without files; Semua and File dihapus keep them", () => {
    const ids = (query: object) => rows(db, buildContentListQueries({ workspaceId: "ws", limit: 100, ...query }).page).map((row) => row.id);
    expect(ids({ stage: "generated" })).not.toContain("tanpa_file");
    expect(ids({})).toContain("tanpa_file");
    expect(ids({ files: "purged" })).toEqual(["tanpa_file"]);
    const generated = rows(db, buildContentListQueries({ workspaceId: "ws" }).counts).find((row) => row.stage === "generated");
    expect([generated.total - generated.without_files, generated.without_files]).toEqual([ids({ stage: "generated" }).length, 1]);
  });
});
