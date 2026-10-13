/**
 * Lyrics of the music layouts, as an ASS document for libass and as the preview's HTML at a time.
 *  - Now Playing, Vinyl and Anime Credit draw the Music template's lyric block (buildAssDocument and
 *    musicLyricsRowsBlockHtml): same fonts, karaoke, karaoke romaji and row breaks, so the same
 *    preview/MP4 parity. Now Playing adds the elapsed time of its player, one event per second.
 *  - Big Lyrics (the current line large, the lines before and after it dimmed, moving up when the
 *    line changes) and Lyric Meaning (left aligned, the meaning in a rounded highlight box) place
 *    each text group themselves. Rows are broken here (balanced, by measured widths) and drawn with
 *    `\q2` (no wrapping) in libass and `white-space:pre` rows in the preview, so both have the same
 *    rows. Widths come from `measure`: Chromium's canvas in the editor and in the renderer's capture
 *    page (same font files), or an estimate when none is given (tests).
 * Browser-safe.
 */
import { needsSpaceBetween, type TimedLine } from "@mokusocial/shared/src/timed-text";
import {
  CJK_CHAR, buildAssDocument, escapeAssText, escapeKeepSpace, estimateTextWidth, karaokeMainSpans, karaokeRomajiSpans, karaokeTags, toAssColor, toAssTime, withCjkFallback, type KaraokeSpan,
} from "./timed-text";
import { ASS_INTER_EM, activeLyricLine, effectiveLyricLines, karaokePiece, musicLyricsAssOptions, musicLyricsAssStyle, musicLyricsRowsBlockHtml, spanFill } from "./music-lyrics";
import { LYRICS_CJK_FALLBACK, LYRICS_FONT_DEFAULT, lyricsCssFamily, lyricsFont } from "./lyrics-fonts";
import { musicLayoutKind, nowPlayingPlayer, clockTime, resolveMusicLayout, type MusicLayoutConfig } from "./music-layouts";

/** Width in CSS px of `text` drawn with the CSS `font` shorthand (canvas measureText). */
export type MusicTextMeasure = (text: string, font: string) => number;
/** Without a browser: the timed-text estimate at the font's CSS size. */
export const estimateMeasure: MusicTextMeasure = (text, font) => estimateTextWidth(text, Number(/([\d.]+)px/.exec(font)?.[1] ?? 40));

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const alphaHex = (opacity: number) => Math.round((1 - Math.min(1, Math.max(0, opacity))) * 255).toString(16).padStart(2, "0").toUpperCase();

// ---------------------------------------------------------------------------------------------
// Row groups (Big Lyrics, Lyric Meaning)

interface Piece { text: string; start?: number; end?: number }
interface TextStyle { family: string; size: number; bold: boolean; italic?: boolean }
/** CSS font shorthand for a text style (ASS size → CSS px with the font's own em). */
export function cssFont(style: TextStyle): string {
  const font = lyricsFont(style.family);
  return `${style.italic ? "italic " : ""}${style.bold ? 700 : 400} ${Number((style.size * font.assEm).toFixed(2))}px ${lyricsCssFamily(font.family)}`;
}

/**
 * Balanced rows that fit `maxWidth`: as many rows as the total width needs, filled up to an even
 * share each (a piece wider than a row gets its own row). Returns the pieces per row.
 */
export function breakPieces(pieces: Piece[], style: TextStyle, maxWidth: number, measure: MusicTextMeasure): Piece[][] {
  if (!pieces.length) return [];
  const font = cssFont(style);
  const widths = pieces.map((piece) => measure(piece.text, font));
  const total = widths.reduce((sum, width) => sum + width, 0);
  const count = Math.max(1, Math.ceil(total / maxWidth));
  const target = total / count;
  const rows: Piece[][] = [[]];
  let width = 0, before = 0;
  pieces.forEach((piece, index) => {
    const w = widths[index];
    const full = width > 0 && width + w > maxWidth;
    const share = width > 0 && rows.length < count && before + width + w / 2 > target * rows.length;
    if (full || share) { rows.push([]); before += width; width = 0; }
    rows[rows.length - 1].push(piece);
    width += w;
  });
  // A row never ends with a space: libass and the preview then centre the same ink.
  return rows.map((row) => row.map((piece, index) => (index === row.length - 1 ? { ...piece, text: piece.text.replace(/\s+$/, "") } : piece)));
}

