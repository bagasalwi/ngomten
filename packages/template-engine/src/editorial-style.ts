import { BARLOW_CONDENSED_FONT_FACES } from "./fonts/barlow-condensed";
import { LILITA_ONE_FONT_FACE } from "./fonts/lilita-one";
import { INTER_FONT_FACE } from "./fonts/inter";
import { SPACE_GROTESK_FONT_FACE } from "./fonts/space-grotesk";
import { DISPLAY_FONT_FACES } from "./fonts/display-fonts";
import { BINCANG_FONT_FACES } from "./fonts/bincang-fonts";
import { linkDataFonts } from "./fonts/embedded-font-files";
import { nunitoSansFontFaces } from "./fonts/nunito-sans";
export { FONTS_CORS_PATH } from "./fonts/nunito-sans";
import { validReelsBrandUrl } from "./reels-card";
import { validateRankingStyle } from "./ranking-list";
import { validateBincangStyle } from "./bincang-templates";
import { validateStikerStyle } from "./stiker-templates";
import { MASCOT_POSES } from "./brand";
import { validateCahayaStyle } from "./cahaya-templates";
import { validateArcadeStyle } from "./arcade-templates";
import { ARCHIVO_FONT_FACES } from "./fonts/archivo-fonts";
import { PLUS_JAKARTA_SANS_FONT_FACE } from "./fonts/plus-jakarta-sans";
import { validateCleanStyle } from "./clean-templates";
import { ARCHIVO_FLEX_FONT_FACE } from "./fonts/archivo-flex";
import { JERSEY_10_FONT_FACE } from "./fonts/jersey-10";
import { TITLE_SIZE_LIMIT, validateDesignOverrides } from "./design-overrides-rules";
import { customFontFaces, fontStackIn, isCustomFontId } from "./custom-fonts";
export * from "./custom-fonts";

export type EditorialFooterType = "official-socials" | "logo-single" | "text" | "custom" | "none";
export const EDITORIAL_FOOTER_TYPES: EditorialFooterType[] = ["official-socials", "logo-single", "text", "custom", "none"];
/** Designs whose layout has always carried the social footer; the rest default to none. */
const FOOTER_BY_DEFAULT = ["classic", "news-new", "fact-card", "news-poster", "ranking-list", "quote-card", "tweet-card"];
export type EditorialTextAlign = "left" | "center" | "right";


