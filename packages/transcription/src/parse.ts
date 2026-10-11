import { gzipSync } from "node:zlib";
import { joinWords, needsSpaceBetween, type TimedLine, type TimedWord } from "@mokusocial/shared";

/**
 * Pure parsers that turn engine output into TimedLine[] (seconds on the media timeline).
 * No I/O here so the shapes can be unit tested.
 */

export interface ParsedTranscript {
  language?: string;
  durationSeconds?: number;
  lines: TimedLine[];
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000;
const SPECIAL_TOKEN = /^\[_[A-Z0-9_]+\]$/;

/** Byte string (one char per byte, from latin1) → UTF-8 text; whisper.cpp may split a character across tokens. */
function bytesToText(bytes: string): string {
  return Buffer.from(bytes, "latin1").toString("utf8");
}

/** True when the byte string ends inside a multi-byte UTF-8 sequence. */
function endsMidCharacter(bytes: string): boolean {
  for (let back = 1; back <= Math.min(4, bytes.length); back++) {
    const byte = bytes.charCodeAt(bytes.length - back);
    if ((byte & 0xc0) === 0x80) continue; // continuation byte, keep looking for the lead byte
    const expected = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
    return back < expected;
  }
  return false;
}

const NO_SPACE_CHAR = /[฀-๿぀-ヿ㐀-䶿一-鿿豈-﫿]/;
const PUNCTUATION_ONLY = /^[\s.,!?;:…、。！？「」『』（）()\-–—"'“”‘’]+$/;

interface WhisperToken {
  text: string;
  offsets?: { from: number; to: number };
  id?: number;
  p?: number;
}

interface WhisperSegment {
  text: string;
  offsets?: { from: number; to: number };
  tokens?: WhisperToken[];
}

/** Group BPE tokens into words: a leading space starts a word; CJK characters are words of their own. */
function wordsFromTokens(tokens: WhisperToken[]): TimedWord[] {
  const words: { bytes: string; start: number; end: number }[] = [];
  let current: { bytes: string; start: number; end: number } | null = null;
  for (const token of tokens) {
    if (!token.text || SPECIAL_TOKEN.test(token.text) || !token.offsets) continue;
    const start = token.offsets.from / 1000;
    const end = Math.max(start, token.offsets.to / 1000);
    const startsWord = /^ /.test(token.text);
    const firstChar = bytesToText(token.text.trimStart()).charAt(0);
    const complete = current && !endsMidCharacter(current.bytes);
    const lastChar = complete ? bytesToText(current!.bytes).slice(-1) : "";
    const boundary = !current || startsWord || (complete && (NO_SPACE_CHAR.test(firstChar) || NO_SPACE_CHAR.test(lastChar)) && !PUNCTUATION_ONLY.test(firstChar));
    if (boundary) {
      if (current) words.push(current);
      current = { bytes: token.text, start, end };
    } else {
      current!.bytes += token.text;
      current!.end = Math.max(current!.end, end);
    }
  }
  if (current) words.push(current);
  return words
    .map(word => ({ text: bytesToText(word.bytes).trim(), start: round(word.start), end: round(word.end) }))
    .filter(word => word.text && !PUNCTUATION_ONLY.test(word.text));
}

/**
 * Parse whisper.cpp `--output-json-full` output. Pass the raw file bytes so that characters
 * split across tokens (common for Japanese) are reassembled correctly.
 */
export function parseWhisperCppJson(raw: Uint8Array | string): ParsedTranscript {
  // latin1 keeps one JS char per byte; JSON syntax is ASCII so parsing is unaffected.
  const source = typeof raw === "string" ? Buffer.from(raw, "utf8").toString("latin1") : Buffer.from(raw).toString("latin1");
  const data = JSON.parse(source) as { result?: { language?: string }; transcription?: WhisperSegment[] };
  const lines: TimedLine[] = [];
  for (const segment of data.transcription ?? []) {
    const text = bytesToText(segment.text ?? "").trim();
    if (!text || !segment.offsets) continue;
    const words = wordsFromTokens(segment.tokens ?? []);
    lines.push({
      start: round(segment.offsets.from / 1000),
      end: round(Math.max(segment.offsets.from, segment.offsets.to) / 1000),
      text,
      ...(words.length ? { words } : {}),
    });
  }
  return { language: normalizeLanguage(data.result?.language), lines };
}

interface OpenAiWord { word: string; start: number; end: number }
interface OpenAiSegment { start: number; end: number; text: string }

/** Parse an OpenAI-compatible `response_format=verbose_json` body (OpenAI Whisper, Groq …). */
export function parseOpenAiVerboseJson(body: unknown): ParsedTranscript {
  const data = (body ?? {}) as { language?: string; duration?: number; text?: string; segments?: OpenAiSegment[]; words?: OpenAiWord[] };
  const words: TimedWord[] = (data.words ?? [])
    .filter(word => typeof word?.word === "string" && Number.isFinite(word.start) && Number.isFinite(word.end))
    .map(word => ({ text: word.word.trim(), start: round(word.start), end: round(Math.max(word.start, word.end)) }))
    .filter(word => word.text);
  const segments = (data.segments ?? []).filter(segment => Number.isFinite(segment?.start) && Number.isFinite(segment?.end) && String(segment.text ?? "").trim());
  let lines: TimedLine[];
  if (segments.length) {
    let cursor = 0;
    lines = segments.map((segment, index) => {
      const nextStart = segments[index + 1]?.start ?? Infinity;
      const own: TimedWord[] = [];
      // Words belong to the segment they start in; a word starting before the next segment does too.
      while (cursor < words.length && words[cursor].start < Math.max(segment.end, Math.min(nextStart, segment.end + 1))) {
        if (words[cursor].start >= segment.start - 0.5) own.push(words[cursor]);
        cursor++;
      }
      return { start: round(segment.start), end: round(Math.max(segment.start, segment.end)), text: String(segment.text).trim(), ...(own.length ? { words: own } : {}) };
    });
  } else if (words.length) {
    lines = [{ start: words[0].start, end: words[words.length - 1].end, text: joinWords(words), words }];
  } else if (data.text?.trim()) {
    lines = [{ start: 0, end: round(data.duration ?? 0), text: data.text.trim() }];
  } else {
    lines = [];
  }
  return { language: normalizeLanguage(data.language), durationSeconds: Number.isFinite(data.duration) ? data.duration : undefined, lines };
}

const LANGUAGE_NAMES: Record<string, string> = {
  indonesian: "id", english: "en", japanese: "ja", korean: "ko", chinese: "zh", malay: "ms", thai: "th",
  vietnamese: "vi", spanish: "es", french: "fr", german: "de", portuguese: "pt", italian: "it", russian: "ru",
  arabic: "ar", hindi: "hi", tagalog: "tl", javanese: "jw", sundanese: "su", dutch: "nl", turkish: "tr",
};

/** "english" → "en"; codes pass through; unknown names are kept so nothing is lost. */
export function normalizeLanguage(value: string | undefined | null): string | undefined {
  const clean = String(value ?? "").trim().toLowerCase();
  if (!clean || clean === "auto") return undefined;
  return LANGUAGE_NAMES[clean] ?? clean.slice(0, 16);
}

/** Bracketed sound cues and music notes that are not speech: "[Music]", "(音楽)", "♪". */
const NON_SPEECH_LINE = /^[\s♪♫🎵🎶]*([[(（【][^\])）】]{0,40}[\])）】][\s♪♫🎵🎶]*)+$|^[\s♪♫🎵🎶*]+$/;
/** Hallucinated speaker labels at line start, e.g. "(レン) " or "[NARRATOR] ". */
const SPEAKER_LABEL = /^\s*[[(（][^\])）]{1,16}[\])）]\s*/;

