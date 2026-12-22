import { EDITORIAL_FONT_OPTIONS } from "./editorial-style";
import { customFontStack, isCustomFontId } from "./custom-fonts";
import { ELEMENT_OFFSET_PARTS, elementOffset, type ElementOffsetPart } from "./design-overrides-rules";

export * from "./design-overrides-rules";

/**
 * What a person changed on a design that draws its own look (clean.ts, stiker.ts), as CSS
 * appended after the design's own: only the keys the page style sets, each `!important` so it wins
 * over the design's inline sizes. A page nobody changed renders exactly as before.
 *
 * Text parts take the editorial text keys (EditorialTextStyle: font, size, weight, colour, line
 * height, letter spacing, alignment; the category its background and corners; the title its
 * **emphasis**). Elements move by elementOffsets (export px, the CSS `translate` property, so a
 * design's own transforms such as a tilt stay).
 */
export type DesignTextPart = "headline" | "summary" | "source" | "category";
export type DesignSelectors = Partial<Record<DesignTextPart | ElementOffsetPart, string>>;

/** Faces editorialFontCss() carries; the optional ones (withOptionalFonts) are added by name. */
const EDITORIAL_CSS_FONTS = new Set(["inter", "barlow-condensed", "lilita-one", "nunito-sans"]);

const cq = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
const hex = (value: unknown): string | null => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null);
const within = (value: unknown, min: number, max: number): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};

export interface DesignOverrideOptions {
  /** The design draws **emphasis** as a coloured block already (the kit's "sorot"): a set block colour recolours it. */
  emphasisBlock?: boolean;
  /** The largest title in px (140 unless the design's own titles are larger). */
  maxTitle?: number;
  /** Font choices the document already draws with, in its own cut: choosing one changes nothing. */
  ownFonts?: readonly string[];
}

/** The override CSS, and whether a chosen font needs editorialFontCss() in the document. */
export function designOverrideCss(style: Record<string, any> | undefined, selectors: DesignSelectors, options: DesignOverrideOptions = {}): { css: string; editorialFonts: boolean } {
  const s = style || {};
  const rules: string[] = [];
  let editorialFonts = false;
  const add = (selector: string | undefined, decls: string[]) => {
    if (selector && decls.length) rules.push(`${selector}{${decls.map((decl) => `${decl}!important`).join(";")}}`);
  };
  const each = (selector: string, suffix: string) => selector.split(",").map((one) => `${one.trim()}${suffix}`).join(",");

  for (const part of ["headline", "summary", "source", "category"] as const) {
    const selector = selectors[part];
    const p = s[part];
    if (!selector || !p || typeof p !== "object") continue;
    const decls: string[] = [];
    const font = options.ownFonts?.includes(p.fontFamily) ? undefined : EDITORIAL_FONT_OPTIONS.find((option) => option.id === p.fontFamily);
    if (font) {
      decls.push(`font-family:${font.value}`);
      if (EDITORIAL_CSS_FONTS.has(font.id)) editorialFonts = true;
    } else if (isCustomFontId(p.fontFamily)) {
      // Font sendiri: its @font-face is added by withOptionalFonts; Inter (its fallback) comes with editorialFontCss().
      decls.push(`font-family:${customFontStack(p.fontFamily)}`);
      editorialFonts = true;
    }
    const size = within(p.fontSize, 10, part === "headline" ? options.maxTitle ?? 140 : 140);
    // Titles and second texts still shrink with the page (--k) when they would overflow.
    if (size !== null) decls.push(`font-size:${part === "headline" || part === "summary" ? `calc(var(--k, 1) * ${cq(size)})` : cq(size)}`);
    const weight = within(p.fontWeight, 300, 900);
    if (weight !== null) decls.push(`font-weight:${Math.round(weight)}`);
    const color = hex(p.color);
    if (color) decls.push(`color:${color}`);
    const lineHeight = within(p.lineHeight, 0.8, 2);
    if (lineHeight !== null) decls.push(`line-height:${lineHeight}`);
    const letterSpacing = within(p.letterSpacing, -6, 10);
    if (letterSpacing !== null) decls.push(`letter-spacing:${cq(letterSpacing)}`);
    if (["left", "center", "right"].includes(p.textAlign)) decls.push(`text-align:${p.textAlign}`);
    if (part === "category") {
      const background = hex(p.backgroundColor);
      if (p.backgroundEnabled === false) decls.push("background:transparent", "border-color:transparent", "box-shadow:none", "padding-left:0", "padding-right:0");
      else if (background) decls.push(`background:${background}`);
      const radius = within(p.backgroundRadius, 0, 100);
      if (radius !== null) decls.push(`border-radius:${radius >= 100 ? "999px" : cq(radius)}`);
    }
    add(selector, decls);

    if (part === "headline" || part === "summary") {
      const strong = [each(selector, " strong"), each(selector, " b")].join(",");
      const emphasis: string[] = [];
      const emphasisColor = hex(p.emphasisColor);
      if (emphasisColor) emphasis.push(`color:${emphasisColor}`);
      const emphasisWeight = p.emphasisWeight === "auto" ? null : within(p.emphasisWeight, 500, 900);
      if (emphasisWeight !== null) emphasis.push(`font-weight:${Math.round(emphasisWeight / 100) * 100}`);
      const block = hex(p.emphasisBackgroundColor);
      if (p.emphasisBackgroundEnabled === true) {
        emphasis.push(`background:${block || "#F1FF32"}`, "padding:0 .12em", "-webkit-box-decoration-break:clone", "box-decoration-break:clone");
      } else if (options.emphasisBlock && p.emphasisBackgroundEnabled === false) {
        emphasis.push("background:none", "padding:0", "margin:0");
      } else if (options.emphasisBlock && block) {
        emphasis.push(`background:${block}`);
      }
      add(strong, emphasis);
    }
  }

  for (const part of ELEMENT_OFFSET_PARTS) {
    const { x, y } = elementOffset(s, part);
    if (x || y) add(selectors[part], [`translate:${cq(x)} ${cq(y)}`]);
  }
  return { css: rules.join("\n"), editorialFonts };
}
