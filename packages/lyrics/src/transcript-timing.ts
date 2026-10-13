import { joinWords, type TimedLine, type TimedWord } from "@mokusocial/shared";
import { estimateSungSeconds } from "./text";

/**
 * Lyric lines from a speech transcript (the fallback when no official lyrics are found).
 *
 * Whisper is tuned for speech, not singing, and on music its timing is coarse:
 *  - a segment often starts at the end of the previous one (0.00 for the first) while the singing
 *    starts much later, so the line shows during the instrumental intro;
 *  - the first word of such a segment carries the same early start and lasts many seconds;
 *  - one segment often merges two sung lines separated by a breath.
 * This keeps the transcript's text and makes the timing plausible: lines start at their first
 * real word, implausibly long first words are trimmed, and segments split at clear pauses.
 */
export interface TranscriptTimingOptions {
  /** A silence at least this long between two words starts a new line. */
  splitGapSeconds?: number;
  /** Lines longer than this split at their largest pause, if it is at least `minLongLineGapSeconds`. */
  maxLineSeconds?: number;
  minLongLineGapSeconds?: number;
  /** How long a line stays after its last word, at most (it never runs into the next line). */
  tailSeconds?: number;
}

const NOT_SUNG = /^[\s\p{P}\p{S}]*$/u;
const isReal = (word: TimedWord) => !NOT_SUNG.test(word.text);
const round = (value: number) => Math.round(value * 100) / 100;
const ORPHAN_GAP_SECONDS = 2.5;

/** Longest believable duration for a word that opens a phrase: a held note, not an intro. */
function plausibleWordSeconds(text: string): number {
  return Math.max(1.2, estimateSungSeconds(text) * 3);
}

/** Trims a word whose start is implausibly early (it opens the line after a silence). */
function trimOpeningWord(word: TimedWord): TimedWord {
  const max = plausibleWordSeconds(word.text);
  return word.end - word.start > max ? { ...word, start: round(word.end - max) } : word;
}

/** Splits a run of words at pauses; each part keeps at least `minPart` real words. */
function splitAtPauses(words: TimedWord[], options: Required<TranscriptTimingOptions>): TimedWord[][] {
  const parts: TimedWord[][] = [];
  let current: TimedWord[] = [];
  const minPart = 2;
  words.forEach((word, index) => {
    const previous = words[index - 1];
    const gap = previous ? word.start - previous.end : 0;
    const rest = words.slice(index).filter(isReal).length;
    if (current.filter(isReal).length >= minPart && rest >= minPart && gap >= options.splitGapSeconds) {
      parts.push(current);
      current = [];
    }
    current.push(index && !current.length ? trimOpeningWord(word) : word);
  });
  if (current.length) parts.push(current);
  // Still long: cut at the largest pause, recursively.
  return parts.flatMap((part) => {
    if (part.length < 2 * minPart || part[part.length - 1].end - part[0].start <= options.maxLineSeconds) return [part];
    let best = -1, bestGap = 0;
    for (let i = minPart; i <= part.length - minPart; i++) {
      const gap = part[i].start - part[i - 1].end;
      if (gap > bestGap) { bestGap = gap; best = i; }
    }
    if (best < 0 || bestGap < options.minLongLineGapSeconds) return [part];
    return splitAtPauses([...part.slice(0, best), ...part.slice(best)], { ...options, splitGapSeconds: bestGap });
  });
}

export function timeTranscriptLyrics(lines: TimedLine[], options: TranscriptTimingOptions = {}): TimedLine[] {
  const opts: Required<TranscriptTimingOptions> = { splitGapSeconds: 0.8, maxLineSeconds: 7, minLongLineGapSeconds: 0.35, tailSeconds: 0.6, ...options };
  const out: TimedLine[] = [];
  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    if (!text || NOT_SUNG.test(text)) continue;
    const words = (line.words ?? []).filter((word) => word.text.trim() && Number.isFinite(word.start) && Number.isFinite(word.end) && word.end >= word.start);
    const real = words.filter(isReal);
    if (!real.length) {
      // No word timings: only a start far earlier than the text needs is corrected.
      const sung = estimateSungSeconds(text);
      const start = line.end - line.start > sung * 2.5 + 2 ? line.end - sung * 1.5 : line.start;
      out.push({ start: round(Math.max(line.start, start)), end: line.end, text });
      continue;
    }
    // Leading punctuation-only words are dropped; the first sung word gets a believable start.
    const firstReal = words.indexOf(real[0]);
    const trimmed = [trimOpeningWord(words[firstReal]), ...words.slice(firstReal + 1)];
    // A lone first word long before the rest is Whisper's unreliable first token after silence:
    // it moves up to the word that follows it.
    if (trimmed.length > 1 && trimmed[1].start - trimmed[0].end >= ORPHAN_GAP_SECONDS) {
      const length = Math.min(0.5, trimmed[0].end - trimmed[0].start);
      trimmed[0] = { ...trimmed[0], start: round(trimmed[1].start - Math.max(0.2, length)), end: trimmed[1].start };
    }
    const parts = splitAtPauses(trimmed, opts);
    parts.forEach((part, index) => {
      const sung = part.filter(isReal);
      if (!sung.length) return;
      const start = Math.max(index ? 0 : line.start, sung[0].start);
      const last = part[part.length - 1].end;
      const end = index === parts.length - 1 ? Math.min(Math.max(last, line.end), last + opts.tailSeconds) : last;
      out.push({ start: round(start), end: round(Math.max(start + 0.3, end)), text: parts.length > 1 ? joinWords(part) : text, words: part });
    });
  }
  // A line never runs into the next one, and a short tail is kept after the last word.
  out.sort((a, b) => a.start - b.start);
  return out.map((line, index) => {
    const next = out[index + 1];
    const lastWord = line.words?.[line.words.length - 1];
    const tail = lastWord ? Math.min(line.end, lastWord.end + opts.tailSeconds) : line.end;
    const end = next ? Math.min(tail, next.start) : tail;
    return { ...line, end: round(Math.max(line.start + 0.3, end)) };
  });
}
