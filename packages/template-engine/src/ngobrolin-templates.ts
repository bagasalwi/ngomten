/** Ngobrolin Kultur's templates (ngobrolin.ts draws them). Imports only the import-free kit list: editorial-designs.ts lists them. */
import { MOKULTUR_KIT_REELS_COVER_IDS } from "./mokultur-kit-templates";
/**
 * The first six come from the "Redesign Ngobrolin Kultur" canvas; the rest ("foto" family, drawn by
 * ngobrolin-foto.ts) from the Figma page "Template Foto Instagram" (file Fi5Fsh20gmc0W4bEe02APG, 14:2).
 */
export type NgobrolinFotoLayout =
  | "berita-penuh" | "berita-atas" | "fakta-angka" | "fakta-gelembung" | "dulu-sekarang" | "carousel-foto"
  | "reels-review" | "reels-ngobrol" | "reels-kenapa";
export type NgobrolinLayout = "kabar" | "kutipan" | "hottake" | "peringkat" | "versus" | "carousel" | NgobrolinFotoLayout;

export const NGOBROLIN_FOTO_LAYOUTS: readonly NgobrolinFotoLayout[] = ["berita-penuh", "berita-atas", "fakta-angka", "fakta-gelembung", "dulu-sekarang", "carousel-foto", "reels-review", "reels-ngobrol", "reels-kenapa"];
export const NGOBROLIN_LAYOUTS: readonly NgobrolinLayout[] = ["kabar", "kutipan", "hottake", "peringkat", "versus", "carousel", ...NGOBROLIN_FOTO_LAYOUTS];
export const isNgobrolinFotoLayout = (layout: unknown): layout is NgobrolinFotoLayout => NGOBROLIN_FOTO_LAYOUTS.includes(layout as NgobrolinFotoLayout);

/** Feed and carousel posts are 3:4; the Reels covers are 9:16 (the logo sits at y 320, clear of the app bar). */
export const NGOBROLIN_DIMENSIONS = { width: 1080, height: 1440 } as const;
export const NGOBROLIN_REELS_DIMENSIONS = { width: 1080, height: 1920 } as const;

type NgobrolinTemplate = { id: string; slug: string; name: string; layout: NgobrolinLayout; modes: readonly ("single" | "carousel")[]; dimensions: { width: number; height: number } };
const feed = (id: string, slug: string, name: string, layout: NgobrolinLayout, modes: readonly ("single" | "carousel")[] = ["single"]): NgobrolinTemplate => ({ id, slug, name, layout, modes, dimensions: NGOBROLIN_DIMENSIONS });

export const NGOBROLIN_TEMPLATES: ReadonlyArray<NgobrolinTemplate> = [
  feed("tmpl_nk_kabar", "ngobrolin-kabar", "Ngobrolin · Kabar kultur", "kabar"),
  feed("tmpl_nk_kutipan", "ngobrolin-kutipan", "Ngobrolin · Kutipan", "kutipan"),
  feed("tmpl_nk_hottake", "ngobrolin-hottake", "Ngobrolin · Hot take", "hottake"),
  feed("tmpl_nk_peringkat", "ngobrolin-peringkat", "Ngobrolin · Peringkat", "peringkat"),
  feed("tmpl_nk_versus", "ngobrolin-versus", "Ngobrolin · Versus", "versus"),
  feed("tmpl_nk_carousel", "ngobrolin-carousel", "Ngobrolin · Carousel", "carousel", ["carousel"]),
  feed("tmpl_nk_berita_penuh", "ngobrolin-berita-penuh", "Ngobrolin · Berita foto penuh", "berita-penuh"),
  feed("tmpl_nk_berita_atas", "ngobrolin-berita-atas", "Ngobrolin · Berita foto atas", "berita-atas"),
  feed("tmpl_nk_fakta_angka", "ngobrolin-fakta-angka", "Ngobrolin · Fakta + angka", "fakta-angka"),
  feed("tmpl_nk_fakta_gelembung", "ngobrolin-fakta-gelembung", "Ngobrolin · Fakta foto gelembung", "fakta-gelembung"),
  feed("tmpl_nk_dulu_sekarang", "ngobrolin-dulu-sekarang", "Ngobrolin · Dulu vs sekarang", "dulu-sekarang"),
  feed("tmpl_nk_carousel_foto", "ngobrolin-carousel-foto", "Ngobrolin · Carousel foto", "carousel-foto", ["carousel"]),
  { id: "tmpl_nk_reels_review", slug: "ngobrolin-reels-review", name: "Ngobrolin · Cover Reels review", layout: "reels-review", modes: ["single"], dimensions: NGOBROLIN_REELS_DIMENSIONS },
  { id: "tmpl_nk_reels_ngobrol", slug: "ngobrolin-reels-ngobrol", name: "Ngobrolin · Cover Reels ngobrol bareng", layout: "reels-ngobrol", modes: ["single"], dimensions: NGOBROLIN_REELS_DIMENSIONS },
  { id: "tmpl_nk_reels_kenapa", slug: "ngobrolin-reels-kenapa", name: "Ngobrolin · Cover Reels kenapa sih", layout: "reels-kenapa", modes: ["single"], dimensions: NGOBROLIN_REELS_DIMENSIONS },
];

