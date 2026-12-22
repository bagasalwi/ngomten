/**
 * The logo and the footer of a design, as the panels offer them. Every editor shows the same two
 * blocks (editor/LogoField, editor/FooterField); what differs per design is only which choices it
 * draws and under which keys they are stored. Those rules are here; the stored keys and units
 * stay what the renderers read.
 */
import { FOOTER_CHOICE_LABELS, LOGO_CHOICE_LABELS, type LogoChoice } from "@ngomten/template-engine";
import type { DesignFieldSpec } from "./components/DesignField.svelte";

export interface PartChoice { value: string; label: string }
/** A size as its slider needs it: shown = stored × factor, in percent of the design's own size. */
export interface PartSize { value: number; min: number; max: number; step: number; factor: number }

/** The words of a panel: a choice that brings its own file or text says so. */
const LOGO_WORDS: Record<string, string> = { ...LOGO_CHOICE_LABELS, custom: "Unggah logo sendiri" };
const FOOTER_WORDS: Record<string, string> = { ...FOOTER_CHOICE_LABELS, custom: "Unggah gambar sendiri" };
export const logoChoices = (...values: LogoChoice[]): PartChoice[] => values.map((value) => ({ value, label: LOGO_WORDS[value] }));
export const footerChoices = (...values: string[]): PartChoice[] => values.map((value) => ({ value, label: FOOTER_WORDS[value] }));
export const LOGO_CHOICES_ALL = logoChoices("dual", "mokultur", "ngobrolin", "custom", "none");
export const FOOTER_CHOICES_ALL = footerChoices("official-socials", "logo-single", "text", "custom", "none");
export const SIDES: PartChoice[] = [{ value: "left", label: "Kiri" }, { value: "center", label: "Tengah" }, { value: "right", label: "Kanan" }];

// --- Photo pages (editorial styles) ------------------------------------------------------------

export interface PhotoLogo {
  choices: PartChoice[];
  /** The style key that holds the choice; none where the design only draws the main logo. */
  key?: "logoVariant" | "mkLogo" | "nkLogo" | "chLogo";
  /** What the design draws while the key is unset. */
  fallback: string;
}
const HIDE: PartChoice = { value: "none", label: LOGO_CHOICE_LABELS.none };

/** The logo choices a photo design draws. */
export function photoLogo(design: string | null | undefined): PhotoLogo {
  if (design === "bincang") return { key: "nkLogo", fallback: "ikon", choices: [{ value: "ikon", label: "Gelembung inisial" }, { value: "teks", label: "Nama workspace" }] };
  if (design === "stiker") return { key: "mkLogo", fallback: "auto", choices: [{ value: "auto", label: "Otomatis" }, { value: "utama", label: "Logo workspace" }, { value: "putih", label: "Versi latar gelap" }, HIDE] };
  if (design === "cahaya") return { ...photoLogo("stiker"), key: "chLogo" };
  if (["classic", "single-image", "quote-card", "tweet-card", "clean"].includes(design || "")) {
    return { key: "logoVariant", fallback: design === "classic" || design === "quote-card" ? "dual" : "mokultur", choices: logoChoices("dual", "mokultur", "ngobrolin", "none") };
  }
  return { fallback: "mokultur", choices: [{ value: "mokultur", label: "Tampilkan logo" }, HIDE] };
}
const canHide = (logo: PhotoLogo) => logo.choices.some((choice) => choice.value === HIDE.value);
/** The choice in use. A page whose logo was hidden (`logoVisible: false`) reads as "Tanpa logo". */
export function photoLogoChoice(logo: PhotoLogo, style: Record<string, any>): string {
  if (style.logoVisible === false && canHide(logo)) return HIDE.value;
  const stored = logo.key ? style[logo.key] : undefined;
  return logo.choices.some((choice) => choice.value === stored) ? stored : logo.fallback;
}
/** The style patch for a choice. Hiding keeps the logo that was chosen, so showing it again brings it back. */
export function photoLogoPatch(logo: PhotoLogo, choice: string): Record<string, unknown> {
  if (choice === HIDE.value) return { logoVisible: false };
  return { ...(canHide(logo) ? { logoVisible: true } : {}), ...(logo.key ? { [logo.key]: choice } : {}) };
}

// --- Reel designs that list their fields (REELS_CARD_FIELDS, HIGHLIGHT_FIELDS, MUSIC_*, REELS_DESIGN_FIELDS) ---

type BrandField = DesignFieldSpec & { default?: unknown };
/**
 * The footer is letters, not a picture: an own text, or the handles of a brand without a footer
 * image. Its size is then the size of the letters (`footerSize`, where the design has one); the
 * width is only the box they stand in, and stays with the design's finer settings.
 */
export const footerIsText = (footerType: string, brand: { socialFooterUrl?: string }) =>
  footerType === "text" || (footerType === "official-socials" && !brand.socialFooterUrl);
const LOGO_SIZE = ["logoWidth", "logoHeight"];
const footerSizeKeys = (asText: boolean) => [asText ? "footerSize" : "footerWidth", "footerHeight"];
/** Fields the logo and footer blocks show; the design's own list of fields leaves them out. */
export const isBrandField = (field: { key: string }, footerAsText = false) =>
  ["logoType", "footerType", "footerAlign", ...LOGO_SIZE, ...footerSizeKeys(footerAsText)].includes(field.key);

const percentOf = (field: BrandField | undefined, value: unknown): PartSize | undefined => {
  const own = Number(field?.default);
  if (!field || !(own > 0)) return undefined;
  return { value: Number(value), min: field.min ?? 0, max: field.max ?? own * 2, step: field.step ?? 1, factor: 100 / own };
};
export interface DesignPart { choiceKey: string; choices: PartChoice[]; sizeKey?: string; size?: PartSize; alignKey?: string }

/** The logo or the footer of a reel design, read from its own list of fields; null when it has none. */
export function designPart(part: "logo" | "footer", fields: BrandField[], config: Record<string, any>, footerAsText = false): DesignPart | null {
  const choice = fields.find((field) => field.key === `${part}Type`);
  if (!choice) return null;
  const words = part === "logo" ? LOGO_WORDS : FOOTER_WORDS;
  const keys = part === "logo" ? LOGO_SIZE : footerSizeKeys(footerAsText);
  const size = fields.find((field) => keys.includes(field.key));
  const align = fields.find((field) => field.key === `${part}Align`);
  return {
    choiceKey: choice.key,
    choices: (choice.options ?? []).map((value, index) => ({ value, label: words[value] ?? choice.optionLabels?.[index] ?? value })),
    ...(size ? { sizeKey: size.key, size: percentOf(size, config[size.key]) } : {}),
    ...(align ? { alignKey: align.key } : {}),
  };
}
