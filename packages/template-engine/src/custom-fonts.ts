/**
 * Font sendiri (0048): a face a workspace uploaded. Its id says where the file is, so a document
 * can load it without asking anyone: "wsf-<workspace id>-<16 hex of the file's digest>-<ext>".
 * The file lives in storage at `fonts/<workspace id>/<digest>.<ext>` and is served, with CORS, at
 * `/fonts-cors/workspace/<workspace id>/<digest>.<ext>` by the app and by the render browsers.
 *
 * One file is one choice ("Gotham Bold" and "Gotham Book" are two): the face is declared for
 * every weight, so the browser never fakes a bold on top of it.
 */
export const CUSTOM_FONT_FORMATS = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" } as const;
export type CustomFontExt = keyof typeof CUSTOM_FONT_FORMATS;
export const CUSTOM_FONT_TYPES: Record<CustomFontExt, string> = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
export const CUSTOM_FONTS_CORS_PATH = "/fonts-cors/workspace/";

const ID = /^wsf-([a-z0-9_]{3,64})-([a-f0-9]{16})-(woff2|woff|ttf|otf)$/;
const ID_IN_CSS = /'(wsf-[a-z0-9_]{3,64}-[a-f0-9]{16}-(?:woff2|woff|ttf|otf))'/g;

export interface CustomFontRef { id: string; workspaceId: string; digest: string; ext: CustomFontExt }

export function parseCustomFontId(id: unknown): CustomFontRef | null {
  const match = typeof id === "string" ? ID.exec(id) : null;
  return match ? { id: match[0], workspaceId: match[1], digest: match[2], ext: match[3] as CustomFontExt } : null;
}
export const isCustomFontId = (id: unknown): id is string => parseCustomFontId(id) !== null;
export const customFontId = (workspaceId: string, digest: string, ext: CustomFontExt) => `wsf-${workspaceId}-${digest.slice(0, 16).toLowerCase()}-${ext}`;
export const customFontStorageKey = (ref: Pick<CustomFontRef, "workspaceId" | "digest" | "ext">) => `fonts/${ref.workspaceId}/${ref.digest}.${ref.ext}`;
export const customFontUrl = (ref: Pick<CustomFontRef, "workspaceId" | "digest" | "ext">, origin = "") => `${origin}${CUSTOM_FONTS_CORS_PATH}${ref.workspaceId}/${ref.digest}.${ref.ext}`;
/** `fonts/<workspace>/<digest>.<ext>` for a `/fonts-cors/workspace/...` path, or null. */
export function customFontKeyOfPath(pathname: string): string | null {
  const match = /^\/fonts-cors\/workspace\/([a-z0-9_]{3,64})\/([a-f0-9]{16})\.(woff2|woff|ttf|otf)$/.exec(pathname);
  return match ? customFontStorageKey({ workspaceId: match[1], digest: match[2], ext: match[3] as CustomFontExt }) : null;
}

/** The CSS font stack of an uploaded face: itself, then Inter while it loads or if it is gone. */
export const customFontStack = (id: string) => `'${id}', Inter, Arial, Helvetica, sans-serif`;
export function customFontFace(id: string, origin = ""): string {
  const ref = parseCustomFontId(id);
  return ref ? `@font-face{font-family:'${ref.id}';src:url(${customFontUrl(ref, origin)}) format('${CUSTOM_FONT_FORMATS[ref.ext]}');font-weight:100 900;font-style:normal;font-display:block}` : "";
}
/** The @font-face rules of every uploaded face the text names (a document's CSS, a stack), once each. */
export function customFontFaces(text: string, origin = "", skip = ""): string {
  const ids = new Set<string>();
  for (const match of text.matchAll(ID_IN_CSS)) ids.add(match[1]);
  let faces = "";
  for (const id of ids) {
    const face = customFontFace(id, origin);
    if (face && !text.includes(face) && !skip.includes(face)) faces += face;
  }
  return faces;
}

/** The stack of a font choice: an uploaded face, one of `options`, or the first option. */
export function fontStackIn(options: ReadonlyArray<{ id: string; value: string }>, id: unknown): string {
  if (isCustomFontId(id)) return customFontStack(id);
  return options.find((font) => font.id === id)?.value || options[0].value;
}

/** An uploaded face as a choice in a font menu. */
export interface CustomFontChoice { id: string; name: string }
export const customFontOptions = (fonts: ReadonlyArray<CustomFontChoice> | null | undefined) => (fonts || []).filter((font) => isCustomFontId(font.id)).map((font) => ({ id: font.id, label: font.name, value: customFontStack(font.id) }));

/** What a font file is, by its first bytes; null when it is not a font this app can load. */
export function sniffFontExt(bytes: Uint8Array): CustomFontExt | null {
  if (bytes.length < 12) return null;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "otf";
  if (tag === "true" || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)) return "ttf";
  return null;
}