/** Ngobrolin's Reels covers: designs for a video's cover (CoverPicker "Desain"), never an image or carousel post. */
export const NGOBROLIN_REELS_COVER_IDS: readonly string[] = ["tmpl_nk_reels_review", "tmpl_nk_reels_ngobrol", "tmpl_nk_reels_kenapa"];
export const isReelsCoverTemplate = (templateId: unknown): boolean => NGOBROLIN_REELS_COVER_IDS.includes(String(templateId)) || MOKULTUR_KIT_REELS_COVER_IDS.includes(String(templateId));

export const ngobrolinLayoutFor = (templateId?: string | null): NgobrolinLayout | undefined =>
  NGOBROLIN_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** A new carousel's pages: the canvas carousel ends with fakta seru and closing, the photo one with three items and the call. */
export function ngobrolinCarouselSlides(layout: NgobrolinLayout | undefined): ("cover" | "textImage" | "quote" | "closing")[] {
  if (layout === "carousel") return ["cover", "textImage", "textImage", "quote", "closing"];
  if (layout === "carousel-foto") return ["cover", "textImage", "textImage", "textImage", "closing"];
  return ["cover"];
}

/** Layouts a page of a Ngobrolin carousel may take instead of the carousel's own (Reels covers excluded). */
export const NGOBROLIN_PAGE_LAYOUTS: ReadonlyArray<{ id: NgobrolinLayout; name: string }> = NGOBROLIN_TEMPLATES
  .filter((template) => !template.layout.startsWith("reels-"))
  .map((template) => ({ id: template.layout, name: template.name.replace(/^Ngobrolin · /, "") }));

/** Carousel foto items: the photo above the text, a full-bleed photo, or two photos side by side. */
export type NgobrolinItemPhoto = "atas" | "penuh" | "dua";
export const NGOBROLIN_ITEM_PHOTOS: Record<NgobrolinItemPhoto, string> = { atas: "Foto atas", penuh: "Foto penuh", dua: "Dua foto" };
/** The page's own choice (content.nkPhoto), else atas → penuh → dua by position, like the Figma set. */
export function ngobrolinItemPhoto(value: unknown, slideNumber?: number): NgobrolinItemPhoto {
  if (value === "atas" || value === "penuh" || value === "dua") return value;
  return (["atas", "penuh", "dua"] as const)[Math.max(0, (slideNumber || 2) - 2) % 3];
}

/** Width ÷ height of a foto layout's photo frame (the editor's focus pad shows the real crop). */
export function ngobrolinPhotoAspect(layout: NgobrolinFotoLayout, slideType?: string, itemPhoto?: NgobrolinItemPhoto): number {
  if (layout === "carousel-foto") {
    if (slideType === "closing") return 559.52 / 538;
    if (slideType === "quote") return 920 / 884.6;
    if (slideType === "textImage") return itemPhoto === "dua" ? 536 / 960 : itemPhoto === "penuh" ? 1080 / 1440 : 1080 / 900;
    return 1080 / 1440;
  }
  const frames: Record<Exclude<NgobrolinFotoLayout, "carousel-foto">, number> = {
    "berita-penuh": 1080 / 1440, "berita-atas": 1080 / 820, "fakta-angka": 1080 / 880, "fakta-gelembung": 920 / 884.6, "dulu-sekarang": 1080 / 716,
    "reels-review": 1080 / 1920, "reels-ngobrol": 799.76 / 769, "reels-kenapa": 1080 / 1060,
  };
  return frames[layout];
}

/**
 * The title's size (px on the 1080 canvas) each frame was drawn with; 0 = the page has no title
 * (Dulu vs sekarang only has photo labels). The editor's "Ukuran judul" starts here.
 */
export function ngobrolinHeadlineSize(layout: NgobrolinLayout, slideType?: string, itemPhoto?: NgobrolinItemPhoto): number {
  // The extra pages (ngobrolin-pages.ts) keep their own size whatever the page's layout.
  if (slideType && slideType in NGOBROLIN_PAGE_TITLE_PX) return NGOBROLIN_PAGE_TITLE_PX[slideType];
  const page = slideType === "quote" || slideType === "closing" || slideType === "cover" || !slideType ? slideType || "cover" : "item";
  if (layout === "carousel") return page === "cover" ? 148 : page === "item" ? 101 : page === "quote" ? 121 : 135;
  if (layout === "carousel-foto") return page === "cover" || page === "closing" ? 96 : page === "quote" ? 56 : 72;
  const sizes: Record<Exclude<NgobrolinLayout, "carousel" | "carousel-foto">, number> = {
    kabar: 95, kutipan: 115, hottake: 155, peringkat: 101, versus: 115,
    "berita-penuh": 84, "berita-atas": 80, "fakta-angka": 56, "fakta-gelembung": 56, "dulu-sekarang": 0,
    "reels-review": 110, "reels-ngobrol": 110, "reels-kenapa": 96,
  };
  void itemPhoto;
  return sizes[layout];
}

