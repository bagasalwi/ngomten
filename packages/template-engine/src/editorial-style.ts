export type EditorialTextAlign = "left" | "center" | "right";

export const EDITORIAL_FONT_OPTIONS = [
  { id: "inter", label: "Inter", value: "Inter, Arial, Helvetica, sans-serif" },
  { id: "nunito-sans", label: "Nunito Sans", value: "'Nunito Sans', Arial, Helvetica, sans-serif" },
  { id: "arial", label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { id: "trebuchet", label: "Trebuchet MS", value: "'Trebuchet MS', Arial, sans-serif" },
  { id: "georgia", label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
] as const;

/** Loaded inside isolated preview and capture documents when Nunito Sans is selected. */
export const EDITORIAL_FONT_IMPORT = "@import url('https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;500;600;700;800;900&display=swap');";

export type EditorialFontId = (typeof EDITORIAL_FONT_OPTIONS)[number]["id"];

export interface EditorialTextStyle {
  fontFamily?: EditorialFontId;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  backgroundColor?: string;
  lineHeight?: number;
  letterSpacing?: number;
  textAlign?: EditorialTextAlign;
  autoFit?: boolean;
}

export interface EditorialStyleOverrides {
  headline?: EditorialTextStyle;
  category?: EditorialTextStyle;
  source?: EditorialTextStyle;
  logoScale?: number;
  logoVisible?: boolean;
  logoPosition?: EditorialTextAlign;
}

export interface ResolvedEditorialStyles {
  headline: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "lineHeight" | "letterSpacing" | "textAlign" | "autoFit">> & Pick<EditorialTextStyle, "fontSize" | "backgroundColor">;
  category: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "backgroundColor" | "textAlign">> & Pick<EditorialTextStyle, "fontSize" | "letterSpacing">;
  source: Required<Pick<EditorialTextStyle, "fontFamily" | "fontWeight" | "color" | "textAlign">> & Pick<EditorialTextStyle, "fontSize" | "letterSpacing">;
  logoScale: number;
  logoVisible: boolean;
  logoPosition: EditorialTextAlign;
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
  return typeof value === "string" && fontIds.has(value) ? value as EditorialFontId : fallback;
}

function align(value: unknown, fallback: EditorialTextAlign): EditorialTextAlign {
  return typeof value === "string" && alignments.has(value as EditorialTextAlign) ? value as EditorialTextAlign : fallback;
}

function textStyle(input: Record<string, any> | undefined, base: Record<string, any>, root: Record<string, any>, prefix: string) {
  const nested = input || {};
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
  const merged = { ...legacy, ...nested };
  return {
    fontFamily: font(merged.fontFamily, base.fontFamily),
    fontSize: merged.fontSize === undefined ? undefined : clamp(merged.fontSize, 10, 140, 48),
    fontWeight: Math.round(clamp(merged.fontWeight, 300, 900, base.fontWeight)),
    color: color(merged.color, base.color),
    backgroundColor: merged.backgroundColor === undefined ? base.backgroundColor : color(merged.backgroundColor, base.backgroundColor || "transparent"),
    lineHeight: clamp(merged.lineHeight, 0.8, 2, base.lineHeight || 1.1),
    letterSpacing: clamp(merged.letterSpacing, -6, 10, base.letterSpacing || 0),
    textAlign: align(merged.textAlign, base.textAlign || "left"),
    autoFit: merged.autoFit === undefined ? base.autoFit !== false : Boolean(merged.autoFit),
  };
}

export function resolveEditorialStyles(input: Record<string, any> | undefined, design: string): ResolvedEditorialStyles {
  const root = input || {};
  const isWhite = design === "classic";
  const foreground = isWhite ? "#000000" : "#faf4e3";
  const sourceColor = isWhite ? "#334155" : "#faf4e3";
  return {
    headline: textStyle(root.headline, { ...defaults.headline, color: foreground }, root, "headline"),
    category: textStyle(root.category, defaults.category, root, "category"),
    source: textStyle(root.source, { ...defaults.source, color: sourceColor }, root, "source"),
    logoScale: clamp(root.logoScale, 0.4, 1.8, 1),
    logoVisible: root.logoVisible !== false,
    logoPosition: align(root.logoPosition, "left"),
  };
}

export function validateEditorialStyleOverrides(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) return "styleOverrides must be an object";
  const value = input as Record<string, any>;
  for (const key of ["headline", "category", "source"]) {
    if (value[key] !== undefined && (typeof value[key] !== "object" || Array.isArray(value[key]))) return `${key} style must be an object`;
  }
  if (value.logoScale !== undefined && (!Number.isFinite(Number(value.logoScale)) || Number(value.logoScale) < 0.4 || Number(value.logoScale) > 1.8)) return "logoScale must be between 0.4 and 1.8";
  if (value.logoVisible !== undefined && typeof value.logoVisible !== "boolean") return "logoVisible must be boolean";
  if (value.logoPosition !== undefined && !alignments.has(value.logoPosition)) return "logoPosition must be left, center, or right";
  for (const key of ["headline", "category", "source"]) {
    const style = value[key];
    if (!style) continue;
    if (style.fontFamily !== undefined && !fontIds.has(style.fontFamily)) return `${key}.fontFamily is not supported`;
    if (style.textAlign !== undefined && !alignments.has(style.textAlign)) return `${key}.textAlign is invalid`;
    for (const field of ["fontSize", "fontWeight", "lineHeight", "letterSpacing"]) {
      if (style[field] !== undefined && !Number.isFinite(Number(style[field]))) return `${key}.${field} must be numeric`;
    }
    if (style.fontSize !== undefined && (Number(style.fontSize) < 10 || Number(style.fontSize) > 140)) return `${key}.fontSize is out of range`;
    if (style.fontWeight !== undefined && (Number(style.fontWeight) < 300 || Number(style.fontWeight) > 900)) return `${key}.fontWeight is out of range`;
    if (style.lineHeight !== undefined && (Number(style.lineHeight) < 0.8 || Number(style.lineHeight) > 2)) return `${key}.lineHeight is out of range`;
    if (style.letterSpacing !== undefined && (Number(style.letterSpacing) < -6 || Number(style.letterSpacing) > 10)) return `${key}.letterSpacing is out of range`;
    for (const field of ["color", "backgroundColor"]) {
      if (style[field] !== undefined && (typeof style[field] !== "string" || !/^#[0-9a-f]{6}$/i.test(style[field]))) return `${key}.${field} must be a hex color`;
    }
    if (style.autoFit !== undefined && typeof style.autoFit !== "boolean") return `${key}.autoFit must be boolean`;
  }
  return null;
}
