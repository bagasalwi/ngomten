/**
 * The Cahaya family's templates (cahaya.ts draws them). Imports nothing: editorial-designs.ts and
 * editorial-style.ts list them.
 *
 * The look: one photo, one tilted line of light and very little type. "Cahaya" pages (a hook, an
 * opinion, a number) let the line glow over a page that fades to black, with a thin, large title;
 * "Kaca" pages (information) put the texts on frosted glass, whose blur is the page's own photo.
 * Dark or light is a choice of the page (chTheme), not a template of its own.
 */
export type CahayaLayout = "berita" | "kaca" | "kyc";
export const CAHAYA_LAYOUTS: readonly CahayaLayout[] = ["berita", "kaca", "kyc"];
export const CAHAYA_DIMENSIONS = { width: 1080, height: 1440 } as const;

export type CahayaTheme = "gelap" | "terang";
export type CahayaRubrik = "berita" | "kyc" | "ulasan" | "tanya" | "hottake";
/** Utama: the workspace logo as uploaded; Putih: its version for dark backgrounds; Otomatis picks. */
export type CahayaLogo = "auto" | "utama" | "putih";
/** How a content page of a carousel sits: glass under the photo, glass over it, or one big number. */
export type CahayaPage = "bawah" | "atas" | "angka";
export const CAHAYA_PAGES: ReadonlyArray<{ id: CahayaPage; name: string }> = [
  { id: "bawah", name: "Foto di atas, teks di kaca" },
  { id: "atas", name: "Teks di kaca, foto di bawah" },
  { id: "angka", name: "Angka besar" },
];

type FamilyTemplate = { id: string; slug: string; name: string; layout: CahayaLayout; modes: readonly ("single" | "carousel")[]; rubrik: CahayaRubrik };
export const CAHAYA_TEMPLATES: ReadonlyArray<FamilyTemplate> = [
  { id: "tmpl_cahaya_berita", slug: "cahaya-berita", name: "Cahaya · Berita", layout: "berita", modes: ["single"], rubrik: "berita" },
  { id: "tmpl_cahaya_berita_kaca", slug: "cahaya-berita-kaca", name: "Cahaya · Berita Kaca", layout: "kaca", modes: ["single"], rubrik: "berita" },
  { id: "tmpl_cahaya_kyc", slug: "cahaya-kyc", name: "Cahaya · Tahukah Kamu", layout: "kyc", modes: ["carousel"], rubrik: "kyc" },
];
export const cahayaLayoutFor = (templateId?: string | null): CahayaLayout | undefined => CAHAYA_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** A new carousel's pages: the cover, glass below, a number, glass above and the closing page. */
export type CahayaPageSeed = { type: "cover" | "textImage" | "closing"; style?: { chPage: CahayaPage } };
export function cahayaCarouselPages(layout: CahayaLayout | undefined): CahayaPageSeed[] {
  if (layout !== "kyc") return [{ type: "cover" }];
  return [{ type: "cover" }, ...(["bawah", "angka", "atas"] as const).map((chPage) => ({ type: "textImage" as const, style: { chPage } })), { type: "closing" }];
}

const pageArrangement = (styleOverrides: any): unknown => styleOverrides?.editorialStyle?.chPage ?? styleOverrides?.chPage;
/** The closing page and a number page draw no photo; every other page needs one. */
export const cahayaNeedsPhoto = (slideType: string | null | undefined, style: Record<string, any> | null | undefined): boolean =>
  slideType !== "closing" && !(slideType === "textImage" && pageArrangement(style) === "angka");
/**
 * Why a page cannot be rendered yet, in Indonesian, else null. The number of a number page comes
 * from a person: the AI leaves it empty, and a page without it would say nothing.
 */
export const cahayaPageIssue = (slideType: string | null | undefined, content: Record<string, any> | null | undefined, style: Record<string, any> | null | undefined): string | null =>
  slideType === "textImage" && pageArrangement(style) === "angka" && !String(content?.nkNumber ?? "").trim() ? "isi angka besarnya, atau ganti tata letak halamannya." : null;
/** Pages whose bottom line is a credit: not Berita Kaca (a companion fact), a Tahukah Kamu cover (none) or the closing page (a note). */
export const cahayaTakesCredit = (layout: CahayaLayout | undefined, slideType: string | null | undefined): boolean =>
  slideType === "textImage" || (slideType === "cover" && layout === "berita");

/** The number a content page shows: its place among the pages that carry one (number pages do not). */
export function cahayaItemNumber(slides: ReadonlyArray<{ templateSlideType?: string | null; styleOverrides?: any }>, index: number): number {
  return slides.slice(0, index + 1).filter((slide) => slide.templateSlideType === "textImage" && pageArrangement(slide.styleOverrides) !== "angka").length;
}

/**
 * Segment colours. `bar` marks the strip and the line on glass; `glow` is the beam's light and, on
 * light pages, `line` its solid line (the same hues, darker where white would swallow them).
 */