const upperIf = (c: MusicLayoutConfig) => (value: string) => (c.lyricsUppercase ? value.toUpperCase() : value);
/** Words with their trailing space (Latin), or characters (Japanese). */
function unitsOf(text: string): string[] {
  if (CJK_CHAR.test(text)) return [...text];
  return text.split(/(?<=\s)/).filter(Boolean);
}
const untimed = (text: string): Piece[] => unitsOf(text).map((unit) => ({ text: unit }));
/** One karaoke sweep over the line, split by character share over the units (the preview fills Latin lines this way too). */
function sweep(units: string[], start: number, end: number): Piece[] {
  const total = units.reduce((sum, unit) => sum + unit.length, 0) || 1;
  let at = start;
  return units.map((text) => {
    const next = at + ((end - start) * text.length) / total;
    const piece = { text, start: at, end: next };
    at = next;
    return piece;
  });
}
/** The main line's pieces: karaoke spans (romaji parts, word timings or one sweep), or untimed units. */
function mainPieces(c: MusicLayoutConfig, line: TimedLine, romajiKaraoke: boolean): Piece[] {
  const upper = upperIf(c);
  if (!c.lyricsKaraoke) return untimed(upper(line.text));
  const spans: KaraokeSpan[] | null = romajiKaraoke ? karaokeMainSpans(line) : null;
  if (spans) return spans.map((span) => ({ ...span, text: upper(span.text) }));
  const words = line.words ?? [];
  if (words.length) return words.map((word, index) => ({ start: word.start, end: word.end, text: upper(word.text) + (words[index + 1] && needsSpaceBetween(word.text, words[index + 1].text) ? " " : "") }));
  return sweep(unitsOf(upper(line.text)), line.start, line.end);
}
const romajiKaraokeOn = (c: MusicLayoutConfig, line: TimedLine) => c.lyricsKaraoke && c.lyricsKaraokeRomanized === true && c.lyricsShowRomanized && !!line.romanized?.trim();
function romajiPieces(c: MusicLayoutConfig, line: TimedLine): Piece[] {
  if (romajiKaraokeOn(c, line)) return karaokeRomajiSpans(line) ?? [];
  return untimed(line.romanized?.replace(/\s+/g, " ").trim() ?? "");
}

interface Group {
  rows: Piece[][];
  style: TextStyle;
  /** Unsung (or only) colour, sung colour, opacity. */
  color: string;
  highlight?: string;
  opacity?: number;
  /** Anchor: left edge (align left) or centre (align center), top of the first row. */
  x: number;
  top: number;
  align: "left" | "center";
  /** Karaoke clock origin (the event start). */
  from: number;
  karaoke: boolean;
}
const groupHeight = (group: Group) => group.rows.length * group.style.size;

/** ASS text of a group: `\q2` rows joined by `\N`, karaoke tags when timed. */
function groupAss(group: Group, fallback: string | undefined, motion: string): string {
  const { style } = group;
  const tags = `{\\an${group.align === "left" ? 7 : 8}${motion}\\q2\\fn${style.family}\\fs${style.size}\\b${style.bold ? 1 : 0}\\i${style.italic ? 1 : 0}\\bord0\\shad0`
    + `\\1c${toAssColor(group.karaoke ? group.highlight ?? group.color : group.color)}\\2c${toAssColor(group.color)}${group.opacity !== undefined && group.opacity < 1 ? `\\alpha&H${alphaHex(group.opacity)}&` : ""}}`;
  const text = (value: string) => withCjkFallback(escapeKeepSpace(value), fallback, style.family);
  if (!group.karaoke) return tags + group.rows.map((row) => text(row.map((piece) => piece.text).join(""))).join("\\N");
  const spans: Array<KaraokeSpan & { row: number; first: boolean }> = group.rows.flatMap((row, r) => row.map((piece, i) => ({ text: piece.text, start: piece.start ?? group.from, end: piece.end ?? group.from, row: r, first: i === 0 && r > 0 })));
  return tags + karaokeTags(spans, group.from, (span, index) => ({ before: spans[index].first ? "\\N" : "", text: text(span.text) }));
}

