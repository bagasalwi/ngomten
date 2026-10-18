/**
 * The page layouts a carousel can add ("Tambah halaman"), in gallery order. `seed` fills the new
 * page from the page it is added after, so a layout starts with that page's photo.
 */
export type SlideLayoutType = "textImage" | "fullImage";

export interface SlideLayout {
  type: SlideLayoutType;
  label: string;
  description: string;
  seed: (from: Record<string, any>) => Record<string, unknown>;
}

export const SLIDE_LAYOUTS: SlideLayout[] = [
  { type: "textImage", label: "Teks + foto", description: "Judul, isi, dan satu foto dengan gaya halaman ini.", seed: (from) => ({ badge: from.badge || "", heading: "", body: "", image: from.image || "", source: "" }) },
  { type: "fullImage", label: "Full image", description: "Foto penuh. Judul atau kredit bisa ditumpuk di atasnya.", seed: (from) => ({ image: from.image || "", cropX: 50, cropY: 50, overlay: "none", headline: "", source: "" }) },
];

/** Every slide type's name in the editor (filmstrip, headings). */
export const SLIDE_TYPE_LABELS: Record<string, string> = {
  cover: "Cover", textImage: "Teks + foto", fullImage: "Full image", quote: "Kutipan", closing: "Penutup",
};
