/**
 * "Siapkan workspace" (/brand/mulai): the guided first setup of a workspace. It asks for a name,
 * accounts, a logo, four colours and two fonts, and writes them where the templates already read
 * them: the workspace brand (logos, handles, accent/ink/highlight) and the default brand kit
 * (colours and fonts, applied to every new video and from the editor's Brand kit action).
 *
 * Pure and browser-safe: the page uses it for the live preview, the API for what it saves.
 */
import { DEFAULT_BRAND_KIT, validateBrandKit, type BrandKit } from "./brand-kit";
import type { WorkspaceBrand } from "./brand";
import { EDITORIAL_FONT_OPTIONS, resolveEditorialStyles, type EditorialFontId } from "./editorial-style";
import { isCustomFontId } from "./custom-fonts";

/** What the wizard's colour and font steps choose. */
export interface SetupStyle {
  /** Canvas and card background. */
  background: string;
  /** Headline text. */
  ink: string;
  /** Emphasis (bold words in a headline, card borders). */
  accent: string;
  /** Badges, category labels, highlight boxes. */
  highlight: string;
  headlineFont: EditorialFontId | string;
  bodyFont: EditorialFontId | string;
}

export interface SetupPalette { id: string; label: string; colors: Pick<SetupStyle, "background" | "ink" | "accent" | "highlight"> }

/**
 * Ready palettes. "Bawaan" is the templates' own look (DEFAULT_BRAND_KIT), so a workspace that
 * picks it renders exactly as the built-in designs do.
 */
export const SETUP_PALETTES: readonly SetupPalette[] = Object.freeze([
  { id: "bawaan", label: "Bawaan", colors: { background: "#FFFFFF", ink: "#000000", accent: "#AD171C", highlight: "#F1FF32" } },
  { id: "malam", label: "Malam", colors: { background: "#0F172A", ink: "#F8FAFC", accent: "#38BDF8", highlight: "#FACC15" } },
  { id: "senja", label: "Senja", colors: { background: "#FFF7ED", ink: "#2B1B12", accent: "#E8590C", highlight: "#FFD166" } },
  { id: "hutan", label: "Hutan", colors: { background: "#F7F5EF", ink: "#1F2A1F", accent: "#2F6B3A", highlight: "#C8E66B" } },
  { id: "laut", label: "Laut", colors: { background: "#F0F7FF", ink: "#0B2545", accent: "#1D4ED8", highlight: "#7DD3FC" } },
  { id: "mawar", label: "Mawar", colors: { background: "#FFF1F5", ink: "#2A0F1C", accent: "#D6336C", highlight: "#FFC2D6" } },
  { id: "lavender", label: "Lavender", colors: { background: "#F5F3FF", ink: "#1E1B4B", accent: "#7C3AED", highlight: "#C4B5FD" } },
  { id: "monokrom", label: "Monokrom", colors: { background: "#FFFFFF", ink: "#000000", accent: "#000000", highlight: "#E5E5E5" } },
]);

export interface SetupFontPair { id: string; label: string; hint: string; headline: EditorialFontId; body: EditorialFontId }

/** Ready font pairs: a headline face and a text face from EDITORIAL_FONT_OPTIONS. */
export const SETUP_FONT_PAIRS: readonly SetupFontPair[] = Object.freeze([
  { id: "netral", label: "Netral", hint: "Rapi dan mudah dibaca di layar kecil.", headline: "inter", body: "inter" },
  { id: "tegas", label: "Tegas", hint: "Judul tebal untuk berita dan info cepat.", headline: "archivo", body: "inter" },
  { id: "modern", label: "Modern", hint: "Geometris, cocok untuk teknologi dan budaya pop.", headline: "space-grotesk", body: "inter" },
  { id: "ramah", label: "Ramah", hint: "Hangat untuk komunitas dan gaya hidup.", headline: "plus-jakarta-sans", body: "plus-jakarta-sans" },
  { id: "klasik", label: "Klasik", hint: "Serif seperti koran dan majalah.", headline: "georgia", body: "inter" },
  { id: "padat", label: "Padat", hint: "Huruf ramping, muat judul panjang.", headline: "barlow-condensed", body: "inter" },
  { id: "ceria", label: "Ceria", hint: "Bulat dan santai untuk hiburan.", headline: "lilita-one", body: "nunito-sans" },
]);

