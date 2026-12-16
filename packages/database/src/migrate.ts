/**
 * Database migrations with a ledger: runs the SQL files in packages/database/drizzle that this
 * database has not run yet, oldest first, and records each in schema_migrations.
 *
 *   bun run db:migrate             run what is pending (scripts/db-migrate.ts, this file)
 *   bun run db:status              list pending files, change nothing
 *   bun run db:migrate --baseline  mark every file as applied without running it
 *
 * `bun run db:push` (a new, empty database) creates the tables from the schema and then runs
 * --baseline. A database that has tables but no ledger yet (an install from before the ledger)
 * needs --baseline once, after its last hand-applied migration; the runner refuses until then
 * rather than running old files again.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";

const args = new Set(process.argv.slice(2));
const dir = path.join(import.meta.dir, "..", "drizzle");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL belum diatur (jalankan dengan --env-file=.env).");
  process.exit(2);
}

const files = (await readdir(dir)).filter((name) => /^\d{4}_[\w.-]+\.sql$/.test(name)).sort();
const conn = await mysql.createConnection({ uri: url, multipleStatements: true });
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name varchar(191) NOT NULL PRIMARY KEY,
    applied_at timestamp NOT NULL DEFAULT current_timestamp(),
    how varchar(16) NOT NULL DEFAULT 'run'
  ) DEFAULT CHARSET=utf8mb4`);
  const [rows] = await conn.query("SELECT name FROM schema_migrations") as [Array<{ name: string }>, unknown];
  const done = new Set(rows.map((row) => row.name));
  const pending = files.filter((name) => !done.has(name));

  if (args.has("--baseline")) {
    for (const name of pending) await conn.query("INSERT INTO schema_migrations (name, how) VALUES (?, 'baseline')", [name]);
    console.log(`Baseline: ${pending.length} file migrasi ditandai sudah diterapkan (${files.length} total).`);
  } else if (args.has("--status")) {
    console.log(pending.length ? `Belum dijalankan (${pending.length}):\n${pending.join("\n")}` : "Semua migrasi sudah dijalankan.");
  } else {
    if (!done.size && pending.length) {
      const [[{ tables }]] = await conn.query("SELECT COUNT(*) AS tables FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'") as any;
      if (Number(tables) > 0) {
        console.error("Database ini sudah berisi tabel tetapi belum punya catatan migrasi (schema_migrations).\n"
          + "Kalau semua migrasi sampai versi ini sudah diterapkan, tandai sekali dengan:\n"
          + "  bun run db:migrate --baseline");
        process.exit(3);
      }
    }
    for (const name of pending) {
      console.log(`-- ${name}`);
      await conn.query(await readFile(path.join(dir, name), "utf8"));
      await conn.query("INSERT INTO schema_migrations (name, how) VALUES (?, 'run')", [name]);
    }
    console.log(pending.length ? `${pending.length} migrasi dijalankan.` : "Tidak ada migrasi baru.");
  }
} catch (cause) {
  console.error(`Migrasi gagal: ${cause instanceof Error ? cause.message : cause}`);
  process.exit(1);
} finally {
  await conn.end();
}
