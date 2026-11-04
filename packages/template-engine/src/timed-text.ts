// Direct module import: the shared index pulls node-only modules into browser bundles.
import { needsSpaceBetween, type RomanizedPart, type TimedLine } from "../../shared/src/timed-text";

/**
 * ASS (Advanced SubStation Alpha) documents for burned-in subtitles and lyrics.
 * ffmpeg renders them with libass (`-vf subtitles=file.ass` or the `ass` filter), which
 * handles font fallback (Japanese, emoji) and karaoke fills natively.
 */
export interface TimedTextStyle {
  fontFamily: string;
  /** Pixels on the 1080-wide canvas. */
  fontSize: number;
  bold: boolean;
  /** Colour of text not yet sung (karaoke) or of all text (no karaoke). */
  textColor: string;
  /** Fill colour for the sung part of a karaoke line. */
  highlightColor: string;
  outlineColor: string;
  outlineWidth: number;
  /** Opaque box behind each line instead of an outline. */
  box: boolean;
  boxColor: string;
  /** 0 (transparent) – 1 (solid). */
  boxOpacity: number;
  position: "top" | "middle" | "bottom";
  /** Distance from the top/bottom edge in canvas pixels. */
  marginV: number;
  /** Left/right safe margin in canvas pixels. */
  marginH: number;
  uppercase: boolean;
  /** Translation / romanized line size relative to fontSize. */
  secondaryScale: number;
  secondaryColor: string;
}

export interface TimedTextOptions {
  width?: number;
  height?: number;
  /** Karaoke word fills when lines carry word timings. */
  karaoke?: boolean;
  showTranslation?: boolean;
  showRomanized?: boolean;
  /** Karaoke on the romaji line too, in step with the line (see karaokeRomajiSpans). */
  karaokeRomanized?: boolean;
  /** Japanese runs are drawn in this family (the style font has no Japanese). */
  cjkFallbackFont?: string;
  /** The romaji line in italics (`\\i1`). Only set by templates that ask for it. */
  romanizedItalic?: boolean;
  title?: string;
}

export const SUBTITLE_STYLE_DEFAULTS: TimedTextStyle = {
  fontFamily: "Inter",
  fontSize: 54,
  bold: true,
  textColor: "#FFFFFF",
  highlightColor: "#F1FF32",
  outlineColor: "#000000",
  outlineWidth: 4,
  box: false,
  boxColor: "#000000",
  boxOpacity: 0.6,
  position: "bottom",
  marginV: 360,
  marginH: 90,
  uppercase: false,
  secondaryScale: 0.62,
  secondaryColor: "#E7E2D6",
};

export const LYRICS_STYLE_DEFAULTS: TimedTextStyle = {
  ...SUBTITLE_STYLE_DEFAULTS,
  fontSize: 64,
  textColor: "#FFFFFF",
  highlightColor: "#F1FF32",
  position: "bottom",
  marginV: 520,
};

/** "#RRGGBB" + opacity → ASS "&HAABBGGRR" (ASS alpha: 00 opaque, FF transparent). */
export function toAssColor(hex: string, opacity = 1): string {
  const clean = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "FFFFFF";
  const [r, g, b] = [clean.slice(0, 2), clean.slice(2, 4), clean.slice(4, 6)];
  const alpha = Math.round((1 - Math.min(1, Math.max(0, opacity))) * 255).toString(16).padStart(2, "0");
  return `&H${alpha}${b}${g}${r}`.toUpperCase();
}

/** Seconds → "H:MM:SS.cc". */
export function toAssTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 100));
  const cs = total % 100;
  const s = Math.floor(total / 100) % 60;
  const m = Math.floor(total / 6000) % 60;
  const h = Math.floor(total / 360000);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Text is literal: strip override braces and turn newlines into ASS hard breaks. */
export function escapeAssText(text: string): string {
  return text.replace(/[{}]/g, "").replace(/\\/g, "\u29F5").replace(/\r?\n/g, "\\N").trim();
}

const ALIGNMENT = { bottom: 2, middle: 5, top: 8 } as const;

/*
 * libass wraps only at spaces, so Japanese/Chinese/Korean lines (no spaces) run off the
 * canvas. For those lines we insert balanced hard breaks ourselves; Latin text is left to libass.
 */
export const CJK_CHAR = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af\uff00-\uffef]/;
const BREAK_AFTER = /[\s、。，．！？!?」』）)・…,.]$/;

/** Rough advance width in pixels: full-width glyphs ≈ 1em, Latin ≈ 0.56em, space ≈ 0.3em. */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += CJK_CHAR.test(ch) ? 1 : ch === " " ? 0.3 : 0.56;
  return em * fontSize;
}