/** Drop non-speech cue lines and leading speaker labels; keep words in sync with the text. */
/**
 * Whisper hallucinates on music and silence: long runs of one syllable ("DANI DANI DANI…",
 * "න්න්න්න්…"). Like OpenAI's Whisper, treat text whose gzip compression ratio exceeds 2.4
 * as non-speech; also catch a single character repeated many times in a row.
 */
export function isHallucinatedText(text: string): boolean {
  const compact = text.replace(/\s+/g, " ").trim();
  if (/(.{1,4}?)\1{7,}/u.test(compact.replace(/\s/g, ""))) return true;
  const bytes = new TextEncoder().encode(compact);
  if (bytes.length < 24) return false;
  return bytes.length / gzipSync(bytes).length > 2.4;
}

export function cleanTranscriptLines(lines: TimedLine[]): TimedLine[] {
  const cleaned: TimedLine[] = [];
  for (const line of lines) {
    if (NON_SPEECH_LINE.test(line.text) || isHallucinatedText(line.text)) continue;
    let text = line.text.replace(/[♪♫🎵🎶]/g, "").replace(/\s+/g, " ").trim().replace(/^[,.;:、。]+\s*/, "");
    const label = SPEAKER_LABEL.exec(text);
    if (label && text.length > label[0].length) text = text.slice(label[0].length).trim();
    if (!text) continue;
    let words = line.words?.filter(word => !NON_SPEECH_LINE.test(word.text));
    if (label && words?.length) {
      // Remove the words that spelled the label, counting letters only (punctuation may be split off).
      const letters = (value: string) => value.replace(/[\s\p{P}]/gu, "").length;
      let toDrop = letters(label[0]);
      while (words.length && toDrop > 0) {
        toDrop -= letters(words[0].text);
        words = words.slice(1);
      }
    }
    words = words?.map(word => ({ ...word, text: word.text.replace(/[♪♫🎵🎶]/g, "").trim() })).filter(word => word.text);
    const { words: _original, ...rest } = line;
    const start = label && words?.length ? Math.max(line.start, words[0].start) : line.start;
    cleaned.push({ ...rest, start, text, ...(words?.length ? { words } : {}) });
  }
  return cleaned;
}

