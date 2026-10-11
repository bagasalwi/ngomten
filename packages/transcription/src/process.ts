import { spawn } from "node:child_process";

export interface BoundedProcessOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Run under `nice -n <value>` so renders and the web app keep priority. */
  niceness?: number;
}

/** RENDER_PROCESS_TIMEOUT_MS (default 30 minutes), the same budget renders use. */
export function processTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  const configured = Number(env.RENDER_PROCESS_TIMEOUT_MS ?? 30 * 60_000);
  return Number.isFinite(configured) && configured > 0 ? configured : 30 * 60_000;
}

/**
 * Spawn a CPU-heavy tool with a timeout, abort support and bounded diagnostics.
 * Resolves with stdout (capped at 1 MB); rejects with the stderr tail on failure.
 */
export function runBoundedProcess(command: string, args: string[], options: BoundedProcessOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? processTimeoutMs();
  const [bin, argv] = options.niceness ? ["nice", ["-n", String(options.niceness), command, ...args]] : [command, args];
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) return reject(new Error(`${command} dibatalkan`));
    const proc = spawn(bin, argv, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let failure: Error | undefined;
    const stop = (reason: string) => {
      failure ??= new Error(`${command} ${reason}`);
      proc.kill("SIGKILL");
    };
    const timeout = setTimeout(() => stop(`melewati batas waktu ${Math.round(timeoutMs / 1000)} detik`), timeoutMs);
    timeout.unref?.();
    const onAbort = () => stop("dibatalkan");
    options.signal?.addEventListener("abort", onAbort, { once: true });
    proc.stdout.on("data", chunk => {
      if (stdout.length < 1024 * 1024) stdout += chunk.toString();
    });
    proc.stderr.on("data", chunk => {
      stderr = (stderr + chunk.toString()).slice(-8_000);
    });
    const cleanup = () => {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", onAbort);
    };
    proc.on("error", error => {
      cleanup();
      reject(error);
    });
    proc.on("close", code => {
      cleanup();
      if (failure) reject(failure);
      else if (code !== 0) reject(new Error(`${command} gagal (kode ${code}): ${stderr.trim().split("\n").slice(-4).join(" ")}`));
      else resolve(stdout);
    });
  });
}
