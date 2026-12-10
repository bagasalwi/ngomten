/**
 * Brand kits: saved colour, font, logo, footer and category presets that can be
 * applied to any output in one click. Pure and browser-safe; the web app stores
 * kits in `brand_kits` and calls `applyBrandKit` from the editors.
 *
 * Applying a kit only writes style keys a template family actually reads. It never
 * touches content (headline, category text, subtitle, source, byline, media, crops).
 */
import { isCustomFontId } from "./custom-fonts";
import { EDITORIAL_FONT_OPTIONS, EDITORIAL_FOOTER_TYPES, type EditorialFontId, type EditorialFooterType, type EditorialTextAlign } from "./editorial-style";
import { isPopCultureReel, imageDesignForTemplate } from "./editorial-designs";
import { REELS_CARD_DEFAULTS, isReelsCard, resolveReelsCard, validReelsBrandUrl } from "./reels-card";
import { isHighlight } from "./highlight";
import { isReelsDesign } from "./reels-designs";
import { EMPTY_BRAND, type WorkspaceBrand } from "./brand";

/** Logo choice keys (see brand.ts LOGO_CHOICES): mokultur = main logo, ngobrolin = second logo, dual = both, custom = an upload. */
export type BrandKitLogoVariant = "mokultur" | "ngobrolin" | "dual" | "custom";
export const BRAND_KIT_LOGO_VARIANTS: BrandKitLogoVariant[] = ["mokultur", "ngobrolin", "dual", "custom"];
export const BRAND_KIT_ALIGNMENTS: EditorialTextAlign[] = ["left", "center", "right"];

export interface BrandKitLogo {
  variant: BrandKitLogoVariant;
  /** Uploaded branding image (`/api/storage/branding/...`); required for `custom`. */
  customUrl?: string;
  /** Optional; when absent each template keeps its own logo size. */
  scale?: number;
  /** Optional; when absent each template keeps its own logo position. */
  position?: EditorialTextAlign;
}

export interface BrandKitFooter {
  type: EditorialFooterType;
  /** Text footer copy, e.g. an Instagram handle. */
  text?: string;
  /** Uploaded footer image; required for `custom`. */
  customUrl?: string;
  scale?: number;
  align?: EditorialTextAlign;
}

export interface BrandKit {
  /** Emphasis colour (bold words in the headline, highlight box, reels card border). */
  accent: string;
  /** Headline colour. */
  ink: string;
  /** Canvas / card background. */
  background: string;
  /** Summary, source, byline and footer text. */
  mutedText: string;
  categoryBackground: string;
  categoryText: string;
  /** Category badge corner radius in export px. */
  categoryRadius: number;
  headlineFont: EditorialFontId;
  bodyFont: EditorialFontId;
  logo: BrandKitLogo;
  footer: BrandKitFooter;
  /**
   * The default kit also dresses new images and carousels (colours and fonts only, see
   * brandKitForNewImage). Off unless set, so kits made before it keep images as they were.
   */
  newImages?: boolean;
}

