import { forThisMachine, spawnTool, toolPath, type MediaTool } from "@mokusocial/shared/src/platform";

/**
 * Keep diagnostics bounded and wait for exit after killing, before temp files are removed.
 * With `onProgress`, ffmpeg reports its position (`-progress pipe:1`, every 2 s) and the callback gets
 * the seconds of output written so far; stdout is then read for that only, never kept.
 */
type RenderProcessOptions = { timeoutMs?: number; maxStdoutBytes?: number; onProgress?: (seconds: number) => void; niceness?: number; signal?: AbortSignal };

/** The person stopped the render ("Batalkan render"): not a failure, nothing to retry. */
export class RenderCancelledError extends Error {
  constructor() { super("Render dibatalkan."); this.name = "RenderCancelledError"; }
}

/**
 * An ffmpeg encode runs on this machine's GPU encoder when it has one (VIDEO_ENCODER, Mokusocial
 * Desktop); if the GPU encode fails, the same command runs again with x264. The server keeps x264.
 */
export async function runRenderProcess(command: string, args: string[], options: RenderProcessOptions = {}): Promise<string> {
  const local = command === "ffmpeg" ? forThisMachine(args) : args;
  if (local === args) return runProcess(command, args, options);
  try {
    return await runProcess(command, local, options);
  } catch (error) {
    if (error instanceof RenderCancelledError) throw error;
    console.warn(`[render] GPU encode failed, encoding with x264: ${error instanceof Error ? error.message.slice(-300) : error}`);
    return runProcess(command, args, options);
  }
}

function runProcess(command: string, args: string[], options: RenderProcessOptions): Promise<string> {
  const configuredTimeout = Number(process.env.RENDER_PROCESS_TIMEOUT_MS ?? 30 * 60_000);
  const timeoutMs = options.timeoutMs ?? (Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 30 * 60_000);
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(new RenderCancelledError()); return; }
    const onProgress = options.onProgress;
    // "ffmpeg" / "ffprobe" resolve through the platform layer (FFMPEG_PATH, the desktop app's copy, PATH).
    const binary = command === "ffmpeg" || command === "ffprobe" ? toolPath(command as MediaTool) : command;
    const proc = spawnTool(binary, onProgress ? ["-progress", "pipe:1", "-stats_period", "2", ...args] : args, { stdio: ["ignore", "pipe", "pipe"], niceness: options.niceness });
    let progressTail = "";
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
    // Stopped by the person: the process is killed and the caller gets RenderCancelledError.
    const onAbort = () => { failure ??= new RenderCancelledError(); proc.kill("SIGKILL"); };
    options.signal?.addEventListener("abort", onAbort, { once: true });
    proc.stdout!.on("data", chunk => {
      if (onProgress) {
        // key=value lines; out_time_us is the output position in microseconds.
        const lines = (progressTail + chunk.toString()).split("\n");
        progressTail = lines.pop() || "";
        for (const line of lines) {
          const match = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
          if (match) { try { onProgress(Number(match[1]) / 1_000_000); } catch { /* progress is best-effort */ } }
        }
        return;
      }
      stdoutBytes += chunk.length;
      if (stdoutBytes > (options.maxStdoutBytes ?? 1024 * 1024)) stop("exceeded output limit");
      else stdout += chunk.toString();
    });
    proc.stderr!.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-16_000); });
    proc.on("error", error => { clearTimeout(timeout); options.signal?.removeEventListener("abort", onAbort); reject(error); });
    proc.on("close", code => {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", onAbort);
      if (failure) reject(failure);
      else if (code !== 0) reject(new Error(`${command} failed with code ${code}: ${stderr}`));
      else resolve(stdout);
    });
  });
}
