import { writable } from "svelte/store";
import { MUSIC_LYRICS_FIELDS, REELS_CARD_FIELDS } from "@ngomten/template-engine";
import { createSelection, sizeClamp, type Box, type SizeSpec } from "./element-edit";

/**
 * Select-to-resize for the card reels (Reels Card and Music). Both share the geometry: a card
 * anchored to the bottom, a logo row, and the video scaled about the canvas centre. Every size is an
 * existing config key the renderer already reads, so a resize only writes that key.
 */
/** The Reels Card's selectable layers; a Sisipan gambar selects as "insert:<its id>". */
export type ReelsCardPart = "card" | "logo" | "media" | `insert:${string}`;
export type MusicPart = "card" | "logo" | "media" | "lyrics";
export type CardReelsPart = MusicPart;

export const reelsCardSelection = createSelection<ReelsCardPart>();
export const musicSelection = createSelection<MusicPart>();
/** The Sisipan gambar panel asks the Reels Card preview to show a second ("Lihat"); the preview clears it. */
export const reelsPreviewSeek = writable<number | null>(null);
/** The preview's playhead in seconds (a new insert starts where the preview stands). */
export const reelsPreviewTime = writable(0);
export const insertPartId = (id: string): ReelsCardPart => `insert:${id}`;
export const insertIdOf = (part: string | null | undefined): string | null => (part && part.startsWith("insert:") ? part.slice(7) : null);
/** The size the selection bar edits for an insert: its width, kept on the canvas. */
export const insertSizeSpec = (insert: { x: number }): SizeSpec => ({ key: "width", label: "Sisipan", min: 80, max: Math.max(80, Math.min(1080, 1080 - Math.max(0, insert.x))), step: 10, unit: "px" });

/** Video scale range, as validateReelsCard and validateMusicLyrics check it. */
export const MEDIA_SCALE_RANGE = { min: 0.35, max: 2 } as const;

const field = (fields: Array<{ key: string; min?: number; max?: number }>, key: string) => {
  const f = fields.find((item) => item.key === key);
  if (!f || f.min === undefined || f.max === undefined) throw new Error(`No range for ${key}`);
  return { min: f.min, max: f.max };
};
/** −/+ steps (multiples of the field steps): 10 px for widths, 2 px for lyric text, 5% for the video. */
const SPECS = (fields: typeof REELS_CARD_FIELDS | typeof MUSIC_LYRICS_FIELDS): Record<CardReelsPart, SizeSpec> => ({
  card: { key: "cardWidth", label: "Kartu", ...field(fields, "cardWidth"), step: 10, unit: "px" },
  logo: { key: "logoWidth", label: "Logo", ...field(fields, "logoWidth"), step: 10, unit: "px", base: Number((fields as ReadonlyArray<{ key: string; default?: unknown }>).find((f) => f.key === "logoWidth")?.default) || undefined },
  media: { key: "mediaScale", label: "Video", ...MEDIA_SCALE_RANGE, step: 0.05, unit: "%" },
  lyrics: { key: "lyricsFontSize", label: "Lirik", ...(fields === MUSIC_LYRICS_FIELDS ? field(fields, "lyricsFontSize") : { min: 28, max: 120 }), step: 2, unit: "px" },
});
export const REELS_CARD_SIZES = SPECS(REELS_CARD_FIELDS);
export const MUSIC_SIZES = SPECS(MUSIC_LYRICS_FIELDS);
/** Pointer resizes snap to whole pixels (or 1% for the video); −/+ use the coarser spec step. */
const fineStep = (s: SizeSpec) => (s.unit === "%" ? 0.01 : 1);

/**
 * The size range for `part` in this config: the field range, narrowed so the card and the logo stay
 * on the canvas (validation rejects a card past the edges; the overflow check flags such a logo).
 * `logoAspect` is the logo row's height / width as drawn.
 */