/** HTML of a group at `time` (export px); `shift` moves it down, `fade` multiplies its opacity. */
function groupHtml(group: Group, time: number, fallback: string | null, shift = 0, fade = 1): string {
  const font = lyricsFont(group.style.family);
  const cjkRuns = new RegExp(`${CJK_CHAR.source}+`, "g");
  const text = (value: string) => {
    const html = esc(value);
    return fallback ? html.replace(cjkRuns, (run) => `<span style="font-family:'${fallback}',sans-serif;font-size:${(lyricsFont(fallback).assEm / font.assEm).toFixed(4)}em">${run}</span>`) : html;
  };
  const rows = group.rows.map((row) => `<div style="height:${group.style.size}px;line-height:${group.style.size}px;white-space:pre">${row.map((piece) => group.karaoke ? karaokePiece(text(piece.text), spanFill({ text: piece.text, start: piece.start ?? group.from, end: piece.end ?? group.from }, time), group.color, group.highlight ?? group.color) : text(piece.text)).join("")}</div>`).join("");
  const opacity = (group.opacity ?? 1) * fade;
  const box = group.align === "left" ? `left:${group.x}px;text-align:left;` : `left:${group.x - 540}px;width:1080px;text-align:center;`;
  return `<div class="ml-lyrics-group" style="position:absolute;${box}top:${group.top}px;${shift ? `transform:translateY(${shift.toFixed(2)}px);` : ""}${opacity < 1 ? `opacity:${opacity.toFixed(3)};` : ""}font:${cssFont(group.style)};color:${group.color}">${rows}</div>`;
}

const fallbackFor = (family: string) => {
  const font = lyricsFont(family);
  return !font.japanese && font.family !== LYRICS_FONT_DEFAULT ? LYRICS_CJK_FALLBACK : undefined;
};

/** Big Lyrics: the line moves up into place (and the next one fades in) over this many seconds. */
export const BIG_LYRICS_MOVE = 0.3;
export const BIG_LYRICS_SHIFT = 80;

interface Scene { groups: Array<{ group: Group; fadeIn?: boolean; move?: boolean }>; boxes: Array<{ left: number; top: number; width: number; height: number; color: string }>; start: number; end: number }