/** Indices of units that should start a new row so rows are balanced and fit `maxWidth`. */
export function balancedBreaks(units: string[], fontSize: number, maxWidth: number): Set<number> {
  const widths = units.map(unit => estimateTextWidth(unit, fontSize));
  const total = widths.reduce((sum, width) => sum + width, 0);
  const breaks = new Set<number>();
  if (total <= maxWidth || units.length < 2) return breaks;
  const rows = Math.ceil(total / maxWidth);
  const target = total / rows;
  let acc = 0;
  for (let i = 0; i < units.length; i++) {
    if (breaks.size < rows - 1 && acc > 0 && acc + widths[i] / 2 > target * (breaks.size + 1)) {
      // Prefer breaking just after punctuation or a space within the last few units.
      let at = i;
      for (let back = i; back > Math.max(0, i - 4); back--) {
        if (BREAK_AFTER.test(units[back - 1])) { at = back; break; }
      }
      if (at > 0 && !breaks.has(at)) breaks.add(at);
    }
    acc += widths[i];
  }
  return breaks;
}

export function wrapCjkText(text: string, fontSize: number, maxWidth: number): string {
  if (!CJK_CHAR.test(text)) return text;
  const chars = [...text];
  const breaks = balancedBreaks(chars, fontSize, maxWidth);
  return breaks.size ? chars.map((ch, i) => (breaks.has(i) ? `\n${ch.trimStart()}` : ch)).join("") : text;
}

/** A piece of a karaoke line and when it is sung (seconds, same timeline as the line). */
export interface KaraokeSpan { text: string; start: number; end: number }

const normalizeRomaji = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** The line's romaji parts while they still match its text and romaji (hand edits drop them). */
export function validRomanizedParts(line: TimedLine): RomanizedPart[] | null {
  const parts = line.romanizedParts;
  if (!Array.isArray(parts) || !parts.length || !line.romanized) return null;
  if (parts.map((part) => part.text).join("") !== line.text) return null;
  return normalizeRomaji(parts.map((part) => part.romanized).join(" ")) === normalizeRomaji(line.romanized) ? parts : null;
}

/** Sung length of a romaji or Latin word in morae (vowel groups plus a syllabic n), at least 1. */
export function moraCount(word: string): number {
  const lower = word.toLowerCase();
  return Math.max(1, (lower.match(/[aeiouy]+/g) ?? []).length + (lower.match(/n(?![aeiouy])/g) ?? []).length);
}

/** Splits [start, end] over pieces in proportion to their weights. */
function spread(pieces: { text: string; weight: number }[], start: number, end: number): KaraokeSpan[] {
  const total = pieces.reduce((sum, piece) => sum + piece.weight, 0) || 1;
  let at = start;
  return pieces.map((piece) => {
    const next = at + ((end - start) * piece.weight) / total;
    const span = { text: piece.text, start: at, end: next };
    at = next;
    return span;
  });
}

/** When each character of `text` is sung, from word timings; null when a word is not found in the text. */
function charTimes(text: string, words: NonNullable<TimedLine["words"]>): { start: number[]; end: number[] } | null {
  const start: (number | null)[] = Array(text.length).fill(null);
  const end: (number | null)[] = Array(text.length).fill(null);
  let cursor = 0;
  for (const word of words) {
    const at = word.text ? text.indexOf(word.text, cursor) : -1;
    if (at < 0) return null;
    const step = (word.end - word.start) / word.text.length;
    for (let i = 0; i < word.text.length; i++) { start[at + i] = word.start + step * i; end[at + i] = word.start + step * (i + 1); }
    cursor = at + word.text.length;
  }
  // Spaces and punctuation between words take no time, right after the character before them.
  let last = words[0].start;
  for (let i = 0; i < text.length; i++) {
    if (start[i] === null) start[i] = end[i] = last;
    else last = end[i]!;
  }
  return { start: start as number[], end: end as number[] };
}

/**
 * Main-line spans for karaoke romaji on a line without word timings: the romaji parts' text, timed
 * like the romaji so both lines move together. null = the usual fill (word timings, or one sweep).
 */
export function karaokeMainSpans(line: TimedLine): KaraokeSpan[] | null {
  if (line.words?.length) return null;
  const parts = validRomanizedParts(line);
  return parts ? spread(parts.map((part) => ({ text: part.text, weight: moraCount(part.romanized) })), line.start, line.end) : null;
}

