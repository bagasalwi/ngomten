/**
 * "Isi dari website" (Siapkan workspace): the media's name, theme colour, logo and social
 * accounts read from its homepage. The page and the logo are fetched with publicFetch (public
 * http(s) only, every hop checked and pinned), with a timeout and a size cap. Parsing is plain
 * pattern matching over the HTML: no script runs and nothing from the page is rendered.
 */
import { publicFetch } from "@ngomten/shared/src/public-fetch";

export interface WebsiteBrand {
  url: string;
  name: string;
  /** "#RRGGBB" from <meta name="theme-color">, or "". */
  themeColor: string;
  /** Absolute logo URLs, best first: a logo image on the page, then app icons. */
  logoCandidates: string[];
  handles: { instagram?: string; tiktok?: string; youtube?: string; x?: string };
}

const PAGE_LIMIT = 1_500_000;
const LOGO_LIMIT = 2_000_000;
const TIMEOUT_MS = 10_000;
const LOGO_TYPES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/svg+xml": ".svg" };

/** "kabarkota.id" or "https://kabarkota.id/x" → a URL (https when no scheme is given); null otherwise. */
export function websiteUrl(raw: unknown): URL | null {
  const text = String(raw ?? "").trim();
  if (!text || text.length > 300) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
const decode = (text: string) => text
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return result;
}

const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((match) => attributes(match[0]));

function absolute(href: string, base: URL): string {
  if (!href || href.startsWith("data:") || href.startsWith("javascript:")) return "";
  try {
    const url = new URL(href, base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function hexColor(value: string): string {
  const text = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(text)) return `#${[...text.slice(1)].map((c) => c + c).join("")}`.toUpperCase();
  return "";
}

/** "Kabar Kota — Berita terkini" → "Kabar Kota". */
function siteName(title: string): string {
  const parts = decode(title).replace(/\s+/g, " ").trim().split(/\s+[|·•–—-]\s+|\s*::\s*/).map((part) => part.trim()).filter(Boolean);
  return (parts[0] || "").slice(0, 60);
}

const SOCIAL_SKIP: Record<string, RegExp> = {
  instagram: /^(p|reel|reels|explore|stories|accounts|tv|direct)$/i,
  x: /^(intent|share|home|i|search|hashtag|login|signup)$/i,
};

function socialHandle(href: string): { kind: keyof WebsiteBrand["handles"]; handle: string } | null {
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  const host = url.hostname.replace(/^(www\.|m\.)/, "").toLowerCase();
  const first = url.pathname.split("/").filter(Boolean)[0] ?? "";
  const clean = (name: string) => name.replace(/^@/, "").replace(/[^a-zA-Z0-9_.]/g, "").slice(0, 40);
  if (host === "instagram.com" && first && !SOCIAL_SKIP.instagram.test(first) && clean(first)) return { kind: "instagram", handle: `@${clean(first)}` };
  if (host === "tiktok.com" && first.startsWith("@") && clean(first)) return { kind: "tiktok", handle: `@${clean(first)}` };
  if (host === "youtube.com" && first.startsWith("@") && clean(first)) return { kind: "youtube", handle: `@${clean(first)}` };
  if ((host === "x.com" || host === "twitter.com") && first && !SOCIAL_SKIP.x.test(first) && clean(first)) return { kind: "x", handle: `@${clean(first)}` };
  return null;
}

/** Name, theme colour, logo candidates and social accounts from a homepage's HTML. */
export function parseWebsiteBrand(html: string, base: URL): WebsiteBrand {
  const metas = tags(html, "meta");
  const meta = (key: string) => metas.find((item) => (item.property || item.name || "").toLowerCase() === key)?.content?.trim() ?? "";
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const name = siteName(meta("og:site_name") || meta("application-name") || title);
  const themeColor = hexColor(meta("theme-color"));

  // A logo on the page: an <img> whose class, id, alt or file name says "logo".
  const pageLogos = tags(html, "img")
    .filter((img) => /logo/i.test(`${img.class ?? ""} ${img.id ?? ""} ${img.alt ?? ""} ${img.src ?? ""}`))
    .map((img) => absolute(img.src || img["data-src"] || "", base));
  // App icons, the biggest first; .ico files are skipped (no browser draws them in a design).
  const size = (value = "") => Math.max(0, ...value.split(/\s+/).map((part) => Number(part.split("x")[0]) || 0));
  const icons = tags(html, "link")
    .filter((link) => /(^|\s)(apple-touch-icon|icon)(\s|$)/i.test(link.rel ?? "") && !/\.ico(\?|$)/i.test(link.href ?? ""))
    .map((link) => ({ href: absolute(link.href ?? "", base), apple: /apple-touch-icon/i.test(link.rel ?? ""), size: /\.svg(\?|$)/i.test(link.href ?? "") ? 512 : size(link.sizes) }))
    .sort((a, b) => Number(b.apple) - Number(a.apple) || b.size - a.size)
    .map((icon) => icon.href);
  const logoCandidates = [...new Set([...pageLogos, ...icons].filter(Boolean))].slice(0, 4);

  const handles: WebsiteBrand["handles"] = {};
  for (const anchor of tags(html, "a")) {
    const found = anchor.href ? socialHandle(absolute(anchor.href, base)) : null;
    if (found && !handles[found.kind]) handles[found.kind] = found.handle;
  }
  return { url: base.toString(), name, themeColor, logoCandidates, handles };
}

async function readLimited(response: Response, limit: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > limit) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.byteLength; }
  return out;
}