/** Title sizes of the extra pages in Ngobrolin's look (ngobrolin-pages.ts); Gambar saja has no title. */
export const NGOBROLIN_PAGE_TITLE_PX: Record<string, number> = {
  photos: 0, textPhotos: 64, eventRecap: 72, product: 72, eventCover: 96, eventMoment: 64, eventStats: 80, eventSpotlight: 96, eventRundown: 80,
};

/** The page's own title size (headline.fontSize, set in the editor), else the frame's. */
export function ngobrolinTitlePx(style: Record<string, any> | undefined, fallback: number): number {
  const value = Number(style?.headline?.fontSize);
  return Number.isFinite(value) && value >= 10 && value <= 300 ? value : fallback;
}

/** Top-right label colour: auto keeps each Figma frame's own; the rest follow the pillar. */
export type NgobrolinLabel = "auto" | "kunyit" | "jambu" | "merah" | "krem";
export const NGOBROLIN_LABEL_COLORS: Record<NgobrolinLabel, string> = { auto: "Ikuti template", kunyit: "Kunyit", jambu: "Jambu", merah: "Merah cabai", krem: "Krem" };

/**
 * Editor field names for the foto layouts' single page (badge, title, subtitle on the cover;
 * heading/body on items; cta/handle on the call). Empty strings hide the field's meaning: it is unused.
 */
export const NGOBROLIN_FIELD_LABELS: Partial<Record<NgobrolinFotoLayout, { badge: string; title: string; subtitle: string; badgePlaceholder?: string; subtitlePlaceholder?: string }>> = {
  "berita-penuh": { badge: "Baris atas (sumber atau pilar)", title: "Judul berita", subtitle: "", badgePlaceholder: "Contoh: Film · Variety" },
  "berita-atas": { badge: "Baris atas (tanggal · pilar)", title: "Judul berita", subtitle: "Ringkasan", badgePlaceholder: "Contoh: 22 Okt · Film" },
  "fakta-angka": { badge: "Label", title: "Fakta", subtitle: "Angka besar", badgePlaceholder: "FAKTA", subtitlePlaceholder: "Contoh: 87%" },
  "fakta-gelembung": { badge: "Label", title: "Fakta", subtitle: "Pembuka", badgePlaceholder: "FAKTA", subtitlePlaceholder: "Tahukah kamu?" },
  "dulu-sekarang": { badge: "Label", title: "Label foto atas", subtitle: "Label foto bawah", badgePlaceholder: "NOSTALGIA", subtitlePlaceholder: "Sekarang" },
  "carousel-foto": { badge: "Baris atas (pilar · jumlah)", title: "Judul cover", subtitle: "Ajakan geser", badgePlaceholder: "Contoh: Film · 5 rekomendasi", subtitlePlaceholder: "Geser →" },
  "reels-review": { badge: "Label pilar", title: "Judul", subtitle: "Judul film", badgePlaceholder: "FILM" },
  "reels-ngobrol": { badge: "Label", title: "Nama tamu", subtitle: "Topik", badgePlaceholder: "NGOBROL BARENG", subtitlePlaceholder: "soal [topik obrolan]" },
  "reels-kenapa": { badge: "Label", title: "Pertanyaan", subtitle: "", badgePlaceholder: "KENAPA SIH?" },
};


export interface NgobrolinPalette {
  name: string;
  /** Main colour (post grounds) and the text on it. */
  utama: string; onUtama: string;
  /** The italic word on the main colour. */
  accentOnUtama: string;
  krem: string; arang: string;
  /** The italic word on charcoal. */
  accentOnArang: string;
  /** Highlight ground (quotes, fakta seru). */
  sorot: string;
  /** Category labels and stickers, and their text. */
  label: string; labelText: string;
  /** Secondary text on light grounds. */
  muted: string;
}

