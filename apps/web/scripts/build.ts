/**
 * `bun run build`: the web build, in two processes and in a box.
 *
 * - Two processes: `vite build` ends and gives its memory back before the server is bundled
 *   (scripts/release-adapter.mjs).
 * - A box: on Linux with systemd each one runs in a scope that may use only part of the free memory
 *   and swap, at low priority, for a limited time. A build that needs more is stopped; the web app,
 *   the database and everything else on the machine keep running. Elsewhere it runs as it is.
 *
 * Settings: NGOMTEN_BUILD_DIR (default "build"), NGOMTEN_BUILD_HEAP (MB of JavaScript heap).
 */
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..");
/** Free memory (MB) the build leaves to everything else. */
const KEEP_FREE_MB = 350;
const SMALLEST_BOX_MB = 1024;
/** The part of the free swap the build may fill. */
const SWAP_SHARE = 0.7;
const HEAP_MB = 2048;
/** A normal build takes about two minutes; one that swaps without end is stopped here. */
const LONGEST_SECONDS = 15 * 60;

export interface BuildLimits { memoryMb: number; swapMb: number }

/** What a build may use on this machine, from /proc/meminfo; null when it cannot be read. */
export function buildLimits(meminfo: string): BuildLimits | null {
  const mb = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(meminfo)?.[1]) / 1024;
  const available = mb("MemAvailable"), swapFree = mb("SwapFree");
  if (!Number.isFinite(available)) return null;
  return { memoryMb: Math.max(SMALLEST_BOX_MB, Math.floor(available - KEEP_FREE_MB)), swapMb: Math.floor((swapFree || 0) * SWAP_SHARE) };
}

/** `command` in a systemd scope with those limits. `manager` is ["--user"], or [] for root. */
export function limitedCommand(command: string[], limits: BuildLimits, manager: string[]): string[] {
  return ["systemd-run", ...manager, "--scope", "--quiet", "--collect", "--nice=10",
    "-p", `MemoryMax=${limits.memoryMb}M`, "-p", `MemorySwapMax=${limits.swapMb}M`, "-p", "CPUWeight=20", "-p", `RuntimeMaxSec=${LONGEST_SECONDS}`, "--", ...command];
}

/** NODE_OPTIONS with this build's heap in place of any other heap size (a larger one only means more memory held). */
export function nodeOptions(current: string | undefined, heapMb: number): string {
  return [...(current || "").split(/\s+/).filter((option) => option && !option.startsWith("--max-old-space-size")), `--max-old-space-size=${heapMb}`].join(" ");
}

/** How this machine can make a scope: as the user, as root, or not at all (null). */
function scopeManager(): string[] | null {
  if (process.platform !== "linux" || !Bun.which("systemd-run")) return null;
  for (const manager of [["--user"], ...(process.getuid?.() === 0 ? [[]] : [])]) {
    const probe = Bun.spawnSync(limitedCommand(["true"], { memoryMb: 64, swapMb: 0 }, manager), { stdout: "ignore", stderr: "ignore", timeout: 5000 });
    if (probe.exitCode === 0) return manager;
  }
  return null;
}

function meminfo(): string {
  try { return readFileSync("/proc/meminfo", "utf8"); } catch { return ""; }
}

async function run(title: string, command: string[], env: Record<string, string>, manager: string[] | null) {
  const limits = manager && buildLimits(meminfo());
  console.log(`\n[build] ${title}${limits ? ` (paling banyak ${limits.memoryMb} MB memori + ${limits.swapMb} MB swap)` : ""}`);
  const child = Bun.spawn(limits ? limitedCommand(command, limits, manager!) : command, { cwd: WEB, env: { ...process.env, ...env }, stdio: ["inherit", "inherit", "inherit"] });
  const code = await child.exited;
  if (code === 0) return;
  // 137: killed at the memory limit. 134: JavaScript heap out of memory. 143: the time limit.
  const why = code === 137 || code === 134 ? "memori tidak cukup. Tutup program lain di server atau tambah swap, lalu coba lagi"
    : code === 143 && limits ? `lebih dari ${LONGEST_SECONDS / 60} menit, dihentikan` : `kode ${code}`;
  console.error(`\n[build] Gagal di "${title}": ${why}.`);
  process.exit(code || 1);
}

if (import.meta.main) {
  const manager = scopeManager();
  const node = Bun.which("node") ?? process.execPath;
  const heap = Number(process.env.NGOMTEN_BUILD_HEAP) || HEAP_MB;
  const env = { NODE_OPTIONS: nodeOptions(process.env.NODE_OPTIONS, heap) };
  rmSync(join(WEB, ".svelte-kit/release"), { recursive: true, force: true });
  await run("Membangun aplikasi", [process.execPath, "run", "vite", "build", ...process.argv.slice(2)], { ...env, NGOMTEN_BUILD_STEP: "collect" }, manager);
  await run("Membungkus server", [node, "scripts/release-adapter.mjs"], env, manager);
}