/** Big Lyrics: line `index` on screen with its neighbours. */
function bigLyricsScene(c: MusicLayoutConfig, lines: TimedLine[], index: number, measure: MusicTextMeasure): Scene {
  const line = lines[index];
  const family = lyricsFont(c.lyricsFontFamily).family;
  const size = c.lyricsFontSize, small = Math.round(size * c.lyricsSecondaryScale), context = Math.round(size * c.contextScale);
  const maxWidth = 1080 - 2 * c.lyricsMarginH;
  const romajiKaraoke = romajiKaraokeOn(c, line);
  const groups: Group[] = [];
  const main: Group = { rows: breakPieces(mainPieces(c, line, romajiKaraoke), { family, size, bold: c.lyricsBold }, maxWidth, measure), style: { family, size, bold: c.lyricsBold }, color: c.lyricsTextColor, highlight: c.lyricsHighlightColor, x: 540, top: 0, align: "center", from: line.start, karaoke: c.lyricsKaraoke };
  groups.push(main);
  const gap = Math.round(small * 0.5);
  if (c.lyricsShowRomanized && line.romanized?.trim()) {
    const style = { family, size: small, bold: c.lyricsBold };
    groups.push({ rows: breakPieces(romajiPieces(c, line), style, maxWidth, measure), style, color: c.lyricsRomajiColor, highlight: c.lyricsHighlightColor, x: 540, top: 0, align: "center", from: line.start, karaoke: romajiKaraoke });
  }
  if (c.lyricsShowTranslation && line.translation?.trim()) {
    const style = { family, size: small, bold: false };
    groups.push({ rows: breakPieces(untimed(line.translation.trim()), style, maxWidth, measure), style, color: c.lyricsSecondaryColor, x: 540, top: 0, align: "center", from: line.start, karaoke: false });
  }
  const height = groups.reduce((sum, group, i) => sum + groupHeight(group) + (i ? gap : 0), 0);
  let top = Math.round(c.lyricsY - height / 2);
  for (const group of groups) { group.top = top; top += groupHeight(group) + gap; }
  const blockTop = groups[0].top, blockBottom = top - gap;
  const scene: Scene = { groups: groups.map((group) => ({ group, move: true })), boxes: [], start: line.start, end: line.end };
  const contextGroup = (other: TimedLine): Group => {
    const style = { family, size: context, bold: c.lyricsBold };
    return { rows: breakPieces(untimed(upperIf(c)(other.text)), style, maxWidth, measure), style, color: c.lyricsTextColor, opacity: c.contextOpacity, x: 540, top: 0, align: "center", from: line.start, karaoke: false };
  };
  if (lines[index - 1]) {
    const prev = contextGroup(lines[index - 1]);
    prev.top = blockTop - c.contextGap - groupHeight(prev);
    scene.groups.push({ group: prev, move: true });
  }
  if (lines[index + 1]) {
    const next = contextGroup(lines[index + 1]);
    next.top = blockBottom + c.contextGap;
    scene.groups.push({ group: next, move: true, fadeIn: true });
  }
  return scene;
}

/** Lyric Meaning: the line, its romaji, and its meaning in highlight boxes, left aligned. */
export const MEANING_BOX = { padX: 20, padY: 10, radius: 12, gap: 8 } as const;
function meaningScene(c: MusicLayoutConfig, line: TimedLine, measure: MusicTextMeasure): Scene {
  const family = lyricsFont(c.lyricsFontFamily).family;
  const size = c.lyricsFontSize, romajiSize = Math.round(size * c.lyricsSecondaryScale), meaningSize = Math.round(size * c.translationScale);
  const x = c.lyricsMarginH, maxWidth = 1080 - 2 * c.lyricsMarginH;
  const romajiKaraoke = romajiKaraokeOn(c, line);
  const scene: Scene = { groups: [], boxes: [], start: line.start, end: line.end };
  let top = Math.round(c.lyricsY);
  const main: Group = { rows: breakPieces(mainPieces(c, line, romajiKaraoke), { family, size, bold: c.lyricsBold }, maxWidth, measure), style: { family, size, bold: c.lyricsBold }, color: c.lyricsTextColor, highlight: c.lyricsHighlightColor, x, top, align: "left", from: line.start, karaoke: c.lyricsKaraoke };
  scene.groups.push({ group: main });
  top += groupHeight(main);
  if (c.lyricsShowRomanized && line.romanized?.trim()) {
    const style = { family, size: romajiSize, bold: false };
    top += Math.round(romajiSize * 0.3);
    const romaji: Group = { rows: breakPieces(romajiPieces(c, line), style, maxWidth, measure), style, color: c.lyricsRomajiColor, highlight: c.lyricsHighlightColor, x, top, align: "left", from: line.start, karaoke: romajiKaraoke };
    scene.groups.push({ group: romaji });
    top += groupHeight(romaji);
  }
  if (c.lyricsShowTranslation && line.translation?.trim()) {
    const style = { family, size: meaningSize, bold: true };
    const font = cssFont(style);
    top += Math.round(meaningSize * 0.45) + MEANING_BOX.padY;
    const rows = breakPieces(untimed(`"${line.translation.trim()}"`), style, maxWidth - 2 * MEANING_BOX.padX, measure);
    for (const row of rows) {
      const text = row.map((piece) => piece.text).join("");
      scene.boxes.push({ left: x, top: top - MEANING_BOX.padY, width: Math.ceil(measure(text, font)) + 2 * MEANING_BOX.padX, height: meaningSize + 2 * MEANING_BOX.padY, color: c.accentColor });
      scene.groups.push({ group: { rows: [row], style, color: c.lyricsSecondaryColor, x: x + MEANING_BOX.padX, top, align: "left", from: line.start, karaoke: false } });
      top += meaningSize + 2 * MEANING_BOX.padY + MEANING_BOX.gap;
    }
  }
  return scene;
}

