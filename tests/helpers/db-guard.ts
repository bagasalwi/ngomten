/**
 * Database tests write rows (worker.test.ts even deletes every job), and `.env` points at
 * production. They run only when their flag is set AND DATABASE_URL names a disposable
 * database (`…_test` or `…_preview`), e.g.:
 *   RUN_WORKER_DB_TESTS=1 bun --env-file=.env.preview test tests/worker.test.ts
 */
export function databaseName(url = process.env.DATABASE_URL || ""): string {
  try {
    return decodeURIComponent(new URL(url.trim().replace(/^"|"$/g, "")).pathname.replace(/^\//, ""));
  } catch {
    return "";
  }
}

export function isDisposableDatabase(url?: string): boolean {
  return /_(test|preview)$/.test(databaseName(url));
}

export function dbTestsAllowed(flag: string): boolean {
  return process.env[flag] === "1" && isDisposableDatabase();
}
