/**
 * Page style keys of the designs that draw their own look (clean.ts, stiker.ts) and still let
 * a person change everything: where an element sits (elementOffsets), how big the picture is
 * (mediaSize), the picture's frame (mediaBorder), whether the category shows (categoryVisible) and
 * the kit's own rubrik name (mkRubrikName). No imports: editorial-style.ts validates with these.
 */
export type ElementOffsetPart = "logo" | "category" | "text" | "source" | "media";
export const ELEMENT_OFFSET_PARTS: readonly ElementOffsetPart[] = ["logo", "category", "text", "source", "media"];
/** Labels for the editor's position rows. */
export const ELEMENT_OFFSET_LABELS: Record<ElementOffsetPart, string> = { logo: "Logo", category: "Kategori", text: "Blok teks", source: "Sumber", media: "Gambar" };
/** Export pixels an element may move from its place, either way. */
export const ELEMENT_OFFSET_LIMIT = 1080;
/** Picture size, percent of the design's own size. */
export const MEDIA_SIZE = { min: 50, max: 150, fallback: 100 } as const;
/** Frame line width around pictures, export px. */
export const MEDIA_BORDER = { min: 0, max: 20 } as const;
export const RUBRIK_NAME_MAX = 32;
/** The largest title (px) of the designs with a thin or pixel title (cahaya.ts, arcade.ts); the others stop at 140. */
export const TITLE_SIZE_LIMIT = 220;

const finite = (value: unknown) => Number.isFinite(Number(value));

/** An element's offset in export pixels ({0, 0} when it was never moved). */
export function elementOffset(style: Record<string, any> | undefined, part: ElementOffsetPart): { x: number; y: number } {
  const raw = style?.elementOffsets?.[part];
  const pick = (value: unknown) => (finite(value) ? Math.max(-ELEMENT_OFFSET_LIMIT, Math.min(ELEMENT_OFFSET_LIMIT, Math.round(Number(value)))) : 0);
  return { x: pick(raw?.x), y: pick(raw?.y) };
}

export function mediaSizeOf(style: Record<string, any> | undefined): number {
  const value = Number(style?.mediaSize);
  return Number.isFinite(value) ? Math.max(MEDIA_SIZE.min, Math.min(MEDIA_SIZE.max, value)) : MEDIA_SIZE.fallback;
}

/** An Indonesian message for a value these keys cannot take, else null. */
export function validateDesignOverrides(value: Record<string, any>): string | null {
  const offsets = value.elementOffsets;
  if (offsets !== undefined) {
    if (!offsets || typeof offsets !== "object" || Array.isArray(offsets)) return "Posisi elemen tidak valid.";
    for (const [part, point] of Object.entries(offsets)) {
      if (!(ELEMENT_OFFSET_PARTS as readonly string[]).includes(part)) return "Elemen tidak dikenal.";
      if (!point || typeof point !== "object") return "Posisi elemen tidak valid.";
      for (const axis of ["x", "y"] as const) {
        const v = (point as Record<string, unknown>)[axis];
        if (v !== undefined && (!finite(v) || Math.abs(Number(v)) > ELEMENT_OFFSET_LIMIT)) return `Geser ${part} maksimal ${ELEMENT_OFFSET_LIMIT} px.`;
      }
    }
  }
  if (value.mediaSize !== undefined && (!finite(value.mediaSize) || Number(value.mediaSize) < MEDIA_SIZE.min || Number(value.mediaSize) > MEDIA_SIZE.max)) return `Ukuran gambar harus ${MEDIA_SIZE.min}–${MEDIA_SIZE.max}%.`;
  if (value.mediaBorder !== undefined && (!finite(value.mediaBorder) || Number(value.mediaBorder) < MEDIA_BORDER.min || Number(value.mediaBorder) > MEDIA_BORDER.max)) return `Garis bingkai harus ${MEDIA_BORDER.min}–${MEDIA_BORDER.max} px.`;
  if (value.categoryVisible !== undefined && typeof value.categoryVisible !== "boolean") return "categoryVisible must be boolean";
  if (value.mkRubrikName !== undefined && (typeof value.mkRubrikName !== "string" || value.mkRubrikName.length > RUBRIK_NAME_MAX)) return `Nama rubrik maksimal ${RUBRIK_NAME_MAX} karakter.`;
  for (const key of ["chRubrikName", "arRubrikName"]) if (value[key] !== undefined && (typeof value[key] !== "string" || value[key].length > RUBRIK_NAME_MAX)) return `Nama rubrik maksimal ${RUBRIK_NAME_MAX} karakter.`;
  return null;
}
