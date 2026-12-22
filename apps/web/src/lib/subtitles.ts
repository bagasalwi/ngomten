import { SUBTITLE_STYLE_DEFAULTS, type TimedTextStyle } from "@ngomten/template-engine";
import { joinWords, type TimedLine } from "@ngomten/shared/src/timed-text";

/** `subtitles` block of a video output config (see apps/video-renderer/src/subtitles.ts). */
export interface SubtitleBlock {
  enabled: boolean;
  style: Partial<TimedTextStyle>;
  lines?: TimedLine[];
  offsetSeconds: number;
  karaoke?: boolean;
}

export function subtitleBlock(value: any): SubtitleBlock {
  return {
    enabled: Boolean(value?.enabled),
    style: value?.style && typeof value.style === "object" ? value.style : {},
    lines: Array.isArray(value?.lines) ? value.lines : undefined,
    offsetSeconds: Number.isFinite(value?.offsetSeconds) ? value.offsetSeconds : 0,
    karaoke: Boolean(value?.karaoke),
  };
}

export function subtitleStyle(block: Pick<SubtitleBlock, "style">): TimedTextStyle {
  return { ...SUBTITLE_STYLE_DEFAULTS, ...(block.style || {}) };
}

/** Line shown at `time` (seconds on the source video), after applying the block offset. */
export function activeSubtitleLine(lines: TimedLine[], time: number, offsetSeconds = 0): TimedLine | null {
  const t = time - offsetSeconds;
  return lines.find(line => t >= line.start && t < line.end) ?? null;
}

/** Edit a line's text; word timings no longer match edited text, so they are dropped. */
export function editLineText(line: TimedLine, text: string): TimedLine {
  if (line.words?.length && joinWords(line.words) === text) return { ...line, text };
  const { words: _dropped, ...rest } = line;
  return { ...rest, text };
}

/**
 * A new subtitle row at the playhead (12 Nov 2026; it used to go after the last row): `time` is
 * the video's second, the rows' own seconds are before "Geser semua waktu" (`offsetSeconds`).
 * Inside a row it starts when that row ends; it is two seconds long but never runs into the next
 * row. Without a playhead (`null`) it follows the last row. Returns the rows and the new one's place.
 */
export function insertSubtitleLine(lines: TimedLine[], time: number | null, offsetSeconds = 0, text = "Teks subtitle"): { lines: TimedLine[]; index: number } {
  const tenth = (value: number) => Math.max(0, Math.round(value * 10) / 10);
  const last = lines[lines.length - 1];
  let start = time === null || !Number.isFinite(time) ? (last ? tenth(last.end) : 0) : tenth(time - offsetSeconds);
  const inside = lines.find((line) => start >= line.start && start < line.end);
  if (inside) start = tenth(inside.end);
  const later = lines.findIndex((line) => line.start > start);
  const index = later < 0 ? lines.length : later;
  const next = lines[index];
  const end = next ? Math.max(Math.min(tenth(start + 2), next.start), tenth(start + 0.5)) : tenth(start + 2);
  return { lines: [...lines.slice(0, index), { start, end, text }, ...lines.slice(index)], index };
}

/** The shortest row (seconds). */
const LINE_MIN = 0.1;
/**
 * A row's Mulai or Selesai changed, as for lyric rows: a start past the end takes the end along, and
 * an end stops just after the start. A row that ends before it starts would be left out of the video.
 */
export function setLineTime(lines: TimedLine[], index: number, key: "start" | "end", seconds: number): TimedLine[] {
  if (!Number.isFinite(seconds)) return lines;
  return lines.map((line, i) => {
    if (i !== index) return line;
    const start = key === "start" ? roundTime(seconds) : line.start;
    return { ...line, start, end: Math.max(key === "end" ? roundTime(seconds) : line.end, roundTime(start + LINE_MIN)) };
  });
}

export function roundTime(seconds: number): number {
  return Math.max(0, Math.round(seconds * 100) / 100);
}

/**
 * libass sizes text by line height (ascender + descender) while CSS sizes by em.
 * For Inter that is 2048 / (1984 + 494) ≈ 0.83, so CSS needs a smaller px value to match.
 */
export const ASS_TO_CSS_FONT = 0.83;
