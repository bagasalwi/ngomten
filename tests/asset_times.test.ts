import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { contentFilesQuery } from "../apps/web/src/lib/server/content-files";
import { db, schema } from "../packages/database/src/client";

/**
 * Times are stored as UTC by the app. A time left to the database is the server's own clock: on a
 * server in Jakarta a file made at 18.00 stood in Aset with tomorrow's date (23 Dec 2026).
 */
/** What the insert sends for a column: a value, or "default" when the database fills it. */
function sent(query: { toSQL(): { sql: string; params: unknown[] } }, column: string) {
  const { sql, params } = query.toSQL();
  const [, names, values] = /\(([^)]+)\) values \(([^)]+)\)/i.exec(sql)!;
  const queue = [...params], tokens = values.split(",").map((token) => (token.trim() === "?" ? queue.shift() : token.trim()));
  return tokens[names.split(",").map((name) => name.trim().replaceAll("`", "")).indexOf(column)];
}
const file = { id: "ast_1", contentId: "c1", role: "source", type: "image", mimeType: "image/png", storageKey: "a.png" };

test("a stored file carries the app's clock when the code names no time", () => {
  const time = String(sent(db.insert(schema.mediaAssets).values(file as any), "created_at"));
  expect(time).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/);
  expect(Math.abs(Date.parse(`${time.replace(" ", "T")}Z`) - Date.now())).toBeLessThan(5000);
});

test("a time the code does name is kept (frames of a video, a copy of a content, a restored file)", () => {
  expect(String(sent(db.insert(schema.mediaAssets).values({ ...file, createdAt: new Date("2026-10-12T03:04:05Z") } as any), "created_at"))).toStartWith("2026-10-12 03:04:05");
});

test("the migration for files stored before leaves the ones with a right time alone", () => {
  const sql = readFileSync(`${import.meta.dir}/../packages/database/drizzle/0054_file_times.sql`, "utf8").replace(/--[^\n]*/g, "");
  // One table, one statement; frames were always written with the app's clock.
  expect(sql.match(/\bUPDATE\b[^;]*;/gi)).toHaveLength(1);
  expect(sql).toContain("UPDATE `media_assets`");
  expect(sql).toContain("NOT LIKE 'ast\\_frame\\_%'");
  // By the server's own zone at that moment, summer time included: nothing moves on a server in UTC.
  expect(sql).toContain("CONVERT_TZ(`created_at`, @@session.time_zone, '+00:00')");
  expect(sql).not.toMatch(/INTERVAL\s+7|07:00/);
});

test("the editors get a content's own files first, newest first, and the frames of its video after them", () => {
  const sqlite = new Database(":memory:");
  try {
    const { sql, params } = contentFilesQuery("c1").toSQL();
    sqlite.exec(`create table media_assets (${/select (.+?) from/i.exec(sql)![1].replaceAll("`", "")})`);
    const add = sqlite.prepare("insert into media_assets (id, content_id, role, type, created_at) values (?, ?, ?, ?, ?)");
    // As they really happen: the post's files, seconds later the frames, later a picture of one's own and the render.
    for (const row of [["video", "c1", "source", "video", "2026-12-23 11:00:01"], ["foto", "c1", "source", "image", "2026-12-23 11:00:02"], ["frame-1", "c1", "frame", "image", "2026-12-23 11:00:09"], ["frame-2", "c1", "frame", "image", "2026-12-23 11:00:10"],
      ["unggahan", "c1", "source", "image", "2026-12-23 11:20:00"], ["render", "c1", "render", "video", "2026-12-23 11:30:00"], ["konten lain", "c2", "source", "image", "2026-12-23 11:00:00"]]) add.run(...(row as [string, string, string, string, string]));
    const ids = (sqlite.query(sql).all(...(params as any[])) as any[]).map((row) => row.id);
    expect(ids).toEqual(["render", "unggahan", "foto", "video", "frame-2", "frame-1"]);
  } finally {
    sqlite.close();
  }
  // Both places that hand an editor its files ask this one way.
  for (const route of ["content/[id]/+page.server.ts", "api/content/[id]/+server.ts"]) {
    const code = readFileSync(`${import.meta.dir}/../apps/web/src/routes/${route}`, "utf8");
    expect([route, /await contentFilesQuery\(params\.id\)/.test(code), /orderBy\(desc\(schema\.mediaAssets/.test(code)]).toEqual([route, true, false]);
  }
});