/**
 * Romaji karaoke spans, one per romaji word (with the space after it):
 * - word timings + romaji parts: a romaji word fills while the text it reads is sung;
 * - romaji parts without word timings: the line's time split by morae, as karaokeMainSpans;
 * - romaji without parts (typed by hand, AI): its words split the sung time by morae.
 */
export function karaokeRomajiSpans(line: TimedLine): KaraokeSpan[] | null {
  const romanized = line.romanized?.replace(/\s+/g, " ").trim();
  if (!romanized) return null;
  const words = line.words?.length ? line.words : null;
  const parts = validRomanizedParts(line);
  const spaced = (items: string[]) => items.map((text, index) => (index < items.length - 1 ? `${text} ` : text));
  if (parts) {
    const texts = spaced(parts.map((part) => part.romanized));
    const times = words ? charTimes(line.text, words) : null;
    if (times) {
      let offset = 0;
      return parts.map((part, index) => {
        const span = { text: texts[index], start: times.start[offset], end: times.end[offset + part.text.length - 1] };
        offset += part.text.length;
        return span;
      });
    }
    if (!words) return spread(parts.map((part, index) => ({ text: texts[index], weight: moraCount(part.romanized) })), line.start, line.end);
  }
  const pieces = romanized.split(" ");
  const texts = spaced(pieces);
  return spread(pieces.map((piece, index) => ({ text: texts[index], weight: moraCount(piece) })), words ? words[0].start : line.start, words ? words[words.length - 1].end : line.end);
}

/** Literal ASS text that keeps one trailing space (escapeAssText trims). */
export const escapeKeepSpace = (text: string) => escapeAssText(text) + (/\s$/.test(text) ? " " : "");

/** Japanese runs in the fallback family, back to the style font after (escaped ASS text). */
export function withCjkFallback(text: string, fallback: string | undefined, base: string): string {
  if (!fallback || !CJK_CHAR.test(text)) return text;
  return text.replace(new RegExp(`${CJK_CHAR.source}+`, "g"), (run) => `{\\fn${fallback}}${run}{\\fn${base}}`);
}

/** `\kf` per span, measured from `from`; silences before a span become `\k`. */
export function karaokeTags(spans: KaraokeSpan[], from: number, render: (span: KaraokeSpan, index: number) => { before?: string; text: string }): string {
  let cursor = from;
  return spans.map((span, index) => {
    const gap = Math.max(0, span.start - cursor);
    cursor = Math.max(cursor, span.end);
    const { before = "", text } = render(span, index);
    return `${before}${gap > 0.01 ? `{\\k${Math.round(gap * 100)}}` : ""}{\\kf${Math.max(1, Math.round((span.end - span.start) * 100))}}${text}`;
  }).join("");
}

