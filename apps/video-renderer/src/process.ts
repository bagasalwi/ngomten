import { spawn } from "node:child_process";

/** Keep diagnostics bounded and wait for exit after killing, before temp files are removed. */
export function runRenderProcess(command: string, args: string[], options: { timeoutMs?: number; maxStdoutBytes?: number } = {}): Promise<string> {
  const configuredTimeout = Number(process.env.RENDER_PROCESS_TIMEOUT_MS ?? 30 * 60_000);
  const timeoutMs = options.timeoutMs ?? (Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 30 * 60_000);
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stdoutBytes = 0;
    let stderr = "";
    let failure: Error | undefined;
    const stop = (reason: string) => {
      failure ??= new Error(`${command} ${reason}`);
      proc.kill("SIGKILL");
    };
    const timeout = setTimeout(() => stop("timed out"), timeoutMs);
    timeout.unref?.();
    proc.stdout.on("data", chunk => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > (options.maxStdoutBytes ?? 1024 * 1024)) stop("exceeded output limit");
      else stdout += chunk.toString();
    });
    proc.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-16_000); });
    proc.on("error", error => { clearTimeout(timeout); reject(error); });
    proc.on("close", code => {
      clearTimeout(timeout);
      if (failure) reject(failure);
      else if (code !== 0) reject(new Error(`${command} failed with code ${code}: ${stderr}`));
      else resolve(stdout);
    });
  });
}
