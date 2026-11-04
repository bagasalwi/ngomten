/**
 * Mokusocial Render node: encodes the server's videos on this computer (Windows or Linux).
 *
 * It reports to the server every 15 s, claims an encode when idle, downloads the files it does not
 * have yet (a cache by sha256: fonts and a re-rendered source come once), runs ffmpeg with the
 * server's own command in a task folder (every path in it is relative), reports the position and
 * uploads the MP4 in parts. The server takes a task back by itself when this node stops reporting.
 *
 * Config: ~/.config/mokusocial-render/config.json (Windows: %APPDATA%\Mokusocial Render\config.json)
 * { "server": "https://…", "token": "mrn_…" }, or MOKUSOCIAL_SERVER / MOKUSOCIAL_TOKEN.
 * ffmpeg: MOKUSOCIAL_FFMPEG, else mokusocial-ffmpeg (or ffmpeg) next to this program, else PATH.
 * The desktop app talks to it through stdin ("pause", "resume", "reload", "quit") and stdout
 * (one JSON status object per line).
 *
 * GPU (1.1.0): at start it test-encodes with AMD AMF, NVIDIA NVENC and Intel Quick Sync and reports
 * what works; the server's x264 command is then translated to that encoder (shared/video-encoder.ts),
 * and if the GPU encode fails the original x264 command runs. MOKUSOCIAL_GPU=off, or a task with
 * `gpu: false`, keeps x264. A "bench" task (spec version 2) runs several commands on the same files
 * and reports their time, size and SSIM, so encoder settings are measured on the real machine.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { detectGpuEncoders } from "../../../packages/shared/src/platform";
import { ENCODER_LABEL, translateEncodeArgs, type VideoEncoderId } from "../../../packages/shared/src/video-encoder";

export const VERSION = "1.1.0";
const HEARTBEAT_MS = 15_000;
const CLAIM_MS = 3_000;
const PART_BYTES = 16 * 1024 * 1024;
const CACHE_LIMIT_BYTES = 5 * 1024 ** 3;

type State = "unconfigured" | "connecting" | "idle" | "paused" | "rendering" | "offline" | "error";
interface Config { server: string; token: string }
type SpecFile = { name: string; sha256: string; size: number };
interface Spec { version: 1; args: string[]; files: SpecFile[]; output: string; duration: number; gpu?: boolean }
/** Several commands on the same files, measured (no upload): settings are chosen from the results. */
interface BenchSpec { version: 2; kind: "bench"; files: SpecFile[]; duration: number; variants: Array<{ name: string; args: string[]; compareTo?: string }> }
export interface BenchResult { name: string; ok: boolean; seconds: number; bytes: number; ssim?: number; error?: string }

// ------------------------------------------------------------------------------------------------
// Places