function lineBody(line: TimedLine, style: TimedTextStyle, opts: TimedTextOptions): string {
  const upper = (value: string) => (style.uppercase ? value.toUpperCase() : value);
  // Usable row width on the canvas, with a little slack for bold glyphs and the outline.
  const maxWidth = ((opts.width ?? 1080) - 2 * style.marginH) * 0.94;
  const fallback = (text: string) => withCjkFallback(text, opts.cjkFallbackFont, style.fontFamily);
  const romajiKaraoke = !!(opts.karaoke && opts.karaokeRomanized && opts.showRomanized && line.romanized?.trim());
  const mainSpans = romajiKaraoke ? karaokeMainSpans(line) : null;
  let main: string;
  if (mainSpans) {
    // Karaoke romaji without word timings: the line fills part by part, with the romaji.
    const breaks = CJK_CHAR.test(line.text) ? balancedBreaks(mainSpans.map((span) => span.text), style.fontSize, maxWidth) : new Set<number>();
    main = karaokeTags(mainSpans, line.start, (span, index) => ({ before: breaks.has(index) ? "\\N" : "", text: fallback(escapeKeepSpace(upper(span.text))) }));
  } else if (opts.karaoke && line.words?.length) {
    // \kf fills each word from SecondaryColour to PrimaryColour over its duration (centiseconds).
    let cursor = line.start;
    const wordBreaks = CJK_CHAR.test(line.text) ? balancedBreaks(line.words.map(word => word.text), style.fontSize, maxWidth) : new Set<number>();
    main = line.words.map((word, index) => {
      const gap = Math.max(0, word.start - cursor);
      const duration = Math.max(1, Math.round((word.end - word.start) * 100));
      cursor = word.end;
      const lead = gap > 0.01 ? `{\\k${Math.round(gap * 100)}}` : "";
      const next = line.words![index + 1];
      const spacer = next && needsSpaceBetween(word.text, next.text) ? " " : "";
      return `${wordBreaks.has(index) ? "\\N" : ""}${lead}{\\kf${duration}}${fallback(escapeAssText(upper(word.text)))}${spacer}`;
    }).join("");
  } else if (opts.karaoke) {
    // No word timings: fill the whole line across its duration.
    main = `{\\kf${Math.max(1, Math.round((line.end - line.start) * 100))}}${fallback(escapeAssText(wrapCjkText(upper(line.text), style.fontSize, maxWidth)))}`;
  } else {
    main = fallback(escapeAssText(wrapCjkText(upper(line.text), style.fontSize, maxWidth)));
  }
  const secondarySize = Math.round(style.fontSize * style.secondaryScale);
  // After karaoke romaji, `\k0` starts a new (instant) syllable so the translation is not part of
  // the last romaji word's fill (libass sweeps a syllable across all of its glyphs).
  const secondary = (value: string, afterKaraoke = false, italic = false) =>
    `\\N{${afterKaraoke ? "\\k0" : ""}\\fs${secondarySize}\\b0${italic ? "\\i1" : ""}\\1c${toAssColor(style.secondaryColor)}\\2c${toAssColor(style.secondaryColor)}}${fallback(escapeAssText(value))}{\\r}`;
  let body = main;
  const romajiSpans = romajiKaraoke ? karaokeRomajiSpans(line) : null;
  if (romajiSpans) {
    // Its own karaoke timeline: `\kt0` restarts the karaoke clock at the line start, so the romaji
    // fills in step with the line above (\k times otherwise run on after the main line's).
    // Unsung romaji is the secondary colour, sung romaji the highlight colour.
    body += `\\N{\\fs${secondarySize}\\b0${opts.romanizedItalic ? "\\i1" : ""}\\1c${toAssColor(style.highlightColor)}\\2c${toAssColor(style.secondaryColor)}\\kt0}`
      + karaokeTags(romajiSpans, line.start, (span) => ({ text: fallback(escapeKeepSpace(span.text)) })) + "{\\r}";
  } else if (opts.showRomanized && line.romanized) body += secondary(line.romanized, false, opts.romanizedItalic);
  if (opts.showTranslation && line.translation) body += secondary(line.translation, !!romajiSpans);
  return body;
}

export function buildAssDocument(lines: TimedLine[], styleInput: Partial<TimedTextStyle> = {}, opts: TimedTextOptions = {}): string {
  const style = { ...SUBTITLE_STYLE_DEFAULTS, ...styleInput };
  const width = opts.width ?? 1080;
  const height = opts.height ?? 1920;
  const karaokeBase = opts.karaoke ? style.textColor : style.textColor;
  // Primary = sung/fill colour in karaoke, the only colour otherwise.
  const primary = toAssColor(opts.karaoke ? style.highlightColor : style.textColor);
  const secondary = toAssColor(karaokeBase);
  const outline = style.box ? toAssColor(style.boxColor, style.boxOpacity) : toAssColor(style.outlineColor);
  const borderStyle = style.box ? 3 : 1;
  const outlineWidth = style.box ? Math.max(8, style.outlineWidth * 3) : style.outlineWidth;
  const header = [
    "[Script Info]",
    `Title: ${escapeAssText(opts.title || "Mokusocial")}`,
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${style.fontFamily},${style.fontSize},${primary},${secondary},${outline},${toAssColor("#000000", 0)},${style.bold ? -1 : 0},0,0,0,100,100,0,0,${borderStyle},${outlineWidth},0,${ALIGNMENT[style.position]},${style.marginH},${style.marginH},${style.marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const events = lines
    .filter(line => line.end > line.start && line.text.trim())
    .map(line => `Dialogue: 0,${toAssTime(line.start)},${toAssTime(line.end)},Default,,0,0,0,,${lineBody(line, style, opts)}`);
  return [...header, ...events, ""].join("\n");
}

/**
 * ffmpeg filter that burns an ASS file in; escape the path for the filtergraph. A Windows path
 * ("C:\\tmp\\x.ass", Mokusocial Desktop) gets forward slashes first, which ffmpeg accepts and which
 * need no escaping; POSIX paths are only escaped. (Browser-safe: no node imports here.)
 */
export function assFilter(assPath: string, fontsDir?: string): string {
  const escape = (value: string) => (/^[A-Za-z]:[\\/]/.test(value) ? value.replace(/\\/g, "/") : value)
    .replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
  return `ass='${escape(assPath)}'${fontsDir ? `:fontsdir='${escape(fontsDir)}'` : ""}`;
}