/** A rounded rectangle as an ASS drawing (`\p1`), top-left at its \pos with `\an7`. */
export function roundedRectDrawing(width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height / 2), k = Number((r * 0.4477).toFixed(2));
  const w = width, h = height;
  return `m ${r} 0 l ${w - r} 0 b ${w - k} 0 ${w} ${k} ${w} ${r} l ${w} ${h - r} b ${w} ${h - k} ${w - k} ${h} ${w - r} ${h} l ${r} ${h} b ${k} ${h} 0 ${h - k} 0 ${h - r} l 0 ${r} b 0 ${k} ${k} 0 ${r} 0`;
}

function scenesFor(c: MusicLayoutConfig, lines: TimedLine[], measure: MusicTextMeasure): Scene[] {
  const kind = musicLayoutKind(c);
  if (kind === "big-lyrics") return lines.map((_, index) => bigLyricsScene(c, lines, index, measure));
  if (kind === "lyric-meaning") return lines.map((line) => meaningScene(c, line, measure));
  return [];
}

// ---------------------------------------------------------------------------------------------
// Entry points

/**
 * The ASS document for a render (lines already cut to the clip, see effectiveLyricLines), or null
 * when there is nothing to burn in.
 */
export function musicLayoutAssDocument(config: MusicLayoutConfig, duration: number, measure: MusicTextMeasure = estimateMeasure): string | null {
  const c = resolveMusicLayout(config);
  const kind = musicLayoutKind(c);
  const lines = c.lyricsVisible ? effectiveLyricLines(c, duration) : [];
  const extra: string[] = [];
  if (kind === "now-playing" && c.showProgress) {
    // The player's elapsed time, one event per second (the total is in the overlay).
    const player = nowPlayingPlayer(c);
    const tags = `{\\an7\\pos(${player.track.left},${player.timeTop})\\q2\\fnInter\\fs${player.timeSize}\\b0\\i0\\bord0\\shad0\\1c${toAssColor(c.textColor)}\\1a&H${alphaHex(0.73)}&}`;
    for (let second = 0; second < duration; second++) extra.push(`Dialogue: 2,${toAssTime(second)},${toAssTime(Math.min(duration, second + 1))},Default,,0,0,0,,${tags}${escapeAssText(clockTime(second))}`);
  }
  if (kind === "big-lyrics" || kind === "lyric-meaning") {
    const fallback = fallbackFor(c.lyricsFontFamily);
    for (const scene of scenesFor(c, lines, measure)) {
      for (const box of scene.boxes) extra.push(`Dialogue: 0,${toAssTime(scene.start)},${toAssTime(scene.end)},Default,,0,0,0,,{\\an7\\pos(${box.left},${box.top})\\bord0\\shad0\\1c${toAssColor(box.color)}\\p1}${roundedRectDrawing(box.width, box.height, MEANING_BOX.radius)}{\\p0}`);
      for (const { group, move, fadeIn } of scene.groups) {
        const motion = move ? `\\move(${group.x},${group.top + BIG_LYRICS_SHIFT},${group.x},${group.top},0,${Math.round(BIG_LYRICS_MOVE * 1000)})${fadeIn ? `\\fad(${Math.round(BIG_LYRICS_MOVE * 1000)},0)` : ""}` : `\\pos(${group.x},${group.top})`;
        extra.push(`Dialogue: 1,${toAssTime(scene.start)},${toAssTime(scene.end)},Default,,0,0,0,,${groupAss(group, fallback, motion)}`);
      }
    }
    if (!extra.length) return null;
    return buildAssDocument([], musicLyricsAssStyle(c), musicLyricsAssOptions(c)) + extra.join("\n") + "\n";
  }
  if (!lines.length && !extra.length) return null;
  return buildAssDocument(lines, musicLyricsAssStyle(c), musicLyricsAssOptions(c)) + (extra.length ? extra.join("\n") + "\n" : "");
}