const home = os.homedir();
const isWindows = process.platform === "win32";
export const configPath = () => process.env.MOKUSOCIAL_RENDER_CONFIG
  || (isWindows ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Mokusocial Render", "config.json") : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "mokusocial-render", "config.json"));
const cacheDir = () => isWindows ? path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Mokusocial Render", "cache") : path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "mokusocial-render");
const workRoot = () => path.join(os.tmpdir(), "mokusocial-render");

export function readConfig(): Config | null {
  const env = { server: process.env.MOKUSOCIAL_SERVER || "", token: process.env.MOKUSOCIAL_TOKEN || "" };
  if (env.server && env.token) return { server: env.server.replace(/\/+$/, ""), token: env.token };
  try {
    const value = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    if (typeof value?.server === "string" && typeof value?.token === "string" && value.server && value.token) return { server: value.server.replace(/\/+$/, ""), token: value.token };
  } catch { /* not configured yet */ }
  return null;
}

/**
 * The configured ffmpeg, else the one next to this program (the desktop app ships it as
 * mokusocial-ffmpeg: its .deb puts both in /usr/bin, where "ffmpeg" belongs to the system), else PATH.
 */
export function ffmpegPath(): string {
  if (process.env.MOKUSOCIAL_FFMPEG) return process.env.MOKUSOCIAL_FFMPEG;
  const exe = isWindows ? ".exe" : "";
  const beside = ["mokusocial-ffmpeg", "ffmpeg"].map((name) => path.join(path.dirname(process.execPath), name + exe));
  return beside.find((file) => fs.existsSync(file)) || "ffmpeg";
}

/** The graphics card's name, for the Mesin render page ("AMD Radeon RX 6600"); "" when unknown. */
function gpuName(): string {
  try {
    if (isWindows) {
      const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join ' / '"], { encoding: "utf8", timeout: 15_000, windowsHide: true });
      return (result.stdout || "").trim().slice(0, 200);
    }
    if (process.platform === "darwin") {
      const result = spawnSync("system_profiler", ["SPDisplaysDataType"], { encoding: "utf8", timeout: 15_000 });
      return /Chipset Model:\s*(.+)/.exec(result.stdout || "")?.[1]?.trim().slice(0, 200) || "";
    }
    const result = spawnSync("lspci", [], { encoding: "utf8", timeout: 10_000 });
    return (result.stdout || "").split("\n").filter((line) => /VGA|3D controller/.test(line)).map((line) => line.replace(/^.*?: /, "")).join(" / ").slice(0, 200);
  } catch { return ""; }
}

const gpuAllowed = () => !/^(0|off|false|no)$/i.test(process.env.MOKUSOCIAL_GPU || "");

function ffmpegVersion(binary: string): string {
  try {
    const result = spawnSync(binary, ["-hide_banner", "-version"], { encoding: "utf8", timeout: 10_000 });
    return (result.stdout || "").split("\n")[0]?.trim().slice(0, 250) || "";
  } catch { return ""; }
}

// ------------------------------------------------------------------------------------------------
// What the server may ask: files inside the task folder, ffmpeg arguments without paths outside it

const SAFE_NAME = /^(work|in|fonts)\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}$/;
export const safeFileName = (name: string) => SAFE_NAME.test(name) && !name.includes("..");

/** A folder ffmpeg may be pointed at (libass fontsdir): the task folder's own. */
const SAFE_DIR = /^(work|in|fonts)(\/[A-Za-z0-9][A-Za-z0-9._-]{0,160})?$/;

/**
 * The ffmpeg options the server's encode commands use (apps/video-renderer). Anything else is
 * refused, so an option that reads or writes a file or URL by itself (-filter_complex_script,
 * -attach, -progress, -report, presets…) never reaches ffmpeg. A ":stream" suffix is allowed
 * ("-c:v", "-b:a", "-frames:v").
 */
const VALUE_FLAGS = new Set([
  "-i", "-f", "-map", "-t", "-to", "-ss", "-c", "-codec", "-preset", "-tune", "-crf", "-pix_fmt", "-movflags", "-b", "-r",
  "-framerate", "-loop", "-update", "-frames", "-vframes", "-q", "-qscale", "-ar", "-ac", "-profile", "-level", "-g",
  "-maxrate", "-bufsize", "-threads", "-filter_threads", "-filter_complex_threads", "-loglevel", "-v", "-fps_mode",
  "-vsync", "-stream_loop", "-itsoffset", "-aspect", "-s", "-max_muxing_queue_size",
  "-filter_complex", "-lavfi", "-vf", "-af", "-filter",
  // GPU encode and decode (bench commands): device names and numbers only, never a path.
  "-hwaccel", "-hwaccel_output_format", "-hwaccel_device", "-init_hw_device", "-filter_hw_device", "-quality", "-usage", "-rc",
  "-qp_i", "-qp_p", "-qp_b", "-qvbr_quality_level", "-cq", "-global_quality", "-qp", "-bf", "-look_ahead", "-rc-lookahead",
]);
const BOOLEAN_FLAGS = new Set(["-y", "-n", "-shortest", "-an", "-vn", "-sn", "-dn", "-nostdin", "-hide_banner"]);
const FILTER_FLAGS = new Set(["-filter_complex", "-lavfi", "-vf", "-af", "-filter"]);
/** Containers and sources: "-f lavfi" makes the next -i a filter graph (anullsrc, color). */
const FORMATS = new Set(["lavfi", "mp4", "mov", "webm", "matroska", "image2", "null", "ipod"]);
/** Plain option values: codecs, numbers, presets, stream maps ("0:a?", "[out]"), "+faststart". */
const PLAIN_VALUE = /^[A-Za-z0-9_.:+?\[\]=,-]{0,200}$/;

