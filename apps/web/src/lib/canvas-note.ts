/**
 * The short note a preview shows when a drag is not allowed: the template sets where the element
 * is, or lets it move one way only. Previews send it with `requestCanvasNote`; StudioShell shows
 * it over the preview for a few seconds.
 */
export const CANVAS_NOTE_EVENT = "studio-canvas-note";

/** A pull this long (export px) is a real try, not a wobble of the hand. */
const TRY = 30;

/**
 * The note for a drag of (dx, dy) export px on an element that moves along `axes` only: empty when
 * the drag is allowed, or not clearly along a way the element cannot go.
 */
export function axisNote(label: string, axes: { x?: boolean; y?: boolean }, dx: number, dy: number): string {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (axes.x && axes.y) return "";
  if (!axes.x && !axes.y) return Math.max(ax, ay) >= TRY ? `${label} tidak bisa digeser di sini: letaknya diatur template.` : "";
  if (axes.y) return ax >= TRY && ax > ay * 2 ? `${label} hanya bisa digeser naik atau turun.` : "";
  return ay >= TRY && ay > ax * 2 ? `${label} hanya bisa digeser ke kiri atau kanan.` : "";
}

const PARTS: Record<string, string> = { judul: "judul", kategori: "kategori", sumber: "sumber", teks: "teks", logo: "logo", footer: "footer", kartu: "kartu", media: "media", sisipan: "gambar" };

/** The note for a part of a design drawn in a frame, where nothing can be dragged (the part is named by its task). */
export function lockedNote(task: string): string {
  const name = PARTS[task];
  return name ? `Letak ${name} diatur template, jadi tidak bisa digeser. Pengaturannya ada di panel.` : "";
}

/** Asks the editor shell to show `text` over the preview (nothing for an empty text). */
export function requestCanvasNote(from: Element | null | undefined, text: string) {
  if (from && text) from.dispatchEvent(new CustomEvent(CANVAS_NOTE_EVENT, { bubbles: true, detail: text }));
}

/** A refusal in the design's own words (centred lyrics have no margin to drag), once the pull is a real try. */
export const refusalNote = (text: string, dx: number, dy: number) => (Math.max(Math.abs(dx), Math.abs(dy)) >= TRY ? text : "");

/** Shows a drag's note once for that drag (`press` remembers it). */
export function sayOnce(from: Element | null | undefined, press: { noted?: boolean }, text: string) {
  if (!text || press.noted) return;
  press.noted = true;
  requestCanvasNote(from, text);
}