export function cardReelsSizeSpec(sizes: Record<CardReelsPart, SizeSpec>, c: Record<string, any>, part: CardReelsPart, logoAspect = 0): SizeSpec {
  const s = sizes[part];
  if (part === "card") {
    const x = Number(c.cardX) || 0;
    const room = c.cardAlign === "left" ? 1080 - x : c.cardAlign === "right" ? 1080 + x : 1080 - 2 * Math.abs(x);
    const min = Math.max(s.min, Math.ceil((Number(c.cardPadding) || 0) * 2 + 100));
    return { ...s, min, max: Math.max(min, Math.min(s.max, Math.floor(room))) };
  }
  if (part === "logo") {
    const scale = Number(c.logoScale) || 1, x = Number(c.logoX) || 0;
    const room = c.logoPosition === "left" ? 1052 - x : c.logoPosition === "right" ? 1052 + x : 1080 - 2 * Math.abs(x);
    const tall = logoAspect > 0 ? (1920 - (Number(c.logoTop) || 0)) / logoAspect : Infinity;
    return { ...s, max: Math.max(s.min, Math.min(s.max, Math.floor(Math.min(room, tall) / scale))) };
  }
  return s;
}

/** The value a pointer resize lands on: whole pixels (1% for the video), inside the range. */
export const cardReelsDragValue = (s: SizeSpec, value: number) => sizeClamp({ ...s, step: fineStep(s) }, value);

/** −/+ one step from `current`, or null when already at that end of the range. */
export function cardReelsStepValue(s: SizeSpec, current: number, direction: 1 | -1): number | null {
  const from = Math.min(s.max, Math.max(s.min, current));
  const next = sizeClamp(s, from + direction * s.step);
  // Rounding to the step can land back on (or behind) the current value: move to the next step then.
  const moved = direction > 0 ? (next > from ? next : Math.min(s.max, Number((from + s.step).toFixed(2)))) : (next < from ? next : Math.max(s.min, Number((from - s.step).toFixed(2))));
  return moved === current ? null : moved;
}

/**
 * The video's drawn box in export pixels, as ffmpeg draws it: scaled to fit (contain, blur) or
 * fill (cover) a canvas-sized box times mediaScale, centred, then offset. Not clipped to the
 * canvas. `aspect` is the media's width / height.
 */
export function cardReelsMediaBox(c: Record<string, any>, aspect: number): Box {
  const scale = Number(c.mediaScale) || 1;
  const W = Math.round(1080 * scale / 2) * 2, H = Math.round(1920 * scale / 2) * 2;
  const wide = aspect > W / H;
  const cover = c.mediaFit === "cover";
  const width = cover === wide ? H * aspect : W, height = cover === wide ? H : W / aspect;
  return { left: (1080 - width) / 2 + (Number(c.mediaOffsetX) || 0), top: (1920 - height) / 2 + (Number(c.mediaOffsetY) || 0), width, height };
}

/** The part of a box that is on the canvas, or null when none is. */
export function onCanvas(b: Box): Box | null {
  const left = Math.max(0, b.left), top = Math.max(0, b.top);
  const right = Math.min(1080, b.left + b.width), bottom = Math.min(1920, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** Left edge of the logo row for a drawn width (same formula as the Reels Card and Music HTML). */
export const cardReelsLogoLeft = (c: Record<string, any>, width: number) =>
  (c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - width : (1080 - width) / 2) + (Number(c.logoX) || 0);

/** Which element an inspector group edits (Reels Card and Music field groups, and their sections). */
export function cardReelsPartForGroup(group: string): CardReelsPart {
  if (group === "Logo") return "logo";
  if (group === "Media" || group === "Bingkai video") return "media";
  if (group === "Lirik") return "lyrics";
  return "card";
}
/** Reels Card has no lyrics: its other groups (badge, headline, credit, footer) style the card. */
export const reelsCardPartForGroup = (group: string): ReelsCardPart => {
  const part = cardReelsPartForGroup(group);
  return part === "lyrics" ? "card" : part;
};

/** Width / height of a loaded image or video, or 0 before it has loaded. */
export const mediaAspectOf = (el: EventTarget | null): number => {
  const [w, h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [0, 0];
  return w && h ? w / h : 0;
};
