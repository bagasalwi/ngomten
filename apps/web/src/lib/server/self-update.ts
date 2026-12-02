import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { db, schema } from "@mokusocial/database";
import { count, eq } from "drizzle-orm";
import { migrationFiles, parseCommits, readRun, updateBlocker, type UpdateInfo } from "$lib/self-update";

/**
 * Pembaruan aplikasi: the App Admin updates the installation from Pengaturan. The server only
 * reads git and starts `scripts/self-update.sh` in a unit of its own; the script takes no input,
 * so the browser chooses nothing but "now". Off unless the server's .env says SELF_UPDATE=1.
 */
const run = promisify(execFile);
const UPDATE_SCRIPT = "scripts/self-update.sh";

/** The checkout this process runs from (the web runs in the repository root or in apps/web). */
export function repoRoot(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, ".git")) && existsSync(join(dir, UPDATE_SCRIPT))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const git = async (root: string, args: string[], timeout = 15000) => (await run("git", args, { cwd: root, timeout, maxBuffer: 4 * 1024 * 1024 })).stdout.trim();
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const hasSystemdRun = async () => run("systemd-run", ["--version"], { timeout: 5000 }).then(() => true, () => false);

async function readJson(path: string): Promise<unknown> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}
async function tail(path: string, lines: number): Promise<string> {
  try { return (await readFile(path, "utf8")).split("\n").slice(-lines).join("\n").trim(); } catch { return ""; }
}

/** What is installed, what origin has, and how the last update went. `check` asks origin first. */
export async function updateInfo(check = false): Promise<UpdateInfo> {
  const info: UpdateInfo = {
    enabled: process.env.SELF_UPDATE === "1", unavailable: "", branch: "", current: null, checked: false, checkError: "",
    incoming: [], ahead: 0, dirty: false, migrations: [], runningJobs: 0, run: null, log: "",
  };
  const root = repoRoot();
  if (!root) return { ...info, unavailable: "Instalasi ini bukan checkout git, jadi tidak bisa diperbarui dari sini." };
  try {
    info.branch = await git(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
    info.current = parseCommits(await git(root, ["log", "-1", "--format=%h%x09%cI%x09%s"]))[0] ?? null;
  } catch {
    return { ...info, unavailable: "git tidak bisa dijalankan di server." };
  }
  info.run = readRun(await readJson(join(root, ".update/status.json")), alive);
  if (info.run && info.run.state !== "done") info.log = await tail(join(root, ".update/update.log"), 40);
  if (info.branch === "HEAD") return { ...info, unavailable: "Checkout di server tidak berada di sebuah branch." };
  if (info.enabled && !(await hasSystemdRun())) info.unavailable = "systemd-run tidak ada di server ini, jadi pembaruan tidak bisa dijalankan dari halaman.";

  const upstream = `origin/${info.branch}`;
  if (check && info.run?.state !== "running") {
    try {
      await git(root, ["fetch", "--quiet", "origin", info.branch], 45000);
      info.checked = true;
    } catch {
      info.checkError = `Repositori tidak bisa dihubungi dari server, atau branch ${info.branch} belum ada di sana.`;
    }
  }
  try {
    info.incoming = parseCommits(await git(root, ["log", "--format=%h%x09%cI%x09%s", "-n", "50", `HEAD..${upstream}`]));
    info.ahead = Number(await git(root, ["rev-list", "--count", `${upstream}..HEAD`])) || 0;
    info.dirty = Boolean(await git(root, ["status", "--porcelain", "--untracked-files=no"]));
    if (info.incoming.length) info.migrations = migrationFiles(await git(root, ["diff", "--name-only", "--diff-filter=A", "HEAD", upstream, "--", "packages/database/drizzle"]));
  } catch {
    // No upstream of that name yet (never fetched): nothing is known until "Periksa pembaruan".
  }
  const [jobs] = await db.select({ total: count() }).from(schema.jobs).where(eq(schema.jobs.status, "running")).catch(() => [{ total: 0 }]);
  info.runningJobs = jobs?.total ?? 0;
  return info;
}

/** Starts the update in a unit of its own; resolves to an error message, or null once it runs. */
export async function startUpdate(): Promise<string | null> {
  const info = await updateInfo(true);
  if (info.checkError) return info.checkError;
  const blocker = updateBlocker(info);
  if (blocker) return blocker;
  const root = repoRoot()!;
  const unit = `mokusocial-update-${Date.now().toString(36)}`;
  // systemd-run returns once the unit started; the unit outlives the web service the script stops.
  return new Promise((resolve) => {
    const child = spawn("systemd-run", ["--user", "--collect", `--unit=${unit}`, `--working-directory=${root}`, `--setenv=PATH=${process.env.PATH || "/usr/local/bin:/usr/bin:/bin"}`, `--setenv=HOME=${process.env.HOME || ""}`, "/bin/bash", join(root, UPDATE_SCRIPT)], { cwd: root, stdio: "ignore" });
    child.on("error", () => resolve("Pembaruan tidak bisa dimulai di server ini."));
    child.on("exit", (code) => resolve(code === 0 ? null : "Pembaruan tidak bisa dimulai (systemd-run menolak). Periksa layanan user systemd di server."));
  });
}
