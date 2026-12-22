/** Bincang's templates (bincang.ts draws them). Imports only the other families' lists: editorial-designs.ts lists them. */
import { STIKER_REELS_COVER_IDS } from "./stiker-templates";
import { CAHAYA_REELS_COVER_IDS } from "./cahaya-templates";
import { ARCADE_REELS_COVER_IDS } from "./arcade-templates";
/**
 * The first six come from a redesign canvas made for a media brand; the rest ("foto" family, drawn by
 * bincang-foto.ts) from the Figma page "Template Foto Instagram" (file Fi5Fsh20gmc0W4bEe02APG, 14:2).
 */
export type BincangFotoLayout =
  | "berita-penuh" | "berita-atas" | "fakta-angka" | "fakta-gelembung" | "dulu-sekarang" | "carousel-foto"
  | "reels-review" | "reels-ngobrol" | "reels-kenapa";
export type BincangLayout = "kabar" | "kutipan" | "hottake" | "peringkat" | "versus" | "carousel" | BincangFotoLayout;

export const BINCANG_FOTO_LAYOUTS: readonly BincangFotoLayout[] = ["berita-penuh", "berita-atas", "fakta-angka", "fakta-gelembung", "dulu-sekarang", "carousel-foto", "reels-review", "reels-ngobrol", "reels-kenapa"];
export const BINCANG_LAYOUTS: readonly BincangLayout[] = ["kabar", "kutipan", "hottake", "peringkat", "versus", "carousel", ...BINCANG_FOTO_LAYOUTS];
export const isBincangFotoLayout = (layout: unknown): layout is BincangFotoLayout => BINCANG_FOTO_LAYOUTS.includes(layout as BincangFotoLayout);

/** Feed and carousel posts are 3:4; the Reels covers are 9:16 (the logo sits at y 320, clear of the app bar). */
export const BINCANG_DIMENSIONS = { width: 1080, height: 1440 } as const;
export const BINCANG_REELS_DIMENSIONS = { width: 1080, height: 1920 } as const;

type BincangTemplate = { id: string; slug: string; name: string; layout: BincangLayout; modes: readonly ("single" | "carousel")[]; dimensions: { width: number; height: number } };
const feed = (id: string, slug: string, name: string, layout: BincangLayout, modes: readonly ("single" | "carousel")[] = ["single"]): BincangTemplate => ({ id, slug, name, layout, modes, dimensions: BINCANG_DIMENSIONS });

export const BINCANG_TEMPLATES: ReadonlyArray<BincangTemplate> = [
  feed("tmpl_bincang_kabar", "bincang-kabar", "Bincang · Kabar kultur", "kabar"),
  feed("tmpl_bincang_kutipan", "bincang-kutipan", "Bincang · Kutipan", "kutipan"),
  feed("tmpl_bincang_hottake", "bincang-hottake", "Bincang · Hot take", "hottake"),
  feed("tmpl_bincang_peringkat", "bincang-peringkat", "Bincang · Peringkat", "peringkat"),
  feed("tmpl_bincang_versus", "bincang-versus", "Bincang · Versus", "versus"),
  feed("tmpl_bincang_carousel", "bincang-carousel", "Bincang · Carousel", "carousel", ["carousel"]),
  feed("tmpl_bincang_berita_penuh", "bincang-berita-penuh", "Bincang · Berita foto penuh", "berita-penuh"),
  feed("tmpl_bincang_berita_atas", "bincang-berita-atas", "Bincang · Berita foto atas", "berita-atas"),
  feed("tmpl_bincang_fakta_angka", "bincang-fakta-angka", "Bincang · Fakta + angka", "fakta-angka"),
  feed("tmpl_bincang_fakta_gelembung", "bincang-fakta-gelembung", "Bincang · Fakta foto gelembung", "fakta-gelembung"),
  feed("tmpl_bincang_dulu_sekarang", "bincang-dulu-sekarang", "Bincang · Dulu vs sekarang", "dulu-sekarang"),
  feed("tmpl_bincang_carousel_foto", "bincang-carousel-foto", "Bincang · Carousel foto", "carousel-foto", ["carousel"]),
  { id: "tmpl_bincang_reels_review", slug: "bincang-reels-review", name: "Bincang · Cover Reels review", layout: "reels-review", modes: ["single"], dimensions: BINCANG_REELS_DIMENSIONS },
  { id: "tmpl_bincang_reels_ngobrol", slug: "bincang-reels-ngobrol", name: "Bincang · Cover Reels ngobrol bareng", layout: "reels-ngobrol", modes: ["single"], dimensions: BINCANG_REELS_DIMENSIONS },
  { id: "tmpl_bincang_reels_kenapa", slug: "bincang-reels-kenapa", name: "Bincang · Cover Reels kenapa sih", layout: "reels-kenapa", modes: ["single"], dimensions: BINCANG_REELS_DIMENSIONS },
];

