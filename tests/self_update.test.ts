import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { migrationFiles, parseCommits, readRun, shownSteps, updateBlocker } from "../apps/web/src/lib/self-update";

/**
 * Pembaruan aplikasi: the script is run for real against a scratch repository (a bare "origin" and
 * a "server" checkout), with stand-ins for bun, systemctl, mysql, mysqldump and curl that write
 * down how they were called.
 */
const SCRIPT = resolve(import.meta.dir, "../scripts/self-update.sh");
const roots: string[] = [];
afterAll(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

interface Lab { root: string; server: string; author: string; bin: string; calls: () => string[]; run: (env?: Record<string, string>) => { code: number; status: any; log: string }; push: (files: Record<string, string>, message: string) => string; head: () => string }

function sh(cwd: string, command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test" } });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function lab(): Lab {
  const root = mkdtempSync(join(tmpdir(), "moku-update-"));
  roots.push(root);
  const origin = join(root, "origin.git"), author = join(root, "author"), server = join(root, "server"), bin = join(root, "bin");
  sh(root, "git", ["init", "-q", "--bare", "-b", "main", origin]);
  sh(root, "git", ["clone", "-q", origin, author]);
  sh(author, "git", ["checkout", "-q", "-b", "main"]);
  mkdirSync(join(author, "scripts"), { recursive: true });
  mkdirSync(join(author, "apps/web"), { recursive: true });
  mkdirSync(join(author, "packages/database/drizzle"), { recursive: true });
  cpSync(SCRIPT, join(author, "scripts/self-update.sh"));
  writeFileSync(join(author, "apps/web/version.txt"), "one\n");
  writeFileSync(join(author, "packages/database/drizzle/0001_first.sql"), "CREATE TABLE a (id int);\n");
  writeFileSync(join(author, ".gitignore"), ".env\n.update/\nbackups/\nbuild/\nbuild.prev-*/\n");
  sh(author, "git", ["add", "-A"]);
  sh(author, "git", ["commit", "-q", "-m", "first"]);
  sh(author, "git", ["push", "-q", "origin", "main"]);
  sh(root, "git", ["clone", "-q", origin, server]);
  writeFileSync(join(server, ".env"), `DATABASE_URL=mysql://user:p%40ss@127.0.0.1:3306/testdb\nPORT=3999\nSELF_UPDATE_SYSTEMCTL=systemctl --user\nSELF_UPDATE_BUN=${join(bin, "bun")}\n`);
  // The build that is running before the update.
  mkdirSync(join(server, "apps/web/build"), { recursive: true });
  writeFileSync(join(server, "apps/web/build/index.js"), "build of one\n");

  mkdirSync(bin);
  const calls = join(root, "calls.log");
  const stub = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/bin/bash\necho "${name} $*" >> "${calls}"\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  stub("systemctl", `[ -f "${root}/FAIL_SYSTEMCTL_$2" ] && exit 1; exit 0`);
  stub("curl", `[ -f "${root}/FAIL_HEALTH" ] && exit 22; exit 0`);
  stub("mysqldump", `echo "-- dump of $*"`);
  stub("mysql", `if [ "$2" = "-N" ]; then echo testdb; exit 0; fi\nsql=$(cat)\ncase "$sql" in *BROKEN*) exit 1;; esac\nexit 0`);
  // bun: the build, and scripts/db-migrate.ts (names every new file as "-- name", stops at a broken one).
  stub("bun", `if [ "$2" = scripts/db-migrate.ts ]; then\n  for f in packages/database/drizzle/*.sql; do\n    n=$(basename "$f"); [ "$n" = 0001_first.sql ] && continue\n    grep -q BROKEN "$f" && { echo "Migrasi $n gagal."; exit 1; }\n    echo "-- $n"\n  done\nfi\nif [ "$1" = run ] && [ "$2" = build ]; then\n  echo "heap:$NODE_OPTIONS" >> "${root}/build-env"\n  grep -q MEMORY version.txt && exit 137\n  grep -q BREAK version.txt && exit 1\n  mkdir -p build && echo "build of $(cat version.txt)" > build/index.js\nfi\nexit 0`);

  return {
    root, server, author, bin,
    calls: () => (existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n").filter(Boolean) : []),
    head: () => sh(server, "git", ["rev-parse", "HEAD"]),
    push(files, message) {
      for (const [path, text] of Object.entries(files)) { mkdirSync(join(author, path, ".."), { recursive: true }); writeFileSync(join(author, path), text); }
      sh(author, "git", ["add", "-A"]);
      sh(author, "git", ["commit", "-q", "-m", message]);
      sh(author, "git", ["push", "-q", "origin", "main"]);
      return sh(author, "git", ["rev-parse", "HEAD"]);
    },
    run(env = {}) {
      const result = spawnSync("bash", [join(server, "scripts/self-update.sh")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...env } });
      const statusFile = join(server, ".update/status.json");
      return { code: result.status ?? -1, status: existsSync(statusFile) ? JSON.parse(readFileSync(statusFile, "utf8")) : null, log: existsSync(join(server, ".update/update.log")) ? readFileSync(join(server, ".update/update.log"), "utf8") : "" };
    },
  };
}
const kinds = (calls: string[]) => calls.map((call) => call.replace(/^bun --env-file=\S+ scripts\//, "bun run ")).map((call) => call.split(" ").slice(0, call.startsWith("systemctl") ? 3 : call.startsWith("bun") ? 3 : 1).join(" "));

describe("scripts/self-update.sh", () => {
  let at: Lab;
  beforeEach(() => { at = lab(); });

  test("nothing new: says so and touches no service", () => {
    const { code, status } = at.run();
    expect(code).toBe(0);
    expect(status).toMatchObject({ state: "done", message: "Aplikasi sudah di versi terbaru." });
    expect(at.calls()).toEqual([]);
  });

  test("an update without migrations: stop, pull, install, build, start, health; no backup", () => {
    const target = at.push({ "apps/web/version.txt": "two\n" }, "second");
    const { code, status } = at.run();
    expect(code).toBe(0);
    expect(at.head()).toBe(target);
    expect(kinds(at.calls())).toEqual(["systemctl --user stop", "bun install --frozen-lockfile", "bun run seed-templates.ts", "bun run build", "systemctl --user start", "curl"]);
    expect(at.calls()[0]).toBe("systemctl --user stop ngomten-web ngomten-worker");
    expect(at.calls().at(-1)).toContain("http://127.0.0.1:3999/login");
    expect(status).toMatchObject({ state: "done", step: "done", to: target, backup: "", migrations: [], rolledBack: false });
    expect(status.message).toBe(`Aplikasi diperbarui ke ${target.slice(0, 7)}.`);
    expect(readFileSync(join(at.server, "apps/web/build/index.js"), "utf8")).toBe("build of two\n");
    expect(existsSync(join(at.server, "apps/web/build.prev-update"))).toBe(false);
  });

  test("an update with migrations: the database is backed up first, then only the new files run, oldest first", () => {
    at.push({ "packages/database/drizzle/0003_third.sql": "CREATE TABLE c (id int);\n", "packages/database/drizzle/0002_second.sql": "CREATE TABLE b (id int);\n", "packages/database/drizzle/notes.md": "not a migration\n" }, "with migrations");
    const { code, status } = at.run();
    expect(code).toBe(0);
    expect(kinds(at.calls())).toEqual(["mysql", "systemctl --user stop", "mysqldump", "bun install --frozen-lockfile", "bun run db-migrate.ts", "bun run seed-templates.ts", "bun run build", "systemctl --user start", "curl"]);
    expect(status.migrations).toEqual(["0002_second.sql", "0003_third.sql"]);
    expect(status.backup).toMatch(/^backups\/ngomten-before-update-\d{8}-\d{6}\.sql\.gz$/);
    expect(existsSync(join(at.server, status.backup))).toBe(true);
    // The password never reaches a command line or the log.
    expect(at.calls().join("\n")).not.toContain("p@ss");
    expect(readFileSync(join(at.server, ".update/update.log"), "utf8")).not.toMatch(/p@ss|p%40ss/);
  });

  test("a failed build puts the code and the running build back and starts the services again", () => {
    const before = at.head();
    at.push({ "apps/web/version.txt": "BREAK\n" }, "breaks the build");
    const { code, status } = at.run();
    expect(code).toBe(1);
    expect(at.head()).toBe(before);
    expect(readFileSync(join(at.server, "apps/web/build/index.js"), "utf8")).toBe("build of one\n");
    expect(kinds(at.calls()).slice(-3)).toEqual(["bun install --frozen-lockfile", "systemctl --user start", "curl"]);
    expect(status).toMatchObject({ state: "failed", step: "build", rolledBack: true });
    expect(status.message).toBe("Build gagal. Aplikasi berjalan lagi di versi sebelumnya.");
  });

  test("a build stopped for lack of memory says so; the updater leaves the limits to the build itself", () => {
    const before = at.head();
    at.push({ "apps/web/version.txt": "MEMORY\n" }, "too big for this server");
    const { code, status } = at.run({ NODE_OPTIONS: "" });
    expect(code).toBe(1);
    expect(at.head()).toBe(before);
    expect(readFileSync(join(at.server, "apps/web/build/index.js"), "utf8")).toBe("build of one\n");
    expect(status.message).toBe("Build gagal: memori server tidak cukup. Aplikasi berjalan lagi di versi sebelumnya.");
    expect(readFileSync(join(at.root, "build-env"), "utf8")).toBe("heap:\n");
  });

  test("a failed migration stops there, names the backup, and returns to the previous version", () => {
    const before = at.head();
    at.push({ "packages/database/drizzle/0002_ok.sql": "CREATE TABLE b (id int);\n", "packages/database/drizzle/0003_bad.sql": "BROKEN;\n", "apps/web/version.txt": "two\n" }, "bad migration");
    const { code, status } = at.run();
    expect(code).toBe(1);
    expect(at.head()).toBe(before);
    expect(status).toMatchObject({ state: "failed", step: "migrate", rolledBack: true, migrations: ["0002_ok.sql"] });
    expect(status.message).toContain("Migrasi 0003_bad.sql gagal.");
    expect(status.message).toContain(status.backup);
    expect(kinds(at.calls())).not.toContain("bun run build");
    expect(readFileSync(join(at.server, "apps/web/build/index.js"), "utf8")).toBe("build of one\n");
  });

  test("changed files on the server, or commits origin does not have, stop it before any service is touched", () => {
    at.push({ "apps/web/version.txt": "two\n" }, "second");
    writeFileSync(join(at.server, "apps/web/version.txt"), "edited on the server\n");
    let result = at.run();
    expect(result.status).toMatchObject({ state: "failed", step: "check", rolledBack: false });
    expect(result.status.message).toContain("belum di-commit");
    expect(at.calls()).toEqual([]);

    sh(at.server, "git", ["checkout", "-q", "--", "."]);
    writeFileSync(join(at.server, "local.txt"), "x\n");
    sh(at.server, "git", ["add", "local.txt"]);
    sh(at.server, "git", ["commit", "-q", "-m", "only here"]);
    result = at.run();
    expect(result.status.message).toContain("bukan fast-forward");
    expect(at.calls()).toEqual([]);
  });

  test("services that do not answer after the update: the previous version is started and the status says what to check", () => {
    at.push({ "apps/web/version.txt": "two\n" }, "second");
    writeFileSync(join(at.root, "FAIL_SYSTEMCTL_start"), "");
    const { status } = at.run();
    expect(status).toMatchObject({ state: "failed", step: "start", rolledBack: true });
    expect(status.message).toContain("Layanan belum menyala lagi");
  });

  test("the update may replace the script itself while it runs", () => {
    const target = at.push({ "scripts/self-update.sh": "#!/bin/bash\nexit 99\n", "apps/web/version.txt": "two\n" }, "a new updater");
    const { code, status } = at.run();
    expect(code).toBe(0);
    expect(status).toMatchObject({ state: "done", to: target });
  });

  test("CHECK_ONLY stops after the checks", () => {
    at.push({ "apps/web/version.txt": "two\n" }, "second");
    const before = at.head();
    const { status } = at.run({ CHECK_ONLY: "1" });
    expect(status.state).toBe("done");
    expect(at.head()).toBe(before);
    expect(at.calls()).toEqual([]);
  });
});

describe("reading git and the status file", () => {
  test("commits, with tabs in a subject kept", () => {
    expect(parseCommits("41eb31f\t2026-12-02T15:00:00+07:00\tBuilder: fonts\tand more\n\nnot a commit\n")).toEqual([{ hash: "41eb31f", date: "2026-12-02T15:00:00+07:00", subject: "Builder: fonts\tand more" }]);
  });
  test("migration files among added paths, in order", () => {
    expect(migrationFiles("packages/database/drizzle/0048_b.sql\npackages/database/drizzle/meta/x.json\npackages/database/drizzle/0047_a.sql\napps/web/x.sql\n")).toEqual(["0047_a.sql", "0048_b.sql"]);
  });
  test("a run whose process is gone is a failed run; odd files are no run", () => {
    const raw = { state: "running", step: "build", message: "Membangun aplikasi", pid: 4242, from: "a", to: "b", backup: "", migrations: [], rolledBack: false, startedAt: "2026-12-02T08:00:00Z", finishedAt: null };
    expect(readRun(raw, () => true)).toMatchObject({ state: "running", step: "build" });
    expect(readRun(raw, () => false)).toMatchObject({ state: "failed", step: "build" });
    expect(readRun({ ...raw, state: "done", step: "nonsense", migrations: ["a.sql", 3] }, () => false)).toMatchObject({ state: "done", step: "check", migrations: ["a.sql"] });
    expect(readRun(null, () => true)).toBeNull();
    expect(readRun({ state: "exploded" }, () => true)).toBeNull();
  });
  test("why the button is not offered", () => {
    const base = { enabled: true, unavailable: "", incoming: [{ hash: "abc1234", subject: "x", date: "" }], ahead: 0, dirty: false, run: null };
    expect(updateBlocker(base)).toBe("");
    expect(updateBlocker({ ...base, enabled: false })).toContain("belum diaktifkan");
    expect(updateBlocker({ ...base, unavailable: "tidak ada systemd-run" })).toBe("tidak ada systemd-run");
    expect(updateBlocker({ ...base, dirty: true })).toContain("belum di-commit");
    expect(updateBlocker({ ...base, ahead: 2 })).toContain("SSH");
    expect(updateBlocker({ ...base, incoming: [] })).toContain("versi terbaru");
    expect(updateBlocker({ ...base, run: { state: "running" } as any })).toContain("sedang berjalan");
  });
  test("backup and migration are steps only when the update brings migrations", () => {
    expect(shownSteps(false).map(([id]) => id)).toEqual(["check", "stop", "pull", "install", "build", "start"]);
    expect(shownSteps(true).map(([id]) => id)).toContain("migrate");
  });
});