export const DEFAULT_SETUP_STYLE: SetupStyle = Object.freeze({
  ...SETUP_PALETTES[0].colors, headlineFont: "inter", bodyFont: "inter",
}) as SetupStyle;

const HEX = /^#[0-9a-f]{6}$/i;
const FONT_IDS = new Set<string>(EDITORIAL_FONT_OPTIONS.map((font) => font.id));
const COLOR_LABELS = { background: "Warna latar", ink: "Warna judul", accent: "Warna aksen", highlight: "Warna sorotan" } as const;
const validFont = (id: unknown) => typeof id === "string" && (FONT_IDS.has(id) || isCustomFontId(id));

/** Returns an Indonesian message for the first problem, or null when the style can be saved. */
export function validateSetupStyle(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Pilihan warna dan font tidak valid.";
  const value = input as Record<string, unknown>;
  for (const key of Object.keys(COLOR_LABELS) as Array<keyof typeof COLOR_LABELS>) {
    if (typeof value[key] !== "string" || !HEX.test(value[key] as string)) return `${COLOR_LABELS[key]}: gunakan warna hex enam digit, misalnya #F1FF32.`;
  }
  if (!validFont(value.headlineFont)) return "Font judul tidak didukung.";
  if (!validFont(value.bodyFont)) return "Font teks tidak didukung.";
  return null;
}

/** Known keys only, colours upper-cased. Call after validateSetupStyle. */
export function normalizeSetupStyle(input: SetupStyle): SetupStyle {
  return {
    background: input.background.toUpperCase(), ink: input.ink.toUpperCase(), accent: input.accent.toUpperCase(), highlight: input.highlight.toUpperCase(),
    headlineFont: input.headlineFont, bodyFont: input.bodyFont,
  };
}

// ---------------------------------------------------------------------------------------------
// Colour helpers