/** Bincang's Reels covers: designs for a video's cover (CoverPicker "Desain"), never an image or carousel post. */
export const BINCANG_REELS_COVER_IDS: readonly string[] = ["tmpl_bincang_reels_review", "tmpl_bincang_reels_ngobrol", "tmpl_bincang_reels_kenapa"];
export const isReelsCoverTemplate = (templateId: unknown): boolean => [BINCANG_REELS_COVER_IDS, STIKER_REELS_COVER_IDS, CAHAYA_REELS_COVER_IDS, ARCADE_REELS_COVER_IDS].some((ids) => ids.includes(String(templateId)));

export const bincangLayoutFor = (templateId?: string | null): BincangLayout | undefined =>
  BINCANG_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** A new carousel's pages: the canvas carousel ends with fakta seru and closing, the photo one with three items and the call. */
export function bincangCarouselSlides(layout: BincangLayout | undefined): ("cover" | "textImage" | "quote" | "closing")[] {
  if (layout === "carousel") return ["cover", "textImage", "textImage", "quote", "closing"];
  if (layout === "carousel-foto") return ["cover", "textImage", "textImage", "textImage", "closing"];
  return ["cover"];
}

/** Layouts a page of a Bincang carousel may take instead of the carousel's own (Reels covers excluded). */
export const BINCANG_PAGE_LAYOUTS: ReadonlyArray<{ id: BincangLayout; name: string }> = BINCANG_TEMPLATES
  .filter((template) => !template.layout.startsWith("reels-"))
  .map((template) => ({ id: template.layout, name: template.name.replace(/^Bincang · /, "") }));

/** Carousel foto items: the photo above the text, a full-bleed photo, or two photos side by side. */
export type BincangItemPhoto = "atas" | "penuh" | "dua";
export const BINCANG_ITEM_PHOTOS: Record<BincangItemPhoto, string> = { atas: "Foto atas", penuh: "Foto penuh", dua: "Dua foto" };
/** The page's own choice (content.nkPhoto), else atas → penuh → dua by position, like the Figma set. */
export function bincangItemPhoto(value: unknown, slideNumber?: number): BincangItemPhoto {
  if (value === "atas" || value === "penuh" || value === "dua") return value;
  return (["atas", "penuh", "dua"] as const)[Math.max(0, (slideNumber || 2) - 2) % 3];
}

/** Width ÷ height of a foto layout's photo frame (the editor's focus pad shows the real crop). */
export function bincangPhotoAspect(layout: BincangFotoLayout, slideType?: string, itemPhoto?: BincangItemPhoto): number {
  if (layout === "carousel-foto") {
    if (slideType === "closing") return 559.52 / 538;
    if (slideType === "quote") return 920 / 884.6;
    if (slideType === "textImage") return itemPhoto === "dua" ? 536 / 960 : itemPhoto === "penuh" ? 1080 / 1440 : 1080 / 900;
    return 1080 / 1440;
  }
  const frames: Record<Exclude<BincangFotoLayout, "carousel-foto">, number> = {
    "berita-penuh": 1080 / 1440, "berita-atas": 1080 / 820, "fakta-angka": 1080 / 880, "fakta-gelembung": 920 / 884.6, "dulu-sekarang": 1080 / 716,
    "reels-review": 1080 / 1920, "reels-ngobrol": 799.76 / 769, "reels-kenapa": 1080 / 1060,
  };
  return frames[layout];
}

/**
 * The title's size (px on the 1080 canvas) each frame was drawn with; 0 = the page has no title
 * (Dulu vs sekarang only has photo labels). The editor's "Ukuran judul" starts here.
 */
