/**
 * GPU video encoding (docs/windows-desktop.md, stage 2). Every encode command in the app is built
 * for libx264 (`-c:v libx264 -preset P -crf C`); on a machine with a GPU encoder the same command is
 * translated here, just before ffmpeg runs: on the render node (a PC with AMD/NVIDIA/Intel) and on
 * Mokusocial Desktop. The server has no GPU and keeps x264 (VIDEO_ENCODER unset).
 *
 * Pure (no node imports): the render node, the worker and tests share it.
 */
export type VideoEncoderId = "x264" | "amf" | "nvenc" | "qsv";

export const GPU_ENCODERS: Record<Exclude<VideoEncoderId, "x264">, string> = { amf: "h264_amf", nvenc: "h264_nvenc", qsv: "h264_qsv" };
/** Tried in this order when detecting (one machine rarely has two). */
export const GPU_ENCODER_ORDER: Array<Exclude<VideoEncoderId, "x264">> = ["amf", "nvenc", "qsv"];

export const ENCODER_LABEL: Record<VideoEncoderId, string> = { x264: "CPU (x264)", amf: "AMD (AMF)", nvenc: "NVIDIA (NVENC)", qsv: "Intel (Quick Sync)" };

export function isVideoEncoderId(value: unknown): value is VideoEncoderId {
  return value === "x264" || value === "amf" || value === "nvenc" || value === "qsv";
}

/** A one-second test encode for `id`: exit code 0 means the GPU and its driver can encode. */
export function encoderProbeArgs(id: Exclude<VideoEncoderId, "x264">): string[] {
  return ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=1080x1920:r=30:d=1",
    "-c:v", GPU_ENCODERS[id], "-pix_fmt", "yuv420p", "-f", "null", "-"];
}

export interface EncodeTuning {
  /** Constant-QP offset from the x264 CRF (GPU encoders spend more bits at the same number). */
  qpOffset?: number;
  /** Decode the inputs on the GPU too (`-hwaccel`); "" leaves decoding on the CPU. */
  hwaccel?: string;
}

/** Defaults per encoder, measured on the PC (see docs/windows-desktop.md); changed only from tests/bench. */
export const DEFAULT_TUNING: Record<VideoEncoderId, EncodeTuning> = {
  x264: {},
  amf: { qpOffset: 2, hwaccel: "" },
  nvenc: { qpOffset: 3, hwaccel: "" },
  qsv: { qpOffset: 2, hwaccel: "" },
};

/** x264 speed preset → the encoder's own quality/speed setting. */
function gpuPreset(id: Exclude<VideoEncoderId, "x264">, preset: string): string[] {
  const careful = preset === "medium" || preset === "slow" || preset === "slower" || preset === "veryslow";
  if (id === "amf") return ["-quality", careful ? "quality" : "balanced"];
  if (id === "nvenc") return ["-preset", careful ? "p6" : "p4", "-tune", "hq"];
  return ["-preset", careful ? "slower" : "medium"];
}

/** The rate control that matches a CRF: constant quality, no bitrate target. */
function gpuRate(id: Exclude<VideoEncoderId, "x264">, crf: number, offset: number): string[] {
  const q = String(Math.max(0, Math.min(51, Math.round(crf + offset))));
  if (id === "amf") return ["-rc", "cqp", "-qp_i", q, "-qp_p", q, "-qp_b", q];
  if (id === "nvenc") return ["-rc", "vbr", "-cq", q, "-b:v", "0"];
  return ["-global_quality", q];
}

/**
 * The command with its libx264 encode replaced by `id` (x264, or a command that does not encode
 * with libx264 — covers, PNGs, audio — comes back unchanged). Keeps every other option, the
 * filters, the maps and the output; `-tune` and `-x264-params` belong to x264 and go.
 */
export function translateEncodeArgs(args: string[], id: VideoEncoderId, tuning: EncodeTuning = DEFAULT_TUNING[id]): string[] {
  if (id === "x264") return args;
  const codecAt = args.findIndex((arg, index) => (arg === "-c:v" || arg === "-vcodec" || arg === "-codec:v") && args[index + 1] === "libx264");
  if (codecAt < 0) return args;
  let preset = "veryfast";
  let crf = 23;
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (i === codecAt) { out.push("-c:v", GPU_ENCODERS[id]); i++; continue; }
    if (arg === "-preset" || arg === "-preset:v") { preset = args[++i] ?? preset; continue; }
    if (arg === "-crf" || arg === "-crf:v") { crf = Number(args[++i]) || crf; continue; }
    if (arg === "-tune" || arg === "-tune:v" || arg === "-x264-params" || arg === "-x264opts") { i++; continue; }
    out.push(arg);
  }
  // Encoder options go right after the codec, before the output file.
  const at = out.indexOf(GPU_ENCODERS[id]) + 1;
  out.splice(at, 0, ...gpuPreset(id, preset), ...gpuRate(id, crf, tuning.qpOffset ?? 2));
  if (tuning.hwaccel) {
    // Video inputs only (not images, PNG overlays or lavfi sources): "-hwaccel X" before each "-i".
    const withDecode: string[] = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i] === "-i" && /\.(mp4|mov|mkv|webm|m4v|ts)$/i.test(out[i + 1] ?? "")) withDecode.push("-hwaccel", tuning.hwaccel);
      withDecode.push(out[i]);
    }
    return withDecode;
  }
  return out;
}
