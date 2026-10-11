// Direct module import: the shared index pulls node-only modules into browser bundles.
import { needsSpaceBetween, type TimedLine } from "../../shared/src/timed-text";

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
const CJK_CHAR = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af\uff00-\uffef]/;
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

function wrapCjkText(text: string, fontSize: number, maxWidth: number): string {
  if (!CJK_CHAR.test(text)) return text;
  const chars = [...text];
  const breaks = balancedBreaks(chars, fontSize, maxWidth);
  return breaks.size ? chars.map((ch, i) => (breaks.has(i) ? `\n${ch.trimStart()}` : ch)).join("") : text;
}

function lineBody(line: TimedLine, style: TimedTextStyle, opts: TimedTextOptions): string {
  const upper = (value: string) => (style.uppercase ? value.toUpperCase() : value);
  // Usable row width on the canvas, with a little slack for bold glyphs and the outline.
  const maxWidth = ((opts.width ?? 1080) - 2 * style.marginH) * 0.94;
  let main: string;
  if (opts.karaoke && line.words?.length) {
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
      return `${wordBreaks.has(index) ? "\\N" : ""}${lead}{\\kf${duration}}${escapeAssText(upper(word.text))}${spacer}`;
    }).join("");
  } else if (opts.karaoke) {
    // No word timings: fill the whole line across its duration.
    main = `{\\kf${Math.max(1, Math.round((line.end - line.start) * 100))}}${escapeAssText(wrapCjkText(upper(line.text), style.fontSize, maxWidth))}`;
  } else {
    main = escapeAssText(wrapCjkText(upper(line.text), style.fontSize, maxWidth));
  }
  const secondarySize = Math.round(style.fontSize * style.secondaryScale);
  const secondary = (value: string) =>
    `\\N{\\fs${secondarySize}\\b0\\1c${toAssColor(style.secondaryColor)}\\2c${toAssColor(style.secondaryColor)}}${escapeAssText(value)}{\\r}`;
  let body = main;
  if (opts.showRomanized && line.romanized) body += secondary(line.romanized);
  if (opts.showTranslation && line.translation) body += secondary(line.translation);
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

/** ffmpeg filter that burns an ASS file in; escape the path for the filtergraph. */
export function assFilter(assPath: string, fontsDir?: string): string {
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
  return `ass='${escape(assPath)}'${fontsDir ? `:fontsdir='${escape(fontsDir)}'` : ""}`;
}
