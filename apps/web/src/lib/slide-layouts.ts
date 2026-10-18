/**
 * The page layouts a carousel can add ("Tambah halaman"), in gallery order. `seed` fills the new
 * page from the page it is added after, so a layout starts with that page's photo. `classicOnly`
 * layouts exist in Classic White alone (packages/template-engine/src/classic-layouts.ts).
 */
export type SlideLayoutType = "textImage" | "fullImage" | "twoImage" | "grid4" | "imageCaption" | "quote" | "textOnly" | "closing";

export interface SlideLayout {
  type: SlideLayoutType;
  label: string;
  description: string;
  classicOnly?: boolean;
  seed: (from: Record<string, any>) => Record<string, unknown>;
}

export const SLIDE_LAYOUTS: SlideLayout[] = [
  { type: "textImage", label: "Teks + foto", description: "Judul, isi, dan satu foto dengan gaya halaman ini.", seed: (from) => ({ badge: from.badge || "", heading: "", body: "", image: from.image || "", source: "" }) },
  { type: "fullImage", label: "Full image", description: "Foto penuh. Judul atau kredit bisa ditumpuk di atasnya.", seed: (from) => ({ image: from.image || "", cropX: 50, cropY: 50, overlay: "none", headline: "", source: "" }) },
  { type: "twoImage", label: "Dua foto", description: "Dua foto atas–bawah dengan judul singkat.", classicOnly: true, seed: (from) => ({ badge: from.badge || "", heading: "", image: from.image || "", secondaryImage: "", source: "" }) },
  { type: "grid4", label: "Grid 4 foto", description: "Empat foto 2×2, cocok untuk galeri atau daftar.", classicOnly: true, seed: (from) => ({ badge: from.badge || "", heading: "", image: from.image || "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: "" }) },
  { type: "imageCaption", label: "Foto + caption", description: "Satu foto besar dengan keterangan di bawahnya.", classicOnly: true, seed: (from) => ({ heading: "", body: "", image: from.image || "", source: from.source || "" }) },
  { type: "quote", label: "Kutipan", description: "Kutipan besar dengan nama pembicara.", classicOnly: true, seed: () => ({ quote: "", author: "", note: "", image: "", source: "" }) },
  { type: "textOnly", label: "Teks saja", description: "Judul dan paragraf atau poin, tanpa foto.", classicOnly: true, seed: (from) => ({ badge: from.badge || "", heading: "", body: "", source: "" }) },
  { type: "closing", label: "Penutup", description: "Logo, ajakan follow, dan akun media sosial.", classicOnly: true, seed: () => ({ cta: "Ikuti untuk kabar berikutnya", handle: "" }) },
];

/** Every slide type's name in the editor (filmstrip, headings). */
export const SLIDE_TYPE_LABELS: Record<string, string> = {
  cover: "Cover", textImage: "Teks + foto", fullImage: "Full image", twoImage: "Dua foto", grid4: "Grid 4 foto",
  imageCaption: "Foto + caption", quote: "Kutipan", textOnly: "Teks saja", closing: "Penutup",
};
