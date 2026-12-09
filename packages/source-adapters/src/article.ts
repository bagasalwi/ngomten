import { assertPublicUrl, decodeEntities, fetchText, htmlToText, type MonitorFetchDeps } from "./monitors";

/**
 * A news article page read for Bedah: its title, site, description, the readable text (paragraphs
 * and subheadings of the article body) and image candidates (og:image first, then the body's own
 * pictures). Plain parsing, no scripts run; fetched through the private-address guard.
 */
export interface ArticlePage {
  url: string;
  title: string;
  siteName: string;
  description: string;
  publishedAt?: string;
  text: string;
  images: string[];
}

const MAX_TEXT = 12_000;
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** AVIF is accepted too (some CDNs send it whatever we ask); the caller converts it. */
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return decodeEntities((match?.[2] ?? match?.[3] ?? match?.[4] ?? "").trim());
}

function meta(html: string, ...names: string[]): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = (attr(tag, "property") || attr(tag, "name") || attr(tag, "itemprop")).toLowerCase();
    if (names.includes(key)) { const content = attr(tag, "content"); if (content) return content; }
  }
  return "";
}

function absolute(src: string, base: string): string {
  if (!src.trim()) return "";
  try { const url = new URL(src, base); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : ""; } catch { return ""; }
}

const FURNITURE = /<(script|style|noscript|nav|header|footer|aside|form|svg|iframe|template)\b[\s\S]*?<\/\1>/gi;

/** Paragraph text a block holds (how much of an article it is). */
function paragraphWeight(html: string): number {
  let total = 0;
  for (const match of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) { const text = htmlToText(match[1]); if (text.length >= 40) total += text.length; }
  return total;
}

/**
 * The article body without page furniture: of every <article>, <main> and the whole <body>, the
 * block with the most paragraph text (an <article> can be a small teaser card; the body then wins).
 */
function bodyOf(html: string): string {
  const clean = html.replace(FURNITURE, " ");
  const blocks = [
    ...[...clean.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map((match) => match[1]),
    ...[...clean.matchAll(/<main\b[^>]*>([\s\S]*?)<\/main>/gi)].map((match) => match[1]),
    clean.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] || clean,
  ];
  // A block nearly as full as the biggest, but tighter, is preferred (less sidebar text).
  const weights = blocks.map(paragraphWeight);
  const best = Math.max(...weights);
  return blocks.find((block, index) => weights[index] >= best * 0.85 && best > 0) || blocks[blocks.length - 1];
}

/** Images that look like the article's own (not icons, avatars, trackers or logos). */
function looksLikePhoto(tag: string, src: string): boolean {
  if (!src || /\.svg(\?|$)|\.gif(\?|$)|data:|pixel|spacer|avatar|logo|icon|emoji|badge|sprite|placeholder/i.test(src)) return false;
  const width = Number(attr(tag, "width")), height = Number(attr(tag, "height"));
  if ((width && width < 300) || (height && height < 200)) return false;
  return true;
}

export function parseArticle(html: string, url: string): ArticlePage {
  const title = meta(html, "og:title", "twitter:title") || htmlToText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const body = bodyOf(html);
  const blocks: string[] = [];
  for (const match of body.matchAll(/<(p|h2|h3|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = htmlToText(match[2]).replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (match[1].toLowerCase() === "p" && text.length < 40) continue;
    if (/^(baca juga|read more|related|advertisement|iklan|share|bagikan|subscribe)\b/i.test(text)) continue;
    blocks.push(match[1].toLowerCase().startsWith("h") ? `## ${text}` : text);
    if (blocks.join("\n\n").length > MAX_TEXT) break;
  }
  const images: string[] = [];
  // The same picture at another size (?width=…, /1600/ vs /1080/ folders) is one picture.
  const fileOf = (value: string) => value.split("?")[0].split("/").pop() || value;
  const same = (a: string, b: string) => a.split("?")[0] === b.split("?")[0] || fileOf(a) === fileOf(b);
  const add = (src: string) => { const full = absolute(src, url); if (full && !images.some((image) => same(image, full)) && images.length < MAX_IMAGES) images.push(full); };
  add(meta(html, "og:image", "og:image:url", "og:image:secure_url"));
  add(meta(html, "twitter:image", "twitter:image:src"));
  for (const tag of body.match(/<img\b[^>]*>/gi) || []) {
    const src = attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || (attr(tag, "srcset").split(",").pop() || "").trim().split(/\s+/)[0];
    if (looksLikePhoto(tag, src)) add(src);
  }
  return {
    url,
    title: title.trim(),
    siteName: meta(html, "og:site_name", "application-name"),
    description: meta(html, "og:description", "description", "twitter:description"),
    publishedAt: meta(html, "article:published_time", "datepublished", "pubdate") || undefined,
    text: blocks.join("\n\n").slice(0, MAX_TEXT),
    images,
  };
}

export async function fetchArticle(url: string, deps: MonitorFetchDeps): Promise<ArticlePage> {
  return parseArticle(await fetchText(url, deps, { Accept: "text/html,application/xhtml+xml" }), url);
}

/** One image of the article, through the same guard (redirects re-checked), JPEG/PNG/WebP up to 15 MB. */
export async function fetchImage(rawUrl: string, deps: MonitorFetchDeps): Promise<{ bytes: Uint8Array; mimeType: string; url: string }> {
  let current = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(current, deps.resolveHost);
    const response = await deps.fetch(url.toString(), { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; Ngomten Bedah; +https://github.com/bagasalwi/ngomten)", Accept: "image/jpeg,image/webp,image/png;q=0.9,image/*;q=0.5" } });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) { current = new URL(response.headers.get("location")!, url).toString(); continue; }
    if (!response.ok) throw new Error(`Gambar merespons ${response.status}.`);
    const mimeType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_TYPES.has(mimeType)) throw new Error(`Bukan gambar yang didukung (${mimeType || "tanpa tipe"}).`);
    if (Number(response.headers.get("content-length") || 0) > MAX_IMAGE_BYTES) throw new Error("Gambar terlalu besar.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("Gambar terlalu besar.");
    return { bytes, mimeType, url: url.toString() };
  }
  throw new Error("Terlalu banyak redirect.");
}
