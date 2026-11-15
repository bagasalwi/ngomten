import { DRAG_THRESHOLD, type Box } from "./element-edit";

/**
 * The press-and-drag every template preview shares (Classic White, Reels Card, Music, Highlight,
 * the reels designs, Kutipan): a press on a drag layer keeps the pointer, stays a click until the
 * pointer has travelled DRAG_THRESHOLD export pixels, and from then on reports the travel in
 * export pixels. What the travel means (which config keys move, how far) is each design's own.
 */
export type Pressed<T> = T & { pointerId: number; x: number; y: number; scale: number; moved: boolean };
type PressDown = { pointerId: number; clientX: number; clientY: number; currentTarget?: unknown; preventDefault?: () => void };
type PressMove = { pointerId: number; clientX: number; clientY: number };

/** Starts a press on a `stage` that is `width` export pixels wide (and drawn scaled); the pressed element keeps the pointer. */
export function pressStart<T extends object>(event: PressDown, stage: { getBoundingClientRect(): { width: number } }, data: T, width = 1080): Pressed<T> {
  const target = event.currentTarget as { setPointerCapture?: (id: number) => void } | null | undefined;
  target?.setPointerCapture?.(event.pointerId);
  event.preventDefault?.();
  return { ...data, pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale: width / (stage.getBoundingClientRect().width || width), moved: false };
}

/** The pointer's travel since the press, in export pixels; null while it is still a click, or for another pointer. */
export function pressTravel(press: Pressed<object> | null | undefined, event: PressMove): { dx: number; dy: number } | null {
  if (!press || event.pointerId !== press.pointerId) return null;
  const dx = (event.clientX - press.x) * press.scale, dy = (event.clientY - press.y) * press.scale;
  if (!press.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return null;
  press.moved = true;
  return { dx, dy };
}

/** Whether a box's middle sits on the frame's centre line (positions are rounded, so within a pixel and a half). */
export const onCentreLine = (box: Box | null | undefined, width = 1080) => !!box && Math.abs(box.left + box.width / 2 - width / 2) < 1.5;