export const CAHAYA_RUBRIKS: Record<CahayaRubrik, { name: string; gelap: { bar: string; glow: string }; terang: { bar: string; glow: string; line: string } }> = {
  berita: { name: "Berita", gelap: { bar: "#EEFF33", glow: "#EEFF33" }, terang: { bar: "#EEFF33", glow: "#EEFF33", line: "#EEFF33" } },
  kyc: { name: "Tahukah Kamu", gelap: { bar: "#9EC5FF", glow: "#7AB0FF" }, terang: { bar: "#6FA5FF", glow: "#8FBCFF", line: "#4A8CFF" } },
  ulasan: { name: "Ulasan", gelap: { bar: "#FF9ECF", glow: "#FF7DBD" }, terang: { bar: "#FF7DBD", glow: "#FF9ECF", line: "#FF7DBD" } },
  tanya: { name: "Tanya Jawab", gelap: { bar: "#8CEBD0", glow: "#6EF0C6" }, terang: { bar: "#3FD3AA", glow: "#7FE6C8", line: "#22C79A" } },
  hottake: { name: "Hot Take", gelap: { bar: "#FF8A3D", glow: "#FF8232" }, terang: { bar: "#FF7A24", glow: "#FFA065", line: "#FF7A24" } },
};

export interface CahayaStyle { layout: CahayaLayout; theme: CahayaTheme; rubrik: CahayaRubrik; logo: CahayaLogo; page: CahayaPage; mascot: boolean; autoFit: boolean }

export function resolveCahayaStyle(style: Record<string, any> | undefined, layoutFallback: CahayaLayout = "berita"): CahayaStyle {
  const s = style || {};
  const layout = (CAHAYA_LAYOUTS as readonly string[]).includes(s.chLayout) ? s.chLayout as CahayaLayout : layoutFallback;
  return {
    layout,
    theme: s.chTheme === "terang" ? "terang" : "gelap",
    rubrik: typeof s.chRubrik === "string" && Object.hasOwn(CAHAYA_RUBRIKS, s.chRubrik) ? s.chRubrik as CahayaRubrik : CAHAYA_TEMPLATES.find((template) => template.layout === layout)?.rubrik || "berita",
    logo: s.chLogo === "utama" || s.chLogo === "putih" ? s.chLogo : "auto",
    page: s.chPage === "atas" || s.chPage === "angka" ? s.chPage : "bawah",
    mascot: s.chMascot !== false,
    autoFit: s.headline?.autoFit !== false,
  };
}

/** An Indonesian message for a page style the family cannot draw, else null. */
export function validateCahayaStyle(value: Record<string, any>): string | null {
  if (value.chLayout !== undefined && !(CAHAYA_LAYOUTS as readonly string[]).includes(value.chLayout)) return "Tata letak Cahaya tidak dikenal.";
  if (value.chTheme !== undefined && !["gelap", "terang"].includes(value.chTheme)) return "Tema Cahaya tidak dikenal.";
  if (value.chRubrik !== undefined && !Object.hasOwn(CAHAYA_RUBRIKS, String(value.chRubrik))) return "Rubrik Cahaya tidak dikenal.";
  if (value.chLogo !== undefined && !["auto", "utama", "putih"].includes(value.chLogo)) return "Logo Cahaya tidak dikenal.";
  if (value.chPage !== undefined && !CAHAYA_PAGES.some((page) => page.id === value.chPage)) return "Tata letak halaman Cahaya tidak dikenal.";
  if (value.chMascot !== undefined && typeof value.chMascot !== "boolean") return "Pilihan maskot Cahaya tidak dikenal.";
  return null;
}

/** Editor labels per layout (cover fields); "" hides a field. Source = the line at the bottom right. */
export const CAHAYA_FIELD_LABELS: Record<CahayaLayout, { badge: string; title: string; subtitle: string; source: string; badgePlaceholder?: string; subtitlePlaceholder?: string; sourcePlaceholder?: string }> = {
  berita: { badge: "Label di samping rubrik (opsional)", title: "Judul (2 baris)", subtitle: "Judul karya", source: "Kredit", badgePlaceholder: "Contoh: Rumor", subtitlePlaceholder: "Contoh: nama game atau film", sourcePlaceholder: "Contoh: © pemilik karya" },
  kaca: { badge: "Label di samping rubrik (opsional)", title: "Nama atau judul (2 baris)", subtitle: "Info utama", source: "Info pendamping", badgePlaceholder: "Contoh: Rumor", subtitlePlaceholder: "Contoh: 8 April 2027", sourcePlaceholder: "Contoh: Switch 2, PS5, PC" },
  kyc: { badge: "Nomor episode", title: "Judul pertanyaan (3 baris)", subtitle: "", source: "", badgePlaceholder: "Contoh: 12" },
};

/** An owner's credit (©) stays as typed; a site's name becomes "Sumber: …". Arcade uses it too. */
export const creditLine = (source: string): string => (!source || /©|^(sumber|via|foto|kredit|dok)\b/i.test(source) ? source : `Sumber: ${source}`);

/** Sample words for template pictures (bank, pickers). */
export const CAHAYA_SAMPLES: Record<CahayaLayout, { headline: string; badge: string; summary: string; source: string }> = {
  berita: { headline: "Judul berita\ndalam dua baris", badge: "", summary: "Judul karya", source: "© Pemilik karya" },
  kaca: { headline: "Judul karya\nyang rilis", badge: "", summary: "8 April 2027", source: "Bioskop dan streaming" },
  kyc: { headline: "Kenapa hal ini\nselalu terjadi\ndi cerita?", badge: "12", summary: "", source: "" },
};
