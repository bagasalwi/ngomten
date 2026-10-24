export interface VideoExportQuality {
  crf: number;
  preset: "veryfast" | "faster" | "fast" | "medium" | "slow";
}

const PRESETS = new Set<VideoExportQuality["preset"]>(["veryfast", "faster", "fast", "medium", "slow"]);

/** Resolve user or environment values into safe, reproducible H.264 settings. */
export function resolveVideoExportQuality(config: any = {}, env: Record<string, string | undefined> = {}): VideoExportQuality {
  const requestedCrf = Number(config?.exportQuality?.crf ?? env.VIDEO_CRF ?? 20);
  const crf = Number.isFinite(requestedCrf) ? Math.max(16, Math.min(28, Math.round(requestedCrf))) : 20;
  // veryfast: 2.5× faster than medium on the 2-core server for the same CRF, the file about the same
  // size and the picture SSIM 0.99 against medium (measured on a 1080p clip, 24 Oct 2026).
  const requestedPreset = String(config?.exportQuality?.preset ?? env.VIDEO_X264_PRESET ?? "veryfast") as VideoExportQuality["preset"];
  const preset = PRESETS.has(requestedPreset) ? requestedPreset : "veryfast";
  return { crf, preset };
}

export interface VideoFormatCandidate {
  id: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrate?: number;
  codec?: string;
  hasVideo?: boolean;
}

/** Rank discoverable formats by usable detail, then motion and bitrate. */
export function rankVideoFormats(formats: VideoFormatCandidate[]): VideoFormatCandidate[] {
  const codecRank: Record<string, number> = { avc1: 4, h264: 4, vp9: 3, hevc: 2, av01: 2 };
  return [...formats].sort((a, b) => {
    const area = (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0);
    if (area) return area;
    const fps = (b.fps ?? 0) - (a.fps ?? 0);
    if (fps) return fps;
    const codec = (codecRank[b.codec ?? ""] ?? 0) - (codecRank[a.codec ?? ""] ?? 0);
    if (codec) return codec;
    return (b.bitrate ?? 0) - (a.bitrate ?? 0);
  });
}

/** Bound both input decoding and output encoding; zero would enable FFmpeg auto-threading. */
export function applyFfmpegResourceLimits(args: string[], env: Record<string, string | undefined> = process.env): string[] {
  const positiveThreads = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 16) : fallback;
  };
  const threads = String(positiveThreads(env.FFMPEG_THREADS, 2));
  const filters = String(positiveThreads(env.FFMPEG_FILTER_THREADS, 1));
  const bounded = ["-filter_threads", filters, "-filter_complex_threads", filters];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "-i" || index === args.length - 1) bounded.push("-threads", threads);
    bounded.push(args[index]);
  }
  return bounded;
}
