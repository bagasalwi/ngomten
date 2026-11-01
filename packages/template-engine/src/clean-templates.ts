/**
 * Mokultur's "clean" templates (clean.ts draws them), after two posts Bagas sent (24 Oct 2026):
 * Kutipan + Gambar (white page, a quote in Plus Jakarta Sans with **bold** phrases, one or two framed
 * pictures under it) and Judul Foto (a photo over the top, black below, a lead line and a very
 * large headline). Both 4:5 (1080 × 1350), with the workspace's logo top left. No imports:
 * editorial-designs.ts lists them.
 */
export type CleanLayout = "kutipan" | "judul-foto";
export const CLEAN_LAYOUTS: readonly CleanLayout[] = ["kutipan", "judul-foto"];

type CleanTemplate = { id: string; slug: string; name: string; layout: CleanLayout; modes: readonly ("single" | "carousel")[] };
export const CLEAN_TEMPLATES: ReadonlyArray<CleanTemplate> = [
  { id: "tmpl_mokultur_kutipan_gambar", slug: "mokultur-kutipan-gambar", name: "Kutipan + Gambar", layout: "kutipan", modes: ["single", "carousel"] },
  { id: "tmpl_mokultur_judul_foto", slug: "mokultur-judul-foto", name: "Judul Foto", layout: "judul-foto", modes: ["single", "carousel"] },
];

export const cleanLayoutFor = (templateId?: string | null): CleanLayout | undefined =>
  CLEAN_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** Editor labels of the cover's fields; "" hides a field. The category is optional (a tag above the text). */
export const CLEAN_FIELD_LABELS: Record<CleanLayout, { badge: string; title: string; subtitle: string; source: string; badgePlaceholder?: string; subtitlePlaceholder?: string; sourcePlaceholder?: string }> = {
  kutipan: { badge: "Kategori (opsional)", badgePlaceholder: "Contoh: Kata Mereka", title: "Kutipan", subtitle: "Keterangan di bawah gambar (opsional)", source: "Sumber gambar (opsional)", sourcePlaceholder: "Contoh: Star Trek: The Animated Series" },
  "judul-foto": { badge: "Kategori (opsional)", badgePlaceholder: "Contoh: Karier", title: "Judul", subtitle: "Kalimat pembuka", source: "Kredit foto", subtitlePlaceholder: "Belajar dari Gye Su-Jeong (Doctor X: Mafia in White)…", sourcePlaceholder: "Foto: Instagram/sbsdrama.official" },
};

/** Sample words for template pictures (bank, pickers). */
export const CLEAN_SAMPLES: Record<CleanLayout, { headline: string; summary: string; source: string }> = {
  kutipan: { headline: "Kalau **dekatnya gampang**, nanti **asingnya juga gampang.**", summary: "", source: "" },
  "judul-foto": { headline: "Punya Karier Bagus Gak Harus Cari Muka", summary: "Belajar dari tokoh favoritmu…", source: "Foto: Pemilik karya" },
};

export function validateCleanStyle(value: Record<string, any>): string | null {
  if (value.cleanLayout !== undefined && !(CLEAN_LAYOUTS as readonly string[]).includes(value.cleanLayout)) return "Tata letak tidak dikenal.";
  if (value.quoteMarks !== undefined && typeof value.quoteMarks !== "boolean") return "Tanda kutip harus aktif atau mati.";
  return null;
}

/**
 * Picture pages a clean carousel can add (Bagas, 1 Nov 2026): "Gambar saja" holds one or two
 * pictures and no text, "Teks + gambar" a text above one to four pictures. The pictures share the
 * area under the logo; the first row (or column) takes `photoSplit` percent of it, dragged in the
 * editor preview or set with a slider.
 */
export type CleanPhotoPage = "photos" | "textPhotos" | "eventRecap";
/** "Rekap foto" (eventRecap): an event's photos afterwards (a photo dump after a concert), a label and title over a mosaic. */
export const CLEAN_PHOTO_PAGES: readonly CleanPhotoPage[] = ["photos", "textPhotos", "eventRecap"];
export const isCleanPhotoPage = (slideType?: string | null): slideType is CleanPhotoPage => (CLEAN_PHOTO_PAGES as readonly (string | null | undefined)[]).includes(slideType);
/** The picture keys of a photo page, in order, and how many each page takes. */
export const CLEAN_PHOTO_KEYS = ["image", "secondaryImage", "tertiaryImage", "quaternaryImage"] as const;
export const CLEAN_PHOTO_LIMIT: Record<CleanPhotoPage, number> = { photos: 2, textPhotos: 4, eventRecap: 4 };
/**
 * Event pages (Bagas, 1 Nov 2026: "keseruan di event"): Sampul event (photo, live chip, name, date
 * and venue), Momen (photo with a time chip, a short story), Angka event (up to four numbers),
 * Sorotan (a cosplayer or guest: portrait photo beside name, description and account) and Rundown
 * (times and activities).
 */