export const EDITORIAL_FONT_OPTIONS = [
  { id: "inter", label: "Inter", value: "Inter, Arial, Helvetica, sans-serif" },
  { id: "barlow-condensed", label: "Barlow Condensed", value: "'Barlow Condensed', Arial, sans-serif" },
  { id: "lilita-one", label: "Lilita One", value: "'Lilita One', Arial, sans-serif" },
  { id: "nunito-sans", label: "Nunito Sans", value: "'Nunito Sans', Arial, Helvetica, sans-serif" },
  { id: "arial", label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { id: "trebuchet", label: "Trebuchet MS", value: "'Trebuchet MS', Arial, sans-serif" },
  { id: "georgia", label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { id: "space-grotesk", label: "Space Grotesk", value: "'Space Grotesk', Inter, Arial, sans-serif" },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', Inter, Arial, sans-serif" },
  { id: "archivo", label: "Archivo", value: "Archivo, 'Arial Black', Arial, sans-serif" },
  { id: "jersey-10", label: "Jersey 10 (piksel)", value: "'Jersey 10', monospace" },
] as const;

/**
 * The fonts of an editorial document, inline in its first <style>. Lilita One, Barlow Condensed and
 * Inter are embedded; Nunito Sans keeps Google's @font-face rules (mirrored, see
 * apps/web/static/fonts/google/nunito-sans.css) where its @import was, with its files on
 * `${fontOrigin}/fonts-cors/google/`. Previews and the client renderer leave fontOrigin empty (the app
 * serves that route with CORS, so sandboxed srcdoc frames can load it; the client export inlines the
 * files); the server renderers pass RENDER_ASSET_ORIGIN, answered from disk by routeRenderAssets.
 */
export function editorialFontCss(fontOrigin = ""): string {
  return nunitoSansFontFaces(fontOrigin) + LILITA_ONE_FONT_FACE + BARLOW_CONDENSED_FONT_FACES + INTER_FONT_FACE;
}
/**
 * Space Grotesk (the quote card's face), Plus Jakarta Sans and Archivo (the Stiker kit's
 * faces) are embedded only in documents that use them, so every other render stays byte for byte
 * what it was: a document whose CSS names one gets its @font-face added (once).
 */
const OPTIONAL_FACES: ReadonlyArray<[RegExp, string]> = [
  [/font-family:'Space Grotesk'/, SPACE_GROTESK_FONT_FACE],
  [/font-family:'Plus Jakarta Sans'/, PLUS_JAKARTA_SANS_FONT_FACE],
  [/font-family:Archivo\b/, ARCHIVO_FONT_FACES],
  [/font-family:'Jersey 10'/, JERSEY_10_FONT_FACE],
  // The template builder's display faces (DISPLAY_FONT_OPTIONS).
  ...Object.entries(DISPLAY_FONT_FACES).map(([family, face]): [RegExp, string] => [new RegExp(`font-family:'${family}'`), face]),
];
export function withOptionalFonts(html: string, fontOrigin?: string): string {
  let faces = "";
  for (const [used, face] of OPTIONAL_FACES) if (used.test(html) && !html.includes(face)) faces += face;
  // Font sendiri: an uploaded face the document names is loaded from where its id says it is, on
  // the origin the document's other fonts come from (the render browsers answer that one).
  if (html.includes("'wsf-")) faces += customFontFaces(html, fontOrigin ?? /url\(([^)'"]*)\/fonts-cors\//.exec(html)?.[1] ?? "");
  return faces ? html.replace("<style>", `<style>${faces}`) : html;
}
/**
 * Every face of EDITORIAL_FONT_OPTIONS (Georgia, Arial and Trebuchet are the system's), for a page
 * that shows each choice in its own face. In the browser bundle the files are links; on the
 * server they are data URIs, so call it in the browser only.
 */
export function editorialFontFacesCss(fontOrigin = ""): string {
  return editorialFontCss(fontOrigin) + SPACE_GROTESK_FONT_FACE + PLUS_JAKARTA_SANS_FONT_FACE + ARCHIVO_FONT_FACES + JERSEY_10_FONT_FACE;
}
/** The CSS stack of a font choice of the editorial templates: one of EDITORIAL_FONT_OPTIONS or an uploaded face. */
export const fontStackOf = (id: unknown): string => fontStackIn(EDITORIAL_FONT_OPTIONS, id);
/** Kept for callers from before Plus Jakarta Sans and Archivo were choices. */
export const withSpaceGrotesk = withOptionalFonts;
/** editorialFontCss() for the page's own origin. */
export const EDITORIAL_FONT_IMPORT = editorialFontCss();

// ---------------------------------------------------------------------------------------------
// The embedded faces as files, for the browser (previews and the browser bundle).

export { EMBEDDED_FONTS_CORS_PATH } from "./fonts/embedded-font-files";
/** Every face a document may embed; the route serves them by the names linkDataFonts gives. */
const ALL_EMBEDDED_FONT_CSS = LILITA_ONE_FONT_FACE + BARLOW_CONDENSED_FONT_FACES + INTER_FONT_FACE + SPACE_GROTESK_FONT_FACE + BINCANG_FONT_FACES + ARCHIVO_FONT_FACES + PLUS_JAKARTA_SANS_FONT_FACE + Object.values(DISPLAY_FONT_FACES).join("") + ARCHIVO_FLEX_FONT_FACE + JERSEY_10_FONT_FACE;
let embeddedFiles: Map<string, { type: string; base64: string }> | null = null;
function embedded() {
  if (embeddedFiles) return embeddedFiles;
  const files = new Map<string, { type: string; base64: string }>();
  linkDataFonts(ALL_EMBEDDED_FONT_CSS, "", (name, type, base64) => files.set(name, { type, base64 }));
  return (embeddedFiles = files);
}
/** One embedded font file by name (the CORS route), or null. */
export function embeddedFontFile(name: string): { type: string; base64: string } | null {
  return embedded().get(name) ?? null;
}
/**
 * A document with its embedded faces loaded by URL from `${origin}/fonts-cors/embedded/` instead
 * of as data URIs: the same bytes, so the same rendering, but the browser caches and shares one
 * decoded copy instead of decoding the fonts again for every preview document. In the browser the
 * documents already carry the links (the bundle has no font data), so this is a no-op there;
 * server-rendered previews get them here. Renders keep the embedded faces.
 */
export function linkEmbeddedFonts(html: string, origin = ""): string {
  return linkDataFonts(html, origin);
}

export type EditorialFontId = (typeof EDITORIAL_FONT_OPTIONS)[number]["id"];
/**
 * Display faces of the template builder only (comic lettering, a poster face, a VCR screen face,
 * handwriting, a typewriter): not offered for the editorial templates' titles or the brand kit.
 */
export const DISPLAY_FONT_OPTIONS = [
  { id: "bangers", label: "Bangers (komik)", value: "'Bangers', 'Lilita One', Arial, sans-serif" },
  { id: "anton", label: "Anton (poster)", value: "'Anton', 'Barlow Condensed', Arial, sans-serif" },
  { id: "vt323", label: "VT323 (layar video)", value: "'VT323', 'Courier New', monospace" },
  { id: "permanent-marker", label: "Permanent Marker (spidol)", value: "'Permanent Marker', 'Comic Sans MS', cursive" },
  { id: "caveat", label: "Caveat (tulisan tangan)", value: "'Caveat', 'Comic Sans MS', cursive" },
  { id: "special-elite", label: "Special Elite (mesin tik)", value: "'Special Elite', 'Courier New', monospace" },
] as const;

export interface EditorialTextStyle {
  fontFamily?: EditorialFontId;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  backgroundColor?: string;
  backgroundEnabled?: boolean;
  backgroundRadius?: number;
  emphasisColor?: string;
  emphasisBackgroundEnabled?: boolean;
  emphasisBackgroundColor?: string;
  /** Weight of **marked** words: "auto" (one step above the text) or 500–900. */
  emphasisWeight?: "auto" | number;
  lineHeight?: number;
  lineSpacing?: number;
  letterSpacing?: number;
  textAlign?: EditorialTextAlign;
  autoFit?: boolean;
}

export interface EditorialStyleOverrides {
  headline?: EditorialTextStyle;
  category?: EditorialTextStyle;
  source?: EditorialTextStyle;
  summary?: EditorialTextStyle;
  byline?: EditorialTextStyle;
  backgroundColor?: string;
  mediaFit?: "cover" | "contain";
  mediaRadius?: number;
  logoScale?: number;
  logoVisible?: boolean;
  logoPosition?: EditorialTextAlign;
  /** Single image: photo height as a percentage of the canvas. */
  photoHeight?: number;
  /** Single image: how far the panel colour fades up into the photo, 0–100. */
  gradientStrength?: number;
  /** Single image: headline → source and source → byline spacing, export px. */
  sourceGap?: number;
  bylineGap?: number;
  /** Single image: logo beside the category or over the top of the photo. */
  logoPlacement?: "inline" | "top";
  /** Brand logo: "mokultur" = main logo, "ngobrolin" = second logo, "dual" = both (keys kept for saved outputs; see brand.ts). */
  logoVariant?: "mokultur" | "ngobrolin" | "dual";
  /** Classic White: the carousel icon at the top corner (carousels only). */
  carouselIcon?: boolean;
  /** Footer, same choices as reels: social image, logo, text, uploaded image, none. */
  footerType?: EditorialFooterType;
  customFooterUrl?: string;
  footerText?: string;
  footerScale?: number;
  footerAlign?: EditorialTextAlign;
}

export interface ResolvedEditorialStyles {
  headline: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "lineHeight" | "lineSpacing" | "letterSpacing" | "textAlign" | "autoFit" | "emphasisBackgroundEnabled" | "emphasisBackgroundColor" | "emphasisWeight">> & Pick<EditorialTextStyle, "fontSize" | "backgroundColor" | "emphasisColor">;
  category: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "backgroundColor" | "textAlign" | "backgroundEnabled" | "backgroundRadius">> & Pick<EditorialTextStyle, "fontSize" | "letterSpacing">;
  source: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "textAlign">> & Pick<EditorialTextStyle, "fontSize" | "letterSpacing">;
  summary: ResolvedEditorialStyles["headline"];
  byline: ResolvedEditorialStyles["source"];
  backgroundColor?: string;
  mediaFit: "cover" | "contain";
  mediaRadius?: number;
  logoScale: number;
  logoVisible: boolean;
  logoPosition: EditorialTextAlign;
  photoHeight: number;
  gradientStrength: number;
  sourceGap: number;
  bylineGap: number;
  logoPlacement: "inline" | "top";
  logoVariant: "mokultur" | "ngobrolin" | "dual";
  carouselIcon: boolean;
  footerType: EditorialFooterType;
  customFooterUrl: string;
  /** Text footer copy; undefined = the workspace brand's Instagram handle. */
  footerText?: string;
  footerScale: number;
  footerAlign: EditorialTextAlign;
}

const defaults = {
  headline: {
    fontFamily: "inter" as EditorialFontId,
    fontWeight: 700,
    color: "#faf4e3",
    lineHeight: 1.1,
    letterSpacing: -0.8,
    textAlign: "left" as EditorialTextAlign,
    autoFit: true,
  },
  category: {
    fontFamily: "inter" as EditorialFontId,
    fontWeight: 700,
    color: "#000000",
    backgroundColor: "#F1FF32",
    textAlign: "left" as EditorialTextAlign,
  },
  source: {
    fontFamily: "inter" as EditorialFontId,
    fontWeight: 500,
    color: "#faf4e3",
    textAlign: "left" as EditorialTextAlign,
  },
};

const fontIds = new Set<string>(EDITORIAL_FONT_OPTIONS.map((font) => font.id));
const alignments = new Set<EditorialTextAlign>(["left", "center", "right"]);

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
}

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : fallback;
}

function font(value: unknown, fallback: EditorialFontId): EditorialFontId {
  return typeof value === "string" && (fontIds.has(value) || isCustomFontId(value)) ? value as EditorialFontId : fallback;
}

function align(value: unknown, fallback: EditorialTextAlign): EditorialTextAlign {
  return typeof value === "string" && alignments.has(value as EditorialTextAlign) ? value as EditorialTextAlign : fallback;
}

function textStyle(input: Record<string, any> | undefined, base: Record<string, any>, root: Record<string, any>, prefix: string) {
  const nested: Record<string, any> = input || {};
  const legacy = {
    fontFamily: root[`${prefix}FontFamily`],
    fontSize: root[`${prefix}Size`],
    fontWeight: root[`${prefix}Weight`],
    color: root[`${prefix}Color`],
    backgroundColor: root[`${prefix}Bg`],
    lineHeight: root[`${prefix}LineHeight`],
    letterSpacing: root[`${prefix}LetterSpacing`],
    textAlign: root[`${prefix}Align`],
  };
  const merged: Record<string, any> = { ...legacy, ...nested };
  return {
    fontFamily: font(merged.fontFamily, base.fontFamily),
    fontSize: merged.fontSize === undefined ? undefined : clamp(merged.fontSize, 10, 140, 48),
    fontWeight: Math.round(clamp(merged.fontWeight, 300, 900, base.fontWeight)),
    color: color(merged.color, base.color),
    emphasisColor: color(merged.emphasisColor, "#AD171C"),
    emphasisBackgroundEnabled: merged.emphasisBackgroundEnabled === true,
    emphasisBackgroundColor: color(merged.emphasisBackgroundColor, "#F1FF32"),
    backgroundEnabled: merged.backgroundEnabled !== false,
    backgroundRadius: clamp(merged.backgroundRadius, 0, 100, base.backgroundRadius || 0),
    backgroundColor: merged.backgroundColor === undefined ? base.backgroundColor : color(merged.backgroundColor, base.backgroundColor || "transparent"),
    lineHeight: clamp(merged.lineHeight, 0.8, 2, base.lineHeight || 1.1),
    lineSpacing: clamp(merged.lineSpacing, -60, 100, 0),
    letterSpacing: clamp(merged.letterSpacing, -6, 10, base.letterSpacing || 0),
    textAlign: align(merged.textAlign, base.textAlign || "left"),
    autoFit: merged.autoFit === undefined ? base.autoFit !== false : Boolean(merged.autoFit),
    emphasisWeight: emphasisWeight(merged.emphasisWeight),
  };
}

/** Weight of **marked** words: "auto" (one step above the text) or a weight from 500 to 900. */
export type EmphasisWeight = "auto" | number;
function emphasisWeight(value: unknown): EmphasisWeight {
  if (value === undefined || value === null || value === "auto") return "auto";
  return Math.round(clamp(value, 500, 900, 800) / 100) * 100;
}

/** "auto" is one step above the text it sits in: Regular gets Medium, Bold gets Extra Bold. */
export function resolveEmphasisWeight(base: number, value: EmphasisWeight = "auto"): number {
  return value === "auto" ? Math.min(900, Math.round(base / 100) * 100 + 100) : value;
}

export function resolveEditorialStyles(input: Record<string, any> | undefined, design: string): ResolvedEditorialStyles {
  const root = input || {};
  const isWhite = ["classic", "news-new", "fact-card", "notes", "news-poster"].includes(design);
  const poster = design === "news-poster";
  const single = design === "single-image";
  // Quote card: black text on a bright box over a dark page (quote-card.ts).
  const quote = design === "quote-card";
  // Tweet card: the tweet's text in regular Inter; its colour comes from the card theme (tweet-card.ts).
  const tweet = design === "tweet-card";
  const foreground = isWhite ? "#000000" : "#faf4e3";
  const sourceColor = isWhite ? "#334155" : "#faf4e3";
  return {
    headline: textStyle(root.headline, { ...defaults.headline, color: foreground, ...(poster ? { fontFamily: "lilita-one", fontWeight: 400, textAlign: "center", lineHeight: 1.02, letterSpacing: 0 } : {}), ...(single ? { lineHeight: 1.08, letterSpacing: -1.2 } : {}), ...(quote ? { color: "#000000", fontFamily: "space-grotesk", fontWeight: 700, lineHeight: 1.22, letterSpacing: -0.5, backgroundColor: "#F2FF3A" } : {}), ...(tweet ? { fontSize: 46, fontWeight: 400, lineHeight: 1.32, letterSpacing: 0 } : {}) }, root, "headline"),
    category: textStyle(root.category, { ...defaults.category, backgroundRadius: ["classic", "spotlight", "fact-card", "pop-culture-spotlight", "culture-collage", "single-image"].includes(design) ? 6 : 0, ...(design === "news-new" ? { textAlign: "center" } : {}), ...(poster ? { backgroundColor: "#FFFFFF", textAlign: "center" } : {}) }, root, "category"),
    source: textStyle(root.source, { ...defaults.source, color: single ? "#D5D0C3" : sourceColor, ...(poster ? { textAlign: "center" } : {}), ...(quote ? { color: "#000000", fontFamily: "space-grotesk", fontWeight: 600, backgroundColor: "#FFD45E" } : {}) }, root, "source"),
    byline: textStyle(root.byline, { ...defaults.source, fontWeight: 400, color: single ? "#D5D0C3" : sourceColor }, root, "byline"),
    summary: textStyle(root.summary, { ...defaults.headline, fontSize: 24, fontWeight: 500, lineHeight: 1.4, color: isWhite ? "#475569" : "#D5D0C3", ...(poster ? { textAlign: "center", color: "#222222", lineHeight: 1.25 } : {}) }, root, "summary"),
    backgroundColor: root.backgroundColor === undefined ? (design === "notes" ? "#F2EDE3" : single ? "#13151B" : quote ? "#000000" : tweet ? "#0F1419" : isWhite ? "#FFFFFF" : "#111318") : color(root.backgroundColor, isWhite ? "#FFFFFF" : "#111318"),
    mediaFit: root.mediaFit === "contain" ? "contain" : "cover",
    mediaRadius: root.mediaRadius === undefined ? (design === "classic" ? 24 : design === "fact-card" ? 24 : design === "cinema" ? 20 : 0) : clamp(root.mediaRadius, 0, 100, 24),
    logoScale: clamp(root.logoScale, 0.4, 1.8, 1),
    logoVisible: root.logoVisible !== false,
    logoPosition: align(root.logoPosition, quote || tweet || design === "news-new" ? "center" : "left"),
    photoHeight: clamp(root.photoHeight, 35, 75, quote ? 62 : 58),
    gradientStrength: clamp(root.gradientStrength, 0, 100, 60),
    sourceGap: clamp(root.sourceGap, 0, 120, 16),
    bylineGap: clamp(root.bylineGap, 0, 240, 56),
    logoPlacement: root.logoPlacement === "top" || (quote && root.logoPlacement === undefined) ? "top" : "inline",
    // Classic White shows both brand logos unless one was picked.
    logoVariant: root.logoVariant === "mokultur" || root.logoVariant === "ngobrolin" || root.logoVariant === "dual" ? root.logoVariant : design === "classic" || quote ? "dual" : "mokultur",
    carouselIcon: root.carouselIcon !== false,
    footerType: EDITORIAL_FOOTER_TYPES.includes(root.footerType) ? root.footerType : FOOTER_BY_DEFAULT.includes(design) ? "official-socials" : "none",
    customFooterUrl: typeof root.customFooterUrl === "string" && validReelsBrandUrl(root.customFooterUrl) ? root.customFooterUrl : "",
    footerText: typeof root.footerText === "string" ? root.footerText.slice(0, 60) : undefined,
    footerScale: clamp(root.footerScale, 0.4, 1.8, 1),
    footerAlign: align(root.footerAlign, design === "news-new" ? "left" : "center"),
  };
}

export function validateEditorialStyleOverrides(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) return "styleOverrides must be an object";
  const value = input as Record<string, any>;
  for (const key of ["headline", "category", "source", "summary", "byline"]) {
    if (value[key] !== undefined && (typeof value[key] !== "object" || Array.isArray(value[key]))) return `${key} style must be an object`;
  }
  if (value.backgroundColor !== undefined && (typeof value.backgroundColor !== "string" || !/^#[0-9a-f]{6}$/i.test(value.backgroundColor))) return "backgroundColor must be a hex color";
  if (value.mediaFit !== undefined && !["cover", "contain"].includes(value.mediaFit)) return "mediaFit is invalid";
  if (value.mediaRadius !== undefined && (!Number.isFinite(Number(value.mediaRadius)) || Number(value.mediaRadius) < 0 || Number(value.mediaRadius) > 100)) return "mediaRadius must be between 0 and 100";
  if (value.logoScale !== undefined && (!Number.isFinite(Number(value.logoScale)) || Number(value.logoScale) < 0.4 || Number(value.logoScale) > 1.8)) return "logoScale must be between 0.4 and 1.8";
  if (value.logoVisible !== undefined && typeof value.logoVisible !== "boolean") return "logoVisible must be boolean";
  if (value.logoPosition !== undefined && !alignments.has(value.logoPosition)) return "logoPosition must be left, center, or right";
  if (value.photoHeight !== undefined && (!Number.isFinite(Number(value.photoHeight)) || Number(value.photoHeight) < 35 || Number(value.photoHeight) > 75)) return "photoHeight must be between 35 and 75";
  if (value.sourceGap !== undefined && (!Number.isFinite(Number(value.sourceGap)) || Number(value.sourceGap) < 0 || Number(value.sourceGap) > 120)) return "sourceGap must be between 0 and 120";
  if (value.bylineGap !== undefined && (!Number.isFinite(Number(value.bylineGap)) || Number(value.bylineGap) < 0 || Number(value.bylineGap) > 240)) return "bylineGap must be between 0 and 240";
  if (value.logoPlacement !== undefined && !["inline", "top"].includes(value.logoPlacement)) return "logoPlacement must be inline or top";
  if (value.logoVariant !== undefined && !["mokultur", "ngobrolin", "dual"].includes(value.logoVariant)) return "logoVariant is invalid";
  if (value.carouselIcon !== undefined && typeof value.carouselIcon !== "boolean") return "carouselIcon must be boolean";
  if (value.footerType !== undefined && !EDITORIAL_FOOTER_TYPES.includes(value.footerType)) return "footerType is invalid";
  if (value.customFooterUrl !== undefined && !validReelsBrandUrl(value.customFooterUrl)) return "Gunakan gambar footer yang diunggah ke Ngomten.";
  if (value.footerText !== undefined && (typeof value.footerText !== "string" || value.footerText.length > 60)) return "footerText must be at most 60 characters";
  if (value.footerScale !== undefined && (!Number.isFinite(Number(value.footerScale)) || Number(value.footerScale) < 0.4 || Number(value.footerScale) > 1.8)) return "footerScale must be between 0.4 and 1.8";
  if (value.footerAlign !== undefined && !alignments.has(value.footerAlign)) return "footerAlign must be left, center, or right";
  if (value.gradientStrength !== undefined && (!Number.isFinite(Number(value.gradientStrength)) || Number(value.gradientStrength) < 0 || Number(value.gradientStrength) > 100)) return "gradientStrength must be between 0 and 100";
  // Tweet card keys (tweet-card.ts); other designs never set them.
  if (value.tweetTheme !== undefined && !["light", "dim", "dark"].includes(value.tweetTheme)) return "tweetTheme must be light, dim, or dark";
  if (value.tweetStats !== undefined && typeof value.tweetStats !== "boolean") return "tweetStats must be boolean";
  // Ranking List keys (rankingFormat, rankingDarken…); other designs never set them.
  // Bincang keys (nkLayout, nkPalette, nkLogo, nkLabel); other designs never set them.
  const designIssue = validateDesignOverrides(value);
  if (designIssue) return designIssue;
  const cleanIssue = validateCleanStyle(value);
  if (cleanIssue) return cleanIssue;
  const stikerIssue = validateStikerStyle(value);
  if (stikerIssue) return stikerIssue;
  if (value.chPose !== undefined && !MASCOT_POSES.some((pose) => pose.id === value.chPose)) return "Pose maskot tidak dikenal.";
  const familyIssue = validateCahayaStyle(value) || validateArcadeStyle(value);
  if (familyIssue) return familyIssue;
  const bincangIssue = validateBincangStyle(value);
  if (bincangIssue) return bincangIssue;
  const rankingIssue = validateRankingStyle(value);
  if (rankingIssue) return rankingIssue;
  for (const key of ["headline", "category", "source", "summary", "byline"]) {
    const style = value[key];
    if (!style) continue;
    if (style.fontFamily !== undefined && !fontIds.has(style.fontFamily) && !isCustomFontId(style.fontFamily)) return `${key}.fontFamily is not supported`;
    if (style.textAlign !== undefined && !alignments.has(style.textAlign)) return `${key}.textAlign is invalid`;
    for (const field of ["fontSize", "fontWeight", "lineHeight", "letterSpacing"]) {
      if (style[field] !== undefined && !Number.isFinite(Number(style[field]))) return `${key}.${field} must be numeric`;
    }
    if (style.fontSize !== undefined && (Number(style.fontSize) < 10 || Number(style.fontSize) > (key === "headline" ? TITLE_SIZE_LIMIT : 140))) return `${key}.fontSize is out of range`;
    if (style.fontWeight !== undefined && (Number(style.fontWeight) < 300 || Number(style.fontWeight) > 900)) return `${key}.fontWeight is out of range`;
    if (style.lineHeight !== undefined && (Number(style.lineHeight) < 0.8 || Number(style.lineHeight) > 2)) return `${key}.lineHeight is out of range`;
    if (style.letterSpacing !== undefined && (Number(style.letterSpacing) < -6 || Number(style.letterSpacing) > 10)) return `${key}.letterSpacing is out of range`;
    if (style.lineSpacing !== undefined && (!Number.isFinite(Number(style.lineSpacing)) || Number(style.lineSpacing) < -60 || Number(style.lineSpacing) > 100)) return `${key}.lineSpacing is out of range`;
    if (style.backgroundRadius !== undefined && (!Number.isFinite(Number(style.backgroundRadius)) || Number(style.backgroundRadius) < 0 || Number(style.backgroundRadius) > 100)) return `${key}.backgroundRadius is out of range`;
    if (style.emphasisWeight !== undefined && style.emphasisWeight !== "auto" && (!Number.isFinite(Number(style.emphasisWeight)) || Number(style.emphasisWeight) < 500 || Number(style.emphasisWeight) > 900)) return `${key}.emphasisWeight must be "auto" or 500-900`;
    for (const field of ["backgroundEnabled", "emphasisBackgroundEnabled"]) {
      if (style[field] !== undefined && typeof style[field] !== "boolean") return `${key}.${field} must be boolean`;
    }
    for (const field of ["color", "backgroundColor", "emphasisColor", "emphasisBackgroundColor"]) {
      if (style[field] !== undefined && (typeof style[field] !== "string" || !/^#[0-9a-f]{6}$/i.test(style[field]))) return `${key}.${field} must be a hex color`;
    }
    if (style.autoFit !== undefined && typeof style.autoFit !== "boolean") return `${key}.autoFit must be boolean`;
  }
  return null;
}

/** Decorations shared by preview and both PNG exporters. Only strong spans get the highlight. */
export function editorialDecorationCss(styles: ResolvedEditorialStyles, categorySelector: string, badgeSelector = categorySelector, badgeRow = false): string {
  const alignment = styles.category.textAlign === "left" ? "flex-start" : styles.category.textAlign === "right" ? "flex-end" : "center";
  return `h1,.headline{line-height:max(.5em,calc(${styles.headline.lineHeight}em + ${styles.headline.lineSpacing / 10.8}cqw))}
  .editorial-category-row{display:flex;flex-wrap:wrap;align-items:center;gap:.6cqw .93cqw;width:100%;min-width:0;justify-content:${alignment}}
  .editorial-category-row>span{min-width:0;max-width:100%;overflow-wrap:anywhere}
  ${categorySelector}{align-self:${alignment};text-align:${styles.category.textAlign};${badgeRow ? `width:100%;justify-content:${alignment};` : ""}}
  ${badgeSelector}{background:${styles.category.backgroundEnabled ? styles.category.backgroundColor : "transparent"};border-radius:${styles.category.backgroundRadius / 10.8}cqw}
  ${styles.headline.emphasisBackgroundEnabled ? `h1,.headline{position:relative;isolation:isolate}.editorial-highlight-layer{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:-1;pointer-events:none}h1 strong,.headline strong{background-color:transparent;color:${styles.headline.emphasisColor};border-radius:0;padding:0 .08em;box-decoration-break:clone;-webkit-box-decoration-break:clone;text-shadow:none}` : ""}`;
}

/** Paint every highlight behind the entire title, so later lines never cover earlier text. */
export function editorialHighlightScript(styles: ResolvedEditorialStyles): string {
  if (!styles.headline.emphasisBackgroundEnabled) return "";
  return `<script>(()=>{
    document.body.dataset.highlightReady='false';
    const paint=()=>{
      document.querySelectorAll('h1,.headline').forEach(title=>{
        title.querySelector('.editorial-highlight-layer')?.remove();
        const origin=title.getBoundingClientRect();
        if(!origin.width)return;
        const ns='http://www.w3.org/2000/svg',layer=document.createElementNS(ns,'svg');
        layer.setAttribute('class','editorial-highlight-layer');layer.setAttribute('aria-hidden','true');
        title.querySelectorAll('strong').forEach(strong=>{
          Array.from(strong.getClientRects()).forEach(box=>{
            if(!box.width||!box.height)return;
            const rect=document.createElementNS(ns,'rect');
            rect.setAttribute('x',String(box.left-origin.left));rect.setAttribute('y',String(box.top-origin.top));
            rect.setAttribute('width',String(box.width));rect.setAttribute('height',String(box.height));
            rect.setAttribute('fill','${styles.headline.emphasisBackgroundColor}');layer.appendChild(rect);
          });
        });
        title.prepend(layer);
      });
      document.body.dataset.highlightReady='true';
    };
    (async()=>{
      await document.fonts.ready;
      const start=performance.now();
      while(document.querySelector('[data-adaptive-frame]')&&document.body.dataset.layoutReady!=='true'&&performance.now()-start<15000) await new Promise(resolve=>setTimeout(resolve,16));
      paint();
      let pending=false;
      const observer=new ResizeObserver(()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint();});}});
      document.querySelectorAll('h1,.headline').forEach(title=>observer.observe(title));
      document.fonts.addEventListener('loadingdone',paint);
    })();
  })();</script>`;
}