export function bincangHeadlineSize(layout: BincangLayout, slideType?: string, itemPhoto?: BincangItemPhoto): number {
  // The extra pages (bincang-pages.ts) keep their own size whatever the page's layout.
  if (slideType && slideType in BINCANG_PAGE_TITLE_PX) return BINCANG_PAGE_TITLE_PX[slideType];
  const page = slideType === "quote" || slideType === "closing" || slideType === "cover" || !slideType ? slideType || "cover" : "item";
  if (layout === "carousel") return page === "cover" ? 148 : page === "item" ? 101 : page === "quote" ? 121 : 135;
  if (layout === "carousel-foto") return page === "cover" || page === "closing" ? 96 : page === "quote" ? 56 : 72;
  const sizes: Record<Exclude<BincangLayout, "carousel" | "carousel-foto">, number> = {
    kabar: 95, kutipan: 115, hottake: 155, peringkat: 101, versus: 115,
    "berita-penuh": 84, "berita-atas": 80, "fakta-angka": 56, "fakta-gelembung": 56, "dulu-sekarang": 0,
    "reels-review": 110, "reels-ngobrol": 110, "reels-kenapa": 96,
  };
  void itemPhoto;
  return sizes[layout];
}

/** Title sizes of the extra pages in Bincang's look (bincang-pages.ts); Gambar saja has no title. */
export const BINCANG_PAGE_TITLE_PX: Record<string, number> = {
  photos: 0, textPhotos: 64, eventRecap: 72, product: 72, eventCover: 96, eventMoment: 64, eventStats: 80, eventSpotlight: 96, eventRundown: 80,
};

/** The page's own title size (headline.fontSize, set in the editor), else the frame's. */
export function bincangTitlePx(style: Record<string, any> | undefined, fallback: number): number {
  const value = Number(style?.headline?.fontSize);
  return Number.isFinite(value) && value >= 10 && value <= 300 ? value : fallback;
}

/** Top-right label colour: auto keeps each Figma frame's own; the rest follow the pillar. */
export type BincangLabel = "auto" | "kunyit" | "jambu" | "merah" | "krem";
export const BINCANG_LABEL_COLORS: Record<BincangLabel, string> = { auto: "Ikuti template", kunyit: "Kunyit", jambu: "Jambu", merah: "Merah cabai", krem: "Krem" };

/**
 * Editor field names for the foto layouts' single page (badge, title, subtitle on the cover;
 * heading/body on items; cta/handle on the call). Empty strings hide the field's meaning: it is unused.
 */
