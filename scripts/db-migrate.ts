// Entry point for `bun run db:migrate` / `db:status`; the runner lives with the database package
// (it needs its mysql2). See packages/database/src/migrate.ts.
import "../packages/database/src/migrate";