const channels = (hex: string): [number, number, number] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const toHex = (rgb: number[]) => `#${rgb.map((value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** WCAG relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on the colour. */
export const readableOn = (hex: string): "#000000" | "#FFFFFF" => contrastRatio(hex, "#000000") >= contrastRatio(hex, "#FFFFFF") ? "#000000" : "#FFFFFF";

/** Straight-line distance between two #RRGGBB colours in RGB (0–441). */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [channels(a), channels(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** `amount` of `a` over `b` (0 = b, 1 = a). */
export function mixColors(a: string, b: string, amount: number): string {
  const [x, y] = [channels(a), channels(b)];
  return toHex(x.map((value, index) => value * amount + y[index] * (1 - amount)));
}

/**
 * What the colour step warns about, worst first: a headline that disappears into the background,
 * or a badge colour that is the background itself.
 */
export function setupStyleWarnings(style: Pick<SetupStyle, "background" | "ink" | "highlight">): string[] {
  const warnings: string[] = [];
  if (!HEX.test(style.background) || !HEX.test(style.ink) || !HEX.test(style.highlight)) return warnings;
  if (contrastRatio(style.ink, style.background) < 3) warnings.push("Judul sulit dibaca di atas warna latar ini. Pilih warna judul yang lebih kontras.");
  // A badge is a coloured block: it shows as long as its colour differs from the background,
  // even at a low contrast (the house yellow on white), so this compares the colours themselves.
  if (colorDistance(style.highlight, style.background) < 40) warnings.push("Warna sorotan hampir sama dengan latar, jadi badge kategori tidak terlihat.");
  return warnings;
}

// ---------------------------------------------------------------------------------------------
// Logo colours: "Dari logo"

const hsl = ([r, g, b]: number[]) => {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z), min = Math.min(x, y, z), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s, l };
};
const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/**
 * A palette read from a logo's opaque pixels ([r, g, b] samples): its most common vivid colour
 * becomes the highlight, a second vivid colour (or a darker shade of the first) the accent, and
 * its darkest colour the headline ink on a white background. Null for a logo without a vivid
 * colour (black, white or grey only): then the ready palettes are the better start.
 */
export function paletteFromLogoPixels(pixels: ReadonlyArray<readonly [number, number, number]>): SetupPalette["colors"] | null {
  const buckets = new Map<string, { sum: [number, number, number]; count: number }>();
  for (const [r, g, b] of pixels) {
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const bucket = buckets.get(key) ?? { sum: [0, 0, 0], count: 0 };
    bucket.sum[0] += r; bucket.sum[1] += g; bucket.sum[2] += b; bucket.count += 1;
    buckets.set(key, bucket);
  }
  const colors = [...buckets.values()]
    .map(({ sum, count }) => { const rgb = sum.map((value) => value / count); return { rgb, count, ...hsl(rgb) }; })
    .sort((a, b) => b.count - a.count);
  const total = pixels.length || 1;
  // Vivid: saturated, neither near-black nor near-white, and not a stray anti-aliasing edge.
  const vivid = colors.filter((color) => color.s >= 0.35 && color.l >= 0.2 && color.l <= 0.85 && color.count / total >= 0.01);
  if (!vivid.length) return null;
  const main = vivid[0];
  const second = vivid.find((color) => hueGap(color.h, main.h) >= 30);
  const darkest = colors.filter((color) => color.count / total >= 0.01).reduce((dark, color) => (color.l < dark.l ? color : dark), colors[0]);
  const highlight = toHex(main.rgb);
  // The accent sits on white as bold headline text: keep it dark enough to read.
  let accent = toHex((second ?? main).rgb);
  if (contrastRatio(accent, "#FFFFFF") < 3) accent = mixColors(accent, "#000000", 0.55);
  const ink = darkest.l <= 0.25 ? toHex(darkest.rgb) : "#111111";
  return { background: "#FFFFFF", ink, accent, highlight };
}

// ---------------------------------------------------------------------------------------------
// From and to what is stored

/**
 * The wizard's starting point: the saved brand colours and the default kit's colours and fonts,
 * so running it again edits what is there instead of starting over.
 */
export function setupStyleFrom(brand: Pick<WorkspaceBrand, "accent" | "ink" | "highlight">, kit?: BrandKit | null): SetupStyle {
  const pick = (...values: Array<string | undefined>) => values.find((value) => typeof value === "string" && HEX.test(value))?.toUpperCase();
  return {
    background: pick(kit?.background) ?? DEFAULT_SETUP_STYLE.background,
    ink: pick(brand.ink, kit?.ink) ?? DEFAULT_SETUP_STYLE.ink,
    accent: pick(brand.accent, kit?.accent) ?? DEFAULT_SETUP_STYLE.accent,
    highlight: pick(brand.highlight, kit?.categoryBackground) ?? DEFAULT_SETUP_STYLE.highlight,
    headlineFont: validFont(kit?.headlineFont) ? kit!.headlineFont : DEFAULT_SETUP_STYLE.headlineFont,
    bodyFont: validFont(kit?.bodyFont) ? kit!.bodyFont : DEFAULT_SETUP_STYLE.bodyFont,
  };
}

/** The ready palette whose four colours the style has, or "" when they were set by hand. */
export function matchingPalette(style: Pick<SetupStyle, "background" | "ink" | "accent" | "highlight">): string {
  const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
  return SETUP_PALETTES.find(({ colors }) => same(colors.background, style.background) && same(colors.ink, style.ink) && same(colors.accent, style.accent) && same(colors.highlight, style.highlight))?.id ?? "";
}

/** The ready font pair the style has, or "". */
export const matchingFontPair = (style: Pick<SetupStyle, "headlineFont" | "bodyFont">) =>
  SETUP_FONT_PAIRS.find((pair) => pair.headline === style.headlineFont && pair.body === style.bodyFont)?.id ?? "";

/**
 * The default brand kit for the style. With a `base` kit (the workspace's current default) only
 * colours and fonts change: its logo, footer and badge corners stay. The texts that sit on the
 * background and on the badge get a readable colour of their own.
 */
export function brandKitFromSetup(style: SetupStyle, base?: BrandKit | null): BrandKit {
  const start: BrandKit = base && !validateBrandKit(base) ? base : DEFAULT_BRAND_KIT;
  const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
  const kit: BrandKit = {
    ...start,
    background: style.background.toUpperCase(),
    ink: style.ink.toUpperCase(),
    accent: style.accent.toUpperCase(),
    // Unchanged background and ink keep the kit's own supporting-text colour ("Bawaan" stays the default kit).
    mutedText: same(start.background, style.background) && same(start.ink, style.ink) ? start.mutedText : mixColors(style.ink, style.background, 0.68),
    categoryBackground: style.highlight.toUpperCase(),
    categoryText: same(start.categoryBackground, style.highlight) ? start.categoryText : readableOn(style.highlight),
    headlineFont: style.headlineFont as EditorialFontId,
    bodyFont: style.bodyFont as EditorialFontId,
    logo: { ...start.logo },
    footer: { ...start.footer },
  };
  return kit;
}

/**
 * Image designs the default kit may dress when they are made ("Pakai juga untuk gambar baru"):
 * text and a badge on a plain page. Kutipan and Tweet draw their own boxes and themes, and Ranking
 * List, Bincang, Stiker, Kaca and builder designs are picked for a look of their own.
 */
export const NEW_IMAGE_KIT_DESIGNS = ["classic", "news-new", "fact-card", "notes", "news-poster", "single-image", "cinema", "spotlight"] as const;

const isDark = (hex: string) => readableOn(hex) === "#FFFFFF";

/**
 * A new image's editorialStyle in the kit's colours and fonts, or null for a design the kit leaves
 * alone. Logo, footer and badge corners stay the template's. Each design keeps its own light or
 * dark: a dark page under a light kit (Cinema under "Bawaan", say), or a light one under a dark
 * kit, keeps its page, text and emphasis colours, so the headline and the logo stay readable, and
 * takes the fonts and the badge colours.
 */
export function brandKitForNewImage(style: Record<string, any> | null | undefined, kit: BrandKit, design: string | undefined): Record<string, any> | null {
  if (!design || !(NEW_IMAGE_KIT_DESIGNS as readonly string[]).includes(design)) return null;
  const base: Record<string, any> = style && typeof style === "object" && !Array.isArray(style) ? style : {};
  const sameTone = isDark(resolveEditorialStyles(base, design).backgroundColor ?? "#FFFFFF") === isDark(kit.background);
  const next: Record<string, any> = { ...base };
  const part = (key: string, patch: Record<string, unknown>) => {
    const current = base[key];
    next[key] = { ...(current && typeof current === "object" && !Array.isArray(current) ? current : {}), ...patch };
  };
  const box = base.headline?.emphasisBackgroundEnabled === true;
  const emphasis = box ? { emphasisBackgroundColor: kit.accent } : { emphasisColor: kit.accent };
  part("headline", { fontFamily: kit.headlineFont, ...(sameTone ? { color: kit.ink, ...emphasis } : {}) });
  for (const key of design === "single-image" ? ["summary", "source", "byline"] : ["summary", "source"]) {
    part(key, { fontFamily: kit.bodyFont, ...(sameTone ? { color: kit.mutedText } : {}) });
  }
  part("category", { fontFamily: kit.bodyFont, color: kit.categoryText, backgroundColor: kit.categoryBackground });
  if (sameTone) next.backgroundColor = kit.background;
  return next;
}

/** The brand colours the style sets (the rest of the brand is the identity step's). */
export const brandColorsFromSetup = (style: SetupStyle): Pick<WorkspaceBrand, "accent" | "ink" | "highlight"> => ({
  accent: style.accent.toUpperCase(), ink: style.ink.toUpperCase(), highlight: style.highlight.toUpperCase(),
});
