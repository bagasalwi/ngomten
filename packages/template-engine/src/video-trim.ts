import { shiftTimedLines, type TimedLine } from "@ngomten/shared/src/timed-text";

/**
 * Potong video for every reel (Reels Card has its own range with the card's seconds, reels-card.ts).
 * The kept part is mediaTrimStart to mediaTrimEnd (null = the video's end), in the video's own
 * seconds: the same two config keys everywhere. Read by the editor's preview and by the renderer; pure.
 *
 * Times people set (lyric lines, Waktu kartu, a quote's voice) stay the source video's seconds, so a
 * cut never moves them; `cutConfig` gives the renderer the same config in the reel's own seconds.
 */

/** The shortest kept part of a video (seconds), as in Reels Card. */
export const VIDEO_TRIM_MIN = 0.5;

export interface VideoTrimRange {
  start: number;
  end: number;
  duration: number;
  /** False when the whole video is used: the render command is then the one it always was. */
  trimmed: boolean;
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

/** The longest reel a render makes (seconds). */
export const REEL_MAX_SECONDS = 180;

/** The two config keys of a cut, and the values that mean "the whole video". */
export const MEDIA_CUT_KEYS = ["mediaTrimStart", "mediaTrimEnd"] as const;
export const NO_MEDIA_CUT = { mediaTrimStart: 0, mediaTrimEnd: null as number | null };
/** The cut saved in a config (only the keys it has, only usable values): what a reload or a template switch keeps. */
export function pickMediaCut(config: Record<string, unknown> | null | undefined): { mediaTrimStart?: number; mediaTrimEnd?: number | null } {
  const usable = (key: string, value: unknown) => (typeof value === "number" && Number.isFinite(value)) || (key === "mediaTrimEnd" && value === null);
  return Object.fromEntries(MEDIA_CUT_KEYS.filter((key) => usable(key, config?.[key])).map((key) => [key, config![key]]));
}

/** videoTrimRange for a reel of at most REEL_MAX_SECONDS: a long video may be cut anywhere in it. */
export function reelKeptRange(config: Parameters<typeof videoTrimRange>[0], sourceDuration: number): VideoTrimRange {
  const range = videoTrimRange(config, sourceDuration);
  if (range.duration <= REEL_MAX_SECONDS) return range;
  return { start: range.start, end: round(range.start + REEL_MAX_SECONDS), duration: REEL_MAX_SECONDS, trimmed: range.start > 0 };
}

/**
 * ffmpeg options before the video's `-i` that read only the kept part (seek and length). The length
 * sits on the input, not only on the output, so whatever follows the clip (Compare's Bergantian
 * holds its last frame, then plays B) starts at the cut. Empty for an untrimmed video.
 */
export function videoCutInputArgs(range: VideoTrimRange | null | undefined): string[] {
  return range?.trimmed ? [...videoTrimInputArgs(range), "-t", String(round(range.duration))] : [];
}

/**
 * The config with its times in the reel's own seconds, for a video whose kept part starts later
 * (range.start): lyric lines with their offset, the floating card's window (layerCardStart /
 * layerCardDuration) and the voice a quote follows. The config itself when nothing moves.
 */
export function cutConfig<T extends Record<string, any>>(config: T, range: VideoTrimRange | null | undefined): T {
  const start = range?.trimmed ? range.start : 0;
  if (!start) return config;
  const out: Record<string, any> = { ...config };
  // The offset goes into the lines: they shift once, so a line the cut and the offset move in
  // opposite directions is not clamped to 0 in between.
  if (Array.isArray(config.lyrics?.lines)) {
    out.lyrics = { ...config.lyrics, lines: shiftTimedLines(config.lyrics.lines as TimedLine[], (Number(config.lyricsOffsetSeconds) || 0) - start) };
    out.lyricsOffsetSeconds = 0;
  }
  const from = Math.max(0, Number(config.layerCardStart) || 0), length = Number(config.layerCardDuration);
  if (config.layerCardDuration != null && length > 0) {
    const end = from + length - start;
    // Over before the kept part: a start at the reel's end, which never shows.
    out.layerCardStart = end > 0 ? round(Math.max(0, from - start)) : range!.duration;
    out.layerCardDuration = end > 0 ? round(end - Math.max(0, from - start)) : null;
  } else if (from > 0) out.layerCardStart = round(Math.max(0, from - start));
  if (Array.isArray(config.quoteTiming?.words)) {
    const shift = (value: number) => Math.max(0, value + (Number(config.quoteOffset) || 0) - start);
    const first = shift(config.quoteTiming.start);
    out.quoteTiming = {
      ...config.quoteTiming, start: first, end: Math.max(first + 0.01, shift(config.quoteTiming.end)),
      words: config.quoteTiming.words.map((word: { start: number; end: number }) => ({ ...word, start: shift(word.start), end: shift(word.end) })),
    };
    out.quoteOffset = 0;
  }
  return out as T;
}
