import {
  CLASSIC_WHITE_OFFSETS, CLASSIC_WHITE_OFFSET_LIMIT, CLASSIC_WHITE_SIZES, classicWhiteMediaBox, classicWhiteMediaOffsetX,
  classicWhiteMediaPatch, classicWhiteOffset, type ClassicWhitePart, classicWhiteFrame,
} from "@mokusocial/template-engine";
import { SNAP, createSelection, sizeClamp, type Box, type SizeSpec } from "$lib/element-edit";

/**
 * Moving and resizing Classic White elements in the editor. Every function returns a
 * config patch in export pixels; the preview, the size bar and the inspector all use these.
 */
export const classicWhiteSelection = createSelection<ClassicWhitePart>();

const CANVAS = { width: 1080 };

export const classicWhiteSizeSpec = (part: ClassicWhitePart): SizeSpec => {
  const s = CLASSIC_WHITE_SIZES[part];
  return { key: s.key, label: s.label, min: s.min, max: s.max, step: s.step, unit: s.unit };
};

/** The size value the renderer uses for this element (same fallbacks). */
export function classicWhiteSize(config: Record<string, any>, part: ClassicWhitePart): number {
  const s = CLASSIC_WHITE_SIZES[part];
  if (part === "media") return config.mediaScale !== undefined ? Number(config.mediaScale) : s.fallback;
  return Number(config[s.key]) || s.fallback;
}
/** What the size bar shows: video scales above the frame's cap look the same, so show the cap. */
export const classicWhiteShownSize = (config: Record<string, any>, part: ClassicWhitePart): number => {
  const value = classicWhiteSize(config, part);
  return part === "media" ? Math.min(value, CLASSIC_WHITE_SIZES.media.max) : value;
};

/** The element's current offset (the video's sideways offset as the renderer clamps it). */
export function classicWhiteOffsets(config: Record<string, any>, part: ClassicWhitePart): { x: number; y: number } {
  if (part === "media") return { x: classicWhiteMediaOffsetX(config, classicWhiteMediaBox(config).width), y: Math.round(Number(config.mediaOffsetY) || 0) };
  const [kx, ky] = CLASSIC_WHITE_OFFSETS[part];
  return { x: classicWhiteOffset(config, kx), y: classicWhiteOffset(config, ky) };
}

/** Clamp between lo and hi, but never away from where the element already is. */
const bounded = (v: number, lo: number, hi: number, from: number) => Math.min(Math.max(hi, from), Math.max(Math.min(lo, from), v));

/**
 * Patch after moving `part` by (dx, dy) export pixels from `from`. `box` is the element's box at
 * `from`; the element stays on the canvas. With `snap`, it snaps back to its normal position, or
 * its centre to the canvas centre line (the video snaps back to its default spot on either axis).
 * The video moves in 2 px steps so its
 * top edge lands on the same row in ffmpeg (yuv420 overlays use even coordinates).
 */
export function classicWhiteMovePatch(config: Record<string, any>, part: ClassicWhitePart, from: { x: number; y: number }, dx: number, dy: number, box: Box | null, snap: boolean): Record<string, number> {
  const b = part === "media" ? classicWhiteMediaBox(config) : box;
  let x = from.x + dx, y = from.y + dy;
  if (b) {
    // Snap back to the normal (centred) position first, else the box centre to the canvas centre.
    if (snap && part !== "media" && Math.abs(x) < SNAP) x = 0;
    else if (snap && part !== "media" && Math.abs(b.left + b.width / 2 + (x - from.x) - CANVAS.width / 2) < SNAP) x = from.x + (CANVAS.width / 2 - (b.left + b.width / 2));
    x = bounded(x, from.x - b.left, from.x + (CANVAS.width - b.left - b.width), from.x);
    y = bounded(y, from.y - b.top, from.y + (classicWhiteFrame(config).height - b.top - b.height), from.y);
  }
  x = Math.max(-CLASSIC_WHITE_OFFSET_LIMIT.x, Math.min(CLASSIC_WHITE_OFFSET_LIMIT.x, x));
  y = Math.max(-CLASSIC_WHITE_OFFSET_LIMIT.y, Math.min(CLASSIC_WHITE_OFFSET_LIMIT.y, y));
  if (part === "media") {
    let mediaOffsetX = Math.trunc(x / 2) * 2, mediaOffsetY = Math.trunc(y / 2) * 2;
    if (snap && Math.abs(mediaOffsetX) < SNAP) mediaOffsetX = 0;
    if (snap && Math.abs(mediaOffsetY) < SNAP) mediaOffsetY = 0;
    return classicWhiteMediaPatch(config, { mediaOffsetX, mediaOffsetY });
  }
  const [kx, ky] = CLASSIC_WHITE_OFFSETS[part];
  return { [kx]: Math.round(x), [ky]: Math.round(y) };
}

/** Patch that sets the element's size (clamped to its range); the video keeps the copy in place. */
export function classicWhiteSizePatch(config: Record<string, any>, part: ClassicWhitePart, value: number): Record<string, number> {
  const s = classicWhiteSizeSpec(part);
  const next = sizeClamp(s, value);
  return part === "media" ? classicWhiteMediaPatch(config, { mediaScale: next }) : { [s.key]: next };
}

/** −/+ one step, or null when already at the end of the range. */
export function classicWhiteStepPatch(config: Record<string, any>, part: ClassicWhitePart, direction: 1 | -1): Record<string, number> | null {
  const s = classicWhiteSizeSpec(part);
  const current = classicWhiteSize(config, part);
  const next = sizeClamp(s, sizeClamp(s, current) + direction * s.step);
  return next === current || next === sizeClamp(s, current) ? null : classicWhiteSizePatch(config, part, next);
}

/** Every element back at its normal position (sizes are kept). */
export function classicWhiteResetPositions(defaultMediaOffsetY = 0): Record<string, number> {
  const patch: Record<string, number> = {};
  for (const [kx, ky] of Object.values(CLASSIC_WHITE_OFFSETS)) { patch[kx] = 0; patch[ky] = 0; }
  patch.mediaOffsetY = defaultMediaOffsetY;
  return patch;
}
export const classicWhiteMoved = (config: Record<string, any>, defaultMediaOffsetY = 0): boolean =>
  Object.entries(classicWhiteResetPositions(defaultMediaOffsetY)).some(([key, value]) => Math.round(Number(config[key]) || 0) !== value);
