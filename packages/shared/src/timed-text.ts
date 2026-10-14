/**
 * Timed text shared by auto subtitles (speech) and music lyrics.
 * Times are seconds on the timeline of the media they belong to.
 */
export interface TimedWord {
  start: number;
  end: number;
  text: string;
}

export interface TimedLine {
  start: number;
  end: number;
  text: string;
  /** Word timings enable karaoke highlighting; optional. */
  words?: TimedWord[];
  /** Translation shown under the line (e.g. Indonesian). */
  translation?: string;
  /** Romanized reading (e.g. romaji) for non-Latin lyrics. */
  romanized?: string;
  /**
   * The romanized line word by word, each with the part of `text` it reads (joined `text` = the
   * line, joined `romanized` with spaces = `romanized`). Lets karaoke highlight the romaji in step
   * with the line. Dropped when the text or the romaji is edited by hand.
   */
  romanizedParts?: RomanizedPart[];
}

export interface RomanizedPart {
  text: string;
  romanized: string;
}

export type TranscriptKind = "speech" | "lyrics";
export type TranscriptStatus = "pending" | "ready" | "failed";

export interface Transcript {
  kind: TranscriptKind;
  /** BCP-47-ish language code reported by the engine, e.g. "id", "en", "ja". */
  language?: string;
  durationSeconds?: number;
  lines: TimedLine[];
  /** "whisper-local" | "openai-compatible" | "lrclib" | "manual" … */
  provider: string;
  model?: string;
}

/** Song details used by the music lyrics template and its credit line. */
export interface SongInfo {
  title: string;
  artist: string;
  album?: string;
  /** Label / rights holder line, e.g. "© Sony Music Entertainment Japan". */
  credit?: string;
  /** Where the lyrics came from, e.g. "LRCLIB" or "Transkripsi otomatis". */
  lyricsSource?: string;
  /** Seconds into the original song where this clip starts (for synced lyrics). */
  clipOffsetSeconds?: number;
}

/** Scripts written without spaces between words (CJK, kana, Thai…). */
const NO_SPACE_SCRIPT = /[\u0E00-\u0E7F\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/** True when two adjacent words should be separated by a space when joined into a line. */
export function needsSpaceBetween(left: string, right: string): boolean {
  if (!left || !right || /\s$/.test(left) || /^\s/.test(right)) return false;
  if (/^[,.!?;:%)\]}…、。！？」』）]/.test(right)) return false;
  return !(NO_SPACE_SCRIPT.test(left.slice(-1)) || NO_SPACE_SCRIPT.test(right[0]));
}

/** Join word texts into a line, adding spaces only where the script uses them. */
export function joinWords(words: { text: string }[]): string {
  return words.reduce((line, word) => line + (needsSpaceBetween(line, word.text) ? " " : "") + word.text, "").trim();
}

/** Keep lines that overlap [from, to) and rebase them so `from` becomes 0. */
export function sliceTimedLines(lines: TimedLine[], from: number, to: number): TimedLine[] {
  return lines
    .filter(line => line.end > from && line.start < to)
    .map(line => ({
      ...line,
      start: Math.max(0, line.start - from),
      end: Math.min(to, line.end) - from,
      words: line.words
        ?.filter(word => word.end > from && word.start < to)
        .map(word => ({ ...word, start: Math.max(0, word.start - from), end: Math.min(to, word.end) - from })),
    }));
}

/** Shift every line (and word) by `seconds`; negative values move text earlier. */
export function shiftTimedLines(lines: TimedLine[], seconds: number): TimedLine[] {
  const shift = (value: number) => Math.max(0, value + seconds);
  return lines.map(line => ({
    ...line,
    start: shift(line.start),
    end: shift(line.end),
    words: line.words?.map(word => ({ ...word, start: shift(word.start), end: shift(word.end) })),
  }));
}

/**
 * Parse LRC synced lyrics ("[mm:ss.xx] text"). Each line ends where the next begins;
 * the last line lasts `lastLineSeconds`. Lines with several timestamps are duplicated.
 */
export function parseLrc(lrc: string, lastLineSeconds = 4): TimedLine[] {
  const entries: { start: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const stamp of stamps) {
      entries.push({ start: Number(stamp[1]) * 60 + Number(stamp[2].replace(":", ".")), text });
    }
  }
  entries.sort((a, b) => a.start - b.start);
  return entries
    .map((entry, index) => ({ start: entry.start, end: entries[index + 1]?.start ?? entry.start + lastLineSeconds, text: entry.text }))
    .filter(line => line.text.length > 0);
}

/** Payload of the `media.transcribe` job (JobType.MEDIA_TRANSCRIBE). */
export interface MediaTranscribePayload {
  contentId: string;
  /** Media asset to transcribe; defaults to the content's primary source video. */
  assetId?: string;
  /** Language hint, e.g. "id", "en", "ja"; omit for auto-detect. */
  language?: string;
  /** Transcribe again even when a ready transcript exists for the asset. */
  force?: boolean;
}

/** Payload of the `media.import` job (JobType.MEDIA_IMPORT). */
export interface MediaImportPayload {
  contentId: string;
  /** A video link of a supported platform (parseVideoLink). */
  url: string;
  requestedBy?: string;
}

/** Payload of the `lyrics.resolve` job (JobType.LYRICS_RESOLVE). */
export interface LyricsResolvePayload {
  contentId: string;
  outputId: string;
  /** Optional manual override; otherwise the song is identified from the source. */
  song?: { title?: string; artist?: string };
}
