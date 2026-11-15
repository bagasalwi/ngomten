import { writable } from "svelte/store";

/**
 * Zoom of the editor's canvas (the preview in the content editors). 1 shows the whole design
 * ("Pas"); larger steps magnify it inside the same frame, which then scrolls. This device and
 * this visit only: it never changes the design or the render.
 */
export const PREVIEW_ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export const previewZoom = writable<number>(1);

/** One step in or out from `current`; a value between two steps goes to the next step that way. */
export function stepPreviewZoom(current: number, direction: 1 | -1): number {
  const steps = [...PREVIEW_ZOOM_STEPS];
  if (direction > 0) return steps.find((step) => step > current + 1e-6) ?? steps[steps.length - 1];
  return [...steps].reverse().find((step) => step < current - 1e-6) ?? steps[0];
}

/** "Pas" for the whole design, "150%" for a magnified one. */
export const zoomLabel = (zoom: number) => (zoom <= 1 ? "Pas" : `${Math.round(zoom * 100)}%`);

/**
 * Where to scroll the frame after its zoom changed, so the middle of what was in view stays in
 * the middle. `view` is the frame's scroll position and size; at zoom 1 the canvas fills it.
 */
export function panAfterZoom(view: { left: number; top: number; width: number; height: number }, from: number, to: number): { left: number; top: number } {
  const ratio = to / (from || 1);
  const place = (offset: number, size: number) => Math.round(Math.max(0, Math.min(size * to - size, (offset + size / 2) * ratio - size / 2)));
  return { left: place(view.left, view.width), top: place(view.top, view.height) };
}
