/**
 * Values from an output config or a slide that end up in renderer HTML (Chromium) or an ffmpeg
 * graph. Colours are hex only (#RGB, #RGBA, #RRGGBB, #RRGGBBAA) or "transparent"; image sources
 * are content images, Mokusocial files or inline images. Used on save (API routes) and again
 * where the HTML is built, so a stored value can never break out of a style or an attribute.
 */

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A colour the renderers accept as is. */
export function isSafeCssColor(value: unknown): value is string {
  return typeof value === "string" && (HEX_COLOR.test(value) || value === "transparent");
}

/** The colour when it is safe, else the fallback. */
export function safeCssColor(value: unknown, fallback: string): string {
  return isSafeCssColor(value) ? value : fallback;
}

const COLOR_SUFFIX = /(?:Color|Colour|Bg|Background|Fill|Accent|Ink)\d*$/;
const COLOR_KEYS = new Set(["color", "colour", "bg", "background", "fill", "stroke", "accent", "ink", "emph"]);

/**
 * Config keys that hold a colour: headlineColor, categoryBg, rankingBackground, badgeInk, fill,
 * stroke… (camelCase suffixes, so "link" is not one). Keys that end in Stroke are stroke widths
 * (rankingValueStroke), except a layer's own "stroke".
 */
export function isColorKey(key: string): boolean {
  return COLOR_SUFFIX.test(key) || COLOR_KEYS.has(key);
}

const MAX_DEPTH = 8;
const isPlainObject = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function walk(value: unknown, path: string, depth: number, dropped: string[]): unknown {
  if (depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((item, index) => walk(item, `${path}[${index}]`, depth + 1, dropped));
  if (!isPlainObject(value)) return value;
  const out: Record<string, any> = {};
  for (const [key, item] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    if (isColorKey(key)) {
      // "" = not set (the template's own colour); numbers and booleans cannot break out of CSS.
      if (typeof item === "string" && item !== "" && !isSafeCssColor(item)) { dropped.push(here); continue; }
      if (Array.isArray(item)) { dropped.push(here); continue; }
    }
    out[key] = walk(item, here, depth + 1, dropped);
  }
  return out;
}

/**
 * The config without colour values the renderers would not accept (nested objects too), and the
 * paths it dropped. A dropped key falls back to the template's colour.
 */
export function sanitizeConfigColors<T>(config: T): { config: T; dropped: string[] } {
  const dropped: string[] = [];
  return { config: walk(config, "", 0, dropped) as T, dropped };
}

/** Shallow version for the resolvers that spread a config over their defaults. */
export function dropUnsafeColors<T extends Record<string, any>>(config: T | null | undefined): T {
  if (!isPlainObject(config)) return {} as T;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(config)) {
    if (isColorKey(key) && value !== "" && value !== undefined && value !== null && typeof value !== "number" && typeof value !== "boolean" && !isPlainObject(value) && !isSafeCssColor(value)) continue;
    out[key] = value;
  }
  return out as T;
}

/** Text for HTML content and double- or single-quoted attributes. */
export function escapeHtmlAttr(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

const STORAGE_PATH = /^\/api\/storage\/[A-Za-z0-9_./-]+$/;
const ASSET_ID = /^[A-Za-z0-9_-]{1,120}$/;
const DATA_IMAGE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * An image reference a slide may store: a content image (asset id) or a Mokusocial file
 * (/api/storage/…). "" = no image. Anything else (a URL elsewhere, markup) is refused.
 */
export function isSlideImageReference(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string" || value.length > 300 || value.includes("..")) return false;
  return ASSET_ID.test(value) || STORAGE_PATH.test(value);
}

/** The slide content keys that hold an image reference. */
export const SLIDE_IMAGE_KEYS = ["image", "secondaryImage", "tertiaryImage", "quaternaryImage"] as const;

/** An Indonesian message when a slide's image references are not content images or Mokusocial files. */
export function validateSlideImageReferences(content: unknown): string | null {
  if (content === undefined || content === null) return null;
  if (!isPlainObject(content)) return "Isi slide harus berupa objek.";
  for (const key of SLIDE_IMAGE_KEYS) {
    if (!isSlideImageReference(content[key])) return "Gambar slide harus gambar dari konten ini atau unggahan Mokusocial.";
  }
  return null;
}

/**
 * An image source safe to put in renderer HTML: a Mokusocial file path, the render route's own
 * origin, the storage's public base URL (when given), or an inline image. Else "".
 */
export function safeRenderImageSrc(value: unknown, options: { renderOrigin?: string; publicBase?: string } = {}): string {
  if (typeof value !== "string" || !value || value.length > 20_000_000) return "";
  if (DATA_IMAGE.test(value)) return value;
  if (value.includes("..") || /[\s"'()<>\\`]/.test(value)) return "";
  if (STORAGE_PATH.test(value)) return value;
  const allowedOrigins = [options.renderOrigin, options.publicBase].filter((origin): origin is string => Boolean(origin)).map((origin) => origin.replace(/\/$/, ""));
  for (const origin of allowedOrigins) {
    if (value.startsWith(`${origin}/`) && /^https?:\/\/[^/]+\/[A-Za-z0-9_./%-]+$/.test(value)) return value;
  }
  return "";
}
