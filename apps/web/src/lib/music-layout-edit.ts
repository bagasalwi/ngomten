import { MUSIC_LAYOUT_FIELDS, musicLayoutMediaBox, musicLayoutParts, type MusicLayoutConfig, type MusicLayoutKind, type MusicLayoutPart, type MusicTextMeasure } from "@mokusocial/template-engine";
import { createSelection, sizeClamp, type Box, type SizeSpec } from "./element-edit";

/**
 * Select, move and resize for the music layouts' previews (MusicLayoutPreview). Every part moves
 * and sizes existing config keys (musicLayoutParts), so a drag only writes those keys and the
 * renderer draws the same thing.
 */
export const musicLayoutSelection = createSelection<string>();

const range = (kind: MusicLayoutKind, key: string) => {
  const field = MUSIC_LAYOUT_FIELDS[kind].find((f) => f.key === key);
  return { min: field?.min ?? -Infinity, max: field?.max ?? Infinity };
};
const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));

/** Which part a Media & Gaya group edits. */
export function musicLayoutPartForGroup(kind: MusicLayoutKind, group: string): string | null {
  if (group === "Logo") return "logo";
  if (group === "Lirik") return "lyrics";
  if (["Sampul", "Video", "Piringan", "Latar", "Media"].includes(group)) return "media";
  const byGroup: Record<string, string> = { Pemutar: "player", "Pil lagu": "pill", "Judul atas": "headline", Lagu: "title", "Judul vertikal": "tategaki", Kredit: kind === "anime-credit" ? "credits" : "", Judul: "header", Catatan: "note" };
  return byGroup[group] || null;
}

/** The size control of a part, in SelectionBar / element-edit terms. */
export const partSizeSpec = (part: MusicLayoutPart): SizeSpec => ({ ...part.size });

/**
 * The config patch for a part moved by (dx, dy) export px from `from` (its keys' values at the
 * start). The lyric band of the Music block moves its margin (from the bottom unless on top).
 */
export function musicLayoutDragPatch(kind: MusicLayoutKind, c: MusicLayoutConfig, part: MusicLayoutPart, from: Record<string, number>, dx: number, dy: number): Record<string, number> {
  const patch: Record<string, number> = {};
  if (part.x) {
    const r = range(kind, part.x);
    let x = clamp(from[part.x] + dx, r.min, r.max);
    if (Math.abs(x) < 14 && part.x !== "creditX") x = 0;
    patch[part.x] = x;
  }
  if (part.y) {
    const r = range(kind, part.y);
    const down = part.id === "lyrics" && part.y === "lyricsMarginV" ? c.lyricsPosition !== "top" : part.invertY;
    patch[part.y] = clamp(from[part.y] + (down ? -dy : dy), r.min, r.max);
  }
  return patch;
}

/** A pointer resize value: whole pixels (or the field's step), inside the range. */
export const musicLayoutResizeValue = (spec: SizeSpec, value: number) => sizeClamp({ ...spec, step: spec.unit === "px" ? 1 : 0.01 }, value);

/** The band the lyric block sits in, for selecting and dragging it. */
export function musicLayoutLyricsBox(kind: MusicLayoutKind, c: MusicLayoutConfig): Box {
  const size = Number(c.lyricsFontSize);
  if (kind === "big-lyrics") return { left: c.lyricsMarginH, top: Math.round(c.lyricsY - size), width: 1080 - 2 * c.lyricsMarginH, height: size * 2 };
  if (kind === "lyric-meaning") return { left: c.lyricsMarginH, top: c.lyricsY, width: 1080 - 2 * c.lyricsMarginH, height: Math.round(size * 2.4) };
  const height = Math.round(size * (1 + (c.lyricsShowRomanized || c.lyricsShowTranslation ? c.lyricsSecondaryScale * 2 : 0)));
  const top = c.lyricsPosition === "top" ? c.lyricsMarginV : c.lyricsPosition === "middle" ? Math.round(960 - height / 2) : 1920 - c.lyricsMarginV - height;
  return { left: c.lyricsMarginH, top, width: 1080 - 2 * c.lyricsMarginH, height };
}

export { musicLayoutMediaBox, musicLayoutParts };

/**
 * Text widths from a canvas in this document (the lyric fonts loaded by loadLyricsFonts), the same
 * measure the renderer takes in Chromium. A new one is made after fonts load (widths change).
 * Browser only.
 */
export function canvasMeasure(): MusicTextMeasure {
  const context = document.createElement("canvas").getContext("2d");
  const cache = new Map<string, number>();
  return (text, font) => {
    const key = `${font}\u0000${text}`;
    let width = cache.get(key);
    if (width === undefined && context) {
      context.font = font;
      width = context.measureText(text).width;
      cache.set(key, width);
    }
    return width ?? 0;
  };
}