export const BINCANG_FIELD_LABELS: Partial<Record<BincangFotoLayout, { badge: string; title: string; subtitle: string; badgePlaceholder?: string; subtitlePlaceholder?: string }>> = {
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


export interface BincangPalette {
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

export const BINCANG_PALETTES: Record<"sambal" | "semangka" | "senja", BincangPalette> = {
  sambal: { name: "Sambal", utama: "#D8261F", onUtama: "#FFF1E3", accentOnUtama: "#FFC83D", krem: "#FFF1E3", arang: "#1C1210", accentOnArang: "#FF4D3D", sorot: "#FFB3C1", label: "#FFC83D", labelText: "#1C1210", muted: "#3D2924" },
  semangka: { name: "Semangka", utama: "#FF4D5E", onUtama: "#1C1210", accentOnUtama: "#FFF4EA", krem: "#FFF4EA", arang: "#1C1210", accentOnArang: "#FF4D5E", sorot: "#FFD1D6", label: "#1F6B4A", labelText: "#FFF4EA", muted: "#3B2A2A" },
  senja: { name: "Senja", utama: "#FF5A36", onUtama: "#2A1036", accentOnUtama: "#FFF0E0", krem: "#FFF0E0", arang: "#2A1036", accentOnArang: "#FF5A36", sorot: "#FFC2A8", label: "#C81F66", labelText: "#FFF0E0", muted: "#4A2C55" },
};
export type BincangPaletteId = keyof typeof BINCANG_PALETTES;

/** The page's title face: the template's own, or one of the brand faces. */
export type BincangTitleFont = "auto" | "bricolage" | "garamond" | "inter";
export const BINCANG_TITLE_FONTS: Record<BincangTitleFont, string> = { auto: "Bawaan template", bricolage: "Bricolage Grotesque (tebal)", garamond: "EB Garamond (miring)", inter: "Inter" };
/** Photo size range (% of the frame's own height) for pages whose photo sits above the text. */
export const BINCANG_PHOTO_SIZE = { min: 50, max: 140 } as const;

export interface BincangStyle { palette: BincangPaletteId; logo: "ikon" | "teks"; autoFit: boolean; label: BincangLabel; titleFont: BincangTitleFont; photoSize: number }

export function resolveBincangStyle(style: Record<string, any> | undefined): BincangStyle {
  const value = style || {};
  return {
    palette: value.nkPalette in BINCANG_PALETTES ? value.nkPalette : "sambal",
    logo: value.nkLogo === "teks" ? "teks" : "ikon",
    autoFit: value.headline?.autoFit !== false,
    label: value.nkLabel in BINCANG_LABEL_COLORS ? value.nkLabel : "auto",
    titleFont: value.nkTitleFont in BINCANG_TITLE_FONTS ? value.nkTitleFont : "auto",
    photoSize: Number.isFinite(Number(value.nkPhotoSize)) ? Math.max(BINCANG_PHOTO_SIZE.min, Math.min(BINCANG_PHOTO_SIZE.max, Number(value.nkPhotoSize))) : 100,
  };
}

export function validateBincangStyle(value: Record<string, any>): string | null {
  if (value.nkPalette !== undefined && !(value.nkPalette in BINCANG_PALETTES)) return "Palet Bincang tidak dikenal.";
  if (value.nkLogo !== undefined && !["ikon", "teks"].includes(value.nkLogo)) return "Logo Bincang harus ikon atau teks.";
  if (value.nkLabel !== undefined && !(value.nkLabel in BINCANG_LABEL_COLORS)) return "Warna label Bincang tidak dikenal.";
  if (value.nkTitleFont !== undefined && !(value.nkTitleFont in BINCANG_TITLE_FONTS)) return "Font judul Bincang tidak dikenal.";
  if (value.nkPhotoSize !== undefined && (!Number.isFinite(Number(value.nkPhotoSize)) || Number(value.nkPhotoSize) < BINCANG_PHOTO_SIZE.min || Number(value.nkPhotoSize) > BINCANG_PHOTO_SIZE.max)) return `Ukuran foto ${BINCANG_PHOTO_SIZE.min}–${BINCANG_PHOTO_SIZE.max}%.`;
  if (value.nkLayout !== undefined && !BINCANG_LAYOUTS.includes(value.nkLayout)) return "Layout Bincang tidak dikenal.";
  return null;
}

/** The page's title face (nkTitleFont); "" keeps the template's. Both renderers use it. */
export function titleFontCss(font: BincangTitleFont, inter: string): string {
  if (font === "bricolage") return "h1,h1 strong,h1 em{font-family:'Bricolage Grotesque',sans-serif!important;font-style:normal!important;font-weight:800!important}h1 strong,h1 em{font-family:'EB Garamond',serif!important;font-style:italic!important;font-weight:500!important}";
  if (font === "garamond") return "h1,h1 strong,h1 em{font-family:'EB Garamond',serif!important;font-style:italic!important;font-weight:600!important;letter-spacing:-.01em!important}";
  if (font === "inter") return `h1,h1 strong,h1 em{font-family:${inter},Arial,sans-serif!important;font-style:normal!important;font-weight:700!important;letter-spacing:-.03em!important}`;
  return "";
}

/**
 * The logo slot of every Bincang design is drawn from the workspace name: the wordmark sets the
 * last word in the italic face with a full stop ("Ngobrolin Kultur" → "ngobrolin Kultur."), the
 * bubble holds the initials of the first two words ("nk"). A workspace without a name draws none.
 */
export function bincangMark(name: string | undefined): { lead: string; last: string; initials: string; label: string } {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lead: "", last: "", initials: "", label: "" };
  const last = words[words.length - 1];
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toLowerCase();
  return { lead: words.slice(0, -1).join(" ").toLowerCase(), last, initials, label: words.join(" ") };
}
