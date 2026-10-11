import { SUBTITLE_STYLE_DEFAULTS, type TimedTextStyle } from "@mokusocial/template-engine";
import { joinWords, type TimedLine } from "@mokusocial/shared/src/timed-text";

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

export function roundTime(seconds: number): number {
  return Math.max(0, Math.round(seconds * 100) / 100);
}

/** "12.3" → "0:12,3" for compact time labels. */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = (safe - minutes * 60).toFixed(1).padStart(4, "0").replace(".", ",");
  return `${minutes}:${rest}`;
}

/**
 * libass sizes text by line height (ascender + descender) while CSS sizes by em.
 * For Inter that is 2048 / (1984 + 494) ≈ 0.83, so CSS needs a smaller px value to match.
 */
export const ASS_TO_CSS_FONT = 0.83;