export async function fetchWebsiteBrand(url: URL, fetchImpl?: typeof fetch): Promise<WebsiteBrand> {
  const response = await publicFetch(url, { headers: { "User-Agent": "Ngomten/1.0 (+setup)", Accept: "text/html,application/xhtml+xml" }, signal: AbortSignal.timeout(TIMEOUT_MS) }, fetchImpl ? { fetchImpl } : {});
  // Sites behind a bot wall answer 401/403/429, or 202 with an empty page while a browser check runs.
  const refused = "Website ini menolak dibaca otomatis. Isi manual saja.";
  if ([401, 403, 429].includes(response.status)) throw new Error(refused);
  if (!response.ok) throw new Error(`Website menjawab ${response.status}. Periksa alamatnya.`);
  if (!/html/i.test(response.headers.get("content-type") || "")) throw new Error("Alamat ini bukan halaman web.");
  const body = await readLimited(response, PAGE_LIMIT);
  if (!body) throw new Error("Halaman website terlalu besar.");
  if (response.status === 202 || body.byteLength < 200) throw new Error(refused);
  return parseWebsiteBrand(new TextDecoder().decode(body), new URL(response.url || url.toString()));
}

/** An SVG with anything that could run or load other content is refused (it is served from our origin). */
export function safeSvg(text: string): boolean {
  return !/<script|<foreignobject|<iframe|<embed|<object|javascript:|\son[a-z]+\s*=|<!entity|xlink:href\s*=\s*["']\s*(?!#)|\shref\s*=\s*["']\s*(?!#)/i.test(text);
}

/** A logo file from the website: PNG, JPEG, WebP or a safe SVG, up to 2 MB. Null otherwise. */
export async function fetchLogoFile(url: string, fetchImpl?: typeof fetch): Promise<{ bytes: Uint8Array; type: string; ext: string } | null> {
  try {
    const response = await publicFetch(url, { headers: { "User-Agent": "Ngomten/1.0 (+setup)", Accept: "image/png,image/svg+xml,image/webp,image/jpeg;q=0.8" }, signal: AbortSignal.timeout(TIMEOUT_MS) }, fetchImpl ? { fetchImpl } : {});
    if (!response.ok) return null;
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!LOGO_TYPES[type]) return null;
    const bytes = await readLimited(response, LOGO_LIMIT);
    if (!bytes || bytes.byteLength < 64) return null;
    if (type === "image/svg+xml" && !safeSvg(new TextDecoder().decode(bytes))) return null;
    return { bytes, type, ext: LOGO_TYPES[type] };
  } catch {
    return null;
  }
}
