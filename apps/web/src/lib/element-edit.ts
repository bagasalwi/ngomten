import { writable, type Writable } from "svelte/store";

/**
 * Shared pieces for moving and resizing elements in a template preview (Highlight,
 * Classic White). Geometry is in export pixels; previews convert with 1080 / stage width.
 */
export type Box = { left: number; top: number; width: number; height: number };
export type SizeSpec = {
  key: string; label: string; min: number; max: number; step: number; unit: "px" | "%" | "×";
  /** The design's own size: the size is then shown in percent of it, as the panel's "Ukuran logo" is. */
  base?: number;
};

/** Snap to the canvas centre line when within this many export pixels. */
export const SNAP = 14;
/** Pointer travel (export px) before a press becomes a drag. */
export const DRAG_THRESHOLD = 4;

/** The selected element, shared by a preview (click) and its inspector (focus a field). */
export function createSelection<T extends string>(): Writable<T | null> {
  return writable<T | null>(null);
}

export const clampRound = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));
export const roundTo = (value: number, step: number) => Math.round(value / step) * step;
export const sizeClamp = (s: SizeSpec, v: number) => Number(Math.min(s.max, Math.max(s.min, roundTo(v, s.step))).toFixed(2));
export const displaySize = (s: SizeSpec | null, v: number) =>
  !s ? "" : s.base ? `${Math.round((v / s.base) * 100)}%` : s.unit === "×" ? `${v.toFixed(2)}×` : s.unit === "%" ? `${Math.round(v * 100)}%` : `${Math.round(v)} px`;

export function union(rects: Array<{ left: number; top: number; right: number; bottom: number }>): Box | null {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.left)), top = Math.min(...rects.map((r) => r.top));
  return { left, top, width: Math.max(...rects.map((r) => r.right)) - left, height: Math.max(...rects.map((r) => r.bottom)) - top };
}

/** Arrow-key nudge direction, or null for other keys. 10 px, or 1 px with Alt. */
export function nudgeStep(event: KeyboardEvent): [number, number] | null {
  const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
  if (!dir) return null;
  const step = event.altKey ? 1 : 10;
  return [dir[0] * step, dir[1] * step];
}
/** +/− (also = and _) on a focused element: 1, −1, or 0 for other keys. */
export const sizeKeyDirection = (event: KeyboardEvent): 1 | -1 | 0 =>
  event.key === "+" || event.key === "=" ? 1 : event.key === "-" || event.key === "_" ? -1 : 0;

/** A corner-handle resize in progress: the size follows the pointer's distance from the element's centre. */
export type CornerResize = { pointerId: number; cx: number; cy: number; startDist: number; from: number };
/** Starts a corner resize of `box` (export px in `stage`, which is drawn scaled) from size `from`. */
export function cornerResizeStart(event: PointerEvent, stage: HTMLElement, box: Box, from: number): CornerResize {
  const rect = stage.getBoundingClientRect();
  const k = rect.width / 1080;
  const cx = rect.left + (box.left + box.width / 2) * k, cy = rect.top + (box.top + box.height / 2) * k;
  return { pointerId: event.pointerId, cx, cy, startDist: Math.max(8, Math.hypot(event.clientX - cx, event.clientY - cy)), from };
}
/** The unclamped size for the pointer's current position. */
export const cornerResizeValue = (r: CornerResize, event: PointerEvent) => r.from * Math.hypot(event.clientX - r.cx, event.clientY - r.cy) / r.startDist;
