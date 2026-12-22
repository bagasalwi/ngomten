/**
 * Potong video for every reel (Reels Card has its own range with the card's seconds, reels-card.ts).
 * The kept part is mediaTrimStart to mediaTrimEnd (null = the video's end), in the video's own
 * seconds: the same two config keys everywhere. Several pieces of one video, and where a second of
 * the video lands in the reel, are media-pieces.ts. Read by the editor's preview and by the renderer; pure.
 */

/** The shortest kept part of a video (seconds), as in Reels Card. */
export const VIDEO_TRIM_MIN = 0.5;

export interface VideoTrimRange {
  start: number;
  end: number;
  duration: number;
  /** False when the whole video is used: the render command is then the one it always was. */
  trimmed: boolean;
  /** Belah klip: the parts in play order, when there is more than one (media-pieces.ts). */
  pieces?: Array<{ start: number; end: number }>;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The part of the source video a reel uses. `sourceDuration` 0 (not known yet) cuts nothing. */
export function videoTrimRange(config: { mediaTrimStart?: unknown; mediaTrimEnd?: unknown } | null | undefined, sourceDuration: number): VideoTrimRange {
  const total = Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 0;
  if (!total) return { start: 0, end: 0, duration: 0, trimmed: false };
  const wantedStart = typeof config?.mediaTrimStart === "number" && Number.isFinite(config.mediaTrimStart) ? config.mediaTrimStart : 0;
  const wantedEnd = typeof config?.mediaTrimEnd === "number" && Number.isFinite(config.mediaTrimEnd) ? config.mediaTrimEnd : total;
  const start = round(Math.max(0, Math.min(wantedStart, Math.max(0, total - VIDEO_TRIM_MIN))));
  const end = round(Math.min(total, Math.max(start + VIDEO_TRIM_MIN, wantedEnd)));
  // "Trimmed" is judged before rounding: a 89.443265 s video used whole is not a cut.
  return { start, end, duration: round(end - start), trimmed: start > 0 || wantedEnd < total - 0.0005 };
}

/** ffmpeg options before the video's `-i`: seek to the kept part's start. Empty when it starts at 0. */
export function videoTrimInputArgs(range: VideoTrimRange): string[] {
  return range.trimmed && range.start > 0 ? ["-ss", String(round(range.start))] : [];
}

/** ffmpeg output options: the kept part's length. Empty for an untrimmed video. */
export function videoTrimOutputArgs(range: VideoTrimRange): string[] {
  return range.trimmed ? ["-t", String(round(range.duration))] : [];
}