/**
 * The filters the server's graphs use (overlays, scaling, blur backdrop, fades, karaoke ASS,
 * Compare's audio concat…) plus a few harmless relatives. None of them opens a file or URL except
 * ass/subtitles, whose file and fonts folder must be inside the task folder. movie, amovie,
 * sendcmd, zmq, frei0r, ladspa, lv2 and every other filter are refused.
 */
const FILTERS = new Set([
  "overlay", "scale", "crop", "pad", "color", "format", "setsar", "setdar", "setpts", "asetpts", "settb", "fps", "select", "aselect",
  "null", "anull", "copy", "acopy", "nullsrc", "anullsrc", "fade", "afade", "alphamerge", "alphaextract", "tpad", "apad", "boxblur",
  "gblur", "avgblur", "aformat", "aresample", "rotate", "colorchannelmixer", "trim", "atrim", "concat", "split", "asplit", "eq",
  "hflip", "vflip", "transpose", "loop", "aloop", "volume", "amix", "adelay", "premultiply", "unpremultiply", "geq", "hue",
  "drawbox", "ass", "subtitles",
  // GPU filters (bench commands; stage 6 of docs/windows-desktop.md). libplacebo is left out: it can read shader files.
  "hwupload", "hwdownload", "hwmap", "scale_vulkan", "overlay_vulkan", "gblur_vulkan", "avgblur_vulkan", "vpp_amf",
  "scale_opencl", "overlay_opencl", "boxblur_opencl", "avgblur_opencl",
]);
const FILE_FILTERS = new Set(["ass", "subtitles"]);

/** Splits `text` on `separator` outside quotes, brackets and backslash escapes (ffmpeg's graph syntax). */
function splitTopLevel(text: string, separators: string): string[] | null {
  const parts: string[] = [];
  let current = "", quoted = false, bracket = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\" && i + 1 < text.length) { current += char + text[++i]; continue; }
    if (char === "'") quoted = !quoted;
    else if (!quoted && char === "[") bracket++;
    else if (!quoted && char === "]") bracket--;
    if (!quoted && bracket === 0 && separators.includes(char)) { parts.push(current); current = ""; continue; }
    if (bracket < 0) return null;
    current += char;
  }
  if (quoted || bracket !== 0) return null;
  parts.push(current);
  return parts;
}