/** The lyric layer of the preview at `time` (lines from effectiveLyricLines), mirroring the ASS. */
export function musicLayoutLyricsHtml(config: MusicLayoutConfig, lines: TimedLine[], time: number, measure: MusicTextMeasure = estimateMeasure): string {
  const c = resolveMusicLayout(config);
  const kind = musicLayoutKind(c);
  if (!c.lyricsVisible) return "";
  if (kind !== "big-lyrics" && kind !== "lyric-meaning") return musicLyricsRowsBlockHtml(c, lines, time);
  const line = activeLyricLine(lines, time);
  if (!line) return "";
  const index = lines.lastIndexOf(line);
  const scene = kind === "big-lyrics" ? bigLyricsScene(c, lines, index, measure) : meaningScene(c, line, measure);
  const fallback = fallbackFor(c.lyricsFontFamily) ?? null;
  // libass \move and \fad: linear over BIG_LYRICS_MOVE from the event start.
  const progress = Math.min(1, Math.max(0, (time - scene.start) / BIG_LYRICS_MOVE));
  const boxes = scene.boxes.map((box) => `<div style="position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border-radius:${MEANING_BOX.radius}px;background:${box.color}"></div>`).join("");
  const groups = scene.groups.map(({ group, move, fadeIn }) => groupHtml(group, time, fallback, move ? BIG_LYRICS_SHIFT * (1 - progress) : 0, fadeIn ? progress : 1)).join("");
  return `<div id="music-lyrics" data-font="${esc(lyricsFont(c.lyricsFontFamily).family)}" style="position:absolute;inset:0">${boxes}${groups}</div>`;
}

/** Now Playing: the elapsed time as the preview draws it (libass draws it in the MP4). */
export function nowPlayingElapsedHtml(config: MusicLayoutConfig, time: number): string {
  const c = resolveMusicLayout(config);
  if (musicLayoutKind(c) !== "now-playing" || !c.showProgress) return "";
  const player = nowPlayingPlayer(c);
  return `<div style="position:absolute;left:${player.track.left}px;top:${player.timeTop}px;white-space:pre;font:400 ${Number((player.timeSize * ASS_INTER_EM).toFixed(2))}px/${player.timeSize}px Inter,sans-serif;color:${c.textColor};opacity:.73">${esc(clockTime(time))}</div>`;
}

/** Texts and fonts the custom lyric blocks measure for a render (the renderer measures them in Chromium first). */
export function musicLayoutMeasureRequests(config: MusicLayoutConfig, duration: number): Array<[string, string]> {
  const seen = new Map<string, [string, string]>();
  const record: MusicTextMeasure = (text, font) => { seen.set(`${font}\u0000${text}`, [text, font]); return estimateMeasure(text, font); };
  musicLayoutAssDocument(config, duration, record);
  return [...seen.values()];
}
/** A measure function from measured widths (falls back to the estimate for anything not measured). */
export function measureFromTable(table: Array<[string, string, number]>): MusicTextMeasure {
  const widths = new Map(table.map(([text, font, width]) => [`${font}\u0000${text}`, width]));
  return (text, font) => widths.get(`${font}\u0000${text}`) ?? estimateMeasure(text, font);
}
