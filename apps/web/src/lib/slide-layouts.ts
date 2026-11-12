/**
 * The page layouts a carousel can add ("Tambah halaman"), in gallery order. `seed` fills the new
 * page from the page it is added after, so a layout starts with that page's photo. The gallery
 * shows a layout only when the output's template lists its type (templateRegistry slideTypes).
 */
export type SlideLayoutType = "textImage" | "fullImage" | "twoImage" | "grid4" | "imageCaption" | "quote" | "textOnly" | "closing" | "photos" | "textPhotos" | "product"
  | "eventCover" | "eventMoment" | "eventStats" | "eventSpotlight" | "eventRundown" | "eventRecap";

export interface SlideLayout {
  type: SlideLayoutType;
  label: string;
  description: string;
  seed: (from: Record<string, any>) => Record<string, unknown>;
  /** A heading the gallery groups the layout under ("Event"); none = the general layouts first. */
  group?: string;
}

export const SLIDE_LAYOUTS: SlideLayout[] = [
  { type: "textImage", label: "Teks + foto", description: "Judul, isi, dan satu foto dengan gaya halaman ini.", seed: (from) => ({ badge: from.badge || "", heading: "", body: "", image: from.image || "", source: "" }) },
  { type: "fullImage", label: "Gambar penuh", description: "Satu gambar memenuhi halaman. Judul atau kredit bisa ditumpuk di atasnya.", seed: (from) => ({ image: from.image || "", cropX: 50, cropY: 50, overlay: "none", headline: "", source: "" }) },
  { type: "twoImage", label: "Dua foto", description: "Dua foto atas–bawah dengan judul singkat.", seed: (from) => ({ badge: from.badge || "", heading: "", image: from.image || "", secondaryImage: "", source: "" }) },
  { type: "grid4", label: "Grid 4 foto", description: "Empat foto 2×2, cocok untuk galeri atau daftar.", seed: (from) => ({ badge: from.badge || "", heading: "", image: from.image || "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: "" }) },
  { type: "imageCaption", label: "Foto + caption", description: "Satu foto besar dengan keterangan di bawahnya.", seed: (from) => ({ heading: "", body: "", image: from.image || "", source: from.source || "" }) },
  { type: "quote", label: "Kutipan", description: "Kutipan besar dengan nama pembicara.", seed: () => ({ quote: "", author: "", note: "", image: "", source: "", pageLayout: true }) },
  { type: "textOnly", label: "Teks saja", description: "Judul dan paragraf atau poin, tanpa foto.", seed: (from) => ({ badge: from.badge || "", heading: "", body: "", source: "" }) },
  { type: "closing", label: "Penutup", description: "Logo, ajakan follow, dan akun media sosial.", seed: () => ({ cta: "Ikuti untuk kabar berikutnya", handle: "", pageLayout: true }) },
  // Kutipan + Gambar and Judul Foto (clean.ts): pictures that share the page, the line between them draggable.
  { type: "photos", label: "Gambar saja", description: "Satu atau dua gambar atas–bawah tanpa teks. Ukurannya bisa diseret.", seed: (from) => ({ image: from.image || "", secondaryImage: "", source: from.source || "" }) },
  { type: "product", label: "Produk", description: "Foto produk, nama, deskripsi singkat, dan harga (opsional).", seed: () => ({ badge: "", heading: "", body: "", productInfo: "", image: "", source: "" }) },
  // Event coverage (clean.ts event pages): the gallery shows them under "Event".
  { type: "eventCover", group: "Event", label: "Sampul event", description: "Foto, label Liputan, nama event, tanggal, dan lokasi.", seed: (from) => ({ badge: "Liputan", heading: "", eventDate: "", eventPlace: "", image: from.image || "", source: from.source || "" }) },
  { type: "eventRecap", group: "Event", label: "Rekap foto", description: "Foto-foto hasil event, seperti photo dump setelah konser. Sampai empat foto.", seed: (from) => ({ badge: "Rekap", heading: "", image: from.image || "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: from.source || "" }) },
  { type: "eventMoment", group: "Event", label: "Momen", description: "Foto dengan label jam atau tempat, lalu cerita singkat.", seed: (from) => ({ momentLabel: "", heading: "", image: from.image || "", source: from.source || "" }) },
  { type: "eventStats", group: "Event", label: "Angka event", description: "Sampai empat angka besar: pengunjung, booth, antrean.", seed: () => ({ badge: "", heading: "", stats: [{ value: "", label: "" }, { value: "", label: "" }], body: "", source: "" }) },
  { type: "eventSpotlight", group: "Event", label: "Sorotan", description: "Cosplayer atau tamu: foto potret, nama, keterangan, akun.", seed: () => ({ badge: "Cosplayer", heading: "", body: "", handle: "", image: "", source: "" }) },
  { type: "eventRundown", group: "Event", label: "Rundown", description: "Jadwal acara, satu baris per jam.", seed: () => ({ badge: "", heading: "", body: "", source: "" }) },
  { type: "textPhotos", label: "Teks + gambar", description: "Teks di atas, lalu satu sampai empat gambar.", seed: (from) => ({ badge: "", heading: "", image: from.image || "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: from.source || "" }) },
];

/** Every slide type's name in the editor (filmstrip, headings). */
export const SLIDE_TYPE_LABELS: Record<string, string> = {
  cover: "Cover", textImage: "Teks + foto", fullImage: "Gambar penuh", twoImage: "Dua foto", grid4: "Grid 4 foto",
  imageCaption: "Foto + caption", quote: "Kutipan", textOnly: "Teks saja", closing: "Penutup", photos: "Gambar saja", textPhotos: "Teks + gambar", product: "Produk",
  eventCover: "Sampul event", eventMoment: "Momen", eventStats: "Angka event", eventSpotlight: "Sorotan", eventRundown: "Rundown", eventRecap: "Rekap foto",
};