export type CleanEventPage = "eventCover" | "eventMoment" | "eventStats" | "eventSpotlight" | "eventRundown";
export const CLEAN_EVENT_PAGES: readonly CleanEventPage[] = ["eventCover", "eventMoment", "eventStats", "eventSpotlight", "eventRundown"];
export const isCleanEventPage = (slideType?: string | null): slideType is CleanEventPage => (CLEAN_EVENT_PAGES as readonly (string | null | undefined)[]).includes(slideType);
/** Angka event: at most this many numbers. */
export const EVENT_STATS_MAX = 4;
/** Clean pages that cannot render without their (first) picture. */
export function cleanPageNeedsPhoto(slideType?: string | null): boolean {
  return isCleanPhotoPage(slideType) || ["product", "eventCover", "eventMoment", "eventSpotlight"].includes(String(slideType));
}
/** Rundown: "10.00 Pintu dibuka" (or "10.00–12.00 …") → time and activity; a line without a time keeps the time empty. */
export function parseRundownLine(line: string): { time: string; activity: string } {
  const match = /^(\d{1,2}[.:]\d{2}(?:\s*[–-]\s*\d{1,2}[.:]\d{2})?)\s+(.+)$/.exec(line.trim());
  return match ? { time: match[1], activity: match[2].trim() } : { time: "", activity: line.trim() };
}

/** The first row's (or column's) share of the picture area, percent. */
export const PHOTO_SPLIT = { min: 20, max: 80, fallback: 50 } as const;
/**
 * "rows": stacked top to bottom; "grid": two side by side, three as one wide over two, four as 2×2;
 * "mosaic" (three or four): one main photo, tall at the left beside two, or wide over three.
 */
export type CleanPhotoArrange = "rows" | "grid" | "mosaic";
/** What the editor preview posts to the editor when a person drags the line between pictures. */
export const PHOTO_SPLIT_MESSAGE = "mokusocial:photo-split";

export function photoSplitOf(value: unknown): number {
  const n = Number(value);
  return value === undefined || value === null || value === "" || !Number.isFinite(n) ? PHOTO_SPLIT.fallback : Math.round(Math.max(PHOTO_SPLIT.min, Math.min(PHOTO_SPLIT.max, n)));
}

/**
 * The arrangement a page with `count` pictures uses: the chosen one, else stacked up to two and a
 * grid from three (Rekap foto: side by side for two, a mosaic from three). A mosaic of fewer than
 * three is side by side.
 */
export function photoArrangeOf(value: unknown, count: number, page?: string | null): CleanPhotoArrange {
  const chosen: CleanPhotoArrange = value === "rows" || value === "grid" || value === "mosaic" ? value
    : page === "eventRecap" ? (count >= 3 ? "mosaic" : count === 2 ? "grid" : "rows") : count >= 3 ? "grid" : "rows";
  return chosen === "mosaic" && count < 3 ? "grid" : chosen;
}

/**
 * The CSS grid of `count` pictures: columns, rows, which way the split line runs ("y" between rows,
 * "x" between columns, null for one picture) and how many tracks the split spreads over, plus each
 * picture's share of the area's width and height (for the editor's focus pads).
 */
export function cleanPhotoGrid(count: number, arrange: CleanPhotoArrange, split: number) {
  const n = Math.max(1, Math.min(4, Math.round(count)));
  const s = photoSplitOf(split);
  const tracks = (total: number) => total <= 1 ? "1fr" : [`${s}fr`, ...Array.from({ length: total - 1 }, () => `${+((100 - s) / (total - 1)).toFixed(3)}fr`)].join(" ");
  const rest = (total: number) => (100 - s) / 100 / (total - 1);
  if (n === 1) return { columns: "1fr", rows: "1fr", axis: null, tracks: 1, wide: false, tall: false, cells: [{ w: 1, h: 1 }] };
  if (arrange === "rows") return { columns: "1fr", rows: tracks(n), axis: "y" as const, tracks: n, wide: false, tall: false, cells: Array.from({ length: n }, (_, i) => ({ w: 1, h: i === 0 ? s / 100 : rest(n) })) };
  if (n === 2) return { columns: tracks(2), rows: "1fr", axis: "x" as const, tracks: 2, wide: false, tall: false, cells: [{ w: s / 100, h: 1 }, { w: 1 - s / 100, h: 1 }] };
  // Mosaic: three as a tall main photo beside two (the split sets its width), four as a wide one over three.
  if (arrange === "mosaic" && n === 3) return { columns: tracks(2), rows: "1fr 1fr", axis: "x" as const, tracks: 2, wide: false, tall: true, cells: [{ w: s / 100, h: 1 }, { w: 1 - s / 100, h: 0.5 }, { w: 1 - s / 100, h: 0.5 }] };
  if (arrange === "mosaic") return { columns: "1fr 1fr 1fr", rows: tracks(2), axis: "y" as const, tracks: 2, wide: true, tall: false, cells: [{ w: 1, h: s / 100 }, ...Array.from({ length: 3 }, () => ({ w: 1 / 3, h: 1 - s / 100 }))] };
  // Three: the first picture spans the top row; four: 2×2. The split sets the top row's height.
  return { columns: "1fr 1fr", rows: tracks(2), axis: "y" as const, tracks: 2, wide: n === 3, tall: false, cells: Array.from({ length: n }, (_, i) => ({ w: n === 3 && i === 0 ? 1 : 0.5, h: (n === 3 ? i === 0 : i < 2) ? s / 100 : 1 - s / 100 })) };
}

