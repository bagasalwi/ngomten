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

/** The first video stream of a file (duration, size as shown, sound), or null when the file has none. */
export async function probeVideoFile(file: string): Promise<ProbedVideo | null> {
  try {
    const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,duration:stream_tags=rotate:stream_side_data=rotation:format=duration", "-of", "json", file], { timeoutMs: 30_000 }));
    const streams = (probe.streams || []) as Array<{ codec_type?: string; width?: number; height?: number; duration?: string; tags?: { rotate?: string }; side_data_list?: Array<{ rotation?: number }> }>;
    const video = streams.find((stream) => stream.codec_type === "video" && Number(stream.width) > 0 && Number(stream.height) > 0);
    const duration = Number(video?.duration || probe.format?.duration);
    if (!video || !Number.isFinite(duration) || duration <= 0) return null;
    // A phone stores a portrait video sideways with a rotation; ffmpeg and browsers turn it upright.
    const turned = Math.abs(Number(video.tags?.rotate || video.side_data_list?.find((item) => item.rotation !== undefined)?.rotation || 0)) % 180 === 90;
    const [width, height] = turned ? [Number(video.height), Number(video.width)] : [Number(video.width), Number(video.height)];
    return { duration, width, height, hasAudio: streams.some((stream) => stream.codec_type === "audio") };
  } catch {
    return null;
  }
}

/**
 * A photo's size as stored (Gabung video & foto), or null when the file holds no picture. The
 * browser already turns photos upright when they are uploaded, so no rotation is read here.
 */
export async function probeImageFile(file: string): Promise<{ width: number; height: number } | null> {
  try {
    // The first frame, with its rotation: a phone photo stored sideways with an EXIF orientation is
    // turned upright by ffmpeg when it is read, so its size is the turned one (as a browser shows it).
    const probe = JSON.parse(await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-read_intervals", "%+#1", "-show_entries", "frame=width,height:frame_side_data=rotation", "-of", "json", file], { timeoutMs: 30_000 }));
    const frame = probe.frames?.[0];
    const width = Number(frame?.width), height = Number(frame?.height);
    const rotation = Number((frame?.side_data_list || []).find((item: any) => item?.rotation !== undefined)?.rotation) || 0;
    const turned = Math.abs(rotation) % 180 === 90;
    return width > 0 && height > 0 ? (turned ? { width: height, height: width } : { width, height }) : null;
  } catch {
    return null;
  }
}