export const NGOBROLIN_PALETTES: Record<"sambal" | "semangka" | "senja", NgobrolinPalette> = {
  sambal: { name: "Sambal", utama: "#D8261F", onUtama: "#FFF1E3", accentOnUtama: "#FFC83D", krem: "#FFF1E3", arang: "#1C1210", accentOnArang: "#FF4D3D", sorot: "#FFB3C1", label: "#FFC83D", labelText: "#1C1210", muted: "#3D2924" },
  semangka: { name: "Semangka", utama: "#FF4D5E", onUtama: "#1C1210", accentOnUtama: "#FFF4EA", krem: "#FFF4EA", arang: "#1C1210", accentOnArang: "#FF4D5E", sorot: "#FFD1D6", label: "#1F6B4A", labelText: "#FFF4EA", muted: "#3B2A2A" },
  senja: { name: "Senja", utama: "#FF5A36", onUtama: "#2A1036", accentOnUtama: "#FFF0E0", krem: "#FFF0E0", arang: "#2A1036", accentOnArang: "#FF5A36", sorot: "#FFC2A8", label: "#C81F66", labelText: "#FFF0E0", muted: "#4A2C55" },
};
export type NgobrolinPaletteId = keyof typeof NGOBROLIN_PALETTES;

/** The page's title face: the template's own, or one of the brand faces. */
export type NgobrolinTitleFont = "auto" | "bricolage" | "garamond" | "inter";
export const NGOBROLIN_TITLE_FONTS: Record<NgobrolinTitleFont, string> = { auto: "Bawaan template", bricolage: "Bricolage Grotesque (tebal)", garamond: "EB Garamond (miring)", inter: "Inter" };
/** Photo size range (% of the frame's own height) for pages whose photo sits above the text. */
export const NGOBROLIN_PHOTO_SIZE = { min: 50, max: 140 } as const;

export interface NgobrolinStyle { palette: NgobrolinPaletteId; logo: "ikon" | "teks"; autoFit: boolean; label: NgobrolinLabel; titleFont: NgobrolinTitleFont; photoSize: number }

export function resolveNgobrolinStyle(style: Record<string, any> | undefined): NgobrolinStyle {
  const value = style || {};
  return {
    palette: value.nkPalette in NGOBROLIN_PALETTES ? value.nkPalette : "sambal",
    logo: value.nkLogo === "teks" ? "teks" : "ikon",
    autoFit: value.headline?.autoFit !== false,
    label: value.nkLabel in NGOBROLIN_LABEL_COLORS ? value.nkLabel : "auto",
    titleFont: value.nkTitleFont in NGOBROLIN_TITLE_FONTS ? value.nkTitleFont : "auto",
    photoSize: Number.isFinite(Number(value.nkPhotoSize)) ? Math.max(NGOBROLIN_PHOTO_SIZE.min, Math.min(NGOBROLIN_PHOTO_SIZE.max, Number(value.nkPhotoSize))) : 100,
  };
}

export function validateNgobrolinStyle(value: Record<string, any>): string | null {
  if (value.nkPalette !== undefined && !(value.nkPalette in NGOBROLIN_PALETTES)) return "Palet Ngobrolin tidak dikenal.";
  if (value.nkLogo !== undefined && !["ikon", "teks"].includes(value.nkLogo)) return "Logo Ngobrolin harus ikon atau teks.";
  if (value.nkLabel !== undefined && !(value.nkLabel in NGOBROLIN_LABEL_COLORS)) return "Warna label Ngobrolin tidak dikenal.";
  if (value.nkTitleFont !== undefined && !(value.nkTitleFont in NGOBROLIN_TITLE_FONTS)) return "Font judul Ngobrolin tidak dikenal.";
  if (value.nkPhotoSize !== undefined && (!Number.isFinite(Number(value.nkPhotoSize)) || Number(value.nkPhotoSize) < NGOBROLIN_PHOTO_SIZE.min || Number(value.nkPhotoSize) > NGOBROLIN_PHOTO_SIZE.max)) return `Ukuran foto ${NGOBROLIN_PHOTO_SIZE.min}–${NGOBROLIN_PHOTO_SIZE.max}%.`;
  if (value.nkLayout !== undefined && !NGOBROLIN_LAYOUTS.includes(value.nkLayout)) return "Layout Ngobrolin tidak dikenal.";
  return null;
}

/** The page's title face (nkTitleFont); "" keeps the template's. Both renderers use it. */
export function titleFontCss(font: NgobrolinTitleFont, inter: string): string {
  if (font === "bricolage") return "h1,h1 strong,h1 em{font-family:'Bricolage Grotesque',sans-serif!important;font-style:normal!important;font-weight:800!important}h1 strong,h1 em{font-family:'EB Garamond',serif!important;font-style:italic!important;font-weight:500!important}";
  if (font === "garamond") return "h1,h1 strong,h1 em{font-family:'EB Garamond',serif!important;font-style:italic!important;font-weight:600!important;letter-spacing:-.01em!important}";
  if (font === "inter") return `h1,h1 strong,h1 em{font-family:${inter},Arial,sans-serif!important;font-style:normal!important;font-weight:700!important;letter-spacing:-.03em!important}`;
  return "";
}

