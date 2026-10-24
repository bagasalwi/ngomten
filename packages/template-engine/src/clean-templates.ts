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
  return null;
}

/**
 * The type and colours the clean templates draw with, as editorial text styles: the editor shows
 * these until a person changes one (clean.ts applies only what the page style sets). Sizes and
 * letter spacing are export px; the highlight is the workspace brand's.
 */
export function cleanTextDefaults(layout: CleanLayout, highlight = "#F1FF32") {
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