/** The picture area of a photo page in export px (Kutipan geometry), for the editor's focus pads. */
export function cleanPhotoArea(page: CleanPhotoPage): { width: number; height: number } {
  return { width: 908, height: page === "photos" ? 1078 : page === "eventRecap" ? 900 : 800 };
}

/**
 * The type and colours the clean templates draw with, as editorial text styles: the editor shows
 * these until a person changes one (clean.ts applies only what the page style sets). Sizes and
 * letter spacing are export px; the highlight is the workspace brand's.
 */
export function cleanTextDefaults(layout: CleanLayout, highlight = "#F1FF32", slideType?: string) {
  const base = cleanLayoutTextDefaults(layout, highlight);
  // "Teks + gambar": a smaller text above the pictures (clean.ts .ptext).
  if (slideType === "textPhotos") return { ...base, headline: { ...base.headline, fontSize: 52, fontWeight: 400, lineHeight: 1.25, letterSpacing: -1 } };
  // Event pages: their name or title sizes (.ename/.etext) and second texts (.evalue/.pdesc/.eact).
  if (slideType === "eventCover") return { ...base, headline: { ...base.headline, fontSize: 84, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2.9 }, summary: { ...base.summary, fontSize: 32, fontWeight: 700, lineHeight: 1.25, color: layout === "judul-foto" ? "#FFFFFF" : "#141414" } };
  if (slideType === "eventRecap") return { ...base, headline: { ...base.headline, fontSize: 56, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.7 } };
  if (slideType === "eventMoment") return { ...base, headline: { ...base.headline, fontSize: 46, fontWeight: 400, lineHeight: 1.25, letterSpacing: -0.9 } };
  if (slideType === "eventStats" || slideType === "eventRundown") return { ...base, headline: { ...base.headline, fontSize: 64, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2.2 }, summary: slideType === "eventRundown" ? { ...base.summary, fontSize: 34, fontWeight: 500, lineHeight: 1.3, color: layout === "judul-foto" ? "#FFFFFF" : "#141414" } : { ...base.summary, fontSize: 30, fontWeight: 500, lineHeight: 1.4 } };
  if (slideType === "eventSpotlight") return { ...base, headline: { ...base.headline, fontSize: 60, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.8 }, summary: { ...base.summary, fontSize: 30, fontWeight: 500, lineHeight: 1.4, color: layout === "judul-foto" ? "#BFBFBF" : "#5E5D55" } };
  // "Produk": a bold product name and a short description under the photo (.pname, .pdesc).
  if (slideType === "product") return { ...base, headline: { ...base.headline, fontSize: 56, fontWeight: 800, lineHeight: 1.15, letterSpacing: -1.1 }, summary: { ...base.summary, fontSize: 30, fontWeight: 500, lineHeight: 1.4, color: layout === "judul-foto" ? "#BFBFBF" : "#5E5D55" } };
  return base;
}

function cleanLayoutTextDefaults(layout: CleanLayout, highlight: string) {
  const font = "plus-jakarta-sans" as const;
  const align = "left" as const;
  const category = { fontFamily: font, fontSize: 24, fontWeight: 800, color: "#141414", backgroundColor: highlight, backgroundEnabled: true, backgroundRadius: 0, letterSpacing: 2.4, textAlign: align };
  if (layout === "judul-foto") return {
    headline: { fontFamily: font, fontSize: 112, fontWeight: 800, color: "#FFFFFF", lineHeight: 1.04, letterSpacing: -3.9, textAlign: align, emphasisColor: highlight, emphasisWeight: 800, autoFit: true },
    summary: { fontFamily: font, fontSize: 46, fontWeight: 400, color: "#FFFFFF", lineHeight: 1.25, letterSpacing: -0.9, textAlign: align },
    source: { fontFamily: font, fontSize: 22, fontWeight: 400, color: "#8C8C8C", letterSpacing: 0, textAlign: "right" as const },
    category, backgroundColor: "#000000",
  };
  return {
    headline: { fontFamily: font, fontSize: 68, fontWeight: 400, color: "#141414", lineHeight: 1.2, letterSpacing: -1.7, textAlign: align, emphasisColor: "#141414", emphasisWeight: 800, autoFit: true },
    summary: { fontFamily: font, fontSize: 30, fontWeight: 500, color: "#5E5D55", lineHeight: 1.35, letterSpacing: 0, textAlign: align },
    source: { fontFamily: font, fontSize: 22, fontWeight: 500, color: "#8A887F", letterSpacing: 0, textAlign: align },
    category, backgroundColor: "#FFFFFF",
  };
}
