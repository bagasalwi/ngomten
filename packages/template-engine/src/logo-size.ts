import { imageDesignForTemplate, isPopCultureReel } from "./editorial-designs";
import { getBuiltInTemplateDefaults, templateSlug, type TemplateDesignConfig } from "./template-defaults";

/**
 * Template → Ukuran logo. A workspace sets one size for the logo of all its templates, as a share
 * of each design's own size (1 = the size the design was drawn with). It sits under the
 * workspace's saved default of a template: a default that holds a logo size keeps it. Only the
 * defaults new content starts from are touched, never content that exists.
 *
 * Every design stores its logo size under its own key and in its own unit; the rules for that are
 * here, and the renderers and editors keep reading the keys they always read.
 */
export const LOGO_SIZE_LIMITS = { min: 0.5, max: 1.5, step: 0.05 } as const;

export const validLogoSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= LOGO_SIZE_LIMITS.min && value <= LOGO_SIZE_LIMITS.max;

/** The stored workspace setting ({ size } or the number); anything missing or broken is 100%. */
export function normalizeLogoSize(stored: unknown): number {
  const value = stored && typeof stored === "object" ? (stored as { size?: unknown }).size : stored;
  return validLogoSize(value) ? value : 1;
}

/** The older news reels carry no size in their defaults; their overlay falls back to this one. */
const NEWS_LOGO_SCALE = 0.8;
const NEWS_REELS = ["tmpl_news_headline_atas", "tmpl_news_breaking_bar", "tmpl_news_split_card", "tmpl_news_cinematic", "tmpl_news_post_portrait", "tmpl_video_reel_v1"];
/** Builder designs size the logo on their own canvas; Bincang draws its own mark; Ranking List keeps one size. */
const NO_LOGO_SIZE = ["layers", "bincang", "ranking-list"];
interface SizeKey {
  key: "logoScale" | "logoWidth" | "logoHeight";
  /** The design's own size, as stored. */
  base: number;
  /** Photo designs keep it in `editorialStyle`. */
  inStyle: boolean;
}

function sizeKey(templateId: string): SizeKey | null {
  const slug = templateSlug(templateId) || "";
  const defaults = getBuiltInTemplateDefaults(templateId);
  const design = imageDesignForTemplate(templateId);
  if (design && NO_LOGO_SIZE.includes(design)) return null;
  if (design || isPopCultureReel(slug)) return { key: "logoScale", base: Number((defaults.editorialStyle as Record<string, unknown> | undefined)?.logoScale) || 1, inStyle: true };
  for (const key of ["logoWidth", "logoHeight", "logoScale"] as const) {
    if (Number(defaults[key]) > 0) return { key, base: Number(defaults[key]), inStyle: false };
  }
  return NEWS_REELS.includes(templateId) ? { key: "logoScale", base: NEWS_LOGO_SCALE, inStyle: false } : null;
}

/** Whether a template's logo has a size to set. */
export const hasLogoSize = (templateId: string): boolean => sizeKey(templateId) !== null;

/** Stored pixels as a share of the design's size. They are whole numbers: 54 of 64 px is the 85% that was asked for, not 84%. */
function shareOf(px: number, base: number): number {
  const asked = Math.round((px / base) * 20) / 20;
  return Math.round(base * asked) === px ? asked : px / base;
}
const positive = (value: unknown): number | null => (value !== undefined && value !== null && Number(value) > 0 ? Number(value) : null);

/** The size a template's saved default (or a content's config) holds itself; null when it holds none. */
export function ownLogoSize(templateId: string, config: TemplateDesignConfig | null | undefined): number | null {
  const size = sizeKey(templateId);
  if (!size || !config) return null;
  if (size.inStyle) {
    const stored = positive((config.editorialStyle as Record<string, unknown> | undefined)?.logoScale) ?? positive(config.logoScale);
    return stored === null ? null : stored / size.base;
  }
  const stored = positive(config[size.key]);
  if (size.key === "logoScale") return stored === null ? null : stored / size.base;
  if (size.key === "logoHeight") return stored === null ? null : shareOf(stored, size.base);
  // Reels Card and Music Lyrics draw width × scale; either one is a size of its own.
  const scale = positive(config.logoScale);
  return stored === null && scale === null ? null : shareOf(stored ?? size.base, size.base) * (scale ?? 1);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameStyle = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((key) => same(a[key], b[key]));

/** The config with this logo size, or (null) with none, so that the template follows the workspace's again. */
export function setLogoSize(templateId: string, config: TemplateDesignConfig, value: number | null): TemplateDesignConfig {
  const size = sizeKey(templateId);
  if (!size) return config;
  const next = { ...config };
  if (size.inStyle) {
    // The style is replaced whole when defaults are merged: a size alone would drop the design's look.
    const own = getBuiltInTemplateDefaults(templateId).editorialStyle as Record<string, unknown> | undefined;
    const style: Record<string, unknown> = { ...((config.editorialStyle as Record<string, unknown> | undefined) ?? own) };
    delete style.logoScale;
    delete next.logoScale;
    if (value !== null) next.editorialStyle = { ...style, logoScale: Number((size.base * value).toFixed(3)) };
    else {
      const { logoScale: _size, ...plain } = own ?? {};
      if (sameStyle(style, plain)) delete next.editorialStyle;
      else next.editorialStyle = style;
    }
    return next;
  }
  if (value === null) {
    delete next[size.key];
    if (size.key === "logoWidth") delete next.logoScale;
    return next;
  }
  next[size.key] = size.key === "logoScale" ? Number((size.base * value).toFixed(3)) : Math.round(size.base * value);
  if (size.key === "logoWidth" && next.logoScale !== undefined) next.logoScale = 1;
  return next;
}

/** A template's saved default as the workspace uses it: its own logo size, else the workspace's. */
export function withLogoSize(templateId: string, saved: TemplateDesignConfig, workspaceSize: number | null | undefined): TemplateDesignConfig {
  const size = normalizeLogoSize(workspaceSize);
  return size === 1 || ownLogoSize(templateId, saved) !== null ? saved : setLogoSize(templateId, saved, size);
}

/**
 * "Jadikan default" from content: a logo at the workspace's size keeps following it, any other
 * size (100% included) becomes the template's own. Without a workspace size: as sent.
 */
export function keepOrFollowLogoSize(templateId: string, config: TemplateDesignConfig, workspaceSize: number | null | undefined): TemplateDesignConfig {
  const size = normalizeLogoSize(workspaceSize);
  const key = sizeKey(templateId);
  if (size === 1 || !key) return config;
  const shown = ownLogoSize(templateId, config) ?? 1;
  // Pixels are whole numbers: within half a pixel is the same size.
  const tolerance = key.key === "logoScale" ? 0.001 : 0.5 / key.base;
  return Math.abs(shown - size) <= tolerance ? setLogoSize(templateId, config, null) : setLogoSize(templateId, config, shown);
}
