import { REELS_CAPTION_ZONE, type ReelsInsert } from "@mokusocial/template-engine";

/**
 * Ready sizes and places for a Sisipan gambar (Reels Card): one click sets the width, the place
 * and the frame. The picture, its time, its fade and its crop stay as they are. Every preset
 * keeps the picture clear of the logo row at the top (260 px) and of the caption zone at the
 * bottom, 40 px from the sides, like "Posisi cepat".
 */
export type InsertPresetId = "full" | "center" | "corner" | "sticker";
export const INSERT_PRESETS: ReadonlyArray<{ id: InsertPresetId; label: string; hint: string }> = [
  { id: "full", label: "Penuh", hint: "Selebar layar, di tengah" },
  { id: "center", label: "Kartu tengah", hint: "Ukuran sedang, di tengah" },
  { id: "corner", label: "Pojok kanan atas", hint: "Kecil, di bawah baris logo" },
  { id: "sticker", label: "Stiker kiri bawah", hint: "Kecil, tepat di atas area caption" },
];

const TOP = 260, SIDE = 40, FRAME = { width: 1080, height: 1920 };
const BOTTOM = FRAME.height - REELS_CAPTION_ZONE - 40;
const LOOK: Record<InsertPresetId, { width: number; radius: number }> = {
  full: { width: 1000, radius: 24 }, center: { width: 720, radius: 32 }, corner: { width: 340, radius: 20 }, sticker: { width: 300, radius: 16 },
};

/** The patch for a preset on a picture of ratio `aspect` (width / height; 4:3 when unknown). */
export function insertPresetPatch(id: InsertPresetId, aspect: number): Pick<ReelsInsert, "x" | "y" | "width" | "height" | "radius" | "shadow"> {
  const ratio = aspect > 0 && Number.isFinite(aspect) ? aspect : 4 / 3;
  const look = LOOK[id];
  // A tall picture is made narrower, so its whole height fits between the logo row and the caption.
  const width = Math.max(80, Math.min(look.width, Math.floor((BOTTOM - TOP) * ratio)));
  const height = Math.round(width / ratio);
  const middle = Math.round(TOP + (BOTTOM - TOP - height) / 2);
  const x = id === "corner" ? FRAME.width - SIDE - width : id === "sticker" ? SIDE : Math.round((FRAME.width - width) / 2);
  const y = id === "corner" ? TOP : id === "sticker" ? Math.max(TOP, BOTTOM - height) : middle;
  return { width, x, y, height: null, radius: look.radius, shadow: true };
}
