/**
 * The embedded faces (fonts/*.ts hold them as data URIs) as named files: `/fonts-cors/embedded/
 * <family>-<weight>.<hash>.woff2`. Documents rendered on the server keep the data URIs (one file,
 * no fetch); the browser bundle gets these links instead (apps/web vite.config.ts rewrites the
 * font modules at build time), so about 680 KB of base64 stays out of the JavaScript and the
 * browser caches each face once. No font data in here: the Vite config imports this module.
 */
export const EMBEDDED_FONTS_CORS_PATH = "/fonts-cors/embedded/";
export const DATA_FONT = /url\(data:(font\/[a-z0-9]+);base64,([A-Za-z0-9+/=]+)\)/;
const DATA_FONT_ALL = new RegExp(DATA_FONT.source, "g");

/** Short content hash for the file name, so a changed font never meets a cached old file. */
export function fontHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** The file name of one face: its family and weight (from the rule's text before the url) and the data's hash. */
export function embeddedFontFileName(ruleContext: string, type: string, base64: string): string {
  const rule = ruleContext.slice(Math.max(0, ruleContext.lastIndexOf("@font-face{")));
  const family = /font-family:\s*'?([^;']+)'?/.exec(rule)?.[1].trim() || "font";
  const weight = /font-weight:\s*([\d ]+)/.exec(rule)?.[1].trim().replace(/\s+/g, "-") || "400";
  return `${family.toLowerCase().replace(/\s+/g, "-")}-${weight}.${fontHash(base64)}.${type === "font/ttf" ? "ttf" : "woff2"}`;
}

/**
 * Every `url(data:font/…)` in a text (CSS, a document, or a font module's source) replaced by the
 * face's file URL; `onFile` sees each face (the server collects them for the route).
 */
export function linkDataFonts(text: string, origin = "", onFile?: (name: string, type: string, base64: string) => void): string {
  if (!text.includes("data:font/")) return text;
  return text.replace(DATA_FONT_ALL, (match, type: string, base64: string, offset: number) => {
    const name = embeddedFontFileName(text.slice(Math.max(0, offset - 400), offset), type, base64);
    onFile?.(name, type, base64);
    return `url(${origin}${EMBEDDED_FONTS_CORS_PATH}${name})`;
  });
}
