import { joinWords } from "./timed-text";
import type { TimedLine, TimedWord } from "./timed-text";

/**
 * Subtitle timing from word timestamps (Bagas, 4 Nov 2026: "timingnya kurang tepat"). whisper.cpp
 * stretches a segment's last word over the silence that follows ("son" 8.7–11.0 s), so a line stays
 * up long after it was said, and sometimes piles several words on one timestamp. From the words we
 * rebuild the lines: a word's spoken length is capped by its letters (the rest is silence), words
 * piled on one time are spread over their segment, and new lines start at pauses, sentence marks, or
 * when a line would get too long for a reel (≈ 42 letters or 5 s). Each line ends shortly after its
 * last word, never over the next line. Lines without word timings are kept as they are.
 */
export interface TidyOptions {
  /** A pause longer than this starts a new line. */
  pauseSeconds?: number;
  /** Letters per line before a new one starts (a reel reads two short rows at most). */
  maxChars?: number;
  maxSeconds?: number;
  /** Seconds a line stays after its last word. */
  holdSeconds?: number;
}

const DEFAULTS: Required<TidyOptions> = { pauseSeconds: 0.55, maxChars: 42, maxSeconds: 5, holdSeconds: 0.45 };
/** A gap this long between a capped word and the next is silence even when whisper drew no gap. */
const LONG_SILENCE = 1.2;
const round = (value: number) => Math.round(value * 100) / 100;

/** The longest a word is really spoken: 0.28 s plus 0.075 s per letter (clip to 2 s). */
export function spokenDuration(text: string): number {
  const letters = text.replace(/[^\p{L}\p{N}]/gu, "").length;
  return Math.min(2, 0.28 + 0.075 * letters);
}

/** A word with its spoken span and, for pauses, the raw end whisper gave (the stretch covers silence). */
export interface SpokenWord extends TimedWord { rawEnd: number }

/** Words with real spoken spans: stretched ends capped, piled-up words spread over the segment. */
export function realWordSpans(line: TimedLine): SpokenWord[] {
  const words = (line.words ?? []).filter((word) => word.text?.trim());
  if (!words.length) return [];
  const piled = words.length > 1 && words.every((word) => Math.abs(word.start - words[0].start) < 0.05);
  if (piled) {
    // Spread by letters across the segment (the model gave them all one time).
    const total = words.reduce((sum, word) => sum + Math.max(1, word.text.length), 0);
    let at = line.start;
    return words.map((word) => {
      const span = (line.end - line.start) * (Math.max(1, word.text.length) / total);
      const out = { ...word, start: round(at), end: round(Math.min(line.end, at + Math.min(span, spokenDuration(word.text)))), rawEnd: round(at + span) };
      at += span;
      return out;
    });
  }
  return words.map((word, index) => {
    const next = words[index + 1];
    const cap = word.start + spokenDuration(word.text);
    // Keep the end before the next word, and no longer than the word can be said.
    const end = Math.min(word.end, cap, next ? next.start : word.end);
    return { ...word, start: round(word.start), end: round(Math.max(word.start + 0.12, end)), rawEnd: round(Math.max(word.start, word.end)) };
  });
}

const SENTENCE_END = /[.!?…。！？]["”’)]?$/;

/** Subtitle lines rebuilt from the words of `lines`; a line without words stays as it is. */
export function tidyTimedLines(lines: TimedLine[], options: TidyOptions = {}): TimedLine[] {
  const opt = { ...DEFAULTS, ...options };
  const out: TimedLine[] = [];
  let current: SpokenWord[] = [];
  const flush = () => {
    if (!current.length) return;
    out.push({ start: current[0].start, end: current[current.length - 1].end, text: joinWords(current), words: current.map(({ rawEnd: _raw, ...word }) => word) });
    current = [];
  };
  for (const line of lines) {
    const words = realWordSpans(line);
    if (!words.length) { flush(); out.push({ ...line }); continue; }
    for (const word of words) {
      const last = current[current.length - 1];
      if (last) {
        const length = joinWords([...current, word]).length;
        // A pause is a gap whisper itself drew (between segments), or a long stretch after a short word.
        const pause = word.start - last.rawEnd > opt.pauseSeconds || word.start - last.end > LONG_SILENCE;
        const long = length > opt.maxChars || word.end - current[0].start > opt.maxSeconds;
        if (pause || SENTENCE_END.test(last.text) || (long && current.length > 1)) flush();
      }
      current.push(word);
    }
  }
  flush();
  // Hold each line a moment after its last word, but never into the next line.
  return out.map((line, index) => {
    const next = out[index + 1];
    const end = line.words?.length ? Math.min(line.end + opt.holdSeconds, next ? next.start - 0.05 : line.end + opt.holdSeconds) : line.end;
    return { ...line, start: round(line.start), end: round(Math.max(line.start + 0.3, end)) };
  });
}

/** Whether lines look like raw whisper segments worth tidying: words present and a stretched or piled word. */
export function needsTidy(lines: TimedLine[]): boolean {
  return lines.some((line) => (line.words ?? []).some((word, index, words) => {
    const stretched = word.end - word.start > spokenDuration(word.text) + 0.4;
    const piled = words.length > 1 && index > 0 && Math.abs(word.start - words[0].start) < 0.05;
    return stretched || piled;
  }));
}
