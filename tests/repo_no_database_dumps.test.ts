import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

/**
 * The repository is public. A database snapshot holds contents, captions and the audit log, also
 * after the sanitizer has removed names and credentials, so it stays on the machine that made it.
 */
const root = join(import.meta.dir, "..");
const git = (...args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8" });

describe("database dumps stay out of Git", () => {
  test("no snapshot or dump file is tracked", () => {
    const tracked = git("ls-files").stdout.split("\n").filter(Boolean);
    expect(tracked.filter((path) => path.startsWith("packages/database/snapshots/") || /\.(sql\.gz|sql\.zst|dump)$/.test(path))).toEqual([]);
  });

  test("the sanitized exporter's folder is ignored", () => {
    // deploy/export-sanitized-db.ts writes here by default.
    expect(git("check-ignore", "-q", "packages/database/snapshots/mokusocial.sanitized.sql.gz").status).toBe(0);
    expect(git("check-ignore", "-q", "packages/database/snapshots/mokusocial.sanitized.sql.gz.json").status).toBe(0);
  });
});