/** An option value as ffmpeg reads it: quotes removed, backslash escapes resolved. */
const unquote = (value: string) => value.replace(/\\(.)|'/g, (_match, escaped) => escaped ?? "");

/** Every filter in an allowed list; ass/subtitles read only files inside the task folder. */
export function safeFilterGraph(graph: string): boolean {
  if (graph.length > 20_000) return false;
  const chains = splitTopLevel(graph, ";");
  if (!chains) return false;
  for (const chain of chains) {
    const filters = splitTopLevel(chain, ",");
    if (!filters) return false;
    for (const raw of filters) {
      const filter = raw.trim().replace(/^(\s*\[[A-Za-z0-9_:.?-]*\]\s*)+/, "").replace(/(\s*\[[A-Za-z0-9_:.?-]*\]\s*)+$/, "");
      const match = /^([a-z0-9_]+)(@[A-Za-z0-9_]+)?(?:=(.*))?$/s.exec(filter);
      if (!match || !FILTERS.has(match[1])) return false;
      const options = match[3] === undefined ? [] : splitTopLevel(match[3], ":");
      if (!options) return false;
      if (FILE_FILTERS.has(match[1])) {
        for (const [index, option] of options.entries()) {
          const eq = /^([a-z_]+)=(.*)$/s.exec(option);
          const key = eq ? eq[1] : index === 0 ? "filename" : "";
          const value = unquote(eq ? eq[2] : option);
          if ((key === "filename" || key === "f") && !safeFileName(value)) return false;
          if (key === "fontsdir" && !SAFE_DIR.test(value)) return false;
          if (!["filename", "f", "fontsdir", "original_size", "alpha", "shaping", "charenc", "stream_index", "si", "force_style", "wrap_unicode"].includes(key)) return false;
        }
      }
    }
  }
  return true;
}

/**
 * An allowlist, not a blocklist: known options only; inputs and the output are files inside the
 * task folder (work/, in/, fonts/), an input after "-f lavfi" and every filter option is a graph
 * of known filters, and any other value is plain (no path, quote, space or URL). On top of that,
 * no argument may climb ("..") or name an absolute path or a drive.
 */
export function safeArgs(args: unknown): args is string[] {
  if (!Array.isArray(args) || !args.length || args.length > 400) return false;
  if (!args.every((arg) => typeof arg === "string" && arg.length <= 20_000 && !arg.includes("..")
    && !/(^|['"=:,;\[\s])[\/\\]/.test(arg) && !/(^|[^A-Za-z])[A-Za-z]:[\/\\]/.test(arg))) return false;
  let format = "";
  let outputs = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (arg.startsWith("-") && !/^-\d/.test(arg)) {
      const [flag, ...stream] = arg.split(":");
      if (stream.length && !stream.every((part) => /^[a-z0-9?]{1,8}$/.test(part))) return false;
      if (BOOLEAN_FLAGS.has(arg)) continue;
      if (!VALUE_FLAGS.has(flag) || i + 1 >= args.length) return false;
      const value = args[++i] as string;
      if (flag === "-f") { if (!FORMATS.has(value)) return false; format = value; continue; }
      if (flag === "-i") {
        if (format === "lavfi" ? !safeFilterGraph(value) : !safeFileName(value)) return false;
        format = "";
        continue;
      }
      if (FILTER_FLAGS.has(flag)) { if (!safeFilterGraph(value)) return false; continue; }
      if (!PLAIN_VALUE.test(value)) return false;
      continue;
    }
    // A bare argument is an output: written inside work/ only.
    if (!/^work\//.test(arg) || !safeFileName(arg)) return false;
    outputs++;
  }
  return outputs > 0;
}

// ------------------------------------------------------------------------------------------------
// The node

export class RenderNode {
  state: State = "connecting";
  paused = false;
  private config: Config | null = null;
  private ffmpeg = ffmpegPath();
  private ffmpegInfo = "";
  /** GPU encoders that passed a test encode, best first; the first is used. */
  private encoders: VideoEncoderId[] = [];
  private gpu = "";
  private stopped = false;
  private running: ChildProcess | null = null;
  private lastHeartbeat = 0;

  constructor(private readonly emit: (event: Record<string, unknown>) => void = (event) => process.stdout.write(`${JSON.stringify(event)}\n`)) {}

  status(state: State, extra: Record<string, unknown> = {}) {
    this.state = state;
    this.emit({ type: "status", state, paused: this.paused, ...extra });
  }

  private async api(method: string, route: string, body?: unknown, raw?: Uint8Array): Promise<Response> {
    const config = this.config!;
    return fetch(`${config.server}/api/render-nodes/node${route}`, {
      method,
      headers: { Authorization: `Bearer ${config.token}`, ...(raw ? { "Content-Type": "application/octet-stream" } : body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: raw ? raw : body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(raw ? 300_000 : 30_000),
    });
  }

  async heartbeat(): Promise<boolean> {
    try {
      const response = await this.api("POST", "/heartbeat", { platform: `${process.platform}-${process.arch}`, version: VERSION, cores: os.cpus().length, ffmpeg: this.ffmpegInfo, paused: this.paused, gpu: this.gpu, encoders: this.encoders, encoder: this.encoder() });
      this.lastHeartbeat = Date.now();
      if (response.status === 401) { this.status("error", { message: "Token ditolak server. Hubungkan ulang dengan token baru." }); return false; }
      if (!response.ok) { this.status("offline", { message: `Server menjawab ${response.status}.` }); return false; }
      return true;
    } catch (error) {
      this.status("offline", { message: `Server tidak bisa dihubungi: ${error instanceof Error ? error.message : error}` });
      return false;
    }
  }

  /** The main loop: report, claim when idle, render. */
  async run() {
    // Task folders left by a stop in the middle of an encode (the server took those tasks back).
    await fsp.rm(workRoot(), { recursive: true, force: true }).catch(() => undefined);
    while (!this.stopped) {
      this.config = readConfig();
      if (!this.config) { this.status("unconfigured", { message: "Belum terhubung: tempel alamat server dan token." }); await sleep(5000); continue; }
      if (!this.ffmpegInfo) {
        this.ffmpeg = ffmpegPath();
        this.ffmpegInfo = ffmpegVersion(this.ffmpeg);
        if (!this.ffmpegInfo) { this.status("error", { message: `ffmpeg tidak ditemukan (${this.ffmpeg}).` }); await sleep(10_000); continue; }
        this.status("connecting", { message: "Memeriksa GPU…" });
        this.gpu = gpuName();
        this.encoders = gpuAllowed() ? detectGpuEncoders(this.ffmpeg) : [];
        this.emit({ type: "gpu", gpu: this.gpu, encoders: this.encoders, encoder: ENCODER_LABEL[this.encoder()] });
      }
      if (Date.now() - this.lastHeartbeat >= HEARTBEAT_MS || this.state === "connecting" || this.state === "offline") {
        if (!(await this.heartbeat())) { await sleep(this.state === "error" ? 30_000 : 10_000); continue; }
      }
      if (this.paused) { if (this.state !== "paused") this.status("paused"); await sleep(CLAIM_MS); continue; }
      if (this.state !== "idle") this.status("idle", { message: "Menunggu render." });
      try {
        const response = await this.api("POST", "/claim");
        if (response.status === 200) {
          const task = await response.json() as { id: string; spec: Spec | BenchSpec };
          if (task.spec?.version === 2 && (task.spec as BenchSpec).kind === "bench") await this.bench(task.id, task.spec as BenchSpec);
          else await this.render(task.id, task.spec as Spec);
          continue;
        }
        if (response.status === 401) { this.status("error", { message: "Token ditolak server." }); await sleep(30_000); continue; }
      } catch (error) {
        this.status("offline", { message: `Server tidak bisa dihubungi: ${error instanceof Error ? error.message : error}` });
        await sleep(10_000);
        continue;
      }
      await sleep(CLAIM_MS);
    }
  }

  stop() { this.stopped = true; this.running?.kill(); }
  /** The encoder this node uses now: its best GPU encoder, else x264. */
  encoder(): VideoEncoderId { return this.encoders[0] ?? "x264"; }
  pause() { this.paused = true; this.status("paused"); void this.heartbeat(); }
  resume() { this.paused = false; this.status("idle"); void this.heartbeat(); }

  async render(taskId: string, spec: Spec) {
    const dir = path.join(workRoot(), taskId.replace(/[^\w-]/g, ""));
    const started = Date.now();
    try {
      if (spec?.version !== 1 || !safeArgs(spec.args) || !safeFileName(spec.output) || !spec.files.every((file) => safeFileName(file.name) && /^[0-9a-f]{64}$/.test(file.sha256))) {
        throw new Error("Tugas berisi path atau argumen yang tidak diizinkan.");
      }
      this.status("rendering", { task: taskId, progress: 0, message: "Mengunduh bahan…" });
      await this.prepare(taskId, spec.files, dir);
      const downloaded = Date.now();

      // The GPU encoder when there is one (the server may say no); the x264 command if it fails.
      const gpu = spec.gpu === false ? "x264" : this.encoder();
      let encoder: VideoEncoderId = gpu;
      const label = gpu === "x264" ? "Meng-encode…" : `Meng-encode dengan ${ENCODER_LABEL[gpu]}…`;
      this.status("rendering", { task: taskId, progress: 0, message: label });
      try {
        await this.encode(taskId, gpu === "x264" ? spec.args : translateEncodeArgs(spec.args, gpu), spec.duration, dir, label);
      } catch (error) {
        if (gpu === "x264" || /mengambil alih/.test(String(error))) throw error;
        this.emit({ type: "log", message: `Encode ${ENCODER_LABEL[gpu]} gagal, ulang dengan CPU: ${(error instanceof Error ? error.message : String(error)).slice(-300)}` });
        encoder = "x264";
        await this.encode(taskId, spec.args, spec.duration, dir);
      }
      const encoded = Date.now();

      this.status("rendering", { task: taskId, progress: 96, message: "Mengunggah hasil…" });
      const output = path.join(dir, spec.output);
      const size = (await fsp.stat(output)).size;
      const sha256 = await sha256File(output);
      await this.upload(taskId, output, size);
      const seconds = (from: number, to: number) => Math.round((to - from) / 100) / 10;
      const report = { encoder, fallback: encoder !== gpu, download: seconds(started, downloaded), encode: seconds(downloaded, encoded), upload: seconds(encoded, Date.now()) };
      const done = await this.api("POST", `/tasks/${taskId}/complete`, { size, sha256, report });
      if (!done.ok) throw new Error((await done.json().catch(() => ({})) as any).error || `Selesai ditolak (${done.status}).`);
      this.emit({ type: "done", task: taskId, seconds: Math.round((Date.now() - started) / 1000) });
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(-1500);
      this.emit({ type: "failed", task: taskId, message });
      await this.api("POST", `/tasks/${taskId}/fail`, { error: message }).catch(() => undefined);
    } finally {
      this.running = null;
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
      this.status(this.paused ? "paused" : "idle");
    }
  }

  /** A fresh task folder with the task's files in it. */
  private async prepare(taskId: string, files: SpecFile[], dir: string) {
    await fsp.rm(dir, { recursive: true, force: true });
    for (const sub of ["work", "in", "fonts"]) await fsp.mkdir(path.join(dir, sub), { recursive: true });
    for (const file of files) await this.fetchFile(taskId, file, path.join(dir, file.name));
  }

  /**
   * A bench task: every variant runs on the same files (checked like any command), timed; its output
   * size, and its SSIM against an earlier variant (`compareTo`), are reported. Nothing is uploaded.
   */
  async bench(taskId: string, spec: BenchSpec) {
    const dir = path.join(workRoot(), taskId.replace(/[^\w-]/g, ""));
    const results: BenchResult[] = [];
    const outputs = new Map<string, string>();
    try {
      if (!Array.isArray(spec.variants) || !spec.variants.length || spec.variants.length > 24 || !spec.files.every((file) => safeFileName(file.name) && /^[0-9a-f]{64}$/.test(file.sha256))) {
        throw new Error("Tugas uji tidak valid.");
      }
      this.status("rendering", { task: taskId, progress: 0, message: "Uji encode: mengunduh bahan…" });
      await this.prepare(taskId, spec.files, dir);
      for (const [index, variant] of spec.variants.entries()) {
        const name = String(variant.name || `v${index + 1}`).slice(0, 80);
        this.status("rendering", { task: taskId, progress: Math.round(100 * index / spec.variants.length), message: `Uji encode ${index + 1}/${spec.variants.length}: ${name}` });
        const output = Array.isArray(variant.args) ? variant.args[variant.args.length - 1] : "";
        if (!safeArgs(variant.args) || !/^work\//.test(output)) { results.push({ name, ok: false, seconds: 0, bytes: 0, error: "Perintah tidak diizinkan." }); continue; }
        const began = Date.now();
        try {
          await this.encode(taskId, variant.args, spec.duration, dir, `Uji encode ${index + 1}/${spec.variants.length}: ${name}`);
          const file = path.join(dir, output);
          const result: BenchResult = { name, ok: true, seconds: Math.round((Date.now() - began) / 100) / 10, bytes: (await fsp.stat(file)).size };
          const reference = variant.compareTo ? outputs.get(variant.compareTo) : undefined;
          if (reference) result.ssim = await this.ssim(file, reference, dir);
          outputs.set(name, file);
          results.push(result);
        } catch (error) {
          if (/mengambil alih/.test(String(error))) throw error;
          results.push({ name, ok: false, seconds: Math.round((Date.now() - began) / 100) / 10, bytes: 0, error: (error instanceof Error ? error.message : String(error)).slice(-600) });
        }
      }
      const done = await this.api("POST", `/tasks/${taskId}/bench`, { results, gpu: this.gpu, encoders: this.encoders, version: VERSION });
      if (!done.ok) throw new Error(`Hasil uji ditolak (${done.status}).`);
      this.emit({ type: "bench", task: taskId, results });
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(-1500);
      this.emit({ type: "failed", task: taskId, message });
      await this.api("POST", `/tasks/${taskId}/fail`, { error: message }).catch(() => undefined);
    } finally {
      this.running = null;
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
      this.status(this.paused ? "paused" : "idle");
    }
  }

  /** SSIM of `file` against `reference` (1 = identical), from ffmpeg's ssim filter; undefined if it fails. */
  private ssim(file: string, reference: string, dir: string): Promise<number | undefined> {
    return new Promise((resolve) => {
      const child = spawn(this.ffmpeg, ["-hide_banner", "-nostdin", "-i", file, "-i", reference, "-lavfi", "[0:v][1:v]ssim", "-f", "null", "-"], { cwd: dir, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
      let tail = "";
      child.stderr!.on("data", (chunk) => { tail = (tail + chunk.toString()).slice(-4000); });
      child.on("error", () => resolve(undefined));
      child.on("close", () => { const match = /All:([0-9.]+)/.exec(tail); resolve(match ? Number(match[1]) : undefined); });
    });
  }

  /** A task file from the cache, else downloaded (checked against its sha256) into the cache. */
  private async fetchFile(taskId: string, file: Spec["files"][number], target: string) {
    const cached = path.join(cacheDir(), file.sha256);
    if (!(fs.existsSync(cached) && fs.statSync(cached).size === file.size)) {
      await fsp.mkdir(cacheDir(), { recursive: true });
      const response = await fetch(`${this.config!.server}/api/render-nodes/node/tasks/${taskId}/files?name=${encodeURIComponent(file.name)}`, { headers: { Authorization: `Bearer ${this.config!.token}` }, signal: AbortSignal.timeout(600_000) });
      if (!response.ok || !response.body) throw new Error(`Bahan ${file.name} gagal diunduh (${response.status}).`);
      const partial = `${cached}.${process.pid}.part`;
      const hash = createHash("sha256");
      const out = fs.createWriteStream(partial);
      for await (const chunk of response.body as any as AsyncIterable<Uint8Array>) { hash.update(chunk); if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve)); }
      await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
      if (hash.digest("hex") !== file.sha256) { await fsp.rm(partial, { force: true }); throw new Error(`Bahan ${file.name} rusak saat diunduh.`); }
      await fsp.rename(partial, cached);
      void trimCache().catch(() => undefined);
    } else {
      const now = new Date();
      await fsp.utimes(cached, now, now).catch(() => undefined); // recently used: kept longest
    }
    await fsp.copyFile(cached, target);
  }

  private encode(taskId: string, args: string[], duration: number, dir: string, message = "Meng-encode…"): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.ffmpeg, ["-hide_banner", "-nostdin", "-progress", "pipe:1", "-stats_period", "2", ...args], { cwd: dir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      this.running = child;
      let tail = "";
      let lastSent = 0;
      let carry = "";
      let takenBack = false;
      child.stderr!.on("data", (chunk) => { tail = (tail + chunk.toString()).slice(-4000); });
      child.stdout!.on("data", (chunk) => {
        const lines = (carry + chunk.toString()).split("\n");
        carry = lines.pop() || "";
        for (const line of lines) {
          const match = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
          if (!match) continue;
          const seconds = Number(match[1]) / 1_000_000;
          this.status("rendering", { task: taskId, progress: duration > 0 ? Math.min(95, Math.round(100 * seconds / duration)) : 0, message });
          if (Date.now() - lastSent < 2000) continue;
          lastSent = Date.now();
          this.api("POST", `/tasks/${taskId}/progress`, { seconds }).then((response) => {
            // 409: the server took the task back (this node went quiet too long): stop.
            if (response.status === 409 || response.status === 401) { takenBack = true; child.kill(); }
          }).catch(() => undefined);
        }
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (takenBack) reject(new Error("Server mengambil alih tugas ini."));
        else if (code === 0) resolve();
        else reject(new Error(`ffmpeg berhenti dengan kode ${code}: ${tail.trim().split("\n").slice(-6).join(" | ")}`));
      });
    });
  }

  private async upload(taskId: string, file: string, size: number) {
    const handle = await fsp.open(file, "r");
    try {
      for (let offset = 0; offset < size; offset += PART_BYTES) {
        const length = Math.min(PART_BYTES, size - offset);
        const buffer = new Uint8Array(length);
        await handle.read(buffer, 0, length, offset);
        let attempt = 0;
        for (;;) {
          const response = await this.api("PUT", `/tasks/${taskId}/result?offset=${offset}`, undefined, buffer).catch((error) => error as Error);
          if (response instanceof Response && response.ok) break;
          if (response instanceof Response && (response.status === 409 || response.status === 401)) throw new Error((await response.json().catch(() => ({})) as any).error || "Unggahan ditolak.");
          if (++attempt >= 4) throw new Error(`Unggahan bagian gagal: ${response instanceof Response ? response.status : response.message}`);
          await sleep(2000 * attempt);
        }
        this.status("rendering", { task: taskId, progress: 96 + Math.round(3 * (offset + length) / size), message: "Mengunggah hasil…" });
      }
    } finally {
      await handle.close();
    }
  }
}

// ------------------------------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** The cache stays under 5 GB: the least recently used files go first. */
async function trimCache() {
  const dir = cacheDir();
  const entries = await Promise.all((await fsp.readdir(dir)).filter((name) => /^[0-9a-f]{64}$/.test(name)).map(async (name) => ({ name, stat: await fsp.stat(path.join(dir, name)) })));
  let total = entries.reduce((sum, entry) => sum + entry.stat.size, 0);
  for (const entry of entries.sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs)) {
    if (total <= CACHE_LIMIT_BYTES) break;
    await fsp.rm(path.join(dir, entry.name), { force: true });
    total -= entry.stat.size;
  }
}

/** `--connect <server> <token>` writes the config (the desktop app's "Hubungkan…"), then runs. */
function saveConfig(server: string, token: string) {
  const file = configPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ server: server.replace(/\/+$/, ""), token }, null, 2), { mode: 0o600 });
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv[0] === "--version") { console.log(VERSION); process.exit(0); }
  if (argv[0] === "--connect") {
    if (!argv[1] || !argv[2]) { console.error("Pakai: mokusocial-render-node --connect <alamat-server> <token>"); process.exit(2); }
    saveConfig(argv[1], argv[2]);
  }
  const node = new RenderNode();
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    const command = line.trim();
    if (command === "pause") node.pause();
    else if (command === "resume") node.resume();
    else if (command.startsWith("connect ")) { const [, server, token] = command.split(/\s+/); if (server && token) { saveConfig(server, token); node.status("connecting"); } }
    else if (command === "quit") { node.stop(); process.exit(0); }
  });
  process.on("SIGINT", () => { node.stop(); process.exit(0); });
  process.on("SIGTERM", () => { node.stop(); process.exit(0); });
  void node.run();
}
