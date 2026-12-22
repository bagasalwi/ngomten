import { runRenderProcess } from "./process";

export interface ProbedVideo { duration: number; width: number; height: number; hasAudio: boolean }

/** The length of a sound file (seconds), or null when it holds no sound. */
export async function probeAudioFile(file: string): Promise<{ duration: number } | null> {
  try {
    const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_type,duration:format=duration", "-of", "json", file], { timeoutMs: 30_000 }));
    const duration = Number(probe.streams?.[0]?.duration || probe.format?.duration);
    return probe.streams?.[0]?.codec_type === "audio" && Number.isFinite(duration) && duration > 0 ? { duration } : null;
  } catch {
    return null;
  }
}

/** The first video stream of a file (duration, size, sound), or null when the file has none. */
export async function probeVideoFile(file: string): Promise<ProbedVideo | null> {
  try {
    const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,duration:format=duration", "-of", "json", file], { timeoutMs: 30_000 }));
    const streams = (probe.streams || []) as Array<{ codec_type?: string; width?: number; height?: number; duration?: string }>;
    const video = streams.find((stream) => stream.codec_type === "video" && Number(stream.width) > 0 && Number(stream.height) > 0);
    const duration = Number(video?.duration || probe.format?.duration);
    if (!video || !Number.isFinite(duration) || duration <= 0) return null;
    return { duration, width: Number(video.width), height: Number(video.height), hasAudio: streams.some((stream) => stream.codec_type === "audio") };
  } catch {
    return null;
  }
}