export interface ChunkOptions {
  /** Width budget per subtitle line; a CJK character counts as 2. */
  maxUnits?: number;
  maxDurationSeconds?: number;
  /** A silence longer than this between words starts a new line. */
  maxGapSeconds?: number;
}

const WIDE_CHAR = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;
export function textUnits(text: string): number {
  let units = 0;
  for (const char of text) units += WIDE_CHAR.test(char) ? 2 : 1;
  return units;
}
const ENDS_CLAUSE = /[.,!?;:…、。！？]$/;

/**
 * Split long lines into subtitle-sized chunks using word timings. Lines without word timings
 * are kept whole (we never invent word times).
 */
export function chunkTimedLines(lines: TimedLine[], options: ChunkOptions = {}): TimedLine[] {
  const maxUnits = options.maxUnits ?? 42;
  const maxDuration = options.maxDurationSeconds ?? 5.5;
  const maxGap = options.maxGapSeconds ?? 0.9;
  const out: TimedLine[] = [];
  for (const line of lines) {
    const words = line.words ?? [];
    if (words.length < 2 || (textUnits(line.text) <= maxUnits && line.end - line.start <= maxDuration)) {
      out.push(line);
      continue;
    }
    // Balance chunk widths over the words still to place, so a long line does not leave a
    // one-word orphan at the end.
    const balancedLimit = (from: number) => {
      const remaining = textUnits(joinWords(words.slice(from)));
      return Math.min(maxUnits, Math.ceil((remaining / Math.max(1, Math.ceil(remaining / maxUnits))) * 1.2));
    };
    let limit = balancedLimit(0);
    let group: TimedWord[] = [];
    let first = true;
    const flush = (isLast: boolean) => {
      if (!group.length) return;
      out.push({
        start: first ? line.start : Math.max(line.start, group[0].start),
        end: isLast ? Math.max(line.end, group[group.length - 1].end) : group[group.length - 1].end,
        text: joinWords(group),
        words: group,
      });
      group = [];
      first = false;
    };
    for (const [position, word] of words.entries()) {
      if (group.length) {
        const candidate = joinWords([...group, word]);
        const last = group[group.length - 1];
        const tooWide = textUnits(candidate) > limit;
        const tooLong = word.end - group[0].start > maxDuration;
        const paused = word.start - last.end > maxGap;
        const clauseBreak = ENDS_CLAUSE.test(last.text) && textUnits(joinWords(group)) >= limit * 0.5;
        if (paused || clauseBreak) {
          flush(false);
          limit = balancedLimit(position);
        } else if (tooWide || tooLong) {
          // Prefer breaking after punctuation or a short pause in the second half of the group,
          // so CJK lines (one word per character) are not cut inside a word. Without such a
          // boundary a line may run somewhat long rather than split mid-word.
          const next = (index: number) => group[index] ?? word;
          let cut = -1;
          for (let index = group.length; index >= Math.max(1, Math.ceil(group.length / 2)); index--) {
            if (ENDS_CLAUSE.test(group[index - 1].text) || next(index).start - group[index - 1].end > 0.25) {
              cut = index;
              break;
            }
          }
          // Space-separated scripts can break before the incoming word; CJK only when it is forced.
          if (cut < 0 && needsSpaceBetween(last.text, word.text)) cut = group.length;
          const forced = textUnits(candidate) > maxUnits * 1.25 || word.end - group[0].start > maxDuration * 1.6;
          if (cut < 0 && forced) cut = group.length;
          if (cut > 0) {
            const carry = group.slice(cut);
            group = group.slice(0, cut);
            flush(false);
            group = carry;
            limit = balancedLimit(position - carry.length);
          }
        }
      }
      group.push(word);
    }
    flush(true);
  }
  return out;
}

/** Clean, chunk and sort a parsed transcript into display-ready, non-overlapping lines. */
export function finalizeTranscriptLines(lines: TimedLine[], options?: ChunkOptions): TimedLine[] {
  const out = chunkTimedLines(cleanTranscriptLines(lines), options).sort((a, b) => a.start - b.start);
  // Subtitles show one line at a time: end a line when the next one starts.
  for (let index = 1; index < out.length; index++) {
    if (out[index].start < out[index - 1].end) out[index - 1].end = out[index].start;
  }
  return out.filter(line => line.end - line.start >= 0.05);
}