export interface BrandKitRecord {
  id: string;
  name: string;
  isDefault: boolean;
  config: BrandKit;
  createdBy?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

/**
 * - `reels-card`: Reels Card video overlay (flat REELS_CARD_FIELDS keys).
 * - `highlight`: Highlight (flat HIGHLIGHT_FIELDS keys).
 * - `video`: Classic White and the older video layouts (flat keys), plus the pop-culture
 *   reels, whose look lives in `editorialStyle`.
 * - `editorial`: image/carousel EditorialStyleOverrides (output `editorialStyle` or a slide's styleOverrides).
 * - `easy-image`: the easy editor's single slide styleOverrides; same mapping as `editorial`.
 */
export type BrandKitFamily = "reels-card" | "highlight" | "video" | "editorial" | "easy-image";

export const BRAND_KIT_LIMITS = { nameMax: 80, scaleMin: 0.4, scaleMax: 1.8, radiusMax: 50, footerTextMax: 60 } as const;

const HEX = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = ["accent", "ink", "background", "mutedText", "categoryBackground", "categoryText"] as const;
const COLOR_LABELS: Record<(typeof COLOR_KEYS)[number], string> = {
  accent: "Warna aksen", ink: "Warna judul", background: "Warna latar", mutedText: "Warna teks pendukung",
  categoryBackground: "Latar kategori", categoryText: "Teks kategori",
};
const fontIds = new Set<string>(EDITORIAL_FONT_OPTIONS.map((font) => font.id));
const isObject = (value: unknown): value is Record<string, any> => !!value && typeof value === "object" && !Array.isArray(value);
const inRange = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function validateBrandKitName(name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return "Nama brand kit wajib diisi.";
  if (name.trim().length > BRAND_KIT_LIMITS.nameMax) return `Nama brand kit maksimal ${BRAND_KIT_LIMITS.nameMax} karakter.`;
  return null;
}

/** Returns an Indonesian message for the first problem, or null when the kit is valid. */
export function validateBrandKit(input: unknown): string | null {
  if (!isObject(input)) return "Konfigurasi brand kit tidak valid.";
  for (const key of COLOR_KEYS) {
    if (typeof input[key] !== "string" || !HEX.test(input[key])) return `${COLOR_LABELS[key]}: gunakan warna hex enam digit.`;
  }
  if (!inRange(input.categoryRadius, 0, BRAND_KIT_LIMITS.radiusMax)) return `Sudut kategori harus 0–${BRAND_KIT_LIMITS.radiusMax} px.`;
  if (!fontIds.has(input.headlineFont) && !isCustomFontId(input.headlineFont)) return "Font judul tidak didukung.";
  if (!fontIds.has(input.bodyFont) && !isCustomFontId(input.bodyFont)) return "Font teks tidak didukung.";

  const logo = input.logo;
  if (!isObject(logo)) return "Pengaturan logo tidak valid.";
  if (!BRAND_KIT_LOGO_VARIANTS.includes(logo.variant)) return "Pilihan logo tidak valid.";
  if (logo.customUrl !== undefined && (typeof logo.customUrl !== "string" || !validReelsBrandUrl(logo.customUrl))) return "Gunakan logo yang diunggah ke Ngomten.";
  if (logo.variant === "custom" && !logo.customUrl) return "Unggah logo khusus terlebih dahulu.";
  if (logo.scale !== undefined && !inRange(logo.scale, BRAND_KIT_LIMITS.scaleMin, BRAND_KIT_LIMITS.scaleMax)) return `Ukuran logo harus ${BRAND_KIT_LIMITS.scaleMin}–${BRAND_KIT_LIMITS.scaleMax}.`;
  if (logo.position !== undefined && !BRAND_KIT_ALIGNMENTS.includes(logo.position)) return "Posisi logo tidak valid.";

  const footer = input.footer;
  if (!isObject(footer)) return "Pengaturan footer tidak valid.";
  if (!EDITORIAL_FOOTER_TYPES.includes(footer.type)) return "Jenis footer tidak valid.";
  if (footer.text !== undefined && (typeof footer.text !== "string" || footer.text.length > BRAND_KIT_LIMITS.footerTextMax)) return `Teks footer maksimal ${BRAND_KIT_LIMITS.footerTextMax} karakter.`;
  if (footer.customUrl !== undefined && (typeof footer.customUrl !== "string" || !validReelsBrandUrl(footer.customUrl))) return "Gunakan gambar footer yang diunggah ke Ngomten.";
  if (footer.type === "custom" && !footer.customUrl) return "Unggah gambar footer terlebih dahulu.";
  if (footer.scale !== undefined && !inRange(footer.scale, BRAND_KIT_LIMITS.scaleMin, BRAND_KIT_LIMITS.scaleMax)) return `Ukuran footer harus ${BRAND_KIT_LIMITS.scaleMin}–${BRAND_KIT_LIMITS.scaleMax}.`;
  if (footer.align !== undefined && !BRAND_KIT_ALIGNMENTS.includes(footer.align)) return "Posisi footer tidak valid.";
  if (input.newImages !== undefined && typeof input.newImages !== "boolean") return "Pilihan gambar baru tidak valid.";
  return null;
}

/** Canonical copy of a valid kit: upper-case hex, known keys only, empty optionals dropped. */
export function normalizeBrandKit(input: BrandKit): BrandKit {
  const logo: BrandKitLogo = { variant: input.logo.variant };
  if (input.logo.customUrl) logo.customUrl = input.logo.customUrl;
  if (input.logo.scale !== undefined) logo.scale = input.logo.scale;
  if (input.logo.position !== undefined) logo.position = input.logo.position;
  const footer: BrandKitFooter = { type: input.footer.type };
  if (input.footer.text !== undefined) footer.text = input.footer.text;
  if (input.footer.customUrl) footer.customUrl = input.footer.customUrl;
  if (input.footer.scale !== undefined) footer.scale = input.footer.scale;
  if (input.footer.align !== undefined) footer.align = input.footer.align;
  return {
    accent: input.accent.toUpperCase(), ink: input.ink.toUpperCase(), background: input.background.toUpperCase(),
    mutedText: input.mutedText.toUpperCase(), categoryBackground: input.categoryBackground.toUpperCase(), categoryText: input.categoryText.toUpperCase(),
    categoryRadius: input.categoryRadius, headlineFont: input.headlineFont, bodyFont: input.bodyFont, logo, footer,
    ...(input.newImages === true ? { newImages: true } : {}),
  };
}

/** The templates' own emphasis colour (bold headline words) when neither the brand nor a reels setting has one. */
const DEFAULT_ACCENT = "#AD171C";
const REELS_FONT_BY_ID: Partial<Record<EditorialFontId, string>> = { inter: "Inter", arial: "Arial", georgia: "Georgia" };
const FONT_ID_BY_REELS: Record<string, EditorialFontId> = { Inter: "inter", Arial: "arial", Georgia: "georgia" };

/**
 * "Buat dari brand workspace": a kit read from the workspace brand's colours and handle on top of
 * the Reels Card defaults (built-in plus any admin-saved default), so it starts from the house
 * style editors already use. The brand's accent, ink and highlight win over the reels colours.
 */
export function brandKitFromWorkspace(brand: WorkspaceBrand = EMPTY_BRAND, reelsDefaults: Record<string, any> = {}): BrandKit {
  const c = resolveReelsCard({ ...REELS_CARD_DEFAULTS, ...reelsDefaults });
  const hex = (value: unknown, fallback: string) => typeof value === "string" && HEX.test(value) ? value.toUpperCase() : fallback;
  const logoVariant: BrandKitLogoVariant = c.logoType === "custom" && validReelsBrandUrl(c.customLogoUrl) && c.customLogoUrl ? "custom"
    : BRAND_KIT_LOGO_VARIANTS.includes(c.logoType) && c.logoType !== "custom" ? c.logoType : "dual";
  const footerType: EditorialFooterType = c.footerType === "custom" && !(c.customFooterUrl && validReelsBrandUrl(c.customFooterUrl)) ? "official-socials"
    : EDITORIAL_FOOTER_TYPES.includes(c.footerType) ? c.footerType : "official-socials";
  const footerText = (typeof c.watermark === "string" && c.watermark.trim() ? c.watermark : brand.instagram).slice(0, BRAND_KIT_LIMITS.footerTextMax);
  const kit: BrandKit = {
    accent: hex(brand.accent, DEFAULT_ACCENT),
    ink: hex(brand.ink, hex(c.headlineColor, "#000000")),
    background: hex(c.cardBg, "#FFFFFF"),
    mutedText: hex(c.subtitleColor, "#475569"),
    categoryBackground: hex(brand.highlight, hex(c.categoryBg, "#F1FF32")),
    categoryText: hex(c.categoryColor, "#000000"),
    categoryRadius: inRange(c.badgeRadius, 0, BRAND_KIT_LIMITS.radiusMax) ? c.badgeRadius : 8,
    headlineFont: FONT_ID_BY_REELS[c.headlineFont] || "inter",
    bodyFont: FONT_ID_BY_REELS[c.subtitleFont] || "inter",
    logo: { variant: logoVariant, ...(logoVariant === "custom" ? { customUrl: c.customLogoUrl } : {}) },
    footer: { type: footerType, ...(footerText ? { text: footerText } : {}), ...(footerType === "custom" ? { customUrl: c.customFooterUrl } : {}) },
  };
  return validateBrandKit(kit) ? DEFAULT_BRAND_KIT : kit;
}

/** Starting point for a new kit: the templates' house look, both brand logos and the social footer. */
export const DEFAULT_BRAND_KIT: BrandKit = {
  accent: DEFAULT_ACCENT, ink: "#000000", background: "#FFFFFF", mutedText: "#475569",
  categoryBackground: "#F1FF32", categoryText: "#000000", categoryRadius: 8,
  headlineFont: "inter", bodyFont: "inter",
  logo: { variant: "dual" }, footer: { type: "official-socials" },
};

/** Editorial designs that draw the shared footer (editorialFooterHtml). */
const FOOTER_DESIGNS = ["classic", "news-new", "fact-card", "cinema", "notes", "news-poster", "single-image", "quote-card", "tweet-card"];

/** Which family an output belongs to, or null when no kit mapping exists. */
export function brandKitFamilyFor(output: { type?: string; templateId?: string | null; config?: Record<string, any> | null }): BrandKitFamily | null {
  if (output.type === "video") {
    // Reels Quote / Compare / Facts: no brand kit (their look is the template's and the workspace brand's).
    if (isReelsDesign(output.templateId) || isReelsDesign(output.config?.layoutStyle)) return null;
    if (isReelsCard(output.templateId) || isReelsCard(output.config?.layoutStyle)) return "reels-card";
    if (isHighlight(output.templateId) || isHighlight(output.config?.layoutStyle)) return "highlight";
    return "video";
  }
  if (output.type === "carousel") return output.config?.editorMode === "easy" ? "easy-image" : "editorial";
  return null;
}

/** Editorial design name for an image output's template (for design-aware mapping). */
export const brandKitDesignFor = (templateId?: string | null) => imageDesignForTemplate(templateId || undefined);

function applyEditorial(style: Record<string, any>, kit: BrandKit, design?: string): Record<string, any> {
  const next: Record<string, any> = { ...style };
  const part = (key: string, patch: Record<string, unknown>) => { next[key] = { ...(isObject(style[key]) ? style[key] : {}), ...patch }; };
  const highlight = isObject(style.headline) && style.headline.emphasisBackgroundEnabled === true;
  // With the highlight box on, emphasis text sits on the accent box; otherwise bold words take the accent.
  part("headline", { color: kit.ink, fontFamily: kit.headlineFont, ...(highlight ? { emphasisBackgroundColor: kit.accent } : { emphasisColor: kit.accent }) });
  part("summary", { color: kit.mutedText, fontFamily: kit.bodyFont });
  part("source", { color: kit.mutedText, fontFamily: kit.bodyFont });
  if (!design || design === "single-image") part("byline", { color: kit.mutedText, fontFamily: kit.bodyFont });
  part("category", { color: kit.categoryText, backgroundColor: kit.categoryBackground, backgroundRadius: kit.categoryRadius, fontFamily: kit.bodyFont });
  next.backgroundColor = kit.background;
  // Quote card: the box takes the brand's category colour, the page stays dark, the tag text the ink.
  if (design === "quote-card") {
    part("headline", { color: kit.categoryText, fontFamily: kit.headlineFont, backgroundColor: kit.categoryBackground });
    part("source", { color: kit.ink, fontFamily: kit.bodyFont });
    next.backgroundColor = isObject(style) && typeof style.backgroundColor === "string" ? style.backgroundColor : "#000000";
  }
  // Tweet card: the card keeps X's look (its theme and Inter); the page takes the brand's category colour.
  if (design === "tweet-card") {
    part("headline", {});
    next.backgroundColor = kit.categoryBackground;
  }
  if (kit.logo.scale !== undefined) next.logoScale = kit.logo.scale;
  if (kit.logo.position !== undefined) next.logoPosition = kit.logo.position;
  // Only the single image draws the second/both brand logos; no image design takes an uploaded logo.
  if ((!design || design === "single-image" || design === "quote-card" || design === "tweet-card") && kit.logo.variant !== "custom") next.logoVariant = kit.logo.variant;
  if (!design || FOOTER_DESIGNS.includes(design)) {
    next.footerType = kit.footer.type;
    if (kit.footer.customUrl) next.customFooterUrl = kit.footer.customUrl;
    if (kit.footer.text !== undefined) next.footerText = kit.footer.text;
    if (kit.footer.scale !== undefined) next.footerScale = kit.footer.scale;
    if (kit.footer.align !== undefined) next.footerAlign = kit.footer.align;
  }
  return next;
}

function applyLogoAndFooter(next: Record<string, any>, kit: BrandKit) {
  next.logoType = kit.logo.variant;
  if (kit.logo.customUrl) next.customLogoUrl = kit.logo.customUrl;
  if (kit.logo.scale !== undefined) next.logoScale = kit.logo.scale;
  if (kit.logo.position !== undefined) next.logoPosition = kit.logo.position;
  next.footerType = kit.footer.type;
  if (kit.footer.customUrl) next.customFooterUrl = kit.footer.customUrl;
  if (kit.footer.text !== undefined) next.watermark = kit.footer.text;
  if (kit.footer.scale !== undefined) next.watermarkScale = kit.footer.scale;
}

function applyReelsCard(config: Record<string, any>, kit: BrandKit): Record<string, any> {
  const next: Record<string, any> = { ...config };
  next.headlineColor = kit.ink;
  next.subtitleColor = kit.mutedText;
  next.sourceColor = kit.mutedText;
  next.footerColor = kit.mutedText;
  next.cardBg = kit.background;
  next.cardBorderColor = kit.accent;
  next.categoryBg = kit.categoryBackground;
  next.categoryColor = kit.categoryText;
  next.badgeRadius = kit.categoryRadius;
  // The card only offers Inter, Arial and Georgia; other kit fonts leave the card font alone.
  const headline = REELS_FONT_BY_ID[kit.headlineFont];
  if (headline) next.headlineFont = headline;
  const body = REELS_FONT_BY_ID[kit.bodyFont];
  if (body) { next.subtitleFont = body; next.sourceFont = body; next.badgeFont = body; next.footerFont = body; }
  applyLogoAndFooter(next, kit);
  if (kit.footer.align !== undefined) next.footerAlign = kit.footer.align;
  return next;
}

/**
 * Highlight: the per-line headline boxes are the badge look, so they follow the kit's
 * category colours (the kit's accent is the editorial emphasis red, which would turn the neon
 * boxes red). Canvas ← background; brand logos ← logo variant; an uploaded kit logo becomes
 * the partner logo. Headline/label text, footer and video framing stay as they are.
 */
function applyHighlight(config: Record<string, any>, kit: BrandKit): Record<string, any> {
  const next: Record<string, any> = { ...config };
  next.headlineColor = kit.categoryText;
  next.headlineBoxColor = kit.categoryBackground;
  next.labelBarColor = kit.categoryBackground;
  next.canvasBg = kit.background;
  const headline = REELS_FONT_BY_ID[kit.headlineFont];
  if (headline) next.headlineFont = headline;
  const body = REELS_FONT_BY_ID[kit.bodyFont];
  if (body) next.labelFont = body;
  if (kit.logo.variant === "custom") {
    if (kit.logo.customUrl) next.partnerLogoUrl = kit.logo.customUrl;
  } else next.logoType = kit.logo.variant;
  return next;
}

function applyVideo(config: Record<string, any>, kit: BrandKit): Record<string, any> {
  const layout = String(config.layoutStyle || "");
  if (isPopCultureReel(layout)) {
    // Pop-culture reels render through the editorial composition; their look lives in editorialStyle.
    return { ...config, editorialStyle: applyEditorial(isObject(config.editorialStyle) ? config.editorialStyle : {}, kit, layout) };
  }
  const next: Record<string, any> = { ...config };
  next.headlineColor = kit.ink;
  next.subtitleColor = kit.mutedText;
  next.categoryBg = kit.categoryBackground;
  next.categoryColor = kit.categoryText;
  // Only the split layout draws a coloured card; the others use fixed panels.
  if (layout === "split") next.cardBg = kit.background;
  applyLogoAndFooter(next, kit);
  return next;
}

const TEXT_PARTS = ["headline", "category", "source", "summary", "byline"];

/**
 * A slide's styleOverrides with the kit applied. Text parts the slide does not set yet start
 * from the output's editorialStyle, so applying a colour never drops an inherited font size.
 */
export function applyBrandKitToSlideStyle(outputStyle: Record<string, any> | null | undefined, slideStyle: Record<string, any> | null | undefined, kit: BrandKit, design?: string): Record<string, any> {
  const base = isObject(outputStyle) ? outputStyle : {};
  const layered: Record<string, any> = { ...(isObject(slideStyle) ? slideStyle : {}) };
  for (const part of TEXT_PARTS) {
    if (isObject(base[part]) || isObject(layered[part])) layered[part] = { ...(isObject(base[part]) ? base[part] : {}), ...(isObject(layered[part]) ? layered[part] : {}) };
  }
  const next = applyBrandKit("editorial", layered, kit, { design });
  // A nested editorialStyle on the slide is spread last by the preview; keep it consistent too.
  if (isObject(next.editorialStyle)) next.editorialStyle = applyBrandKit("editorial", next.editorialStyle, kit, { design });
  return next;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Undo for one apply: every key the kit changed goes back to its previous value, unless the
 * user has edited that key since (then their edit wins). Nested objects are compared per key.
 */
export function revertBrandKit(current: Record<string, any>, before: Record<string, any>, after: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...current };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (same(before[key], after[key])) continue;
    if (isObject(current[key]) && isObject(before[key]) && isObject(after[key])) {
      result[key] = revertBrandKit(current[key], before[key], after[key]);
      continue;
    }
    if (!same(current[key], after[key])) continue;
    if (before[key] === undefined) delete result[key];
    else result[key] = before[key];
  }
  return result;
}

/**
 * Returns a new config with the kit's style applied. `config` is:
 * - reels-card / highlight / video: the output config;
 * - editorial / easy-image: EditorialStyleOverrides (pass `design` to skip keys that design ignores).
 */
export function applyBrandKit(family: BrandKitFamily, config: Record<string, any> | null | undefined, kit: BrandKit, options: { design?: string } = {}): Record<string, any> {
  const base = isObject(config) ? config : {};
  if (family === "reels-card") return applyReelsCard(base, kit);
  if (family === "highlight") return applyHighlight(base, kit);
  if (family === "video") return applyVideo(base, kit);
  return applyEditorial(base, kit, options.design);
}
