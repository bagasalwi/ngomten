/** Ngobrolin Kultur's templates (ngobrolin.ts draws them). No imports: editorial-designs.ts lists them. */
export type NgobrolinLayout = "kabar" | "kutipan" | "hottake" | "peringkat" | "versus" | "carousel";

export const NGOBROLIN_DIMENSIONS = { width: 1080, height: 1440 } as const;

export const NGOBROLIN_TEMPLATES: ReadonlyArray<{ id: string; slug: string; name: string; layout: NgobrolinLayout; modes: readonly ("single" | "carousel")[] }> = [
  { id: "tmpl_nk_kabar", slug: "ngobrolin-kabar", name: "Ngobrolin · Kabar kultur", layout: "kabar", modes: ["single"] },
  { id: "tmpl_nk_kutipan", slug: "ngobrolin-kutipan", name: "Ngobrolin · Kutipan", layout: "kutipan", modes: ["single"] },
  { id: "tmpl_nk_hottake", slug: "ngobrolin-hottake", name: "Ngobrolin · Hot take", layout: "hottake", modes: ["single"] },
  { id: "tmpl_nk_peringkat", slug: "ngobrolin-peringkat", name: "Ngobrolin · Peringkat", layout: "peringkat", modes: ["single"] },
  { id: "tmpl_nk_versus", slug: "ngobrolin-versus", name: "Ngobrolin · Versus", layout: "versus", modes: ["single"] },
  { id: "tmpl_nk_carousel", slug: "ngobrolin-carousel", name: "Ngobrolin · Carousel", layout: "carousel", modes: ["carousel"] },
];

export const ngobrolinLayoutFor = (templateId?: string | null): NgobrolinLayout | undefined =>
  NGOBROLIN_TEMPLATES.find((template) => template.id === templateId)?.layout;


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

export interface NgobrolinStyle { palette: NgobrolinPaletteId; logo: "ikon" | "teks"; autoFit: boolean }

export function resolveNgobrolinStyle(style: Record<string, any> | undefined): NgobrolinStyle {
  const value = style || {};
  return {
    palette: value.nkPalette in NGOBROLIN_PALETTES ? value.nkPalette : "sambal",
    logo: value.nkLogo === "teks" ? "teks" : "ikon",
    autoFit: value.headline?.autoFit !== false,
  };
}

export function validateNgobrolinStyle(value: Record<string, any>): string | null {
  if (value.nkPalette !== undefined && !(value.nkPalette in NGOBROLIN_PALETTES)) return "Palet Ngobrolin tidak dikenal.";
  if (value.nkLogo !== undefined && !["ikon", "teks"].includes(value.nkLogo)) return "Logo Ngobrolin harus ikon atau teks.";
  return null;
}

