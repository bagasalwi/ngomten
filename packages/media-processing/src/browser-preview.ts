/**
 * Browser preview copies for source videos.
 *
 * TikTok and some phones deliver HEVC (H.265), which most browsers cannot decode: the editor then
 * plays the audio over a black frame. The worker keeps the original for renders (ffmpeg reads it
 * fine) and adds an H.264 copy that the editor's <video> elements use instead.
 */
import { applyFfmpegResourceLimits } from "./quality";

/** Video codecs every current browser decodes without hardware support. */
export const BROWSER_PLAYABLE_VIDEO_CODECS = new Set(["h264"]);

/** Longest side of the preview copy; the editor never shows the video larger than this. */
export const BROWSER_PREVIEW_MAX_SIDE = 960;

export type BrowserPreviewState =
  | { status: "native"; codec: string }
  | { status: "ready"; codec: string; storageKey: string }
  | { status: "failed"; codec?: string; error: string; at: string };

export function needsBrowserPreview(codec: string | undefined | null): boolean {
  return !BROWSER_PLAYABLE_VIDEO_CODECS.has(String(codec || "").toLowerCase());
}

/** `content/<id>/source/clip.mp4` → `content/<id>/preview/clip.mp4`. */
export function browserPreviewKey(sourceKey: string): string {
  const name = sourceKey.split("/").pop() || "source.mp4";
  const base = name.replace(/\.[^.]+$/, "");
  const dir = sourceKey.slice(0, sourceKey.length - name.length).replace(/source\/$/, "");
  return `${dir}preview/${base}.mp4`;
}

/** ffmpeg arguments for the H.264 copy: long side capped, even dimensions, audio kept as AAC. */
export function browserPreviewArgs(input: string, output: string, env: Record<string, string | undefined> = process.env): string[] {
  const max = BROWSER_PREVIEW_MAX_SIDE;
  const scale = `scale='if(gte(iw,ih),min(${max},iw),-2)':'if(gte(iw,ih),-2,min(${max},ih))'`;
  return applyFfmpegResourceLimits([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `${scale},format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "27",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    output,
  ], env);
}

