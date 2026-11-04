import { spawn, spawnSync, type ChildProcess, type SpawnOptions } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GPU_ENCODER_ORDER, encoderProbeArgs, isVideoEncoderId, translateEncodeArgs, type VideoEncoderId } from "./video-encoder";

/**
 * The one place that knows which OS the app runs on (docs/windows-desktop.md): where its data
 * lives, where the media tools are, how to lower a process's priority and how to stop a process
 * with its children. Linux (the server) behaves as before; Windows (Mokusocial Desktop) runs
 * the same code without `nice`, process groups, or POSIX paths.
 *
 * Server-only: import it as "@mokusocial/shared/src/platform" (not from the barrel, which the
 * browser bundle also reads).
 */
export const isWindows = process.platform === "win32";

/** "ffmpeg" → "ffmpeg.exe" on Windows. */
export const exeName = (name: string) => (isWindows && !/\.exe$/i.test(name) ? `${name}.exe` : name);

/**
 * The app's own data folder: MOKUSOCIAL_DATA_DIR, else %LOCALAPPDATA%\Mokusocial on Windows,
 * else ~/.local/share/mokusocial (where the server keeps whisper.cpp, models and yt-dlp).
 */
export function appDataDir(env: Record<string, string | undefined> = process.env): string {
  if (env.MOKUSOCIAL_DATA_DIR) return env.MOKUSOCIAL_DATA_DIR;
  if (isWindows) return path.join(env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Mokusocial");
  return path.join(os.homedir(), ".local", "share", "mokusocial");
}

export type MediaTool = "ffmpeg" | "ffprobe" | "yt-dlp";

const TOOL_ENV: Record<MediaTool, string> = { ffmpeg: "FFMPEG_PATH", ffprobe: "FFPROBE_PATH", "yt-dlp": "YT_DLP_PATH" };
/** Where the desktop launcher unpacks each tool inside appDataDir()/tools. */
const BUNDLED: Record<MediaTool, string[]> = {
  ffmpeg: ["ffmpeg", "bin", "ffmpeg"],
  ffprobe: ["ffmpeg", "bin", "ffprobe"],
  "yt-dlp": ["yt-dlp"],
};

/**
 * The binary to run for a media tool: its env override (FFMPEG_PATH, FFPROBE_PATH, YT_DLP_PATH),
 * else the copy the desktop app downloaded (appDataDir()/tools/…), else the bare name on PATH.
 * The server sets none of these for ffmpeg, so it keeps using /usr/bin/ffmpeg from PATH.
 */
export function toolPath(tool: MediaTool, env: Record<string, string | undefined> = process.env): string {
  const configured = env[TOOL_ENV[tool]];
  if (configured) return configured;
  const bundled = exeName(path.join(appDataDir(env), "tools", ...BUNDLED[tool]));
  if (fs.existsSync(bundled)) return bundled;
  return tool;
}

/**
 * Lower a started process's priority like the old `nice -n <value>` prefix: relative to this
 * process (the server's worker already runs at Nice=10, so its ffmpeg goes to 19 as before). On
 * Windows the result maps to a priority class (10 → below normal, 19 → idle). Best-effort: a
 * process that already exited or a platform that refuses is left alone.
 */
export function lowerPriority(child: ChildProcess, niceness: number | undefined): void {
  if (!niceness || !child.pid) return;
  try {
    const own = os.getPriority();
    os.setPriority(child.pid, Math.max(-20, Math.min(19, own + niceness)));
  } catch { /* best effort */ }
}

/**
 * spawn() for media tools: no console window on Windows, its own process group on Linux when
 * `group` is set (so killTree reaches yt-dlp's ffmpeg child), and the priority lowered.
 */
export function spawnTool(command: string, args: string[], options: SpawnOptions & { niceness?: number; group?: boolean } = {}): ChildProcess {
  const { niceness, group, ...rest } = options;
  const child = spawn(command, args, { ...rest, windowsHide: true, detached: Boolean(group) && !isWindows });
  lowerPriority(child, niceness);
  return child;
}

/** Stop a process and its children: taskkill /T on Windows, the process group (else the process) on Linux. */
export function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  if (isWindows) {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => child.kill("SIGKILL"));
    } catch { child.kill("SIGKILL"); }
    return;
  }
  try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
}

/** Remove a temp folder; on Windows retry while a just-stopped ffmpeg or browser still holds a file. */
export function removeDir(dir: string): Promise<void> {
  return fsp.rm(dir, { recursive: true, force: true, ...(isWindows ? { maxRetries: 10, retryDelay: 200 } : {}) });
}

/** The signals that mean "stop now, gracefully": Windows has no SIGTERM, Ctrl+Break is SIGBREAK. */
export const STOP_SIGNALS: NodeJS.Signals[] = isWindows ? ["SIGINT", "SIGBREAK"] : ["SIGTERM", "SIGINT"];


/** The GPU encoders this ffmpeg can actually use here (a test encode each), best first. */
export function detectGpuEncoders(ffmpeg = toolPath("ffmpeg")): VideoEncoderId[] {
  const found: VideoEncoderId[] = [];
  for (const id of GPU_ENCODER_ORDER) {
    try {
      const result = spawnSync(ffmpeg, encoderProbeArgs(id), { timeout: 20_000, windowsHide: true, stdio: "ignore" });
      if (result.status === 0) found.push(id);
    } catch { /* not this one */ }
  }
  return found;
}

let localEncoder: VideoEncoderId | undefined;
/**
 * The encoder this machine's renders use: VIDEO_ENCODER ("x264" by default, which is the server;
 * "auto" detects once — Mokusocial Desktop sets it — or a fixed "amf" / "nvenc" / "qsv").
 */
export function localVideoEncoder(env: Record<string, string | undefined> = process.env): VideoEncoderId {
  const wanted = (env.VIDEO_ENCODER || "x264").trim().toLowerCase();
  if (isVideoEncoderId(wanted)) return wanted;
  if (wanted !== "auto") return "x264";
  localEncoder ??= detectGpuEncoders()[0] ?? "x264";
  return localEncoder;
}

/** An ffmpeg command for this machine: its libx264 encode moved to the local GPU encoder, if any. */
export const forThisMachine = (args: string[]): string[] => translateEncodeArgs(args, localVideoEncoder());
